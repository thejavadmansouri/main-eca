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
      verifiedBy: 'qa-m3',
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
        materialIds: ['oak_18', 'walnut_18', 'raw_mdf_18', 'sub_mdf_16'],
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
      ...std.materialLimits,
      oak_18: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      walnut_18: {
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

test('M3 Golden Scenario 6: 4-Layer Surface DOOR_FRAME asymmetric margins (60,100,100,140), FLUTED capital clearance, KAF_TARASH 1-4 segments & FaceCanvas reconciliation', () => {
  // 1. DOOR_FRAME with asymmetric margins 60, 100, 100, 140 mm
  const doorFramePlan = engine.solveSurfaceSpec({
    faceId: 'F-door',
    partId: 'ORD/R1/stave-F-door',
    panelWidthMm: 500,
    panelHeightMm: 2400,
    panelThicknessMm: 18,
    surface: {
      appliedTemplateSnapshot: {
        templateId: 'tpl-pc-dn',
        modelCode: 'DN-01',
        variant: 'CLASSIC',
        category: 'DOOR_STYLE',
        appliedAtIso: '2026-12-14T12:00:00Z',
        pinnedMargins: { top: 60, bottom: 100, left: 100, right: 140 },
      },
      machiningOperations: [
        {
          id: 'op-frame',
          kind: 'DOOR_FRAME',
          margins: { top: 60, bottom: 100, left: 100, right: 140 },
          depthMm: 5,
          profile: 'SHAKER',
          modelCode: 'DN-01',
        },
      ],
    },
    // Even if a legacy FaceCanvas is also attached, surface-solver reconciles without conflict
    canvas: {
      faceId: 'F-door',
      margins: { top: 60, bottom: 100, left: 100, right: 140 },
      offsetX: 0,
      offsetY: 0,
      mirror: 'NONE',
      symmetric: false,
      split: 'VERTICAL',
      dividerMm: 0,
      zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 5 }],
    },
  });

  assert.equal(doorFramePlan.status, 'OK');
  assert.deepEqual(doorFramePlan.innerFrame, {
    xMm: 100,
    yMm: 60,
    widthMm: 260,  // 500 - 100 - 140
    heightMm: 2240, // 2400 - 60 - 100
  });
  const frameOp = doorFramePlan.cncOps.find(o => o.type === 'DOOR_FRAME_POCKET');
  assert.ok(frameOp);
  assert.equal(frameOp.widthMm, 260);
  assert.equal(frameOp.heightMm, 2240);
  assert.equal(doorFramePlan.cncOps.filter(o => o.type === 'FACE_ZONE').length, 0);

  // 2. FLUTED with capital top clearance 250mm & bottom 30mm + KAF_TARASH 3 segments
  const flutedPlan = engine.solveSurfaceSpec({
    faceId: 'F-fluted',
    panelWidthMm: 200,
    panelHeightMm: 2400,
    panelThicknessMm: 18,
    surface: {
      machiningOperations: [
        {
          id: 'op-flute',
          kind: 'FLUTED',
          orientation: 'VERTICAL',
          lineCount: 6,
          grooveWidthMm: 8,
          depthMm: 5,
          withFrame: true,
          margins: { top: 250, bottom: 30, left: 20, right: 20 },
        },
      ],
    },
  });
  assert.equal(flutedPlan.status, 'OK');
  assert.deepEqual(flutedPlan.innerFrame, { xMm: 20, yMm: 250, widthMm: 160, heightMm: 2120 });
  const fluteOp = flutedPlan.cncOps.find(o => o.type === 'FLUTED_GROOVES');
  assert.ok(fluteOp);
  assert.equal(fluteOp.lineCount, 6);
  assert.equal(fluteOp.grooveOffsetsMm.length, 6);
  assert.ok(flutedPlan.cncOps.some(o => o.type === 'FLUTED_PERIMETER_FRAME'));

  const kafPlan = engine.solveSurfaceSpec({
    faceId: 'F-kaf',
    panelWidthMm: 600,
    panelHeightMm: 2000,
    panelThicknessMm: 18,
    surface: {
      machiningOperations: [
        {
          id: 'op-kaf',
          kind: 'KAF_TARASH',
          segments: 3,
          split: 'VERTICAL',
          dividerGapMm: 50,
          depthMm: 6,
          margins: { top: 60, bottom: 60, left: 60, right: 60 },
        },
      ],
    },
  });
  assert.equal(kafPlan.status, 'OK');
  assert.equal(kafPlan.zones.length, 3);
  assert.equal(kafPlan.dividers.length, 2);
  const kafOp = kafPlan.cncOps.find(o => o.type === 'KAF_TARASH_POCKETS');
  assert.ok(kafOp);
  assert.equal(kafOp.pockets.length, 3);
});

test('M3 Golden Scenario 8 & Surface Elements DFM: FLUTED + LIGHT_LINER (18/8/10 OK vs 15 BLOCKED), refEdge, bounds, bevel interference, overlap & accessories', () => {
  // 1. Golden Scenario 8 PASS: FLUTED + LIGHT_LINER (widthMm: 18, depthMm: 8, offsetMm: 10) on 18mm board with 45° bevel
  const sc8Ok = engine.solveSurfaceSpec({
    faceId: 'F-sc8',
    partId: 'ORD/R-sc8/stave',
    panelWidthMm: 200,
    panelHeightMm: 2400,
    panelThicknessMm: 18,
    minRemainingWebMm: 4,
    bevels: { leftDeg: 45, rightDeg: 45 },
    surface: {
      machiningOperations: [
        {
          id: 'flute-1',
          kind: 'FLUTED',
          orientation: 'VERTICAL',
          lineCount: 5,
          depthMm: 5,
          withFrame: false,
          margins: { top: 40, bottom: 40, left: 40, right: 20 },
        },
      ],
      surfaceElements: [
        {
          id: 'liner-1',
          kind: 'LIGHT_LINER',
          variant: 'recessed',
          orientation: 'VERTICAL',
          refEdge: 'LEFT',
          offsetMm: 10,
          widthMm: 18,
          depthMm: 8,
          spanMode: 'FULL',
          startMarginMm: 0,
          endMarginMm: 0,
        },
      ],
    },
  });
  assert.equal(sc8Ok.status, 'OK');
  assert.equal(sc8Ok.remainingWebMm, 10);
  assert.equal(sc8Ok.bevelEdgeInterference, false);
  assert.ok(sc8Ok.cncOps.some(o => o.type === 'FLUTED_GROOVES'));
  assert.ok(sc8Ok.cncOps.some(o => o.type === 'LIGHT_LINER_CHANNEL' && o.stripWidthMm === 18 && o.depthMm === 8));
  assert.equal(sc8Ok.consumables.length, 1);
  assert.equal(sc8Ok.consumables[0].bomKind, 'CONSUMABLE');
  assert.equal(sc8Ok.consumables[0].linearMeters, 2.4);
  assert.equal(sc8Ok.consumables[0].sheetNestable, false);
  assert.equal(sc8Ok.consumables[0].materialCostExempt, true);

  // 2. Golden Scenario 8 BLOCKED: depthMm = 15 -> 18 - 15 = 3 < 4mm
  const sc8Blocked = engine.solveSurfaceSpec({
    faceId: 'F-sc8-bad',
    panelWidthMm: 200,
    panelHeightMm: 2400,
    panelThicknessMm: 18,
    minRemainingWebMm: 4,
    surface: {
      machiningOperations: [
        {
          id: 'flute-1',
          kind: 'FLUTED',
          orientation: 'VERTICAL',
          lineCount: 5,
          depthMm: 5,
          margins: { top: 40, bottom: 40, left: 40, right: 20 },
        },
      ],
      surfaceElements: [
        {
          id: 'liner-deep',
          kind: 'LIGHT_LINER',
          variant: 'recessed',
          orientation: 'VERTICAL',
          refEdge: 'LEFT',
          offsetMm: 10,
          widthMm: 18,
          depthMm: 15,
        },
      ],
    },
  });
  assert.equal(sc8Blocked.status, 'BLOCKED');
  assert.equal(sc8Blocked.remainingWebMm, 3);
  assert.ok(sc8Blocked.issues.some(i => i.code === 'REMAINING_WEB_BELOW_MIN'));

  // 3. Overlapping front + back (hinge cup 12.5mm + 4mm CNC_GROOVE = 16.5mm -> 1.5mm < 4mm BLOCKED)
  const overlapBlocked = engine.solveSurfaceSpec({
    faceId: 'F-overlap',
    panelWidthMm: 400,
    panelHeightMm: 2000,
    panelThicknessMm: 18,
    minRemainingWebMm: 4,
    hingeCupDepthMm: 12.5,
    surface: {
      machiningOperations: [
        {
          id: 'g1',
          kind: 'CNC_GROOVE',
          orientation: 'VERTICAL',
          refEdge: 'LEFT',
          offsetMm: 20,
          widthMm: 10,
          depthMm: 4,
        },
      ],
    },
  });
  assert.equal(overlapBlocked.status, 'BLOCKED');
  assert.ok(overlapBlocked.issues.some(i => i.code === 'REMAINING_WEB_BELOW_MIN'));

  // 4. (orientation, refEdge) mismatch -> SURFACE_ELEMENT_INVALID_REF_EDGE
  const badRefEdge = engine.solveSurfaceSpec({
    faceId: 'F-ref',
    panelWidthMm: 300,
    panelHeightMm: 2000,
    panelThicknessMm: 18,
    surface: {
      surfaceElements: [
        {
          id: 's1',
          kind: 'STEEL_STRIP',
          variant: 'gold',
          orientation: 'HORIZONTAL',
          refEdge: 'LEFT',
          offsetMm: 50,
          widthMm: 10,
          depthMm: 3,
        },
      ],
    },
  });
  assert.equal(badRefEdge.status, 'BLOCKED');
  assert.ok(badRefEdge.issues.some(i => i.code === 'SURFACE_ELEMENT_INVALID_REF_EDGE'));

  // 5. Out-of-bounds -> SURFACE_ELEMENT_OUT_OF_BOUNDS
  const outOfBounds = engine.solveSurfaceSpec({
    faceId: 'F-oob',
    panelWidthMm: 100,
    panelHeightMm: 2000,
    panelThicknessMm: 18,
    surface: {
      surfaceElements: [
        {
          id: 's2',
          kind: 'STEEL_STRIP',
          variant: 'black',
          orientation: 'VERTICAL',
          refEdge: 'RIGHT',
          offsetMm: 90,
          widthMm: 20,
          depthMm: 2,
        },
      ],
    },
  });
  assert.equal(outOfBounds.status, 'BLOCKED');
  assert.ok(outOfBounds.issues.some(i => i.code === 'SURFACE_ELEMENT_OUT_OF_BOUNDS'));

  // 6. Bevel-edge interference: offsetMm = 5 < 8 * tan(45°) = 8 -> BLOCKED: BEVEL_INTERFERENCE
  const bevelBlocked = engine.solveSurfaceSpec({
    faceId: 'F-bevel',
    panelWidthMm: 200,
    panelHeightMm: 2400,
    panelThicknessMm: 18,
    bevels: { leftDeg: 45 },
    surface: {
      surfaceElements: [
        {
          id: 'liner-bevel',
          kind: 'LIGHT_LINER',
          variant: 'recessed',
          orientation: 'VERTICAL',
          refEdge: 'LEFT',
          offsetMm: 5,
          widthMm: 18,
          depthMm: 8,
        },
      ],
    },
  });
  assert.equal(bevelBlocked.status, 'BLOCKED');
  assert.equal(bevelBlocked.bevelEdgeInterference, true);
  assert.ok(bevelBlocked.issues.some(i => i.code === 'BEVEL_INTERFERENCE'));

  // 7. Layer 4 Independent Accessories: MACHINING_ONLY vs INDEPENDENT_PART vs HARDWARE_ACCESSORY
  const accPlan = engine.solveSurfaceSpec({
    faceId: 'F-acc',
    panelWidthMm: 600,
    panelHeightMm: 2400,
    panelThicknessMm: 18,
    surface: {
      independentAccessories: [
        {
          id: 'cap-1',
          kind: 'CAPITAL',
          mode: 'INDEPENDENT_PART',
          clearanceTopMm: 250,
          widthMm: 640,
          heightMm: 200,
          thicknessMm: 25,
          quantity: 1,
        },
        {
          id: 'shelf-slot',
          kind: 'SHELF',
          mode: 'MACHINING_ONLY',
          offsetYMm: 1200,
          slotDepthMm: 6,
          thicknessMm: 18,
        },
        {
          id: 'rack-1',
          kind: 'STEMWARE_RACK',
          mode: 'HARDWARE_ACCESSORY',
          sku: 'RACK-BRASS-45',
          quantity: 2,
        },
      ],
    },
  });
  assert.equal(accPlan.status, 'OK');
  assert.equal(accPlan.capitalClearance.topMm, 250);
  assert.ok(accPlan.cncOps.some(o => o.type === 'ACCESSORY_MACHINING' && o.accessoryId === 'shelf-slot'));
  assert.equal(accPlan.accessories.length, 2); // MACHINING_ONLY does NOT emit BOM item
  const capBom = accPlan.accessories.find(a => a.id === 'cap-1');
  assert.equal(capBom.bomKind, 'INDEPENDENT_PART');
  assert.equal(capBom.sheetNestable, true);
  assert.equal(capBom.materialCostExempt, false);
  const rackBom = accPlan.accessories.find(a => a.id === 'rack-1');
  assert.equal(rackBom.bomKind, 'HARDWARE_ACCESSORY');
  assert.equal(rackBom.sheetNestable, false);
  assert.equal(rackBom.materialCostExempt, true);
});

test('M3 Golden Scenario 4 & assembly-groups.ts error codes (CONFLICTING_GROUP_*, MONOLITHIC_BLANK_*)', () => {
  const std = makeCalibratedStandards();

  // Golden Scenario 4: 5-stave column: staves 1-3 in Group G1 (CONNECTED_TO_END), staves 4-5 SEPARATE
  const sc4Draft = {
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
        studioRowId: 'Col-Sc4',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish: 'VENEER',
          columnSpec: {
            kind: 'STAVE_CHAIN',
            dimensionBasis: 'FINISHED_FACE',
            widthDistribution: 'AUTO_FROM_FORM',
            heightMm: 2400,
            generateBulkheads: false,
            staves: [
              { id: 's1', quantity: 1, widthMm: 150, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', assemblyGroupId: 'G1', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
              { id: 's2', quantity: 1, widthMm: 300, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', assemblyGroupId: 'G1', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
              { id: 's3', quantity: 1, widthMm: 150, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', assemblyGroupId: 'G1', integrityMode: 'CONNECTED_TO_END', miterTiming: 'AFTER_COATING', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } } },
              { id: 's4', quantity: 1, widthMm: 120, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', assemblyGroupId: null, integrityMode: 'SEPARATE', jointToPrev: { kind: 'NONE', angleDeg: 0, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } } },
              { id: 's5', quantity: 1, widthMm: 120, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', assemblyGroupId: null, integrityMode: 'SEPARATE', jointToPrev: { kind: 'NONE', angleDeg: 0, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } } },
            ],
          },
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(sc4Draft, { orderId: 'ORD-SC4' });
  assert.equal(plan.dfm.status, 'OK');
  const subAssemblies = plan.approvedPartsSnapshot.filter(p => p.kind === 'SUB_ASSEMBLY');
  assert.equal(subAssemblies.length, 1);
  assert.equal(plan.manufacturingSnapshot.assemblyGroups?.length, 1);
  assert.equal(plan.manufacturingSnapshot.assemblyGroups[0].assemblyGroupId, 'G1');
  assert.deepEqual(plan.manufacturingSnapshot.assemblyGroups[0].staveIds, ['s1', 's2', 's3']);

  const components = plan.approvedPartsSnapshot.filter(p => p.kind === 'COMPONENT');
  assert.equal(components.length, 5);
  const boundComponents = components.filter(c => c.pieces[0].binding !== undefined);
  const unboundComponents = components.filter(c => c.pieces[0].binding === undefined);
  assert.equal(boundComponents.length, 3);
  assert.equal(unboundComponents.length, 2);

  // Error code 1: CONFLICTING_GROUP_MITER_TIMING
  const errTiming = engine.solveAssemblyGroups({
    staves: [
      { staveId: 'a', index: 0, assemblyGroupId: 'G1', miterTiming: 'BEFORE_COATING', thicknessMm: 18, materialId: 'oak_18' },
      { staveId: 'b', index: 1, assemblyGroupId: 'G1', miterTiming: 'AFTER_COATING', thicknessMm: 18, materialId: 'oak_18' },
    ],
  });
  assert.equal(errTiming.status, 'BLOCKED');
  assert.ok(errTiming.issues.some(i => i.code === 'CONFLICTING_GROUP_MITER_TIMING'));

  // Error code 2: CONFLICTING_GROUP_INTEGRITY_MODE
  const errMode = engine.solveAssemblyGroups({
    staves: [
      { staveId: 'a', index: 0, assemblyGroupId: 'G1', integrityMode: 'MONOLITHIC_BLANK', thicknessMm: 18, materialId: 'oak_18' },
      { staveId: 'b', index: 1, assemblyGroupId: 'G1', integrityMode: 'CONNECTED_TO_END', thicknessMm: 18, materialId: 'oak_18' },
    ],
  });
  assert.equal(errMode.status, 'BLOCKED');
  assert.ok(errMode.issues.some(i => i.code === 'CONFLICTING_GROUP_INTEGRITY_MODE'));

  // Error code 3: MONOLITHIC_BLANK_NON_ADJACENT
  const errNonAdj = engine.solveAssemblyGroups({
    staves: [
      { staveId: 'a', index: 0, assemblyGroupId: 'G1', integrityMode: 'MONOLITHIC_BLANK', thicknessMm: 18, materialId: 'oak_18' },
      { staveId: 'b', index: 1, assemblyGroupId: null, integrityMode: 'SEPARATE', thicknessMm: 18, materialId: 'oak_18' },
      { staveId: 'c', index: 2, assemblyGroupId: 'G1', integrityMode: 'MONOLITHIC_BLANK', thicknessMm: 18, materialId: 'oak_18' },
    ],
  });
  assert.equal(errNonAdj.status, 'BLOCKED');
  assert.ok(errNonAdj.issues.some(i => i.code === 'MONOLITHIC_BLANK_NON_ADJACENT'));

  // Error code 4: MONOLITHIC_BLANK_SPEC_MISMATCH
  const errMismatch = engine.solveAssemblyGroups({
    staves: [
      { staveId: 'a', index: 0, assemblyGroupId: 'G1', integrityMode: 'MONOLITHIC_BLANK', thicknessMm: 18, materialId: 'oak_18', finish: 'VENEER', grainDirection: 'LENGTHWISE' },
      { staveId: 'b', index: 1, assemblyGroupId: 'G1', integrityMode: 'MONOLITHIC_BLANK', thicknessMm: 16, materialId: 'walnut_18', finish: 'PAINT', grainDirection: 'WIDTHWISE' },
    ],
  });
  assert.equal(errMismatch.status, 'BLOCKED');
  assert.ok(errMismatch.issues.some(i => i.code === 'MONOLITHIC_BLANK_SPEC_MISMATCH'));
});

test('M3 Golden Scenario 5 & 16-station DAG + customWorkflowSteps validation/normalization', () => {
  // Golden Scenario 5: VENEER + AFTER_COATING -> VENEER_PRESS -> ... -> MITER -> ASSM
  const sc5 = engine.sequenceProductionRoute({
    stations: ['SAW', 'ASSM', 'MITER', 'VENEER_PRESS', 'EDGE', 'CNC', 'DRILL', 'SANDING', 'TRIM', 'QC_PACK', 'LOAD', 'INST'],
    coating: 'VENEER',
    miterTiming: 'AFTER_COATING',
  });
  assert.equal(sc5.issues.length, 0);
  const idxVeneer = sc5.route.stations.indexOf('VENEER_PRESS');
  const idxMiter = sc5.route.stations.indexOf('MITER');
  const idxAssm = sc5.route.stations.indexOf('ASSM');
  assert.ok(idxVeneer > 0 && idxMiter > idxVeneer && idxAssm > idxMiter);

  // POLYURETHANE AFTER_COATING puts PAINT before MITER before GLASS before ASSM
  const puAfter = engine.sequenceProductionRoute({
    stations: ['SAW', 'CNC', 'SANDING', 'PAINT', 'MITER', 'GLASS', 'ASSM', 'TRIM', 'QC_PACK'],
    coating: 'POLYURETHANE',
    miterTiming: 'AFTER_COATING',
  });
  assert.ok(puAfter.route.stations.indexOf('PAINT') < puAfter.route.stations.indexOf('MITER'));
  assert.ok(puAfter.route.stations.indexOf('MITER') < puAfter.route.stations.indexOf('GLASS'));

  // customWorkflowSteps normalization (preserveExplicitOrder: false)
  const normalized = engine.validateAndNormalizeCustomWorkflowSteps({
    customWorkflowSteps: ['QC_PACK', 'ASSM', 'MITER', 'VENEER_PRESS', 'SAW', 'TRIM'],
    preserveExplicitOrder: false,
    coating: 'VENEER',
    miterTiming: 'AFTER_COATING',
  });
  assert.equal(normalized.issues.length, 0);
  assert.deepEqual(normalized.route.stations, ['SAW', 'VENEER_PRESS', 'MITER', 'ASSM', 'TRIM', 'QC_PACK']);

  // customWorkflowSteps explicit validation failure: unknown station + LOAD before QC_PACK
  const invalidCustom = engine.validateAndNormalizeCustomWorkflowSteps({
    customWorkflowSteps: ['SAW', 'UNKNOWN_ST', 'LOAD', 'QC_PACK'],
    preserveExplicitOrder: true,
  });
  assert.ok(invalidCustom.issues.some(i => i.code === 'INVALID_STATION_CODE' && i.severity === 'BLOCKED'));
  assert.ok(invalidCustom.issues.some(i => i.code === 'INVALID_STATION_ORDER' && i.severity === 'BLOCKED'));
});

test('M3 3-Layer Blank Planner (MONOLITHIC_BLANK zero double-count) & column-bom exact cutlist aggregation', () => {
  const std = makeCalibratedStandards();
  const monoDraft = {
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
        studioRowId: 'Mono-Col',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          finish: 'VENEER',
          miterTiming: 'AFTER_COATING',
          columnSpec: {
            kind: 'STAVE_CHAIN',
            dimensionBasis: 'FINISHED_FACE',
            widthDistribution: 'AUTO_FROM_FORM',
            heightMm: 2000,
            generateBulkheads: false,
            pressOversizePerSideMm: 10,
            cncTrimOversizePerSideMm: 0,
            staves: [
              { id: 'm1', quantity: 1, widthMm: 100, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', grainDirection: 'LENGTHWISE', assemblyGroupId: 'MONO-A', integrityMode: 'MONOLITHIC_BLANK', miterTiming: 'AFTER_COATING', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
              { id: 'm2', quantity: 1, widthMm: 200, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', grainDirection: 'LENGTHWISE', assemblyGroupId: 'MONO-A', integrityMode: 'MONOLITHIC_BLANK', miterTiming: 'AFTER_COATING', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
              { id: 'm3', quantity: 1, widthMm: 150, heightMm: 2000, thicknessMm: 18, role: 'VISIBLE_FACADE', grainDirection: 'LENGTHWISE', assemblyGroupId: 'MONO-A', integrityMode: 'MONOLITHIC_BLANK', miterTiming: 'AFTER_COATING', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } } },
            ],
          },
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(monoDraft, { orderId: 'ORD-MONO' });
  assert.equal(plan.dfm.status, 'OK');

  // Anti-double-count: ONLY parent blank is in approvedPartsSnapshot & nestingParts!
  const appComps = plan.approvedPartsSnapshot.filter(p => p.kind === 'COMPONENT');
  assert.equal(appComps.length, 1);
  assert.equal(appComps[0].sheetNestable, true);
  assert.equal(appComps[0].materialCostExempt, false);
  // Width = (100 + 200 + 150) + 2 * 3.2 + 2 * 10 = 476.4mm
  assert.equal(appComps[0].cutDims.widthMm, 476.4);
  assert.equal(plan.nestingParts.length, 1);
  assert.equal(plan.nestingParts[0].cutDims.widthMm, 476.4);

  // 3 child FinishedPieces are recorded in manufacturingSnapshot.finishedPieces with sheetNestable: false, materialCostExempt: true
  assert.equal(plan.manufacturingSnapshot.manufacturingBlanks?.length, 1);
  assert.equal(plan.manufacturingSnapshot.manufacturingBlanks[0].splitStage, 'AFTER_VENEER_PRESS');
  assert.equal(plan.manufacturingSnapshot.finishedPieces?.length, 3);
  for (const fp of plan.manufacturingSnapshot.finishedPieces) {
    assert.equal(fp.sheetNestable, false);
    assert.equal(fp.materialCostExempt, true);
    assert.equal(fp.splitStage, 'AFTER_VENEER_PRESS');
    assert.equal(fp.parentBlankId, 'blank-MONO-A');
  }

  // Exact cutlist aggregation: two identical parts merge, differing bevel/cnc/group/timing do NOT merge
  const baseItem = {
    studioRowId: 'R1',
    partId: 'P1',
    partKey: 'k1',
    partName: 'Stave A',
    partKind: 'COMPONENT',
    materialRole: 'VISIBLE_FACADE',
    sheetNestable: true,
    materialCostExempt: false,
    finishedDims: { widthMm: 200, heightMm: 2400 },
    cutDims: { widthMm: 200, heightMm: 2400 },
    rawCutDims: { widthMm: 200, heightMm: 2400 },
    thicknessMm: 18,
    quantity: 1,
    materialId: 'oak_18',
    materialType: 'Oak',
    grainDirection: 'LENGTHWISE',
    edgeBandsMm: {},
    edgeBevelsDeg: { L1: 45 },
    route: { profile: null, preserveExplicitOrder: false, stations: ['SAW', 'VENEER_PRESS', 'MITER', 'ASSM'] },
    requiresCnc: true,
    hasMiter45: true,
    cncOps: [{ type: 'FLUTED_GROOVES', lineCount: 6 }],
    finish: 'VENEER',
    assemblyGroupId: 'G1',
    miterTiming: 'AFTER_COATING',
  };
  const identicalItem = { ...baseItem, partId: 'P2', partKey: 'k2', partName: 'Stave B' };
  const diffBevel = { ...baseItem, partId: 'P3', partKey: 'k3', edgeBevelsDeg: { L1: 45, L2: 45 } };
  const diffGroup = { ...baseItem, partId: 'P4', partKey: 'k4', assemblyGroupId: 'G2' };
  const diffCnc = { ...baseItem, partId: 'P5', partKey: 'k5', cncOps: [{ type: 'FLUTED_GROOVES', lineCount: 8 }] };
  const nonNestable = { ...baseItem, partId: 'P6', partKey: 'k6', sheetNestable: false, materialCostExempt: true };

  const cutlist = engine.aggregateCutlistItems([baseItem, identicalItem, diffBevel, diffGroup, diffCnc, nonNestable]);
  assert.equal(cutlist.length, 4);
  assert.equal(cutlist[0].quantity, 2);
  assert.deepEqual(cutlist[0].partIds, ['P1', 'P2']);
});

test('M3 Phase 8 COMPOSITE_PROJECT (Coffee Bar) compiles multi-part assembly, shifts 3D transforms, updates rowEngineeringHash & Snapshot v3 round-trips', () => {
  const std = makeCalibratedStandards();
  const coffeeBarDraft = {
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
        studioRowId: 'CoffeeBar-1',
        rowOrder: 0,
        quantity: 1,
        kind: 'COMPOSITE_PROJECT',
        label: 'کافی‌بار لاکچری',
        spec: {
          partName: 'مجموعه کافی‌بار',
          category: 'COFFEE_BAR',
          materialId: 'oak_18',
          finish: 'VENEER',
          subItems: [
            {
              subItemId: 'left-col',
              label: 'ستون سمت چپ',
              kind: 'COLUMN',
              transform3D: { xMm: -600, yMm: 0, zMm: 0, rotYDeg: 0 },
              assemblyGroupId: 'CB-FRAME',
              spec: {
                finish: 'VENEER',
                columnSpec: {
                  kind: 'STAVE_CHAIN',
                  dimensionBasis: 'FINISHED_FACE',
                  widthDistribution: 'AUTO_FROM_FORM',
                  heightMm: 2400,
                  generateBulkheads: false,
                  staves: [
                    { id: 'c1', quantity: 1, widthMm: 300, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
                    { id: 'c2', quantity: 1, widthMm: 300, heightMm: 2400, thicknessMm: 18, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } } },
                  ],
                },
              },
            },
            {
              subItemId: 'center-door',
              label: 'درب وسط کافی‌بار',
              kind: 'FLAT_PANEL',
              transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
              assemblyGroupId: 'CB-DOOR',
              spec: {
                widthMm: 500,
                heightMm: 2200,
                thicknessMm: 18,
                surface: {
                  machiningOperations: [
                    { id: 'df1', kind: 'DOOR_FRAME', margins: { top: 60, bottom: 100, left: 100, right: 140 }, depthMm: 5 },
                  ],
                  surfaceElements: [
                    { id: 'st1', kind: 'STEEL_STRIP', variant: 'gold', orientation: 'VERTICAL', refEdge: 'LEFT', offsetMm: 30, widthMm: 10, depthMm: 3 },
                  ],
                },
              },
            },
            {
              subItemId: 'wine-shelf',
              label: 'شلف کافی‌بار',
              kind: 'ACCESSORY',
              transform3D: { xMm: 0, yMm: 1200, zMm: 100, rotYDeg: 0 },
              assemblyGroupId: 'CB-ACC',
              spec: {
                kind: 'SHELF',
                mode: 'INDEPENDENT_PART',
                widthMm: 800,
                depthMm: 300,
                heightMm: 18,
              },
            },
          ],
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(coffeeBarDraft, { orderId: 'ORD-CB' });
  assert.equal(plan.dfm.status, 'OK');
  assert.equal(plan.schemaVersion, 3);

  const cjsPlan = cjsEngine.compileStudioDraftToOrderPlan(coffeeBarDraft, { orderId: 'ORD-CB' });
  assert.equal(cjsPlan.rows[0].rowEngineeringHash, plan.rows[0].rowEngineeringHash);
  assert.equal(cjsPlan.bomItems.length, plan.bomItems.length);

  // Check BOM contains parent SUB_ASSEMBLY + child pieces + consumable + accessory
  const cbRow = plan.rows[0];
  assert.ok(cbRow.bomItems.some(b => b.partKey === 'composite-project' && b.partKind === 'SUB_ASSEMBLY'));
  assert.ok(cbRow.bomItems.some(b => b.bomKind === 'CONSUMABLE' && b.consumableMeta?.kind === 'STEEL_STRIP'));
  assert.ok(cbRow.bomItems.some(b => b.bomKind === 'INDEPENDENT_PART' && b.accessoryMeta?.kind === 'SHELF'));
  assert.ok(plan.bomSummary.totalConsumableLinearMeters > 0);

  // Check 3D placement shift from transform3D (-600 X on left-col, +1200 Y on wine-shelf)
  const shelfPlacement = cbRow.placements3D.find(p => p.partKey === 'sub-wine-shelf');
  assert.ok(shelfPlacement);
  assert.equal(shelfPlacement.positionMm.y, 1209);
  assert.equal(shelfPlacement.positionMm.z, 100);

  // Hash sensitivity for transform3D and surface inputs
  const mutated = structuredClone(coffeeBarDraft);
  mutated.rows[0].spec.subItems[2].transform3D.xMm = 150;
  const mutatedPlan = engine.compileStudioDraftToOrderPlan(mutated, { orderId: 'ORD-CB' });
  assert.notEqual(mutatedPlan.rows[0].rowEngineeringHash, cbRow.rowEngineeringHash);

  // Snapshot v3 round-trip with assemblyGroups, manufacturingBlanks, finishedPieces, surfaceSummary
  const snap = engine.createOrderSnapshot('ORD-CB', {
    workshopStandardsSnapshot: std,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  const roundTrip = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(roundTrip.kind, 'APPROVED');
  assert.equal(roundTrip.schemaVersion, 3);
  assert.ok((roundTrip.snapshot.manufacturingSnapshot.surfaceSummary?.length ?? 0) >= 1);
  assert.ok((roundTrip.snapshot.manufacturingSnapshot.manufacturingBlanks?.length ?? 0) >= 2);
});
