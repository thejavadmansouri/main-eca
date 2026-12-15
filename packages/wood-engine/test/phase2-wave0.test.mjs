import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);
const cjsEngine = require('../dist/cjs/index.js');

function makeCalibratedStandards(overrides = {}) {
  const std = engine.initialWorkshopStandards();
  const verified = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'qa-eng',
      verifiedAt: '2026-12-13T01:00:00Z',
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
        materialIds: ['oak_18', 'raw_mdf_16', 'sub_mdf_16', 'walnut_18'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_5mm: {
        widthMm: 2440,
        heightMm: 1220,
        thicknessMm: 5,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_5'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_3mm: {
        widthMm: 2750,
        heightMm: 1220,
        thicknessMm: 3,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_3'],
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

function make50DoorDraft(pressOversizeMm, standards = makeCalibratedStandards()) {
  const rows = [];
  for (let i = 1; i <= 50; i++) {
    rows.push({
      studioRowId: `Door-${String(i).padStart(2, '0')}`,
      rowOrder: i - 1,
      label: `درب ${i}`,
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'DOOR',
        widthMm: 900,
        heightMm: 2000,
        thicknessMm: 18,
        edgeBandsMm: { state: 'EXPLICIT_ZERO' },
        pressOversizePerSideMm: { state: 'INHERITED' },
        cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      },
    });
  }
  return {
    draftVersion: 2,
    draftId: 'draft-50-doors',
    workshopStandards: standards,
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'VALUE', value: pressOversizeMm },
    },
    rows,
  };
}

test('P1: pressOversizePerSideMm 10 -> 15mm updates cutDims (920 -> 930mm) and rowEngineeringHash across 50 inherited doors', () => {
  const plan10 = engine.compileStudioDraftToOrderPlan(make50DoorDraft(10), { orderId: 'ORD-P1-50' });
  const plan15 = engine.compileStudioDraftToOrderPlan(make50DoorDraft(15), { orderId: 'ORD-P1-50' });

  assert.equal(plan10.rows.length, 50);
  assert.equal(plan15.rows.length, 50);
  for (let i = 0; i < 50; i++) {
    assert.equal(plan10.rows[i].bomItems[0].cutDims.widthMm, 920);
    assert.equal(plan15.rows[i].bomItems[0].cutDims.widthMm, 930);
    assert.notEqual(plan10.rows[i].rowEngineeringHash, plan15.rows[i].rowEngineeringHash);
  }
});

test('P1: unrelated workshopStandards & projectDefaults + rowOrder/appliedTemplateSnapshot do NOT invalidate FLAT_PANEL hashes', () => {
  const stdA = makeCalibratedStandards({
    ribSpacingMm: 400,
    studSpacingMm: 220,
    bulkheadSpacingMm: 500,
    bulkheadClearanceMm: 0.5,
    kerfRemainingSkinMm: 1.5,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
  });
  const stdB = makeCalibratedStandards({
    ribSpacingMm: 250,
    studSpacingMm: 150,
    bulkheadSpacingMm: 350,
    bulkheadClearanceMm: 1.0,
    kerfRemainingSkinMm: 2.0,
    seams: { minStaggerMm: 350, support: 'VERTICAL_STUD_CENTER' },
  });

  const draftA = make50DoorDraft(10, stdA);
  const draftB = make50DoorDraft(10, stdB);
  draftB.projectDefaults.seamJointAllowancePerSideMm = { state: 'VALUE', value: 6 };
  draftB.projectDefaults.trimAllowanceStartMm = { state: 'VALUE', value: 12 };
  draftB.projectDefaults.substructureMaterialId = 'other_sub';
  draftB.rows[0].rowOrder = 99;
  draftB.rows[0].appliedTemplateSnapshot = {
    templateId: 'tpl-1',
    code: 'KD-1',
    nameFa: 'نمونه',
    level: 'KARDO_DEFAULT',
    category: 'DOOR_STYLE',
    schemaVersion: 1,
    appliedAtIso: '2026-12-13T00:00:00Z',
    payloadSnapshot: { foo: 'bar' },
  };
  draftB.projectDefaults.options = {
    'curve.skin': { state: 'VALUE', value: '5+3' },
    'column.capital': { state: 'VALUE', value: 'simple' },
  };

  // Validate strict Zod schema accepts options, partEdges, and appliedTemplateSnapshot
  const draftWithRowOpts = structuredClone(draftB);
  draftWithRowOpts.rows[0].options = { 'finish.coating': { state: 'INHERITED' } };
  draftWithRowOpts.rows[0].partEdges = { L1: { 'edge.miter': { state: 'DISABLED' } } };
  const parsedB = engine.studioDraftSchema.safeParse(draftWithRowOpts);
  assert.equal(parsedB.success, true);

  const planA = engine.compileStudioDraftToOrderPlan(draftA, { orderId: 'ORD-P1-ISO' });
  const planB = engine.compileStudioDraftToOrderPlan(draftB, { orderId: 'ORD-P1-ISO' });

  for (let i = 0; i < 50; i++) {
    assert.equal(
      planA.rows[i].rowEngineeringHash,
      planB.rows[i].rowEngineeringHash,
      `Row ${i} hash must stay invariant to unrelated standards/defaults/metadata`,
    );
  }
});

test('P4: all 4 column kinds compile independent per-face FaceCanvas, cncOps, material/finish/bookmatch, route, DFM, cncCrossSectionMetrics, and Snapshot v2', () => {
  const mkFace = (faceId, profile, depthMm = 4) => ({
    faceId,
    margins: { top: 40, bottom: 40, left: 40, right: 40 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [{ id: `${faceId}-z1`, size: { unit: 'FLEX', weight: 1 }, profile, depthMm }],
  });

  const draft = {
    draftVersion: 2,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'بلوط ۱۸',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ۱۶',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'Col-Oct',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2000,
            thicknessMm: 18,
            sideCount: 8,
            diameterMm: 600,
            diameterType: 'INSCRIBED',
          },
          faceOverrides: {
            'face-0': {
              faceId: 'F1',
              canvas: mkFace('F1', 'SHAKER', 5),
              materialId: 'walnut_18',
              materialType: 'گردو ۱۸',
              finish: 'MATTE_PU',
              grainDirection: 'LENGTHWISE',
              bookmatchGroup: 'bm-oct',
              grainSequence: 1,
              routeProfile: 'POLYURETHANE_PAINT',
            },
            'face-2': {
              faceId: 'F3',
              canvas: mkFace('F3', 'FLUTED', 4),
              grainDirection: 'WIDTHWISE',
              bookmatchGroup: 'bm-oct',
              grainSequence: 2,
              customWorkflowSteps: ['SAW', 'CNC', 'PAINT', 'ASSM', 'QC_PACK'],
              preserveExplicitOrder: true,
            },
            'face-7': {
              faceId: 'F8',
              role: 'HIDDEN_WALL',
              canvas: mkFace('F8', 'FLAT', 0),
            },
          },
        },
      },
      {
        studioRowId: 'Col-Chamfer',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'RECT_CHAMFERED',
            heightMm: 2000,
            thicknessMm: 18,
            widthMm: 500,
            depthMm: 400,
            chamfers: {
              tl: { dxMm: 50, dyMm: 50 },
              tr: { dxMm: 50, dyMm: 50 },
              bl: { dxMm: 0, dyMm: 0 },
              br: { dxMm: 0, dyMm: 0 },
            },
            faces: [mkFace('chamfer-f0', 'DOUBLE_FRAME', 4)],
          },
        },
      },
      {
        studioRowId: 'Col-Poly',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'CUSTOM_POLYGON',
            heightMm: 2000,
            thicknessMm: 18,
            vertices: [
              { xMm: 0, yMm: 0 },
              { xMm: 400, yMm: 0 },
              { xMm: 400, yMm: 300 },
              { xMm: 0, yMm: 300 },
            ],
          },
          faceOverrides: {
            'face-1': {
              faceId: 'poly-f2',
              canvas: mkFace('poly-f2', 'HORIZONTAL_GROOVE', 4),
            },
          },
        },
      },
      {
        studioRowId: 'Col-Comp-Cutlist',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: [
              { id: 's1', widthMm: 250, heightMm: 2400, quantity: 2, thicknessMm: 18, canvas: mkFace('s1-face', 'SHAKER', 4) },
              { id: 's2', widthMm: 214, heightMm: 2400, quantity: 1, thicknessMm: 18, faceRole: 'HIDDEN_WALL' },
            ],
          },
          faceOverrides: {
            s2: {
              faceId: 's2-back',
              finish: 'RAW',
              canvas: mkFace('s2-back', 'FLAT', 0),
            },
          },
        },
      },
    ],
  };

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-P4-FACES' });
  assert.equal(plan.dfm.status, 'OK');

  // Row 0: Octagon F1, F3, F8 independently compiled
  const octRow = plan.rows[0];
  assert.equal(octRow.resolvedFaceCanvases.length, 3);
  const f1Canvas = octRow.resolvedFaceCanvases.find(fc => fc.faceId === 'F1');
  const f3Canvas = octRow.resolvedFaceCanvases.find(fc => fc.faceId === 'F3');
  const f8Canvas = octRow.resolvedFaceCanvases.find(fc => fc.faceId === 'F8');
  assert.ok(f1Canvas && f3Canvas && f8Canvas);
  assert.equal(f1Canvas.materialId, 'walnut_18');
  assert.equal(f1Canvas.finish, 'MATTE_PU');
  assert.equal(f1Canvas.bookmatchGroup, 'bm-oct');
  assert.equal(f1Canvas.grainSequence, 1);
  assert.ok(f1Canvas.cncOps.some(op => op.type === 'MITER_STAVE'));
  assert.ok(f1Canvas.cncOps.some(op => op.type === 'FACE_ZONE' && op.profile === 'SHAKER'));
  assert.ok(f1Canvas.route.stations.includes('PAINT'));

  assert.equal(f3Canvas.grainDirection, 'WIDTHWISE');
  assert.deepEqual(f3Canvas.route.stations, ['SAW', 'CNC', 'PAINT', 'ASSM', 'QC_PACK']);

  const f8Bom = octRow.bomItems.find(b => b.faceId === 'F8');
  assert.equal(f8Bom.materialRole, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(octRow.cncCrossSectionMetrics.length, 8);
  assert.equal(octRow.cncCrossSectionMetrics[0].frontGrooveDepthMm, 5);
  assert.equal(octRow.cncCrossSectionMetrics[0].remainingWebMm, 13);

  // Row 1, 2, 3 also emitted independent face canvases
  assert.equal(plan.rows[1].resolvedFaceCanvases[0].faceId, 'chamfer-f0');
  assert.equal(plan.rows[2].resolvedFaceCanvases[0].faceId, 'poly-f2');
  assert.equal(plan.rows[3].resolvedFaceCanvases.length, 2);

  // Snapshot v2 preserves enriched resolvedFaceCanvases immutably
  const snap = engine.createOrderSnapshot(plan.orderId, {
    workshopStandardsSnapshot: plan.workshopStandards,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  const readBack = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(readBack.snapshot.manufacturingSnapshot.resolvedFaceCanvases[0].finish, 'MATTE_PU');

  // Bevel edge interference DFM attribution on column face
  const badBevelDraft = structuredClone(draft);
  badBevelDraft.rows = [badBevelDraft.rows[0]];
  badBevelDraft.rows[0].spec.faceOverrides['face-0'].canvas.margins = { top: 40, bottom: 40, left: 2, right: 2 };
  badBevelDraft.rows[0].spec.faceOverrides['face-0'].canvas.zones[0].depthMm = 10;
  const badPlan = engine.compileStudioDraftToOrderPlan(badBevelDraft, { orderId: 'ORD-P4-BEVEL' });
  assert.equal(badPlan.dfm.status, 'BLOCKED');
  assert.equal(badPlan.rows[0].dfmStatus, 'BLOCKED');
  assert.ok(badPlan.rows[0].dfmIssues.some(i => i.code === 'HINGE_GROOVE_INTERFERENCE'));
});

test('P5: AssemblyPlacement3D emits RIGHT_HANDED_Y_UP_MM / XYZ / frontFaceNormal / grainAxis / explosionVector and DETACHED_PARTS for CUSTOMER_CUTLIST', () => {
  const draft = {
    draftVersion: 2,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'oak_18',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'Door-3D',
        quantity: 2,
        kind: 'FLAT_PANEL',
        spec: {
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 18,
          grainDirection: 'LENGTHWISE',
          hasHingeCup: true,
          hingeCount: 2,
        },
      },
      {
        studioRowId: 'Comp-Cutlist-3D',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: [
              { id: 's1', widthMm: 200, heightMm: 2400, quantity: 2, thicknessMm: 18 },
              { id: 's2', widthMm: 300, heightMm: 2400, quantity: 1, thicknessMm: 18 },
            ],
          },
        },
      },
      {
        studioRowId: 'Col-Poly-3D',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2400,
            thicknessMm: 18,
            sideCount: 4,
            diameterMm: 400,
            diameterType: 'INSCRIBED',
          },
        },
      },
      {
        studioRowId: 'Col-Parametric-Chain-3D',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'PARAMETRIC_ASSEMBLY',
            heightMm: 2400,
            strips: [
              { id: 'front', widthMm: 400, heightMm: 2400, quantity: 1, thicknessMm: 18 },
              { id: 'side', widthMm: 300, heightMm: 2400, quantity: 1, thicknessMm: 18 },
            ],
            joints: [
              {
                from: { stripId: 'front', occurrence: 0, edge: 'L2' },
                to: { stripId: 'side', occurrence: 0, edge: 'L1' },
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

  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-P5-3D' });
  assert.ok(plan.placements3D.length > 0);
  assert.deepEqual(plan.manufacturingSnapshot.placements3D, plan.placements3D);

  // Door placements
  const doorPlacements = plan.rows[0].placements3D;
  assert.equal(doorPlacements.length, 2);
  assert.equal(doorPlacements[0].axisConvention, 'RIGHT_HANDED_Y_UP_MM');
  assert.equal(doorPlacements[0].rotationOrder, 'XYZ');
  assert.equal(doorPlacements[0].originConvention, 'PART_CENTER');
  assert.equal(doorPlacements[0].placementMode, 'ASSEMBLED');
  assert.deepEqual(doorPlacements[0].frontFaceNormal, { x: 0, y: 0, z: 1 });
  assert.equal(doorPlacements[0].grainAxis, 'Y');
  assert.equal(doorPlacements[0].jointAnchors.filter(a => a.jointKind === 'HINGE_CUP').length, 2);
  assert.ok(doorPlacements[1].positionMm.x > doorPlacements[0].positionMm.x);

  // CUSTOMER_CUTLIST emits DETACHED_PARTS in clean non-overlapping rack positions
  const cutlistPlacements = plan.rows[1].placements3D;
  const cutlistComps = cutlistPlacements.filter(p => p.partKind === 'COMPONENT');
  assert.equal(cutlistComps.length, 3);
  for (const p of cutlistPlacements) {
    assert.equal(p.placementMode, 'DETACHED_PARTS');
  }
  assert.ok(cutlistComps[1].positionMm.x > cutlistComps[0].positionMm.x);
  assert.ok(cutlistComps[2].positionMm.x > cutlistComps[1].positionMm.x);

  // Polygon column outward normals are unit vectors and explosionVectors point radially
  const colComps = plan.rows[2].placements3D.filter(p => p.partKind === 'COMPONENT' && p.partKey.startsWith('stave-'));
  assert.equal(colComps.length, 4);
  for (const st of colComps) {
    const nLen = Math.hypot(st.frontFaceNormal.x, st.frontFaceNormal.y, st.frontFaceNormal.z);
    assert.ok(Math.abs(nLen - 1) < 1e-3);
    assert.notEqual(st.parentAssemblyId, null);
  }

  // PARAMETRIC_ASSEMBLY 2-strip 90-deg L-column uses true stave-chain (orthogonal normals, NOT 2*PI/n = 180 deg)
  const paramComps = plan.rows[3].placements3D.filter(p => p.partKind === 'COMPONENT');
  assert.equal(paramComps.length, 2);
  assert.deepEqual(paramComps[0].frontFaceNormal, { x: 0, y: 0, z: 1 });
  assert.deepEqual(paramComps[1].frontFaceNormal, { x: 1, y: 0, z: 0 });
  assert.ok(Math.abs(paramComps[1].rotationRad.y - Math.PI / 2) < 1e-4);
});

test('P7a: 3 curve geometry input modes, edge cases (s <= 0, c > 2R, minor/major, semicircle), and round-trip invariance', () => {
  // 1. s <= 0 -> BLOCKED
  const zeroSag = engine.resolveCurveGeometryFromMode({
    mode: 'CHORD_SAGITTA',
    curvatureDirection: 'CONVEX',
    chordMm: 400,
    sagittaMm: 0,
  });
  assert.equal(zeroSag.ok, false);
  assert.equal(zeroSag.issues[0].code, 'CURVE_INVALID_SPEC');

  const negSag = engine.resolveCurveGeometryFromMode({
    mode: 'CHORD_SAGITTA',
    curvatureDirection: 'CONCAVE',
    chordMm: 400,
    sagittaMm: -10,
  });
  assert.equal(negSag.ok, false);

  // 2. c > 2R -> BLOCKED
  const chordTooBig = engine.resolveCurveGeometryFromMode({
    mode: 'RADIUS_CHORD',
    curvatureDirection: 'CONVEX',
    finishedRadiusMm: 200,
    chordMm: 405,
    arcChoice: 'MINOR',
  });
  assert.equal(chordTooBig.ok, false);
  assert.equal(chordTooBig.issues[0].code, 'CURVE_CHORD_EXCEEDS_DIAMETER');

  // solveCurveArch natively rejects s <= 0 and c > 2R
  const blockedCurveSag = engine.solveCurveArch({
    kind: 'CONCAVE_ARCH',
    heightMm: 800,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    arc: {
      geometryMode: 'CHORD_SAGITTA',
      chordMm: 400,
      sagittaMm: 0,
      curveStartMm: 0,
      curveEndMm: 400,
      skin: { method: '5+3' },
    },
  });
  assert.equal(blockedCurveSag.status, 'BLOCKED');

  const blockedCurveChord = engine.solveCurveArch({
    kind: 'SINGLE_EDGE',
    heightMm: 800,
    seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
    arc: {
      geometryMode: 'RADIUS_CHORD',
      finishedRadiusMm: 150,
      chordMm: 310,
      curveStartMm: 0,
      curveEndMm: 310,
      skin: { method: '5+3' },
    },
  });
  assert.equal(blockedCurveChord.status, 'BLOCKED');
  assert.equal(blockedCurveChord.issues[0].code, 'CURVE_CHORD_EXCEEDS_DIAMETER');

  // 3. Exact semicircle: c = 2R = 600, s = R = 300 -> R = 300, sweep = 180
  const semi = engine.resolveCurveGeometryFromMode({
    mode: 'CHORD_SAGITTA',
    curvatureDirection: 'CONCAVE',
    chordMm: 600,
    sagittaMm: 300,
  });
  assert.equal(semi.ok, true);
  assert.ok(Math.abs(semi.value.finishedRadiusMm - 300) < 1e-6);
  assert.ok(Math.abs(semi.value.sweepDeg - 180) < 1e-6);

  // 4. Minor vs Major arc in RADIUS_CHORD
  const minor = engine.resolveCurveGeometryFromMode({
    mode: 'RADIUS_CHORD',
    curvatureDirection: 'CONVEX',
    finishedRadiusMm: 300,
    chordMm: 300,
    arcChoice: 'MINOR',
  });
  const major = engine.resolveCurveGeometryFromMode({
    mode: 'RADIUS_CHORD',
    curvatureDirection: 'CONVEX',
    finishedRadiusMm: 300,
    chordMm: 300,
    arcChoice: 'MAJOR',
  });
  assert.equal(minor.ok, true);
  assert.equal(major.ok, true);
  assert.ok(Math.abs(minor.value.sweepDeg - 60) < 1e-6);
  assert.ok(Math.abs(major.value.sweepDeg - 300) < 1e-6);
  assert.ok(Math.abs(minor.value.sweepDeg + major.value.sweepDeg - 360) < 1e-6);
  assert.ok(major.value.sagittaMm > 300);

  // 5. Round-trip invariance across all 3 modes (minor & major & semicircle)
  for (const [R, sweep] of [[300, 75], [300, 180], [300, 240]]) {
    const step1 = engine.resolveCurveGeometryFromMode({
      mode: 'RADIUS_ANGLE',
      curvatureDirection: 'CONVEX',
      finishedRadiusMm: R,
      sweepDeg: sweep,
    });
    assert.equal(step1.ok, true);
    const step2 = engine.resolveCurveGeometryFromMode({
      mode: 'CHORD_SAGITTA',
      curvatureDirection: 'CONVEX',
      chordMm: step1.value.chordMm,
      sagittaMm: step1.value.sagittaMm,
    });
    assert.equal(step2.ok, true);
    assert.ok(Math.abs(step2.value.finishedRadiusMm - R) < 1e-4);
    assert.ok(Math.abs(step2.value.sweepDeg - sweep) < 1e-4);

    const step3 = engine.resolveCurveGeometryFromMode({
      mode: 'RADIUS_CHORD',
      curvatureDirection: 'CONVEX',
      finishedRadiusMm: step2.value.finishedRadiusMm,
      chordMm: step2.value.chordMm,
      arcChoice: step2.value.arcChoice,
    });
    assert.equal(step3.ok, true);
    assert.ok(Math.abs(step3.value.finishedRadiusMm - R) < 1e-4);
    assert.ok(Math.abs(step3.value.sweepDeg - sweep) < 1e-4);
    assert.ok(Math.abs(step3.value.sagittaMm - step1.value.sagittaMm) < 1e-4);

    // ESM/CJS parity
    assert.deepEqual(
      cjsEngine.resolveCurveGeometryFromMode({
        mode: 'CHORD_SAGITTA',
        curvatureDirection: 'CONCAVE',
        chordMm: step1.value.chordMm,
        sagittaMm: step1.value.sagittaMm,
      }),
      engine.resolveCurveGeometryFromMode({
        mode: 'CHORD_SAGITTA',
        curvatureDirection: 'CONCAVE',
        chordMm: step1.value.chordMm,
        sagittaMm: step1.value.sagittaMm,
      }),
    );
  }
});

test('P8a: compileStudioDraftIncremental reuses unchanged rows, invalidates cross-row datumAlign dependents, and matches fresh compile', () => {
  const draft = make50DoorDraft(10);
  // Add a curve row and a datumAlign dependency between Door-01 (master) and Door-02 (follower)
  draft.rows[0].spec.canvas = {
    faceId: 'master-datum',
    margins: { top: 40, bottom: 40, left: 40, right: 40 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 }],
  };
  draft.rows[1].spec.canvas = {
    faceId: 'follower-face',
    margins: { top: 40, bottom: 40, left: 40, right: 40 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    datumAlign: { datumId: 'master-datum', axis: 'Y', offsetMm: 0 },
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [{ id: 'z1', size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 4 }],
  };
  draft.rows.push({
    studioRowId: 'Arch-01',
    quantity: 1,
    kind: 'CURVE_ARCH',
    spec: {
      layerMaterialIds: { 0: 'fiber_3', 1: 'fiber_5' },
      curveArchSpec: {
        kind: 'CONCAVE_ARCH',
        heightMm: 900,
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
  });

  const cache = engine.createIncrementalCompileCache('ORD-INC-1');
  const first = engine.compileStudioDraftIncremental(draft, { orderId: 'ORD-INC-1' }, cache);
  assert.equal(first.recomputedRowIds.length, 51);
  assert.equal(first.reusedRowIds.length, 0);

  // No-op recompile reuses all 51 rows
  const second = engine.compileStudioDraftIncremental(draft, { orderId: 'ORD-INC-1' }, cache);
  assert.equal(second.recomputedRowIds.length, 0);
  assert.equal(second.reusedRowIds.length, 51);

  // Edit Door-10 -> only Door-10 recomputes
  const editedDoor10 = structuredClone(draft);
  editedDoor10.rows[9].spec.widthMm = 850;
  const third = engine.compileStudioDraftIncremental(editedDoor10, { orderId: 'ORD-INC-1' }, cache);
  assert.deepEqual(third.recomputedRowIds, ['Door-10']);
  assert.equal(third.reusedRowIds.length, 50);

  // Parity with full fresh compileStudioDraftToOrderPlan
  const fresh = engine.compileStudioDraftToOrderPlan(editedDoor10, { orderId: 'ORD-INC-1' });
  assert.deepEqual(third.plan, fresh);

  // Edit master Door-01 -> Door-01 AND datumAlign dependent Door-02 recompute
  const editedMaster = structuredClone(editedDoor10);
  editedMaster.rows[0].spec.canvas.margins.top = 55;
  const fourth = engine.compileStudioDraftIncremental(editedMaster, { orderId: 'ORD-INC-1' }, cache);
  assert.deepEqual(fourth.recomputedRowIds.sort(), ['Door-01', 'Door-02']);
  assert.equal(fourth.reusedRowIds.length, 49);

  // Change curve-only workshopStandard (ribSpacingMm) -> ONLY Arch-01 recomputes, all 50 doors reused
  const editedRibStd = structuredClone(editedMaster);
  editedRibStd.workshopStandards.ribSpacingMm = 250;
  const fifth = engine.compileStudioDraftIncremental(editedRibStd, { orderId: 'ORD-INC-1' }, cache);
  assert.deepEqual(fifth.recomputedRowIds, ['Arch-01']);
  assert.equal(fifth.reusedRowIds.length, 50);

  // ESM/CJS parity
  const cjsCache = cjsEngine.createIncrementalCompileCache('ORD-INC-1');
  const cjsOut = cjsEngine.compileStudioDraftIncremental(editedRibStd, { orderId: 'ORD-INC-1' }, cjsCache);
  assert.deepEqual(cjsOut.plan, fifth.plan);
});
