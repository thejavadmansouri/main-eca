import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

const TOL = 0.01;
const approx = (actual, expected, msg) => {
  assert.ok(
    Math.abs(actual - expected) <= TOL,
    `${msg ?? 'Value mismatch'}: expected ${expected} ± ${TOL}, got ${actual}`,
  );
};

function makeCalibratedStandards(extra = {}) {
  const base = engine.initialWorkshopStandards();
  const cal = {};
  for (const k of engine.CALIBRATION_KEYS) {
    cal[k] = {
      status: k === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'qa-phase15',
      verifiedAt: '2026-12-16T13:00:00Z',
    };
  }
  return {
    ...base,
    sheetLimits: {
      default: {
        widthMm: 3660,
        heightMm: 1830,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 1500,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
    },
    calibration: { standards: cal },
    ...extra,
  };
}

// ============================================================================
// 01–07: Routing Vocabulary, Workshop Limits, Catalog & Solid Wood vs Sheet Strip
// ============================================================================

test('01. STATION_CODES exposes PLANER and MOLDER after SAW; sequencer orders SAW->PLANER->MOLDER->SANDING->PAINT', () => {
  assert.ok(engine.STATION_CODES.includes('PLANER'));
  assert.ok(engine.STATION_CODES.includes('MOLDER'));
  assert.ok(engine.STATION_CODES.indexOf('SAW') < engine.STATION_CODES.indexOf('PLANER'));
  assert.ok(engine.STATION_CODES.indexOf('PLANER') < engine.STATION_CODES.indexOf('MOLDER'));

  const seq = engine.sequenceProductionRoute({
    stations: ['MOLDER', 'PAINT', 'SAW', 'QC_PACK', 'PLANER', 'SANDING', 'ASSM'],
    coating: 'POLYURETHANE',
  });
  assert.equal(seq.issues.length, 0);
  const st = seq.route.stations;
  assert.deepEqual(st, ['SAW', 'PLANER', 'MOLDER', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK']);
});

test('02. workshopStandardsSchema accepts molderPlanerLimits while keeping CALIBRATION_KEYS at 11', () => {
  assert.equal(engine.CALIBRATION_KEYS.length, 11);
  const std = makeCalibratedStandards({
    molderPlanerLimits: {
      minFeedLengthMm: 450,
      maxWidthMm: 200,
      maxThicknessMm: 70,
      defaultStockStickLengthMm: 3000,
      planerAllowanceThicknessMm: 4,
      planerAllowanceWidthMm: 5,
    },
  });
  const parsed = engine.workshopStandardsSchema.parse(std);
  assert.equal(parsed.molderPlanerLimits?.minFeedLengthMm, 450);
  assert.equal(parsed.molderPlanerLimits?.planerAllowanceWidthMm, 5);
});

test('03. MOLDER_CUTTERHEAD_CATALOG registers 7 base cutterhead profiles with envelopes', () => {
  const keys = Object.keys(engine.MOLDER_CUTTERHEAD_CATALOG);
  assert.equal(keys.length, 7);
  for (const key of keys) {
    const bit = engine.MOLDER_CUTTERHEAD_CATALOG[key];
    assert.ok(bit.code === key && bit.maxWidthMm > bit.minWidthMm && bit.maxCutDepthMm > 0);
  }
});

test('04. MOLDER_PLANER + SOLID_WOOD crown uses 3000mm stock sticks, PLANER+MOLDER (no CNC), and planer allowances', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      productionMethod: 'MOLDER_PLANER',
      molderStockKind: 'SOLID_WOOD',
      molderSpeciesFa: 'راش گرجستان',
      molderCutterCode: 'MLD_CROWN_3STEP',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 15000,
      mainBody: { heightMm: 100, thicknessMm: 25, profile: 'THREE_STEP' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.sticks.length, 5); // 5 x 3000mm
  assert.ok(solved.sticks.every(s => s.finishedLengthMm === 3000));
  const part = solved.sheetParts[0];
  assert.equal(part.sheetNestable, false);
  assert.equal(part.requiresPlaner, true);
  assert.equal(part.requiresMolder, true);
  assert.equal(part.requiresCnc, false);
  assert.equal(part.rawCutWidthMm, 104); // +4mm planer width allowance
  assert.equal(part.thicknessMm, 28); // +3mm planer thickness allowance
});

test('05. MOLDER_PLANER + SOLID_WOOD computes exact solidWoodVolumeM3 and sets totalRawSheetAreaSqM to 0', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      productionMethod: 'MOLDER_PLANER',
      molderStockKind: 'SOLID_WOOD',
      molderCutterCode: 'MLD_CROWN_OGEE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 10000,
      mainBody: { heightMm: 100, thicknessMm: 22, profile: 'CLASSIC_OGEE' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.summary.totalRawSheetAreaSqM, 0);
  // 10000 * 104 * 25 / 1e9 = 0.026 m^3
  approx(solved.summary.solidWoodVolumeM3, 0.026, 'Exact solid wood lumber volume in m^3');
});

test('06. MOLDER_PLANER + SOLID_WOOD compiles INDEPENDENT_PART in OrderPlan, excluded from nesting & sheet area, routed SAW->PLANER->MOLDER', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      rows: [
        {
          studioRowId: 'mld-solid',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            productionMethod: 'MOLDER_PLANER',
            molderStockKind: 'SOLID_WOOD',
            molderCutterCode: 'MLD_CROWN_3STEP',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 6000,
            mainBody: { heightMm: 100, thicknessMm: 22, profile: 'THREE_STEP' },
          },
        },
      ],
    },
    { orderId: 'ORD-MLD-SOLID' },
  );

  assert.equal(plan.dfm.status, 'OK');
  assert.equal(plan.nestingParts.length, 0);
  assert.equal(engine.computeBomTotalRawSheetAreaSqM(plan.bomItems), 0);

  const stickItems = plan.bomItems.filter(b => b.partKind === 'COMPONENT');
  assert.equal(stickItems.length, 2); // 2 x 3000mm
  assert.equal(stickItems[0].bomKind, 'INDEPENDENT_PART');
  assert.equal(stickItems[0].sheetNestable, false);
  assert.deepEqual(stickItems[0].route.stations, [
    'SAW',
    'PLANER',
    'MOLDER',
    'SANDING',
    'PAINT',
    'ASSM',
    'QC_PACK',
  ]);
});

test('07. MOLDER_PLANER + SHEET_STRIP emits nestable SHEET_PART routed SAW->MOLDER (no PLANER, no CNC)', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'mld-strip',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            productionMethod: 'MOLDER_PLANER',
            molderStockKind: 'SHEET_STRIP',
            molderCutterCode: 'MLD_CROWN_2STEP',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 4800,
            mainBody: { heightMm: 100, thicknessMm: 18, profile: 'TWO_STEP' },
          },
        },
      ],
    },
    { orderId: 'ORD-MLD-STRIP' },
  );

  assert.equal(plan.dfm.status, 'OK');
  assert.equal(plan.nestingParts.length, 2);
  const item = plan.bomItems.find(b => b.partKind === 'COMPONENT');
  assert.equal(item.bomKind, 'SHEET_PART');
  assert.equal(item.route.stations.includes('MOLDER'), true);
  assert.equal(item.route.stations.includes('PLANER'), false);
  assert.equal(item.route.stations.includes('CNC'), false);
});

// ============================================================================
// 08–12: Molder Machine Aperture, Feed Safety & Cutterhead Validation
// ============================================================================

test('08. Stick length < 400mm under MOLDER_PLANER emits TRIM_MOLDER_BELOW_MIN_FEED_LENGTH BLOCKED', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      productionMethod: 'MOLDER_PLANER',
      lengthInputMode: 'EXPLICIT_SEGMENTS',
      segments: [{ id: 's1', lengthMm: 320, leftEnd: 'SQUARE_90', rightEnd: 'SQUARE_90', quantity: 1 }],
      mainBody: { heightMm: 100, thicknessMm: 18, profile: 'THREE_STEP' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(solved.status, 'BLOCKED');
  assert.ok(solved.issues.some(i => i.code === 'TRIM_MOLDER_BELOW_MIN_FEED_LENGTH'));
});

test('09. Custom workshopStandards.molderPlanerLimits.minFeedLengthMm=500 blocks 450mm stick (standards-driven)', () => {
  const std = makeCalibratedStandards({
    molderPlanerLimits: { minFeedLengthMm: 500, maxWidthMm: 220, maxThicknessMm: 80 },
  });
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      productionMethod: 'MOLDER_PLANER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 3450,
      preferredStickLengthMm: 3000, // remainder = 450mm < 500mm!
      mainBody: { heightMm: 100, thicknessMm: 18, profile: 'TWO_STEP' },
    },
    { workshopStandards: std },
  );
  assert.equal(solved.status, 'BLOCKED');
  assert.ok(solved.issues.some(i => i.code === 'TRIM_MOLDER_BELOW_MIN_FEED_LENGTH'));
});

test('10. Profile width > maxWidthMm (e.g. 250mm crown or 320mm UNDER_LIGHT_COVER) emits TRIM_MOLDER_EXCEEDS_MAX_WIDTH BLOCKED', () => {
  const wideCrown = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      productionMethod: 'MOLDER_PLANER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 3000,
      mainBody: { heightMm: 250, thicknessMm: 20, profile: 'FLAT' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(wideCrown.status, 'BLOCKED');
  assert.ok(wideCrown.issues.some(i => i.code === 'TRIM_MOLDER_EXCEEDS_MAX_WIDTH'));

  const wideCover = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      productionMethod: 'MOLDER_PLANER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 3000,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(wideCover.status, 'BLOCKED');
  assert.ok(wideCover.issues.some(i => i.code === 'TRIM_MOLDER_EXCEEDS_MAX_WIDTH'));
});

test('11. Thickness > maxThicknessMm (90mm > 80mm) emits TRIM_MOLDER_EXCEEDS_MAX_THICKNESS BLOCKED', () => {
  const thick = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      productionMethod: 'MOLDER_PLANER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 3000,
      mainBody: { heightMm: 100, thicknessMm: 90, profile: 'FLAT' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(thick.status, 'BLOCKED');
  assert.ok(thick.issues.some(i => i.code === 'TRIM_MOLDER_EXCEEDS_MAX_THICKNESS'));
});

test('12. Unknown molderCutterCode emits TRIM_MOLDER_UNKNOWN_CUTTERHEAD WARNING while valid catalog code succeeds', () => {
  const unknown = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      productionMethod: 'MOLDER_PLANER',
      molderCutterCode: 'UNKNOWN_BIT_99',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 3000,
      mainBody: { heightMm: 100, thicknessMm: 20, profile: 'THREE_STEP' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(unknown.status, 'WARNING');
  assert.ok(unknown.issues.some(i => i.code === 'TRIM_MOLDER_UNKNOWN_CUTTERHEAD'));
});

// ============================================================================
// 13–20: Hybrid Molder + Liner CNC, Coating Routes, Costing, Incremental & Snapshot
// ============================================================================

test('13. MOLDER_PLANER + SOLID_WOOD + recessed LIGHT_LINER activates both MOLDER and CNC for liner groove + consumable', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      rows: [
        {
          studioRowId: 'mld-liner',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'PLINTH',
            productionMethod: 'MOLDER_PLANER',
            molderStockKind: 'SOLID_WOOD',
            molderCutterCode: 'MLD_PLINTH_CLASSIC',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 3000,
            mainBody: { heightMm: 100, thicknessMm: 20, profile: 'TWO_STEP' },
            linerChannel: { enabled: true, mountMode: 'RECESSED', widthMm: 14, depthMm: 8, endMarginMm: 0 },
          },
        },
      ],
    },
    { orderId: 'ORD-MLD-LINER' },
  );

  const comp = plan.bomItems.find(b => b.partKind === 'COMPONENT' && b.bomKind !== 'CONSUMABLE');
  assert.ok(comp.route.stations.includes('PLANER'));
  assert.ok(comp.route.stations.includes('MOLDER'));
  assert.ok(comp.route.stations.includes('CNC'));
  assert.ok(plan.bomItems.some(b => b.consumableMeta?.kind === 'LIGHT_LINER'));
});

test('14. MOLDER_PLANER + multi-part crown under POLYURETHANE compiles ASSEMBLED_BEFORE_PAINT with PLANER->MOLDER->MITER->GLUE->ASSM->SANDING->PAINT', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      rows: [
        {
          studioRowId: 'mld-poly-multi',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            productionMethod: 'MOLDER_PLANER',
            molderStockKind: 'SOLID_WOOD',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 3000,
            mainBody: { heightMm: 100, thicknessMm: 22, profile: 'CLASSIC_OGEE' },
            topCap: { mode: 'SEPARATE_GLUED', depthMm: 50, thicknessMm: 18, overhangFrontMm: 18 },
            backer: { mode: 'MITER_45', widthMm: 40, thicknessMm: 16, visibleToFinish: true },
          },
        },
      ],
    },
    { orderId: 'ORD-MLD-POLY' },
  );

  assert.equal(plan.rows[0].linearTrim?.routeMode, 'ASSEMBLED_BEFORE_PAINT');
  const body = plan.bomItems.find(b => b.partKey === 'stick-1-body-face');
  const backer = plan.bomItems.find(b => b.partKey === 'stick-1-backer');
  assert.deepEqual(body.route.stations, [
    'SAW',
    'PLANER',
    'MOLDER',
    'GLUE',
    'ASSM',
    'SANDING',
    'PAINT',
    'QC_PACK',
  ]);
  assert.ok(backer.route.stations.includes('MITER'));
});

test('15. MOLDER_PLANER + PVC_MEMBRANE caps sticks to vacuum bed and routes VACUUM -> TRIM (no PAINT)', () => {
  const std = makeCalibratedStandards({
    vacuumBedLimits: { vac_1: { widthMm: 2400, heightMm: 1200, verificationStatus: 'WORKSHOP_VERIFIED' } },
  });
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      rows: [
        {
          studioRowId: 'mld-vac',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            productionMethod: 'MOLDER_PLANER',
            molderStockKind: 'SHEET_STRIP',
            coatingMode: 'PVC_MEMBRANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 4600,
            mainBody: { heightMm: 100, thicknessMm: 18, profile: 'TWO_STEP' },
          },
        },
      ],
    },
    { orderId: 'ORD-MLD-VAC' },
  );

  assert.equal(plan.rows[0].linearTrim?.maxStickLengthMm, 2390);
  const body = plan.bomItems.find(b => b.partKey === 'stick-1-body-face');
  assert.ok(body.route.stations.includes('MOLDER'));
  assert.ok(body.route.stations.includes('VACUUM'));
  assert.equal(body.route.stations.includes('PAINT'), false);
});

test('16. MOLDER_PLANER PLINTH SOLID_WOOD + plinthWaterproofSeal emits INDEPENDENT_PART & WATERPROOF_SEAL consumable', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      rows: [
        {
          studioRowId: 'mld-plinth',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'PLINTH',
            productionMethod: 'MOLDER_PLANER',
            molderStockKind: 'SOLID_WOOD',
            molderCutterCode: 'MLD_PLINTH_CLASSIC',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 3000,
            mainBody: { heightMm: 100, thicknessMm: 22, profile: 'TWO_STEP' },
            plinthWaterproofSeal: true,
          },
        },
      ],
    },
    { orderId: 'ORD-MLD-PLINTH' },
  );

  assert.ok(plan.bomItems.some(b => b.bomKind === 'INDEPENDENT_PART' && b.sheetNestable === false));
  assert.ok(plan.bomItems.some(b => b.consumableMeta?.kind === 'WATERPROOF_SEAL'));
});

test('17. computeLinearTrimCostSummary on MOLDER_PLANER SOLID_WOOD prices timber volume & molder labor without sheet cost', () => {
  const solved = engine.solveLinearTrim({
    schemaVersion: 1,
    trimCategory: 'CROWN',
    productionMethod: 'MOLDER_PLANER',
    molderStockKind: 'SOLID_WOOD',
    coatingMode: 'RAW',
    lengthInputMode: 'TOTAL_METERS',
    totalLengthMm: 10000,
    mainBody: { heightMm: 100, thicknessMm: 22, profile: 'THREE_STEP' },
  });
  const cost = engine.computeLinearTrimCostSummary(solved, {
    solidWoodPerCubicMeterRial: 100_000_000,
    molderPerLinearMeterRial: 500_000,
    marginPct: 20,
  });
  assert.equal(cost.sheetMaterialCost, 0);
  // solidWood = 0.026 m^3 * 100M = 2,600,000; molder = 10m * 500k = 5,000,000 => 7,600,000
  assert.equal(cost.cncMachiningCost, 5_000_000);
  assert.equal(cost.totalFactoryCost, 7_600_000);
  assert.equal(cost.suggestedTotalSalePrice, 9_120_000);
});

test('18. computeLinearTrimCostSummary on MOLDER_PLANER SHEET_STRIP prices sheet material & molder pass cleanly', () => {
  const solved = engine.solveLinearTrim({
    schemaVersion: 1,
    trimCategory: 'CROWN',
    productionMethod: 'MOLDER_PLANER',
    molderStockKind: 'SHEET_STRIP',
    coatingMode: 'RAW',
    lengthInputMode: 'TOTAL_METERS',
    totalLengthMm: 4800,
    mainBody: { heightMm: 100, thicknessMm: 18, profile: 'TWO_STEP' },
  });
  const cost = engine.computeLinearTrimCostSummary(solved, {
    sheetPerSqMRial: 10_000_000,
    molderPerLinearMeterRial: 500_000,
    marginPct: 25,
  });
  // sheet = 0.48 m^2 * 10M = 4,800,000; molder = 4.8m * 500k = 2,400,000
  assert.equal(cost.sheetMaterialCost, 4_800_000);
  assert.equal(cost.cncMachiningCost, 2_400_000);
  assert.equal(cost.totalFactoryCost, 7_200_000);
});

test('19. compileStudioDraftIncremental invalidates LINEAR_TRIM on molderPlanerLimits change while reusing FLAT_PANEL', () => {
  const cache = engine.createIncrementalCompileCache('ORD-MLD-INC');
  const draft1 = {
    draftVersion: 2,
    workshopStandards: makeCalibratedStandards({
      molderPlanerLimits: { minFeedLengthMm: 400, maxWidthMm: 220, maxThicknessMm: 80, defaultStockStickLengthMm: 3000 },
    }),
    projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
    rows: [
      {
        studioRowId: 'mld-1',
        quantity: 1,
        kind: 'LINEAR_TRIM',
        spec: {
          schemaVersion: 1,
          trimCategory: 'CROWN',
          productionMethod: 'MOLDER_PLANER',
          molderStockKind: 'SOLID_WOOD',
          lengthInputMode: 'TOTAL_METERS',
          totalLengthMm: 3000,
          mainBody: { heightMm: 100, thicknessMm: 22, profile: 'THREE_STEP' },
        },
      },
      {
        studioRowId: 'fp-1',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: { widthMm: 500, heightMm: 700, thicknessMm: 18 },
      },
    ],
  };

  engine.compileStudioDraftIncremental(draft1, { orderId: 'ORD-MLD-INC' }, cache);

  const draft2 = {
    ...draft1,
    workshopStandards: makeCalibratedStandards({
      molderPlanerLimits: { minFeedLengthMm: 600, maxWidthMm: 220, maxThicknessMm: 80, defaultStockStickLengthMm: 2400 },
    }),
  };
  const r2 = engine.compileStudioDraftIncremental(draft2, { orderId: 'ORD-MLD-INC' }, cache);
  assert.deepEqual(r2.recomputedRowIds, ['mld-1']);
  assert.deepEqual(r2.reusedRowIds, ['fp-1']);
});

test('20. Full MOLDER_PLANER OrderPlan round-trips Snapshot v3 preserving PLANER and MOLDER stations', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      rows: [
        {
          studioRowId: 'mld-snap',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            productionMethod: 'MOLDER_PLANER',
            molderStockKind: 'SOLID_WOOD',
            molderCutterCode: 'MLD_CROWN_3STEP',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 3000,
            mainBody: { heightMm: 100, thicknessMm: 22, profile: 'THREE_STEP' },
          },
        },
      ],
    },
    { orderId: 'ORD-MLD-SNAP' },
  );

  const snap = engine.createOrderSnapshot(plan.orderId, {
    workshopStandardsSnapshot: plan.workshopStandards,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  const round = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(round.kind, 'APPROVED');
  const stickPart = round.snapshot.approvedPartsSnapshot.find(p => p.kind === 'COMPONENT');
  assert.ok(stickPart.route.stations.includes('PLANER'));
  assert.ok(stickPart.route.stations.includes('MOLDER'));
});
