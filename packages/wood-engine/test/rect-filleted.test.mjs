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
      verifiedBy: 'qa-m2',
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
        materialIds: ['mdf_bendable', 'plywood_bendable', 'default'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_1000: {
        widthMm: 1000,
        heightMm: 2440,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['mdf_bendable'],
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
    calibration: { standards: verified },
  };
}

const sharp = () => ({ kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 });
const fillet = radiusMm => ({ kind: 'FILLET', radiusMm, dxMm: 0, dyMm: 0 });
const chamfer = (dxMm, dyMm) => ({ kind: 'CHAMFER', radiusMm: 0, dxMm, dyMm });

test('M2 Golden Scenario 7a: 800x400 R20 with 5+3 is BLOCKED with alternatives while geometric preview still resolves', () => {
  const std = makeCalibratedStandards();
  const res = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(20), tr: fillet(20), bl: sharp(), br: sharp() },
      constructionMethod: '5+3',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'mdf_bendable',
    },
    { workshopStandards: std },
  );

  assert.equal(res.status, 'BLOCKED');
  const methodIssue = res.issues.find(i => i.code === 'RADIUS_BELOW_MATERIAL_MIN');
  assert.ok(methodIssue, 'Expected RADIUS_BELOW_MATERIAL_MIN');
  assert.equal(methodIssue.severity, 'BLOCKED');
  assert.ok(methodIssue.suggestedFix?.alternatives?.includes('SOLID_LAMINATED'));
  assert.ok(methodIssue.suggestedFix?.alternatives?.includes('SOLID_MACHINED'));
  assert.ok(methodIssue.suggestedFix?.alternatives?.includes('SEGMENTED_FACETED'));

  // Cross-section preview STILL resolves even when DFM method is BLOCKED
  assert.ok(res.outerVertices.length > 8);
  assert.ok(res.innerVertices.length > 8);
  assert.deepEqual(res.boundingDims, { widthMm: 800, depthMm: 400, heightMm: 2400 });
  assert.equal(res.curvedArcs.length, 2);
  assert.equal(res.curvedArcs[0].finishedRadiusMm, 20);
  assert.equal(res.curvedArcs[0].sweepDeg, 90);
  assert.deepEqual(res.flatStaves.map(s => [s.id, s.widthMm]), [
    ['left', 380],
    ['front', 760],
    ['right', 380],
  ]);
  assert.ok(res.bulkheads.length >= 2);
});

test('M2 Golden Scenario 7b: 800x400 R20 with AUTO selects valid method from workshopStandards (SOLID_LAMINATED / SOLID_MACHINED)', () => {
  const std = makeCalibratedStandards();
  const res = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(20), tr: fillet(20), bl: sharp(), br: sharp() },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'mdf_bendable',
    },
    { workshopStandards: std },
  );

  assert.equal(res.status, 'OK');
  assert.equal(res.resolvedMethod, 'SOLID_LAMINATED');
  assert.equal(res.curvedArcs.length, 2);
  assert.equal(res.curvedArcs[0].skinDevelopment?.status, 'OK');
  assert.equal(res.curvedArcs[0].skinDevelopment?.method, 'SOLID_LAMINATED');

  // Explicit SOLID_MACHINED also solves cleanly without thin-ply errors
  const solidMachined = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(20), tr: fillet(20), bl: sharp(), br: sharp() },
      constructionMethod: 'SOLID_MACHINED',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'mdf_bendable',
    },
    { workshopStandards: std },
  );
  assert.equal(solidMachined.status, 'OK');
  assert.equal(solidMachined.resolvedMethod, 'SOLID_MACHINED');
  assert.equal(solidMachined.curvedArcs[0].skinDevelopment?.layers.length, 1);
  assert.equal(solidMachined.curvedArcs[0].skinDevelopment?.layers[0].thicknessMm, 18);
});

test('M2 Golden Scenario 7c: 800x400 R100 SEPARATE_PIECES vs CONTINUOUS_SHELL + placeCurveSeams + 4 independent corners with CHAMFER', () => {
  const std = makeCalibratedStandards();

  const separate = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(100), tr: fillet(100), bl: sharp(), br: sharp() },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'mdf_bendable',
    },
    { workshopStandards: std },
  );
  assert.equal(separate.status, 'OK');
  assert.equal(separate.resolvedMethod, '5+3');
  assert.equal(separate.semicircles.front, false);
  assert.deepEqual(separate.flatStaves.map(s => [s.id, s.widthMm]), [
    ['left', 300],
    ['front', 600],
    ['right', 300],
  ]);
  assert.equal(separate.curvedArcs.length, 2);
  assert.equal(separate.curvedArcs[0].sweepDeg, 90);
  assert.equal(separate.curvedArcs[0].finishedRadiusMm, 100);

  // CONTINUOUS_SHELL spans 300 + arc(100) + 600 + arc(100) + 300 (> 1000mm sheet) -> triggers placeCurveSeams
  const continuous = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(100), tr: fillet(100), bl: sharp(), br: sharp() },
      constructionMethod: '5+3',
      shellMode: 'CONTINUOUS_SHELL',
      materialId: 'mdf_bendable',
      sheetId: 'sheet_1000',
    },
    { workshopStandards: std },
  );
  assert.equal(continuous.status, 'OK');
  assert.equal(continuous.flatStaves.length, 0);
  assert.equal(continuous.curvedArcs.length, 1);
  assert.equal(continuous.curvedArcs[0].arcId, 'continuous-shell');
  assert.equal(continuous.curvedArcs[0].leadingStraightMm, 300);
  assert.equal(continuous.curvedArcs[0].trailingStraightMm, 300);
  assert.equal(continuous.curvedArcs[0].additionalStraightMm, 600);
  assert.equal(continuous.curvedArcs[0].seamPlacement?.status, 'OK');
  assert.equal(continuous.curvedArcs[0].seamPlacement?.layerPlacements.length, 2);
  assert.ok(continuous.curvedArcs[0].seamPlacement?.minAchievedStaggerMm >= 300);

  // Closed 4-sided with 4 independent corners: FILLET + CHAMFER + FILLET + SHARP
  const mixed = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 500,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: false,
      corners: {
        tl: fillet(100),
        tr: chamfer(80, 80),
        br: fillet(90),
        bl: sharp(),
      },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'mdf_bendable',
    },
    { workshopStandards: std },
  );
  assert.equal(mixed.status, 'OK');
  assert.equal(mixed.curvedArcs.length, 2); // tl (R100) and br (R90)
  const chamferStave = mixed.flatStaves.find(s => s.id === 'chamfer-tr');
  assert.ok(chamferStave);
  assert.equal(chamferStave.widthMm, Math.round(Math.hypot(80, 80) * 100) / 100);
  assert.equal(chamferStave.leftBevelDeg, 22.5);
  assert.equal(chamferStave.rightBevelDeg, 22.5);
  assert.ok(mixed.flatStaves.some(s => s.id === 'back' && s.widthMm === 710));
});

test('M2 Golden Scenario 7d: 800x400 R400 exact 180-deg semicircle omits 0mm flat tangents and wires to developCurveSkin + placeCurveSeams', () => {
  const std = makeCalibratedStandards();
  const res = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(400), tr: fillet(400), bl: sharp(), br: sharp() },
      constructionMethod: '5+3',
      shellMode: 'CONTINUOUS_SHELL',
      materialId: 'mdf_bendable',
      sheetId: 'sheet_1000',
    },
    { workshopStandards: std },
  );

  assert.equal(res.status, 'OK');
  assert.equal(res.semicircles.front, true);
  assert.equal(res.semicircles.back, false);
  assert.equal(res.semicircles.left, false);
  assert.equal(res.semicircles.right, false);

  // Zero-length straight segments omitted cleanly (no NON_POSITIVE_CUT_DIMENSION)
  assert.equal(res.flatStaves.length, 0);
  assert.equal(res.straightLengthsMm.front, 0);
  assert.equal(res.straightLengthsMm.left, 0);
  assert.equal(res.straightLengthsMm.right, 0);
  assert.equal(res.issues.some(i => i.code === 'NON_POSITIVE_CUT_DIMENSION'), false);

  assert.equal(res.curvedArcs.length, 1);
  const arc = res.curvedArcs[0];
  assert.equal(arc.isSemicircle, true);
  assert.equal(arc.sweepDeg, 180);
  assert.equal(arc.finishedRadiusMm, 400);
  assert.equal(arc.leadingStraightMm, 0);
  assert.equal(arc.trailingStraightMm, 0);
  assert.equal(arc.skinDevelopment?.status, 'OK');
  assert.equal(arc.skinDevelopment?.layers[0].straightStartMm, 0);
  assert.equal(arc.skinDevelopment?.layers[0].straightEndMm, 0);
  // 180-deg arc at R=400 (~1256mm) > 1000mm sheet -> seams staggered on vertical studs
  assert.equal(arc.seamPlacement?.status, 'OK');
  assert.equal(arc.seamPlacement?.layerPlacements.length, 2);
  assert.ok(arc.seamPlacement?.minAchievedStaggerMm >= 300);

  // Generalized semicircle detection on back / left / right edges
  const leftRightSemi = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 600,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: false,
      corners: { tl: fillet(200), bl: fillet(200), tr: fillet(200), br: fillet(200) },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'mdf_bendable',
    },
    { workshopStandards: std },
  );
  assert.equal(leftRightSemi.status, 'OK');
  assert.equal(leftRightSemi.semicircles.left, true);
  assert.equal(leftRightSemi.semicircles.right, true);
  assert.equal(leftRightSemi.curvedArcs.length, 2);
  assert.equal(leftRightSemi.curvedArcs[0].sweepDeg, 180);
  assert.equal(leftRightSemi.curvedArcs[1].sweepDeg, 180);
  assert.deepEqual(leftRightSemi.flatStaves.map(s => [s.id, s.widthMm]), [
    ['front', 200],
    ['back', 200],
  ]);
});

test('M2 Geometric invariants: FILLET_SUM_EXCEEDS_EDGE, THICKNESS_COLLAPSE, OPEN_BACK_CORNER_FILLET_INVALID, BULKHEAD_COLLAPSE', () => {
  const std = makeCalibratedStandards();

  const overlap = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(450), tr: fillet(400), bl: sharp(), br: sharp() },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
    },
    { workshopStandards: std },
  );
  assert.equal(overlap.status, 'BLOCKED');
  assert.ok(overlap.issues.some(i => i.code === 'FILLET_SUM_EXCEEDS_EDGE'));

  const thickCollapse = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 36,
      depthMm: 200,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: sharp(), tr: sharp(), bl: sharp(), br: sharp() },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
    },
    { workshopStandards: std },
  );
  assert.equal(thickCollapse.status, 'BLOCKED');
  assert.ok(thickCollapse.issues.some(i => i.code === 'THICKNESS_COLLAPSE'));

  const openBackInvalid = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 600,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(100), tr: fillet(100), bl: fillet(50), br: sharp() },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
    },
    { workshopStandards: std },
  );
  assert.equal(openBackInvalid.status, 'BLOCKED');
  assert.ok(openBackInvalid.issues.some(i => i.code === 'OPEN_BACK_CORNER_FILLET_INVALID'));

  const bhCollapse = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 40,
      depthMm: 200,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      bulkheadClearanceMm: 3,
      corners: { tl: sharp(), tr: sharp(), bl: sharp(), br: sharp() },
      constructionMethod: 'AUTO',
      shellMode: 'SEPARATE_PIECES',
    },
    { workshopStandards: std },
  );
  assert.equal(bhCollapse.status, 'BLOCKED');
  assert.ok(bhCollapse.issues.some(i => i.code === 'BULKHEAD_COLLAPSE'));
});

test('M2 Standards-driven validation (NO hardcoded 40mm): mutating workshopStandards.materialLimits changes validation & CALIBRATION_KEYS remains 11/11', () => {
  assert.equal(engine.CALIBRATION_KEYS.length, 11);
  const baseStd = makeCalibratedStandards();
  assert.equal(baseStd.minRemainingWebMm, 4);
  assert.equal(baseStd.sawKerfMm, 3.2);

  // Custom material where 5+3 allows down to R15 -> R20 passes!
  const relaxedStd = structuredClone(baseStd);
  relaxedStd.materialLimits.ultra_flex = {
    minRadiusMm: 15,
    thicknessToleranceMm: 0.2,
    adhesiveMm: 0.1,
    veneerMm: 0.5,
    bendable: true,
    structuralGrade: 'PLYWOOD',
    verificationStatus: 'MATERIAL_VERIFIED',
    methodLimits: {
      '5+3': { minRadiusMm: 15, bendable: true, allowed: true, costRank: 1 },
      SOLID_MACHINED: { minRadiusMm: 5, bendable: false, allowed: true, costRank: 2 },
    },
  };

  const r20Allowed = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(20), tr: fillet(20), bl: sharp(), br: sharp() },
      constructionMethod: '5+3',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'ultra_flex',
    },
    { workshopStandards: relaxedStd },
  );
  assert.equal(r20Allowed.status, 'OK');
  assert.equal(r20Allowed.resolvedMethod, '5+3');

  // Raise minRadiusMm for 5+3 to 150 -> R100 now BLOCKED!
  const strictStd = structuredClone(baseStd);
  strictStd.materialLimits.stiff_mdf = {
    minRadiusMm: 150,
    thicknessToleranceMm: 0.2,
    adhesiveMm: 0.1,
    veneerMm: 0.5,
    bendable: true,
    structuralGrade: 'STRUCTURAL_MDF',
    verificationStatus: 'MATERIAL_VERIFIED',
    methodLimits: {
      '5+3': { minRadiusMm: 150, bendable: true, allowed: true, costRank: 1 },
      SOLID_MACHINED: { minRadiusMm: 5, bendable: false, allowed: true, costRank: 2 },
    },
  };

  const r100Blocked = engine.solveRectFilleted(
    {
      kind: 'RECT_FILLETED',
      widthMm: 800,
      depthMm: 400,
      heightMm: 2400,
      thicknessMm: 18,
      openBack: true,
      corners: { tl: fillet(100), tr: fillet(100), bl: sharp(), br: sharp() },
      constructionMethod: '5+3',
      shellMode: 'SEPARATE_PIECES',
      materialId: 'stiff_mdf',
    },
    { workshopStandards: strictStd },
  );
  assert.equal(r100Blocked.status, 'BLOCKED');
  assert.equal(r100Blocked.issues[0].code, 'RADIUS_BELOW_MATERIAL_MIN');
  assert.ok(r100Blocked.issues[0].suggestedFix?.alternatives?.includes('SOLID_MACHINED'));
  assert.ok(r100Blocked.issues[0].suggestedFix?.alternatives?.includes('SOLID_LAMINATED'));

  // evaluateDfm uses workshopStandards.minRemainingWebMm (4mm) for surfaceElementDepthMm
  const webOk = engine.evaluateDfm({
    workshopStandards: baseStd,
    parts: [{ partId: 's1', thicknessMm: 18, surfaceElementDepthMm: 8 }],
  });
  assert.equal(webOk.status, 'OK');

  const webBlocked = engine.evaluateDfm({
    workshopStandards: baseStd,
    parts: [{ partId: 's1', thicknessMm: 18, surfaceElementDepthMm: 15 }],
  });
  assert.equal(webBlocked.status, 'BLOCKED');
  assert.equal(webBlocked.issues[0].code, 'REMAINING_WEB_BELOW_MIN');
});

test('M2 Dispatch, 3D placements, Snapshot v3 round-trip, OptionRegistry & ESM/CJS parity', () => {
  const std = makeCalibratedStandards();
  const spec = {
    kind: 'RECT_FILLETED',
    widthMm: 800,
    depthMm: 400,
    heightMm: 2400,
    thicknessMm: 18,
    openBack: true,
    corners: { tl: fillet(100), tr: fillet(100), bl: sharp(), br: sharp() },
    constructionMethod: 'AUTO',
    shellMode: 'SEPARATE_PIECES',
    materialId: 'mdf_bendable',
  };

  const fromColumnSpec = engine.solveColumnSpec(spec, { workshopStandards: std });
  const fromRedesigned = engine.solveRedesignedColumn(spec, { workshopStandards: std });
  const fromCjs = cjsEngine.solveRectFilleted(spec, { workshopStandards: std });

  assert.deepEqual(fromColumnSpec, fromRedesigned);
  assert.deepEqual(fromCjs, fromRedesigned);

  // 3D placements validate against assemblyPlacement3DSchema
  const placements = engine.buildRectFilletedColumnPlacements3D({
    studioRowId: 'row-rf-1',
    subPartId: 'ord/row-rf-1/sub',
    subPieceIds: ['ord/row-rf-1/sub#1'],
    solvedFilleted: fromRedesigned,
  });
  // 1 SUB_ASSEMBLY + 3 flat staves + 2 curved arcs + 6 bulkheads (0..2400 @ 500 -> 5 intervals -> 6)
  assert.equal(placements.length, 1 + 3 + 2 + 6);
  for (const p of placements) {
    engine.assemblyPlacement3DSchema.parse(p);
  }

  // Snapshot v3 round-trip with RECT_FILLETED corners, shellMode, resolvedMethod, curvedArcs
  const subPartId = engine.partId('ORD-RF', 'row-rf-1', 'subassembly');
  const snap = engine.createOrderSnapshot('ORD-RF', {
    workshopStandardsSnapshot: std,
    approvedPartsSnapshot: [{
      kind: 'SUB_ASSEMBLY',
      partId: subPartId,
      finishedDims: { widthMm: 800, heightMm: 2400 },
      sheetNestable: false,
      materialCostExempt: true,
      pieces: [{ pieceInstanceId: engine.pieceInstanceId(subPartId, '1') }],
    }],
    manufacturingSnapshot: {
      ...engine.emptyManufacturingSnapshot(),
      columnGeometries: [{
        partId: subPartId,
        kind: 'RECT_FILLETED',
        heightMm: 2400,
        outerVertices: fromRedesigned.outerVertices,
        innerVertices: fromRedesigned.innerVertices,
        edges: fromRedesigned.edges,
        bulkheads: fromRedesigned.bulkheads.map(b => ({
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
        openBack: true,
        corners: fromRedesigned.corners,
        shellMode: fromRedesigned.shellMode,
        constructionMethod: fromRedesigned.requestedMethod,
        resolvedMethod: fromRedesigned.resolvedMethod,
      }],
      placements3D: placements,
    },
  });

  const roundTrip = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(roundTrip.kind, 'APPROVED');
  assert.equal(roundTrip.schemaVersion, 3);
  assert.equal(roundTrip.snapshot.manufacturingSnapshot.columnGeometries[0].kind, 'RECT_FILLETED');
  assert.equal(roundTrip.snapshot.manufacturingSnapshot.columnGeometries[0].resolvedMethod, '5+3');

  // OptionRegistry includes new M2 options
  const optIssues = engine.validateOptionsAgainstRegistry(
    {
      'column.constructionMethod': { state: 'VALUE', value: 'SOLID_LAMINATED' },
      'column.dimensionBasis': { state: 'VALUE', value: 'FINISHED_FACE' },
      'column.widthDistribution': { state: 'VALUE', value: 'AUTO_FROM_FORM' },
      'surface.miterTiming': { state: 'VALUE', value: 'AFTER_COATING' },
    },
    'ROW',
    'COLUMN',
  );
  assert.equal(optIssues.length, 0);
});

test('M6 E2E compileStudioDraftToOrderPlan: 800x400 RECT_FILLETED at R20 (5+3 BLOCKED vs AUTO OK), R100, and R400 semicircle', () => {
  const std = makeCalibratedStandards();

  const makeDraft = (rowSpec) => ({
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: {
      materialId: 'mdf_bendable',
      materialType: 'MDF خم‌شو ۱۶ میل',
      substructureMaterialId: 'mdf_bendable',
      substructureMaterialType: 'زیرساخت MDF',
      thicknessMm: 18,
    },
    rows: [
      {
        studioRowId: 'row-rf-e2e',
        quantity: 1,
        kind: 'COLUMN',
        spec: rowSpec,
      },
    ],
  });

  // 1. R20 with 5+3 -> BLOCKED with alternatives, while geometric preview & 3D placements still resolve
  const r20BlockedPlan = engine.compileStudioDraftToOrderPlan(
    makeDraft({
      materialId: 'mdf_bendable',
      columnSpec: {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2400,
        thicknessMm: 18,
        openBack: true,
        corners: { tl: fillet(20), tr: fillet(20), bl: sharp(), br: sharp() },
        constructionMethod: '5+3',
        shellMode: 'SEPARATE_PIECES',
        materialId: 'mdf_bendable',
      },
    }),
    { orderId: 'ORD-RF-R20-BLK' },
  );
  assert.equal(r20BlockedPlan.dfm.status, 'BLOCKED');
  assert.equal(r20BlockedPlan.rows[0].dfmStatus, 'BLOCKED');
  const blkIssue = r20BlockedPlan.dfm.issues.find(i => i.code === 'RADIUS_BELOW_MATERIAL_MIN');
  assert.ok(blkIssue, 'Expected RADIUS_BELOW_MATERIAL_MIN');
  assert.ok(blkIssue.suggestedFix?.alternatives?.includes('SOLID_LAMINATED'));
  assert.ok(blkIssue.suggestedFix?.alternatives?.includes('SOLID_MACHINED'));
  assert.equal(r20BlockedPlan.manufacturingSnapshot.columnGeometries.length, 1);
  assert.equal(r20BlockedPlan.manufacturingSnapshot.columnGeometries[0].kind, 'RECT_FILLETED');
  assert.ok(r20BlockedPlan.placements3D.length > 0);

  // 2. R20 with AUTO -> OK (SOLID_LAMINATED), full BOM, approvedPartsSnapshot, 3D placements, Snapshot v3 round-trip
  const r20AutoPlan = engine.compileStudioDraftToOrderPlan(
    makeDraft({
      materialId: 'mdf_bendable',
      sheetId: 'sheet_std',
      columnSpec: {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2400,
        thicknessMm: 18,
        openBack: true,
        corners: { tl: fillet(20), tr: fillet(20), bl: sharp(), br: sharp() },
        constructionMethod: 'AUTO',
        shellMode: 'SEPARATE_PIECES',
        materialId: 'mdf_bendable',
        sheetId: 'sheet_std',
      },
    }),
    { orderId: 'ORD-RF-R20-OK' },
  );
  assert.equal(r20AutoPlan.dfm.status, 'OK');
  assert.equal(r20AutoPlan.schemaVersion, 3);
  assert.equal(r20AutoPlan.manufacturingSnapshot.columnGeometries[0].resolvedMethod, 'SOLID_LAMINATED');
  assert.equal(r20AutoPlan.manufacturingSnapshot.curveDevelopments[0].kind, 'RECT_FILLETED');
  assert.equal(r20AutoPlan.manufacturingSnapshot.curveDevelopments[0].method, 'SOLID_LAMINATED');
  assert.ok(r20AutoPlan.bomItems.some(b => b.partKind === 'SUB_ASSEMBLY'));
  assert.ok(r20AutoPlan.bomItems.some(b => b.partKey === 'stave-front' && b.cutDims.widthMm === 760));
  assert.ok(r20AutoPlan.bomItems.some(b => b.partKey === 'stave-left' && b.cutDims.widthMm === 380));
  assert.ok(r20AutoPlan.bomItems.some(b => b.partKey === 'stave-right' && b.cutDims.widthMm === 380));
  assert.ok(r20AutoPlan.bomItems.some(b => b.partKey.startsWith('arc0-layer-')));
  assert.ok(r20AutoPlan.bomItems.some(b => b.partKey.startsWith('bulkhead-')));
  assert.ok(r20AutoPlan.approvedPartsSnapshot.length > 5);
  for (const p of r20AutoPlan.placements3D) {
    engine.assemblyPlacement3DSchema.parse(p);
  }
  const r20Snap = engine.createOrderSnapshot('ORD-RF-R20-OK', {
    workshopStandardsSnapshot: r20AutoPlan.workshopStandards,
    approvedPartsSnapshot: r20AutoPlan.approvedPartsSnapshot,
    manufacturingSnapshot: r20AutoPlan.manufacturingSnapshot,
  });
  const r20RoundTrip = engine.readOrderSnapshot(JSON.stringify(r20Snap));
  assert.equal(r20RoundTrip.kind, 'APPROVED');
  assert.equal(r20RoundTrip.schemaVersion, 3);

  // 3. R100 CONTINUOUS_SHELL with sheet_1000 -> seamPlacements + partitioned BOM pieces
  const r100ContinuousPlan = engine.compileStudioDraftToOrderPlan(
    makeDraft({
      materialId: 'mdf_bendable',
      sheetId: 'sheet_1000',
      columnSpec: {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2400,
        thicknessMm: 18,
        openBack: true,
        corners: { tl: fillet(100), tr: fillet(100), bl: sharp(), br: sharp() },
        constructionMethod: '5+3',
        shellMode: 'CONTINUOUS_SHELL',
        materialId: 'mdf_bendable',
        sheetId: 'sheet_1000',
      },
    }),
    { orderId: 'ORD-RF-R100-CONT' },
  );
  assert.equal(r100ContinuousPlan.dfm.status, 'OK');
  assert.equal(r100ContinuousPlan.manufacturingSnapshot.seamPlacements.length, 2);
  assert.ok(r100ContinuousPlan.manufacturingSnapshot.seamPlacements[0].minAchievedStaggerMm >= 300);
  assert.equal(r100ContinuousPlan.bomItems.some(b => b.partKey.startsWith('stave-')), false);
  assert.ok(r100ContinuousPlan.bomItems.some(b => b.seamPartitionMeta !== undefined));

  // 4. R400 exact 180-deg semicircle -> 0mm flat tangents omitted cleanly without NON_POSITIVE_CUT_DIMENSION
  const r400SemiPlan = engine.compileStudioDraftToOrderPlan(
    makeDraft({
      materialId: 'mdf_bendable',
      sheetId: 'sheet_1000',
      columnSpec: {
        kind: 'RECT_FILLETED',
        widthMm: 800,
        depthMm: 400,
        heightMm: 2400,
        thicknessMm: 18,
        openBack: true,
        corners: { tl: fillet(400), tr: fillet(400), bl: sharp(), br: sharp() },
        constructionMethod: '5+3',
        shellMode: 'CONTINUOUS_SHELL',
        materialId: 'mdf_bendable',
        sheetId: 'sheet_1000',
      },
    }),
    { orderId: 'ORD-RF-R400-SEMI' },
  );
  assert.equal(r400SemiPlan.dfm.status, 'OK');
  assert.equal(r400SemiPlan.dfm.issues.some(i => i.code === 'NON_POSITIVE_CUT_DIMENSION'), false);
  assert.equal(r400SemiPlan.bomItems.some(b => b.partKey.startsWith('stave-')), false);
  assert.equal(r400SemiPlan.manufacturingSnapshot.curveDevelopments[0].sweepDeg, 180);
  assert.equal(r400SemiPlan.manufacturingSnapshot.curveDevelopments[0].arcs[0].leadingStraightMm, 0);
  assert.equal(r400SemiPlan.manufacturingSnapshot.curveDevelopments[0].arcs[0].trailingStraightMm, 0);
  assert.equal(r400SemiPlan.manufacturingSnapshot.seamPlacements.length, 2);
  const r400Snap = engine.createOrderSnapshot('ORD-RF-R400-SEMI', {
    workshopStandardsSnapshot: r400SemiPlan.workshopStandards,
    approvedPartsSnapshot: r400SemiPlan.approvedPartsSnapshot,
    manufacturingSnapshot: r400SemiPlan.manufacturingSnapshot,
  });
  assert.equal(r400Snap.schemaVersion, 3);
});
