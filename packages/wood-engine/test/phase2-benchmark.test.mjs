import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

function makeCalibratedStandards() {
  const std = engine.initialWorkshopStandards();
  const verified = {};
  for (const key of engine.CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
      verifiedBy: 'qa-bench',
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
        materialIds: ['oak_18', 'sub_mdf_16'],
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
  };
}

function makeLarge215RowDraft(pressOversizeMm = 10) {
  const rows = [];

  // 200 FLAT_PANEL doors
  for (let i = 1; i <= 200; i++) {
    rows.push({
      studioRowId: `Door-${String(i).padStart(3, '0')}`,
      rowOrder: rows.length,
      label: `درب ${i}`,
      quantity: 1,
      kind: 'FLAT_PANEL',
      spec: {
        productCategory: 'DOOR',
        widthMm: 700 + (i % 5) * 20,
        heightMm: 2000,
        thicknessMm: 18,
        edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
        pressOversizePerSideMm: { state: 'INHERITED' },
        cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
        hasHingeCup: true,
        hingeCount: 3,
        hingeSide: i % 2 === 0 ? 'left' : 'right',
        canvas: {
          faceId: `door-face-${i}`,
          margins: { top: 45, bottom: 45, left: 45, right: 45 },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE',
          symmetric: true,
          split: 'VERTICAL',
          dividerMm: 0,
          zones: [
            { id: `z-${i}`, size: { unit: 'FLEX', weight: 1 }, profile: 'SHAKER', depthMm: 3 },
          ],
        },
      },
    });
  }

  // 10 COLUMN rows
  for (let c = 1; c <= 10; c++) {
    rows.push({
      studioRowId: `Col-${String(c).padStart(2, '0')}`,
      rowOrder: rows.length,
      label: `ستون ${c}`,
      quantity: 1,
      kind: 'COLUMN',
      spec: {
        columnSpec: {
          kind: 'REGULAR',
          heightMm: 2000,
          thicknessMm: 18,
          sideCount: c % 2 === 0 ? 8 : 4,
          diameterMm: 500,
          diameterType: 'INSCRIBED',
        },
      },
    });
  }

  // 5 CURVE_ARCH rows
  const curveRowIds = [];
  for (let k = 1; k <= 5; k++) {
    const id = `Curve-${String(k).padStart(2, '0')}`;
    curveRowIds.push(id);
    rows.push({
      studioRowId: id,
      rowOrder: rows.length,
      label: `قوس ${k}`,
      quantity: 1,
      kind: 'CURVE_ARCH',
      spec: {
        layerMaterialIds: { 0: 'fiber_3', 1: 'fiber_5' },
        layerSheetIds: { 0: 'sheet_3mm', 1: 'sheet_5mm' },
        curveArchSpec: {
          kind: 'CONCAVE_ARCH',
          heightMm: 900,
          seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
          arc: {
            finishedRadiusMm: 850 + k * 25,
            curveStartMm: 0,
            curveEndMm: 1000,
            sweepDeg: 180,
            curvatureDirection: 'CONCAVE',
            skin: { method: '5+3' },
          },
        },
      },
    });
  }

  const draft = {
    draftVersion: 2,
    draftId: 'draft-bench-215',
    orderId: 'ORD-BENCH',
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ۱۶ میل',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'VALUE', value: pressOversizeMm },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
    },
    rows,
  };

  return { draft, curveRowIds };
}

test('Benchmark 215-row order: cold compile, single-row incremental edit, project-default scoped recompute, and fresh compile parity', () => {
  const { draft, curveRowIds } = makeLarge215RowDraft(10);
  assert.equal(draft.rows.length, 215);

  const cache = engine.createIncrementalCompileCache('ORD-BENCH');

  // 1. Initial cold compile
  const coldStart = performance.now();
  const cold = engine.compileStudioDraftIncremental(draft, { orderId: 'ORD-BENCH' }, cache);
  const coldMs = performance.now() - coldStart;
  assert.equal(cold.recomputedRowIds.length, 215);
  assert.equal(cold.reusedRowIds.length, 0);
  assert.equal(cold.plan.dfm.status, 'OK');

  // 2. Single-row edit (modify width/height on Door-042 only)
  const singleEditDraft = structuredClone(draft);
  singleEditDraft.rows[41].spec.widthMm = 850;
  singleEditDraft.rows[41].spec.heightMm = 2050;

  const incStart = performance.now();
  const singleEdit = engine.compileStudioDraftIncremental(
    singleEditDraft,
    { orderId: 'ORD-BENCH' },
    cache,
  );
  const incMs = performance.now() - incStart;

  console.log(
    `[phase2-benchmark] 215 rows: cold=${coldMs.toFixed(2)}ms, single-row-incremental=${incMs.toFixed(2)}ms`,
  );

  assert.deepEqual(singleEdit.recomputedRowIds, ['Door-042']);
  assert.equal(singleEdit.reusedRowIds.length, 214);
  assert.ok(incMs < 2000, `Expected single-row incremental edit < 2000ms, got ${incMs.toFixed(2)}ms`);

  // 3. Project-default edit (pressOversizePerSideMm 10 -> 14mm)
  const projEditDraft = structuredClone(singleEditDraft);
  projEditDraft.projectDefaults.pressOversizePerSideMm = { state: 'VALUE', value: 14 };

  const projStart = performance.now();
  const projEdit = engine.compileStudioDraftIncremental(
    projEditDraft,
    { orderId: 'ORD-BENCH' },
    cache,
  );
  const projMs = performance.now() - projStart;

  console.log(
    `[phase2-benchmark] 215 rows project-default edit: recomputed=${projEdit.recomputedRowIds.length}, reused=${projEdit.reusedRowIds.length}, duration=${projMs.toFixed(2)}ms`,
  );

  assert.ok(
    projEdit.recomputedRowIds.length >= 200,
    `Expected >= 200 recomputed rows, got ${projEdit.recomputedRowIds.length}`,
  );
  for (const curveId of curveRowIds) {
    assert.ok(
      projEdit.reusedRowIds.includes(curveId),
      `Expected CURVE_ARCH row ${curveId} to be reused on pressOversizePerSideMm edit`,
    );
  }

  // 4. Fresh deterministic compile parity
  const freshStart = performance.now();
  const freshPlan = engine.compileStudioDraftToOrderPlan(projEditDraft, { orderId: 'ORD-BENCH' });
  const freshMs = performance.now() - freshStart;
  console.log(`[phase2-benchmark] 215 rows fresh compile=${freshMs.toFixed(2)}ms`);

  assert.equal(
    engine.canonicalPayloadHash(projEdit.plan),
    engine.canonicalPayloadHash(freshPlan),
  );
  assert.equal(projEdit.plan.bomItems.length, freshPlan.bomItems.length);
  for (let i = 0; i < freshPlan.rows.length; i++) {
    assert.equal(projEdit.plan.rows[i].rowEngineeringHash, freshPlan.rows[i].rowEngineeringHash);
  }
  for (let i = 0; i < freshPlan.bomItems.length; i++) {
    assert.deepEqual(projEdit.plan.bomItems[i].cutDims, freshPlan.bomItems[i].cutDims);
  }
});
