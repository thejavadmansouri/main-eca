import type { SolvedLinearTrimResult } from './trim-solver.js';

export interface LinearTrimCostRates {
  sheetPerSqMRial: number;
  doublingPerLinearMeterRial: number;
  cncProfilePerLinearMeterRial: number;
  molderPerLinearMeterRial: number;
  solidWoodPerCubicMeterRial: number;
  miterCutPerEndRial: number;
  polyurethanePerSqMRial: number;
  vacuumMembranePerSqMRial: number;
  naturalVeneerPerSqMRial: number;
  lightLinerPerLinearMeterRial: number;
  waterproofSealPerLinearMeterRial: number;
  marginPct: number;
}

export const DEFAULT_LINEAR_TRIM_COST_RATES: Readonly<LinearTrimCostRates> = {
  sheetPerSqMRial: 14_500_000,
  doublingPerLinearMeterRial: 1_800_000,
  cncProfilePerLinearMeterRial: 1_200_000,
  molderPerLinearMeterRial: 950_000,
  solidWoodPerCubicMeterRial: 420_000_000,
  miterCutPerEndRial: 350_000,
  polyurethanePerSqMRial: 9_500_000,
  vacuumMembranePerSqMRial: 7_200_000,
  naturalVeneerPerSqMRial: 6_500_000,
  lightLinerPerLinearMeterRial: 4_200_000,
  waterproofSealPerLinearMeterRial: 650_000,
  marginPct: 25,
};

export interface LinearTrimCostSummary {
  orderedLinearMeters: number;
  finishedLinearMeters: number;
  sheetMaterialCost: number;
  doublingLaborCost: number;
  cncMachiningCost: number;
  miterJoinCost: number;
  coatingCost: number;
  consumablesCost: number;
  totalFactoryCost: number;
  costPerLinearMeter: number;
  suggestedSalePricePerLinearMeter: number;
  suggestedTotalSalePrice: number;
}

const r0 = (n: number): number => Math.round(n);
const r3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;

export function computeLinearTrimCostSummary(
  solved: SolvedLinearTrimResult,
  ratesOverride: Partial<LinearTrimCostRates> = {},
): LinearTrimCostSummary {
  const rates: LinearTrimCostRates = {
    ...DEFAULT_LINEAR_TRIM_COST_RATES,
    ...ratesOverride,
  };

  const orderedLinearMeters = r3(Math.max(0, solved.totalOrderedLengthMm) / 1000);
  const finishedLinearMeters = r3(Math.max(0, solved.totalFinishedLengthMm) / 1000);
  const areaSqM = Math.max(0, solved.summary.totalRawSheetAreaSqM);

  const sheetMaterialCost = r0(areaSqM * rates.sheetPerSqMRial);
  const solidWoodCost = r0((solved.summary.solidWoodVolumeM3 ?? 0) * rates.solidWoodPerCubicMeterRial);

  const doublingMeters = solved.summary.requiresDoublingGlue ? finishedLinearMeters : 0;
  const doublingLaborCost = r0(doublingMeters * rates.doublingPerLinearMeterRial);

  const hasCncProfile = solved.sheetParts.some(p => p.requiresCnc);
  const hasMolderProfile = solved.sheetParts.some(p => p.requiresMolder);
  const cncMachiningCost = r0(
    (hasCncProfile ? finishedLinearMeters * rates.cncProfilePerLinearMeterRial : 0) +
      (hasMolderProfile ? finishedLinearMeters * rates.molderPerLinearMeterRial : 0),
  );

  let miterEnds = 0;
  for (const st of solved.sticks) {
    const ends = (st.leftEnd !== 'SQUARE_90' ? 1 : 0) + (st.rightEnd !== 'SQUARE_90' ? 1 : 0);
    miterEnds += ends * st.quantity;
  }
  const hasMiterBacker = solved.sheetParts.some(p => p.hasMiter45);
  if (miterEnds === 0 && hasMiterBacker) {
    miterEnds = solved.summary.stickCount * 2;
  }
  const miterJoinCost = r0(miterEnds * rates.miterCutPerEndRial);

  let visibleAreaSqM = 0;
  for (const sp of solved.sheetParts) {
    if (sp.materialRole === 'VISIBLE_FACADE') {
      visibleAreaSqM += ((sp.finishedLengthMm * sp.finishedWidthMm) / 1_000_000) * sp.quantity;
    }
  }
  const coatingRate =
    solved.spec.coatingMode === 'POLYURETHANE'
      ? rates.polyurethanePerSqMRial
      : solved.spec.coatingMode === 'PVC_MEMBRANE'
        ? rates.vacuumMembranePerSqMRial
        : solved.spec.coatingMode === 'NATURAL_VENEER'
          ? rates.naturalVeneerPerSqMRial
          : 0;
  const coatingCost = r0(visibleAreaSqM * coatingRate);

  let consumablesCost = 0;
  for (const cons of solved.consumables) {
    const perM =
      cons.kind === 'LIGHT_LINER'
        ? rates.lightLinerPerLinearMeterRial
        : rates.waterproofSealPerLinearMeterRial;
    consumablesCost += r0(cons.linearMeters * perM);
  }

  const totalFactoryCost = r0(
    sheetMaterialCost +
      solidWoodCost +
      doublingLaborCost +
      cncMachiningCost +
      miterJoinCost +
      coatingCost +
      consumablesCost,
  );
  const divisor = orderedLinearMeters > 0 ? orderedLinearMeters : finishedLinearMeters > 0 ? finishedLinearMeters : 1;
  const costPerLinearMeter = r0(totalFactoryCost / divisor);
  const multiplier = 1 + Math.max(0, rates.marginPct) / 100;
  const suggestedSalePricePerLinearMeter = r0(costPerLinearMeter * multiplier);
  const suggestedTotalSalePrice = r0(totalFactoryCost * multiplier);

  return {
    orderedLinearMeters,
    finishedLinearMeters,
    sheetMaterialCost,
    doublingLaborCost,
    cncMachiningCost,
    miterJoinCost,
    coatingCost,
    consumablesCost,
    totalFactoryCost,
    costPerLinearMeter,
    suggestedSalePricePerLinearMeter,
    suggestedTotalSalePrice,
  };
}
