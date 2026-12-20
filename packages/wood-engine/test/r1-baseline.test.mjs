import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

const DEFAULT_SHEET_ENTRY = {
  widthMm: 2440,
  heightMm: 1220,
  bendable: true,
  bendDirection: 'BOTH',
  allowedGrain: 'ANY',
  usableSpanMm: 2400,
};

const STANDARD_MDF_SHEET_ENTRY = {
  widthMm: 3660,
  heightMm: 1830,
  bendable: true,
  bendDirection: 'BOTH',
  allowedGrain: 'ANY',
  usableSpanMm: 2400,
};

function createBaselineWorkshopStandards() {
  const base = engine.initialWorkshopStandards();
  return {
    ...base,
    sheetLimits: {
      default: { ...DEFAULT_SHEET_ENTRY },
      fiber_5mm: { ...DEFAULT_SHEET_ENTRY },
      fiber_3mm: { ...DEFAULT_SHEET_ENTRY },
      'MAT-BEND-8': { ...DEFAULT_SHEET_ENTRY },
      'MAT-MDF-16-RAW': { ...STANDARD_MDF_SHEET_ENTRY },
      'MAT-MDF-16-AG': { ...STANDARD_MDF_SHEET_ENTRY },
      'MAT-MDF-18-HG': { ...STANDARD_MDF_SHEET_ENTRY },
      raw_mdf_16: { ...STANDARD_MDF_SHEET_ENTRY },
      mdf_raw_18: { ...STANDARD_MDF_SHEET_ENTRY },
      sub_mdf_16: { ...STANDARD_MDF_SHEET_ENTRY },
      mdf_bendable: { ...DEFAULT_SHEET_ENTRY },
      plywood_bendable: { ...DEFAULT_SHEET_ENTRY },
    },
  };
}

function buildChordSagittaArc(params) {
  const resolved = engine.resolveCurveGeometryFromMode({
    mode: 'CHORD_SAGITTA',
    curvatureDirection: params.direction,
    chordMm: params.chordMm,
    sagittaMm: params.sagittaMm,
  });
  const val = resolved.ok
    ? resolved.value
    : { finishedRadiusMm: 500, sweepDeg: 100, chordMm: params.chordMm, sagittaMm: params.sagittaMm, arcChoice: 'MINOR' };
  const arcLenMm = Math.round(val.finishedRadiusMm * ((val.sweepDeg * Math.PI) / 180) * 10) / 10;
  const startMm = params.straightStartMm ?? 0;
  const endMm = Math.round((startMm + arcLenMm) * 10) / 10;
  const totalMm = Math.round((endMm + (params.straightEndMm ?? 0)) * 10) / 10;
  return {
    geometryMode: 'CHORD_SAGITTA',
    chordMm: params.chordMm,
    sagittaMm: params.sagittaMm,
    finishedRadiusMm: val.finishedRadiusMm,
    sweepDeg: val.sweepDeg,
    arcChoice: val.arcChoice,
    curvatureDirection: params.direction,
    curveStartMm: startMm,
    curveEndMm: endMm,
    totalPanelLengthMm: totalMm,
    skin: params.skin ?? { method: '5+3' },
  };
}

const baseDefaults = {
  materialId: 'raw_mdf_16',
  materialType: 'ام‌دی‌اف خام ۱۶ میل',
  substructureMaterialId: 'sub_mdf_16',
  substructureMaterialType: 'زیرسازی خام ۱۶ میل',
  thicknessMm: 16,
  sheetId: 'default',
};

// ============================================================================
// 1. R1 Legacy Contracts: FROM/TO/NEITHER (COMPOSITE_STRIPS) & PREV/CURR/NEITHER (STAVE_CHAIN)
// ============================================================================

test('R1 Contract: COMPOSITE_STRIPS preserves FROM/TO/NEITHER verbatim and rejects PREV/CURR', () => {
  const baseStrips = [
    { id: 's1', widthMm: 400, heightMm: 2400, quantity: 1, thicknessMm: 18 },
    { id: 's2', widthMm: 300, heightMm: 2400, quantity: 1, thicknessMm: 16 },
  ];

  // FROM deducts s2 thickness (16) from s1 (400 -> 384)
  const fromRes = engine.solveCompositeColumn({
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    strips: baseStrips,
    joints: [
      {
        from: { stripId: 's1', occurrence: 0, edge: 'L2' },
        to: { stripId: 's2', occurrence: 0, edge: 'L1' },
        kind: 'BUTT',
        angleDeg: 90,
        deductFrom: 'FROM',
      },
    ],
  });
  assert.equal(fromRes.status, 'OK');
  assert.equal(fromRes.bomParts[0].widthMm, 384);
  assert.equal(fromRes.bomParts[1].widthMm, 300);

  // TO deducts s1 thickness (18) from s2 (300 -> 282)
  const toRes = engine.solveCompositeColumn({
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    strips: baseStrips,
    joints: [
      {
        from: { stripId: 's1', occurrence: 0, edge: 'L2' },
        to: { stripId: 's2', occurrence: 0, edge: 'L1' },
        kind: 'BUTT',
        angleDeg: 90,
        deductFrom: 'TO',
      },
    ],
  });
  assert.equal(toRes.status, 'OK');
  assert.equal(toRes.bomParts[0].widthMm, 400);
  assert.equal(toRes.bomParts[1].widthMm, 282);

  // NEITHER preserves both widths verbatim and emits MITER bevels on MITER joint
  const neitherRes = engine.solveCompositeColumn({
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    strips: baseStrips,
    joints: [
      {
        from: { stripId: 's1', occurrence: 0, edge: 'L2' },
        to: { stripId: 's2', occurrence: 0, edge: 'L1' },
        kind: 'MITER',
        angleDeg: 90,
        deductFrom: 'NEITHER',
      },
    ],
  });
  assert.equal(neitherRes.status, 'OK');
  assert.equal(neitherRes.bomParts[0].widthMm, 400);
  assert.equal(neitherRes.bomParts[1].widthMm, 300);
  assert.equal(neitherRes.bomParts[0].edgeBevelsDeg.L2, 45);
  assert.equal(neitherRes.bomParts[1].edgeBevelsDeg.L1, 45);

  // Schema MUST reject STAVE_CHAIN tokens PREV/CURR on COMPOSITE_STRIPS
  for (const invalidToken of ['PREV', 'CURR']) {
    const parsed = engine.compositeColumnSchema.safeParse({
      kind: 'COMPOSITE_STRIPS',
      mode: 'PARAMETRIC_ASSEMBLY',
      strips: baseStrips,
      joints: [
        {
          from: { stripId: 's1', occurrence: 0, edge: 'L2' },
          to: { stripId: 's2', occurrence: 0, edge: 'L1' },
          kind: 'BUTT',
          angleDeg: 90,
          deductFrom: invalidToken,
        },
      ],
    });
    assert.equal(parsed.success, false, `COMPOSITE_STRIPS must not accept ${invalidToken}`);
  }
});

test('R1 Contract: COMPOSITE_STRIPS conversion between CUSTOMER_CUTLIST and PARAMETRIC_ASSEMBLY compiles cleanly', () => {
  const std = createBaselineWorkshopStandards();
  const cutlistStrips = [
    { id: 'strip-1', widthMm: 300, heightMm: 2400, quantity: 1, thicknessMm: 16, faceRole: 'VISIBLE_FACADE' },
    { id: 'strip-2', widthMm: 200, heightMm: 2400, quantity: 1, thicknessMm: 16, faceRole: 'VISIBLE_FACADE' },
  ];

  // Mirror InspectorColumnCurveTab switchCompositeMode: CUSTOMER_CUTLIST -> PARAMETRIC_ASSEMBLY -> CUSTOMER_CUTLIST
  const parametricSpec = {
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    strips: cutlistStrips,
    joints: [
      {
        from: { stripId: 'strip-1', occurrence: 0, edge: 'L2' },
        to: { stripId: 'strip-2', occurrence: 0, edge: 'L1' },
        kind: 'MITER',
        angleDeg: 90,
        deductFrom: 'NEITHER',
      },
    ],
    closedLoop: false,
    generateBulkheads: false,
  };
  assert.equal(engine.compositeColumnSchema.safeParse(parametricSpec).success, true);

  const paramPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: baseDefaults,
      rows: [{ studioRowId: 'col-param', quantity: 1, kind: 'COLUMN', spec: { columnSpec: parametricSpec } }],
    },
    { orderId: 'ORD-CONV-PARAM' },
  );
  assert.notEqual(paramPlan.dfm.status, 'BLOCKED');
  const paramComponents = paramPlan.rows[0].bomItems.filter(b => b.partKind === 'COMPONENT');
  assert.equal(paramComponents.length, 2);
  assert.deepEqual(
    paramComponents.map(c => c.finishedDims),
    [{ widthMm: 300, heightMm: 2400 }, { widthMm: 200, heightMm: 2400 }],
  );

  // Convert back to CUSTOMER_CUTLIST preserving strips
  const backToCutlist = {
    kind: 'COMPOSITE_STRIPS',
    mode: 'CUSTOMER_CUTLIST',
    strips: parametricSpec.strips,
  };
  assert.equal(engine.compositeColumnSchema.safeParse(backToCutlist).success, true);
  const cutlistPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: baseDefaults,
      rows: [{ studioRowId: 'col-cutlist', quantity: 1, kind: 'COLUMN', spec: { columnSpec: backToCutlist } }],
    },
    { orderId: 'ORD-CONV-CUTLIST' },
  );
  assert.notEqual(cutlistPlan.dfm.status, 'BLOCKED');
  assert.equal(cutlistPlan.rows[0].bomItems.filter(b => b.partKind === 'COMPONENT').length, 2);
});

test('R1 Contract: STAVE_CHAIN preserves PREV/CURR/NEITHER verbatim and rejects FROM/TO', () => {
  const std = createBaselineWorkshopStandards();
  const makeChain = (deductFrom) => ({
    kind: 'STAVE_CHAIN',
    dimensionBasis: 'FINISHED_FACE',
    widthDistribution: 'MANUAL_WITH_LOCKS',
    form: 'L_2',
    heightMm: 2400,
    thicknessMm: 18,
    closedLoop: false,
    generateBulkheads: false,
    staves: [
      {
        id: 'stave-1',
        label: 'لت ۱',
        quantity: 1,
        widthMm: 400,
        heightMm: 2400,
        thicknessMm: 18,
        role: 'VISIBLE_FACADE',
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
      {
        id: 'stave-2',
        label: 'لت ۲',
        quantity: 1,
        widthMm: 300,
        heightMm: 2400,
        thicknessMm: 16,
        role: 'VISIBLE_FACADE',
        jointToPrev: { kind: 'BUTT', angleDeg: 90, deductFrom },
        miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
      },
    ],
  });

  // Schema rejects COMPOSITE_STRIPS tokens FROM/TO
  for (const invalidToken of ['FROM', 'TO']) {
    const parsed = engine.columnChainSpecSchema.safeParse(makeChain(invalidToken));
    assert.equal(parsed.success, false, `STAVE_CHAIN must not accept ${invalidToken}`);
  }

  for (const [token, expectedCutWidths] of [
    ['PREV', [384, 300]],
    ['CURR', [400, 282]],
    ['NEITHER', [400, 300]],
  ]) {
    const spec = makeChain(token);
    assert.equal(engine.columnChainSpecSchema.safeParse(spec).success, true);
    const plan = engine.compileStudioDraftToOrderPlan(
      {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: {
          ...baseDefaults,
          pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
        },
        rows: [{ studioRowId: `chain-${token}`, quantity: 1, kind: 'COLUMN', spec: { columnSpec: spec } }],
      },
      { orderId: `ORD-CHAIN-${token}` },
    );
    assert.notEqual(plan.dfm.status, 'BLOCKED');
    const staves = plan.rows[0].bomItems.filter(b => b.partKind === 'COMPONENT');
    assert.deepEqual(staves.map(s => s.finishedDims.widthMm), [400, 300]);
    assert.deepEqual(staves.map(s => s.cutDims.widthMm), expectedCutWidths);
  }
});

// ============================================================================
// 2. R1 Normalized Baseline Regression Checks (S1 - S8 from BASELINE_TESTS.md)
// ============================================================================

test('R1 Baseline S1-S8: normalized order plan outputs match Stage 0 baseline', () => {
  const std = createBaselineWorkshopStandards();

  const scenarios = [
    {
      id: 'S1_flat_door',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-flat-plain',
            rowOrder: 0,
            label: 'درب کابینت',
            quantity: 1,
            kind: 'FLAT_PANEL',
            spec: { productCategory: 'DOOR', partName: 'درب کابینت', widthMm: 450, heightMm: 720, thicknessMm: 16 },
          },
          {
            studioRowId: 'row-flat-shaker',
            rowOrder: 1,
            label: 'درب نئوکلاسیک شیکر',
            quantity: 1,
            kind: 'FLAT_PANEL',
            spec: {
              productCategory: 'DOOR',
              partName: 'درب نئوکلاسیک شیکر',
              widthMm: 500,
              heightMm: 716,
              thicknessMm: 18,
              hasHingeCup: true,
              hingeCupDepthMm: 11.5,
              canvas: {
                faceId: 'face-door-shaker',
                margins: { top: 60, bottom: 60, left: 60, right: 60 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [{ id: 'shaker-zone-1', size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' }, profile: 'SHAKER', depthMm: 4 }],
              },
            },
            options: {
              'hardware.hingeSide': { state: 'VALUE', value: 'left' },
              'hardware.hingeCount': { state: 'VALUE', value: 2 },
            },
          },
        ],
      },
      expected: {
        bomItems: 2,
        logicalPieces: 2,
        nestingParts: 2,
        orderRoute: ['SAW', 'CNC', 'DRILL', 'QC_PACK'],
        firstDims: { widthMm: 450, heightMm: 720 },
        secondCutDims: { widthMm: 520, heightMm: 736 },
      },
    },
    {
      id: 'S2_slatted_column',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-col-l2',
            rowOrder: 0,
            label: 'ستون L دولته فارسی‌بر',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              columnSpec: {
                kind: 'STAVE_CHAIN',
                dimensionBasis: 'FINISHED_FACE',
                widthDistribution: 'MANUAL_WITH_LOCKS',
                form: 'L_2',
                heightMm: 2400,
                thicknessMm: 16,
                closedLoop: false,
                generateBulkheads: false,
                staves: [
                  { id: 'stave-1', label: 'لت ۱', quantity: 1, widthMm: 300, heightMm: 2400, thicknessMm: 16, role: 'VISIBLE_FACADE', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
                  { id: 'stave-2', label: 'لت ۲', quantity: 1, widthMm: 300, heightMm: 2400, thicknessMm: 16, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } } },
                ],
              },
            },
          },
          {
            studioRowId: 'row-col-6stave',
            rowOrder: 1,
            label: 'ستون ۶ لته سفارشی کارفرما',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              finish: 'VENEER',
              miterTiming: 'AFTER_COATING',
              columnSpec: {
                kind: 'STAVE_CHAIN',
                dimensionBasis: 'FINISHED_FACE',
                widthDistribution: 'MANUAL_WITH_LOCKS',
                form: 'STEPPED_N',
                heightMm: 2400,
                thicknessMm: 16,
                closedLoop: false,
                generateBulkheads: false,
                finish: 'VENEER',
                staves: [
                  { id: 'stave-1', label: 'لت ۱', quantity: 1, widthMm: 100, heightMm: 2400, thicknessMm: 16, lockedWidth: true, role: 'VISIBLE_FACADE', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } }, assemblyGroupId: 'group-A', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING' },
                  { id: 'stave-2', label: 'لت ۲', quantity: 1, widthMm: 150, heightMm: 2400, thicknessMm: 16, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } }, canvas: { faceId: 'stave-2', margins: { top: 60, bottom: 60, left: 20, right: 20 }, offsetX: 0, offsetY: 0, mirror: 'NONE', symmetric: true, split: 'VERTICAL', dividerMm: 0, zones: [{ id: 'stave-2-fluted', size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' }, profile: 'FLUTED', depthMm: 3.5 }] }, assemblyGroupId: 'group-A', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING' },
                  { id: 'stave-3', label: 'لت ۳', quantity: 1, widthMm: 200, heightMm: 2400, thicknessMm: 16, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } }, canvas: { faceId: 'stave-3', margins: { top: 60, bottom: 60, left: 30, right: 30 }, offsetX: 0, offsetY: 0, mirror: 'NONE', symmetric: true, split: 'VERTICAL', dividerMm: 0, zones: [{ id: 'stave-3-shaker', size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' }, profile: 'SHAKER', depthMm: 4 }] }, assemblyGroupId: 'group-A', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING' },
                  { id: 'stave-4', label: 'لت ۴', quantity: 1, widthMm: 200, heightMm: 2400, thicknessMm: 16, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } }, canvas: { faceId: 'stave-4', margins: { top: 60, bottom: 60, left: 30, right: 30 }, offsetX: 0, offsetY: 0, mirror: 'NONE', symmetric: true, split: 'VERTICAL', dividerMm: 0, zones: [{ id: 'stave-4-shaker', size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' }, profile: 'SHAKER', depthMm: 4 }] }, assemblyGroupId: 'group-A', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING' },
                  { id: 'stave-5', label: 'لت ۵', quantity: 1, widthMm: 150, heightMm: 2400, thicknessMm: 16, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } }, canvas: { faceId: 'stave-5', margins: { top: 60, bottom: 60, left: 20, right: 20 }, offsetX: 0, offsetY: 0, mirror: 'NONE', symmetric: true, split: 'VERTICAL', dividerMm: 0, zones: [{ id: 'stave-5-fluted', size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' }, profile: 'FLUTED', depthMm: 3.5 }] }, assemblyGroupId: 'group-A', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING' },
                  { id: 'stave-6', label: 'لت ۶', quantity: 1, widthMm: 100, heightMm: 2400, thicknessMm: 16, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } }, assemblyGroupId: 'group-A', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING' },
                ],
              },
            },
            options: { 'finish.coating': { state: 'VALUE', value: 'VENEER' } },
          },
        ],
      },
      expected: {
        bomItems: 10,
        logicalPieces: 10,
        nestingParts: 8,
        orderRoute: ['SAW', 'VENEER_PRESS', 'CNC', 'MITER', 'SANDING', 'TRIM', 'ASSM', 'QC_PACK'],
      },
    },
    {
      id: 'S3_fillet',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-fillet-r100',
            rowOrder: 0,
            label: 'ستون مستطیلی فیلت‌دار R100',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              materialId: 'mdf_bendable',
              columnSpec: {
                kind: 'RECT_FILLETED',
                widthMm: 800,
                depthMm: 400,
                heightMm: 2400,
                thicknessMm: 18,
                openBack: true,
                corners: { tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 }, tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 }, bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 }, br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 } },
                constructionMethod: 'AUTO',
                shellMode: 'SEPARATE_PIECES',
                generateBulkheads: true,
                materialId: 'mdf_bendable',
              },
            },
          },
          {
            studioRowId: 'row-fillet-r400',
            rowOrder: 1,
            label: 'ستون نیم‌دایره دقیق ۱۸۰° (R400)',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              materialId: 'mdf_bendable',
              columnSpec: {
                kind: 'RECT_FILLETED',
                widthMm: 800,
                depthMm: 400,
                heightMm: 2400,
                thicknessMm: 18,
                openBack: true,
                corners: { tl: { kind: 'FILLET', radiusMm: 400, dxMm: 0, dyMm: 0 }, tr: { kind: 'FILLET', radiusMm: 400, dxMm: 0, dyMm: 0 }, bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 }, br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 } },
                constructionMethod: '5+3',
                shellMode: 'CONTINUOUS_SHELL',
                generateBulkheads: true,
                materialId: 'mdf_bendable',
              },
            },
          },
        ],
      },
      expected: {
        bomItems: 55,
        logicalPieces: 55,
        nestingParts: 53,
        orderRoute: ['SAW', 'VENEER_PRESS', 'CNC', 'TRIM', 'ASSM', 'QC_PACK'],
      },
    },
    {
      id: 'S4_arch',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-arch-hood',
            rowOrder: 0,
            label: 'طاق هلالی هود',
            quantity: 1,
            kind: 'CURVE_ARCH',
            spec: {
              curveArchSpec: {
                kind: 'VERTICAL_ARCH',
                heightMm: 450,
                seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
                arc: buildChordSagittaArc({ chordMm: 900, sagittaMm: 180, direction: 'CONCAVE' }),
              },
            },
          },
          {
            studioRowId: 'row-arch-coffeebar',
            rowOrder: 1,
            label: 'هلال مقعر کافی‌بار',
            quantity: 1,
            kind: 'CURVE_ARCH',
            spec: {
              curveArchSpec: {
                kind: 'CONCAVE_ARCH',
                heightMm: 900,
                seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
                arc: {
                  geometryMode: 'RADIUS_ANGLE',
                  finishedRadiusMm: 300,
                  sweepDeg: 180,
                  curvatureDirection: 'CONCAVE',
                  curveStartMm: 0,
                  curveEndMm: 942.5,
                  totalPanelLengthMm: 942.5,
                  skin: { method: '5+3' },
                },
              },
            },
          },
        ],
      },
      expected: {
        bomItems: 25,
        logicalPieces: 25,
        nestingParts: 23,
        orderRoute: ['SAW', 'VENEER_PRESS', 'CNC', 'TRIM', 'ASSM', 'QC_PACK'],
      },
    },
    {
      id: 'S5_column_panel',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-col-plate-oct',
            rowOrder: 0,
            label: 'ستون ۸ضلعی با صفحه بالا و پایین',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              finish: 'RAL 9016',
              columnSpec: { kind: 'REGULAR', sideCount: 8, diameterMm: 400, diameterType: 'INSCRIBED', heightMm: 2400, thicknessMm: 18, generateBulkheads: true },
              platesConfig: {
                heightMode: 'FIXED_TOTAL_HEIGHT',
                bottomCap: { enabled: true, fitMode: 'OVERLAY', overhangMm: 0 },
                topCap: { enabled: true, fitMode: 'OVERLAY', overhangMm: 10 },
              },
            },
          },
          {
            studioRowId: 'row-col-plate-fillet',
            rowOrder: 1,
            label: 'ستون فیلت‌دار با صفحه رویی',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              materialId: 'mdf_bendable',
              columnSpec: {
                kind: 'RECT_FILLETED',
                widthMm: 800,
                depthMm: 400,
                heightMm: 2400,
                thicknessMm: 18,
                openBack: false,
                corners: { tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 }, tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 }, bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 }, br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 } },
                constructionMethod: 'AUTO',
                shellMode: 'SEPARATE_PIECES',
                generateBulkheads: true,
              },
              platesConfig: { topCap: { enabled: true, fitMode: 'OVERLAY', overhangMm: 10 } },
            },
          },
        ],
      },
      expected: {
        bomItems: 48,
        logicalPieces: 48,
        nestingParts: 46,
        orderRoute: ['SAW', 'VENEER_PRESS', 'CNC', 'MITER', 'TRIM', 'PAINT', 'ASSM', 'QC_PACK'],
      },
    },
    {
      id: 'S6_personal_template',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-personal-door',
            rowOrder: 0,
            label: 'درب با الگوی شخصی شیکر',
            quantity: 2,
            kind: 'FLAT_PANEL',
            appliedTemplateSnapshot: {
              templateId: 'tpl-personal-shaker-1',
              code: 'USR-SHAKER-75',
              nameFa: 'الگوی شخصی شیکر ۷۵',
              level: 'USER_PERSONAL',
              category: 'FACE_CANVAS',
              schemaVersion: 1,
              appliedAtIso: '2026-12-15T00:00:00.000Z',
              payloadSnapshot: {
                faceId: 'face-main',
                margins: { top: 75, bottom: 75, left: 75, right: 75 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [{ id: 'z-main', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 6 }],
              },
            },
            spec: {
              productCategory: 'DOOR',
              partName: 'درب شیکر شخصی',
              widthMm: 500,
              heightMm: 716,
              thicknessMm: 18,
              canvas: {
                faceId: 'face-main',
                margins: { top: 75, bottom: 75, left: 75, right: 75 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                zones: [{ id: 'z-main', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 6 }],
              },
            },
          },
        ],
      },
      expected: {
        bomItems: 1,
        logicalPieces: 2,
        nestingParts: 1,
        orderRoute: ['SAW', 'CNC', 'QC_PACK'],
      },
    },
    {
      id: 'S7_legacy_coffee_bar_classic',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-cb-classic',
            rowOrder: 0,
            label: 'کافی‌بار ترکیبی کلاسیک',
            quantity: 1,
            kind: 'COMPOSITE_PROJECT',
            spec: {
              partName: 'کافی‌بار ترکیبی کلاسیک',
              category: 'COFFEE_BAR',
              materialId: 'raw_mdf_16',
              materialType: 'ام‌دی‌اف خام ۱۸ میل',
              finish: 'VENEER',
              bindingMode: 'STRICT_SLOT_BINDING',
              assemblyRoute: ['ASSM', 'QC_PACK'],
              subItems: [
                {
                  subItemId: 'left-stave-col',
                  label: 'ستون لته‌ای چپ (L)',
                  kind: 'COLUMN',
                  transform3D: { xMm: -720, yMm: 0, zMm: 0, rotYDeg: 0 },
                  assemblyGroupId: 'bar-frame',
                  spec: {
                    finish: 'VENEER',
                    columnSpec: {
                      kind: 'STAVE_CHAIN',
                      dimensionBasis: 'FINISHED_FACE',
                      widthDistribution: 'MANUAL_WITH_LOCKS',
                      form: 'L_2',
                      heightMm: 2400,
                      thicknessMm: 18,
                      closedLoop: false,
                      generateBulkheads: false,
                      staves: [
                        { id: 'cb-left-1', label: 'لت جلو', quantity: 1, widthMm: 250, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
                        { id: 'cb-left-2', label: 'لت بغل', quantity: 1, widthMm: 350, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } } },
                      ],
                    },
                  },
                },
                {
                  subItemId: 'back-fluted-liner',
                  label: 'پنل پشت‌کار راه‌راه + لاینر نوری',
                  kind: 'FLAT_PANEL',
                  transform3D: { xMm: 0, yMm: 0, zMm: -150, rotYDeg: 0 },
                  assemblyGroupId: 'bar-back',
                  spec: {
                    productCategory: 'PANEL',
                    partName: 'بک‌اسپلش کافی‌بار',
                    widthMm: 1000,
                    heightMm: 2400,
                    thicknessMm: 18,
                    surface: {
                      machiningOperations: [{ id: 'cb-fluted', kind: 'FLUTED', orientation: 'VERTICAL', lineCount: 24, depthMm: 4, withFrame: false, margins: { top: 250, bottom: 30, left: 40, right: 40 } }],
                      surfaceElements: [{ id: 'cb-liner-left', kind: 'LIGHT_LINER', variant: 'recessed', orientation: 'VERTICAL', refEdge: 'LEFT', offsetMm: 10, widthMm: 18, depthMm: 8, spanMode: 'FULL_LENGTH', startMarginMm: 0, endMarginMm: 0 }],
                    },
                  },
                },
                {
                  subItemId: 'right-filleted-col',
                  label: 'ستون فیلت‌دار راست (R100)',
                  kind: 'COLUMN',
                  transform3D: { xMm: 720, yMm: 0, zMm: 0, rotYDeg: 0 },
                  assemblyGroupId: 'bar-frame',
                  spec: {
                    materialId: 'mdf_bendable',
                    columnSpec: {
                      kind: 'RECT_FILLETED',
                      widthMm: 360,
                      depthMm: 350,
                      heightMm: 2400,
                      thicknessMm: 18,
                      openBack: true,
                      corners: { tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 }, tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 }, bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 }, br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 } },
                      constructionMethod: 'AUTO',
                      shellMode: 'SEPARATE_PIECES',
                      generateBulkheads: true,
                      materialId: 'mdf_bendable',
                    },
                  },
                },
                {
                  subItemId: 'coffee-shelf-1',
                  label: 'شلف میانی کافی‌بار',
                  kind: 'ACCESSORY',
                  transform3D: { xMm: 0, yMm: 1350, zMm: 40, rotYDeg: 0 },
                  assemblyGroupId: 'bar-accessories',
                  spec: { kind: 'SHELF', mode: 'INDEPENDENT_PART', widthMm: 960, heightMm: 25, depthMm: 280 },
                },
                {
                  subItemId: 'stemware-rack-1',
                  label: 'جاگیلاسی معلق سقفی',
                  kind: 'ACCESSORY',
                  transform3D: { xMm: 0, yMm: 2050, zMm: 60, rotYDeg: 0 },
                  assemblyGroupId: 'bar-accessories',
                  spec: { kind: 'STEMWARE_RACK', mode: 'HARDWARE_ACCESSORY', widthMm: 800, heightMm: 40, depthMm: 260, sku: 'ACC-STEMWARE-800' },
                },
              ],
            },
          },
        ],
      },
      expected: {
        bomItems: 40,
        logicalPieces: 38,
        nestingParts: 35,
        totalConsumableLinearMeters: 2.4,
        orderRoute: ['SAW', 'VENEER_PRESS', 'CNC', 'MITER', 'TRIM', 'ASSM', 'QC_PACK'],
      },
    },
    {
      id: 'S8_legacy_coffee_bar_curved',
      draft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: baseDefaults,
        rows: [
          {
            studioRowId: 'row-cb-curved',
            rowOrder: 0,
            label: 'کافی‌بار قوسی مدرن',
            quantity: 1,
            kind: 'COMPOSITE_PROJECT',
            spec: {
              partName: 'کافی‌بار قوسی مدرن',
              category: 'COFFEE_BAR',
              materialId: 'mdf_bendable',
              materialType: 'ام‌دی‌اف خام ۱۸ میل',
              finish: 'POLYURETHANE',
              bindingMode: 'STRICT_SLOT_BINDING',
              assemblyRoute: ['ASSM', 'QC_PACK'],
              subItems: [
                {
                  subItemId: 'semi-col-left',
                  label: 'ستون نیم‌دایره R200 چپ',
                  kind: 'COLUMN',
                  transform3D: { xMm: -760, yMm: 0, zMm: 0, rotYDeg: 0 },
                  assemblyGroupId: 'bar-curved',
                  spec: {
                    materialId: 'mdf_bendable',
                    columnSpec: {
                      kind: 'RECT_FILLETED',
                      widthMm: 400,
                      depthMm: 250,
                      heightMm: 2400,
                      thicknessMm: 18,
                      openBack: true,
                      corners: { tl: { kind: 'FILLET', radiusMm: 200, dxMm: 0, dyMm: 0 }, tr: { kind: 'FILLET', radiusMm: 200, dxMm: 0, dyMm: 0 }, bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 }, br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 } },
                      constructionMethod: '5+3',
                      shellMode: 'CONTINUOUS_SHELL',
                      generateBulkheads: true,
                      materialId: 'mdf_bendable',
                    },
                  },
                },
                {
                  subItemId: 'center-panel-fluted',
                  label: 'پنل مرکزی + نوار استیل و لاینر',
                  kind: 'FLAT_PANEL',
                  transform3D: { xMm: 0, yMm: 0, zMm: -120, rotYDeg: 0 },
                  assemblyGroupId: 'bar-curved',
                  spec: {
                    productCategory: 'PANEL',
                    partName: 'پنل مرکزی کافی‌بار',
                    widthMm: 1100,
                    heightMm: 2400,
                    thicknessMm: 18,
                    surface: {
                      machiningOperations: [{ id: 'cb2-fluted', kind: 'FLUTED', orientation: 'VERTICAL', lineCount: 28, depthMm: 4, withFrame: true, margins: { top: 220, bottom: 40, left: 50, right: 50 } }],
                      surfaceElements: [
                        { id: 'cb2-liner', kind: 'LIGHT_LINER', variant: 'recessed', orientation: 'VERTICAL', refEdge: 'LEFT', offsetMm: 10, widthMm: 18, depthMm: 8, spanMode: 'FULL_LENGTH', startMarginMm: 0, endMarginMm: 0 },
                        { id: 'cb2-steel', kind: 'STEEL_STRIP', variant: 'gold', orientation: 'VERTICAL', refEdge: 'RIGHT', offsetMm: 15, widthMm: 10, depthMm: 3, spanMode: 'FULL_LENGTH', startMarginMm: 0, endMarginMm: 0 },
                      ],
                    },
                  },
                },
                {
                  subItemId: 'stave-col-right',
                  label: 'ستون ۳لته U راست',
                  kind: 'COLUMN',
                  transform3D: { xMm: 760, yMm: 0, zMm: 0, rotYDeg: 0 },
                  assemblyGroupId: 'bar-curved',
                  spec: {
                    columnSpec: {
                      kind: 'STAVE_CHAIN',
                      dimensionBasis: 'FINISHED_FACE',
                      widthDistribution: 'MANUAL_WITH_LOCKS',
                      form: 'U_3',
                      heightMm: 2400,
                      thicknessMm: 18,
                      closedLoop: false,
                      generateBulkheads: false,
                      staves: [
                        { id: 'cb2-r1', label: 'بغل چپ', quantity: 1, widthMm: 250, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
                        { id: 'cb2-r2', label: 'پیشانی', quantity: 1, widthMm: 300, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
                        { id: 'cb2-r3', label: 'بغل راست', quantity: 1, widthMm: 250, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } } },
                      ],
                    },
                  },
                },
                { subItemId: 'crown-capital', label: 'سرستون تاج بالا', kind: 'ACCESSORY', transform3D: { xMm: 0, yMm: 2280, zMm: 30, rotYDeg: 0 }, assemblyGroupId: 'bar-accessories', spec: { kind: 'CAPITAL', mode: 'INDEPENDENT_PART', widthMm: 1960, heightMm: 120, depthMm: 300 } },
                { subItemId: 'coffee-shelf-main', label: 'شلف لیوان', kind: 'ACCESSORY', transform3D: { xMm: 0, yMm: 1400, zMm: 50, rotYDeg: 0 }, assemblyGroupId: 'bar-accessories', spec: { kind: 'SHELF', mode: 'INDEPENDENT_PART', widthMm: 1050, heightMm: 22, depthMm: 260 } },
                { subItemId: 'stemware-rack-main', label: 'جاگیلاسی استیل', kind: 'ACCESSORY', transform3D: { xMm: 0, yMm: 2050, zMm: 60, rotYDeg: 0 }, assemblyGroupId: 'bar-accessories', spec: { kind: 'STEMWARE_RACK', mode: 'HARDWARE_ACCESSORY', widthMm: 900, heightMm: 45, depthMm: 260, sku: 'ACC-STEMWARE-900' } },
              ],
            },
          },
        ],
      },
      expected: {
        bomItems: 32,
        logicalPieces: 29,
        nestingParts: 26,
        totalConsumableLinearMeters: 4.8,
        orderRoute: ['SAW', 'VENEER_PRESS', 'CNC', 'MITER', 'TRIM', 'ASSM', 'QC_PACK'],
      },
    },
  ];

  for (const sc of scenarios) {
    const plan = engine.compileStudioDraftToOrderPlan(sc.draft, { orderId: `ORD-BASELINE-${sc.id}` });
    const nesting = engine.canonicalizeOrderPlanForNesting(plan);
    assert.notEqual(plan.dfm.status, 'BLOCKED', `${sc.id} must not be BLOCKED`);
    assert.equal(plan.bomItems.length, sc.expected.bomItems, `${sc.id} bomItems`);
    assert.equal(plan.logicalPieces.length, sc.expected.logicalPieces, `${sc.id} logicalPieces`);
    assert.equal(nesting.length, sc.expected.nestingParts, `${sc.id} nestingParts`);
    assert.deepEqual(plan.orderRoute, sc.expected.orderRoute, `${sc.id} orderRoute`);
    if (sc.expected.firstDims) {
      assert.deepEqual(plan.bomItems[0].finishedDims, sc.expected.firstDims);
    }
    if (sc.expected.secondCutDims) {
      assert.deepEqual(plan.bomItems[1].cutDims, sc.expected.secondCutDims);
    }
    if (sc.expected.totalConsumableLinearMeters !== undefined) {
      assert.equal(plan.bomSummary.totalConsumableLinearMeters, sc.expected.totalConsumableLinearMeters);
    }
    // SUB_ASSEMBLY parent is never sheetNestable
    for (const item of plan.bomItems.filter(b => b.partKind === 'SUB_ASSEMBLY')) {
      assert.equal(item.sheetNestable, false);
      assert.equal(item.materialCostExempt, true);
    }
  }
});
