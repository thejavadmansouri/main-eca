import type { VeneerPiece } from "./veneer-layout";

export interface VacuumRollConfig {
  rollWidthMm: number;
  maxBedLengthMm: number;
  sideMarginMm: number;
  edgeAllowanceMm: number;
  partGapMm: number;
  allowRotation: boolean;
}

export interface VacuumBedPlacement {
  id: string;
  name: string;
  barcode?: string;
  xMm: number;
  yInBedMm: number;
  rawWidthMm: number;
  rawHeightMm: number;
  placedWidthMm: number;
  placedLengthMm: number;
  rotated: boolean;
}

export interface VacuumBedLoad {
  bedIndex: number;
  group: string;
  widthMm: number;
  usedLengthMm: number;
  pieces: VacuumBedPlacement[];
}

export interface VacuumRollPlanResult {
  beds: VacuumBedLoad[];
  unplaced: string[];
  totalRequiredLengthMm: number;
  totalRequiredMeters: number;
  grossRollAreaSqM: number;
  netPiecesAreaSqM: number;
  wastePercent: number;
  usableWidthMm: number;
}

export const DEFAULT_VACUUM_ROLL_CONFIG: VacuumRollConfig = {
  rollWidthMm: 1400,
  maxBedLengthMm: 2800,
  sideMarginMm: 15,
  edgeAllowanceMm: 30,
  partGapMm: 50,
  allowRotation: false,
};

const positive = (v: number) => Number.isFinite(v) && v > 0;
const nonnegative = (v: number) => Number.isFinite(v) && v >= 0;

interface Shelf {
  yStartMm: number;
  heightMm: number;
  usedWidthMm: number;
  items: Array<Omit<VacuumBedPlacement, "yInBedMm">>;
}

/**
 * Best-Shelf Decreasing layout on a PVC membrane roll (matching server-side `planVeneerRollLayout`),
 * partitioned by compatibility group so different colors/finishes never share the same vacuum bed.
 */
export function planVacuumRoll(
  pieces: readonly VeneerPiece[],
  config: VacuumRollConfig,
): VacuumRollPlanResult {
  const usableWidthMm = config.rollWidthMm - 2 * config.sideMarginMm;
  if (
    !positive(config.rollWidthMm) ||
    !positive(usableWidthMm) ||
    !positive(config.maxBedLengthMm) ||
    !nonnegative(config.sideMarginMm) ||
    !nonnegative(config.edgeAllowanceMm) ||
    !nonnegative(config.partGapMm)
  ) {
    return {
      beds: [],
      unplaced: pieces.map((p) => p.id),
      totalRequiredLengthMm: 0,
      totalRequiredMeters: 0,
      grossRollAreaSqM: 0,
      netPiecesAreaSqM: 0,
      wastePercent: 0,
      usableWidthMm: Math.max(0, usableWidthMm),
    };
  }

  const unplaced: string[] = [];
  const valid: VeneerPiece[] = [];
  for (const p of pieces) {
    if (positive(p.width) && positive(p.height)) {
      valid.push(p);
    } else {
      unplaced.push(p.id);
    }
  }

  const groups = new Map<string, { label: string; pieces: VeneerPiece[] }>();
  for (const p of valid) {
    const key = p.groupKey ?? p.group;
    const entry = groups.get(key) ?? { label: p.group, pieces: [] };
    entry.pieces.push(p);
    groups.set(key, entry);
  }

  const beds: VacuumBedLoad[] = [];
  let totalRequiredLengthMm = 0;
  let netAreaMm2 = 0;

  for (const groupEntry of groups.values()) {
    const sorted = [...groupEntry.pieces].sort(
      (a, b) =>
        b.width * b.height - a.width * a.height ||
        Math.max(b.width, b.height) - Math.max(a.width, a.height),
    );

    const shelves: Shelf[] = [];

    for (const piece of sorted) {
      const canRotate = config.allowRotation || piece.allowRotation;
      const normalW = piece.width + config.edgeAllowanceMm * 2;
      const normalL = piece.height + config.edgeAllowanceMm * 2;
      const rotW = piece.height + config.edgeAllowanceMm * 2;
      const rotL = piece.width + config.edgeAllowanceMm * 2;

      const candidates: Array<{ w: number; l: number; rotated: boolean }> = [];
      if (normalW <= usableWidthMm) {
        candidates.push({ w: normalW, l: normalL, rotated: false });
      }
      if (canRotate && rotW <= usableWidthMm && (rotW !== normalW || rotL !== normalL)) {
        candidates.push({ w: rotW, l: rotL, rotated: true });
      }

      if (candidates.length === 0) {
        unplaced.push(piece.id);
        continue;
      }

      let bestExisting: {
        shelf: Shelf;
        cand: { w: number; l: number; rotated: boolean };
        score: number;
      } | null = null;

      for (const shelf of shelves) {
        for (const cand of candidates) {
          const xNeeded =
            shelf.usedWidthMm === 0 ? cand.w : shelf.usedWidthMm + config.partGapMm + cand.w;
          if (xNeeded <= usableWidthMm) {
            const heightGrowth = Math.max(0, cand.l - shelf.heightMm);
            const leftoverWidth = usableWidthMm - xNeeded;
            const score = heightGrowth * 10000 + leftoverWidth;
            if (!bestExisting || score < bestExisting.score) {
              bestExisting = { shelf, cand, score };
            }
          }
        }
      }

      if (bestExisting) {
        const { shelf, cand } = bestExisting;
        const xMm =
          config.sideMarginMm +
          (shelf.usedWidthMm === 0 ? 0 : shelf.usedWidthMm + config.partGapMm);
        shelf.usedWidthMm = xMm - config.sideMarginMm + cand.w;
        shelf.heightMm = Math.max(shelf.heightMm, cand.l);
        shelf.items.push({
          id: piece.id,
          name: piece.name,
          barcode: piece.barcode,
          xMm,
          rawWidthMm: piece.width,
          rawHeightMm: piece.height,
          placedWidthMm: cand.w,
          placedLengthMm: cand.l,
          rotated: cand.rotated,
        });
      } else {
        candidates.sort((a, b) => a.l - b.l || usableWidthMm - a.w - (usableWidthMm - b.w));
        const chosen = candidates[0]!;
        const lastShelf = shelves[shelves.length - 1];
        const yStart = lastShelf ? lastShelf.yStartMm + lastShelf.heightMm + config.partGapMm : 0;
        shelves.push({
          yStartMm: yStart,
          heightMm: chosen.l,
          usedWidthMm: chosen.w,
          items: [
            {
              id: piece.id,
              name: piece.name,
              barcode: piece.barcode,
              xMm: config.sideMarginMm,
              rawWidthMm: piece.width,
              rawHeightMm: piece.height,
              placedWidthMm: chosen.w,
              placedLengthMm: chosen.l,
              rotated: chosen.rotated,
            },
          ],
        });
      }
      netAreaMm2 += piece.width * piece.height;
    }

    let bedOriginY = 0;
    let currentBedUsedLen = 0;
    let currentBedPlacements: VacuumBedPlacement[] = [];
    let groupRollLengthMm = 0;

    for (const shelf of shelves) {
      if (
        currentBedPlacements.length > 0 &&
        shelf.yStartMm + shelf.heightMm - bedOriginY > config.maxBedLengthMm
      ) {
        beds.push({
          bedIndex: beds.length + 1,
          group: groupEntry.label,
          widthMm: config.rollWidthMm,
          usedLengthMm: Math.round(currentBedUsedLen),
          pieces: currentBedPlacements,
        });
        bedOriginY = shelf.yStartMm;
        currentBedPlacements = [];
        currentBedUsedLen = 0;
      }

      const shelfYInBed = shelf.yStartMm - bedOriginY;
      currentBedUsedLen = Math.max(currentBedUsedLen, shelfYInBed + shelf.heightMm);
      groupRollLengthMm = Math.max(groupRollLengthMm, shelf.yStartMm + shelf.heightMm);

      for (const item of shelf.items) {
        currentBedPlacements.push({
          ...item,
          yInBedMm: Math.round(shelfYInBed),
        });
      }
    }

    if (currentBedPlacements.length > 0) {
      beds.push({
        bedIndex: beds.length + 1,
        group: groupEntry.label,
        widthMm: config.rollWidthMm,
        usedLengthMm: Math.round(currentBedUsedLen),
        pieces: currentBedPlacements,
      });
    }

    totalRequiredLengthMm += Math.round(groupRollLengthMm);
  }

  const totalRequiredMeters = Number((totalRequiredLengthMm / 1000).toFixed(2));
  const netPiecesAreaSqM = Number((netAreaMm2 / 1_000_000).toFixed(3));
  const grossRollAreaSqM = Number(
    ((config.rollWidthMm * totalRequiredLengthMm) / 1_000_000).toFixed(3),
  );
  const wastePercent =
    grossRollAreaSqM > 0
      ? Number(
          (
            Math.max(0, (grossRollAreaSqM - netPiecesAreaSqM) / grossRollAreaSqM) * 100
          ).toFixed(1),
        )
      : 0;

  return {
    beds,
    unplaced,
    totalRequiredLengthMm,
    totalRequiredMeters,
    grossRollAreaSqM,
    netPiecesAreaSqM,
    wastePercent,
    usableWidthMm,
  };
}
