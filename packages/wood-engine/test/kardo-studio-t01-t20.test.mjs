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
      verifiedBy: 'qa-kardo',
      verifiedAt: '2026-12-15T21:00:00Z',
    };
  }
  return {
    ...base,
    sheetLimits: {
      default: { widthMm: 3660, heightMm: 1830, bendable: true, bendDirection: 'BOTH', allowedGrain: 'ANY', verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    cncBedLimits: {
      cnc_main: { widthMm: 3000, heightMm: 1500, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    calibration: { standards: cal },
    ...extra,
  };
}

test('T01: KS10 reference carcass 1200x450x900 with 2 shelves (420mm) and zero clearance', () => {
  const row = engine.buildKardoSampleRow('KS10', 'ks10-t01');
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [row],
    },
    { orderId: 'ORD-T01' },
  );

  assert.notEqual(plan.dfm.status, 'BLOCKED');

  const subAssemblies = plan.bomItems.filter(b => b.partKind === 'SUB_ASSEMBLY');
  assert.equal(subAssemblies.length, 1);
  assert.equal(subAssemblies[0].sheetNestable, false);
  assert.equal(subAssemblies[0].materialCostExempt, true);

  const sheetParts = plan.bomItems.filter(b => b.partKind === 'COMPONENT' && b.sheetNestable);
  assert.equal(sheetParts.length, 6);
  for (const sp of sheetParts) {
    assert.equal(sp.thicknessMm, 18);
  }

  const byKey = new Map(sheetParts.map(p => [p.partKey, p]));
  approx(byKey.get('side-left').finishedDims.widthMm, 900);
  approx(byKey.get('side-left').finishedDims.heightMm, 450);
  approx(byKey.get('side-right').finishedDims.widthMm, 900);
  approx(byKey.get('side-right').finishedDims.heightMm, 450);
  approx(byKey.get('top-panel').finishedDims.widthMm, 1164);
  approx(byKey.get('top-panel').finishedDims.heightMm, 450);
  approx(byKey.get('bottom-panel').finishedDims.widthMm, 1164);
  approx(byKey.get('bottom-panel').finishedDims.heightMm, 450);
  approx(byKey.get('shelf-1').finishedDims.widthMm, 1164);
  approx(byKey.get('shelf-1').finishedDims.heightMm, 420);
  approx(byKey.get('shelf-2').finishedDims.widthMm, 1164);
  approx(byKey.get('shelf-2').finishedDims.heightMm, 420);

  const solved = plan.rows[0].parametricAssembly;
  approx(solved.innerSpanMm.heightMm, 864);

  const totalArea = engine.computeBomTotalRawSheetAreaSqM(plan.bomItems);
  assert.ok(Math.abs(totalArea - 2.83536) <= 1e-5, `Expected 2.83536 m², got ${totalArea}`);
});

test('T02: KS10 left wall thickness 18 -> 32 updates 4 inner parts to 1150 and revert restores T01', () => {
  const row = engine.buildKardoSampleRow('KS10', 'ks10-t02');
  const std = makeCalibratedStandards();
  const baseSpec = row.spec;

  // Change leftWallThicknessMm from 18 to 32 via projectSettings
  const plan32 = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      projectSettings: { leftWallThicknessMm: 32 },
      rows: [row],
    },
    { orderId: 'ORD-T02-32' },
  );
  assert.notEqual(plan32.dfm.status, 'BLOCKED');

  const parts32 = new Map(
    plan32.bomItems.filter(b => b.partKind === 'COMPONENT').map(p => [p.partKey, p]),
  );
  assert.equal(parts32.size, 6);
  assert.equal(parts32.get('side-left').thicknessMm, 32);
  assert.equal(parts32.get('side-right').thicknessMm, 18);
  approx(parts32.get('top-panel').finishedDims.widthMm, 1150);
  approx(parts32.get('bottom-panel').finishedDims.widthMm, 1150);
  approx(parts32.get('shelf-1').finishedDims.widthMm, 1150);
  approx(parts32.get('shelf-2').finishedDims.widthMm, 1150);
  approx(parts32.get('shelf-1').finishedDims.heightMm, 420);
  approx(plan32.rows[0].parametricAssembly.spec.overallDimsMm.lengthMm, 1200);

  // Revert back to 18 -> exact T01 restoration
  const planReverted = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      projectSettings: { leftWallThicknessMm: 18 },
      rows: [{ ...row, spec: baseSpec }],
    },
    { orderId: 'ORD-T02-REV' },
  );
  approx(engine.computeBomTotalRawSheetAreaSqM(planReverted.bomItems), 2.83536);
});

test('T03: Parametric propagation 2000 -> left 32 -> total 2200 -> clearance 2/side while standalone row stays unchanged', () => {
  const std = makeCalibratedStandards();
  const standaloneRow = {
    studioRowId: 'standalone-1',
    kind: 'FLAT_PANEL',
    quantity: 1,
    spec: { widthMm: 500, heightMm: 700, thicknessMm: 18, materialId: 'mdf_18_standard' },
  };
  let spec = engine.createCarcassAssemblySpec({
    lengthMm: 2000,
    depthMm: 450,
    heightMm: 900,
    leftWallThicknessMm: 18,
    rightWallThicknessMm: 18,
    shelfCount: 1,
    shelfClearancePerSideMm: 0,
    materialId: 'mdf_18_standard',
  });

  const compileWithSpec = (s, id) =>
    engine.compileStudioDraftToOrderPlan(
      {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
        rows: [
          { studioRowId: 'carcass', kind: 'PARAMETRIC_ASSEMBLY', quantity: 1, spec: s },
          standaloneRow,
        ],
      },
      { orderId: id },
    );

  const p1 = compileWithSpec(spec, 'ORD-T03-1');
  approx(p1.bomItems.find(b => b.partKey === 'shelf-1').finishedDims.widthMm, 1964);
  approx(p1.bomItems.find(b => b.studioRowId === 'standalone-1').finishedDims.widthMm, 500);

  spec = { ...spec, thicknesses: { ...spec.thicknesses, leftWallThicknessMm: 32 } };
  const p2 = compileWithSpec(spec, 'ORD-T03-2');
  approx(p2.bomItems.find(b => b.partKey === 'shelf-1').finishedDims.widthMm, 1950);
  approx(p2.bomItems.find(b => b.studioRowId === 'standalone-1').finishedDims.widthMm, 500);

  spec = { ...spec, overallDimsMm: { ...spec.overallDimsMm, lengthMm: 2200 } };
  const p3 = compileWithSpec(spec, 'ORD-T03-3');
  approx(p3.bomItems.find(b => b.partKey === 'shelf-1').finishedDims.widthMm, 2150);

  spec = {
    ...spec,
    joints: spec.joints.map(j =>
      j.partAId === 'part-shelf-1' ? { ...j, clearanceMm: 2 } : j,
    ),
  };
  const p4 = compileWithSpec(spec, 'ORD-T03-4');
  approx(p4.bomItems.find(b => b.partKey === 'shelf-1').finishedDims.widthMm, 2146);
  approx(p4.bomItems.find(b => b.studioRowId === 'standalone-1').finishedDims.widthMm, 500);
});

test('T04: Full-width top/bottom 1200x450 gives sides 864x450 and reversing joints never double-deducts', () => {
  const spec = engine.createCarcassAssemblySpec({
    lengthMm: 1200,
    depthMm: 450,
    heightMm: 900,
    topBottomSpanMode: 'FULL_WIDTH',
    shelfCount: 0,
    materialId: 'mdf_18_standard',
  });
  const solved1 = engine.solveParametricAssembly(spec);
  assert.equal(solved1.status, 'OK');
  const m1 = new Map(solved1.parts.map(p => [p.partId, p]));
  approx(m1.get('part-top').computedFinishedDimsMm.widthMm, 1200);
  approx(m1.get('part-top').computedFinishedDimsMm.heightMm, 450);
  approx(m1.get('part-bottom').computedFinishedDimsMm.widthMm, 1200);
  approx(m1.get('part-bottom').computedFinishedDimsMm.heightMm, 450);
  approx(m1.get('part-side-left').computedFinishedDimsMm.widthMm, 864);
  approx(m1.get('part-side-left').computedFinishedDimsMm.heightMm, 450);
  approx(m1.get('part-side-right').computedFinishedDimsMm.widthMm, 864);

  // Add mirrored reverse joints -> canonical deduplication prevents double-deduction
  const withReversedDuplicate = {
    ...spec,
    joints: [
      ...spec.joints,
      ...spec.joints.map((j, idx) => ({
        ...j,
        jointId: `${j.jointId}-rev-${idx}`,
        partAId: j.partBId,
        edgeOrFaceA: j.edgeOrFaceB,
        partBId: j.partAId,
        edgeOrFaceB: j.edgeOrFaceA,
        kind: j.kind === 'UNDER_OVER' ? 'OVER_UNDER' : j.kind === 'OVER_UNDER' ? 'UNDER_OVER' : j.kind,
        deductFrom: j.deductFrom === 'PART_A' ? 'PART_B' : j.deductFrom === 'PART_B' ? 'PART_A' : 'NEITHER',
      })),
    ],
  };
  const solved2 = engine.solveParametricAssembly(withReversedDuplicate);
  assert.equal(solved2.status, 'OK');
  const m2 = new Map(solved2.parts.map(p => [p.partId, p]));
  approx(m2.get('part-side-left').computedFinishedDimsMm.widthMm, 864);
  approx(m2.get('part-top').computedFinishedDimsMm.widthMm, 1200);
});

test('T05: Inset 2-leaf equal doors inside 1000x720 with 2mm gaps -> 497x716 each, sum = 1000', () => {
  const horiz = engine.distributeEqualSpan({
    totalSpanMm: 1000,
    count: 2,
    gapsMm: [2, 2, 2],
    stepQuantumMm: 1,
  });
  const vert = engine.distributeEqualSpan({
    totalSpanMm: 720,
    count: 1,
    gapsMm: [2, 2],
    stepQuantumMm: 1,
  });
  assert.equal(horiz.ok, true);
  assert.equal(vert.ok, true);
  assert.deepEqual(horiz.partsMm, [497, 497]);
  assert.deepEqual(vert.partsMm, [716]);
  assert.equal(2 + horiz.partsMm[0] + 2 + horiz.partsMm[1] + 2, 1000);
});

test('T06: Equal-split 3 fronts with 4x3=12mm gaps for 720 -> 236x3 and 721 -> [237, 236, 236]', () => {
  const r720 = engine.distributeEqualSpan({
    totalSpanMm: 720,
    count: 3,
    gapsMm: [3, 3, 3, 3],
    stepQuantumMm: 1,
  });
  assert.equal(r720.ok, true);
  assert.deepEqual(r720.partsMm, [236, 236, 236]);

  const r721 = engine.distributeEqualSpan({
    totalSpanMm: 721,
    count: 3,
    gapsMm: [3, 3, 3, 3],
    stepQuantumMm: 1,
  });
  assert.equal(r721.ok, true);
  assert.deepEqual(r721.partsMm, [237, 236, 236]);
  assert.equal(r721.partsMm.reduce((a, b) => a + b, 0), 709);
  assert.equal(r721.partsMm.reduce((a, b) => a + b, 0) + 12, 721);
});

test('T07: KS10 back panel INSET -> GROOVED (6mm engagement) -> NONE removes back & auto grooves', () => {
  const baseRow = engine.buildKardoSampleRow('KS10', 'ks10-t07');
  const baseSpec = baseRow.spec;

  const insetSolved = engine.solveParametricAssembly({
    ...baseSpec,
    backPanel: { mode: 'INSET', thicknessMm: 8, grooveEngagementMm: 6, setbackFromRearMm: 18, veneerOrientation: 'NONE', affectsOverallDepth: false, exteriorVisible: false },
  });
  assert.equal(insetSolved.parts.length, 7);
  const insetBack = insetSolved.parts.find(p => p.semanticRole === 'BACK');
  approx(insetBack.computedFinishedDimsMm.widthMm, 1164);
  approx(insetBack.computedFinishedDimsMm.heightMm, 864);

  const groovedSolved = engine.solveParametricAssembly({
    ...insetSolved.spec,
    backPanel: { mode: 'GROOVED', thicknessMm: 8, grooveEngagementMm: 6, setbackFromRearMm: 18, veneerOrientation: 'NONE', affectsOverallDepth: false, exteriorVisible: false },
  });
  assert.equal(groovedSolved.parts.length, 7);
  const groovedBack = groovedSolved.parts.find(p => p.semanticRole === 'BACK');
  approx(groovedBack.computedFinishedDimsMm.widthMm, 1176);
  approx(groovedBack.computedFinishedDimsMm.heightMm, 876);
  assert.ok(groovedSolved.parts.find(p => p.partId === 'part-side-left').faces.INNER?.cncOps?.some(op => op.autoGeneratedBackGroove));

  const noneSolved = engine.solveParametricAssembly({
    ...groovedSolved.spec,
    backPanel: { mode: 'NONE', thicknessMm: 8, grooveEngagementMm: 6, setbackFromRearMm: 18, veneerOrientation: 'NONE', affectsOverallDepth: false, exteriorVisible: false },
  });
  assert.equal(noneSolved.parts.length, 6);
  assert.equal(noneSolved.parts.some(p => p.semanticRole === 'BACK'), false);
  assert.equal(
    noneSolved.parts.find(p => p.partId === 'part-side-left').faces.INNER?.cncOps?.some(op => op.autoGeneratedBackGroove) ?? false,
    false,
  );
});

test('T08: 2 shelves (18mm) in 864mm free height above 18mm bottom -> gaps 276, undersides 294 & 588, top 606', () => {
  const spec = engine.createCarcassAssemblySpec({
    lengthMm: 1200,
    depthMm: 450,
    heightMm: 900,
    leftWallThicknessMm: 18,
    rightWallThicknessMm: 18,
    topPanelThicknessMm: 18,
    bottomPanelThicknessMm: 18,
    shelfThicknessMm: 18,
    shelfCount: 2,
  });
  const solved = engine.solveParametricAssembly(spec);
  assert.equal(solved.status, 'OK');
  const s1 = solved.parts.find(p => p.partId === 'part-shelf-1');
  const s2 = solved.parts.find(p => p.partId === 'part-shelf-2');
  approx(s1.computedElevationFromFloorMm, 294);
  approx(s2.computedElevationFromFloorMm, 588);
  approx(s2.computedElevationFromFloorMm + s2.effectiveThicknessMm, 606);
});

test('T09: KS02 panel 456x576; KS03 opening 376x776 and separate non-nestable glass 372x772', () => {
  const std = makeCalibratedStandards();
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        engine.buildKardoSampleRow('KS02', 'ks02-t09'),
        engine.buildKardoSampleRow('KS03', 'ks03-t09'),
      ],
    },
    { orderId: 'ORD-T09' },
  );

  assert.notEqual(plan.dfm.status, 'BLOCKED');
  const ks02Row = plan.rows[0];
  approx(ks02Row.resolvedFaceCanvases[0].innerFrame.widthMm, 456);
  approx(ks02Row.resolvedFaceCanvases[0].innerFrame.heightMm, 576);

  const ks03Row = plan.rows[1];
  const winOp = ks03Row.bomItems[0].cncOps.find(o => o.type === 'WINDOW_OPENING');
  approx(winOp.widthMm, 376);
  approx(winOp.heightMm, 776);

  const glassItem = ks03Row.bomItems.find(b => b.materialId === 'glass_clear_4');
  assert.ok(glassItem);
  approx(glassItem.finishedDims.widthMm, 372);
  approx(glassItem.finishedDims.heightMm, 772);
  assert.equal(glassItem.sheetNestable, false);
  assert.equal(plan.nestingParts.some(n => n.partId === glassItem.partId), false);
});

test('T10: KS04 28 flutes -> last center 570, margin 27, length 820, total 22960; pitch 25 -> BLOCKED', () => {
  const std = makeCalibratedStandards();
  const ks04 = engine.buildKardoSampleRow('KS04', 'ks04-t10');
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [ks04],
    },
    { orderId: 'ORD-T10-OK' },
  );
  assert.notEqual(plan.dfm.status, 'BLOCKED');
  const fluteOp = plan.bomItems[0].cncOps.find(o => o.type === 'FLUTED_GROOVES');
  assert.equal(fluteOp.lineCount, 28);
  approx(fluteOp.grooveOffsetsMm[0], 30);
  approx(fluteOp.grooveOffsetsMm[27], 570);
  approx(fluteOp.netStartMarginMm, 27);
  approx(fluteOp.netEndMarginMm, 27);
  approx(fluteOp.grooveLengthMm, 820);
  approx(fluteOp.totalGrooveLengthMm, 22960);

  // Change pitch to 25 keeping lineCount=28 and firstCenterMm=30 -> overflow -> BLOCKED
  const badRow = structuredClone(ks04);
  badRow.spec.surface.machiningOperations[0].pitchMm = 25;
  const badPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [badRow],
    },
    { orderId: 'ORD-T10-BAD' },
  );
  assert.equal(badPlan.dfm.status, 'BLOCKED');
  assert.ok(badPlan.dfm.issues.some(i => i.code === 'FLUTED_OUT_OF_BOUNDS'));
});

test('T11: KS07 hole & cutout bounds, x=20 blocks export with 10mm protrusion, back view keeps physical coords', () => {
  const ks07 = engine.buildKardoSampleRow('KS07', 'ks07-t11');
  const solvedOk = engine.solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 1200,
    panelHeightMm: 600,
    panelThicknessMm: 18,
    surface: ks07.spec.surface,
  });
  assert.equal(solvedOk.status, 'OK');
  const hole = solvedOk.featuresPlan.holes[0];
  approx(hole.minXMm, 120);
  approx(hole.maxXMm, 180);
  approx(hole.minYMm, 90);
  approx(hole.maxYMm, 150);

  const rect = solvedOk.featuresPlan.rectOpenings[0];
  approx(rect.minXMm, 750);
  approx(rect.maxXMm, 890);
  approx(rect.minYMm, 120);
  approx(rect.maxYMm, 200);

  // Local-to-3D coordinate check (viewing from BACK flips camera only; physical FRONT hole keeps x=150)
  const p3d = engine.localFacePointToPartCenter3D(hole.centerXMm, hole.centerYMm, 'FRONT', {
    widthMm: 1200,
    heightMm: 600,
    depthMm: 18,
  });
  approx(p3d.x, 150 - 600);
  approx(p3d.y, 120 - 300);
  approx(p3d.z, 9);

  // Move center to x=20 -> protrudes 10mm outside left edge -> BLOCKED & export blocked
  const badSurface = structuredClone(ks07.spec.surface);
  badSurface.faceFeatures[0].xMm = 20;
  const solvedBad = engine.solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 1200,
    panelHeightMm: 600,
    panelThicknessMm: 18,
    surface: badSurface,
  });
  assert.equal(solvedBad.status, 'BLOCKED');
  assert.ok(solvedBad.issues.some(i => i.code === 'FEATURE_OUT_OF_BOUNDS' && i.message.includes('10mm')));
  const exportGate = engine.checkCncExporterSupport(solvedBad.cncOps, solvedBad.issues);
  assert.equal(exportGate.exportable, false);
});

test('T12: KS06 top corners R40 -> straight top 720, sides 360; R450 -> BLOCKED with no self-intersection', () => {
  const ks06 = engine.buildKardoSampleRow('KS06', 'ks06-t12');
  const okPlan = engine.solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 800,
    panelHeightMm: 400,
    panelThicknessMm: 18,
    surface: ks06.spec.surface,
  });
  assert.equal(okPlan.status, 'OK');
  approx(okPlan.featuresPlan.straightEdgeLengthsMm.top, 720);
  approx(okPlan.featuresPlan.straightEdgeLengthsMm.left, 360);
  approx(okPlan.featuresPlan.straightEdgeLengthsMm.right, 360);
  assert.equal(engine.isPolygonSelfIntersecting(okPlan.featuresPlan.outerContour), false);

  const badSurface = structuredClone(ks06.spec.surface);
  badSurface.faceFeatures[0].radiusMm = 450;
  badSurface.faceFeatures[1].radiusMm = 450;
  const badPlan = engine.solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 800,
    panelHeightMm: 400,
    panelThicknessMm: 18,
    surface: badSurface,
  });
  assert.equal(badPlan.status, 'BLOCKED');
  assert.ok(badPlan.issues.some(i => i.code === 'CORNER_MODIFIERS_EXCEED_EDGE'));
  assert.equal(badPlan.featuresPlan.outerContour.length, 0);
});

test('T13: KS12 chord 1400, sagitta 250 -> arc reference radius 1105 distinct from developed skin arc length', () => {
  const ks12 = engine.buildKardoSampleRow('KS12', 'ks12-t13');
  const cfg = ks12.spec.furnitureConfig;
  const built = engine.buildParametricFurnitureAssembly(cfg);
  approx(built.metadata.archGeometry.arcReferenceRadiusMm, 1105);
  assert.notEqual(
    built.metadata.archGeometry.arcReferenceRadiusMm,
    built.metadata.archGeometry.developedSkinArcLengthMm,
  );
});

test('T14: KS13 overhangs 50/50/30/270 -> carcass 2100x600x764; top 40 -> carcass height 760', () => {
  const ks13 = engine.buildKardoSampleRow('KS13', 'ks13-t14');
  const cfg36 = ks13.spec.furnitureConfig;
  const built36 = engine.buildParametricFurnitureAssembly(cfg36);
  approx(built36.metadata.carcassEnvelopeMm.lengthMm, 2100);
  approx(built36.metadata.carcassEnvelopeMm.depthMm, 600);
  approx(built36.metadata.carcassEnvelopeMm.heightMm, 764);

  const built40 = engine.buildParametricFurnitureAssembly({
    ...cfg36,
    countertop: { ...cfg36.countertop, thicknessMm: 40 },
  });
  approx(built40.metadata.carcassEnvelopeMm.heightMm, 760);
});

test('T15: Two recessed liners 800+1200 + hardware rack -> 2m, 2 grooves, 1 hardware; switching 800 to surface -> 1 groove (1200) & 2m unchanged', () => {
  const makeSpec = (liner1Variant) => ({
    surfaceElements: [
      {
        id: 'liner-800',
        kind: 'LIGHT_LINER',
        variant: liner1Variant,
        orientation: 'VERTICAL',
        refEdge: 'LEFT',
        offsetMm: 50,
        widthMm: 14,
        depthMm: 6,
        spanMode: 'MARGINED',
        startMarginMm: 100,
        endMarginMm: 100,
      },
      {
        id: 'liner-1200',
        kind: 'LIGHT_LINER',
        variant: 'recessed',
        orientation: 'VERTICAL',
        refEdge: 'RIGHT',
        offsetMm: 50,
        widthMm: 14,
        depthMm: 6,
        spanMode: 'MARGINED',
        startMarginMm: 0,
        endMarginMm: 0,
      },
    ],
    independentAccessories: [
      {
        id: 'rack-hw',
        kind: 'STEMWARE_RACK',
        mode: 'HARDWARE_ACCESSORY',
        widthMm: 360,
        depthMm: 240,
        heightMm: 32,
        quantity: 1,
      },
    ],
  });

  // Panel 600x1200 -> liner-800 (1200 - 200 = 1000? Use 1000 panel? Wait: use height 1200, margins 200+200 = 800!)
  const s1 = makeSpec('recessed');
  s1.surfaceElements[0].startMarginMm = 200;
  s1.surfaceElements[0].endMarginMm = 200;

  const resRecessed = engine.solveSurfaceSpec({
    faceId: 'f1',
    panelWidthMm: 600,
    panelHeightMm: 1200,
    panelThicknessMm: 18,
    surface: s1,
  });
  assert.equal(resRecessed.status, 'OK');
  approx(resRecessed.summary.consumableLinearMeters, 2.0);
  assert.equal(resRecessed.cncOps.filter(o => o.type === 'LIGHT_LINER_CHANNEL').length, 2);
  assert.equal(resRecessed.accessories.length, 1);
  assert.equal(resRecessed.accessories[0].sheetNestable, false);

  const s2 = makeSpec('surface');
  s2.surfaceElements[0].startMarginMm = 200;
  s2.surfaceElements[0].endMarginMm = 200;
  const resSurface = engine.solveSurfaceSpec({
    faceId: 'f1',
    panelWidthMm: 600,
    panelHeightMm: 1200,
    panelThicknessMm: 18,
    surface: s2,
  });
  assert.equal(resSurface.status, 'OK');
  approx(resSurface.summary.consumableLinearMeters, 2.0);
  const channels = resSurface.cncOps.filter(o => o.type === 'LIGHT_LINER_CHANNEL');
  assert.equal(channels.length, 1);
  assert.equal(channels[0].elementId, 'liner-1200');
});

test('T16: Vacuum bed 1200x2400, no rotation, oversize 5/edge -> 1190x2390 passes, 1191x2390 fails, non-vacuum omits error', () => {
  const std = makeCalibratedStandards({
    vacuumBedLimits: {
      vac_test: { widthMm: 1200, heightMm: 2400, oversizePerSideMm: 5, allowRotation: false, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    vacuumOversizePerSideMm: 5,
    vacuumAllowRotation: false,
  });

  const makeVacuumPlan = (w, h, routeProfile) =>
    engine.compileStudioDraftToOrderPlan(
      {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
        rows: [
          {
            studioRowId: 'vac-panel',
            kind: 'FLAT_PANEL',
            quantity: 1,
            spec: {
              widthMm: w,
              heightMm: h,
              thicknessMm: 18,
              materialId: 'mdf_18_standard',
              routeProfile,
              pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
              cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
            },
          },
        ],
      },
      { orderId: `ORD-T16-${w}` },
    );

  const passPlan = makeVacuumPlan(1190, 2390, 'PVC_MEMBRANE');
  assert.equal(passPlan.dfm.issues.some(i => i.code === 'EXCEEDS_VACUUM_BED_LIMIT'), false);

  const failPlan = makeVacuumPlan(1191, 2390, 'PVC_MEMBRANE');
  assert.equal(failPlan.dfm.status, 'BLOCKED');
  assert.ok(failPlan.dfm.issues.some(i => i.code === 'EXCEEDS_VACUUM_BED_LIMIT'));

  const nonVacPlan = makeVacuumPlan(1191, 2390, 'POLYURETHANE_PAINT');
  assert.equal(nonVacPlan.dfm.issues.some(i => i.code === 'EXCEEDS_VACUUM_BED_LIMIT'), false);
});

test('T17: Sheet 1000x500, margin=0, kerf=4, no rotate, zeroGap=false -> 2x 498x500 fit on 1 sheet, 2x 499x500 need 2', () => {
  const sheet = { widthMm: 1000, heightMm: 500, marginMm: 0, kerfMm: 4, allowRotation: false, zeroGap: false };

  const fit = engine.packPartsOntoSheets(
    [{ partId: 'p1', widthMm: 498, heightMm: 500, quantity: 2 }],
    sheet,
  );
  assert.equal(fit.sheetCount, 1);
  assert.equal(fit.unplaced.length, 0);

  const noFit = engine.packPartsOntoSheets(
    [{ partId: 'p2', widthMm: 499, heightMm: 500, quantity: 2 }],
    sheet,
  );
  assert.equal(noFit.sheetCount, 2);
  assert.equal(noFit.unplaced.length, 0);
});

test('T18: KS09 horizontal vs vertical beam preserves axial cut length, local bulkheads 300 & 1500, piece counts, and rotates bottom face/grain', () => {
  const std = makeCalibratedStandards();
  const horizRow = engine.buildKardoSampleRow('KS09', 'ks09-horiz');
  const vertRow = structuredClone(horizRow);
  vertRow.studioRowId = 'ks09-vert';
  vertRow.spec.columnSpec.axisOrientation = 'VERTICAL';

  const hPlan = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' }, rows: [horizRow] },
    { orderId: 'ORD-T18-H' },
  );
  const vPlan = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' }, rows: [vertRow] },
    { orderId: 'ORD-T18-V' },
  );

  assert.notEqual(hPlan.dfm.status, 'BLOCKED');
  assert.notEqual(vPlan.dfm.status, 'BLOCKED');

  const hStaves = hPlan.bomItems.filter(b => b.partKey.startsWith('stave-'));
  const vStaves = vPlan.bomItems.filter(b => b.partKey.startsWith('stave-'));
  assert.equal(hStaves.length, 4);
  assert.equal(vStaves.length, 4);
  for (let i = 0; i < 4; i++) {
    approx(hStaves[i].finishedDims.heightMm, 1800);
    approx(hStaves[i].finishedDims.widthMm, vStaves[i].finishedDims.widthMm);
    approx(hStaves[i].finishedDims.heightMm, vStaves[i].finishedDims.heightMm);
  }

  // Bulkheads remain at 300 & 1500 along local axis in both orientations
  const hBh = hPlan.rows[0].columnGeometries[0].bulkheads;
  const vBh = vPlan.rows[0].columnGeometries[0].bulkheads;
  assert.deepEqual(hBh.map(b => b.zMm), [300, 1500]);
  assert.deepEqual(vBh.map(b => b.zMm), [300, 1500]);

  // In 3D horizontal placement, parent dims rotate (width=1800), grain axis rotates Y->X, and bottom face normal is (0, -1, 0)
  const hParent3d = hPlan.placements3D.find(p => p.partKind === 'SUB_ASSEMBLY');
  approx(hParent3d.dimsMm.widthMm, 1800);
  assert.ok(hPlan.placements3D.some(p => p.partKind === 'COMPONENT' && p.grainAxis === 'X'));
  assert.ok(hPlan.placements3D.some(p => p.partKind === 'COMPONENT' && Math.abs(p.frontFaceNormal.y + 1) <= 0.01));
});

test('T20: KS11 custom shelf design/ops preserved on widen + save/reload; idempotent regeneration', () => {
  const std = makeCalibratedStandards();
  const ks11 = engine.buildKardoSampleRow('KS11', 'ks11-t20');
  const spec = ks11.spec;
  const cfg = spec.furnitureConfig;

  // Customize sh-1 with a surface groove and override
  const targetShelf = spec.parts.find(p => p.partId === 'part-shelf-sh-1');
  targetShelf.overrides = { finish: { value: 'WALNUT_CUSTOM', provenance: 'override', isOverridden: true } };
  targetShelf.finish = 'WALNUT_CUSTOM';
  targetShelf.faces.FRONT = {
    faceId: 'part-shelf-sh-1-front',
    surface: {
      machiningOperations: [{
        id: 'custom-shelf-groove',
        kind: 'CNC_GROOVE',
        orientation: 'HORIZONTAL',
        refEdge: 'BOTTOM',
        offsetMm: 10,
        widthMm: 8,
        depthMm: 4,
        spanMode: 'FULL',
        startMarginMm: 0,
        endMarginMm: 0,
      }],
    },
  };

  // Widen assembly 2000 -> 2400 via shared builder passing previousSpec
  const widened = engine.buildParametricFurnitureAssembly(
    { ...cfg, totalLengthMm: 2400 },
    spec,
  );
  const shAfter = widened.spec.parts.find(p => p.partId === 'part-shelf-sh-1');
  assert.ok(shAfter);
  assert.equal(shAfter.partId, 'part-shelf-sh-1');
  assert.equal(shAfter.finish, 'WALNUT_CUSTOM');
  assert.equal(shAfter.faces.FRONT.surface.machiningOperations[0].id, 'custom-shelf-groove');
  assert.ok(shAfter.dimsMm.widthMm > targetShelf.dimsMm.widthMm);

  // Round-trip save/reload via JSON
  const reloadedSpec = JSON.parse(JSON.stringify(widened.spec));
  const regen1 = engine.buildParametricFurnitureAssembly({ ...cfg, totalLengthMm: 2400 }, reloadedSpec);
  const regen2 = engine.buildParametricFurnitureAssembly({ ...cfg, totalLengthMm: 2400 }, regen1.spec);
  assert.equal(regen1.spec.parts.length, regen2.spec.parts.length);

  // Compile both to verify zero op duplication
  const plan1 = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' }, rows: [{ studioRowId: 'r1', kind: 'PARAMETRIC_ASSEMBLY', quantity: 1, spec: regen1.spec }] },
    { orderId: 'ORD-T20-1' },
  );
  const plan2 = engine.compileStudioDraftToOrderPlan(
    { draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' }, rows: [{ studioRowId: 'r1', kind: 'PARAMETRIC_ASSEMBLY', quantity: 1, spec: regen2.spec }] },
    { orderId: 'ORD-T20-2' },
  );
  assert.equal(plan1.bomItems.length, plan2.bomItems.length);

  // Removing the customized shelf reports PART_OVERRIDE_CONFLICT
  const conflictRes = engine.buildParametricFurnitureAssembly(
    { ...cfg, totalLengthMm: 2400, shelves: cfg.shelves.filter(s => s.id !== 'sh-1') },
    regen2.spec,
  );
  assert.ok(conflictRes.spec.overrideConflicts.some(c => c.partId === 'part-shelf-sh-1'));
});

test('KS01-KS14: All 14 built-in samples compile cleanly and produce deterministic SVG previews', () => {
  const std = makeCalibratedStandards();
  for (const sample of engine.KARDO_BUILT_IN_SAMPLES) {
    const row = sample.buildRow();
    const plan = engine.compileStudioDraftToOrderPlan(
      {
        draftVersion: 2,
        workshopStandards: std,
        projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
        rows: [row],
      },
      { orderId: `ORD-${sample.code}` },
    );
    assert.notEqual(plan.dfm.status, 'BLOCKED', `${sample.code} must not be BLOCKED: ${JSON.stringify(plan.dfm.issues)}`);
    const svg = engine.generateSampleSvgPreview(sample.code);
    assert.ok(svg.includes(`data-sample-code="${sample.code}"`));
  }
});

test('R2 & R3 Engine Guards: schema version, material NEEDS_MAPPING, thickness check, cycles, locks, collisions, duplication, layer hide', () => {
  // Unknown schema version returns UNSUPPORTED_SCHEMA_VERSION without throwing
  const futurePayload = { draftVersion: 99, rows: [] };
  const verRes = engine.parseStudioDraftSafe(futurePayload);
  assert.equal(verRes.ok, false);
  assert.equal(verRes.issues[0].code, 'UNSUPPORTED_SCHEMA_VERSION');
  assert.equal(futurePayload.draftVersion, 99);

  // Unknown material ID is NEVER coerced to raw_mdf_16
  const unknownMat = engine.resolveMaterialReference('custom_alien_board_19');
  assert.equal(unknownMat.materialId, 'custom_alien_board_19');
  assert.equal(unknownMat.mappingStatus, 'NEEDS_MAPPING');
  assert.equal(unknownMat.profile, null);

  // Incompatible thickness emits INCOMPATIBLE_MATERIAL_THICKNESS
  const raw16 = engine.resolveMaterialReference('raw_mdf_16');
  const thickIssue = engine.validateMaterialThickness(raw16.profile, 32, { partId: 'p1' });
  assert.ok(thickIssue);
  assert.equal(thickIssue.code, 'INCOMPATIBLE_MATERIAL_THICKNESS');

  // Constraint cycle detection names both parts; lock conflict blocks locked part mutation
  const cycleSpec = engine.createCarcassAssemblySpec({ lengthMm: 1000, depthMm: 400, heightMm: 800, shelfCount: 2 });
  cycleSpec.constraints.push(
    { constraintId: 'cyc-1', kind: 'EDGE_OFFSET', targetPartId: 'part-shelf-1', targetVar: 'yMm', referencePartId: 'part-shelf-2', axis: 'Y', valueMm: 10, enabled: true },
  );
  const cycleSolved = engine.solveParametricAssembly(cycleSpec);
  assert.equal(cycleSolved.status, 'BLOCKED');
  assert.ok(cycleSolved.issues.some(i => i.code === 'CONSTRAINT_CYCLE'));

  // Lock conflict
  const lockSpec = engine.createCarcassAssemblySpec({ lengthMm: 1000, depthMm: 400, heightMm: 800, shelfCount: 1 });
  lockSpec.parts.find(p => p.partId === 'part-shelf-1').locked = true;
  lockSpec.constraints.push({
    constraintId: 'c-move-locked',
    kind: 'FIXED_DIM',
    targetPartId: 'part-shelf-1',
    targetVar: 'yMm',
    valueMm: 500,
    enabled: true,
  });
  const lockSolved = engine.solveParametricAssembly(lockSpec);
  assert.equal(lockSolved.status, 'BLOCKED');
  assert.ok(lockSolved.issues.some(i => i.code === 'LOCK_CONFLICT'));

  // Assembly duplication remaps all IDs without cross-linking
  const dup = engine.duplicateParametricAssembly(lockSpec, 'copy1');
  assert.notEqual(dup.spec.parts[0].partId, lockSpec.parts[0].partId);
  assert.ok(dup.spec.joints.every(j => Object.values(dup.idMap.parts).includes(j.partAId)));

  // E04: hiddenInScene keeps BOM, area, and nesting identical
  const ks10 = engine.buildKardoSampleRow('KS10', 'ks10-hide');
  const ks10Hidden = structuredClone(ks10);
  ks10Hidden.spec.parts[0].visibilityFlags.hiddenInScene = true;
  const std = makeCalibratedStandards();
  const visPlan = engine.compileStudioDraftToOrderPlan({ draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' }, rows: [ks10] }, { orderId: 'ORD-VIS' });
  const hidPlan = engine.compileStudioDraftToOrderPlan({ draftVersion: 2, workshopStandards: std, projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' }, rows: [ks10Hidden] }, { orderId: 'ORD-HID' });
  assert.equal(visPlan.nestingParts.length, hidPlan.nestingParts.length);
  assert.equal(engine.computeBomTotalRawSheetAreaSqM(visPlan.bomItems), engine.computeBomTotalRawSheetAreaSqM(hidPlan.bomItems));

  // E06: Blind depth >= thickness and self-intersecting polygon are BLOCKED
  const badPoly = engine.solveFaceFeatures({
    panelWidthMm: 500,
    panelHeightMm: 500,
    panelThicknessMm: 18,
    features: [
      { id: 'poly-x', kind: 'CUSTOM_POLYGON', vertices: [{ xMm: 50, yMm: 50 }, { xMm: 200, yMm: 200 }, { xMm: 200, yMm: 50 }, { xMm: 50, yMm: 200 }], through: false, depthMm: 20 },
    ],
  });
  assert.equal(badPoly.status, 'BLOCKED');
  assert.ok(badPoly.issues.some(i => i.code === 'POLYGON_SELF_INTERSECTION'));
  assert.ok(badPoly.issues.some(i => i.code === 'BLIND_DEPTH_EXCEEDS_THICKNESS'));
});

test('G-M1-01: checkCncExporterSupport wires into FLAT_PANEL, COLUMN, COMPOSITE_PROJECT, and PARAMETRIC_ASSEMBLY compilation', () => {
  const std = makeCalibratedStandards();
  const baseDefaults = { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' };

  // 1. FLAT_PANEL with unsupported CNC op -> BLOCKED UNSUPPORTED_EXPORTER_OPERATION (never silently dropped)
  const flatBad = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: baseDefaults,
      rows: [
        {
          studioRowId: 'flat-unsup',
          kind: 'FLAT_PANEL',
          quantity: 1,
          spec: {
            widthMm: 500,
            heightMm: 700,
            thicknessMm: 18,
            cncOps: [{ type: 'CUSTOM_LASER_ETCH', depthMm: 1 }],
          },
        },
      ],
    },
    { orderId: 'ORD-M1-CNC-FLAT' },
  );
  assert.equal(flatBad.dfm.status, 'BLOCKED');
  assert.ok(flatBad.dfm.issues.some(i => i.code === 'UNSUPPORTED_EXPORTER_OPERATION'));
  assert.equal(flatBad.rows[0].dfmStatus, 'BLOCKED');
  assert.ok(flatBad.rows[0].dfmIssues.some(i => i.code === 'UNSUPPORTED_EXPORTER_OPERATION'));

  // 2. PARAMETRIC_ASSEMBLY part with unsupported CNC op -> BLOCKED UNSUPPORTED_EXPORTER_OPERATION
  const ks10 = engine.buildKardoSampleRow('KS10', 'asm-unsup');
  ks10.spec.parts[0].faces.FRONT = {
    faceId: 'asm-front-unsup',
    cncOps: [{ type: 'PLASMA_BEVEL' }],
  };
  const asmBad = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: baseDefaults,
      rows: [ks10],
    },
    { orderId: 'ORD-M1-CNC-ASM' },
  );
  assert.equal(asmBad.dfm.status, 'BLOCKED');
  assert.ok(asmBad.dfm.issues.some(i => i.code === 'UNSUPPORTED_EXPORTER_OPERATION'));

  // 3. Custom workshopStandards.supportedCncExportOps blocks ops outside the whitelist across COLUMN & COMPOSITE_PROJECT
  const restrictedStd = makeCalibratedStandards({
    supportedCncExportOps: ['DOOR_FRAME_POCKET'],
  });
  const ks08 = engine.buildKardoSampleRow('KS08', 'col-restricted');
  const colRestricted = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: restrictedStd,
      projectDefaults: baseDefaults,
      rows: [ks08],
    },
    { orderId: 'ORD-M1-CNC-COL' },
  );
  assert.equal(colRestricted.dfm.status, 'BLOCKED');
  assert.ok(colRestricted.dfm.issues.some(i => i.code === 'UNSUPPORTED_EXPORTER_OPERATION'));

  const compRestricted = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: restrictedStd,
      projectDefaults: baseDefaults,
      rows: [
        {
          studioRowId: 'comp-restricted',
          kind: 'COMPOSITE_PROJECT',
          quantity: 1,
          spec: {
            subItems: [
              {
                subItemId: 'sub-fluted',
                kind: 'FLAT_PANEL',
                transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
                spec: engine.buildKardoSampleRow('KS04', 'sub-ks04').spec,
              },
            ],
          },
        },
      ],
    },
    { orderId: 'ORD-M1-CNC-COMP' },
  );
  assert.equal(compRestricted.dfm.status, 'BLOCKED');
  assert.ok(compRestricted.dfm.issues.some(i => i.code === 'UNSUPPORTED_EXPORTER_OPERATION'));

  // 4. Snapshot v3 backward compatibility with & without supportedCncExportOps
  const ks04 = engine.buildKardoSampleRow('KS04', 'ks04-snap');
  const okPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards({ supportedCncExportOps: ['FLUTED_GROOVES'] }),
      projectDefaults: baseDefaults,
      rows: [ks04],
    },
    { orderId: 'ORD-M1-SNAP-CNC' },
  );
  assert.notEqual(okPlan.dfm.status, 'BLOCKED');
  const snap = engine.createOrderSnapshot(okPlan.orderId, {
    workshopStandardsSnapshot: okPlan.workshopStandards,
    approvedPartsSnapshot: okPlan.approvedPartsSnapshot,
    manufacturingSnapshot: okPlan.manufacturingSnapshot,
  });
  const parsedSnap = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.deepEqual(parsedSnap.snapshot.workshopStandardsSnapshot.supportedCncExportOps, ['FLUTED_GROOVES']);
});

test('G-M1-02: generateSampleSvgPreview produces deterministic real internal geometry (>1 primitive) for all KS01-KS14', () => {
  const svgs = [];
  for (const sample of engine.KARDO_BUILT_IN_SAMPLES) {
    const svg = engine.generateSampleSvgPreview(sample.code);
    const svgRepeat = engine.generateSampleSvgPreview(sample.code);
    assert.equal(svg, svgRepeat, `${sample.code} SVG must be deterministic`);
    assert.ok(svg.includes('viewBox="0 0 120 120"'), `${sample.code} must use 120x120 viewBox`);
    assert.ok(svg.includes(`data-sample-code="${sample.code}"`), `${sample.code} must expose data-sample-code`);

    const primitives = svg.match(/<(rect|path|circle|line)\b/g) ?? [];
    assert.ok(primitives.length > 1, `${sample.code} must render >1 real geometry primitive, got ${primitives.length}`);
    svgs.push(svg);
  }

  // All built-in sample SVG previews are distinct
  assert.equal(new Set(svgs).size, engine.KARDO_BUILT_IN_SAMPLES.length);

  // Specific sample geometry checks
  const ks03 = engine.generateSampleSvgPreview('KS03');
  assert.ok((ks03.match(/<rect\b/g) ?? []).length >= 3, 'KS03 window opening + glass infill rects');

  const ks04 = engine.generateSampleSvgPreview('KS04');
  assert.ok((ks04.match(/<line\b/g) ?? []).length >= 28, 'KS04 must render 28 vertical flutes');

  const ks06 = engine.generateSampleSvgPreview('KS06');
  assert.ok(ks06.includes('<path ') && ks06.includes(' A '), 'KS06 must render filleted top-corner arc contour');

  const ks07 = engine.generateSampleSvgPreview('KS07');
  assert.ok(ks07.includes('<circle '), 'KS07 must render circular pipe hole');

  const ks12 = engine.generateSampleSvgPreview('KS12');
  assert.ok(ks12.includes('<path '), 'KS12 must render curved arch fascia/wall paths');
});

test('G-M1-03: compileStudioDraftIncremental matches compileStudioDraftToOrderPlan on 100 rows and is faster on single-row edits', () => {
  const std = makeCalibratedStandards();
  const baseDefaults = { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' };
  const rows = [];
  for (let i = 0; i < 100; i++) {
    const id = `row-${String(i).padStart(3, '0')}`;
    if (i % 10 === 0) {
      rows.push({ ...engine.buildKardoSampleRow('KS10', id), rowOrder: i });
    } else if (i % 5 === 0) {
      rows.push({ ...engine.buildKardoSampleRow('KS02', id), rowOrder: i });
    } else {
      rows.push({ ...engine.buildKardoSampleRow('KS01', id), rowOrder: i });
    }
  }
  const draft1 = {
    draftVersion: 2,
    workshopStandards: std,
    projectDefaults: baseDefaults,
    rows,
  };

  const cache = engine.createIncrementalCompileCache('ORD-M1-PERF');
  const warm = engine.compileStudioDraftIncremental(draft1, { orderId: 'ORD-M1-PERF' }, cache);
  assert.equal(warm.recomputedRowIds.length, 100);
  assert.equal(warm.reusedRowIds.length, 0);

  // Edit only row 42
  const editedRows = rows.map((r, idx) =>
    idx === 42
      ? { ...r, spec: { ...r.spec, widthMm: 555 } }
      : r,
  );
  const draft2 = {
    ...draft1,
    rows: editedRows,
  };

  const t0Inc = performance.now();
  const incRes = engine.compileStudioDraftIncremental(draft2, { orderId: 'ORD-M1-PERF' }, cache);
  const incMs = performance.now() - t0Inc;

  const t0Full = performance.now();
  const fullPlan = engine.compileStudioDraftToOrderPlan(draft2, { orderId: 'ORD-M1-PERF' });
  const fullMs = performance.now() - t0Full;

  assert.deepEqual(incRes.recomputedRowIds, ['row-042']);
  assert.equal(incRes.reusedRowIds.length, 99);
  assert.deepEqual(incRes.plan.dfm, fullPlan.dfm);
  assert.deepEqual(incRes.plan.rows, fullPlan.rows);
  assert.deepEqual(incRes.plan.bomItems, fullPlan.bomItems);
  assert.deepEqual(incRes.plan.nestingParts, fullPlan.nestingParts);
  assert.deepEqual(incRes.plan.cutlist, fullPlan.cutlist);
  assert.deepEqual(incRes.plan.bomSummary, fullPlan.bomSummary);
  assert.ok(
    incMs < fullMs,
    `Expected incremental compile (${incMs.toFixed(2)}ms) to be faster than full compile (${fullMs.toFixed(2)}ms)`,
  );

  // Changing supportedCncExportOps invalidates affected rows cleanly
  const restrictedDraft = {
    ...draft2,
    workshopStandards: makeCalibratedStandards({ supportedCncExportOps: ['DOOR_FRAME_POCKET'] }),
  };
  const restrictedInc = engine.compileStudioDraftIncremental(restrictedDraft, { orderId: 'ORD-M1-PERF' }, cache);
  const restrictedFull = engine.compileStudioDraftToOrderPlan(restrictedDraft, { orderId: 'ORD-M1-PERF' });
  assert.deepEqual(restrictedInc.plan.dfm, restrictedFull.dfm);
});

test('Gate 2 Regression 1: compileStudioDraftIncremental invalidates vacuum-bed checks when workshopStandards.vacuumBedLimits changes', () => {
  const vacRow = {
    studioRowId: 'vac-inc-1',
    kind: 'FLAT_PANEL',
    quantity: 1,
    spec: {
      widthMm: 1190,
      heightMm: 2390,
      thicknessMm: 18,
      materialId: 'mdf_18_standard',
      routeProfile: 'PVC_MEMBRANE',
      pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
    },
  };
  const nonVacRow = engine.buildKardoSampleRow('KS08', 'col-unrelated');

  const stdSmallVac = makeCalibratedStandards({
    vacuumBedLimits: {
      vac_main: { widthMm: 1100, heightMm: 2200, oversizePerSideMm: 5, allowRotation: false, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    vacuumOversizePerSideMm: 5,
    vacuumAllowRotation: false,
  });
  const stdLargeVac = makeCalibratedStandards({
    vacuumBedLimits: {
      vac_main: { widthMm: 1200, heightMm: 2400, oversizePerSideMm: 5, allowRotation: false, verificationStatus: 'WORKSHOP_VERIFIED' },
    },
    vacuumOversizePerSideMm: 5,
    vacuumAllowRotation: false,
  });

  const baseDraft = {
    draftVersion: 2,
    workshopStandards: stdSmallVac,
    projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
    rows: [vacRow, nonVacRow],
  };

  const cache = engine.createIncrementalCompileCache('ORD-G2-VAC');
  const first = engine.compileStudioDraftIncremental(baseDraft, { orderId: 'ORD-G2-VAC' }, cache);
  assert.equal(first.plan.dfm.status, 'BLOCKED');
  assert.ok(first.plan.dfm.issues.some(i => i.code === 'EXCEEDS_VACUUM_BED_LIMIT'));

  // Enlarge vacuumBedLimits -> FLAT_PANEL row MUST be recomputed and become OK, while COLUMN row stays reused
  const enlarged = engine.compileStudioDraftIncremental(
    { ...baseDraft, workshopStandards: stdLargeVac },
    { orderId: 'ORD-G2-VAC' },
    cache,
  );
  assert.ok(enlarged.recomputedRowIds.includes('vac-inc-1'));
  assert.ok(enlarged.reusedRowIds.includes('col-unrelated'));
  assert.equal(enlarged.plan.dfm.issues.some(i => i.code === 'EXCEEDS_VACUUM_BED_LIMIT'), false);
  assert.notEqual(enlarged.plan.dfm.status, 'BLOCKED');
});

test('Gate 2 Regression 2: projectSettings selectedSheetId, selectedCncToolId, concealedParts, and KS11 COFFEE_BAR wall-thickness propagation preserve manual overrides', () => {
  const std = makeCalibratedStandards({
    sheetLimits: {
      default: { widthMm: 3660, heightMm: 1830, bendable: true, bendDirection: 'BOTH', allowedGrain: 'ANY', verificationStatus: 'WORKSHOP_VERIFIED' },
      small_sheet: { widthMm: 1000, heightMm: 1000, bendable: true, bendDirection: 'BOTH', allowedGrain: 'ANY', verificationStatus: 'WORKSHOP_VERIFIED' },
    },
  });

  // 1. projectSettings.selectedSheetId & selectedCncToolId apply to FLAT_PANEL when not overridden at part level
  const holeDoor = {
    studioRowId: 'ps-door-1',
    kind: 'FLAT_PANEL',
    quantity: 1,
    spec: {
      widthMm: 1200,
      heightMm: 600,
      thicknessMm: 18,
      materialId: 'mdf_18_standard',
      surface: {
        faceFeatures: [
          { id: 'small-hole', kind: 'CIRCULAR_HOLE', refEdgeX: 'LEFT', refEdgeY: 'BOTTOM', xMm: 150, yMm: 150, diameterMm: 10, face: 'FRONT', through: true },
        ],
      },
    },
  };
  const psBlockedPlan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      projectSettings: {
        selectedSheetId: 'small_sheet',
        selectedCncToolId: 'TOOL_CNC_12MM',
      },
      rows: [holeDoor],
    },
    { orderId: 'ORD-G2-PS-1' },
  );
  assert.equal(psBlockedPlan.dfm.status, 'BLOCKED');
  assert.ok(psBlockedPlan.dfm.issues.some(i => i.code === 'EXCEEDS_SHEET_LIMIT'));
  assert.ok(psBlockedPlan.dfm.issues.some(i => i.code === 'TOOL_RADIUS_INFEASIBLE'));

  // 2. KS11 COFFEE_BAR: concealedParts + leftWallThicknessMm=32 propagate to dependent spans while preserving manual overrides
  const ks11 = engine.buildKardoSampleRow('KS11', 'ks11-g2');
  // Add explicit manual widthMm override on shelf-sh-3 and materialId/thickness override on drawer-1-bottom
  const sh3 = ks11.spec.parts.find(p => p.partId === 'part-shelf-sh-3');
  sh3.dimsMm.widthMm = 888;
  sh3.overrides = {
    widthMm: { value: 888, provenance: 'override', isOverridden: true },
  };
  const dr1Bot = ks11.spec.parts.find(p => p.partId === 'part-zone-z-right-drawer-1-bottom');
  dr1Bot.overrides = {
    materialId: { value: 'hdf_8mm', provenance: 'override', isOverridden: true },
    thicknessMm: { value: 8, provenance: 'override', isOverridden: true },
  };

  const ks11Plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: std,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      projectSettings: {
        leftWallThicknessMm: 32,
        concealedParts: {
          materialId: 'sub_mdf_16',
          materialType: 'زیرسازی ام‌دی‌اف ۱۶ میل',
          thicknessMm: 16,
        },
      },
      rows: [ks11],
    },
    { orderId: 'ORD-G2-KS11' },
  );
  assert.notEqual(ks11Plan.dfm.status, 'BLOCKED', `Unexpected BLOCKED: ${JSON.stringify(ks11Plan.dfm.issues)}`);

  const bomByKey = new Map(ks11Plan.bomItems.map(b => [b.partKey, b]));
  assert.equal(bomByKey.get('side-left').thicknessMm, 32);
  assert.equal(bomByKey.get('side-right').thicknessMm, 18);
  // Inner width 2000 - 32 - 18 = 1950 (was 1964)
  approx(bomByKey.get('top-panel').finishedDims.widthMm, 1950);
  approx(bomByKey.get('bottom-panel').finishedDims.widthMm, 1950);
  approx(bomByKey.get('back-panel-lower').finishedDims.widthMm, 1950);
  approx(bomByKey.get('back-panel-upper').finishedDims.widthMm, 1950);
  // Zone-bound un-overridden shelf sh-1 shrinks from 982 to 975 (1950 / 2)
  approx(bomByKey.get('shelf-sh-1').finishedDims.widthMm, 975);
  // Manually overridden shelf sh-3 keeps 888
  approx(bomByKey.get('shelf-sh-3').finishedDims.widthMm, 888);
  // Zone-bound drawer-2-bottom (not overridden) inherits concealedParts (sub_mdf_16, 16mm) and shrinks width to (975 - 26) - 20 = 929
  const dr2Bot = bomByKey.get('zone-z-right-drawer-2-bottom');
  assert.equal(dr2Bot.materialId, 'sub_mdf_16');
  assert.equal(dr2Bot.thicknessMm, 16);
  approx(dr2Bot.finishedDims.widthMm, 929);
  // Manually overridden drawer-1-bottom preserves hdf_8mm & 8mm while still adapting width to 929
  const dr1BotBom = bomByKey.get('zone-z-right-drawer-1-bottom');
  assert.equal(dr1BotBom.materialId, 'hdf_8mm');
  assert.equal(dr1BotBom.thicknessMm, 8);
  approx(dr1BotBom.finishedDims.widthMm, 929);

  // Side-left center X shifts from -991 to -984 (-1000 + 32/2)
  const solvedSideLeft = ks11Plan.rows[0].parametricAssembly.parts.find(p => p.partId === 'part-side-left');
  approx(solvedSideLeft.localTransformMm.xMm, -984);
});
