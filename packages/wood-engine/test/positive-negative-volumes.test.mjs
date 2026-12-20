import test from 'node:test';
import assert from 'node:assert/strict';
import {
  solvePositiveVolumes,
  solveSurfaceSpec,
  solveFaceFeatures,
  compileStudioDraftToOrderPlan,
  buildKardoSampleRow,
  initialWorkshopStandards,
} from '../dist/esm/index.js';

function baseStandards() {
  return initialWorkshopStandards();
}

test('T-VOL-01: RAISED_PAD (GLUE_PRESS & SCREW_HIDDEN) emits 1 SHEET_PART with GLUE station', () => {
  const plan = compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: baseStandards(),
      projectDefaults: { materialId: 'mdf_18_raw', thicknessMm: 18 },
      rows: [
        {
          studioRowId: 'row-pad-1',
          rowOrder: 0,
          quantity: 2,
          kind: 'FLAT_PANEL',
          spec: {
            widthMm: 500,
            heightMm: 720,
            thicknessMm: 18,
            surface: {
              positiveVolumes: [
                {
                  id: 'pad-1',
                  kind: 'RAISED_PAD',
                  refEdgeX: 'LEFT',
                  refEdgeY: 'BOTTOM',
                  xMm: 250,
                  yMm: 360,
                  centered: true,
                  widthMm: 220,
                  heightMm: 320,
                  thicknessMm: 16,
                  cornerRadiusMm: 8,
                  face: 'FRONT',
                  mountMethod: 'GLUE_PRESS',
                  label: 'پد برجسته وسط',
                },
              ],
            },
          },
        },
      ],
    },
    { orderId: 'ord-vol-1' },
  );

  assert.notEqual(plan.dfm.status, 'BLOCKED');
  assert.deepEqual(
    plan.dfm.issues.filter(i => i.code !== 'UNVERIFIED_WORKSHOP_STANDARDS'),
    [],
  );
  const bom = plan.rows[0].bomItems;
  const padPart = bom.find(b => b.partKey === 'pos-pad-pad-1');
  assert.ok(padPart, 'Expected positive pad BOM part');
  assert.equal(padPart.bomKind, 'SHEET_PART');
  assert.equal(padPart.sheetNestable, true);
  assert.equal(padPart.finishedDims.widthMm, 220);
  assert.equal(padPart.finishedDims.heightMm, 320);
  assert.equal(padPart.thicknessMm, 16);
  assert.equal(padPart.quantity, 2);
  assert.ok(padPart.route.stations.includes('GLUE'));
  assert.ok(padPart.route.stations.includes('CNC'), 'cornerRadiusMm > 0 should activate CNC');
  assert.equal(plan.rows[0].cncCrossSectionMetrics[0].maxPositiveHeightMm, 16);
});

test('T-VOL-02: RAISED_PAD (MITER_BOX) emits 3 grouped SHEET_PARTs (total 5 pieces) with hasMiter45: true', () => {
  const plan = compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: baseStandards(),
      projectDefaults: { materialId: 'mdf_18_raw', thicknessMm: 18 },
      rows: [
        {
          studioRowId: 'row-box-1',
          rowOrder: 0,
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: {
            widthMm: 600,
            heightMm: 800,
            thicknessMm: 18,
            surface: {
              positiveVolumes: [
                {
                  id: 'box-1',
                  kind: 'RAISED_PAD',
                  xMm: 100,
                  yMm: 100,
                  widthMm: 300,
                  heightMm: 400,
                  thicknessMm: 45,
                  face: 'FRONT',
                  mountMethod: 'MITER_BOX',
                },
              ],
            },
          },
        },
      ],
    },
    { orderId: 'ord-vol-2' },
  );

  const bom = plan.rows[0].bomItems;
  const front = bom.find(b => b.partKey === 'pos-pad-box-front-box-1');
  const tb = bom.find(b => b.partKey === 'pos-pad-box-tb-box-1');
  const lr = bom.find(b => b.partKey === 'pos-pad-box-lr-box-1');
  assert.ok(front && tb && lr);
  assert.equal(front.quantity, 1);
  assert.equal(tb.quantity, 2);
  assert.equal(lr.quantity, 2);
  assert.equal(front.hasMiter45, true);
  assert.equal(tb.hasMiter45, true);
  assert.equal(lr.hasMiter45, true);
  assert.equal(tb.finishedDims.heightMm, 45);
  assert.equal(lr.finishedDims.widthMm, 45);
});

test('T-VOL-03: APPLIED_MOLDING emits 4 mitered bars (2x horiz, 2x vert) and accurate linearMeters, BLOCKED when collapsed', () => {
  const solved = solvePositiveVolumes({
    panelWidthMm: 500,
    panelHeightMm: 700,
    panelThicknessMm: 18,
    volumes: [
      {
        id: 'mold-1',
        kind: 'APPLIED_MOLDING',
        margins: { top: 60, bottom: 60, left: 60, right: 60 },
        moldingWidthMm: 35,
        thicknessMm: 12,
        miterCorners: true,
        face: 'FRONT',
      },
    ],
  });
  assert.equal(solved.status, 'OK');
  assert.equal(solved.regions.length, 4);
  assert.equal(solved.bomParts.length, 2);
  assert.equal(solved.bomParts[0].quantity, 2);
  assert.equal(solved.bomParts[1].quantity, 2);
  assert.equal(solved.bomParts[0].hasMiter45, true);
  // frameW = 380, frameH = 580 => linearMeters = (2*380 + 2*580)/1000 = 1.92m
  assert.equal(solved.totalLinearMeters, 1.92);

  const collapsed = solvePositiveVolumes({
    panelWidthMm: 200,
    panelHeightMm: 200,
    panelThicknessMm: 18,
    volumes: [
      {
        id: 'mold-bad',
        kind: 'APPLIED_MOLDING',
        margins: { top: 70, bottom: 70, left: 70, right: 70 },
        moldingWidthMm: 35,
        thicknessMm: 12,
        miterCorners: true,
        face: 'FRONT',
      },
    ],
  });
  assert.equal(collapsed.status, 'BLOCKED');
  assert.ok(collapsed.issues.some(i => i.code === 'POSITIVE_VOLUME_INVALID_GEOMETRY'));
});

test('T-VOL-04: POSITIVE_SLATS supports auto count and explicit count for VERTICAL & HORIZONTAL', () => {
  const autoRes = solvePositiveVolumes({
    panelWidthMm: 400,
    panelHeightMm: 800,
    volumes: [
      {
        id: 'slats-v',
        kind: 'POSITIVE_SLATS',
        orientation: 'VERTICAL',
        margins: { top: 20, bottom: 20, left: 20, right: 20 },
        slatWidthMm: 24,
        gapMm: 16,
        thicknessMm: 16,
        face: 'FRONT',
      },
    ],
  });
  assert.equal(autoRes.status, 'OK');
  // span = 360; step = 40; floor((360 + 16) / 40) = 9
  assert.equal(autoRes.regions.length, 9);
  assert.equal(autoRes.bomParts[0].quantity, 9);
  assert.equal(autoRes.bomParts[0].widthMm, 24);
  assert.equal(autoRes.bomParts[0].heightMm, 760);

  const horizRes = solvePositiveVolumes({
    panelWidthMm: 500,
    panelHeightMm: 300,
    volumes: [
      {
        id: 'slats-h',
        kind: 'POSITIVE_SLATS',
        orientation: 'HORIZONTAL',
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        slatWidthMm: 20,
        gapMm: 20,
        thicknessMm: 12,
        count: 5,
        face: 'FRONT',
      },
    ],
  });
  assert.equal(horizRes.status, 'OK');
  assert.equal(horizRes.regions.length, 5);
  assert.equal(horizRes.bomParts[0].widthMm, 500);
  assert.equal(horizRes.bomParts[0].heightMm, 20);
});

test('T-VOL-05: Front-vs-Back Remaining Web guard catches piercing overlap (BLOCKED), safe non-overlap (OK), and thin web (WARNING)', () => {
  // Overlapping 6mm front + 13mm back on 18mm = -1mm => BLOCKED FRONT_BACK_THROUGH_COLLISION
  const piercing = solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 500,
    panelHeightMm: 700,
    panelThicknessMm: 18,
    minRemainingWebMm: 4,
    surface: {
      faceFeatures: [
        {
          id: 'front-pocket',
          kind: 'RECT_CUTOUT',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: 100,
          yMm: 100,
          widthMm: 150,
          heightMm: 150,
          cornerRadiusMm: 4,
          face: 'FRONT',
          through: false,
          depthMm: 6,
        },
        {
          id: 'back-hole',
          kind: 'CIRCULAR_HOLE',
          refEdgeX: 'LEFT',
          refEdgeY: 'BOTTOM',
          xMm: 175,
          yMm: 175,
          diameterMm: 35,
          face: 'BACK',
          through: false,
          depthMm: 13,
        },
      ],
    },
  });
  assert.equal(piercing.status, 'BLOCKED');
  assert.ok(piercing.issues.some(i => i.code === 'FRONT_BACK_THROUGH_COLLISION'));
  assert.equal(piercing.remainingWebMm, -1);

  // Non-overlapping => OK
  const nonOverlapping = solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 500,
    panelHeightMm: 700,
    panelThicknessMm: 18,
    minRemainingWebMm: 4,
    surface: {
      faceFeatures: [
        {
          id: 'front-pocket',
          kind: 'RECT_CUTOUT',
          xMm: 50,
          yMm: 50,
          widthMm: 100,
          heightMm: 100,
          cornerRadiusMm: 4,
          face: 'FRONT',
          through: false,
          depthMm: 6,
        },
        {
          id: 'back-hole',
          kind: 'CIRCULAR_HOLE',
          xMm: 400,
          yMm: 600,
          diameterMm: 35,
          face: 'BACK',
          through: false,
          depthMm: 13,
        },
      ],
    },
  });
  assert.equal(nonOverlapping.status, 'OK');
  assert.equal(nonOverlapping.issues.length, 0);

  // Overlapping with 2mm remaining web (< 4mm min) => WARNING FRONT_BACK_THIN_WEB
  const thinWeb = solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 500,
    panelHeightMm: 700,
    panelThicknessMm: 18,
    minRemainingWebMm: 4,
    surface: {
      faceFeatures: [
        {
          id: 'front-pocket',
          kind: 'RECT_CUTOUT',
          xMm: 100,
          yMm: 100,
          widthMm: 150,
          heightMm: 150,
          cornerRadiusMm: 4,
          face: 'FRONT',
          through: false,
          depthMm: 6,
        },
        {
          id: 'back-hole',
          kind: 'CIRCULAR_HOLE',
          xMm: 175,
          yMm: 175,
          diameterMm: 35,
          face: 'BACK',
          through: false,
          depthMm: 10,
        },
      ],
    },
  });
  assert.equal(thinWeb.status, 'WARNING');
  assert.ok(thinWeb.issues.some(i => i.code === 'FRONT_BACK_THIN_WEB'));
  assert.equal(thinWeb.remainingWebMm, 2);
});

test('T-VOL-06: POSITIVE_OVER_THROUGH_CUTOUT warns when positive pad sits over a through cutout', () => {
  const res = solveSurfaceSpec({
    faceId: 'front',
    panelWidthMm: 500,
    panelHeightMm: 700,
    panelThicknessMm: 18,
    surface: {
      faceFeatures: [
        {
          id: 'win-1',
          kind: 'WINDOW_OPENING',
          xMm: 100,
          yMm: 100,
          widthMm: 300,
          heightMm: 400,
          face: 'FRONT',
          through: true,
        },
      ],
      positiveVolumes: [
        {
          id: 'pad-overlap',
          kind: 'RAISED_PAD',
          xMm: 150,
          yMm: 150,
          widthMm: 200,
          heightMm: 200,
          thicknessMm: 16,
          face: 'FRONT',
          mountMethod: 'GLUE_PRESS',
        },
      ],
    },
  });
  assert.equal(res.status, 'WARNING');
  assert.ok(res.issues.some(i => i.code === 'POSITIVE_OVER_THROUGH_CUTOUT'));
});

test('T-VOL-07: TOOL_RADIUS_EXCEEDS_CORNER warns when blind pocket corner radius < tool radius', () => {
  const res = solveFaceFeatures({
    panelWidthMm: 500,
    panelHeightMm: 700,
    panelThicknessMm: 18,
    toolDiameterMm: 12,
    features: [
      {
        id: 'pocket-tight',
        kind: 'RECT_CUTOUT',
        xMm: 100,
        yMm: 100,
        widthMm: 120,
        heightMm: 120,
        cornerRadiusMm: 2,
        face: 'FRONT',
        through: false,
        depthMm: 6,
      },
    ],
  });
  assert.equal(res.status, 'WARNING');
  assert.ok(res.issues.some(i => i.code === 'TOOL_RADIUS_EXCEEDS_CORNER'));
  assert.equal(res.issues[0].suggestedFix?.value, 6);
});

test('T-VOL-08: hidden: true keeps BOM parts and DFM intact while flagging solved regions hidden', () => {
  const plan = compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: baseStandards(),
      projectDefaults: { materialId: 'mdf_18_raw', thicknessMm: 18 },
      rows: [
        {
          studioRowId: 'row-hidden-pv',
          rowOrder: 0,
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: {
            widthMm: 500,
            heightMm: 700,
            thicknessMm: 18,
            surface: {
              positiveVolumes: [
                {
                  id: 'pad-hidden',
                  kind: 'RAISED_PAD',
                  xMm: 100,
                  yMm: 100,
                  widthMm: 200,
                  heightMm: 200,
                  thicknessMm: 16,
                  face: 'FRONT',
                  hidden: true,
                },
              ],
            },
          },
        },
      ],
    },
    { orderId: 'ord-vol-hidden' },
  );
  assert.ok(plan.rows[0].bomItems.some(b => b.partKey === 'pos-pad-pad-hidden'));
  const solved = solvePositiveVolumes({
    panelWidthMm: 500,
    panelHeightMm: 700,
    volumes: [
      {
        id: 'pad-hidden',
        kind: 'RAISED_PAD',
        xMm: 100,
        yMm: 100,
        widthMm: 200,
        heightMm: 200,
        thicknessMm: 16,
        hidden: true,
      },
    ],
  });
  assert.equal(solved.regions[0].hidden, true);
  assert.equal(solved.bomParts.length, 1);
});

test('T-VOL-09: Positive volumes out of bounds return BLOCKED POSITIVE_VOLUME_OUT_OF_BOUNDS', () => {
  const res = solvePositiveVolumes({
    panelWidthMm: 400,
    panelHeightMm: 600,
    volumes: [
      {
        id: 'pad-oob',
        kind: 'RAISED_PAD',
        xMm: 300,
        yMm: 100,
        widthMm: 200,
        heightMm: 200,
        thicknessMm: 16,
      },
    ],
  });
  assert.equal(res.status, 'BLOCKED');
  assert.ok(res.issues.some(i => i.code === 'POSITIVE_VOLUME_OUT_OF_BOUNDS'));
});

test('T-VOL-10: Positive volumes compile into BOM on COLUMN and PARAMETRIC_ASSEMBLY parts', () => {
  const colRow = buildKardoSampleRow('KS08', 'row-col-pv');
  colRow.spec.faceOverrides = {
    'face-0': {
      surface: {
        positiveVolumes: [
          {
            id: 'col-slats',
            kind: 'POSITIVE_SLATS',
            orientation: 'VERTICAL',
            margins: { top: 20, bottom: 20, left: 20, right: 20 },
            slatWidthMm: 20,
            gapMm: 20,
            thicknessMm: 16,
            count: 3,
          },
        ],
      },
    },
  };

  const asmRow = buildKardoSampleRow('KS10', 'row-asm-pv');
  const firstAsmPart = asmRow.spec.parts[0];
  firstAsmPart.faces = {
    ...(firstAsmPart.faces ?? {}),
    FRONT: {
      ...(firstAsmPart.faces?.FRONT ?? { faceId: 'FRONT' }),
      surface: {
        ...(firstAsmPart.faces?.FRONT?.surface ?? {}),
        positiveVolumes: [
          {
            id: 'asm-pad',
            kind: 'RAISED_PAD',
            xMm: 50,
            yMm: 50,
            widthMm: 120,
            heightMm: 120,
            thicknessMm: 16,
          },
        ],
      },
    },
  };

  const plan = compileStudioDraftToOrderPlan(
    {
      draftVersion: 2,
      workshopStandards: baseStandards(),
      projectDefaults: { materialId: 'mdf_18_raw', thicknessMm: 18 },
      rows: [colRow, asmRow],
    },
    { orderId: 'ord-vol-col-asm' },
  );

  assert.ok(plan.rows[0].bomItems.some(b => b.partKey.includes('pos-slats-col-slats')));
  assert.ok(plan.rows[1].bomItems.some(b => b.partKey.includes('pos-pad-asm-pad')));
});
