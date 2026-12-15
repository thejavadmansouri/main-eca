import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

function makeCalibratedStandards() {
  const s = engine.initialWorkshopStandards();
  const verified = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'gate2-challenger',
      verifiedAt: '2026-12-14T13:30:00Z',
    };
  }
  return {
    ...s,
    sheetLimits: {
      sheet_std: {
        widthMm: 2800,
        heightMm: 2070,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['mdf_bendable', 'oak_18', 'sub_mdf_16'],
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
    materialLimits: {
      ...s.materialLimits,
      oak_18: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: { standards: verified },
  };
}

function mkStave(id, widthMm, overrides = {}) {
  return {
    id,
    quantity: 1,
    widthMm,
    heightMm: 2000,
    thicknessMm: 18,
    role: 'VISIBLE_FACADE',
    miterEdges: {
      left: { kind: 'NONE', angleDeg: 0 },
      right: { kind: 'NONE', angleDeg: 0 },
    },
    ...overrides,
  };
}

test('Regression Bug 1: STEPPED_N ASSEMBLY_OUTER scales multi-step Y depths to exact outerDepthMm instead of overwriting every Y stave', () => {
  // Staircase with two same-direction Y steps (-90°, +90°, -90°, +90°)
  const res = engine.solveRedesignedColumn({
    kind: 'STAVE_CHAIN',
    form: 'STEPPED_N',
    dimensionBasis: 'ASSEMBLY_OUTER',
    widthDistribution: 'AUTO_FROM_FORM',
    outerWidthMm: 600,
    outerDepthMm: 400,
    heightMm: 2400,
    closedLoop: false,
    generateBulkheads: false,
    staves: [
      mkStave('S1', 200),
      mkStave('S2', 100, { jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' } }),
      mkStave('S3', 200, { jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } }),
      mkStave('S4', 100, { jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' } }),
      mkStave('S5', 200, { jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' } }),
    ],
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.boundingDims.widthMm, 600);
  assert.equal(res.boundingDims.depthMm, 400);
});

test('Regression Bug 2: RECT_FILLETED CONTINUOUS_SHELL with back semicircle retains left & right straight tangent lengths', () => {
  const std = makeCalibratedStandards();
  const res = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 400,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 16,
      openBack: false,
      corners: {
        tl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        tr: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        bl: { kind: 'FILLET', radiusMm: 200, dxMm: 0, dyMm: 0 },
        br: { kind: 'FILLET', radiusMm: 200, dxMm: 0, dyMm: 0 },
      },
      constructionMethod: '5+3',
      shellMode: 'CONTINUOUS_SHELL',
      materialId: 'mdf_bendable',
    },
    { workshopStandards: std },
  );

  assert.notEqual(res.status, 'BLOCKED');
  assert.equal(res.semicircles.back, true);
  assert.equal(res.curvedArcs.length, 1);
  const arc = res.curvedArcs[0];
  const straightTotal =
    arc.leadingStraightMm + arc.trailingStraightMm + arc.additionalStraightMm;
  // leftStraight (200) + frontFlat (400) + rightStraight (200) = 800mm
  assert.equal(straightTotal, 800);
});

test('Regression Bug 3: Oversized MONOLITHIC_BLANK is evaluated by DFM against sheetLimits and cncBedLimits', () => {
  const std = makeCalibratedStandards();
  const draft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'Oak 18',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'row-oversized-mono',
        rowOrder: 0,
        kind: 'COLUMN',
        quantity: 1,
        spec: {
          materialId: 'oak_18',
          materialType: 'Oak 18',
          finish: 'VENEER',
          columnSpec: {
            kind: 'STAVE_CHAIN',
            form: 'L_2',
            dimensionBasis: 'FINISHED_FACE',
            widthDistribution: 'AUTO_FROM_FORM',
            heightMm: 2000,
            closedLoop: false,
            generateBulkheads: false,
            staves: [
              mkStave('F1', 1500, {
                assemblyGroupId: 'G1',
                integrityMode: 'MONOLITHIC_BLANK',
                miterTiming: 'AFTER_COATING',
              }),
              mkStave('F2', 1500, {
                jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                assemblyGroupId: 'G1',
                integrityMode: 'MONOLITHIC_BLANK',
                miterTiming: 'AFTER_COATING',
              }),
            ],
          },
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-MONO-OVERSIZE' });
  // Combined blank width is 1500 + 1500 + 3.2 = 3003.2mm > 2800mm sheet_std
  assert.equal(plan.dfm.status, 'BLOCKED');
  assert.ok(plan.dfm.issues.some(i => i.code === 'EXCEEDS_SHEET_LIMIT'));
});

test('Regression Bug 4a: compileStudioDraftIncremental invalidates RECT_FILLETED COLUMN rows when studSpacingMm / ribSpacingMm change', () => {
  const std1 = makeCalibratedStandards();
  const std2 = structuredClone(std1);
  std2.studSpacingMm = 450;
  std2.ribSpacingMm = 800;

  const row = {
    studioRowId: 'r-rf-inc',
    rowOrder: 0,
    kind: 'COLUMN',
    quantity: 1,
    spec: {
      materialId: 'mdf_bendable',
      columnSpec: {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2000,
        thicknessMm: 16,
        openBack: true,
        corners: {
          tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
          tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
          bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
        },
        constructionMethod: '5+3',
        shellMode: 'CONTINUOUS_SHELL',
      },
    },
  };

  const baseDefaults = {
    materialId: 'mdf_bendable',
    thicknessMm: 16,
    sheetId: 'sheet_std',
    cncBedId: 'cnc_main',
  };

  const cache = engine.createIncrementalCompileCache('ORD-INC-RF');
  engine.compileStudioDraftIncremental(
    { draftVersion: 2, workshopStandards: std1, projectDefaults: baseDefaults, rows: [row] },
    { orderId: 'ORD-INC-RF' },
    cache,
  );
  const incRes = engine.compileStudioDraftIncremental(
    { draftVersion: 2, workshopStandards: std2, projectDefaults: baseDefaults, rows: [row] },
    { orderId: 'ORD-INC-RF' },
    cache,
  );
  const freshPlan = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: std2, projectDefaults: baseDefaults, rows: [row] },
    { orderId: 'ORD-INC-RF' },
  );

  assert.deepEqual(incRes.recomputedRowIds, ['r-rf-inc']);
  assert.equal(
    incRes.plan.manufacturingSnapshot.curveDevelopments[0].studs.length,
    freshPlan.manufacturingSnapshot.curveDevelopments[0].studs.length,
  );
});

test('Regression Bug 4b: computeRowEngineeringHash ignores nested stave surface.appliedTemplateSnapshot metadata', () => {
  const std = makeCalibratedStandards();
  const mkRow = appliedAtIso => ({
    studioRowId: 'r-tpl-meta',
    rowOrder: 0,
    kind: 'COLUMN',
    quantity: 1,
    spec: {
      materialId: 'oak_18',
      columnSpec: {
        kind: 'STAVE_CHAIN',
        dimensionBasis: 'FINISHED_FACE',
        widthDistribution: 'AUTO_FROM_FORM',
        heightMm: 2000,
        staves: [
          mkStave('F1', 300, {
            surface: {
              appliedTemplateSnapshot: {
                templateId: 'tpl-dn1',
                modelCode: 'DN-01',
                appliedAtIso,
              },
              machiningOperations: [
                { kind: 'DOOR_FRAME', id: 'df1', margins: { top: 60, bottom: 100, left: 60, right: 60 }, depthMm: 4 },
              ],
            },
          }),
        ],
      },
    },
  });

  const p1 = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'oak_18', thicknessMm: 18 }, rows: [mkRow('2026-01-01T00:00:00Z')] },
    { orderId: 'ORD-TPL-1' },
  );
  const p2 = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'oak_18', thicknessMm: 18 }, rows: [mkRow('2026-12-14T12:00:00Z')] },
    { orderId: 'ORD-TPL-1' },
  );

  assert.equal(p1.rows[0].rowEngineeringHash, p2.rows[0].rowEngineeringHash);
});
