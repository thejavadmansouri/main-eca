import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

function makeVerifiedStandards() {
  const std = engine.initialWorkshopStandards();
  for (const key of engine.CALIBRATION_KEYS) {
    std.calibration.standards[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
    };
  }
  return std;
}

function makeFlatPanelDraft(overrides = {}) {
  const std = makeVerifiedStandards();
  return {
    draftVersion: 2,
    orderId: 'ORD-W2-T04',
    workshopStandards: std,
    projectDefaults: {
      materialId: 'raw_mdf_16',
      materialType: 'ام‌دی‌اف خام ۱۶',
      thicknessMm: 18,
      pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      ...(overrides.projectDefaults ?? {}),
    },
    rows: overrides.rows ?? [
      {
        studioRowId: 'row-1',
        rowOrder: 0,
        label: 'درب ۱',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
        },
        options: {},
      },
    ],
  };
}

test('04.02-F01: edge.thicknessMm numeric value drives edgeBandsMm, cutDims, totalEdgeBandLengthMm & EDGE station; invalid string blocks', () => {
  const draft1 = makeFlatPanelDraft({
    rows: [
      {
        studioRowId: 'row-1',
        rowOrder: 0,
        label: 'درب نوار ۱',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: { widthMm: 500, heightMm: 720, thicknessMm: 18 },
        options: { 'edge.thicknessMm': { state: 'VALUE', value: 1 } },
      },
    ],
  });
  const plan1 = engine.compileStudioDraftToOrderPlan(draft1, { orderId: 'ORD-F01-1' });
  assert.equal(plan1.dfm.status, 'OK');
  const bom1 = plan1.rows[0].bomItems[0];
  assert.deepEqual(bom1.edgeBandsMm, { L1: 1, L2: 1, W1: 1, W2: 1 });
  assert.deepEqual(bom1.cutDims, { widthMm: 498, heightMm: 718 });
  assert.equal(bom1.totalEdgeBandLengthMm, 2440);
  assert.ok(bom1.route.stations.includes('EDGE'));

  // Changing to 2mm updates cutDims & edgeBandsMm
  const draft2 = makeFlatPanelDraft({
    rows: [
      {
        studioRowId: 'row-1',
        rowOrder: 0,
        label: 'درب نوار ۲',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: { widthMm: 500, heightMm: 720, thicknessMm: 18 },
        options: { 'edge.thicknessMm': { state: 'VALUE', value: 2 } },
      },
    ],
  });
  const plan2 = engine.compileStudioDraftToOrderPlan(draft2, { orderId: 'ORD-F01-2' });
  assert.equal(plan2.dfm.status, 'OK');
  const bom2 = plan2.rows[0].bomItems[0];
  assert.deepEqual(bom2.edgeBandsMm, { L1: 2, L2: 2, W1: 2, W2: 2 });
  assert.deepEqual(bom2.cutDims, { widthMm: 496, heightMm: 716 });

  // Per-edge override via partEdges.L1['edge.thicknessMm'] = 1 over row edge.thicknessMm = 2
  const draftEdge = makeFlatPanelDraft({
    rows: [
      {
        studioRowId: 'row-1',
        rowOrder: 0,
        label: 'درب نوار ترکیبی',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: { widthMm: 500, heightMm: 720, thicknessMm: 18 },
        options: { 'edge.thicknessMm': { state: 'VALUE', value: 2 } },
        partEdges: { L1: { 'edge.thicknessMm': { state: 'VALUE', value: 1 } } },
      },
    ],
  });
  const planEdge = engine.compileStudioDraftToOrderPlan(draftEdge, { orderId: 'ORD-F01-EDGE' });
  assert.equal(planEdge.dfm.status, 'OK');
  assert.deepEqual(planEdge.rows[0].bomItems[0].edgeBandsMm, { L1: 1, L2: 2, W1: 2, W2: 2 });
  assert.deepEqual(planEdge.rows[0].bomItems[0].cutDims, { widthMm: 497, heightMm: 716 });

  // Invalid string '1' emits OPTION_VALUE_INVALID BLOCKED
  const badDraft = makeFlatPanelDraft({
    rows: [
      {
        studioRowId: 'row-1',
        rowOrder: 0,
        label: 'درب نوار خطادار',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: { widthMm: 500, heightMm: 720, thicknessMm: 18 },
        options: { 'edge.thicknessMm': { state: 'VALUE', value: '1' } },
      },
    ],
  });
  const badPlan = engine.compileStudioDraftToOrderPlan(badDraft, { orderId: 'ORD-F01-BAD' });
  assert.equal(badPlan.dfm.status, 'BLOCKED');
  assert.ok(badPlan.dfm.issues.some(i => i.code === 'OPTION_VALUE_INVALID'));
});

test('04.02-F03: ZONE, FACE_EDGE, and ZONE_EDGE options compile into cncOps, routeStations, and dfmIssues, keeping same-named zones independent', () => {
  const draft = makeFlatPanelDraft({
    rows: [
      {
        studioRowId: 'door-a',
        rowOrder: 0,
        label: 'درب الف',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          canvas: {
            faceId: 'f-a',
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 0,
            faceEdges: {
              L1: { 'edge.miter': { state: 'VALUE', value: '45_left' } },
            },
            zones: [
              {
                id: 'shared-zone',
                size: { unit: 'FLEX', weight: 1 },
                profile: 'SHAKER',
                depthMm: 3,
                options: {
                  'lighting.liner': { state: 'VALUE', value: 'recessed' },
                },
                zoneEdges: {
                  W1: { 'edge.miter': { state: 'VALUE', value: '45_top' } },
                },
              },
            ],
          },
        },
      },
      {
        studioRowId: 'door-b',
        rowOrder: 1,
        label: 'درب ب',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          canvas: {
            faceId: 'f-b',
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 0,
            zones: [
              {
                id: 'shared-zone',
                size: { unit: 'FLEX', weight: 1 },
                profile: 'FLAT',
                options: {
                  'facade.slat': { state: 'VALUE', value: 'vertical' },
                },
              },
            ],
          },
        },
      },
    ],
  });

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-F03-1' });
  assert.equal(plan.dfm.status, 'OK');

  const bomA = plan.rows.find(r => r.studioRowId === 'door-a').bomItems[0];
  assert.ok(
    bomA.cncOps.some(op => op.type === 'LIGHT_LINER_CHANNEL' && op.mode === 'recessed' && op.zoneId === 'shared-zone'),
    'Expected LIGHT_LINER_CHANNEL from ZONE scope',
  );
  assert.ok(
    bomA.cncOps.some(op => op.type === 'MITER_45' && op.mode === '45_left' && op.edge === 'L1'),
    'Expected MITER_45 from FACE_EDGE scope on L1',
  );
  assert.ok(
    bomA.cncOps.some(op => op.type === 'MITER_45' && op.mode === '45_top' && op.edge === 'W1' && op.zoneId === 'shared-zone'),
    'Expected MITER_45 from ZONE_EDGE scope on W1',
  );
  assert.equal(bomA.hasMiter45, true);
  assert.ok(bomA.route.stations.includes('CNC'));
  assert.ok(bomA.route.stations.includes('MITER'));
  assert.ok(!bomA.cncOps.some(op => op.type === 'SLAT_GROOVE'), 'door-a must not leak door-b zone options');

  const bomB = plan.rows.find(r => r.studioRowId === 'door-b').bomItems[0];
  assert.ok(
    bomB.cncOps.some(op => op.type === 'SLAT_GROOVE' && op.direction === 'vertical' && op.zoneId === 'shared-zone'),
    'Expected SLAT_GROOVE on door-b same-named zone',
  );
  assert.ok(!bomB.cncOps.some(op => op.type === 'LIGHT_LINER_CHANNEL'), 'door-b must not leak door-a zone options');
  assert.equal(bomB.hasMiter45, false);

  // DFM rule inside ZONE scope (small panel with facade.glass in zone.options)
  const smallGlassDraft = makeFlatPanelDraft({
    rows: [
      {
        studioRowId: 'narrow-door',
        rowOrder: 0,
        label: 'درب باریک شیشه‌خور',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 150,
          heightMm: 720,
          thicknessMm: 18,
          canvas: {
            faceId: 'f-narrow',
            margins: { top: 20, bottom: 20, left: 20, right: 20 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 0,
            zones: [
              {
                id: 'z-glass',
                size: { unit: 'FLEX', weight: 1 },
                profile: 'FLAT',
                options: { 'facade.glass': { state: 'VALUE', value: '2x2' } },
              },
            ],
          },
        },
      },
    ],
  });
  const smallGlassPlan = engine.compileStudioDraftToOrderPlan(smallGlassDraft, { orderId: 'ORD-F03-DFM' });
  assert.equal(smallGlassPlan.dfm.status, 'BLOCKED');
  assert.ok(smallGlassPlan.dfm.issues.some(i => i.code === 'GLASS_CUTOUT_PANEL_TOO_SMALL'));
});

test('04.02-F04: finish.backRalColor is registered and every affectsBom/recomputesCutDims option produces a measurable CanonicalOrderPlan difference', () => {
  assert.ok(engine.getOptionDefinition('finish.backRalColor'), 'finish.backRalColor must be registered');

  const std = makeVerifiedStandards();

  const makeBaseForKind = (kind) => {
    if (kind === 'CURVE_ARCH') {
      return {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: { materialId: 'mdf_bendable', thicknessMm: 18 },
        rows: [
          {
            studioRowId: 'r-curve',
            rowOrder: 0,
            label: 'قوس',
            quantity: 1,
            kind: 'CURVE_ARCH',
            spec: {
              maxSheetSpanMmFallback: 2400,
              curveArchSpec: {
                kind: 'CONCAVE_ARCH',
                heightMm: 800,
                seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
                arc: {
                  finishedRadiusMm: 300,
                  curveStartMm: 0,
                  curveEndMm: 400,
                  sweepDeg: 90,
                  skin: { method: '5+3' },
                },
              },
            },
          },
        ],
      };
    }
    if (kind === 'COLUMN') {
      return {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: {
          materialId: 'raw_mdf_16',
          thicknessMm: 18,
          pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
        },
        rows: [
          {
            studioRowId: 'r-col',
            rowOrder: 0,
            label: 'ستون',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              columnSpec: {
                kind: 'STAVE_CHAIN',
                dimensionBasis: 'FINISHED_FACE',
                widthDistribution: 'MANUAL_WITH_LOCKS',
                form: 'L_2',
                outerWidthMm: 700,
                outerDepthMm: 300,
                heightMm: 2400,
                thicknessMm: 18,
                closedLoop: false,
                generateBulkheads: false,
                staves: [
                  {
                    id: 'stave-1',
                    label: 'لت ۱',
                    quantity: 1,
                    widthMm: 250,
                    heightMm: 2400,
                    thicknessMm: 18,
                    role: 'VISIBLE_FACADE',
                    miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
                  },
                  {
                    id: 'stave-2',
                    label: 'لت ۲',
                    quantity: 1,
                    widthMm: 450,
                    heightMm: 2400,
                    thicknessMm: 18,
                    role: 'VISIBLE_FACADE',
                    jointToPrev: { kind: 'BUTT', angleDeg: 90, deductFrom: 'PREV' },
                    miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
                  },
                ],
              },
            },
          },
        ],
      };
    }
    return makeFlatPanelDraft();
  };

  const sampleTestValues = {
    'finish.doubleSided': { kind: 'FLAT_PANEL', extraOpts: { 'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' } }, val: 'same_color' },
    'facade.glass': { kind: 'FLAT_PANEL', val: '2x2' },
    'lighting.liner': { kind: 'FLAT_PANEL', val: 'recessed' },
    'hardware.hingeCount': { kind: 'FLAT_PANEL', extraOpts: { 'hardware.hingeSide': { state: 'VALUE', value: 'left' } }, val: 3 },
    'hardware.handleType': { kind: 'FLAT_PANEL', val: 'two_hole_160' },
    'hardware.shelfPins': { kind: 'FLAT_PANEL', val: 'system32_full' },
    'edge.bandsMm': { kind: 'FLAT_PANEL', val: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    'edge.thicknessMm': { kind: 'FLAT_PANEL', val: 1 },
    'edge.doubling': {
      kind: 'FLAT_PANEL',
      val: {
        mode: 'EDGE_STRIP',
        defaultDepthMm: 70,
        layerThicknessesMm: [16],
        edges: { W1: { enabled: true }, W2: { enabled: true } },
      },
    },
    'decor.steelStrip': { kind: 'FLAT_PANEL', val: 'gold' },
    'decor.columnFlower': { kind: 'FLAT_PANEL', val: 'classic' },
    'decor.crownPlinth': { kind: 'FLAT_PANEL', val: 'neoclassic' },
    'column.capital': { kind: 'COLUMN', val: 'classic' },
    'column.constructionMethod': {
      kind: 'COLUMN',
      customDraft: {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: { materialId: 'raw_mdf_16', thicknessMm: 18 },
        rows: [
          {
            studioRowId: 'r-rf',
            rowOrder: 0,
            label: 'ستون گرد',
            quantity: 1,
            kind: 'COLUMN',
            spec: {
              columnSpec: {
                kind: 'RECT_FILLETED',
                widthMm: 800,
                depthMm: 400,
                heightMm: 2400,
                thicknessMm: 18,
                openBack: false,
                corners: {
                  tl: { kind: 'FILLET', radiusMm: 20, dxMm: 0, dyMm: 0 },
                  tr: { kind: 'FILLET', radiusMm: 20, dxMm: 0, dyMm: 0 },
                  bl: { kind: 'FILLET', radiusMm: 20, dxMm: 0, dyMm: 0 },
                  br: { kind: 'FILLET', radiusMm: 20, dxMm: 0, dyMm: 0 },
                },
                constructionMethod: 'AUTO',
                shellMode: 'SEPARATE_PIECES',
                generateBulkheads: false,
              },
            },
          },
        ],
      },
      val: 'SOLID_LAMINATED',
    },
    'column.dimensionBasis': { kind: 'COLUMN', val: 'ASSEMBLY_OUTER' },
    'column.widthDistribution': { kind: 'COLUMN', val: 'EQUAL_SPLIT' },
    'curve.skin': { kind: 'CURVE_ARCH', val: '3+3+3' },
    'allowance.pressOversizePerSideMm': { kind: 'FLAT_PANEL', val: 15 },
    'allowance.cncTrimOversizePerSideMm': { kind: 'FLAT_PANEL', val: 3 },
    'allowance.ignoreUnderMm': { kind: 'FLAT_PANEL', extraOpts: { 'edge.bandsMm': { state: 'VALUE', value: { L1: 0.4, L2: 2 } } }, val: 0.3 },
    'grain.direction': { kind: 'FLAT_PANEL', val: 'LENGTHWISE' },
    'packing.level': { kind: 'FLAT_PANEL', val: 'premium' },
  };

  for (const def of engine.listOptionDefinitions()) {
    if (!def.affectsBom && !def.recomputesCutDims) continue;
    const specCase = sampleTestValues[def.id];
    assert.ok(specCase, `Test case missing for option ${def.id}`);

    const baseDraft = specCase.customDraft
      ? structuredClone(specCase.customDraft)
      : makeBaseForKind(specCase.kind);
    if (specCase.extraOpts) {
      baseDraft.rows[0].options = { ...(baseDraft.rows[0].options ?? {}), ...specCase.extraOpts };
    }
    const changedDraft = structuredClone(baseDraft);
    changedDraft.rows[0].options = {
      ...(changedDraft.rows[0].options ?? {}),
      [def.id]: { state: 'VALUE', value: specCase.val },
    };

    const basePlan = engine.compileStudioDraftToOrderPlan(baseDraft, { orderId: `ORD-C0-${def.id}` });
    const changedPlan = engine.compileStudioDraftToOrderPlan(changedDraft, { orderId: `ORD-C1-${def.id}` });

    const baseBomSig = JSON.stringify({
      bomItems: basePlan.rows[0].bomItems,
      curveDevelopments: basePlan.rows[0].curveDevelopments,
    });
    const changedBomSig = JSON.stringify({
      bomItems: changedPlan.rows[0].bomItems,
      curveDevelopments: changedPlan.rows[0].curveDevelopments,
    });

    assert.notEqual(
      baseBomSig,
      changedBomSig,
      `Option "${def.id}" declares affectsBom=${def.affectsBom}, recomputesCutDims=${def.recomputesCutDims} but produced zero measurable BOM/cutDims/curve difference in CanonicalOrderPlan`,
    );
  }
});
