import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);

function makeCalibratedStandards(overrides = {}) {
  const std = engine.initialWorkshopStandards();
  const verified = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'qa-eng',
      verifiedAt: '2026-12-12T12:00:00Z',
    };
  }
  return {
    ...std,
    sheetLimits: {
      sheet_5mm: {
        widthMm: 2440,
        heightMm: 1220,
        trimStartMm: 20,
        trimEndMm: 20,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        thicknessMm: 5,
        materialIds: ['fiber_5'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_3mm: {
        widthMm: 2750,
        heightMm: 1220,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        thicknessMm: 3,
        materialIds: ['fiber_3'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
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
      fiber_5: {
        minRadiusMm: 200,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.5,
        bendable: true,
        structuralGrade: 'HDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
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
    ...overrides,
  };
}

function make6RowCombinedDraft(standards = makeCalibratedStandards()) {
  const strips13 = [];
  for (let i = 1; i <= 13; i++) {
    strips13.push({
      id: `strip-${i}`,
      widthMm: 120 + i * 5,
      heightMm: 2400,
      quantity: 1,
      thicknessMm: 18,
    });
  }

  return {
    draftVersion: 2,
    draftId: 'draft-stage2-001',
    workshopStandards: standards,
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
      thicknessMm: 18,
      bindingMode: 'STRICT_SLOT_BINDING',
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'VALUE', value: 2 },
      edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    },
    rows: [
      {
        studioRowId: 'Row-001',
        rowOrder: 0,
        label: 'درب کابینت شیکر',
        quantity: 2,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          grainDirection: 'LENGTHWISE',
          pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          canvas: {
            faceId: 'front',
            margins: { top: 60, bottom: 60, left: 60, right: 60 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: true,
            split: 'VERTICAL',
            dividerMm: 0,
            zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 }],
          },
        },
      },
      {
        studioRowId: 'Row-002',
        rowOrder: 1,
        label: 'کشو ساده بدون CNC و بدون نوار',
        quantity: 3,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DRAWER',
          widthMm: 600,
          heightMm: 180,
          thicknessMm: 18,
          edgeBandsMm: { state: 'DISABLED' },
          pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
        },
      },
      {
        studioRowId: 'Row-003',
        rowOrder: 2,
        label: 'ستون ۸ ضلعی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2400,
            thicknessMm: 18,
            sideCount: 8,
            diameterMm: 600,
            diameterType: 'INSCRIBED',
          },
        },
      },
      {
        studioRowId: 'Row-004',
        rowOrder: 3,
        label: 'ستون ترکیبی ۱۳ تکه',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: strips13,
          },
        },
      },
      {
        studioRowId: 'Row-005',
        rowOrder: 4,
        label: 'قوس مقعر با درز پلکانی و مماس',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          layerMaterialIds: { 0: 'fiber_3', 1: 'fiber_5' },
          layerMaterialTypes: { 0: 'فیبر ۳ میل', 1: 'فیبر ۵ میل' },
          seamJointAllowancePerSideMm: { state: 'VALUE', value: 5 },
          trimAllowanceStartMm: { state: 'VALUE', value: 10 },
          trimAllowanceEndMm: { state: 'VALUE', value: 10 },
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 900,
              curveStartMm: 50,
              curveEndMm: 650,
              totalPanelLengthMm: 700,
              sweepDeg: 180,
              skin: { method: '5+3' },
            },
          },
        },
      },
      {
        studioRowId: 'Row-006',
        rowOrder: 5,
        label: 'قوس دوطرفه نامتقارن (پیوسته + لت‌دار)',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          layerMaterialIds: { 0: 'fiber_3', 1: 'fiber_5' },
          curveArchSpec: {
            kind: 'DOUBLE_EDGE',
            heightMm: 1000,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 300,
              curveStartMm: 0,
              curveEndMm: 500,
              sweepDeg: 180,
              curvatureDirection: 'CONCAVE',
              skin: { method: '5+3' },
            },
            secondArc: {
              finishedRadiusMm: 450,
              curveStartMm: 0,
              curveEndMm: 400,
              sweepDeg: 90,
              skin: {
                method: 'SEGMENTED_FACETED',
                segmentCount: 5,
                segmentThicknessMm: 18,
                miterTrimAllowanceMm: 1.5,
                startEndBevelDeg: 10,
                grainDirection: 'LENGTHWISE',
              },
            },
          },
        },
      },
    ],
  };
}

test('D10: 4-state OptionValue resolution short-circuits EXPLICIT_ZERO and DISABLED', () => {
  assert.deepEqual(
    engine.resolveOptionValueChain(
      { state: 'EXPLICIT_ZERO' },
      { state: 'VALUE', value: 10 },
      15,
      0,
    ),
    { enabled: true, value: 0 },
  );
  assert.deepEqual(
    engine.resolveOptionValueChain(
      { state: 'DISABLED' },
      { state: 'VALUE', value: 10 },
      15,
      0,
    ),
    { enabled: false, value: undefined },
  );
  assert.deepEqual(
    engine.resolveOptionValueChain(
      { state: 'INHERITED' },
      { state: 'EXPLICIT_ZERO' },
      15,
      0,
    ),
    { enabled: true, value: 0 },
  );
  assert.deepEqual(
    engine.resolveOptionValueChain(
      { state: 'INHERITED' },
      { state: 'INHERITED' },
      15,
      0,
    ),
    { enabled: true, value: 15 },
  );
});

test('D10 & D8: duplicateStudioRow clones spec cleanly, strips instance refs, and canonicalPayloadHash is deterministic', () => {
  const draft = make6RowCombinedDraft();
  draft.rows[0].spec.pieceBarcodes = ['OLD-1', 'OLD-2'];
  const dup = engine.duplicateStudioRow(draft, 'Row-001');
  assert.equal(dup.rows.length, 7);
  assert.equal(dup.rows[6].studioRowId, 'Row-001-copy-1');
  assert.equal('pieceBarcodes' in dup.rows[6].spec, false);
  assert.equal(draft.rows.length, 6);

  const h1 = engine.canonicalPayloadHash({ b: 2, a: { y: 1, x: [3, 4] } });
  const h2 = engine.canonicalPayloadHash({ a: { x: [3, 4], y: 1 }, b: 2 });
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);

  const cjsEngine = require('../dist/cjs/index.js');
  assert.equal(cjsEngine.canonicalPayloadHash({ b: 2, a: { y: 1, x: [3, 4] } }), h1);
});

test('D1-D7, D9-D10, S4-S7: 6-row combined StudioDraft compiles deterministically into CanonicalOrderPlan and valid Snapshot v2', () => {
  const draft = make6RowCombinedDraft();
  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-STAGE2-1' });

  assert.equal(plan.dfm.status, 'OK');
  assert.equal(plan.rows.length, 6);

  // Zero partId / pieceInstanceId collisions across all 6 rows
  const partIds = plan.approvedPartsSnapshot.map(p => p.partId);
  assert.equal(new Set(partIds).size, partIds.length);
  const pieceIds = plan.logicalPieces.map(p => p.pieceInstanceId);
  assert.equal(new Set(pieceIds).size, pieceIds.length);

  // Row-001 Door: EXPLICIT_ZERO pressOversize overrides projectDefaults(2) -> 500 - 2 - 2 = 496; has SHAKER CNC + EDGE
  const row1Bom = plan.rows[0].bomItems[0];
  assert.deepEqual(row1Bom.cutDims, { widthMm: 496, heightMm: 716 });
  assert.equal(row1Bom.requiresCnc, true);
  assert.ok(row1Bom.route.stations.includes('EDGE'));
  assert.ok(row1Bom.route.stations.includes('CNC'));

  // Row-002 Drawer: DISABLED edgeBands & EXPLICIT_ZERO oversizes -> no EDGE, no CNC
  const row2Bom = plan.rows[1].bomItems[0];
  assert.deepEqual(row2Bom.cutDims, { widthMm: 600, heightMm: 180 });
  assert.equal(row2Bom.requiresCnc, false);
  assert.deepEqual(row2Bom.route.stations, ['SAW', 'QC_PACK']);

  // Row-004 Composite 13 strips
  const row4Strips = plan.rows[3].bomItems.filter(b => b.partKind === 'COMPONENT');
  assert.equal(row4Strips.length, 13);

  // Row-005 Concave arch 5+3: seam-partitioned skin pieces emitted (never uncuttable full span), plus AUXILIARY_DOUBLE_STUD, 5+3 skin routes omit CNC
  const row5SkinItems = plan.rows[4].bomItems.filter(b => b.seamPartitionMeta !== undefined);
  assert.ok(row5SkinItems.length >= 4, 'Both 5+3 layers must be partitioned into >=2 pieces each');
  for (const item of row5SkinItems) {
    assert.deepEqual(item.route.stations, ['SAW', 'ASSM']);
    assert.equal(item.requiresCnc, false);
    assert.ok(item.cutDims.widthMm <= 2750);
  }
  const row5Aux = plan.rows[4].bomItems.filter(b => b.partKey.includes('aux-stud'));
  assert.ok(row5Aux.length >= 2);

  // Row-006 DOUBLE_EDGE asymmetric: arc0 (5+3, R=300, 180deg -> 959.76 -> 959.8mm) + arc1 (SEGMENTED_FACETED 5 staves)
  const row6 = plan.rows[5];
  const arc0Backing = row6.bomItems.find(b => b.partKey === 'arc0-layer-1-piece-0');
  assert.ok(arc0Backing);
  assert.equal(arc0Backing.cutDims.widthMm, 959.8); // 0.1mm precision (not 960mm)
  assert.deepEqual(arc0Backing.route.stations, ['SAW', 'ASSM']);

  const arc1Staves = row6.bomItems.filter(b => b.partKey.startsWith('arc1-stave-'));
  assert.equal(arc1Staves.length, 5);
  for (const st of arc1Staves) {
    assert.deepEqual(st.route.stations, ['SAW', 'CNC', 'MITER', 'ASSM']);
    assert.ok(st.staveMeta);
    assert.equal(st.staveMeta.grainDirection, 'LENGTHWISE');
  }
  assert.equal(arc1Staves[0].staveMeta.leftBevelDeg, 10);
  assert.equal(arc1Staves[4].staveMeta.rightBevelDeg, 0);

  // nestingParts excludes SUB_ASSEMBLY while bomItems/approvedPartsSnapshot retain them
  const subCount = plan.bomItems.filter(b => b.partKind === 'SUB_ASSEMBLY').length;
  assert.equal(subCount, 4); // Row-003, Row-004, Row-005, Row-006
  assert.equal(plan.nestingParts.length, plan.bomItems.length - subCount);

  // Snapshot v2 round-trip validation
  const snap = engine.createOrderSnapshot(plan.orderId, {
    workshopStandardsSnapshot: plan.workshopStandards,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  assert.equal(snap.schemaVersion, 3);
  const parsedBack = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(parsedBack.kind, 'APPROVED');
  assert.equal(parsedBack.schemaVersion, 3);
  assert.equal(parsedBack.snapshot.manufacturingSnapshot.curveDevelopments[1].arcs.length, 2);
});

test('D6 & S7: workshopStandards changes propagate identically to engineering outputs and Snapshot v2', () => {
  const stdA = makeCalibratedStandards({ studSpacingMm: 220, ribSpacingMm: 400, bulkheadSpacingMm: 500 });
  const stdB = makeCalibratedStandards({ studSpacingMm: 160, ribSpacingMm: 250, bulkheadSpacingMm: 300 });

  const planA = engine.compileStudioDraftToOrderPlan(make6RowCombinedDraft(stdA), { orderId: 'ORD-STD' });
  const planB = engine.compileStudioDraftToOrderPlan(make6RowCombinedDraft(stdB), { orderId: 'ORD-STD' });

  assert.equal(planA.workshopStandards.studSpacingMm, 220);
  assert.equal(planB.workshopStandards.studSpacingMm, 160);
  assert.ok(
    planB.rows[4].curveDevelopments[0].studs.length > planA.rows[4].curveDevelopments[0].studs.length,
  );
  assert.ok(
    planB.rows[4].curveDevelopments[0].ribs.length > planA.rows[4].curveDevelopments[0].ribs.length,
  );
  assert.ok(
    planB.rows[2].columnGeometries[0].bulkheads.length > planA.rows[2].columnGeometries[0].bulkheads.length,
  );
});

test('S1 & D9: invalid dimensions or missing sheet limit produce BLOCKED DFM with zero silent clamping', () => {
  const draft = make6RowCombinedDraft();
  draft.rows[5].spec.widthMm = -10;
  // Also make Row-001 invalid width
  draft.rows[0].spec.widthMm = 0;

  const blockedPlan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-BLOCKED' });
  assert.equal(blockedPlan.dfm.status, 'BLOCKED');
  assert.ok(blockedPlan.dfm.issues.some(i => i.code === 'INVALID_DIMENSIONS'));

  // Missing sheet limit on curve row -> BLOCKED SHEET_LIMIT_MISSING
  const stdNoSheets = makeCalibratedStandards({ sheetLimits: {} });
  const noSheetDraft = make6RowCombinedDraft(stdNoSheets);
  const blockedSheet = engine.compileStudioDraftToOrderPlan(noSheetDraft, { orderId: 'ORD-NOSHEET' });
  assert.equal(blockedSheet.dfm.status, 'BLOCKED');
  assert.ok(blockedSheet.dfm.issues.some(i => i.code === 'SHEET_LIMIT_MISSING'));
});

test('Gate 2 regression: Polygon COLUMN rejects non-positive or fractional row.quantity and legacy columnCount', () => {
  for (const badQty of [0, -2, 1.5, Number.NaN]) {
    const draft = {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: {},
      rows: [{
        studioRowId: 'Col-BadQty',
        quantity: badQty,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2400,
            thicknessMm: 18,
            sideCount: 8,
            diameterMm: 600,
            diameterType: 'INSCRIBED',
          },
        },
      }],
    };
    assert.equal(engine.studioDraftSchema.safeParse(draft).success, false);
  }
  const withColumnCount = {
    draftVersion: 2,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {},
    rows: [{
      studioRowId: 'Col-LegacyCount',
      quantity: 2,
      kind: 'COLUMN',
      spec: {
        columnCount: 1,
        columnSpec: {
          kind: 'REGULAR',
          heightMm: 2400,
          thicknessMm: 18,
          sideCount: 8,
          diameterMm: 600,
          diameterType: 'INSCRIBED',
        },
      },
    }],
  };
  assert.equal(engine.studioDraftSchema.safeParse(withColumnCount).success, false);
});

test('Gate 2 regression: SEGMENTED_FACETED CURVE_ARCH rejects negative or non-finite seamJointAllowancePerSideMm / trimAllowances with BLOCKED INVALID_ALLOWANCE', () => {
  for (const badVal of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const draft = {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: {},
      rows: [{
        studioRowId: 'Seg-BadAllowance',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          seamJointAllowancePerSideMm: { state: 'VALUE', value: badVal },
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 450,
              curveStartMm: 0,
              curveEndMm: 400,
              sweepDeg: 90,
              skin: { method: 'SEGMENTED_FACETED', segmentCount: 5, segmentThicknessMm: 18 },
            },
          },
        },
      }],
    };
    const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-BAD-ALLOW' });
    assert.equal(plan.dfm.status, 'BLOCKED');
    assert.ok(
      plan.dfm.issues.some(
        i => i.code === 'INVALID_ALLOWANCE' && i.anchor.field === 'seamJointAllowancePerSideMm',
      ),
      `Expected BLOCKED INVALID_ALLOWANCE for seamJointAllowancePerSideMm=${String(badVal)}`,
    );
    assert.equal(plan.rows[0].bomItems.length, 0);
  }

  const badTrimDraft = {
    draftVersion: 2,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {},
    rows: [{
      studioRowId: 'Seg-BadTrim',
      quantity: 1,
      kind: 'CURVE_ARCH',
      spec: {
        trimAllowanceStartMm: { state: 'VALUE', value: -2 },
        trimAllowanceEndMm: { state: 'VALUE', value: -3 },
        curveArchSpec: {
          kind: 'CONCAVE_ARCH',
          heightMm: 900,
          seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
          arc: {
            finishedRadiusMm: 450,
            curveStartMm: 0,
            curveEndMm: 400,
            sweepDeg: 90,
            skin: { method: 'SEGMENTED_FACETED', segmentCount: 5, segmentThicknessMm: 18 },
          },
        },
      },
    }],
  };
  const badTrimPlan = engine.compileStudioDraftToOrderPlan(badTrimDraft, { orderId: 'ORD-BAD-TRIM' });
  assert.equal(badTrimPlan.dfm.status, 'BLOCKED');
  assert.ok(badTrimPlan.dfm.issues.some(i => i.code === 'INVALID_ALLOWANCE' && i.anchor.field === 'trimAllowanceStartMm'));
  assert.ok(badTrimPlan.dfm.issues.some(i => i.code === 'INVALID_ALLOWANCE' && i.anchor.field === 'trimAllowanceEndMm'));
});
