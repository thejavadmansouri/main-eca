import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildParametricFurnitureAssembly,
  CABINET_CALC_PRESETS,
  compileStudioDraftToOrderPlan,
  defaultCabinetCalcSettings,
  exportCabinetCalcToJson,
  importCabinetCalcFromJson,
  initialWorkshopStandards,
  mergeCabinetCalcSettings,
  resolveCabinetCalcSettings,
  solveCabinetBoxUnit,
} from '../dist/esm/index.js';

test('cabinetCalc presets, deep merge, and JSON export/import round-trip cleanly', () => {
  const base = defaultCabinetCalcSettings();
  assert.equal(base.units.boardThicknessMm, 18);
  assert.equal(base.accessoriesAndLighting.sinkDefaultMaterial, 'PVC');

  const ir = CABINET_CALC_PRESETS.KABINETKAR_IR.settings;
  assert.equal(ir.units.boardThicknessMm, 16);
  assert.equal(ir.units.plinthHeightMm, 140);
  assert.equal(ir.accessoriesAndLighting.underLightValanceWidthMm, 60);

  const json = exportCabinetCalcToJson(ir);
  const imported = importCabinetCalcFromJson(json);
  assert.deepEqual(imported, ir);

  const merged = resolveCabinetCalcSettings(
    { ...initialWorkshopStandards(), cabinetCalc: ir },
    { cabinetCalc: { accessoriesAndLighting: { sinkDefaultMaterial: 'MDF' }, doors: { golaEnabled: true } } },
  );
  assert.equal(merged.accessoriesAndLighting.sinkDefaultMaterial, 'MDF');
  assert.equal(merged.doors.golaEnabled, true);
  assert.equal(merged.units.boardThicknessMm, 16);
});

test('solveCabinetBoxUnit reflects EVERY cabinetCalc setting group measurably', () => {
  const base = defaultCabinetCalcSettings();

  // 1. Units + carcass (UNDER_SIDES vs BETWEEN_SIDES + shelf deduction + back deductions)
  const under = solveCabinetBoxUnit({ unitType: 'BASE', widthMm: 800, doorCount: 2, framedDoor: true }, base);
  const between = solveCabinetBoxUnit(
    { unitType: 'BASE', widthMm: 800, doorCount: 2, framedDoor: true },
    mergeCabinetCalcSettings(base, {
      carcass: {
        bottomMountMode: 'BETWEEN_SIDES',
        baseShelfDepthDeductionMm: 80,
        backThicknessMm: 8,
        backHeightDeductionBaseMm: 22,
      },
      doors: { golaEnabled: true, golaTopDeductionMm: 35, frameRailWidthMm: 85 },
      edgeAndCutting: {
        deductEdgeBandFromCut: false,
        edgeBandOverhangPerSideMm: 100,
        sheetWastePercent: 25,
      },
    }),
  );

  const underSide = under.parts.find((p) => p.partKey === 'side-panels');
  const betweenSide = between.parts.find((p) => p.partKey === 'side-panels');
  assert.equal(underSide.widthMm, 720 - 18);
  assert.equal(betweenSide.widthMm, 720);

  const underDoor = under.parts.find((p) => p.partKey === 'door-fronts');
  const betweenDoor = between.parts.find((p) => p.partKey === 'door-fronts');
  assert.equal(betweenDoor.heightMm, underDoor.heightMm - 35);
  assert.equal(betweenDoor.cutHeightMm, betweenDoor.heightMm); // deductEdgeBandFromCut: false
  assert.ok(between.totals.totalEdgeBandMeters > under.totals.totalEdgeBandMeters);
  assert.ok(between.totals.sheetAreaWithWasteSqm > under.totals.sheetAreaWithWasteSqm);

  // 2. Wall fitting & under-light toggles + wallBottomTopDiffMm
  const wallOn = solveCabinetBoxUnit({ unitType: 'WALL', widthMm: 800 }, base);
  const wallOff = solveCabinetBoxUnit(
    { unitType: 'WALL', widthMm: 800 },
    mergeCabinetCalcSettings(base, {
      carcass: { wallBottomTopDiffMm: 20 },
      accessoriesAndLighting: { addUnderLightToWallFacade: false, calculateWallFitting: false },
    }),
  );
  assert.ok(wallOn.parts.some((p) => p.partKey === 'wall-fitting'));
  assert.ok(!wallOff.parts.some((p) => p.partKey === 'wall-fitting'));
  assert.equal(
    wallOn.parts.find((p) => p.partKey === 'door-fronts').heightMm,
    wallOff.parts.find((p) => p.partKey === 'door-fronts').heightMm + 60,
  );
  assert.equal(
    wallOff.parts.find((p) => p.partKey === 'bottom-panel').heightMm,
    wallOn.parts.find((p) => p.partKey === 'bottom-panel').heightMm - 20,
  );

  // 3. Drawers + hardware + sink material
  const d1 = solveCabinetBoxUnit({ unitType: 'DRAWER', widthMm: 600, drawerCount: 3 }, base);
  const d2 = solveCabinetBoxUnit(
    { unitType: 'DRAWER', widthMm: 600, drawerCount: 3 },
    mergeCabinetCalcSettings(base, {
      drawersAndHardware: {
        drawerSlideClearancePerSideMm: 21,
        drawerBackLengthDeductionMm: 120,
        drawerFrontToBoxHeightDiffMm: 80,
      },
    }),
  );
  assert.ok(
    d2.parts.find((p) => p.partKey === 'drawer-sides').widthMm <
      d1.parts.find((p) => p.partKey === 'drawer-sides').widthMm,
  );
  assert.ok(
    d2.parts.find((p) => p.partKey === 'drawer-sides').heightMm <
      d1.parts.find((p) => p.partKey === 'drawer-sides').heightMm,
  );

  const sinkPvc = solveCabinetBoxUnit({ unitType: 'SINK', widthMm: 900 }, base);
  const sinkMdf = solveCabinetBoxUnit(
    { unitType: 'SINK', widthMm: 900 },
    mergeCabinetCalcSettings(base, { accessoriesAndLighting: { sinkDefaultMaterial: 'MDF' } }),
  );
  assert.equal(sinkPvc.totals.effectiveSinkMaterial, 'PVC');
  assert.equal(sinkMdf.totals.effectiveSinkMaterial, 'MDF');
  assert.equal(sinkMdf.parts[0].materialKind, 'MDF');
});

test('buildParametricFurnitureAssembly and compileStudioDraftToOrderPlan honor cabinetCalc end-to-end', () => {
  const customCalc = mergeCabinetCalcSettings(defaultCabinetCalcSettings(), {
    units: { plinthSetbackMm: 75 },
    carcass: { bottomMountMode: 'BETWEEN_SIDES', backWidthDeductionMm: 30 },
    drawersAndHardware: {
      drawerSlideClearancePerSideMm: 20,
      drawerFrontToBoxHeightDiffMm: 70,
      hingeCupDepthMm: 14,
    },
    edgeAndCutting: {
      deductEdgeBandFromCut: false,
      edgeBandOverhangPerSideMm: 60,
      edgeBandWastePercent: 10,
      minEdgeBandableDimMm: 90,
      grainPolicy: 'FREE_ALL',
    },
  });

  const builtDefault = buildParametricFurnitureAssembly({
    subKind: 'COFFEE_BAR',
    totalLengthMm: 900,
    totalDepthMm: 500,
    totalHeightMm: 2000,
    plinthHeightMm: 100,
    zones: [{ id: 'd1', kind: 'DRAWER_STACK', widthMode: 'FLEX', front: 'OPEN', drawerCount: 2 }],
  });
  const builtCustom = buildParametricFurnitureAssembly(
    {
      subKind: 'COFFEE_BAR',
      totalLengthMm: 900,
      totalDepthMm: 500,
      totalHeightMm: 2000,
      plinthHeightMm: 100,
      zones: [{ id: 'd1', kind: 'DRAWER_STACK', widthMode: 'FLEX', front: 'OPEN', drawerCount: 2 }],
    },
    undefined,
    customCalc,
  );

  assert.notEqual(
    builtCustom.spec.parts.find((p) => p.partKey === 'plinth').localTransformMm.zMm,
    builtDefault.spec.parts.find((p) => p.partKey === 'plinth').localTransformMm.zMm,
  );
  assert.ok(
    builtCustom.spec.parts.find((p) => p.partKey === 'zone-d1-drawer-1-back').dimsMm.widthMm <
      builtDefault.spec.parts.find((p) => p.partKey === 'zone-d1-drawer-1-back').dimsMm.widthMm,
  );

  // Compile StudioDraft with FLAT_PANEL door having edgeBands 2mm & narrow strip 80mm < minEdgeBandableDimMm (90)
  const draft = {
    draftVersion: 2,
    orderId: 'CALC-E2E',
    workshopStandards: { ...initialWorkshopStandards(), cabinetCalc: customCalc },
    projectDefaults: {
      materialId: 'mdf_raw_18',
      materialType: 'ام‌دی‌اف خام ۱۸ میل',
      thicknessMm: 18,
      pressOversizePerSideMm: { state: 'VALUE', value: 0 },
      cncTrimOversizePerSideMm: { state: 'VALUE', value: 0 },
      edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    },
    rows: [
      {
        studioRowId: 'small-strip',
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'PANEL',
          widthMm: 80,
          heightMm: 720,
          thicknessMm: 18,
          materialId: 'mdf_raw_18',
          grainDirection: 'LENGTHWISE',
        },
      },
    ],
  };

  const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'CALC-E2E', revision: 1 });
  const bom = plan.rows[0].bomItems[0];
  // deductEdgeBandFromCut: false -> cutDims equals finishedDims 80x720
  assert.equal(bom.cutDims.widthMm, 80);
  assert.equal(bom.cutDims.heightMm, 720);
  // grainPolicy: FREE_ALL -> NONE
  assert.equal(bom.grainDirection, 'NONE');
  // overhang 60/side (120 per edge) + 10% waste
  assert.ok(bom.totalEdgeBandLengthMm > 2 * 80 + 2 * 720 + 400);
  // minEdgeBandableDimMm: 90 triggers warning on 80mm piece
  assert.ok(plan.dfm.issues.some((i) => i.code === 'EDGE_BAND_MIN_PART_SIZE'));
});
