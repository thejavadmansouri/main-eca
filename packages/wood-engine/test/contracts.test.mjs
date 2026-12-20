import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';
const require = createRequire(import.meta.url);

const orderId = 'order/17';
const partId = engine.partId(orderId, 'row-id', 'face');
const assemblyId = engine.partId(orderId, 'row-id', 'column');
const parentPieceId = engine.pieceInstanceId(assemblyId, 'a');
const finishedDims = { widthMm: 400, heightMm: 716 };
const thickness = { measurementStatus: 'CALIPER_VERIFIED', nominalThicknessMm: 18, measuredThicknessMm: 17.9 };
const component = {
  kind: 'COMPONENT', partId, finishedDims, cutDims: { widthMm: 404.78, heightMm: 720 },
  materialId: 'oak', role: 'VISIBLE_FACADE', thickness,
  sheetNestable: true, materialCostExempt: false,
  pieces: [
    { pieceInstanceId: engine.pieceInstanceId(partId, 'a'),
      binding: { mode: 'STRICT_SLOT_BINDING', parentPieceId, slotId: 'face-1' } },
    { pieceInstanceId: engine.pieceInstanceId(partId, 'b'),
      binding: { mode: 'DYNAMIC_POOL_BINDING', poolId: 'spares' } },
  ],
};
const assembly = {
  kind: 'SUB_ASSEMBLY', partId: assemblyId, finishedDims, sheetNestable: false, materialCostExempt: true,
  pieces: [{ pieceInstanceId: parentPieceId }],
};
const approval = () => ({
  workshopStandardsSnapshot: engine.initialWorkshopStandards(),
  approvedPartsSnapshot: structuredClone([component, assembly]),
});
const invalid = (schema, input) => assert.equal(schema.safeParse(input).success, false);

test('snapshots are detached, immutable and revisioned, with no re-evaluation on read', () => {
  const input = approval();
  const first = engine.createOrderSnapshot(orderId, input);
  assert.equal(first.engineVersion, require('../package.json').version);
  assert.equal(first.revision, 1);
  input.workshopStandardsSnapshot.studSpacingMm = 170;
  input.approvedPartsSnapshot[0].cutDims.widthMm = 777;
  assert.equal(first.workshopStandardsSnapshot.studSpacingMm, 220);
  assert.throws(() => { first.approvedPartsSnapshot[0].pieces[0].binding.slotId = 'changed'; }, TypeError);
  const old = { ...first, engineVersion: '0.0.5' };
  const read = engine.readOrderSnapshot(JSON.stringify(old));
  assert.equal(read.kind, 'APPROVED');
  assert.deepEqual(read.snapshot, old);
  assert.equal(read.snapshot.approvedPartsSnapshot[0].cutDims.widthMm, 404.78);
  const next = engine.reviseOrderSnapshot(read.snapshot, input);
  assert.equal(next.revision, 2);
  assert.equal(next.orderId, first.orderId);
  assert.equal(next.approvedPartsSnapshot[0].cutDims.widthMm, 777);
  assert.throws(() => engine.readOrderSnapshot({ ...old, schemaVersion: 999 }));
  assert.throws(() => engine.readOrderSnapshot({ ...old, approvedPartsSnapshot: [] }));
  assert.throws(() => engine.readOrderSnapshot('{'));
});

test('legacy objects round-trip without edits or invented defaults', () => {
  const draft = { schemaVersion: 'draft/2', designSnapshot: { params: { cncOversizeMm: 20 } }, custom: [null, 2] };
  const read = engine.readOrderSnapshot(draft);
  assert.equal(read.kind, 'LEGACY');
  assert.deepEqual(read.snapshot, draft);
  assert.ok(Object.isFrozen(read.snapshot.designSnapshot.params));
  assert.ok(!Object.isFrozen(draft.designSnapshot.params));
  assert.deepEqual(engine.readOrderSnapshot(JSON.stringify(draft)), read);
});

test('identity depends on stable keys, not ordering or dimensions', () => {
  const ids = keys => Object.fromEntries(keys.map(rowKey => [rowKey,
    engine.pieceInstanceId(engine.partId(orderId, rowKey, 'face'), 'slot-2')]));
  assert.deepEqual(ids(['row-1', 'row-2']), ids(['row-2', 'row-1']));
  assert.notEqual(engine.partId('a/b', 'c', 'd'), engine.partId('a', 'b/c', 'd'));
  assert.notEqual(component.pieces[0].pieceInstanceId, component.pieces[1].pieceInstanceId);
  assert.throws(() => engine.partId(orderId, '', 'slot'));
});

test('physical assembly relationships cannot double-occupy, cycle or bill another sheet', () => {
  const schema = engine.approvedPartsSnapshotSchema;
  schema.parse([assembly, component]);
  invalid(schema, [component]);
  invalid(schema, [assembly, { ...component, pieces: [component.pieces[0], component.pieces[0]] }]);
  invalid(schema, [assembly, { ...component, pieces: [
    component.pieces[0], { ...component.pieces[0], pieceInstanceId: 'other' },
  ] }]);
  invalid(schema, [{ ...assembly, pieces: [{ pieceInstanceId: parentPieceId, binding: component.pieces[0].binding }] }]);
  invalid(engine.partSchema, { ...assembly, sheetNestable: true });
  invalid(engine.partSchema, { ...assembly, materialCostExempt: false });
  invalid(engine.assemblyBindingSchema, { mode: 'STRICT_SLOT_BINDING', parentPieceId });
});

test('thickness evidence, roles and DFM severity are validated at runtime', () => {
  engine.thicknessSchema.parse({ measurementStatus: 'UNVERIFIED', nominalThicknessMm: null, measuredThicknessMm: null });
  engine.thicknessSchema.parse({ ...thickness, measurementStatus: 'NOMINAL_ONLY', measuredThicknessMm: null });
  invalid(engine.thicknessSchema, { ...thickness, measuredThicknessMm: null });
  invalid(engine.thicknessSchema, { ...thickness, measurementStatus: 'NOMINAL_ONLY' });
  for (const role of ['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE']) engine.materialRoleSchema.parse(role);
  invalid(engine.materialRoleSchema, 'UNKNOWN');
  const issue = { severity: 'WARNING', code: 'RADIUS', message: 'check radius',
    anchor: { faceId: 'f', point: { xMm: 0, yMm: 2 } },
    suggestedFix: { action: 'set', field: 'radius', value: 300 } };
  engine.dfmResultSchema.parse({ status: 'WARNING', issues: [issue] });
  invalid(engine.dfmResultSchema, { status: 'OK', issues: [issue] });
  invalid(engine.dfmIssueSchema, { ...issue, anchor: { edge: 'T' } });
});

test('explicit route sequence is retained and TRIM must precede QC', () => {
  const stations = ['CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'];
  assert.ok(engine.STATION_CODES.indexOf('TRIM') < engine.STATION_CODES.indexOf('QC_PACK'));
  assert.ok(engine.STATION_CODES.includes('PLANER'));
  assert.ok(engine.STATION_CODES.includes('MOLDER'));
  assert.ok(engine.STATION_CODES.indexOf('SAW') < engine.STATION_CODES.indexOf('PLANER'));
  assert.ok(engine.STATION_CODES.indexOf('PLANER') < engine.STATION_CODES.indexOf('MOLDER'));
  assert.equal(engine.STATION_CODES.length, 18);
  for (const profile of ['POLYURETHANE_PAINT', 'NATURAL_VENEER_FLAT', 'NATURAL_VENEER_CURVED', 'PVC_MEMBRANE']) {
    assert.deepEqual(engine.routeSchema.parse({ profile, preserveExplicitOrder: true, stations }).stations, stations);
    const preset = engine.ROUTE_PROFILES[profile];
    assert.ok(preset, `Missing ROUTE_PROFILES preset for ${profile}`);
    assert.deepEqual(engine.routeSchema.parse(preset), preset);
  }
  assert.equal(engine.ROUTE_PROFILES.POLYURETHANE_PAINT.preserveExplicitOrder, false);
  assert.deepEqual(engine.ROUTE_PROFILES.POLYURETHANE_PAINT.stations, ['SAW', 'EDGE', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK']);
  assert.equal(engine.ROUTE_PROFILES.NATURAL_VENEER_FLAT.preserveExplicitOrder, false);
  assert.deepEqual(engine.ROUTE_PROFILES.NATURAL_VENEER_FLAT.stations, ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'SANDING', 'TRIM', 'ASSM', 'QC_PACK']);
  assert.equal(engine.ROUTE_PROFILES.NATURAL_VENEER_CURVED.preserveExplicitOrder, true);
  assert.deepEqual(engine.ROUTE_PROFILES.NATURAL_VENEER_CURVED.stations, ['CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK']);
  assert.equal(engine.ROUTE_PROFILES.PVC_MEMBRANE.preserveExplicitOrder, false);
  assert.deepEqual(engine.ROUTE_PROFILES.PVC_MEMBRANE.stations, ['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'TRIM', 'ASSM', 'QC_PACK']);
  assert.deepEqual(engine.stripPaintForVeneeredRoute(['SAW', 'CNC', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK']), ['SAW', 'CNC', 'VENEER_PRESS', 'TRIM', 'QC_PACK']);
  assert.deepEqual(engine.stripPaintForVeneeredRoute(['SAW', 'CNC', 'VACUUM', 'PAINT', 'QC_PACK']), ['SAW', 'CNC', 'VACUUM', 'QC_PACK']);
  assert.deepEqual(engine.stripPaintForVeneeredRoute(['SAW', 'CNC', 'SANDING', 'PAINT', 'QC_PACK']), ['SAW', 'CNC', 'SANDING', 'PAINT', 'QC_PACK']);
  invalid(engine.routeSchema, { profile: null, preserveExplicitOrder: true, stations: ['QC_PACK', 'TRIM'] });
});

test('nested canvas, chamfers, free vertices and explicit composite modes', () => {
  const zone = { id: 'a', size: { unit: 'MM', locked: true, value: 35 }, profile: 'SHAKER' };
  const canvas = {
    faceId: 'face', margins: { top: 200, bottom: 50, left: 10, right: 20 }, offsetX: -2, offsetY: 3,
    mirror: 'X', symmetric: true, datumAlign: { datumId: 'd', axis: 'Y', offsetMm: -5 }, presetId: 'preset',
    split: 'VERTICAL', dividerMm: 60, zones: [{ ...zone, split: 'HORIZONTAL', zones: [zone] }],
  };
  engine.faceCanvasSchema.parse(canvas);
  invalid(engine.faceCanvasSchema, { ...canvas, zones: [{ ...zone, zones: [zone] }] });
  const base = { heightMm: 1000, thicknessMm: 18, faces: [canvas] };
  const regular = { ...base, kind: 'REGULAR', sideCount: 7, diameterMm: 600, diameterType: 'INSCRIBED' };
  const schema = engine.columnSpecSchema;
  schema.parse(regular);
  schema.parse({ ...regular, diameterType: 'CIRCUMSCRIBED' });
  invalid(schema, { ...regular, sideCount: 13 });
  const c = { dxMm: 80, dyMm: 120 };
  schema.parse({ ...base, kind: 'RECT_CHAMFERED', widthMm: 600, depthMm: 400,
    chamfers: { tl: c, tr: c, br: c, bl: c } });
  schema.parse({ ...base, kind: 'CUSTOM_POLYGON', vertices: [
    { xMm: 0, yMm: 0 }, { xMm: 500, yMm: 0 }, { xMm: 10, yMm: 500 },
  ] });
  const strips = [{ ...finishedDims, id: 's', quantity: 2, thicknessMm: 18 }];
  const customer = { kind: 'COMPOSITE_STRIPS', mode: 'CUSTOMER_CUTLIST', strips };
  schema.parse(customer);
  const param = { ...customer, mode: 'PARAMETRIC_ASSEMBLY' };
  invalid(schema, param);
  const end = { stripId: 's', occurrence: 0, edge: 'L1' };
  const joints = [{ from: end, to: { ...end, occurrence: 1 }, kind: 'BUTT', angleDeg: 90, deductFrom: 'TO' }];
  schema.parse({ ...param, joints });
  invalid(schema, { ...customer, joints });
});

test('skin methods, supported seams and workshop limits', () => {
  const standards = engine.initialWorkshopStandards();
  engine.workshopStandardsSchema.parse(standards);
  invalid(engine.workshopStandardsSchema, { ...standards, studSpacingMm: 0 });
  for (const skin of [{ method: '5+3' }, { method: '3+3+3' }, { method: 'Kerf 16+3' },
    { method: 'SEGMENTED_FACETED', segmentCount: 8, segmentThicknessMm: 18 }]) {
    const arc = { finishedRadiusMm: 300, curveStartMm: 0, curveEndMm: 500, sweepDeg: 180, skin };
    engine.curveArchSpecSchema.parse({ kind: 'CONCAVE_ARCH', heightMm: 800, seams: standards.seams, arc });
  }
  engine.seamPolicySchema.parse({ ...standards.seams, minStaggerMm: 299 });
  invalid(engine.seamPolicySchema, { ...standards.seams, minStaggerMm: 0 });
  invalid(engine.seamPolicySchema, { ...standards.seams, support: 'FREE' });
  invalid(engine.skinSchema, { method: 'SEGMENTED_FACETED', segmentCount: 1 });
});

test('1A.1 calibration metadata tags initial defaults as DEFAULT and supports verified material limits', () => {
  const standards = engine.initialWorkshopStandards();
  assert.equal(standards.standardStudWidthMm, 18);
  assert.equal(standards.minEdgeBearingMm, 18);
  for (const key of engine.CALIBRATION_KEYS) {
    assert.equal(standards.calibration.standards[key].status, 'DEFAULT');
  }

  const calibrated = {
    ...standards,
    sheetLimits: {
      sheet1: { widthMm: 2440, heightMm: 1220, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    cncBedLimits: {
      cnc1: { widthMm: 2800, heightMm: 1300, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    materialLimits: {
      mdf16: {
        minRadiusMm: 200,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: {
      standards: {
        ...standards.calibration.standards,
        materialLimits: {
          status: 'MATERIAL_VERIFIED',
          verifiedBy: 'qa-tech',
          verifiedAt: '2026-12-12T10:00:00Z',
          note: 'Caliper verified',
        },
      },
    },
  };
  assert.equal(engine.workshopStandardsSchema.parse(calibrated).materialLimits.mdf16.structuralGrade, 'STRUCTURAL_MDF');
  invalid(engine.workshopStandardsSchema, {
    ...calibrated,
    calibration: { standards: { unknownKey: { status: 'DEFAULT' } } },
  });
});

test('1A.1 FaceZone lockMode supports MM/PERCENT/FLEX and rejects contradictions', () => {
  const mkCanvas = size => ({
    faceId: 'f1',
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: false,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [{ id: 'z1', size, profile: 'FLAT' }],
  });

  // Legacy & explicit valid forms
  engine.faceCanvasSchema.parse(mkCanvas({ unit: 'MM', value: 120, locked: true }));
  assert.deepEqual(engine.resolveZoneLock({ unit: 'MM', value: 120, locked: true }), {
    lockMode: 'FIXED_MM',
    lockedSizeMm: 120,
  });

  engine.faceCanvasSchema.parse(mkCanvas({ unit: 'PERCENT', value: 50, locked: true }));
  assert.deepEqual(engine.resolveZoneLock({ unit: 'PERCENT', value: 50, locked: true }), {
    lockMode: 'FIXED_PERCENT',
  });

  const pctFixedMm = { unit: 'PERCENT', value: 50, lockMode: 'FIXED_MM', lockedSizeMm: 220 };
  engine.faceCanvasSchema.parse(mkCanvas(pctFixedMm));
  assert.deepEqual(engine.resolveZoneLock(pctFixedMm), {
    lockMode: 'FIXED_MM',
    lockedSizeMm: 220,
  });

  const flexFixedMm = { unit: 'FLEX', weight: 1, lockMode: 'FIXED_MM', lockedSizeMm: 220 };
  engine.faceCanvasSchema.parse(mkCanvas(flexFixedMm));
  assert.deepEqual(engine.resolveZoneLock(flexFixedMm), {
    lockMode: 'FIXED_MM',
    lockedSizeMm: 220,
  });

  engine.faceCanvasSchema.parse(mkCanvas({ unit: 'FLEX', weight: 2, lockMode: 'UNLOCKED' }));

  // Contradictions and invalid lock modes
  invalid(engine.zoneSizeSchema, { unit: 'MM', value: 100, locked: false, lockMode: 'FIXED_MM' });
  invalid(engine.zoneSizeSchema, { unit: 'PERCENT', value: 50, locked: false, lockMode: 'FIXED_PERCENT' });
  invalid(engine.zoneSizeSchema, { unit: 'MM', value: 100, locked: true, lockMode: 'UNLOCKED' });
  invalid(engine.zoneSizeSchema, { unit: 'MM', value: 100, lockMode: 'FIXED_PERCENT' });
  invalid(engine.zoneSizeSchema, { unit: 'FLEX', weight: 1, lockMode: 'FIXED_PERCENT' });
  invalid(engine.zoneSizeSchema, { unit: 'PERCENT', value: 50, lockMode: 'FIXED_MM' });
  invalid(engine.zoneSizeSchema, { unit: 'FLEX', weight: 1, lockMode: 'FIXED_MM' });
  invalid(engine.zoneSizeSchema, { unit: 'FLEX', weight: 1, locked: true });
  invalid(engine.zoneSizeSchema, { unit: 'PERCENT', value: 50, locked: true, lockedSizeMm: 200 });
  invalid(engine.zoneSizeSchema, { unit: 'MM', value: 100, lockMode: 'UNLOCKED', lockedSizeMm: 100 });
});

test('1A.1 column specs accept bookmatchGroup, grainSequence, HIDDEN_WALL and bulkhead options', () => {
  const hiddenFace = {
    faceId: 'back',
    visibility: 'HIDDEN_WALL',
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: false,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [],
  };
  engine.columnSpecSchema.parse({
    kind: 'REGULAR',
    heightMm: 2400,
    thicknessMm: 18,
    sideCount: 8,
    diameterMm: 600,
    diameterType: 'INSCRIBED',
    bookmatchGroup: 'col-group-1',
    grainSequence: 2,
    faceRoles: { front: 'VISIBLE_FACADE', back: 'HIDDEN_WALL' },
    hiddenFaces: ['back'],
    faces: [hiddenFace],
    bulkheadSpacingMm: 500,
    bulkheadClearanceMm: 0.5,
    generateBulkheads: true,
  });

  engine.columnSpecSchema.parse({
    kind: 'CUSTOM_POLYGON',
    heightMm: 2400,
    thicknessMm: 18,
    vertices: [
      { xMm: 0, yMm: 0 },
      { xMm: 300, yMm: 0 },
      { xMm: 300, yMm: 300 },
      { xMm: 0, yMm: 0 },
    ],
    closedLoop: true,
    closureGapThresholdMm: 50,
    hiddenFaces: ['edge-2'],
  });

  engine.columnSpecSchema.parse({
    kind: 'COMPOSITE_STRIPS',
    mode: 'PARAMETRIC_ASSEMBLY',
    bookmatchGroup: 'bm-a',
    grainSequence: 0,
    faceRoles: { s1: 'VISIBLE_FACADE', s2: 'HIDDEN_WALL' },
    hiddenFaces: ['s2'],
    heightMm: 2400,
    bulkheadSpacingMm: 500,
    bulkheadClearanceMm: 0.5,
    closedLoop: true,
    generateBulkheads: true,
    strips: [
      { id: 's1', widthMm: 300, heightMm: 2400, quantity: 2, thicknessMm: 18, bookmatchGroup: 'bm-a', grainSequence: 0, faceRole: 'VISIBLE_FACADE' },
      { id: 's2', widthMm: 264, heightMm: 2400, quantity: 2, thicknessMm: 18, bookmatchGroup: 'bm-a', grainSequence: 1, faceRole: 'HIDDEN_WALL' },
    ],
    joints: [
      {
        from: { stripId: 's1', occurrence: 0, edge: 'L1' },
        to: { stripId: 's2', occurrence: 0, edge: 'L2' },
        kind: 'BUTT',
        angleDeg: 90,
        deductFrom: 'TO',
      },
    ],
  });
});

test('1A.1 Snapshot v3 round-trips manufacturingSnapshot and rejects legacy v1/v2 engine envelopes', () => {
  assert.equal(engine.schemaVersion, 3);
  assert.deepEqual(engine.SUPPORTED_SCHEMA_VERSIONS, [3]);

  assert.throws(() => engine.readOrderSnapshot({
    schemaVersion: 1,
    engineVersion: '0.1.0',
    orderId,
    revision: 1,
    workshopStandardsSnapshot: engine.initialWorkshopStandards(),
    approvedPartsSnapshot: structuredClone([component, assembly]),
  }));

  assert.throws(() => engine.readOrderSnapshot({
    schemaVersion: 2,
    engineVersion: '0.1.0',
    orderId,
    revision: 1,
    workshopStandardsSnapshot: engine.initialWorkshopStandards(),
    approvedPartsSnapshot: structuredClone([component, assembly]),
    manufacturingSnapshot: engine.emptyManufacturingSnapshot(),
  }));

  const mfg = {
    resolvedFaceCanvases: [{
      faceId: 'front',
      faceWidthMm: 900,
      faceHeightMm: 750,
      innerFrame: { xMm: 60, yMm: 200, widthMm: 780, heightMm: 500 },
      dividers: [{ axis: 'HORIZONTAL', xMm: 60, yMm: 420, widthMm: 780, heightMm: 60 }],
      zones: [{
        id: 'z1',
        profile: 'SHAKER',
        xMm: 60,
        yMm: 200,
        widthMm: 780,
        heightMm: 220,
        lockMode: 'FIXED_MM',
      }],
    }],
    columnGeometries: [],
    curveDevelopments: [],
    seamPlacements: [],
    slotCouplings: [{
      jointId: 'j1',
      partId,
      allocatedMaterialId: 'oak',
      thicknessStatus: 'CALIPER_VERIFIED',
      nominalThicknessMm: 18,
      measuredThicknessMm: 17.9,
      slotClearanceMm: 0.3,
      computedSlotWidthMm: 18.2,
      state: 'VALID',
    }],
    dfm: {
      status: 'WARNING',
      issues: [{
        severity: 'WARNING',
        code: 'UNVERIFIED_WORKSHOP_STANDARDS',
        message: 'Workshop standards are still at DEFAULT values.',
        anchor: { field: 'workshopStandardsSnapshot.calibration' },
      }],
    },
  };

  const v3 = engine.createOrderSnapshot(orderId, {
    ...approval(),
    manufacturingSnapshot: mfg,
  });
  assert.equal(v3.schemaVersion, 3);
  assert.deepEqual(v3.manufacturingSnapshot, mfg);
  const roundTrip = engine.readOrderSnapshot(JSON.stringify(v3));
  assert.equal(roundTrip.kind, 'APPROVED');
  assert.equal(roundTrip.schemaVersion, 3);
  assert.deepEqual(roundTrip.snapshot, v3);
  assert.throws(() => { roundTrip.snapshot.manufacturingSnapshot.slotCouplings[0].state = 'REVALIDATION_REQUIRED'; }, TypeError);

  assert.equal('upcastSnapshotToV2' in engine, false);

  const cjsEngine = require('../dist/cjs/index.js');
  assert.equal(cjsEngine.schemaVersion, 3);
  assert.deepEqual(cjsEngine.SUPPORTED_SCHEMA_VERSIONS, [3]);
  assert.equal('upcastSnapshotToV2' in cjsEngine, false);
  assert.deepEqual(cjsEngine.webEdgeBands({ top: 1, bottom: 2, left: 3, right: 4 }), { L1: 1, L2: 2, W1: 3, W2: 4 });
  assert.deepEqual(cjsEngine.blumEdgeBands({ top: 1, bottom: 2, left: 3, right: 4 }), { L1: 3, L2: 4, W1: 1, W2: 2 });
});
