import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);
const cjsEngine = require('../dist/cjs/index.js');

function makeCalibratedStandards() {
  const std = engine.initialWorkshopStandards();
  const verified = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'qa-phase0',
      verifiedAt: '2026-12-14T12:00:00Z',
    };
  }
  return {
    ...std,
    sheetLimits: {
      sheet_std: {
        widthMm: 2800,
        heightMm: 2070,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['oak_18', 'raw_mdf_16', 'sub_mdf_16'],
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
      oak_18: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: { standards: verified },
  };
}

test('Bug 1: row.quantity = 3 compiles 3 sub-assemblies and 3 * N pieces; columnCount is rejected', () => {
  const std = makeCalibratedStandards();

  // 1. Polygon column (4 staves per column -> 3 sub-assemblies, 12 stave pieces)
  const regularDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'Col-Qty3',
        quantity: 3,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2200,
            thicknessMm: 18,
            sideCount: 4,
            diameterMm: 400,
            diameterType: 'INSCRIBED',
          },
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(regularDraft, { orderId: 'ORD-BUG1-REG' });
  assert.equal(plan.dfm.status, 'OK');
  assert.equal(plan.schemaVersion, 3);

  const subBom = plan.rows[0].bomItems.find(b => b.partKind === 'SUB_ASSEMBLY');
  assert.ok(subBom);
  assert.equal(subBom.quantity, 3);

  const subPieces = plan.rows[0].logicalPieces.filter(lp => lp.partId === subBom.partId);
  assert.equal(subPieces.length, 3);

  const staveBoms = plan.rows[0].bomItems.filter(
    b => b.partKind === 'COMPONENT' && b.partKey.startsWith('stave-'),
  );
  assert.equal(staveBoms.length, 4);
  for (const sb of staveBoms) {
    assert.equal(sb.quantity, 3);
  }
  const stavePieceCount = plan.rows[0].logicalPieces.filter(lp =>
    staveBoms.some(sb => sb.partId === lp.partId),
  ).length;
  assert.equal(stavePieceCount, 3 * 4);

  // 2. COMPOSITE_STRIPS column (3 strips per column -> 3 sub-assemblies, 9 strip pieces)
  const compositeDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'Comp-Qty3',
        quantity: 3,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: [
              { id: 's1', widthMm: 200, heightMm: 2200, quantity: 2, thicknessMm: 18 },
              { id: 's2', widthMm: 300, heightMm: 2200, quantity: 1, thicknessMm: 18 },
            ],
          },
        },
      },
    ],
  };

  const compPlan = engine.compileStudioDraftToOrderPlan(compositeDraft, { orderId: 'ORD-BUG1-COMP' });
  assert.equal(compPlan.dfm.status, 'OK');
  const compSub = compPlan.rows[0].bomItems.find(b => b.partKind === 'SUB_ASSEMBLY');
  assert.equal(compSub.quantity, 3);
  const compPieces = compPlan.rows[0].logicalPieces.filter(lp => lp.partId !== compSub.partId);
  assert.equal(compPieces.length, 3 * 3);

  // 3. Legacy columnCount field is rejected by schema & compiler
  const legacyWithColumnCount = structuredClone(regularDraft);
  legacyWithColumnCount.rows[0].spec.columnCount = 1;
  assert.equal(engine.studioDraftSchema.safeParse(legacyWithColumnCount).success, false);
  assert.throws(() =>
    engine.compileStudioDraftToOrderPlan(legacyWithColumnCount, { orderId: 'ORD-BUG1-REJECT' }),
  );
});

test('Bug 4: production-sequencer enforces MITER before ASSM and coating/miter timing invariants', () => {
  // Direct unit tests on sequenceProductionRoute across coatings & miterTiming
  const veneerAfter = engine.sequenceProductionRoute({
    stations: ['SAW', 'ASSM', 'MITER', 'VENEER_PRESS', 'EDGE', 'CNC', 'DRILL', 'SANDING', 'PAINT', 'TRIM', 'QC_PACK', 'LOAD', 'INST'],
    coating: 'VENEER',
    miterTiming: 'AFTER_COATING',
  });
  assert.equal(veneerAfter.issues.length, 0);
  assert.deepEqual(veneerAfter.route.stations, [
    'SAW',
    'VENEER_PRESS',
    'EDGE',
    'CNC',
    'DRILL',
    'MITER',
    'SANDING',
    'ASSM',
    'TRIM',
    'QC_PACK',
    'LOAD',
    'INST',
  ]);
  assert.equal(cjsEngine.sequenceProductionRoute({
    stations: ['SAW', 'ASSM', 'MITER', 'VENEER_PRESS', 'EDGE', 'CNC', 'DRILL', 'SANDING', 'PAINT', 'TRIM', 'QC_PACK', 'LOAD', 'INST'],
    coating: 'VENEER',
    miterTiming: 'AFTER_COATING',
  }).route.stations.join(','), veneerAfter.route.stations.join(','));

  const veneerBefore = engine.sequenceProductionRoute({
    stations: ['SAW', 'VENEER_PRESS', 'ASSM', 'MITER', 'CNC', 'SANDING', 'TRIM', 'QC_PACK'],
    coating: 'VENEER',
    miterTiming: 'BEFORE_COATING',
  });
  assert.equal(veneerBefore.issues.length, 0);
  assert.deepEqual(veneerBefore.route.stations, [
    'SAW',
    'CNC',
    'MITER',
    'VENEER_PRESS',
    'SANDING',
    'ASSM',
    'TRIM',
    'QC_PACK',
  ]);

  const membraneAfter = engine.sequenceProductionRoute({
    stations: ['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'TRIM', 'ASSM', 'MITER', 'QC_PACK'],
    coating: 'MEMBRANE',
    miterTiming: 'AFTER_COATING',
  });
  assert.equal(membraneAfter.issues.length, 0);
  assert.deepEqual(membraneAfter.route.stations, [
    'SAW',
    'CNC',
    'SANDING',
    'GLUE',
    'VACUUM',
    'TRIM',
    'MITER',
    'ASSM',
    'QC_PACK',
  ]);

  const membraneBefore = engine.sequenceProductionRoute({
    stations: ['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'TRIM', 'ASSM', 'MITER', 'QC_PACK'],
    coating: 'MEMBRANE',
    miterTiming: 'BEFORE_COATING',
  });
  assert.equal(membraneBefore.issues.length, 0);
  assert.deepEqual(membraneBefore.route.stations, [
    'SAW',
    'CNC',
    'MITER',
    'SANDING',
    'GLUE',
    'VACUUM',
    'TRIM',
    'ASSM',
    'QC_PACK',
  ]);

  // Explicit order validation emits BLOCKED INVALID_STATION_ORDER when physical invariants are violated
  const invalidMiterAfterAssm = engine.sequenceProductionRoute({
    stations: ['SAW', 'VENEER_PRESS', 'ASSM', 'MITER', 'QC_PACK'],
    preserveExplicitOrder: true,
    coating: 'VENEER',
    miterTiming: 'AFTER_COATING',
  });
  assert.ok(invalidMiterAfterAssm.issues.some(i => i.code === 'INVALID_STATION_ORDER' && i.severity === 'BLOCKED'));

  const invalidTrimAfterQc = engine.sequenceProductionRoute({
    stations: ['SAW', 'QC_PACK', 'TRIM'],
    preserveExplicitOrder: true,
  });
  assert.ok(invalidTrimAfterQc.issues.some(i => i.code === 'INVALID_STATION_ORDER' && i.severity === 'BLOCKED'));

  const invalidMiterBeforeVeneerWhenAfterCoating = engine.sequenceProductionRoute({
    stations: ['SAW', 'MITER', 'VENEER_PRESS', 'ASSM'],
    preserveExplicitOrder: true,
    coating: 'VENEER',
    miterTiming: 'AFTER_COATING',
  });
  assert.ok(invalidMiterBeforeVeneerWhenAfterCoating.issues.some(i => i.code === 'INVALID_STATION_ORDER' && i.severity === 'BLOCKED'));

  // End-to-end compileStudioDraftToOrderPlan: VENEER + MITER on COLUMN (polygon & composite) ALWAYS puts VENEER_PRESS -> ... -> MITER -> ASSM
  const std = makeCalibratedStandards();
  const draft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'Col-Veneer-Miter',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish: 'VENEER',
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2400,
            thicknessMm: 18,
            sideCount: 4,
            diameterMm: 400,
            diameterType: 'INSCRIBED',
          },
          faceOverrides: {
            'face-0': {
              faceId: 'F1',
              finish: 'VENEER',
              canvas: {
                faceId: 'F1',
                margins: { top: 40, bottom: 40, left: 40, right: 40 },
                offsetX: 0,
                offsetY: 0,
                mirror: 'NONE',
                symmetric: true,
                split: 'VERTICAL',
                dividerMm: 0,
                options: {
                  'finish.coating': { state: 'VALUE', value: 'VENEER' },
                  'edge.miter': { state: 'VALUE', value: '45_left' },
                },
                zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
              },
            },
          },
        },
      },
      {
        studioRowId: 'Comp-Veneer-Miter',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish: 'VENEER',
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'PARAMETRIC_ASSEMBLY',
            heightMm: 2400,
            strips: [
              {
                id: 's1',
                widthMm: 200,
                heightMm: 2400,
                quantity: 1,
                thicknessMm: 18,
                canvas: {
                  faceId: 's1-face',
                  margins: { top: 40, bottom: 40, left: 40, right: 40 },
                  offsetX: 0,
                  offsetY: 0,
                  mirror: 'NONE',
                  symmetric: true,
                  split: 'VERTICAL',
                  dividerMm: 0,
                  options: {
                    'finish.coating': { state: 'VALUE', value: 'VENEER' },
                    'edge.miter': { state: 'VALUE', value: '45_all' },
                  },
                  zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLAT' }],
                },
              },
              { id: 's2', widthMm: 200, heightMm: 2400, quantity: 1, thicknessMm: 18 },
            ],
            joints: [
              {
                from: { stripId: 's1', occurrence: 0, edge: 'L2' },
                to: { stripId: 's2', occurrence: 0, edge: 'L1' },
                kind: 'MITER',
                angleDeg: 90,
                deductFrom: 'NEITHER',
              },
            ],
          },
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-BUG4-VENEER' });
  assert.equal(plan.dfm.status, 'OK');

  const polyF1 = plan.rows[0].bomItems.find(b => b.faceId === 'F1');
  assert.ok(polyF1);
  const pVeneer = polyF1.route.stations.indexOf('VENEER_PRESS');
  const pMiter = polyF1.route.stations.indexOf('MITER');
  const pAssm = polyF1.route.stations.indexOf('ASSM');
  assert.ok(pVeneer >= 0 && pMiter > pVeneer && pAssm > pMiter,
    `Expected VENEER_PRESS -> ... -> MITER -> ASSM, got ${polyF1.route.stations.join(' -> ')}`);

  const compS1 = plan.rows[1].bomItems.find(b => b.partKey.startsWith('strip-s1'));
  assert.ok(compS1);
  const cVeneer = compS1.route.stations.indexOf('VENEER_PRESS');
  const cMiter = compS1.route.stations.indexOf('MITER');
  const cAssm = compS1.route.stations.indexOf('ASSM');
  assert.ok(cVeneer >= 0 && cMiter > cVeneer && cAssm > cMiter,
    `Expected VENEER_PRESS -> ... -> MITER -> ASSM, got ${compS1.route.stations.join(' -> ')}`);

  // Also verify miterTiming: 'BEFORE_COATING' puts MITER before VENEER_PRESS and before ASSM
  const beforeDraft = structuredClone(draft);
  beforeDraft.rows = [beforeDraft.rows[0]];
  beforeDraft.rows[0].spec.miterTiming = 'BEFORE_COATING';
  const beforePlan = engine.compileStudioDraftToOrderPlan(beforeDraft, { orderId: 'ORD-BUG4-BEFORE' });
  const beforeF1 = beforePlan.rows[0].bomItems.find(b => b.faceId === 'F1');
  assert.ok(beforeF1);
  const bVeneer = beforeF1.route.stations.indexOf('VENEER_PRESS');
  const bMiter = beforeF1.route.stations.indexOf('MITER');
  const bAssm = beforeF1.route.stations.indexOf('ASSM');
  assert.ok(bMiter >= 0 && bMiter < bVeneer && bVeneer < bAssm,
    `Expected MITER -> VENEER_PRESS -> ... -> ASSM, got ${beforeF1.route.stations.join(' -> ')}`);
});

test('Bug 5a: snapshots.ts accepts RECT_FILLETED and SOLID_MACHINED/SOLID_LAMINATED at schemaVersion = 3', () => {
  assert.equal(engine.schemaVersion, 3);
  assert.deepEqual(engine.SUPPORTED_SCHEMA_VERSIONS, [3]);

  const partId = engine.partId('ORD-FILLET', 'row-1', 'subassembly');
  const assembly = {
    kind: 'SUB_ASSEMBLY',
    partId,
    finishedDims: { widthMm: 800, heightMm: 2400 },
    sheetNestable: false,
    materialCostExempt: true,
    pieces: [{ pieceInstanceId: engine.pieceInstanceId(partId, '1') }],
  };

  const mfg = {
    ...engine.emptyManufacturingSnapshot(),
    columnGeometries: [
      {
        partId,
        kind: 'RECT_FILLETED',
        heightMm: 2400,
        outerVertices: [
          { xMm: 0, yMm: 0 },
          { xMm: 800, yMm: 0 },
          { xMm: 800, yMm: 400 },
          { xMm: 0, yMm: 400 },
        ],
        edges: [
          { edgeIndex: 0, faceId: 'F1', lengthMm: 400, edgeBevelDeg: 0, role: 'VISIBLE_FACADE' },
        ],
        bulkheads: [],
      },
    ],
    curveDevelopments: [
      {
        partId,
        kind: 'RECT_FILLETED',
        method: 'SOLID_MACHINED',
        curvatureDirection: 'CONVEX',
        finishedRadiusMm: 20,
        sweepDeg: 90,
        layers: [
          {
            layerIndex: 0,
            role: 'VISIBLE_FACADE',
            thicknessMm: 18,
            neutralAxisRadiusMm: 11,
            developedArcMm: 31.4,
            cutLengthMm: 31.4,
          },
        ],
        arcs: [
          {
            arcIndex: 0,
            method: 'SOLID_LAMINATED',
            curvatureDirection: 'CONVEX',
            finishedRadiusMm: 20,
            sweepDeg: 90,
            layers: [
              {
                layerIndex: 0,
                role: 'VISIBLE_FACADE',
                thicknessMm: 18,
                neutralAxisRadiusMm: 11,
                developedArcMm: 31.4,
                cutLengthMm: 31.4,
              },
            ],
          },
        ],
      },
    ],
  };

  const snap = engine.createOrderSnapshot('ORD-FILLET', {
    workshopStandardsSnapshot: makeCalibratedStandards(),
    approvedPartsSnapshot: [assembly],
    manufacturingSnapshot: mfg,
  });

  assert.equal(snap.schemaVersion, 3);
  const roundTrip = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(roundTrip.kind, 'APPROVED');
  assert.equal(roundTrip.schemaVersion, 3);
  assert.equal(roundTrip.snapshot.manufacturingSnapshot.columnGeometries[0].kind, 'RECT_FILLETED');
  assert.equal(roundTrip.snapshot.manufacturingSnapshot.curveDevelopments[0].kind, 'RECT_FILLETED');
  assert.equal(roundTrip.snapshot.manufacturingSnapshot.curveDevelopments[0].method, 'SOLID_MACHINED');
  assert.equal(roundTrip.snapshot.manufacturingSnapshot.curveDevelopments[0].arcs[0].method, 'SOLID_LAMINATED');

  // Registry accepts SOLID_MACHINED and SOLID_LAMINATED for curve.skin
  const regOk = engine.validateOptionsAgainstRegistry(
    { 'curve.skin': { state: 'VALUE', value: 'SOLID_MACHINED' } },
    'ROW',
    'CURVE_ARCH',
  );
  assert.equal(regOk.length, 0);
  const regLamOk = engine.validateOptionsAgainstRegistry(
    { 'curve.skin': { state: 'VALUE', value: 'SOLID_LAMINATED' } },
    'ROW',
    'CURVE_ARCH',
  );
  assert.equal(regLamOk.length, 0);
});

test('Bug 5b: computeRowEngineeringHash changes for every real engineering parameter and ignores rowOrder & appliedTemplateSnapshot', () => {
  const std = makeCalibratedStandards();
  const baseDraft = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'Hash-Col-1',
        rowOrder: 0,
        quantity: 1,
        kind: 'COLUMN',
        appliedTemplateSnapshot: {
          templateId: 'tpl-v1',
          code: 'KD-COL-1',
          nameFa: 'قالب اولیه',
          level: 'KARDO_DEFAULT',
          category: 'COLUMN_PRESET',
          schemaVersion: 1,
          appliedAtIso: '2026-12-14T10:00:00Z',
          payloadSnapshot: { preset: 'base' },
        },
        spec: {
          finish: 'VENEER',
          assemblyGroupId: 'group-A',
          integrityMode: 'CONNECTED_TO_END',
          miterTiming: 'AFTER_COATING',
          constructionMethod: '5+3',
          corners: {
            tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
            bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
            br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
          },
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'PARAMETRIC_ASSEMBLY',
            heightMm: 2400,
            strips: [
              {
                id: 's1',
                widthMm: 200,
                heightMm: 2400,
                quantity: 1,
                thicknessMm: 18,
                miterEdges: { left: 'NONE', right: 'MITER_45' },
                assemblyGroupId: 'group-A',
                integrityMode: 'CONNECTED_TO_END',
                miterTiming: 'AFTER_COATING',
                canvas: {
                  faceId: 's1-face',
                  margins: { top: 60, bottom: 60, left: 60, right: 60 },
                  offsetX: 0,
                  offsetY: 0,
                  mirror: 'NONE',
                  symmetric: false,
                  split: 'VERTICAL',
                  dividerMm: 0,
                  options: {
                    'lighting.liner': { state: 'VALUE', value: 'recessed' },
                    'decor.steelStrip': { state: 'VALUE', value: 'gold' },
                  },
                  zones: [
                    { id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'FLUTED', depthMm: 6 },
                  ],
                },
                surface: {
                  surfaceElements: [
                    { id: 'el-1', kind: 'LIGHT_LINER', refEdge: 'LEFT', offsetMm: 15, widthMm: 18, depthMm: 8 },
                  ],
                },
              },
              {
                id: 's2',
                widthMm: 250,
                heightMm: 2400,
                quantity: 1,
                thicknessMm: 18,
              },
            ],
            joints: [
              {
                from: { stripId: 's1', occurrence: 0, edge: 'L2' },
                to: { stripId: 's2', occurrence: 0, edge: 'L1' },
                kind: 'MITER',
                angleDeg: 90,
                deductFrom: 'NEITHER',
              },
            ],
          },
        },
      },
    ],
  };

  const getHash = draft =>
    engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-HASH' }).rows[0].rowEngineeringHash;

  const baseHash = getHash(baseDraft);
  assert.equal(baseHash.length, 64);
  assert.equal(
    cjsEngine.compileStudioDraftToOrderPlan(baseDraft, { orderId: 'ORD-HASH' }).rows[0].rowEngineeringHash,
    baseHash,
  );

  // Invariance: changing rowOrder or appliedTemplateSnapshot MUST NOT change hash
  const metadataChanged = structuredClone(baseDraft);
  metadataChanged.rows[0].rowOrder = 42;
  metadataChanged.rows[0].appliedTemplateSnapshot = {
    ...metadataChanged.rows[0].appliedTemplateSnapshot,
    nameFa: 'نام جدید قالب',
    appliedAtIso: '2026-12-14T23:59:59Z',
  };
  assert.equal(getHash(metadataChanged), baseHash);

  // Sensitivity: every single engineering mutation MUST change rowEngineeringHash
  const mutations = [
    ['stave width', d => { d.rows[0].spec.columnSpec.strips[0].widthMm = 210; }],
    ['joint angle', d => { d.rows[0].spec.columnSpec.joints[0].angleDeg = 135; }],
    ['miter edge', d => { d.rows[0].spec.columnSpec.strips[0].miterEdges.left = 'MITER_45'; }],
    ['margin top', d => { d.rows[0].spec.columnSpec.strips[0].canvas.margins.top = 100; }],
    ['margin bottom', d => { d.rows[0].spec.columnSpec.strips[0].canvas.margins.bottom = 100; }],
    ['margin left', d => { d.rows[0].spec.columnSpec.strips[0].canvas.margins.left = 100; }],
    ['margin right', d => { d.rows[0].spec.columnSpec.strips[0].canvas.margins.right = 140; }],
    ['groove depth', d => { d.rows[0].spec.columnSpec.strips[0].canvas.zones[0].depthMm = 8; }],
    ['liner object offset', d => { d.rows[0].spec.columnSpec.strips[0].surface.surfaceElements[0].offsetMm = 25; }],
    ['steel strip option', d => { d.rows[0].spec.columnSpec.strips[0].canvas.options['decor.steelStrip'] = { state: 'VALUE', value: 'silver' }; }],
    ['assemblyGroupId', d => { d.rows[0].spec.assemblyGroupId = 'group-B'; }],
    ['integrityMode', d => { d.rows[0].spec.integrityMode = 'MONOLITHIC_BLANK'; }],
    ['miterTiming', d => { d.rows[0].spec.miterTiming = 'BEFORE_COATING'; }],
    ['corner fillet radius', d => { d.rows[0].spec.corners.tl.radiusMm = 120; }],
    ['constructionMethod', d => { d.rows[0].spec.constructionMethod = 'SOLID_MACHINED'; }],
  ];

  for (const [label, mutate] of mutations) {
    const mutated = structuredClone(baseDraft);
    mutate(mutated);
    const mutatedHash = getHash(mutated);
    assert.notEqual(
      mutatedHash,
      baseHash,
      `Expected rowEngineeringHash to change when mutating "${label}"`,
    );
  }
});
