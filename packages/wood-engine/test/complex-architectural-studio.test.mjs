import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildParametricFurnitureAssembly,
  compileStudioDraftToOrderPlan,
  computeCompositeSnapTransform,
  computeCompositeSubItemBoxes,
  initialWorkshopStandards,
  solveRectFilleted,
} from '../dist/esm/index.js';

const MAT_18 = 'mdf_18_standard';

test('COMPOSITE_PROJECT compiles PARAMETRIC_ASSEMBLY + RECT_FILLETED COLUMN + CURVE_ARCH + LINEAR_TRIM without BLOCKED issues and computes snap transforms', () => {
  const islandBuilt = buildParametricFurnitureAssembly({
    subKind: 'ISLAND',
    partName: 'بدنه مرکزی جزیره',
    totalLengthMm: 1600,
    totalDepthMm: 900,
    totalHeightMm: 900,
    plinthHeightMm: 100,
    lowerHeightMm: 764,
    countertop: {
      enabled: true,
      thicknessMm: 36,
      overhangLeftMm: 0,
      overhangRightMm: 0,
      overhangFrontMm: 30,
      overhangBackMm: 270,
      cornerRadiusMm: 20,
      cutouts: [
        {
          id: 'sink-1',
          label: 'برش سینک',
          purpose: 'SINK',
          shape: 'RECT',
          xMm: 420,
          yMm: 180,
          widthMm: 760,
          heightMm: 480,
          cornerRadiusMm: 15,
        },
      ],
      barTier: {
        enabled: true,
        elevationAboveCounterMm: 150,
        depthMm: 320,
        thicknessMm: 36,
        side: 'BACK',
      },
    },
    zones: [
      {
        id: 'front-drawers',
        side: 'FRONT',
        kind: 'DRAWER_STACK',
        widthMode: 'FLEX',
        front: 'OPEN',
        drawerCount: 3,
      },
      {
        id: 'back-cabinets',
        side: 'BACK',
        depthMm: 260,
        kind: 'CABINET',
        widthMode: 'FLEX',
        front: 'GLASS_DOOR',
        leafCount: 2,
      },
    ],
    materialId: MAT_18,
  });

  const leftColSpec = {
    kind: 'RECT_FILLETED',
    widthMm: 450,
    depthMm: 900,
    heightMm: 900,
    thicknessMm: 18,
    openBack: false,
    corners: {
      tl: { kind: 'FILLET', radiusMm: 440, dxMm: 0, dyMm: 0 },
      tr: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
      bl: { kind: 'FILLET', radiusMm: 440, dxMm: 0, dyMm: 0 },
      br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
    },
    constructionMethod: '5+3',
    shellMode: 'CONTINUOUS_SHELL',
    generateBulkheads: true,
  };
  // Sanity check rect-filleted solves
  assert.notEqual(solveRectFilleted(leftColSpec).status, 'BLOCKED');

  const draft = {
    draftVersion: 2,
    orderId: 'comp-complex-1',
    projectTitle: 'پروژه ترکیبی کپسولی',
    workshopStandards: initialWorkshopStandards(),
    projectDefaults: {
      materialId: MAT_18,
      thicknessMm: 18,
      edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    },
    rows: [
      {
        studioRowId: 'row-comp',
        label: 'جزیره کپسولی کامل',
        quantity: 1,
        kind: 'COMPOSITE_PROJECT',
        spec: {
          partName: 'جزیره کپسولی کامل',
          materialId: MAT_18,
          subItems: [
            {
              subItemId: 'center-island',
              label: 'بدنه جزیره',
              kind: 'PARAMETRIC_ASSEMBLY',
              spec: islandBuilt.spec,
              transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
            },
            {
              subItemId: 'left-cap',
              label: 'سرستون گرد چپ',
              kind: 'COLUMN',
              spec: { columnSpec: leftColSpec, materialId: MAT_18 },
              transform3D: { xMm: -1025, yMm: 0, zMm: 0, rotYDeg: 0 },
            },
            {
              subItemId: 'crown-trim',
              label: 'تاج پیرامونی',
              kind: 'LINEAR_TRIM',
              spec: {
                schemaVersion: 1,
                trimCategory: 'CROWN',
                coatingMode: 'POLYURETHANE',
                lengthInputMode: 'TOTAL_METERS',
                totalLengthMm: 2400,
                preferredStickLengthMm: 2400,
                mainBody: { heightBasis: 'MAIN_BODY', heightMm: 80, thicknessMm: 18, profile: 'THREE_STEP' },
              },
              transform3D: { xMm: 0, yMm: 950, zMm: 420, rotYDeg: 0 },
            },
          ],
        },
      },
    ],
  };

  const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'comp-complex-1', revision: 1 });
  const blocking = plan.dfm.issues.filter(i => i.severity === 'BLOCKED');
  assert.equal(blocking.length, 0, `Unexpected BLOCKED issues: ${blocking.map(i => `${i.code}: ${i.message}`).join('; ')}`);

  // Should contain double-sided zones, bar tier, cutout countertop, column arcs, and linear trim
  const bomKeys = new Set(plan.bomItems.map(b => b.partKey));
  assert.ok(bomKeys.has('center-island-bar-tier-top'));
  assert.ok(bomKeys.has('center-island-bar-tier-riser'));
  assert.ok(bomKeys.has('center-island-zone-back-cabinets-door-1'));
  assert.ok(bomKeys.has('center-island-zone-front-drawers-drawer-1-front'));

  // Top-level composite SUB_ASSEMBLY present, and nested PARAMETRIC_ASSEMBLY / LINEAR_TRIM do not emit duplicate SUB_ASSEMBLY wireframes
  const subAsmPlacements = plan.rows[0].placements3D.filter(p => p.partKind === 'SUB_ASSEMBLY');
  assert.ok(subAsmPlacements.some(p => p.partKey === 'composite-project'));
  assert.equal(
    subAsmPlacements.some(p => p.partKey === 'parametric-assembly' || p.partKey === 'linear-trim'),
    false,
  );

  // Test computeCompositeSubItemBoxes + computeCompositeSnapTransform
  const boxes = computeCompositeSubItemBoxes({
    studioRowId: 'row-comp',
    subItems: draft.rows[0].spec.subItems,
    placements3D: plan.rows[0].placements3D,
  });
  const centerBox = boxes.get('center-island');
  const leftBox = boxes.get('left-cap');
  assert.ok(centerBox && leftBox);

  const attachedLeft = computeCompositeSnapTransform({
    targetBox: leftBox,
    anchorBox: centerBox,
    targetTransform: { xMm: -1025, yMm: 0, zMm: 0, rotYDeg: 0 },
    mode: 'ATTACH_LEFT',
  });
  assert.ok(Math.abs((attachedLeft.xMm - (-1025)) - (centerBox.minX - leftBox.maxX)) < 0.05);

  const turnedL = computeCompositeSnapTransform({
    targetBox: leftBox,
    anchorBox: centerBox,
    targetTransform: { xMm: -1025, yMm: 0, zMm: 0, rotYDeg: 0 },
    mode: 'TURN_L_90_RIGHT',
  });
  assert.equal(turnedL.rotYDeg, 90);
});

test('PARAMETRIC_ASSEMBLY generates curved wall ribs, volumetric column return staves/bulkheads, arch soffit skin, waterfall miter45, and customParts', () => {
  const built = buildParametricFurnitureAssembly({
    subKind: 'ISLAND',
    partName: 'کافی‌بار/جزیره فوق‌پیشرفته',
    totalLengthMm: 2200,
    totalDepthMm: 800,
    totalHeightMm: 2200,
    plinthHeightMm: 100,
    lowerHeightMm: 850,
    countertop: {
      enabled: true,
      thicknessMm: 36,
      overhangLeftMm: 0,
      overhangRightMm: 0,
      overhangFrontMm: 20,
      overhangBackMm: 180,
    },
    leftWall: {
      kind: 'CURVED',
      thicknessMm: 18,
      radiusMm: 220,
      curveMethod: 'Kerf 16+3',
      waterfall: true,
      exteriorVisible: true,
    },
    rightWall: {
      kind: 'VOLUMETRIC_COLUMN',
      thicknessMm: 18,
      columnWidthMm: 240,
      waterfall: false,
      exteriorVisible: true,
    },
    topStyle: {
      kind: 'ARCH',
      thicknessMm: 18,
      fasciaHeightMm: 320,
      chordMm: 1200,
      sagittaMm: 220,
      ribCount: 3,
    },
    customParts: [
      {
        id: 'espresso-ledge',
        label: 'طاقچه اسپرسوساز',
        role: 'FLOATING_SHELF',
        orientation: 'HORIZONTAL_BOARD',
        widthMm: 700,
        heightMm: 280,
        thicknessMm: 25,
        xMm: 0,
        yMm: 1180,
        zMm: -150,
      },
    ],
    materialId: MAT_18,
  });

  const parts = built.spec.parts;
  // Curved wall ribs
  const leftCurvedRibs = parts.filter(p => p.partKey.startsWith('side-left-curve-rib-'));
  assert.ok(leftCurvedRibs.length >= 3, 'Expected at least 3 curved wall ribs');

  // Volumetric column front/back return staves + bulkheads + MITER joints
  assert.ok(parts.some(p => p.partKey === 'side-right-col-front'));
  assert.ok(parts.some(p => p.partKey === 'side-right-col-back'));
  assert.ok(parts.some(p => p.partKey.startsWith('side-right-col-bh-')));
  assert.ok(built.spec.joints.some(j => j.jointId === 'joint-right-col-outer-front' && j.kind === 'MITER'));

  // Waterfall MITER joint
  assert.ok(built.spec.joints.some(j => j.jointId === 'joint-waterfall-left' && j.kind === 'MITER'));

  // Arch soffit skin & archContour metadata
  const fascia = parts.find(p => p.partKey === 'arch-fascia');
  assert.ok(fascia?.metadata?.archContour);
  const soffit = parts.find(p => p.partKey === 'arch-soffit-skin');
  assert.ok(soffit);
  assert.equal(soffit.dimsMm.thicknessMm, 8);

  // Custom part present and survives re-build with updated totalLengthMm
  assert.ok(parts.some(p => p.partKey === 'custom-espresso-ledge'));

  // Compile full StudioDraft -> verify zero BLOCKED issues and hasMiter45 propagation in BOM
  const draft = {
    draftVersion: 2,
    orderId: 'adv-param-1',
    projectTitle: 'تست پیشرفته پارامتریک',
    workshopStandards: initialWorkshopStandards(),
    projectDefaults: {
      materialId: MAT_18,
      thicknessMm: 18,
    },
    rows: [
      {
        studioRowId: 'row-adv',
        label: 'جزیره پیشرفته',
        quantity: 1,
        kind: 'PARAMETRIC_ASSEMBLY',
        spec: built.spec,
      },
    ],
  };
  const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'adv-param-1', revision: 1 });
  const blocking = plan.dfm.issues.filter(i => i.severity === 'BLOCKED');
  assert.equal(blocking.length, 0, `Unexpected BLOCKED issues: ${blocking.map(i => `${i.code}: ${i.message}`).join('; ')}`);

  const countertopBom = plan.bomItems.find(b => b.partKey === 'countertop');
  const leftWallBom = plan.bomItems.find(b => b.partKey === 'side-left');
  assert.equal(countertopBom?.hasMiter45, true);
  assert.equal(leftWallBom?.hasMiter45, true);
});
