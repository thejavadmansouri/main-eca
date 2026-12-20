import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileStudioDraftToOrderPlan,
  studioDraftSchema,
} from '@warehouse-os/wood-engine';
import {
  buildCompositeProjectDraft,
  buildParametricFurnitureDraft,
  createCompositeProjectInputSchema,
  createParametricFurnitureInputSchema,
  summarizeCompiledDraft,
} from '../dist/esm/index.js';

test('buildParametricFurnitureDraft supports double-sided island, cutouts, attachedTrims and customParts with 0 BLOCKED', () => {
  const input = createParametricFurnitureInputSchema.parse({
    projectTitle: 'جزیره دوطرفه تست',
    subKind: 'ISLAND',
    materialId: 'mdf_18_standard',
    totalLengthMm: 2400,
    totalDepthMm: 950,
    totalHeightMm: 900,
    plinthHeightMm: 100,
    leftWall: {
      kind: 'SINGLE_LAYER',
      waterfall: true,
      thicknessMm: 36,
      finish: 'POLYURETHANE',
    },
    rightWall: {
      kind: 'CURVED',
      thicknessMm: 18,
      radiusMm: 240,
      curveMethod: '5+3',
      fluted: true,
    },
    countertop: {
      enabled: true,
      thicknessMm: 36,
      overhangFrontMm: 250,
      cornerRadiusMm: 60,
      cutouts: [
        {
          id: 'sink-1',
          purpose: 'SINK',
          shape: 'RECT',
          xMm: 700,
          yMm: 220,
          widthMm: 760,
          heightMm: 460,
        },
      ],
      barTier: {
        enabled: true,
        elevationAboveCounterMm: 150,
        depthMm: 320,
        lengthMm: 1200,
        thicknessMm: 36,
        side: 'BACK',
      },
    },
    zones: [
      {
        id: 'front-doors',
        side: 'FRONT',
        kind: 'CABINET',
        front: 'DOOR',
        startXMm: 200,
        widthMm: 1000,
        heightMm: 764,
        depthMm: 560,
        leafCount: 2,
      },
      {
        id: 'back-seating',
        side: 'BACK',
        kind: 'DRAWER_STACK',
        startXMm: 200,
        widthMm: 1000,
        heightMm: 764,
        depthMm: 320,
        drawerCount: 3,
        drawerHeightsMm: [180, 290, 294],
      },
    ],
    attachedTrims: {
      underLight: {
        enabled: true,
        wrapSides: 'FRONT_ONLY',
        kind: 'STRIP',
        heightOrDepthMm: 20,
        linerEnabled: true,
      },
    },
    customParts: [
      {
        id: 'cp-brace',
        label: 'قید تقویت میانی',
        role: 'DIVIDER',
        orientation: 'VERTICAL_SIDE',
        xMm: 1200,
        yMm: 450,
        zMm: 0,
        widthMm: 80,
        heightMm: 720,
        thicknessMm: 18,
      },
    ],
  });

  const draft = buildParametricFurnitureDraft(input, undefined, 'AGENT-ISL-1');
  const parsed = studioDraftSchema.parse(draft);
  const plan = compileStudioDraftToOrderPlan(parsed, {
    orderId: 'AGENT-ISL-1',
    revision: 1,
  });
  const summary = summarizeCompiledDraft(parsed, plan);

  assert.equal(summary.dfmBlockingCount, 0);
  assert.ok((summary.rowsPreview[0]?.partsCount ?? 0) >= 6);
  const bomItems = plan.rows[0]?.bomItems ?? [];
  assert.ok(bomItems.some((b) => b.hasMiter45));
});

test('buildCompositeProjectDraft CAPSULE_ISLAND compiles parametric center + 2 half-round staves with 0 BLOCKED', () => {
  const input = createCompositeProjectInputSchema.parse({
    projectTitle: 'جزیره کپسولی کافی‌شاپ',
    materialId: 'mdf_18_standard',
    layoutMode: 'CAPSULE_ISLAND',
    subItems: [
      {
        subItemId: 'col-left',
        label: 'سرستون کپسولی چپ',
        kind: 'COLUMN',
        columnConfig: {
          variant: 'RECT_FILLETED',
          widthMm: 450,
          depthMm: 900,
          heightMm: 900,
          thicknessMm: 18,
          cornerRadiusMm: 440,
          roundedSide: 'LEFT',
          fluted: true,
        },
      },
      {
        subItemId: 'island-core',
        label: 'یونیت میانی جزیره',
        kind: 'PARAMETRIC_ASSEMBLY',
        parametricConfig: {
          subKind: 'ISLAND',
          totalLengthMm: 1600,
          totalDepthMm: 900,
          totalHeightMm: 900,
          plinthHeightMm: 100,
        },
      },
      {
        subItemId: 'col-right',
        label: 'سرستون کپسولی راست',
        kind: 'COLUMN',
        columnConfig: {
          variant: 'RECT_FILLETED',
          widthMm: 450,
          depthMm: 900,
          heightMm: 900,
          thicknessMm: 18,
          cornerRadiusMm: 440,
          roundedSide: 'RIGHT',
          fluted: true,
        },
      },
    ],
  });

  const draft = buildCompositeProjectDraft(input, undefined, 'COMP-CAP-1');
  const parsed = studioDraftSchema.parse(draft);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0]?.kind, 'COMPOSITE_PROJECT');
  assert.equal(parsed.rows[0]?.spec.subItems.length, 3);

  const plan = compileStudioDraftToOrderPlan(parsed, {
    orderId: 'COMP-CAP-1',
    revision: 1,
  });
  const summary = summarizeCompiledDraft(parsed, plan);
  assert.equal(summary.dfmBlockingCount, 0);
  assert.ok((plan.rows[0]?.bomItems?.length ?? 0) >= 10);
});

test('buildCompositeProjectDraft L_SHAPE and ROW_X compile cleanly with 0 BLOCKED', () => {
  for (const layoutMode of ['L_SHAPE', 'ROW_X']) {
    const input = createCompositeProjectInputSchema.parse({
      projectTitle: `چیدمان ${layoutMode}`,
      materialId: 'mdf_18_standard',
      layoutMode,
      subItems: [
        {
          subItemId: 'unit-1',
          label: 'یونیت اول',
          kind: 'PARAMETRIC_ASSEMBLY',
          parametricConfig: {
            subKind: 'COFFEE_BAR',
            totalLengthMm: 1200,
            totalDepthMm: 600,
            totalHeightMm: 900,
          },
        },
        {
          subItemId: 'unit-2',
          label: 'یونیت دوم',
          kind: 'PARAMETRIC_ASSEMBLY',
          parametricConfig: {
            subKind: 'DECOR',
            totalLengthMm: 900,
            totalDepthMm: 600,
            totalHeightMm: 900,
          },
        },
      ],
    });
    const draft = buildCompositeProjectDraft(
      input,
      undefined,
      `COMP-${layoutMode}`,
    );
    const parsed = studioDraftSchema.parse(draft);
    const plan = compileStudioDraftToOrderPlan(parsed, {
      orderId: `COMP-${layoutMode}`,
      revision: 1,
    });
    const summary = summarizeCompiledDraft(parsed, plan);
    assert.equal(summary.dfmBlockingCount, 0);
  }
});

test('voice-simulated CAPSULE_ISLAND without explicit materialId or sub-IDs compiles mixed 18mm/36mm thicknesses with 0 BLOCKED', () => {
  const input = createCompositeProjectInputSchema.parse({
    projectTitle: 'جزیره کپسولی صوتی بدون متریال صریح',
    layoutMode: 'CAPSULE_ISLAND',
    subItems: [
      {
        label: 'بدنه مرکزی جزیره کپسولی',
        kind: 'PARAMETRIC_ASSEMBLY',
        parametricConfig: {
          subKind: 'ISLAND',
          totalLengthMm: 1900,
          totalDepthMm: 900,
          totalHeightMm: 900,
          plinthHeightMm: 100,
          leftWall: { kind: 'SINGLE_LAYER', thicknessMm: 36, waterfall: true },
          rightWall: { kind: 'CURVED', thicknessMm: 18, radiusMm: 220, curveMethod: '5+3', fluted: true },
          countertop: {
            enabled: true,
            thicknessMm: 36,
            cornerRadiusMm: 50,
            overhangBackMm: 250,
            cutouts: [
              { purpose: 'SINK', shape: 'RECT', xMm: 220, yMm: 220, widthMm: 760, heightMm: 460 },
              { purpose: 'HOB', shape: 'RECT', xMm: 1120, yMm: 220, widthMm: 560, heightMm: 480 },
            ],
            barTier: {
              enabled: true,
              elevationAboveCounterMm: 160,
              depthMm: 320,
              lengthMm: 1200,
              thicknessMm: 36,
              side: 'BACK',
            },
          },
          zones: [
            { side: 'FRONT', kind: 'CABINET', widthMode: 'FIXED_MM', widthMm: 900, front: 'DOOR', leafCount: 2 },
            { side: 'FRONT', kind: 'DRAWER_STACK', widthMode: 'FLEX', front: 'OPEN', drawerCount: 3, drawerHeightsMm: [160, 280, 320] },
            { side: 'BACK', kind: 'CABINET', widthMode: 'FLEX', depthMm: 280, front: 'DOOR', leafCount: 2 },
          ],
          shelves: [
            { kind: 'FLOATING_SHELF', elevationFromFloorMm: 500, thicknessMm: 25 },
          ],
          customParts: [
            { label: 'قید تقویت میانی', role: 'DIVIDER', orientation: 'VERTICAL_SIDE', widthMm: 80, heightMm: 720, thicknessMm: 18 },
          ],
        },
      },
      {
        label: 'ستون نیم‌دایره چپ فلووت',
        kind: 'COLUMN',
        columnConfig: {
          variant: 'RECT_FILLETED',
          widthMm: 450,
          depthMm: 900,
          heightMm: 900,
          thicknessMm: 18,
          cornerRadiusMm: 440,
          roundedSide: 'LEFT',
          fluted: true,
        },
      },
      {
        label: 'ستون نیم‌دایره راست فلووت',
        kind: 'COLUMN',
        columnConfig: {
          variant: 'RECT_FILLETED',
          widthMm: 450,
          depthMm: 900,
          heightMm: 900,
          thicknessMm: 18,
          cornerRadiusMm: 440,
          roundedSide: 'RIGHT',
          fluted: true,
        },
      },
    ],
  });

  const draft = buildCompositeProjectDraft(input, undefined, 'VOICE-STRESS-1');
  const parsed = studioDraftSchema.parse(draft);
  const subItems = parsed.rows[0]?.spec.subItems;
  assert.equal(subItems.length, 3);
  assert.equal(subItems[0].transform3D.xMm, 0);
  assert.ok(subItems[1].transform3D.xMm < 0);
  assert.ok(subItems[2].transform3D.xMm > 0);

  const plan = compileStudioDraftToOrderPlan(parsed, {
    orderId: 'VOICE-STRESS-1',
    revision: 1,
  });
  const summary = summarizeCompiledDraft(parsed, plan);
  assert.equal(summary.dfmBlockingCount, 0);
});

test('user spoken prompt: 260x55x240 composite coffee bar with 6-stave column, arch + 4 ribs + 8mm soffit, plinth=0, 16mm polyurethane back, DN 2035 doors, white drawer at 750mm, top shelf, and 5-rail stemware compiles with 0 BLOCKED', () => {
  const input = createCompositeProjectInputSchema.parse({
    projectTitle: 'کافی‌بار ترکیبی ۲۶۰ سانتی صوتی',
    layoutMode: 'ROW_X',
    subItems: [
      {
        label: 'ستون شیش‌لته چپ',
        kind: 'COLUMN',
        columnConfig: {
          variant: 'STAVE_6',
          widthMm: 350,
          depthMm: 550,
          heightMm: 2400,
          thicknessMm: 18,
        },
      },
      {
        label: 'کافی‌بار مرکزی قوسی',
        kind: 'PARAMETRIC_ASSEMBLY',
        parametricConfig: {
          subKind: 'COFFEE_BAR',
          totalLengthMm: 2250,
          totalDepthMm: 550,
          totalHeightMm: 2400,
          plinthHeightMm: 0,
          lowerHeightMm: 750,
          topStyle: { kind: 'ARCH', fasciaHeightMm: 300, ribCount: 4 },
          back: {
            mode: 'INSET',
            thicknessMm: 16,
            finish: 'POLYURETHANE',
            exteriorVisible: true,
          },
          zones: [
            {
              label: 'کمد پایین چپ',
              kind: 'CABINET',
              widthMode: 'FIXED_MM',
              widthMm: 450,
              heightMm: 750,
              front: 'DOOR',
              leafCount: 1,
              designCode: 'DN 2035',
            },
            {
              label: 'کمد پایین راست',
              kind: 'CABINET',
              widthMode: 'FIXED_MM',
              widthMm: 450,
              heightMm: 750,
              front: 'DOOR',
              leafCount: 1,
              designCode: 'DN 2035',
            },
            {
              label: 'کشو میانی سفید',
              kind: 'DRAWER_STACK',
              widthMode: 'FIXED_MM',
              widthMm: 200,
              startXMm: 1000,
              bottomElevationMm: 750,
              heightMm: 200,
              front: 'OPEN',
              drawerCount: 1,
              drawerHeightsMm: [200],
              colorRal: 'RAL 9003',
            },
          ],
          shelves: [
            { kind: 'SHELF', elevationFromFloorMm: 2050, thicknessMm: 18 },
          ],
          stemwareRacks: [
            { mode: 'INDEPENDENT_PART', yMm: 1800, railCount: 5 },
          ],
        },
      },
    ],
  });

  const draft = buildCompositeProjectDraft(input, undefined, 'USER-REAL-VOICE-1');
  const parsed = studioDraftSchema.parse(draft);
  const subItems = parsed.rows[0]?.spec.subItems;
  assert.equal(subItems.length, 2);
  assert.equal(subItems[0].spec.columnSpec.staves.length, 6);

  const centerSpec = subItems[1].spec;
  const doorParts = centerSpec.parts.filter((p) => p.semanticRole === 'DOOR');
  assert.ok(doorParts.length >= 2);
  assert.equal(doorParts[0].metadata.doorDesignCode, 'DN 2035');
  assert.ok(centerSpec.parts.some((p) => p.partId === 'part-arch-soffit-skin'));

  const backParts = centerSpec.parts.filter((p) => p.semanticRole === 'BACK');
  assert.ok(backParts.every((p) => p.materialId === 'raw_mdf_16'));

  const plan = compileStudioDraftToOrderPlan(parsed, {
    orderId: 'USER-REAL-VOICE-1',
    revision: 1,
  });
  const summary = summarizeCompiledDraft(parsed, plan);
  assert.equal(summary.dfmBlockingCount, 0);
});
