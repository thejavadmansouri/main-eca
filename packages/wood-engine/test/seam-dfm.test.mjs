import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);

function makeCalibratedStandards() {
  const std = engine.initialWorkshopStandards();
  const verifiedStandards = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verifiedStandards[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'lead-eng',
      verifiedAt: '2026-12-12T12:00:00Z',
    };
  }
  return {
    ...std,
    sheetLimits: {
      sheet2800: { widthMm: 2800, heightMm: 2070, verificationStatus: 'WORKSHOP_VERIFIED' },
      sheetSmall: { widthMm: 2000, heightMm: 1000, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    cncBedLimits: {
      cnc2440: { widthMm: 2440, heightMm: 1220, verificationStatus: 'WORKSHOP_VERIFIED' },
      cncLarge: { widthMm: 3000, heightMm: 1500, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    materialLimits: {
      mdfBendable: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      particleRigid: {
        minRadiusMm: 500,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.1,
        veneerMm: 0.6,
        bendable: false,
        structuralGrade: 'PARTICLEBOARD',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: { standards: verifiedStandards },
  };
}

test('placeCurveSeams staggers across 220mm studs (>= 300mm / 440mm rib jump) and inserts AUXILIARY_DOUBLE_STUD', () => {
  const curve = engine.solveCurveArch({
    kind: 'CONCAVE_ARCH',
    heightMm: 800,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    arc: {
      finishedRadiusMm: 300,
      curveStartMm: 0,
      curveEndMm: 500,
      sweepDeg: 180,
      skin: { method: '5+3' },
    },
  });
  assert.equal(curve.status, 'OK');

  const placed = engine.placeCurveSeams({
    partId: 'order/1/arch',
    layers: curve.layers,
    studs: curve.studs,
    maxSheetSpanMm: 750,
    policy: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    standardStudWidthMm: 18,
    minEdgeBearingMm: 18,
  });

  assert.equal(placed.status, 'OK');
  assert.equal(placed.layerPlacements.length, 2);
  assert.ok(placed.minAchievedStaggerMm >= 300);

  const l0Seam = placed.layerPlacements[0].seams[0];
  const l1Seam = placed.layerPlacements[1].seams[0];
  assert.notEqual(l0Seam.studId, l1Seam.studId);
  assert.notEqual(l0Seam.thetaRad, l1Seam.thetaRad);
  assert.equal(l0Seam.support, 'VERTICAL_STUD_CENTER');
  assert.equal(l0Seam.auxiliaryDoubleStudInserted, true);
  assert.equal(l0Seam.supportStudWidthMm, 36);

  // Verify >= 2 stud spacing jump on rib (440mm)
  const stud0 = curve.studs.find(s => s.studId === l0Seam.studId);
  const stud1 = curve.studs.find(s => s.studId === l1Seam.studId);
  assert.ok(Math.abs(stud0.ribArcMm - stud1.ribArcMm) >= 440);

  // Auto-inserted AUXILIARY_DOUBLE_STUD BOM entries
  assert.equal(placed.auxiliaryStuds.length, 2);
  assert.equal(placed.auxiliaryStuds[0].kind, 'AUXILIARY_DOUBLE_STUD');
  assert.equal(placed.auxiliaryStuds[0].widthMm, 36);
  assert.equal(placed.auxiliaryStuds[0].role, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(placed.auxiliaryStuds[0].sheetNestable, true);
  assert.equal(placed.auxiliaryStuds[0].finish, 'RAW');

  // Snapshot schema compatibility
  for (const lp of placed.layerPlacements) {
    engine.seamPlacementSnapshotSchema.parse({
      partId: lp.partId,
      layerIndex: lp.layerIndex,
      seams: lp.seams,
      minAchievedStaggerMm: lp.minAchievedStaggerMm,
      auxiliaryStuds: lp.auxiliaryStuds.map(a => ({
        studId: a.studId,
        thetaRad: a.thetaRad,
        arcPositionMm: a.arcPositionMm,
        widthMm: a.widthMm,
        role: a.role,
        sheetNestable: a.sheetNestable,
      })),
    });
  }

  // Wide standard stud (>= 36mm) needs no auxiliary double stud
  const wideStud = engine.placeCurveSeams({
    partId: 'order/1/arch',
    layers: curve.layers,
    studs: curve.studs.map(s => ({ ...s, widthMm: 40 })),
    maxSheetSpanMm: 750,
    standardStudWidthMm: 40,
    minEdgeBearingMm: 18,
  });
  assert.equal(wideStud.status, 'OK');
  assert.equal(wideStud.auxiliaryStuds.length, 0);
  assert.equal(wideStud.layerPlacements[0].seams[0].auxiliaryDoubleStudInserted, false);
});

test('placeCurveSeams handles 3-layer 3+3+3 stagger, 299mm WARNING, and infeasible BLOCKED', () => {
  const curve3 = engine.solveCurveArch({
    kind: 'CONCAVE_ARCH',
    heightMm: 1000,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    studSpacingMm: 180,
    arc: {
      finishedRadiusMm: 450,
      curveStartMm: 0,
      curveEndMm: 600,
      sweepDeg: 180,
      skin: { method: '3+3+3' },
    },
  });
  assert.equal(curve3.status, 'OK');

  // Developed arcs ~1418..1437mm -> 2-piece maxSheetSpanMm = 1100mm across 3 layers
  const threeLayer = engine.placeCurveSeams({
    partId: 'order/2/arch3',
    layers: curve3.layers,
    studs: curve3.studs,
    maxSheetSpanMm: 1100,
    policy: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
  });
  assert.equal(threeLayer.status, 'OK');
  assert.equal(threeLayer.layerPlacements.length, 3);
  const chosenThetas = threeLayer.layerPlacements.flatMap(lp => lp.seams.map(s => s.thetaRad));
  assert.equal(new Set(chosenThetas).size, chosenThetas.length);
  assert.ok(threeLayer.minAchievedStaggerMm >= 300);

  // Relaxed < 300mm policy emits WARNING SEAM_STAGGER_BELOW_WORKSHOP_MIN
  const relaxed = engine.placeCurveSeams({
    partId: 'order/2/arch3',
    layers: curve3.layers.slice(0, 2),
    studs: curve3.studs,
    maxSheetSpanMm: 1100,
    policy: { minStaggerMm: 299, support: 'VERTICAL_STUD_CENTER' },
  });
  assert.equal(relaxed.status, 'WARNING');
  assert.equal(relaxed.issues[0].code, 'SEAM_STAGGER_BELOW_WORKSHOP_MIN');

  // Infeasible maxSheetSpanMm < stud spacing -> BLOCKED SEAM_PLACEMENT_INFEASIBLE
  const infeasible = engine.placeCurveSeams({
    partId: 'order/2/arch3',
    layers: curve3.layers,
    studs: curve3.studs,
    maxSheetSpanMm: 100,
    policy: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
  });
  assert.equal(infeasible.status, 'BLOCKED');
  assert.equal(infeasible.issues[0].code, 'SEAM_PLACEMENT_INFEASIBLE');
});

test('evaluateDfm enforces all 3-state DFM rules including independent sheet vs CNC bed limits', () => {
  const calibrated = makeCalibratedStandards();

  // Calibrated clean order -> OK
  const clean = engine.evaluateDfm({
    workshopStandards: calibrated,
    parts: [{
      partId: 'p-ok',
      cutDims: { widthMm: 2400, heightMm: 1200 },
      materialId: 'mdfBendable',
      sheetId: 'sheet2800',
      cncBedId: 'cnc2440',
      finishedRadiusMm: 300,
      thicknessMm: 18,
      frontGrooveDepthMm: 3,
      hasHingeCup: true, // 18 - 3 - 12.5 = 2.5mm >= 2mm -> OK
      interiorClearSpaceMm: 150,
      hasPrecisionCncSlot: true,
      thickness: { measurementStatus: 'CALIPER_VERIFIED', nominalThicknessMm: 18, measuredThicknessMm: 17.9 },
    }],
  });
  assert.equal(clean.status, 'OK');
  assert.deepEqual(clean.issues, []);

  // Uncalibrated DEFAULT workshop standards -> WARNING allowing approval
  const defaultWarn = engine.evaluateDfm({
    workshopStandards: engine.initialWorkshopStandards(),
  });
  assert.equal(defaultWarn.status, 'WARNING');
  assert.equal(defaultWarn.issues[0].code, 'UNVERIFIED_WORKSHOP_STANDARDS');

  // Radius below material min & non-bendable
  const radiusBlocked = engine.evaluateDfm({
    workshopStandards: calibrated,
    parts: [
      { partId: 'p-r1', materialId: 'mdfBendable', finishedRadiusMm: 200 },
      { partId: 'p-r2', materialId: 'particleRigid', finishedRadiusMm: 600 },
    ],
  });
  assert.equal(radiusBlocked.status, 'BLOCKED');
  assert.equal(radiusBlocked.issues.filter(i => i.code === 'RADIUS_BELOW_MATERIAL_MIN').length, 2);

  // Hinge cup (12.5mm) vs front groove interference: WARNING vs BLOCKED
  const hingeWarn = engine.evaluateDfm({
    workshopStandards: calibrated,
    parts: [{ partId: 'p-hw', thicknessMm: 18, frontGrooveDepthMm: 4, hasHingeCup: true }],
  });
  assert.equal(hingeWarn.status, 'WARNING');
  assert.equal(hingeWarn.issues[0].code, 'HINGE_GROOVE_INTERFERENCE');

  const hingeBlocked = engine.evaluateDfm({
    workshopStandards: calibrated,
    parts: [{ partId: 'p-hb', thicknessMm: 16, frontGrooveDepthMm: 5, hasHingeCup: true }],
  });
  assert.equal(hingeBlocked.status, 'BLOCKED');
  assert.equal(hingeBlocked.issues[0].code, 'HINGE_GROOVE_INTERFERENCE');

  // Independent Sheet vs CNC bed limits
  const exceedsCncOnly = engine.evaluateDfm({
    workshopStandards: calibrated,
    parts: [{
      partId: 'p-cnc',
      cutDims: { widthMm: 2600, heightMm: 1200 },
      sheetId: 'sheet2800',
      cncBedId: 'cnc2440',
    }],
  });
  assert.equal(exceedsCncOnly.status, 'BLOCKED');
  assert.deepEqual(exceedsCncOnly.issues.map(i => i.code), ['EXCEEDS_CNC_BED_LIMIT']);

  const exceedsSheetOnly = engine.evaluateDfm({
    workshopStandards: calibrated,
    parts: [{
      partId: 'p-sheet',
      cutDims: { widthMm: 2100, heightMm: 1100 },
      sheetId: 'sheetSmall',
      cncBedId: 'cncLarge',
    }],
  });
  assert.equal(exceedsSheetOnly.status, 'BLOCKED');
  assert.deepEqual(exceedsSheetOnly.issues.map(i => i.code), ['EXCEEDS_SHEET_LIMIT']);

  // Interior clear space + unverified CNC slot + post-approval slot revalidation
  const slotBlocked = engine.evaluateDfm({
    workshopStandards: calibrated,
    parts: [{
      partId: 'p-slot',
      interiorClearSpaceMm: 0,
      hasPrecisionCncSlot: true,
      thickness: { measurementStatus: 'UNVERIFIED', nominalThicknessMm: 18, measuredThicknessMm: null },
    }],
    slotCouplings: [{
      jointId: 'j-reval',
      partId: 'p-reval',
      allocatedMaterialId: 'mdfBendable',
      thicknessStatus: 'CALIPER_VERIFIED',
      nominalThicknessMm: 18,
      measuredThicknessMm: 18.2,
      slotClearanceMm: 0.3,
      computedSlotWidthMm: 18.5,
      state: 'REVALIDATION_REQUIRED',
    }],
  });
  assert.equal(slotBlocked.status, 'BLOCKED');
  const codes = new Set(slotBlocked.issues.map(i => i.code));
  assert.ok(codes.has('INTERIOR_CLEAR_SPACE_TOO_SMALL'));
  assert.ok(codes.has('SLOT_THICKNESS_UNVERIFIED'));
  assert.ok(codes.has('SLOT_REVALIDATION_REQUIRED'));
});

test('Full Phase 1A pipeline integrates cleanly into Snapshot v2 + CJS parity', () => {
  const cjsEngine = require('../dist/cjs/index.js');
  const std = engine.initialWorkshopStandards();

  const canvasRes = engine.solveFaceCanvas({
    faceId: 'door-front',
    margins: { top: 200, bottom: 50, left: 60, right: 60 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: false,
    split: 'VERTICAL',
    dividerMm: 60,
    zones: [
      { id: 'z1', size: { unit: 'FLEX', weight: 1, lockMode: 'FIXED_MM', lockedSizeMm: 220 }, profile: 'SHAKER' },
      { id: 'z2', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER' },
    ],
  }, { widthMm: 900, heightMm: 750 });

  const colRes = engine.solvePolygonColumn({
    kind: 'REGULAR',
    heightMm: 2400,
    thicknessMm: 18,
    sideCount: 8,
    diameterMm: 600,
    diameterType: 'INSCRIBED',
  });

  const curveRes = engine.solveCurveArch({
    kind: 'CONCAVE_ARCH',
    heightMm: 800,
    seams: std.seams,
    arc: { finishedRadiusMm: 300, curveStartMm: 0, curveEndMm: 500, sweepDeg: 180, skin: { method: '5+3' } },
  });

  const seamRes = engine.placeCurveSeams({
    partId: 'o/r/arch',
    layers: curveRes.layers,
    studs: curveRes.studs,
    maxSheetSpanMm: 750,
    policy: std.seams,
  });

  const dfm = engine.evaluateDfm({
    workshopStandards: std,
    priorIssues: [...canvasRes.issues, ...colRes.issues, ...curveRes.issues, ...seamRes.issues],
  });
  assert.equal(dfm.status, 'WARNING');
  assert.equal(dfm.issues[0].code, 'UNVERIFIED_WORKSHOP_STANDARDS');

  const partId = engine.partId('o', 'r', 'arch');
  const snap = engine.createOrderSnapshot('o', {
    workshopStandardsSnapshot: std,
    approvedPartsSnapshot: [{
      kind: 'COMPONENT',
      partId,
      finishedDims: { widthMm: 800, heightMm: 947.19 },
      cutDims: { widthMm: 800, heightMm: 947.19 },
      materialId: 'mdf',
      role: 'VISIBLE_FACADE',
      thickness: { measurementStatus: 'CALIPER_VERIFIED', nominalThicknessMm: 3, measuredThicknessMm: 3 },
      sheetNestable: true,
      materialCostExempt: false,
      pieces: [{ pieceInstanceId: engine.pieceInstanceId(partId, '1') }],
    }],
    manufacturingSnapshot: {
      resolvedFaceCanvases: [{
        faceId: canvasRes.faceId,
        faceWidthMm: canvasRes.faceWidthMm,
        faceHeightMm: canvasRes.faceHeightMm,
        innerFrame: canvasRes.innerFrame,
        dividers: canvasRes.dividers,
        zones: canvasRes.zones,
      }],
      columnGeometries: [{
        partId: engine.partId('o', 'r', 'col'),
        kind: colRes.kind,
        heightMm: colRes.heightMm,
        outerVertices: colRes.outerVertices,
        innerVertices: colRes.innerVertices,
        edges: colRes.edges.map(e => ({
          edgeIndex: e.edgeIndex,
          faceId: e.faceId,
          lengthMm: e.lengthMm,
          interiorAngleDeg: e.interiorAngleDeg,
          edgeBevelDeg: e.edgeBevelDeg,
          role: e.role,
        })),
        bulkheads: colRes.bulkheads.map(b => ({
          bulkheadId: b.bulkheadId,
          zMm: b.zMm,
          role: b.role,
          sheetNestable: b.sheetNestable,
          materialCostExempt: b.materialCostExempt,
          vertices: b.vertices,
          widthMm: b.widthMm,
          depthMm: b.depthMm,
          clearanceMm: b.clearanceMm,
        })),
      }],
      curveDevelopments: [{
        partId,
        kind: curveRes.kind,
        method: curveRes.method,
        curvatureDirection: curveRes.curvatureDirection,
        finishedRadiusMm: curveRes.finishedRadiusMm,
        sweepDeg: curveRes.sweepDeg,
        ribRadiusMm: curveRes.ribRadiusMm,
        layers: curveRes.layers.map(l => ({
          layerIndex: l.layerIndex,
          role: l.role,
          thicknessMm: l.thicknessMm,
          neutralAxisRadiusMm: l.neutralAxisRadiusMm,
          developedArcMm: l.developedArcMm,
          cutLengthMm: l.cutLengthMm,
        })),
        ribs: curveRes.ribs.map(r => ({
          ribId: r.ribId,
          zMm: r.zMm,
          outerRadiusMm: r.outerRadiusMm,
          role: r.role,
          sheetNestable: r.sheetNestable,
        })),
        studs: curveRes.studs.map(s => ({
          studId: s.studId,
          thetaRad: s.thetaRad,
          arcPositionMm: s.arcPositionMm,
          widthMm: s.widthMm,
          role: s.role,
          sheetNestable: s.sheetNestable,
        })),
      }],
      seamPlacements: seamRes.layerPlacements.map(lp => ({
        partId: lp.partId,
        layerIndex: lp.layerIndex,
        seams: lp.seams,
        minAchievedStaggerMm: lp.minAchievedStaggerMm,
        auxiliaryStuds: lp.auxiliaryStuds.map(a => ({
          studId: a.studId,
          thetaRad: a.thetaRad,
          arcPositionMm: a.arcPositionMm,
          widthMm: a.widthMm,
          role: a.role,
          sheetNestable: a.sheetNestable,
        })),
      })),
      slotCouplings: [],
      dfm,
    },
  });

  const roundTrip = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(roundTrip.kind, 'APPROVED');
  assert.equal(roundTrip.schemaVersion, 3);
  assert.deepEqual(roundTrip.snapshot, snap);

  // CJS parity
  assert.deepEqual(
    cjsEngine.evaluateDfm({ workshopStandards: std }),
    dfm,
  );
  assert.deepEqual(
    cjsEngine.placeCurveSeams({
      partId: 'o/r/arch',
      layers: curveRes.layers,
      studs: curveRes.studs,
      maxSheetSpanMm: 750,
      policy: std.seams,
    }),
    seamRes,
  );
});
