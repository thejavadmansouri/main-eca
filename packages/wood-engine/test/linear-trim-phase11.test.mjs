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
      verifiedBy: 'qa-phase11',
      verifiedAt: '2026-12-16T10:00:00Z',
    };
  }
  return {
    ...base,
    sheetLimits: {
      default: {
        widthMm: 3660,
        heightMm: 1830,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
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
    calibration: { standards: cal },
    ...extra,
  };
}

// ============================================================================
// 1–6: Shared Doubling Subsystem (NONE, FULL_LAMINATION 2/3-layer, EDGE_STRIP, MITER_FOLD, Web DFM)
// ============================================================================

test('01. Doubling NONE returns single cuttable layer with exact finished/raw dims and no glue', () => {
  const res = engine.solveDoubling({
    partId: 'p-none',
    baseLabel: 'بدنه ساده',
    lengthMm: 2400,
    widthMm: 100,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16_face',
    faceMaterialType: 'MDF روکش‌دار',
  });
  assert.equal(res.status, 'OK');
  assert.equal(res.mode, 'NONE');
  assert.equal(res.effectiveThicknessMm, 16);
  assert.equal(res.requiresLaminationGlue, false);
  assert.equal(res.layers.length, 1);
  assert.equal(res.layers[0].rawCutLengthMm, 2400);
  assert.equal(res.layers[0].rawCutWidthMm, 100);
  assert.equal(res.layers[0].layerRole, 'VISIBLE_FACADE');
});

test('02. Doubling FULL_LAMINATION 2-layer (16+16=32mm) adds trim oversize & uses separate concealed core material', () => {
  const res = engine.solveDoubling({
    partId: 'p-lam2',
    baseLabel: 'روتاجی دوبل',
    lengthMm: 2000,
    widthMm: 60,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16_face',
    faceMaterialType: 'MDF نما',
    concealedMaterialId: 'mdf_16_raw',
    concealedMaterialType: 'MDF خام',
    doubling: {
      mode: 'FULL_LAMINATION',
      layerCount: 2,
      backLayerThicknessMm: 16,
      laminationTrimOversizeMm: 8,
    },
  });
  assert.equal(res.status, 'OK');
  assert.equal(res.effectiveThicknessMm, 32);
  assert.equal(res.requiresLaminationGlue, true);
  assert.equal(res.layers.length, 2);
  assert.equal(res.layers[0].layerRole, 'VISIBLE_FACADE');
  assert.equal(res.layers[0].rawCutLengthMm, 2016);
  assert.equal(res.layers[0].rawCutWidthMm, 76);
  assert.equal(res.layers[1].layerRole, 'LAMINATION_CORE');
  assert.equal(res.layers[1].materialId, 'mdf_16_raw');
  assert.equal(res.layers[1].rawCutLengthMm, 2016);
  assert.equal(res.layers[1].rawCutWidthMm, 76);
});

test('03. Doubling FULL_LAMINATION 3-layer (16+16+16=48mm) emits 1 face + 2 core layers', () => {
  const res = engine.solveDoubling({
    partId: 'p-lam3',
    baseLabel: 'تاج ضخیم',
    lengthMm: 1800,
    widthMm: 120,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16_face',
    faceMaterialType: 'MDF نما',
    doubling: {
      mode: 'FULL_LAMINATION',
      layerCount: 3,
      backLayerMaterialId: 'mdf_raw_core',
      laminationTrimOversizeMm: 5,
    },
  });
  assert.equal(res.effectiveThicknessMm, 48);
  assert.equal(res.layers.length, 3);
  assert.equal(res.layers.filter(l => l.layerRole === 'LAMINATION_CORE').length, 2);
  assert.equal(res.layers[2].materialId, 'mdf_raw_core');
});

test('04. Doubling EDGE_STRIP produces face + strip layers and warns if stripWidth >= span', () => {
  const okRes = engine.solveDoubling({
    partId: 'p-edge-ok',
    baseLabel: 'پاخور',
    lengthMm: 2400,
    widthMm: 100,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16_face',
    faceMaterialType: 'MDF نما',
    doubling: {
      mode: 'EDGE_STRIP',
      edgeStripWidthMm: 40,
      edgeStripEdges: ['BOTTOM'],
    },
  });
  assert.equal(okRes.status, 'OK');
  assert.equal(okRes.effectiveThicknessMm, 32);
  assert.equal(okRes.layers.length, 2);
  assert.equal(okRes.layers[1].finishedWidthMm, 40);
  assert.equal(okRes.layers[1].layerRole, 'HIDDEN_SUBSTRUCTURE');

  const warnRes = engine.solveDoubling({
    partId: 'p-edge-warn',
    baseLabel: 'زیرچراغی باریک',
    lengthMm: 2400,
    widthMm: 45,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16_face',
    faceMaterialType: 'MDF نما',
    doubling: {
      mode: 'EDGE_STRIP',
      edgeStripWidthMm: 50,
      edgeStripEdges: ['BOTTOM'],
    },
  });
  assert.equal(warnRes.status, 'WARNING');
  assert.ok(warnRes.issues.some(i => i.code === 'DOUBLING_EDGE_STRIP_EXCEEDS_WIDTH'));
});

test('05. Doubling MITER_FOLD marks both face and return strips with hasMiter45', () => {
  const res = engine.solveDoubling({
    partId: 'p-miter',
    baseLabel: 'پیشانی جعبه‌ای',
    lengthMm: 2200,
    widthMm: 110,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16_face',
    faceMaterialType: 'MDF رنگ',
    doubling: {
      mode: 'MITER_FOLD',
      miterReturnDepthMm: 36,
    },
  });
  assert.equal(res.status, 'OK');
  assert.equal(res.effectiveThicknessMm, 36);
  assert.equal(res.layers.length, 2);
  assert.equal(res.layers[0].hasMiter45, true);
  assert.equal(res.layers[1].hasMiter45, true);
  assert.equal(res.layers[1].finishedWidthMm, 36);
});

test('06. Doubling remaining-web DFM enforces OK vs REMAINING_WEB_BELOW_MIN vs REMAINING_WEB_EXHAUSTED', () => {
  const ok = engine.solveDoubling({
    partId: 'web-ok',
    baseLabel: 'تاج',
    lengthMm: 1000,
    widthMm: 100,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16',
    faceMaterialType: 'MDF',
    toolDepthMm: 10,
    minRemainingWebMm: 4,
  });
  assert.equal(ok.status, 'OK');
  assert.equal(ok.remainingWebMm, 6);

  const belowMin = engine.solveDoubling({
    partId: 'web-low',
    baseLabel: 'تاج',
    lengthMm: 1000,
    widthMm: 100,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16',
    faceMaterialType: 'MDF',
    toolDepthMm: 14,
    minRemainingWebMm: 4,
  });
  assert.equal(belowMin.status, 'BLOCKED');
  assert.ok(belowMin.issues.some(i => i.code === 'REMAINING_WEB_BELOW_MIN'));

  const exhausted = engine.solveDoubling({
    partId: 'web-zero',
    baseLabel: 'تاج',
    lengthMm: 1000,
    widthMm: 100,
    faceThicknessMm: 16,
    faceMaterialId: 'mdf_16',
    faceMaterialType: 'MDF',
    toolDepthMm: 16,
    minRemainingWebMm: 4,
  });
  assert.equal(exhausted.status, 'BLOCKED');
  assert.ok(exhausted.issues.some(i => i.code === 'REMAINING_WEB_EXHAUSTED'));
});

// ============================================================================
// 7–12: Crown T21, T22a/T22b heightBasis, Under-Crown & Setback DFM
// ============================================================================

test('07. T21: 15m x 100mm THREE_STEP crown without topCap/backer on 2400mm cap -> 6x2400 + 1x600 & exact sheet area', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 15000,
      preferredStickLengthMm: 2400,
      stickPolicy: 'MIN_STICKS_EXACT_REMAINDER',
      mainBody: {
        heightBasis: 'MAIN_BODY',
        heightMm: 100,
        thicknessMm: 16,
        profile: 'THREE_STEP',
        profileDepthMm: 9,
      },
      topCap: { mode: 'NONE' },
      backer: { mode: 'NONE' },
      underCrown: { mode: 'NONE' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.sticks.length, 7);
  assert.equal(solved.sticks.slice(0, 6).every(s => s.finishedLengthMm === 2400), true);
  assert.equal(solved.sticks[6].finishedLengthMm, 600);
  // 15000mm * 100mm = 1.5000 m^2
  approx(solved.summary.totalRawSheetAreaSqM, 1.5, 'Exact raw sheet area for 15m x 100mm crown');
  assert.ok(solved.sheetParts.every(sp => sp.cncOps.some(op => op.type === 'TRIM_PROFILE_PASS')));
});

test('08. T22a: Crown with DOUBLED_PROCESSED 32mm topCap + MITER_45 backer + -20mm setback under MAIN_BODY heightBasis', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 15000,
      preferredStickLengthMm: 2400,
      setbackFromUnitFrontMm: -20,
      mainBody: {
        heightBasis: 'MAIN_BODY',
        heightMm: 100,
        thicknessMm: 18,
        profile: 'THREE_STEP',
        profileDepthMm: 9,
      },
      topCap: {
        mode: 'DOUBLED_PROCESSED',
        thicknessMm: 16,
        depthMm: 60,
        overhangFrontMm: 22,
        profile: 'CLASSIC_BIT',
        doubling: {
          mode: 'FULL_LAMINATION',
          layerCount: 2,
          backLayerThicknessMm: 16,
          laminationTrimOversizeMm: 5,
        },
      },
      backer: {
        mode: 'MITER_45',
        widthMm: 45,
        thicknessMm: 16,
        visibleToFinish: false,
      },
      underCrown: { mode: 'NONE' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.bodyCutHeightMm, 100);
  assert.equal(solved.overallFaceHeightMm, 132);
  assert.equal(solved.topCapDoubling?.effectiveThicknessMm, 32);
  // Per stick: 1 body + 2 topCap lamination layers + 1 backer = 4 * 7 = 28 sheet parts
  assert.equal(solved.sheetParts.length, 28);
  assert.equal(solved.sheetParts.filter(p => p.subRole === 'BACKER' && p.hasMiter45).length, 7);
});

test('09. T22b: OVERALL_FACE heightBasis subtracts topCap (32mm) from bodyCutHeightMm (100 - 32 = 68mm)', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      mainBody: {
        heightBasis: 'OVERALL_FACE',
        heightMm: 100,
        thicknessMm: 16,
        profile: 'THREE_STEP',
        profileDepthMm: 9,
      },
      topCap: {
        mode: 'DOUBLED_PROCESSED',
        thicknessMm: 16,
        depthMm: 55,
        overhangFrontMm: 20,
        doubling: { mode: 'FULL_LAMINATION', layerCount: 2, backLayerThicknessMm: 16 },
      },
      backer: { mode: 'NONE' },
      underCrown: { mode: 'NONE' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.bodyCutHeightMm, 68);
  assert.equal(solved.overallFaceHeightMm, 100);
});

test('10. OVERALL_FACE height <= topCap + underCrown triggers TRIM_BODY_HEIGHT_NON_POSITIVE BLOCKED', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'RAW',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      mainBody: {
        heightBasis: 'OVERALL_FACE',
        heightMm: 40,
        thicknessMm: 16,
        profile: 'FLAT',
      },
      topCap: {
        mode: 'DOUBLED_PROCESSED',
        thicknessMm: 16,
        doubling: { mode: 'FULL_LAMINATION', layerCount: 2, backLayerThicknessMm: 16 },
      },
      underCrown: { mode: 'SEPARATE_STRIP', thicknessMm: 16, widthMm: 30 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'BLOCKED');
  assert.ok(solved.issues.some(i => i.code === 'TRIM_BODY_HEIGHT_NON_POSITIVE'));
});

test('11. Forward setback +20mm without underCrown emits TRIM_EXPOSED_UNDERSIDE WARNING', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      setbackFromUnitFrontMm: 20,
      mainBody: { heightBasis: 'MAIN_BODY', heightMm: 100, thicknessMm: 16, profile: 'TWO_STEP' },
      underCrown: { mode: 'NONE' },
      backer: { mode: 'GLUED_BACK', widthMm: 40, thicknessMm: 16 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'WARNING');
  assert.ok(solved.issues.some(i => i.code === 'TRIM_EXPOSED_UNDERSIDE'));
});

test('12. Enabling underCrown SEPARATE_STRIP or COMBINED_L_BACKER clears underside warning & adjusts overallFaceHeightMm', () => {
  const sep = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      setbackFromUnitFrontMm: 20,
      mainBody: { heightBasis: 'MAIN_BODY', heightMm: 100, thicknessMm: 16, profile: 'TWO_STEP' },
      underCrown: { mode: 'SEPARATE_STRIP', widthMm: 40, thicknessMm: 16, visibleToFinish: true },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(sep.status, 'OK');
  assert.equal(sep.overallFaceHeightMm, 116);
  assert.ok(sep.sheetParts.some(p => p.subRole === 'UNDER_CROWN'));

  const comb = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      setbackFromUnitFrontMm: 25,
      mainBody: { heightBasis: 'MAIN_BODY', heightMm: 100, thicknessMm: 16, profile: 'TWO_STEP' },
      underCrown: { mode: 'COMBINED_L_BACKER', widthMm: 65, thicknessMm: 16, visibleToFinish: true },
      backer: { mode: 'GLUED_UNDER', widthMm: 65, thicknessMm: 16 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(comb.status, 'OK');
  assert.equal(comb.overallFaceHeightMm, 116);
  // COMBINED_L_BACKER merges backer into the single underCrown strip (no separate BACKER emitted)
  assert.equal(comb.sheetParts.filter(p => p.subRole === 'BACKER').length, 0);
  assert.equal(comb.sheetParts.filter(p => p.subRole === 'UNDER_CROWN').length, 1);
});

// ============================================================================
// 13–15: Stick Partitioning Policies & Explicit Segments
// ============================================================================

test('13. EQUAL_STICKS splits ordered length into equal balanced sticks <= cap', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 5000,
      preferredStickLengthMm: 2400,
      stickPolicy: 'EQUAL_STICKS',
      mainBody: { heightMm: 100, thicknessMm: 16, profile: 'FLAT' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(solved.sticks.length, 3);
  approx(solved.sticks[0].finishedLengthMm, 1666.67, 'Equal stick 1 length');
  approx(solved.totalFinishedLengthMm, 5000, 'Equal sticks sum to 5000mm');
});

test('14. ROUND_UP_FULL_STICKS with cornerCount90 includes corner allowance and rounds up full sticks', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 4780,
      preferredStickLengthMm: 2400,
      stickPolicy: 'ROUND_UP_FULL_STICKS',
      cornerCount90: 2,
      cornerAllowanceMm: 25,
      mainBody: { heightMm: 100, thicknessMm: 16, profile: 'FLAT' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  // 4780 + 2*25 = 4830 -> ceil(4830/2400) = 3 full 2400mm sticks = 7200mm
  assert.equal(solved.sticks.length, 3);
  assert.ok(solved.sticks.every(s => s.finishedLengthMm === 2400));
  assert.ok(solved.sticks.every(s => s.leftEnd === 'MITER_45_OUTER'));
  assert.equal(solved.totalFinishedLengthMm, 7200);
});

test('15. EXPLICIT_SEGMENTS splits segments > maxStickLengthMm and sets internal seam flags', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'EXPLICIT_SEGMENTS',
      preferredStickLengthMm: 2400,
      segments: [
        { id: 'seg-1', label: 'دیوار بلند', lengthMm: 3000, leftEnd: 'MITER_45_OUTER', rightEnd: 'SQUARE_90' },
        { id: 'seg-2', label: 'دیوار کوتاه', lengthMm: 950, leftEnd: 'SQUARE_90', rightEnd: 'MITER_45_OUTER' },
      ],
      mainBody: { heightMm: 100, thicknessMm: 16, profile: 'FLAT' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(solved.sticks.length, 3);
  // First segment 3000 splits into 1500 + 1500 balanced with internal seam flags
  assert.equal(solved.sticks[0].finishedLengthMm, 1500);
  assert.equal(solved.sticks[0].isInternalSeamLeft, false);
  assert.equal(solved.sticks[0].isInternalSeamRight, true);
  assert.equal(solved.sticks[1].finishedLengthMm, 1500);
  assert.equal(solved.sticks[1].isInternalSeamLeft, true);
  assert.equal(solved.sticks[1].isInternalSeamRight, false);
  // Second segment stays single 950mm piece
  assert.equal(solved.sticks[2].finishedLengthMm, 950);
  assert.equal(solved.sticks[2].isInternalSeamLeft, false);
  assert.equal(solved.sticks[2].isInternalSeamRight, false);
});

// ============================================================================
// 16–20: T23 Coating Routes (PVC_MEMBRANE vs POLYURETHANE), 2D Section, T24 Plinth
// ============================================================================

test('16. T23a: PVC_MEMBRANE crown with topCap overhang emits TRIM_VACUUM_UNDERCUT_SPLIT and routes SEPARATE_BEFORE_COATING', () => {
  const standards = makeCalibratedStandards({
    vacuumBedLimits: { vac_1: { widthMm: 2400, heightMm: 1200, verificationStatus: 'WORKSHOP_VERIFIED' } },
  });
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'row-t23a',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            coatingMode: 'PVC_MEMBRANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 5000,
            mainBody: { heightMm: 100, thicknessMm: 16, profile: 'THREE_STEP', profileDepthMm: 9 },
            topCap: { mode: 'SEPARATE_GLUED', thicknessMm: 16, depthMm: 55, overhangFrontMm: 20, profile: 'BULLNOSE' },
          },
        },
      ],
    },
    { orderId: 'ORD-T23A' },
  );

  const cRow = plan.rows[0];
  assert.equal(cRow.linearTrim?.routeMode, 'SEPARATE_BEFORE_COATING');
  assert.equal(cRow.linearTrim?.maxStickLengthMm, 2390);
  assert.ok(plan.dfm.issues.some(i => i.code === 'TRIM_VACUUM_UNDERCUT_SPLIT'));

  const vacBody = cRow.bomItems.find(b => b.partKey === 'stick-1-body-face');
  assert.ok(vacBody);
  assert.ok(vacBody.route.stations.includes('VACUUM'));
  assert.equal(vacBody.route.stations.includes('PAINT'), false);

  const tooLongVac = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'PVC_MEMBRANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 5000,
      preferredStickLengthMm: 3000,
      mainBody: { heightMm: 100, thicknessMm: 16, profile: 'TWO_STEP' },
    },
    { workshopStandards: standards },
  );
  assert.equal(tooLongVac.status, 'BLOCKED');
  assert.ok(tooLongVac.issues.some(i => i.code === 'TRIM_STICK_EXCEEDS_VACUUM_BED'));
});

test('17. T23b: POLYURETHANE multi-part crown compiles ASSEMBLED_BEFORE_PAINT with GLUE -> ASSM -> SANDING -> PAINT', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'row-t23b',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 2400,
            mainBody: { heightMm: 100, thicknessMm: 16, profile: 'TWO_STEP', profileDepthMm: 6 },
            topCap: { mode: 'SEPARATE_GLUED', thicknessMm: 16, depthMm: 50, overhangFrontMm: 18, profile: 'CHAMFER_45' },
            backer: { mode: 'MITER_45', widthMm: 40, thicknessMm: 16, visibleToFinish: true },
          },
        },
      ],
    },
    { orderId: 'ORD-T23B' },
  );

  assert.equal(plan.dfm.status, 'OK');
  const cRow = plan.rows[0];
  assert.equal(cRow.linearTrim?.routeMode, 'ASSEMBLED_BEFORE_PAINT');
  const bodyBom = cRow.bomItems.find(b => b.partKey === 'stick-1-body-face');
  assert.ok(bodyBom);
  const st = bodyBom.route.stations;
  assert.ok(st.includes('GLUE') && st.includes('ASSM') && st.includes('SANDING') && st.includes('PAINT'));
  assert.ok(st.indexOf('ASSM') < st.indexOf('PAINT'));
  assert.equal(st.includes('VACUUM'), false);
});

test('18. buildTrimCrossSection2D emits closed 4+ point polygons and accurate overall bounds', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      setbackFromUnitFrontMm: -20,
      mainBody: { heightBasis: 'MAIN_BODY', heightMm: 100, thicknessMm: 16, profile: 'THREE_STEP' },
      topCap: { mode: 'SEPARATE_GLUED', thicknessMm: 16, depthMm: 50, overhangFrontMm: 18 },
      backer: { mode: 'GLUED_BACK', widthMm: 40, thicknessMm: 16 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  const sec = solved.crossSection2D;
  assert.equal(sec.parts.length, 3);
  assert.equal(sec.overallFaceHeightMm, 116);
  for (const part of sec.parts) {
    assert.ok(part.polygon.length >= 4, `${part.partKey} polygon should be closed with >= 4 vertices`);
    for (const pt of part.polygon) {
      assert.ok(Number.isFinite(pt.xMm) && Number.isFinite(pt.yMm));
    }
  }
});

test('19. T24a: Plinth with EDGE_STRIP doubling + recessed LIGHT_LINER emits CONSUMABLE and CNC_GROOVE', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'row-plinth-recessed',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'PLINTH',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 4800,
            preferredStickLengthMm: 2400,
            mainBody: {
              heightMm: 120,
              thicknessMm: 18,
              profile: 'FLAT',
              doubling: { mode: 'EDGE_STRIP', edgeStripWidthMm: 45, edgeStripEdges: ['TOP'] },
            },
            linerChannel: {
              enabled: true,
              mountMode: 'RECESSED',
              sectionKind: 'STRAIGHT',
              widthMm: 14,
              depthMm: 9,
              offsetMm: 20,
              seamContinuous: true,
            },
          },
        },
      ],
    },
    { orderId: 'ORD-T24A' },
  );

  assert.equal(plan.dfm.status, 'OK');
  const linerCons = plan.bomItems.find(b => b.bomKind === 'CONSUMABLE' && b.consumableMeta?.kind === 'LIGHT_LINER');
  assert.ok(linerCons);
  approx(linerCons.consumableMeta.linearMeters, 4.72, 'Liner linearMeters = 4.72m');

  const faceSheets = plan.bomItems.filter(b => b.bomKind === 'SHEET_PART' && b.materialRole === 'VISIBLE_FACADE');
  assert.equal(faceSheets.length, 2);
  assert.ok(faceSheets.every(f => f.cncOps.some(op => op.type === 'CNC_GROOVE')));
});

test('20. T24b: Plinth with surface liner + PVC_FOAM waterproof seal emits both CONSUMABLES with zero CNC groove ops', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'pvc_foam_16', thicknessMm: 16, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'row-plinth-surface',
          quantity: 2,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'PLINTH',
            coatingMode: 'RAW',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 2400,
            mainBody: { heightMm: 100, thicknessMm: 16, profile: 'FLAT' },
            linerChannel: {
              enabled: true,
              mountMode: 'SURFACE',
              sectionKind: 'STRAIGHT',
              widthMm: 14,
              depthMm: 8,
            },
            plinthWaterproofSeal: true,
          },
        },
      ],
    },
    { orderId: 'ORD-T24B' },
  );

  const liner = plan.bomItems.find(b => b.consumableMeta?.kind === 'LIGHT_LINER');
  const seal = plan.bomItems.find(b => b.consumableMeta?.kind === 'WATERPROOF_SEAL');
  assert.ok(liner && seal);
  approx(liner.consumableMeta.linearMeters, 4.64, '2 qty * 2.32m = 4.64m');
  approx(seal.consumableMeta.linearMeters, 4.8, '2 qty * 2.4m seal = 4.8m');

  const faceSheet = plan.bomItems.find(b => b.bomKind === 'SHEET_PART');
  assert.ok(faceSheet);
  assert.equal(faceSheet.cncOps.filter(op => op.type === 'CNC_GROOVE').length, 0);
});

// ============================================================================
// 21–23: Full OrderPlan Pipeline, Nesting/Area Exclusions, Snapshots, Incremental Cache, Duplicate & Schema
// ============================================================================

test('21. Full compileStudioDraftToOrderPlan excludes SUB_ASSEMBLY and CONSUMABLE from nestingParts & computeBomTotalRawSheetAreaSqM, and round-trips snapshot', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'trim-full',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          label: 'تاج و لاینر سفارش تست',
          spec: {
            schemaVersion: 1,
            trimCategory: 'PLINTH',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 2400,
            mainBody: { heightMm: 100, thicknessMm: 18, profile: 'FLAT' },
            linerChannel: { enabled: true, mountMode: 'RECESSED', widthMm: 14, depthMm: 8 },
            plinthWaterproofSeal: true,
          },
        },
      ],
    },
    { orderId: 'ORD-SNAP' },
  );

  assert.equal(plan.dfm.status, 'OK');
  // 1 SUB_ASSEMBLY + 1 SHEET_PART + 2 CONSUMABLES
  assert.equal(plan.bomItems.length, 4);
  assert.equal(plan.nestingParts.length, 1);
  // approvedPartsSnapshot includes SUB_ASSEMBLY + SHEET_PART, excludes CONSUMABLES
  assert.equal(plan.approvedPartsSnapshot.length, 2);
  assert.equal(plan.approvedPartsSnapshot.filter(p => p.kind === 'COMPONENT').length, 1);

  const area = engine.computeBomTotalRawSheetAreaSqM(plan.bomItems);
  approx(area, 0.24, 'Raw sheet area (2400x100mm) excludes SUB_ASSEMBLY and CONSUMABLE');

  const snapshot = engine.createOrderSnapshot(plan.orderId, {
    workshopStandardsSnapshot: plan.workshopStandards,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  const parsed = engine.readOrderSnapshot(JSON.stringify(snapshot));
  assert.equal(parsed.kind, 'APPROVED');
  assert.equal(parsed.snapshot.orderId, 'ORD-SNAP');
  assert.equal(parsed.snapshot.approvedPartsSnapshot.length, 2);
});

test('22. compileStudioDraftIncremental reuses cached unrelated rows and invalidates LINEAR_TRIM on spec or bed-limit change', () => {
  const cache = engine.createIncrementalCompileCache('ORD-INC');
  const baseDraft = {
    draftVersion: 2,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
    rows: [
      {
        studioRowId: 'trim-1',
        quantity: 1,
        kind: 'LINEAR_TRIM',
        spec: {
          schemaVersion: 1,
          trimCategory: 'CROWN',
          coatingMode: 'POLYURETHANE',
          lengthInputMode: 'TOTAL_METERS',
          totalLengthMm: 2400,
          mainBody: { heightMm: 100, thicknessMm: 16, profile: 'TWO_STEP', profileDepthMm: 6 },
        },
      },
      {
        studioRowId: 'panel-1',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 600,
          heightMm: 800,
          thicknessMm: 18,
        },
      },
    ],
  };

  const r1 = engine.compileStudioDraftIncremental(baseDraft, { orderId: 'ORD-INC' }, cache);
  assert.deepEqual(r1.recomputedRowIds.sort(), ['panel-1', 'trim-1']);

  const r2 = engine.compileStudioDraftIncremental(baseDraft, { orderId: 'ORD-INC' }, cache);
  assert.equal(r2.recomputedRowIds.length, 0);
  assert.deepEqual(r2.reusedRowIds.sort(), ['panel-1', 'trim-1']);

  // Modify ONLY LINEAR_TRIM totalLengthMm -> panel-1 must stay reused
  const editedDraft = {
    ...baseDraft,
    rows: [
      {
        ...baseDraft.rows[0],
        spec: { ...baseDraft.rows[0].spec, totalLengthMm: 4800 },
      },
      baseDraft.rows[1],
    ],
  };
  const r3 = engine.compileStudioDraftIncremental(editedDraft, { orderId: 'ORD-INC' }, cache);
  assert.deepEqual(r3.recomputedRowIds, ['trim-1']);
  assert.deepEqual(r3.reusedRowIds, ['panel-1']);

  // Modify vacuumBedLimits -> LINEAR_TRIM uses vacuumFields -> invalidates trim-1
  const editedVacDraft = {
    ...editedDraft,
    workshopStandards: makeCalibratedStandards({
      vacuumBedLimits: { v1: { widthMm: 2100, heightMm: 1200, verificationStatus: 'WORKSHOP_VERIFIED' } },
    }),
  };
  const r4 = engine.compileStudioDraftIncremental(editedVacDraft, { orderId: 'ORD-INC' }, cache);
  assert.ok(r4.recomputedRowIds.includes('trim-1'));
});

test('23. studioDraftSchema.parse & duplicateStudioRow clone LINEAR_TRIM rows cleanly', () => {
  const draft = engine.studioDraftSchema.parse({
    draftVersion: 2,
    projectTitle: 'پروژه تاج و پاخور',
    rows: [
      {
        studioRowId: 'trim-orig',
        quantity: 1,
        kind: 'LINEAR_TRIM',
        label: 'تاج سه‌پله',
        spec: {
          schemaVersion: 1,
          trimCategory: 'CROWN',
          coatingMode: 'POLYURETHANE',
          lengthInputMode: 'TOTAL_METERS',
          totalLengthMm: 3600,
          mainBody: { heightMm: 100, thicknessMm: 16, profile: 'THREE_STEP', profileDepthMm: 9 },
        },
      },
    ],
  });

  const cloned = engine.duplicateStudioRow(draft, 'trim-orig', 'trim-clone');
  assert.equal(cloned.rows.length, 2);
  assert.equal(cloned.rows[1].kind, 'LINEAR_TRIM');
  assert.equal(cloned.rows[1].studioRowId, 'trim-clone');

  const plan = engine.compileStudioDraftToOrderPlan(
    { ...cloned, workshopStandards: makeCalibratedStandards() },
    { orderId: 'ORD-DUP' },
  );
  assert.equal(plan.rows.length, 2);
  assert.equal(plan.dfm.status, 'OK');
});
