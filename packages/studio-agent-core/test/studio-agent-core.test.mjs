import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileStudioDraftToOrderPlan,
  defaultCabinetCalcSettings,
  initialWorkshopStandards,
  mergeCabinetCalcSettings,
  studioDraftSchema,
} from '@warehouse-os/wood-engine';
import {
  applyDoorPatch,
  applyParametricFurniturePatch,
  applySurfaceVolumesPatch,
  buildParametricFurnitureDraft,
  buildStudioDraftFromSpec,
  STUDIO_TOOL_DEFINITIONS,
  summarizeCompiledDraft,
} from '../dist/esm/index.js';

test('STUDIO_TOOL_DEFINITIONS exports 12 valid JSON schemas without write-to-production tools', () => {
  const names = STUDIO_TOOL_DEFINITIONS.map((t) => t.name);
  assert.equal(names.length, 12);
  assert.ok(names.includes('studio_create_door_draft'));
  assert.ok(names.includes('studio_update_door_draft'));
  assert.ok(names.includes('studio_request_approval'));
  assert.ok(names.includes('studio_create_parametric_furniture'));
  assert.ok(names.includes('studio_update_parametric_furniture'));
  assert.ok(names.includes('studio_create_composite_project'));
  assert.ok(names.includes('studio_edit_surface_volumes'));
  assert.ok(!names.some((n) => n.includes('convert') || n.includes('authorize') || n.includes('production')));
  for (const def of STUDIO_TOOL_DEFINITIONS) {
    assert.equal(typeof def.jsonSchema, 'object');
    assert.equal(def.jsonSchema.type, 'object');
  }
});

test('buildStudioDraftFromSpec creates valid StudioDraft that compiles and summarizes cleanly', () => {
  const draft = buildStudioDraftFromSpec({
    projectTitle: 'آشپزخانه رضایی',
    designCode: 'shaker',
    thicknessMm: 18,
    finish: 'POLYURETHANE',
    colorRal: 'RAL 9001',
    items: [
      { category: 'DOOR', widthMm: 400, heightMm: 720, quantity: 6 },
      { category: 'DRAWER', widthMm: 600, heightMm: 180, quantity: 2, label: 'کشو زیر گاز' },
    ],
  });

  const parsed = studioDraftSchema.parse(draft);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0]?.quantity, 6);

  const plan = compileStudioDraftToOrderPlan(parsed, { orderId: 'TEST-1', revision: 1 });
  const summary = summarizeCompiledDraft(parsed, plan);
  assert.equal(summary.totalQuantity, 8);
  assert.equal(summary.dfmBlockingCount, 0);
  assert.ok(summary.totalAreaSqm > 1.9);
});

test('applyDoorPatch updates color/design/dimensions and adds rows while keeping schema valid', () => {
  const initial = buildStudioDraftFromSpec({
    projectTitle: 'پروژه اولیه',
    designCode: 'plain',
    thicknessMm: 18,
    finish: 'MATTE',
    colorRal: 'RAL 9003',
    items: [{ category: 'DOOR', widthMm: 500, heightMm: 720, quantity: 4 }],
  });

  const { nextDraft, changeSummaryFa } = applyDoorPatch(initial, {
    draftId: 'd-1',
    expectedRevision: 1,
    updateItems: [
      {
        selector: { all: true },
        changes: { colorRal: 'RAL 7035', designCode: 'double_frame' },
      },
    ],
    addItems: [{ category: 'PANEL', widthMm: 600, heightMm: 900, quantity: 1 }],
  });

  assert.equal(nextDraft.rows.length, 2);
  assert.ok(changeSummaryFa.length >= 2);
  const firstSpec = nextDraft.rows[0]?.spec;
  const dcs = firstSpec?.doorControlSpecs;
  assert.equal(dcs?.colorRal, 'RAL 7035');
  assert.equal(dcs?.designCode, 'double_frame');
});

test('low-height shaker drawer 600x140 compiles cleanly without BLOCKED', () => {
  const draft = buildStudioDraftFromSpec({
    projectTitle: 'کشوی کم‌ارتفاع',
    designCode: 'shaker',
    thicknessMm: 18,
    finish: 'POLYURETHANE',
    colorRal: 'RAL 9001',
    items: [{ category: 'DRAWER', widthMm: 600, heightMm: 140, quantity: 3 }],
  });
  const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'TEST-DRAWER', revision: 1 });
  const summary = summarizeCompiledDraft(draft, plan);
  assert.equal(summary.dfmBlockingCount, 0);
  const spec = draft.rows[0]?.spec;
  const margins = spec?.canvas?.margins;
  assert.ok(margins && margins.top <= 28);
});

test('buildParametricFurnitureDraft + applyParametricFurniturePatch + applySurfaceVolumesPatch work seamlessly and compile without BLOCKED', () => {
  const draft = buildParametricFurnitureDraft(
    {
      projectTitle: 'کافی‌بار + درب‌های پروژه',
      subKind: 'COFFEE_BAR',
      label: 'کافی‌بار اصلی',
      totalLengthMm: 900,
      totalDepthMm: 500,
      totalHeightMm: 2000,
      plinthHeightMm: 0,
      lowerHeightMm: 780,
      finish: 'POLYURETHANE',
      colorRal: 'RAL 9001',
      topStyle: {
        kind: 'ARCH',
        fasciaHeightMm: 300,
        ribCount: 4,
      },
      back: {
        mode: 'INSET',
        thicknessMm: 18,
        finish: 'WOOD_VENEER',
        exteriorVisible: true,
      },
      zones: [
        {
          id: 'cab1',
          kind: 'CABINET',
          widthMode: 'FIXED_MM',
          widthMm: 432,
          front: 'DOOR',
          leafCount: 1,
        },
        {
          id: 'cab2',
          kind: 'CABINET',
          widthMode: 'FLEX',
          front: 'DOOR',
          leafCount: 1,
        },
        {
          id: 'drawer1',
          label: 'کشو میانی',
          kind: 'DRAWER_STACK',
          startXMm: 0,
          bottomElevationMm: 820,
          heightMm: 180,
          widthMode: 'FIXED_MM',
          widthMm: 864,
          front: 'OPEN',
          drawerCount: 1,
          finish: 'WALNUT',
        },
      ],
      stemwareRacks: [
        {
          id: 'sw1',
          mode: 'INDEPENDENT_PART',
          yMm: 1450,
          railCount: 4,
        },
      ],
      linerLocations: ['UNDER_ARCH', 'UNDER_SHELF'],
      extraDoors: [
        {
          label: 'درب کناری',
          category: 'DOOR',
          widthMm: 400,
          heightMm: 720,
          quantity: 2,
          designCode: 'shaker',
        },
      ],
    },
    undefined,
    'CB-TEST-1',
  );

  assert.equal(draft.rows.length, 2);
  assert.equal(draft.rows[0]?.kind, 'PARAMETRIC_ASSEMBLY');
  assert.equal(draft.rows[1]?.kind, 'FLAT_PANEL');

  // Update back finish and plinth via patch
  const patched = applyParametricFurniturePatch(draft, {
    draftId: 'd-1',
    expectedRevision: 1,
    plinthHeightMm: 0,
    partOverrides: [{ partKey: 'back-panel', finish: 'CHARCOAL_OAK' }],
  });
  assert.ok(patched.changeSummaryFa.length >= 2);

  // Add positive slats + circular hole on back-panel AND raised pad on FLAT_PANEL door
  const withAsmVol = applySurfaceVolumesPatch(patched.nextDraft, {
    draftId: 'd-1',
    expectedRevision: 2,
    rowId: patched.nextDraft.rows[0].studioRowId,
    partKey: 'back-panel',
    face: 'FRONT',
    action: 'ADD',
    positiveVolumes: [{ kind: 'POSITIVE_SLATS', orientation: 'VERTICAL', slatWidthMm: 24, gapMm: 16 }],
    negativeFeatures: [{ kind: 'CIRCULAR_HOLE', xMm: 200, yMm: 200, diameterMm: 60, purpose: 'SPOT_LIGHT' }],
  });

  const withDoorVol = applySurfaceVolumesPatch(withAsmVol.nextDraft, {
    draftId: 'd-1',
    expectedRevision: 3,
    rowId: withAsmVol.nextDraft.rows[1].studioRowId,
    face: 'FRONT',
    action: 'ADD',
    positiveVolumes: [{ kind: 'RAISED_PAD', centered: true, widthMm: 200, heightMm: 400, thicknessMm: 12 }],
    negativeFeatures: [{ kind: 'CORNER_FILLET', corner: 'TR', radiusMm: 30 }],
  });

  const plan = compileStudioDraftToOrderPlan(withDoorVol.nextDraft, { orderId: 'CB-TEST-1', revision: 4 });
  const summary = summarizeCompiledDraft(withDoorVol.nextDraft, plan);
  assert.equal(summary.dfmBlockingCount, 0);
  assert.ok(summary.rowsPreview[0].partsCount > 5);
  assert.ok(summary.rowsPreview[0].partsPreview?.some((p) => p.partKey === 'back-panel' && p.positiveVolumesCount === 1 && p.negativeFeaturesCount === 1));
});

test('user regression: 900x500x2000 Coffee Bar (two 450mm cabinets, elevated 900mm drawer, 150mm stemware, hinged Shaker doors) produces 0 BLOCKED issues', () => {
  const draft = buildParametricFurnitureDraft(
    {
      projectTitle: 'کافی‌بار اختصاصی و درب‌های آشپزخانه',
      subKind: 'COFFEE_BAR',
      label: 'کافی‌بار اختصاصی',
      totalLengthMm: 900,
      totalDepthMm: 500,
      totalHeightMm: 2000,
      plinthHeightMm: 0,
      lowerHeightMm: 780,
      finish: 'POLYURETHANE',
      colorRal: 'RAL 9001',
      topStyle: { kind: 'ARCH', fasciaHeightMm: 300, ribCount: 4, archShape: 'SYMMETRIC' },
      back: { mode: 'INSET', thicknessMm: 18, finish: 'VENEER', exteriorVisible: true },
      zones: [
        { id: 'lower_left', kind: 'CABINET', widthMode: 'FIXED_MM', widthMm: 450, front: 'DOOR', leafCount: 1, heightMm: 780 },
        { id: 'lower_right', kind: 'CABINET', widthMode: 'FIXED_MM', widthMm: 450, front: 'DOOR', leafCount: 1, heightMm: 780 },
        {
          id: 'drawer_820',
          kind: 'DRAWER_STACK',
          widthMode: 'FIXED_MM',
          widthMm: 900,
          bottomElevationMm: 820,
          heightMm: 180,
          drawerCount: 1,
          drawerHeightsMm: [180],
          front: 'OPEN',
          colorRal: 'WALNUT',
        },
      ],
      shelves: [{ id: 'shelf_1200', elevationFromFloorMm: 1200, lightLiner: true }],
      stemwareRacks: [{ id: 'rack_1450', mode: 'INDEPENDENT_PART', yMm: 1450, heightMm: 150, railCount: 4 }],
      linerLocations: ['UNDER_ARCH', 'UNDER_SHELF'],
      extraDoors: [
        { label: 'درب کمد شیکر ۴۰×۷۲', category: 'DOOR', widthMm: 400, heightMm: 720, quantity: 4, designCode: 'shaker', hasHingeCup: true, hingeSide: 'LEFT', hingeCount: 2 },
        { label: 'درب کمد شیکر ۴۵×۹۰', category: 'DOOR', widthMm: 450, heightMm: 900, quantity: 2, designCode: 'shaker', hasHingeCup: true, hingeSide: 'LEFT', hingeCount: 2 },
        { label: 'کشو شیکر ۶۰×۱۸', category: 'DRAWER', widthMm: 600, heightMm: 180, quantity: 3, designCode: 'shaker' },
      ],
    },
    undefined,
    'CB-USER-REPRO',
  );

  const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'CB-USER-REPRO', revision: 1 });
  const summary = summarizeCompiledDraft(draft, plan);
  assert.equal(summary.dfmBlockingCount, 0);

  // Confirm elevated drawer & stemware rack stay centered inside the 900mm unit (|xMm| <= 450)
  const asmSpec = draft.rows[0].spec;
  for (const part of asmSpec.parts) {
    assert.ok(Math.abs(part.localTransformMm.xMm) <= 450, `${part.partKey} xMm=${part.localTransformMm.xMm} out of 900mm carcass`);
  }
});

test('studio-agent-core builders honor workshopStandards.cabinetCalc settings end-to-end', () => {
  const customCalc = mergeCabinetCalcSettings(defaultCabinetCalcSettings(), {
    doors: { frameRailWidthMm: 80 },
    edgeAndCutting: { doorEdgeBandMm: 1 },
    units: { plinthHeightMm: 140 },
    drawersAndHardware: { drawerSlideClearancePerSideMm: 20 },
  });
  const customCatalog = {
    materials: [],
    designs: [],
    workshopStandards: {
      ...initialWorkshopStandards(),
      cabinetCalc: customCalc,
    },
  };

  const doorDraft = buildStudioDraftFromSpec(
    {
      projectTitle: 'تست تنظیمات شیکر',
      designCode: 'shaker',
      thicknessMm: 18,
      finish: 'POLYURETHANE',
      colorRal: 'RAL 9001',
      items: [{ category: 'DOOR', widthMm: 500, heightMm: 800, quantity: 2 }],
    },
    customCatalog,
    'CALC-DOOR-TEST',
  );
  const doorSpec = doorDraft.rows[0].spec;
  assert.equal(doorSpec.canvas.margins.left, 80);
  assert.equal(doorSpec.canvas.margins.top, 80);
  assert.equal(doorSpec.edgeBandsMm.value.L1, 1);

  const defaultAsm = buildParametricFurnitureDraft(
    {
      projectTitle: 'کمد با پاخور پیش‌فرض',
      subKind: 'COFFEE_BAR',
      totalLengthMm: 900,
      totalDepthMm: 500,
      totalHeightMm: 2000,
      zones: [{ id: 'd1', kind: 'DRAWER_STACK', widthMode: 'FLEX', front: 'OPEN', drawerCount: 2 }],
    },
    undefined,
    'CALC-ASM-DEFAULT',
  );
  const customAsm = buildParametricFurnitureDraft(
    {
      projectTitle: 'کمد با پاخور سفارشی',
      subKind: 'COFFEE_BAR',
      totalLengthMm: 900,
      totalDepthMm: 500,
      totalHeightMm: 2000,
      zones: [{ id: 'd1', kind: 'DRAWER_STACK', widthMode: 'FLEX', front: 'OPEN', drawerCount: 2 }],
    },
    customCatalog,
    'CALC-ASM-CUSTOM',
  );

  const customPlinth = customAsm.rows[0].spec.parts.find((p) => p.partKey === 'plinth');
  assert.ok(customPlinth);
  assert.equal(customPlinth.dimsMm.heightMm, 140);

  const defaultDrawerBack = defaultAsm.rows[0].spec.parts.find((p) => p.partKey === 'zone-d1-drawer-1-back');
  const customDrawerBack = customAsm.rows[0].spec.parts.find((p) => p.partKey === 'zone-d1-drawer-1-back');
  assert.ok(defaultDrawerBack && customDrawerBack);
  assert.ok(customDrawerBack.dimsMm.widthMm < defaultDrawerBack.dimsMm.widthMm);
});
