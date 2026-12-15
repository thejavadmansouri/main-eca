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
      verifiedBy: 'qa-acceptance',
      verifiedAt: '2026-12-13T02:00:00Z',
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
        materialIds: ['oak_18', 'walnut_18', 'raw_mdf_16', 'sub_mdf_16'],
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
      oak_18: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      walnut_18: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      fiber_5: {
        minRadiusMm: 200,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.5,
        bendable: true,
        structuralGrade: 'HDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      fiber_3: {
        minRadiusMm: 180,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0.1,
        veneerMm: 0.5,
        bendable: true,
        structuralGrade: 'HDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: { standards: verified },
    ...overrides,
  };
}

function makeFaceCanvas(faceId, profile, opts = {}) {
  return {
    faceId,
    margins: opts.margins ?? { top: 45, bottom: 45, left: 45, right: 45 },
    offsetX: opts.offsetX ?? 0,
    offsetY: opts.offsetY ?? 0,
    mirror: 'NONE',
    symmetric: opts.symmetric ?? true,
    split: opts.split ?? 'VERTICAL',
    dividerMm: opts.dividerMm ?? 0,
    zones: opts.zones ?? [
      {
        id: `${faceId}-z1`,
        size: { unit: 'FLEX', weight: 1 },
        profile,
        depthMm: opts.depthMm ?? 4,
      },
    ],
  };
}

function make6RowAcceptanceDraft({ pressOversizeMm = 10, standards = makeCalibratedStandards() } = {}) {
  const octagonProfiles = [
    ['SHAKER', 4, 'MATTE_PU', 'LENGTHWISE', 'POLYURETHANE_PAINT'],
    ['DOUBLE_FRAME', 4, 'MATTE_PU', 'WIDTHWISE', 'POLYURETHANE_PAINT'],
    ['FLUTED', 3.5, 'SATIN_PU', 'LENGTHWISE', 'POLYURETHANE_PAINT'],
    ['HORIZONTAL_GROOVE', 3.5, 'SATIN_PU', 'WIDTHWISE', 'POLYURETHANE_PAINT'],
    ['SHAKER', 4, 'MATTE_PU', 'LENGTHWISE', 'POLYURETHANE_PAINT'],
    ['ARCH', 4, 'MATTE_PU', 'WIDTHWISE', 'POLYURETHANE_PAINT'],
    ['GLASS', 3, 'MATTE_PU', 'LENGTHWISE', 'POLYURETHANE_PAINT'],
    ['FLAT', 0, 'RAW', 'NONE', undefined],
  ];

  const faceOverrides = {};
  for (let i = 0; i < 8; i++) {
    const faceName = `F${i + 1}`;
    const [profile, depthMm, finish, grainDirection, routeProfile] = octagonProfiles[i];
    faceOverrides[`face-${i}`] = {
      faceId: faceName,
      role: i === 7 ? 'HIDDEN_WALL' : 'VISIBLE_FACADE',
      canvas: makeFaceCanvas(faceName, profile, { depthMm }),
      ...(i === 0 ? { materialId: 'walnut_18', materialType: 'ام‌دی‌اف گردو ۱۸ میل' } : {}),
      finish,
      grainDirection,
      bookmatchGroup: 'bm-oct-8',
      grainSequence: i + 1,
      ...(routeProfile ? { routeProfile } : {}),
    };
  }

  return {
    draftVersion: 2,
    draftId: 'draft-phase2-6row',
    orderId: 'ORD-P2-6ROW',
    workshopStandards: standards,
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'VALUE', value: pressOversizeMm },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      edgeBandsMm: { state: 'EXPLICIT_ZERO' },
    },
    rows: [
      // 1. Door (FLAT_PANEL, FaceCanvas + hinge cups + handle + inherited oversize)
      {
        studioRowId: 'Row1-Door',
        rowOrder: 0,
        label: 'درب تمام‌قد لابی',
        quantity: 2,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          partName: 'درب تمام‌قد لابی',
          widthMm: 800,
          heightMm: 2000,
          thicknessMm: 18,
          grainDirection: 'LENGTHWISE',
          pressOversizePerSideMm: { state: 'INHERITED' },
          cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
          hasHingeCup: true,
          hingeCount: 4,
          hingeSide: 'left',
          hingeCupDepthMm: 12.5,
          canvas: makeFaceCanvas('door-front', 'SHAKER', { depthMm: 3 }),
        },
        options: {
          'hardware.handleType': { state: 'VALUE', value: 'two_hole_160' },
          'hardware.handlePosition': { state: 'VALUE', value: 'left' },
          'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
        },
      },

      // 2. Drawer (FLAT_PANEL, asymmetric margins + EXPLICIT_ZERO oversize)
      {
        studioRowId: 'Row2-Drawer',
        rowOrder: 1,
        label: 'کشو ابزار نامتقارن',
        quantity: 3,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DRAWER',
          partName: 'کشو ابزار نامتقارن',
          widthMm: 596,
          heightMm: 196,
          thicknessMm: 18,
          grainDirection: 'WIDTHWISE',
          pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          edgeBandsMm: { state: 'VALUE', value: { L1: 1, L2: 1, W1: 2, W2: 1 } },
          canvas: makeFaceCanvas('drawer-front', 'DOUBLE_FRAME', {
            symmetric: false,
            margins: { top: 22, bottom: 38, left: 30, right: 44 },
            offsetX: 6,
            offsetY: -4,
            depthMm: 3,
          }),
        },
      },

      // 3. Composite 13-pc Column (CUSTOMER_CUTLIST -> DETACHED_PARTS rack)
      {
        studioRowId: 'Row3-Composite-13pc',
        rowOrder: 2,
        label: 'ستون ترکیبی ۱۳ تکه مشتری',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          partName: 'ستون ترکیبی ۱۳ تکه مشتری',
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: [
              { id: 'strip-main', widthMm: 300, heightMm: 2000, quantity: 4, thicknessMm: 18, faceRole: 'VISIBLE_FACADE' },
              { id: 'strip-side', widthMm: 220, heightMm: 2000, quantity: 4, thicknessMm: 18, faceRole: 'VISIBLE_FACADE' },
              { id: 'strip-core', widthMm: 180, heightMm: 2000, quantity: 3, thicknessMm: 18, faceRole: 'HIDDEN_WALL' },
              { id: 'strip-back', widthMm: 150, heightMm: 2000, quantity: 2, thicknessMm: 18, faceRole: 'HIDDEN_WALL' },
            ],
          },
        },
      },

      // 4. 8-Sided Column (REGULAR, sideCount: 8, independent F1..F8 FaceCanvases)
      {
        studioRowId: 'Row4-Octagon-8',
        rowOrder: 3,
        label: 'ستون هشت‌ضلعی نمای اصلی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          partName: 'ستون هشت‌ضلعی نمای اصلی',
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 2000,
            thicknessMm: 18,
            sideCount: 8,
            diameterMm: 600,
            diameterType: 'INSCRIBED',
          },
          faceOverrides,
        },
      },

      // 5. Concave Arch 5+3 staggered seams
      {
        studioRowId: 'Row5-Concave-5plus3',
        rowOrder: 4,
        label: 'قوس مقعر ۵+۳ با درز پلکانی',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          partName: 'قوس مقعر ۵+۳ با درز پلکانی',
          layerMaterialIds: { 0: 'fiber_3', 1: 'fiber_5' },
          layerMaterialTypes: { 0: 'فیبر خم ۳ میل', 1: 'فیبر ۵ میل مغزی' },
          layerSheetIds: { 0: 'sheet_3mm', 1: 'sheet_5mm' },
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 900,
              curveStartMm: 0,
              curveEndMm: 1200,
              sweepDeg: 180,
              curvatureDirection: 'CONCAVE',
              skin: { method: '5+3' },
            },
          },
        },
      },

      // 6. Double-Edge SEGMENTED_FACETED Arch
      {
        studioRowId: 'Row6-DoubleEdge-Seg',
        rowOrder: 5,
        label: 'قوس دولبه چندضلعی',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          partName: 'قوس دولبه چندضلعی',
          curveArchSpec: {
            kind: 'DOUBLE_EDGE',
            heightMm: 900,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 320,
              curveStartMm: 0,
              curveEndMm: 450,
              sweepDeg: 90,
              curvatureDirection: 'CONVEX',
              skin: {
                method: 'SEGMENTED_FACETED',
                segmentCount: 6,
                segmentThicknessMm: 18,
                grainDirection: 'LENGTHWISE',
              },
            },
            secondArc: {
              finishedRadiusMm: 280,
              curveStartMm: 0,
              curveEndMm: 400,
              sweepDeg: 90,
              curvatureDirection: 'CONCAVE',
              skin: {
                method: 'SEGMENTED_FACETED',
                segmentCount: 5,
                segmentThicknessMm: 18,
                grainDirection: 'LENGTHWISE',
              },
            },
          },
        },
      },
    ],
  };
}

test('Acceptance 1-6: Combined 6-row mixed order compiles cleanly with full BOM, Nesting, 3D Placement, Snapshot v2 & ESM/CJS parity', () => {
  const draft = make6RowAcceptanceDraft({ pressOversizeMm: 10 });
  const plan = engine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-P2-6ROW' });

  assert.equal(plan.dfm.status, 'OK', `Expected OK DFM, got: ${JSON.stringify(plan.dfm.issues)}`);
  assert.equal(plan.rows.length, 6);

  // Row 1: Door — inherited 10mm press oversize (+20mm), minus 4mm edge bands (2+2) = 816 x 2016
  const doorRow = plan.rows[0];
  assert.equal(doorRow.bomItems.length, 1);
  assert.equal(doorRow.bomItems[0].cutDims.widthMm, 816);
  assert.equal(doorRow.bomItems[0].cutDims.heightMm, 2016);
  assert.equal(doorRow.bomItems[0].quantity, 2);
  assert.ok(doorRow.bomItems[0].cncOps.some(op => op.type === 'FACE_ZONE' && op.profile === 'SHAKER'));
  assert.ok(doorRow.bomItems[0].cncOps.some(op => op.type === 'HANDLE_PREP' && op.handleType === 'two_hole_160'));
  assert.equal(doorRow.placements3D[0].jointAnchors.filter(a => a.jointKind === 'HINGE_CUP').length, 4);

  // Row 2: Drawer — asymmetric margins + EXPLICIT_ZERO press oversize, edgeBands (L1=1,L2=1 -> -2; W1=2,W2=1 -> -3)
  const drawerRow = plan.rows[1];
  assert.equal(drawerRow.bomItems[0].cutDims.widthMm, 594);
  assert.equal(drawerRow.bomItems[0].cutDims.heightMm, 193);
  assert.equal(drawerRow.resolvedFaceCanvases[0].innerFrame.xMm, 36);
  assert.equal(drawerRow.resolvedFaceCanvases[0].innerFrame.yMm, 18);
  assert.equal(drawerRow.resolvedFaceCanvases[0].innerFrame.widthMm, 522);
  assert.equal(drawerRow.resolvedFaceCanvases[0].innerFrame.heightMm, 136);

  // Row 3: Composite 13-pc Column (CUSTOMER_CUTLIST) -> DETACHED_PARTS rack without overlap, 13 physical pieces
  const compRow = plan.rows[2];
  const compPhysicalComps = compRow.bomItems.filter(b => b.partKind === 'COMPONENT');
  const totalCompPieces = compPhysicalComps.reduce((sum, b) => sum + b.quantity, 0);
  assert.equal(totalCompPieces, 13);
  assert.ok(compPhysicalComps.some(b => b.materialRole === 'VISIBLE_FACADE'));
  assert.ok(compPhysicalComps.some(b => b.materialRole === 'HIDDEN_SUBSTRUCTURE'));
  const compPlacements = compRow.placements3D.filter(p => p.partKind === 'COMPONENT');
  assert.equal(compPlacements.length, 13);
  for (const p of compRow.placements3D) {
    assert.equal(p.placementMode, 'DETACHED_PARTS');
  }
  for (let i = 1; i < compPlacements.length; i++) {
    assert.ok(
      compPlacements[i].positionMm.x > compPlacements[i - 1].positionMm.x,
      `DETACHED_PARTS rack item ${i} must not overlap previous item`,
    );
  }

  // Row 4: 8-Sided Column -> independent F1..F8 FaceCanvases, cncOps, route, dfm, bulkheads, SUB_ASSEMBLY excluded
  const octRow = plan.rows[3];
  assert.equal(octRow.resolvedFaceCanvases.length, 8);
  assert.deepEqual(
    octRow.resolvedFaceCanvases.map(fc => fc.faceId),
    ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'],
  );
  assert.equal(octRow.resolvedFaceCanvases[0].materialId, 'walnut_18');
  assert.equal(octRow.resolvedFaceCanvases[0].finish, 'MATTE_PU');
  assert.equal(octRow.resolvedFaceCanvases[2].finish, 'SATIN_PU');
  assert.ok(octRow.resolvedFaceCanvases[0].route.stations.includes('PAINT'));
  assert.ok(!octRow.resolvedFaceCanvases[7].route.stations.includes('PAINT'));
  assert.ok(octRow.resolvedFaceCanvases[0].cncOps.some(op => op.type === 'FACE_ZONE' && op.profile === 'SHAKER'));
  assert.ok(octRow.resolvedFaceCanvases[2].cncOps.some(op => op.type === 'FACE_ZONE' && op.profile === 'FLUTED'));
  const octStaves = octRow.bomItems.filter(b => b.partKind === 'COMPONENT' && b.partKey.startsWith('stave-'));
  const octBulkheads = octRow.bomItems.filter(b => b.partKind === 'COMPONENT' && b.partKey.startsWith('bulkhead-'));
  assert.equal(octStaves.length, 8);
  assert.ok(octBulkheads.length > 0);
  assert.equal(octStaves.find(s => s.faceId === 'F8').materialRole, 'HIDDEN_SUBSTRUCTURE');
  assert.equal(octRow.dfmStatus, 'OK');

  // Row 5: Concave Arch 5+3 staggered seams + ribs + studs + auxiliary double studs + radial AssemblyPlacement3D
  const concaveRow = plan.rows[4];
  assert.equal(concaveRow.curveDevelopments[0].curvatureDirection, 'CONCAVE');
  assert.equal(concaveRow.curveDevelopments[0].method, '5+3');
  assert.equal(concaveRow.seamPlacements.length, 2);
  assert.ok(concaveRow.seamPlacements[0].seams.length >= 1);
  assert.ok(concaveRow.seamPlacements[1].seams.length >= 1);
  assert.ok(concaveRow.seamPlacements[0].minAchievedStaggerMm >= 300);
  assert.ok(concaveRow.seamPlacements.some(sp => (sp.auxiliaryStuds?.length ?? 0) > 0));
  assert.ok(concaveRow.bomItems.some(b => b.materialRole === 'VISIBLE_FACADE' && b.materialId === 'fiber_3'));
  assert.ok(concaveRow.bomItems.some(b => b.materialRole === 'LAMINATION_CORE' && b.materialId === 'fiber_5'));
  assert.ok(concaveRow.bomItems.some(b => b.partKey.includes('-aux-stud-') && b.materialRole === 'HIDDEN_SUBSTRUCTURE'));
  assert.ok(concaveRow.bomItems.some(b => b.partKey.includes('-rib-') && b.materialRole === 'HIDDEN_SUBSTRUCTURE'));
  assert.ok(concaveRow.bomItems.some(b => b.partKey.includes('-stud-') && b.materialRole === 'HIDDEN_SUBSTRUCTURE'));
  const concaveSkinPlacements = concaveRow.placements3D.filter(p => p.partKey.includes('-layer-'));
  assert.ok(concaveSkinPlacements.length >= 4);
  for (const sp of concaveSkinPlacements) {
    assert.ok(Math.hypot(sp.explosionVector.dx, sp.explosionVector.dy, sp.explosionVector.dz) > 0);
  }

  // Row 6: Double-Edge SEGMENTED_FACETED Arch -> both arcs (6 + 5 = 11 staves), roles, SUB_ASSEMBLY
  const doubleRow = plan.rows[5];
  assert.equal(doubleRow.curveDevelopments[0].kind, 'DOUBLE_EDGE');
  assert.equal(doubleRow.curveDevelopments[0].arcs.length, 2);
  const arc0Staves = doubleRow.bomItems.filter(b => b.partKey.startsWith('arc0-stave-'));
  const arc1Staves = doubleRow.bomItems.filter(b => b.partKey.startsWith('arc1-stave-'));
  assert.equal(arc0Staves.length, 6);
  assert.equal(arc1Staves.length, 5);
  assert.ok(doubleRow.bomItems.some(b => b.partKind === 'SUB_ASSEMBLY' && b.sheetNestable === false && b.materialCostExempt === true));
  assert.ok(doubleRow.placements3D.some(p => p.partKey.startsWith('arc1-stave-')));

  // Nesting parity across all eligible physical pieces
  const nestingParts = engine.canonicalizeOrderPlanForNesting(plan);
  const subAssemblies = plan.bomItems.filter(b => b.partKind === 'SUB_ASSEMBLY');
  assert.equal(subAssemblies.length, 4); // Rows 3, 4, 5, 6 each have 1 SUB_ASSEMBLY
  for (const sub of subAssemblies) {
    assert.equal(nestingParts.some(np => np.partId === sub.partId), false, 'SUB_ASSEMBLY must be excluded from nesting');
  }
  const eligibleBom = plan.bomItems.filter(b => b.partKind !== 'SUB_ASSEMBLY' && b.sheetNestable && !b.materialCostExempt);
  assert.equal(nestingParts.length, eligibleBom.length);

  // Verify 0.1mm rounding, material roles, studioRowId/partId, CNC ops, routes parity
  const rolesSeen = new Set(nestingParts.map(p => p.materialRole));
  assert.ok(rolesSeen.has('VISIBLE_FACADE'));
  assert.ok(rolesSeen.has('HIDDEN_SUBSTRUCTURE'));
  assert.ok(rolesSeen.has('LAMINATION_CORE'));
  for (let i = 0; i < eligibleBom.length; i++) {
    const bom = eligibleBom[i];
    const np = nestingParts[i];
    assert.equal(np.partId, bom.partId);
    assert.equal(np.studioRowId, bom.studioRowId);
    assert.equal(np.materialId, bom.materialId);
    assert.equal(np.materialRole, bom.materialRole);
    assert.deepEqual(np.cutDims, bom.cutDims);
    assert.equal(Math.round(np.cutDims.widthMm * 10), Math.round(bom.cutDims.widthMm * 10));
    assert.equal(Math.round(np.cutDims.heightMm * 10), Math.round(bom.cutDims.heightMm * 10));
    assert.deepEqual(np.cncOps, bom.cncOps);
    assert.deepEqual(np.route, bom.route);
  }

  // OrderSnapshot v2 round-trip preserves independent F1..F8 resolvedFaceCanvases and placements3D
  const snap = engine.createOrderSnapshot(plan.orderId, {
    workshopStandardsSnapshot: plan.workshopStandards,
    approvedPartsSnapshot: plan.approvedPartsSnapshot,
    manufacturingSnapshot: plan.manufacturingSnapshot,
  });
  const readBack = engine.readOrderSnapshot(JSON.stringify(snap));
  assert.equal(readBack.kind, 'APPROVED');
  assert.equal(readBack.schemaVersion, 3);
  const octCanvases = readBack.snapshot.manufacturingSnapshot.resolvedFaceCanvases.filter(
    fc => fc.studioRowId === 'Row4-Octagon-8',
  );
  assert.equal(octCanvases.length, 8);
  assert.deepEqual(
    octCanvases.map(fc => fc.faceId),
    ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'],
  );
  assert.equal(readBack.snapshot.manufacturingSnapshot.placements3D.length, plan.placements3D.length);

  // ESM vs CJS parity
  const cjsPlan = cjsEngine.compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-P2-6ROW' });
  assert.deepEqual(cjsPlan, plan);
  assert.equal(
    cjsEngine.canonicalPayloadHash(cjsPlan),
    engine.canonicalPayloadHash(plan),
  );
});

test('Acceptance Inheritance Isolation: pressOversizePerSideMm updates inherited Door while preserving EXPLICIT_ZERO Drawer, and ribSpacingMm leaves FLAT_PANEL hashes untouched', () => {
  const draft10 = make6RowAcceptanceDraft({ pressOversizeMm: 10 });
  const draft15 = make6RowAcceptanceDraft({ pressOversizeMm: 15 });

  const plan10 = engine.compileStudioDraftToOrderPlan(draft10, { orderId: 'ORD-P2-INH' });
  const plan15 = engine.compileStudioDraftToOrderPlan(draft15, { orderId: 'ORD-P2-INH' });

  // Door inherits pressOversizePerSideMm: 816 -> 826 (+10mm total for +5mm per side)
  assert.equal(plan10.rows[0].bomItems[0].cutDims.widthMm, 816);
  assert.equal(plan15.rows[0].bomItems[0].cutDims.widthMm, 826);
  assert.notEqual(plan10.rows[0].rowEngineeringHash, plan15.rows[0].rowEngineeringHash);

  // Drawer has EXPLICIT_ZERO: cutDims and BOM remain untouched
  assert.equal(plan10.rows[1].bomItems[0].cutDims.widthMm, 594);
  assert.equal(plan15.rows[1].bomItems[0].cutDims.widthMm, 594);
  assert.deepEqual(plan10.rows[1].bomItems, plan15.rows[1].bomItems);

  // Curve rows remain untouched when pressOversizePerSideMm changes
  assert.equal(plan10.rows[4].rowEngineeringHash, plan15.rows[4].rowEngineeringHash);
  assert.equal(plan10.rows[5].rowEngineeringHash, plan15.rows[5].rowEngineeringHash);

  // Unrelated ribSpacingMm change leaves both FLAT_PANEL engineering hashes untouched while recomputing curves
  const draftRib = make6RowAcceptanceDraft({ pressOversizeMm: 10 });
  draftRib.workshopStandards.ribSpacingMm = 300;
  const planRib = engine.compileStudioDraftToOrderPlan(draftRib, { orderId: 'ORD-P2-INH' });

  assert.equal(plan10.rows[0].rowEngineeringHash, planRib.rows[0].rowEngineeringHash);
  assert.equal(plan10.rows[1].rowEngineeringHash, planRib.rows[1].rowEngineeringHash);
  assert.notEqual(plan10.rows[4].rowEngineeringHash, planRib.rows[4].rowEngineeringHash);
});
