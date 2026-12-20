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
      verifiedBy: 'qa-phase14',
      verifiedAt: '2026-12-16T12:00:00Z',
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
// 01–07: Built-in TRIM_STYLE Samples KS15–KS20 & Template Snapshot Schema
// ============================================================================

const TRIM_SAMPLE_CODES = ['KS15', 'KS16', 'KS17', 'KS18', 'KS19', 'KS20'];

for (let idx = 0; idx < TRIM_SAMPLE_CODES.length; idx++) {
  const code = TRIM_SAMPLE_CODES[idx];
  test(`0${idx + 1}. Built-in TRIM_STYLE sample ${code} builds LINEAR_TRIM row, compiles non-BLOCKED, and renders SVG preview`, () => {
    const def = engine.getKardoSampleDefinition(code);
    assert.equal(def.templateType, 'TRIM_STYLE');
    assert.equal(def.displayCategory, 'LINEAR_TRIM');

    const row = engine.buildKardoSampleRow(code, `row-${code.toLowerCase()}`);
    assert.equal(row.kind, 'LINEAR_TRIM');

    const std = makeCalibratedStandards(
      code === 'KS17'
        ? { vacuumBedLimits: { vac_1: { widthMm: 2400, heightMm: 1200, verificationStatus: 'WORKSHOP_VERIFIED' } } }
        : {},
    );
    const plan = engine.compileStudioDraftToOrderPlan(
      {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
        rows: [row],
      },
      { orderId: `ORD-${code}` },
    );
    assert.notEqual(plan.dfm.status, 'BLOCKED', `${code} blocked: ${JSON.stringify(plan.dfm.issues)}`);

    const svg = engine.generateSampleSvgPreview(code);
    assert.ok(svg.includes(`data-sample-code="${code}"`));
    assert.ok(svg.includes('<path'), `${code} SVG should render cross-section path`);
  });
}

test('07. appliedTemplateSnapshotSchema accepts TRIM_STYLE category & templateType', () => {
  const parsed = engine.appliedTemplateSnapshotSchema.parse({
    templateId: 'tpl-ks15',
    code: 'KS15',
    nameFa: 'تاج سه‌پله ۱۰ سانت',
    level: 'KARDO_DEFAULT',
    category: 'TRIM_STYLE',
    templateType: 'TRIM_STYLE',
    schemaVersion: 1,
    appliedAtIso: '2026-12-16T12:00:00Z',
    payloadSnapshot: { studioRow: engine.buildKardoSampleRow('KS15') },
  });
  assert.equal(parsed.category, 'TRIM_STYLE');
  assert.equal(parsed.templateType, 'TRIM_STYLE');
});

// ============================================================================
// 08–12: Linear-Meter Costing & Suggested Sale Price Engine
// ============================================================================

test('08. computeLinearTrimCostSummary on KS15 (15m simple crown) computes exact per-meter & total costs', () => {
  const row = engine.buildKardoSampleRow('KS15');
  const solved = engine.solveLinearTrim(row.spec, { workshopStandards: makeCalibratedStandards() });
  const cost = engine.computeLinearTrimCostSummary(solved);

  assert.equal(cost.orderedLinearMeters, 15);
  assert.equal(cost.doublingLaborCost, 0);
  assert.ok(cost.sheetMaterialCost > 0);
  assert.ok(cost.cncMachiningCost > 0);
  assert.ok(cost.coatingCost > 0);
  assert.equal(cost.totalFactoryCost, cost.sheetMaterialCost + cost.cncMachiningCost + cost.coatingCost);
  assert.equal(cost.costPerLinearMeter, Math.round(cost.totalFactoryCost / 15));
  assert.ok(cost.suggestedSalePricePerLinearMeter > cost.costPerLinearMeter);
});

test('09. computeLinearTrimCostSummary on KS16 (doubled classic crown + miter backer) includes doublingLaborCost & miterJoinCost', () => {
  const simple = engine.solveLinearTrim(engine.buildKardoSampleRow('KS15').spec, { workshopStandards: makeCalibratedStandards() });
  const doubled = engine.solveLinearTrim(engine.buildKardoSampleRow('KS16').spec, { workshopStandards: makeCalibratedStandards() });

  const cSimple = engine.computeLinearTrimCostSummary(simple);
  const cDoubled = engine.computeLinearTrimCostSummary(doubled);

  assert.ok(cDoubled.doublingLaborCost > 0);
  assert.ok(cDoubled.miterJoinCost > 0);
  assert.ok(cDoubled.costPerLinearMeter > cSimple.costPerLinearMeter);
});

test('10. computeLinearTrimCostSummary on KS18 (plinth + liner + waterproof seal) prices both consumables', () => {
  const solved = engine.solveLinearTrim(engine.buildKardoSampleRow('KS18').spec, { workshopStandards: makeCalibratedStandards() });
  const cost = engine.computeLinearTrimCostSummary(solved);

  assert.ok(cost.consumablesCost > 0);
  assert.equal(solved.consumables.length, 2);
});

test('11. computeLinearTrimCostSummary respects custom LinearTrimCostRates & marginPct=40', () => {
  const solved = engine.solveLinearTrim(engine.buildKardoSampleRow('KS15').spec, { workshopStandards: makeCalibratedStandards() });
  const cost = engine.computeLinearTrimCostSummary(solved, {
    sheetPerSqMRial: 10_000_000,
    cncProfilePerLinearMeterRial: 1_000_000,
    polyurethanePerSqMRial: 5_000_000,
    marginPct: 40,
  });

  approx(cost.suggestedTotalSalePrice / cost.totalFactoryCost, 1.4, '40% markup multiplier');
});

test('12. computeLinearTrimCostSummary on RAW unprofiled flat strip produces zero CNC, doubling, miter & coating cost', () => {
  const solved = engine.solveLinearTrim({
    schemaVersion: 1,
    trimCategory: 'PLINTH',
    coatingMode: 'RAW',
    lengthInputMode: 'TOTAL_METERS',
    totalLengthMm: 2000,
    mainBody: { heightMm: 100, thicknessMm: 16, profile: 'FLAT' },
  });
  const cost = engine.computeLinearTrimCostSummary(solved);
  assert.equal(cost.doublingLaborCost, 0);
  assert.equal(cost.cncMachiningCost, 0);
  assert.equal(cost.miterJoinCost, 0);
  assert.equal(cost.coatingCost, 0);
  assert.equal(cost.consumablesCost, 0);
  assert.equal(cost.totalFactoryCost, cost.sheetMaterialCost);
});

// ============================================================================
// 13–20: PARAMETRIC_ASSEMBLY attachedTrims Integration & Snapshot / Hash
// ============================================================================

test('13. buildParametricFurnitureAssembly attachedTrims.crown (FRONT_ONLY) uses perimeter = L and adds crown on layer-facade', () => {
  const built = engine.buildParametricFurnitureAssembly({
    subKind: 'COFFEE_BAR',
    totalLengthMm: 1800,
    totalDepthMm: 600,
    totalHeightMm: 2200,
    attachedTrims: {
      crown: { enabled: true, wrapSides: 'FRONT_ONLY', heightMm: 100, profile: 'THREE_STEP' },
    },
  });

  assert.equal(built.metadata.attachedTrims?.crown?.totalOrderedLengthMm, 1800);
  assert.ok(built.spec.parts.some(p => p.partId === 'part-attached-crown-front' && p.layerId === 'layer-facade'));
});

test('14. buildParametricFurnitureAssembly attachedTrims.crown (THREE_SIDED) computes perimeter L + 2*D & 2 corners', () => {
  const built = engine.buildParametricFurnitureAssembly({
    subKind: 'COFFEE_BAR',
    totalLengthMm: 1800,
    totalDepthMm: 600,
    totalHeightMm: 2200,
    attachedTrims: {
      crown: { enabled: true, wrapSides: 'THREE_SIDED', heightMm: 100, profile: 'THREE_STEP' },
    },
  });

  assert.equal(built.metadata.attachedTrims?.crown?.totalOrderedLengthMm, 3000);
  assert.equal(built.metadata.attachedTrims?.crown?.spec.cornerCount90, 2);
});

test('15. computeTrimPerimeterMm handles FRONT_AND_LEFT and FRONT_AND_RIGHT = L + D', () => {
  assert.equal(engine.computeTrimPerimeterMm(1800, 600, 'FRONT_AND_LEFT'), 2400);
  assert.equal(engine.computeTrimPerimeterMm(1800, 600, 'FRONT_AND_RIGHT'), 2400);
});

test('16. buildParametricFurnitureAssembly attachedTrims.plinthTrim emits recessed liner & waterproof seal metadata', () => {
  const built = engine.buildParametricFurnitureAssembly({
    subKind: 'COFFEE_BAR',
    totalLengthMm: 1600,
    totalDepthMm: 550,
    totalHeightMm: 2100,
    attachedTrims: {
      plinthTrim: { enabled: true, wrapSides: 'FRONT_ONLY', linerEnabled: true, waterproofSeal: true },
    },
  });

  const pt = built.metadata.attachedTrims?.plinthTrim;
  assert.ok(pt);
  assert.equal(pt.consumables.length, 2);
  assert.ok(built.spec.parts.some(p => p.partId === 'part-attached-plinth-trim'));
});

test('17. buildParametricFurnitureAssembly attachedTrims.underLight (COVER_PANEL, flangedFlush) attaches cover panel cleanly', () => {
  const built = engine.buildParametricFurnitureAssembly({
    subKind: 'DECOR',
    totalLengthMm: 1200,
    totalDepthMm: 350,
    totalHeightMm: 2100,
    attachedTrims: {
      underLight: { enabled: true, kind: 'COVER_PANEL', heightOrDepthMm: 320, linerEnabled: true, flangedFlush: true },
    },
  });

  const ul = built.metadata.attachedTrims?.underLight;
  assert.ok(ul);
  assert.equal(ul.spec.trimCategory, 'UNDER_LIGHT_COVER');
  assert.equal(ul.sheetParts[0].cncOps.filter(o => o.type === 'CNC_GROOVE').length, 2);
  assert.ok(built.spec.parts.some(p => p.partId === 'part-attached-underlight'));
});

test('18. Full compileStudioDraftToOrderPlan on PARAMETRIC_ASSEMBLY with all 3 attachedTrims compiles with zero PART_COLLISION', () => {
  const built = engine.buildParametricFurnitureAssembly({
    subKind: 'COFFEE_BAR',
    totalLengthMm: 1800,
    totalDepthMm: 600,
    totalHeightMm: 2200,
    lowerHeightMm: 900,
    topStyle: { kind: 'RECTANGLE', thicknessMm: 18, fasciaHeightMm: 250 },
    zones: [{ id: 'z1', kind: 'CABINET', widthMode: 'FLEX', front: 'DOOR', leafCount: 2 }],
    attachedTrims: {
      crown: { enabled: true, wrapSides: 'THREE_SIDED', heightMm: 100 },
      plinthTrim: { enabled: true, wrapSides: 'FRONT_ONLY', waterproofSeal: true },
      underLight: { enabled: true, kind: 'COVER_PANEL', heightOrDepthMm: 320, linerEnabled: true },
    },
  });

  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [{ studioRowId: 'bar-trims', quantity: 1, kind: 'PARAMETRIC_ASSEMBLY', spec: built.spec }],
    },
    { orderId: 'ORD-BAR-TRIMS' },
  );

  assert.equal(plan.dfm.issues.some(i => i.code === 'PART_COLLISION'), false, JSON.stringify(plan.dfm.issues));
  assert.notEqual(plan.dfm.status, 'BLOCKED');
  assert.ok(plan.bomItems.some(b => b.partKey === 'attached-crown-front'));
  assert.ok(plan.bomItems.some(b => b.partKey === 'attached-plinth-trim'));
  assert.ok(plan.bomItems.some(b => b.partKey === 'attached-underlight'));
});

test('19. buildParametricFurnitureAssembly without attachedTrims omits attachedTrims metadata cleanly (zero breaking change)', () => {
  const built = engine.buildParametricFurnitureAssembly({
    subKind: 'COFFEE_BAR',
    totalLengthMm: 1500,
    totalDepthMm: 500,
    totalHeightMm: 2100,
  });
  assert.equal(built.metadata.attachedTrims, undefined);
  assert.equal(built.spec.parts.some(p => p.partId.startsWith('part-attached-')), false);
});

test('20. AppliedTemplateSnapshot (category=TRIM_STYLE) on LINEAR_TRIM row preserves template metadata & ignores it in rowEngineeringHash', () => {
  const baseRow = engine.buildKardoSampleRow('KS16', 'ks16-tpl');
  const rowWithSnap = {
    ...baseRow,
    appliedTemplateSnapshot: {
      templateId: 'tpl-ks16',
      code: 'KS16',
      nameFa: 'تاج کلاسیک روتاجی‌دوبل ۳۲ میل',
      level: 'KARDO_DEFAULT',
      category: 'TRIM_STYLE',
      templateType: 'TRIM_STYLE',
      schemaVersion: 1,
      appliedAtIso: '2026-12-16T12:00:00Z',
      payloadSnapshot: { studioRow: baseRow },
    },
  };

  const p1 = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: makeCalibratedStandards(), rows: [baseRow] },
    { orderId: 'ORD-H1' },
  );
  const p2 = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: makeCalibratedStandards(), rows: [rowWithSnap] },
    { orderId: 'ORD-H1' },
  );
  assert.equal(p1.rows[0].rowEngineeringHash, p2.rows[0].rowEngineeringHash);
});
