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
      verifiedBy: 'qa-phase12',
      verifiedAt: '2026-12-16T11:00:00Z',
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
// 01–03: T25 Under-Light Strip (Vertical Apron, Miter Backer, Horizontal Liner)
// ============================================================================

test('01. T25a: UNDER_LIGHT_STRIP vertical apron (16/40/60mm) with RAW edgeBandThicknessMm=2 activates EDGE station & L1/L2 edgeBandsMm', () => {
  for (const h of [16, 40, 60]) {
    const plan = engine.compileStudioDraftToOrderPlan(
      {
        draftVersion: 2,
        workshopStandards: makeCalibratedStandards(),
        projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
        rows: [
          {
            studioRowId: `strip-${h}`,
            quantity: 1,
            kind: 'LINEAR_TRIM',
            spec: {
              schemaVersion: 1,
              trimCategory: 'UNDER_LIGHT_STRIP',
              coatingMode: 'RAW',
              edgeBandThicknessMm: 2,
              underLightOrientation: 'VERTICAL_APRON',
              lengthInputMode: 'TOTAL_METERS',
              totalLengthMm: 2400,
              mainBody: { heightMm: h, thicknessMm: 18, profile: 'FLAT' },
            },
          },
        ],
      },
      { orderId: `ORD-T25A-${h}` },
    );

    assert.equal(plan.dfm.status, 'OK');
    const bom = plan.bomItems.find(b => b.bomKind === 'SHEET_PART');
    assert.ok(bom);
    assert.equal(bom.finishedDims.heightMm, h);
    assert.equal(bom.edgeBandsMm.L1, 2);
    assert.equal(bom.edgeBandsMm.L2, 2);
    assert.ok(bom.route.stations.includes('EDGE'));
  }
});

test('02. T25b: UNDER_LIGHT_STRIP vertical profiled with MITER_45 backer under POLYURETHANE compiles ASSEMBLED_BEFORE_PAINT', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'strip-poly',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'UNDER_LIGHT_STRIP',
            coatingMode: 'POLYURETHANE',
            underLightOrientation: 'VERTICAL_APRON',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 2400,
            mainBody: { heightMm: 50, thicknessMm: 16, profile: 'CLASSIC_OGEE', profileDepthMm: 8 },
            backer: { mode: 'MITER_45', widthMm: 35, thicknessMm: 16, visibleToFinish: true },
          },
        },
      ],
    },
    { orderId: 'ORD-T25B' },
  );

  assert.equal(plan.dfm.status, 'OK');
  assert.equal(plan.rows[0].linearTrim?.routeMode, 'ASSEMBLED_BEFORE_PAINT');
  const backerBom = plan.bomItems.find(b => b.partKey === 'stick-1-backer');
  assert.ok(backerBom);
  assert.equal(backerBom.hasMiter45, true);
  assert.deepEqual(backerBom.route.stations, ['SAW', 'MITER', 'GLUE', 'ASSM', 'SANDING', 'PAINT', 'QC_PACK']);
});

test('03. T25c: UNDER_LIGHT_STRIP HORIZONTAL_STRIP (18x50mm) with recessed LIGHT_LINER emits CNC_GROOVE + consumable + horizontal crossSection2D', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_STRIP',
      coatingMode: 'POLYURETHANE',
      underLightOrientation: 'HORIZONTAL_STRIP',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      mainBody: { heightMm: 50, thicknessMm: 18, profile: 'FLAT' },
      linerChannel: {
        enabled: true,
        mountMode: 'RECESSED',
        sectionKind: 'STRAIGHT',
        widthMm: 14,
        depthMm: 9,
        offsetMm: 18,
        endMarginMm: 0,
      },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.ok(solved.sheetParts[0].cncOps.some(op => op.type === 'CNC_GROOVE'));
  assert.equal(solved.consumables.length, 1);
  assert.equal(solved.consumables[0].linearMeters, 2.4);
  const bodyPoly = solved.crossSection2D.parts.find(p => p.partKey === 'main-body').polygon;
  const minY = Math.min(...bodyPoly.map(pt => pt.yMm));
  const maxY = Math.max(...bodyPoly.map(pt => pt.yMm));
  assert.equal(maxY - minY, 18);
});

// ============================================================================
// 04–10: T26 Under-Light Cover Panel (Continuity, Flanged Flush, Wire Exit, Web DFM)
// ============================================================================

test('04. T26a: UNDER_LIGHT_COVER 4200mm split into 2 sticks with seamContinuous=true + endMargin=40 spans open at internal seam (2360 + 1760 = 4.12m)', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 4200,
      preferredStickLengthMm: 2400,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: {
        enabled: true,
        mountMode: 'RECESSED',
        sectionKind: 'STRAIGHT',
        widthMm: 14,
        depthMm: 9,
        endMarginMm: 40,
        seamContinuous: true,
      },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.sticks.length, 2);
  const g1 = solved.sheetParts[0].cncOps.find(op => op.type === 'CNC_GROOVE');
  const g2 = solved.sheetParts[1].cncOps.find(op => op.type === 'CNC_GROOVE');
  assert.equal(g1.xMm, 40);
  assert.equal(g1.widthMm, 2360);
  assert.equal(g2.xMm, 0);
  assert.equal(g2.widthMm, 1760);
  approx(solved.consumables[0].linearMeters, 4.12, 'Continuous seam skips internal margins');
});

test('05. T26b: UNDER_LIGHT_COVER with seamContinuous=false keeps endMarginMm=40 on both ends of every stick (2320 + 1720 = 4.04m)', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 4200,
      preferredStickLengthMm: 2400,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: {
        enabled: true,
        mountMode: 'RECESSED',
        sectionKind: 'STRAIGHT',
        widthMm: 14,
        depthMm: 9,
        endMarginMm: 40,
        seamContinuous: false,
      },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.sticks.length, 2);
  const g1 = solved.sheetParts[0].cncOps.find(op => op.type === 'CNC_GROOVE');
  const g2 = solved.sheetParts[1].cncOps.find(op => op.type === 'CNC_GROOVE');
  assert.equal(g1.xMm, 40);
  assert.equal(g1.widthMm, 2320);
  assert.equal(g2.xMm, 40);
  assert.equal(g2.widthMm, 1720);
  approx(solved.consumables[0].linearMeters, 4.04, 'Discontinuous seam applies margin at every stick end');
});

test('06. T26c: UNDER_LIGHT_COVER FLANGED_FLUSH emits 2 stepped CNC_GROOVE ops per stick and 8-point stepped polygon', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: {
        enabled: true,
        mountMode: 'RECESSED',
        sectionKind: 'FLANGED_FLUSH',
        widthMm: 17,
        depthMm: 10,
        flangeWidthMm: 24,
        flangeDepthMm: 2,
      },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  const grooves = solved.sheetParts[0].cncOps.filter(op => op.type === 'CNC_GROOVE');
  assert.equal(grooves.length, 2);
  assert.equal(grooves[0].heightMm, 17);
  assert.equal(grooves[0].depthMm, 10);
  assert.equal(grooves[1].heightMm, 24);
  assert.equal(grooves[1].depthMm, 2);
  assert.equal(grooves[1].sectionKind, 'FLANGED_STEP');

  const chPart = solved.crossSection2D.parts.find(p => p.partKey === 'liner-channel');
  assert.ok(chPart);
  assert.equal(chPart.polygon.length, 8);
});

test('07. T26d: FLANGED_FLUSH validates flangeWidthMm > widthMm and flangeDepthMm < depthMm', () => {
  const badW = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: {
        enabled: true,
        mountMode: 'RECESSED',
        sectionKind: 'FLANGED_FLUSH',
        widthMm: 17,
        depthMm: 10,
        flangeWidthMm: 16,
      },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(badW.status, 'BLOCKED');
  assert.ok(badW.issues.some(i => i.code === 'TRIM_FLANGE_WIDTH_INVALID'));

  const badD = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: {
        enabled: true,
        mountMode: 'RECESSED',
        sectionKind: 'FLANGED_FLUSH',
        widthMm: 17,
        depthMm: 10,
        flangeWidthMm: 24,
        flangeDepthMm: 10,
      },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(badD.status, 'BLOCKED');
  assert.ok(badD.issues.some(i => i.code === 'TRIM_FLANGE_DEPTH_INVALID'));
});

test('08. T26e: wireExitHole with seamContinuous=true emits ONLY on outer ends (RIGHT->stick2, LEFT->stick1, BOTH->stick1L+stick2R)', () => {
  const runWithSide = side =>
    engine.solveLinearTrim(
      {
        schemaVersion: 1,
        trimCategory: 'UNDER_LIGHT_COVER',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 4200,
        preferredStickLengthMm: 2400,
        coverPanel: { depthMm: 320, thicknessMm: 18 },
        linerChannel: {
          enabled: true,
          mountMode: 'RECESSED',
          widthMm: 14,
          depthMm: 9,
          seamContinuous: true,
          wireExitHole: { enabled: true, diameterMm: 10, side },
        },
      },
      { workshopStandards: makeCalibratedStandards() },
    );

  const right = runWithSide('RIGHT');
  assert.equal(right.sheetParts[0].cncOps.filter(o => o.type === 'CIRCULAR_HOLE').length, 0);
  const rh = right.sheetParts[1].cncOps.filter(o => o.type === 'CIRCULAR_HOLE');
  assert.equal(rh.length, 1);
  assert.equal(rh[0].side, 'RIGHT');

  const left = runWithSide('LEFT');
  const lh = left.sheetParts[0].cncOps.filter(o => o.type === 'CIRCULAR_HOLE');
  assert.equal(lh.length, 1);
  assert.equal(lh[0].side, 'LEFT');
  assert.equal(left.sheetParts[1].cncOps.filter(o => o.type === 'CIRCULAR_HOLE').length, 0);

  const both = runWithSide('BOTH');
  assert.equal(both.sheetParts[0].cncOps.filter(o => o.type === 'CIRCULAR_HOLE')[0]?.side, 'LEFT');
  assert.equal(both.sheetParts[1].cncOps.filter(o => o.type === 'CIRCULAR_HOLE')[0]?.side, 'RIGHT');
});

test('09. T26f: wireExitHole with seamContinuous=false emits hole on EVERY stick', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 4200,
      preferredStickLengthMm: 2400,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: {
        enabled: true,
        mountMode: 'RECESSED',
        widthMm: 14,
        depthMm: 9,
        seamContinuous: false,
        wireExitHole: { enabled: true, diameterMm: 10, side: 'RIGHT' },
      },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.sheetParts[0].cncOps.filter(o => o.type === 'CIRCULAR_HOLE').length, 1);
  assert.equal(solved.sheetParts[1].cncOps.filter(o => o.type === 'CIRCULAR_HOLE').length, 1);
});

test('10. T26g: Remaining-web DFM on 16/18/25mm cover panel (12/16->MARGINAL WARNING, 14/16->BLOCKED, 10/18->OK, 12/25->OK)', () => {
  const run = (tMm, depthMm) =>
    engine.solveLinearTrim(
      {
        schemaVersion: 1,
        trimCategory: 'UNDER_LIGHT_COVER',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 2000,
        coverPanel: { depthMm: 320, thicknessMm: tMm },
        linerChannel: { enabled: true, mountMode: 'RECESSED', widthMm: 14, depthMm },
      },
      { workshopStandards: makeCalibratedStandards() },
    );

  const marginal16 = run(16, 12);
  assert.equal(marginal16.status, 'WARNING');
  assert.ok(marginal16.issues.some(i => i.code === 'TRIM_COVER_WEB_MARGINAL'));

  const blocked16 = run(16, 14);
  assert.equal(blocked16.status, 'BLOCKED');
  assert.ok(blocked16.issues.some(i => i.code === 'REMAINING_WEB_BELOW_MIN'));

  const ok18 = run(18, 10);
  assert.equal(ok18.status, 'OK');
  assert.equal(ok18.summary.remainingWebMm, 8);

  const ok25 = run(25, 12);
  assert.equal(ok25.status, 'OK');
  assert.equal(ok25.summary.remainingWebMm, 13);
});

// ============================================================================
// 11–18: Cover Panel Depth, Anchors, Bounds, Front Return Lip, Grouping & Angled45
// ============================================================================

test('11. UNDER_LIGHT_COVER frontFlushMode (FLUSH_CARCASS/FLUSH_DOOR/OFFSET) + backClearanceMm & TRIM_COVER_DEPTH_TOO_SMALL BLOCKED', () => {
  const mk = cov =>
    engine.solveLinearTrim(
      {
        schemaVersion: 1,
        trimCategory: 'UNDER_LIGHT_COVER',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 2000,
        coverPanel: cov,
      },
      { workshopStandards: makeCalibratedStandards() },
    );

  assert.equal(mk({ depthMm: 320, thicknessMm: 18, frontFlushMode: 'FLUSH_CARCASS' }).bodyCutHeightMm, 320);
  assert.equal(mk({ depthMm: 320, thicknessMm: 18, frontFlushMode: 'FLUSH_DOOR' }).bodyCutHeightMm, 338);
  assert.equal(mk({ depthMm: 320, thicknessMm: 18, frontFlushMode: 'OFFSET', frontOffsetMm: -15, backClearanceMm: 10 }).bodyCutHeightMm, 295);

  const tiny = mk({ depthMm: 50, thicknessMm: 18, frontFlushMode: 'OFFSET', frontOffsetMm: -20, backClearanceMm: 5 });
  assert.equal(tiny.status, 'BLOCKED');
  assert.ok(tiny.issues.some(i => i.code === 'TRIM_COVER_DEPTH_TOO_SMALL'));
});

test('12. UNDER_LIGHT_COVER anchorRef resolves FROM_FRONT, FROM_BACK, and CENTER accurately into CNC_GROOVE yMm', () => {
  const mkAnchor = (anchorRef, offsetMm) => {
    const res = engine.solveLinearTrim(
      {
        schemaVersion: 1,
        trimCategory: 'UNDER_LIGHT_COVER',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: 2000,
        coverPanel: { depthMm: 320, thicknessMm: 18 },
        linerChannel: { enabled: true, mountMode: 'RECESSED', anchorRef, offsetMm, widthMm: 14, depthMm: 8 },
      },
      { workshopStandards: makeCalibratedStandards() },
    );
    return res.sheetParts[0].cncOps.find(o => o.type === 'CNC_GROOVE').yMm;
  };

  assert.equal(mkAnchor('FROM_FRONT', 70), 70);
  assert.equal(mkAnchor('FROM_BACK', 50), 270);
  assert.equal(mkAnchor('CENTER', 70), 160);
});

test('13. UNDER_LIGHT_COVER liner boundary checks emit TRIM_LINER_OUT_OF_BOUNDS (BLOCKED) and TRIM_LINER_EDGE_CLEARANCE_LOW (WARNING)', () => {
  const out = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: { enabled: true, mountMode: 'RECESSED', anchorRef: 'FROM_FRONT', offsetMm: 5, widthMm: 16, depthMm: 8 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(out.status, 'BLOCKED');
  assert.ok(out.issues.some(i => i.code === 'TRIM_LINER_OUT_OF_BOUNDS'));

  const low = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: { enabled: true, mountMode: 'RECESSED', anchorRef: 'FROM_FRONT', offsetMm: 14, widthMm: 14, depthMm: 8 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );
  assert.equal(low.status, 'WARNING');
  assert.ok(low.issues.some(i => i.code === 'TRIM_LINER_EDGE_CLEARANCE_LOW'));
});

test('14. UNDER_LIGHT_COVER with frontReturnLipMm=35 + frontReturnJoin=MITER_45 emits FRONT_RETURN sheetPart & 2D polygon', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18, frontReturnLipMm: 35, frontReturnJoin: 'MITER_45' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.overallFaceHeightMm, 53); // 18 + 35
  const frontLip = solved.sheetParts.find(p => p.subRole === 'FRONT_RETURN');
  assert.ok(frontLip);
  assert.equal(frontLip.hasMiter45, true);
  assert.equal(frontLip.finishedWidthMm, 35);
  assert.ok(solved.crossSection2D.parts.some(p => p.partKey === 'front-return-lip'));
});

test('15. UNDER_LIGHT_COVER with frontReturnLipMm=35 under PVC_MEMBRANE triggers TRIM_VACUUM_UNDERCUT_SPLIT & SEPARATE_BEFORE_COATING', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      coatingMode: 'PVC_MEMBRANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18, frontReturnLipMm: 35, frontReturnJoin: 'GLUED_STRIP' },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'WARNING');
  assert.equal(solved.routeMode, 'SEPARATE_BEFORE_COATING');
  assert.ok(solved.issues.some(i => i.code === 'TRIM_VACUUM_UNDERCUT_SPLIT'));
});

test('16. UNDER_LIGHT_COVER unitWidthsMm [800, 900, 600, 800] groups cleanly into sticks <= 2400mm (2300mm + 800mm)', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      lengthInputMode: 'EXPLICIT_SEGMENTS',
      preferredStickLengthMm: 2400,
      unitWidthsMm: [800, 900, 600, 800],
      coverPanel: { depthMm: 320, thicknessMm: 18 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.sticks.length, 2);
  assert.equal(solved.sticks[0].finishedLengthMm, 2300);
  assert.equal(solved.sticks[1].finishedLengthMm, 800);
  assert.equal(solved.totalFinishedLengthMm, 3100);
});

test('17. UNDER_LIGHT_COVER ANGLED_45 liner builds slanted 4-point polygon in crossSection2D and sets sectionKind=ANGLED_45', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: { depthMm: 320, thicknessMm: 18 },
      linerChannel: { enabled: true, mountMode: 'RECESSED', sectionKind: 'ANGLED_45', widthMm: 14, depthMm: 10 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  const groove = solved.sheetParts[0].cncOps.find(o => o.type === 'CNC_GROOVE');
  assert.equal(groove.sectionKind, 'ANGLED_45');
  const poly = solved.crossSection2D.parts.find(p => p.partKey === 'liner-channel').polygon;
  assert.equal(poly.length, 4);
  assert.notEqual(poly[0].xMm, poly[1].xMm); // Slanted edge!
});

test('18. Doubled 16+16=32mm cover panel accommodates 16mm deep recessed groove with remainingWebMm=16mm OK', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'UNDER_LIGHT_COVER',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2000,
      coverPanel: {
        depthMm: 320,
        thicknessMm: 16,
        doubling: { mode: 'FULL_LAMINATION', layerCount: 2, backLayerThicknessMm: 16 },
      },
      linerChannel: { enabled: true, mountMode: 'RECESSED', widthMm: 18, depthMm: 16 },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.status, 'OK');
  assert.equal(solved.bodyDoubling.effectiveThicknessMm, 32);
  assert.equal(solved.summary.remainingWebMm, 16);
  assert.equal(solved.routeMode, 'ASSEMBLED_BEFORE_PAINT');
});

// ============================================================================
// 19–22: Coating Matrix, CROWN L-Backer Parity, Full OrderPlan & Mixed BOM Summary
// ============================================================================

test('19. Coating route matrix distinguishes RAW, NATURAL_VENEER, PVC_MEMBRANE, and POLYURETHANE on multi-part LINEAR_TRIM', () => {
  const compileCoating = coatingMode =>
    engine.compileStudioDraftToOrderPlan(
      {
        draftVersion: 2,
        workshopStandards: makeCalibratedStandards(),
        projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
        rows: [
          {
            studioRowId: `coat-${coatingMode}`,
            quantity: 1,
            kind: 'LINEAR_TRIM',
            spec: {
              schemaVersion: 1,
              trimCategory: 'CROWN',
              coatingMode,
              edgeBandThicknessMm: coatingMode === 'RAW' ? 2 : 0,
              lengthInputMode: 'TOTAL_METERS',
              totalLengthMm: 2400,
              mainBody: { heightMm: 100, thicknessMm: 16, profile: 'TWO_STEP' },
              topCap: { mode: 'SEPARATE_GLUED', thicknessMm: 16, depthMm: 50, overhangFrontMm: 18, profile: 'CHAMFER_45' },
            },
          },
        ],
      },
      { orderId: `ORD-COAT-${coatingMode}` },
    );

  const rawPlan = compileCoating('RAW');
  const venPlan = compileCoating('NATURAL_VENEER');
  const pvcPlan = compileCoating('PVC_MEMBRANE');
  const puPlan = compileCoating('POLYURETHANE');

  assert.equal(rawPlan.rows[0].linearTrim.routeMode, 'STANDARD_SINGLE_PART');
  assert.ok(rawPlan.bomItems[1].route.stations.includes('EDGE'));
  assert.equal(venPlan.rows[0].linearTrim.routeMode, 'STANDARD_SINGLE_PART');
  assert.equal(pvcPlan.rows[0].linearTrim.routeMode, 'SEPARATE_BEFORE_COATING');
  assert.ok(pvcPlan.bomItems[1].route.stations.includes('VACUUM'));
  assert.equal(puPlan.rows[0].linearTrim.routeMode, 'ASSEMBLED_BEFORE_PAINT');
  assert.ok(puPlan.bomItems[1].route.stations.includes('PAINT'));
});

test('20. CROWN COMBINED_L_BACKER crossSection2D.overallFaceHeightMm equals solved.overallFaceHeightMm (116mm parity)', () => {
  const solved = engine.solveLinearTrim(
    {
      schemaVersion: 1,
      trimCategory: 'CROWN',
      coatingMode: 'POLYURETHANE',
      lengthInputMode: 'TOTAL_METERS',
      totalLengthMm: 2400,
      setbackFromUnitFrontMm: 20,
      mainBody: { heightBasis: 'MAIN_BODY', heightMm: 100, thicknessMm: 16, profile: 'THREE_STEP' },
      underCrown: { mode: 'COMBINED_L_BACKER', widthMm: 60, thicknessMm: 16, visibleToFinish: true },
    },
    { workshopStandards: makeCalibratedStandards() },
  );

  assert.equal(solved.overallFaceHeightMm, 116);
  assert.equal(solved.crossSection2D.overallFaceHeightMm, 116);
});

test('21. Full compileStudioDraftToOrderPlan for UNDER_LIGHT_COVER (4200mm, flanged, wire hole, front return) exports CNC ops cleanly & round-trips Snapshot v3', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'cover-full',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          label: 'زیرچراغی کفی‌پوش کامل',
          spec: {
            schemaVersion: 1,
            trimCategory: 'UNDER_LIGHT_COVER',
            coatingMode: 'POLYURETHANE',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 4200,
            preferredStickLengthMm: 2400,
            coverPanel: { depthMm: 320, thicknessMm: 18, frontReturnLipMm: 30, frontReturnJoin: 'MITER_45' },
            linerChannel: {
              enabled: true,
              mountMode: 'RECESSED',
              sectionKind: 'FLANGED_FLUSH',
              widthMm: 17,
              depthMm: 10,
              flangeWidthMm: 24,
              flangeDepthMm: 2,
              seamContinuous: true,
              endMarginMm: 40,
              wireExitHole: { enabled: true, diameterMm: 10, side: 'RIGHT' },
            },
          },
        },
      ],
    },
    { orderId: 'ORD-COVER-FULL' },
  );

  assert.equal(plan.dfm.status, 'OK');
  // No unsupported CNC op issues
  assert.equal(plan.dfm.issues.some(i => i.code === 'CNC_UNSUPPORTED_OP'), false);
  // 1 SUB_ASSEMBLY + 4 SHEET_PART (2 cover + 2 front return) + 1 CONSUMABLE = 6
  assert.equal(plan.bomItems.length, 6);
  assert.equal(plan.nestingParts.length, 4);

  const snap = engine.createOrderSnapshot(plan.orderId, {
    workshopStandardsSnapshot: plan.workshopStandards,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  const round = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(round.kind, 'APPROVED');
  assert.equal(round.snapshot.approvedPartsSnapshot.length, 5); // 1 SUB_ASSEMBLY + 4 SHEET_PART
});

test('22. Mixed 3-row LINEAR_TRIM order (Crown + Plinth w/ seal + Under-light Cover) computes exact BOM counts, consumables & raw sheet area', () => {
  const plan = engine.compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: makeCalibratedStandards(),
      projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
      rows: [
        {
          studioRowId: 'row-crown',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'CROWN',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 2400,
            mainBody: { heightMm: 100, thicknessMm: 18, profile: 'THREE_STEP' },
          },
        },
        {
          studioRowId: 'row-plinth',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'PLINTH',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 2400,
            mainBody: { heightMm: 100, thicknessMm: 16, profile: 'FLAT' },
            plinthWaterproofSeal: true,
          },
        },
        {
          studioRowId: 'row-cover',
          quantity: 1,
          kind: 'LINEAR_TRIM',
          spec: {
            schemaVersion: 1,
            trimCategory: 'UNDER_LIGHT_COVER',
            lengthInputMode: 'TOTAL_METERS',
            totalLengthMm: 2000,
            coverPanel: { depthMm: 320, thicknessMm: 18 },
            linerChannel: { enabled: true, mountMode: 'RECESSED', widthMm: 14, depthMm: 9, endMarginMm: 0 },
          },
        },
      ],
    },
    { orderId: 'ORD-MIXED-TRIM' },
  );

  assert.equal(plan.dfm.status, 'OK');
  assert.equal(plan.nestingParts.length, 3);
  assert.equal(plan.bomItems.filter(b => b.bomKind === 'CONSUMABLE').length, 2);
  // Sheet area = 2.4*0.1 + 2.4*0.1 + 2.0*0.32 = 0.24 + 0.24 + 0.64 = 1.12 m^2
  approx(engine.computeBomTotalRawSheetAreaSqM(plan.bomItems), 1.12, 'Mixed 3-row trim raw sheet area = 1.12 m^2');
});
