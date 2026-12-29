import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  createOrderSnapshot,
  initialWorkshopStandards,
  readOrderSnapshot,
  sequenceProductionRoute,
  type CanonicalBomItem,
  type ColumnChainSpecInput,
  type RectFilletedSpec,
  type StaveSpec,
  type StudioColumnRowSpec,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import {
  adaptAggregatedCutlistForNesting,
  adaptCanonicalOrderPlanForNesting,
  adaptCuttingListItemsForNesting,
  adaptOrderSnapshotForNesting,
  type CuttingListItemLike,
} from '@/lib/studio-nesting-adapter';
import {
  normalizeOrderPartsForPdf,
  resolveOrderSmartCutPlan,
} from '@/lib/wood-pdf/order-cutlist-precision';
import { buildUnitSheetCards } from '@/lib/wood-pdf/unit-grouping';
import { WoodUnitsSheet } from '@/app/admin/print/_components/wood-units-sheet';
import { StationVisualTableWorkspace } from '@/components/wood/station-tablet/StationVisualTableWorkspace';
import { type CncPieceInput, type PieceWorkVisualState } from '@/components/wood/station-tablet/piece-work-state';
import { PartBarcodeReprintDialog } from '@/components/wood/part-barcode-reprint-dialog';
import { optimizeMultiMaterial } from '@/components/wood/test-blum/nesting-engine';
import { Stage2DBlueprintSvg } from '../Stage2DBlueprintSvg';
import { StudioCommandGrid } from '../StudioCommandGrid';
import { StudioStage2D } from '../StudioStage2D';
import { createKardoWorkshopStandards, createPresetRow } from '../studio-presets';
import { createDefaultStudioDraft, resolveRowFaceCanvas, useStudioStore } from '../studio-store';
import { buildStudioScene } from '../three-scene-builder';

const apiMocks = vi.hoisted(() => ({
  apiFetch: vi.fn().mockResolvedValue([]),
  getPartLabels: vi.fn().mockResolvedValue({
    part: { id: 'item-1', barcode: '69S001-001', partName: 'لت ستون روکش', quantity: 1, printCount: 1 },
    pieces: [{ pieceIndex: 1, barcode: '69S001-001', issueCount: 1, reprintCount: 0, totalCount: 1, lastPrintedAt: null }],
    logs: [],
  }),
  reprintPartBarcode: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiFetch: apiMocks.apiFetch,
  getPartLabels: apiMocks.getPartLabels,
  reprintPartBarcode: apiMocks.reprintPartBarcode,
}));

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function makeCalibratedStandards(overrides: Partial<WorkshopStandards> = {}): WorkshopStandards {
  const base = createKardoWorkshopStandards();
  const verified: Record<string, { status: 'WORKSHOP_VERIFIED' | 'MATERIAL_VERIFIED' }> = {};
  for (const key of CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
    };
  }
  const verifiedSheets: WorkshopStandards['sheetLimits'] = {};
  for (const [k, s] of Object.entries(base.sheetLimits)) {
    verifiedSheets[k] = { ...s, verificationStatus: 'WORKSHOP_VERIFIED' };
  }
  const verifiedBeds: WorkshopStandards['cncBedLimits'] = {};
  for (const [k, b] of Object.entries(base.cncBedLimits)) {
    verifiedBeds[k] = { ...b, verificationStatus: 'WORKSHOP_VERIFIED' };
  }
  const verifiedMats: WorkshopStandards['materialLimits'] = {};
  for (const [k, m] of Object.entries(base.materialLimits)) {
    verifiedMats[k] = { ...m, verificationStatus: 'MATERIAL_VERIFIED' };
  }
  const baseDefaultMat = verifiedMats.raw_mdf_16 ?? verifiedMats.default ?? {
    minRadiusMm: 120,
    thicknessToleranceMm: 0.2,
    adhesiveMm: 0,
    veneerMm: 0,
    bendable: true,
    structuralGrade: 'STRUCTURAL_MDF' as const,
  };
  return {
    ...base,
    sheetLimits: {
      ...verifiedSheets,
      ...(overrides.sheetLimits ?? {}),
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 2100,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...verifiedBeds,
      ...(overrides.cncBedLimits ?? {}),
    },
    materialLimits: {
      ...verifiedMats,
      raw_mdf_16: {
        ...baseDefaultMat,
        minRadiusMm: 120,
        bendable: true,
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      raw_mdf_18: {
        ...baseDefaultMat,
        minRadiusMm: 120,
        bendable: true,
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      mdf_bendable: {
        ...baseDefaultMat,
        minRadiusMm: 80,
        bendable: true,
        methodLimits: {
          '5+3': { minRadiusMm: 80, bendable: true, allowed: true, costRank: 1 },
          '3+3+3': { minRadiusMm: 60, bendable: true, allowed: true, costRank: 2 },
          'Kerf 16+3': { minRadiusMm: 100, bendable: true, allowed: true, costRank: 3 },
          SOLID_LAMINATED: { minRadiusMm: 10, bendable: false, allowed: true, costRank: 4 },
          SOLID_MACHINED: { minRadiusMm: 5, bendable: false, allowed: true, costRank: 5 },
          SEGMENTED_FACETED: { minRadiusMm: 15, bendable: false, allowed: true, costRank: 6 },
        },
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      ...(overrides.materialLimits ?? {}),
    },
    calibration: {
      standards: verified as NonNullable<WorkshopStandards['calibration']>['standards'],
    },
    ...overrides,
  };
}

function makeDraft(
  rows: StudioDraft['rows'],
  opts: {
    orderId?: string;
    thicknessMm?: number;
    pressOversizeMm?: number;
    standards?: WorkshopStandards;
  } = {},
): StudioDraft {
  const thickness = opts.thicknessMm ?? 16;
  const pressOversize = opts.pressOversizeMm ?? 0;
  return {
    draftVersion: 2,
    orderId: opts.orderId ?? 'ORD-GOLDEN',
    workshopStandards: opts.standards ?? makeCalibratedStandards(),
    projectDefaults: {
      materialId: thickness === 18 ? 'raw_mdf_18' : 'raw_mdf_16',
      materialType: thickness === 18 ? 'ام‌دی‌اف خام ۱۸ میل' : 'ام‌دی‌اف خام ۱۶ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
      thicknessMm: thickness,
      pressOversizePerSideMm: pressOversize > 0 ? { state: 'VALUE', value: pressOversize } : { state: 'EXPLICIT_ZERO' },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      edgeBandsMm: { state: 'EXPLICIT_ZERO' },
    },
    rows,
  };
}

function bomToCuttingListItems(bomItems: readonly CanonicalBomItem[]): CuttingListItemLike[] {
  return bomItems.map((bom, idx) => ({
    id: `cli-${idx + 1}`,
    productionOrderId: 'ORD-GOLDEN',
    studioRowId: bom.studioRowId,
    partId: bom.partId,
    partIdKey: bom.partId,
    partKey: bom.partKey,
    partName: bom.partName,
    materialType: bom.materialType,
    materialId: bom.materialId,
    lengthMm: bom.cutDims.heightMm,
    widthMm: bom.cutDims.widthMm,
    thicknessMm: bom.thicknessMm,
    quantity: bom.quantity,
    grainDirection: bom.grainDirection,
    partKind: bom.partKind,
    bomKind: bom.bomKind,
    materialRole: bom.materialRole,
    sheetNestable: bom.sheetNestable,
    materialCostExempt: bom.materialCostExempt,
    requiresCnc: bom.requiresCnc,
    hasMiter45: bom.hasMiter45,
    barcode: `69G-${String(idx + 1).padStart(3, '0')}`,
    customWorkflowSteps: bom.route.stations,
    preserveExplicitOrder: bom.route.preserveExplicitOrder,
    assemblyGroupId: bom.assemblyGroupId ?? null,
    integrityMode: bom.integrityMode,
    miterTiming: bom.miterTiming,
    blankId: bom.blankId,
    parentBlankId: bom.parentBlankId,
    splitStage: bom.splitStage,
    designSnapshot: {
      studioRowId: bom.studioRowId,
      partId: bom.partId,
      partKey: bom.partKey,
      partKind: bom.partKind,
      bomKind: bom.bomKind,
      materialId: bom.materialId,
      materialRole: bom.materialRole,
      sheetNestable: bom.sheetNestable,
      materialCostExempt: bom.materialCostExempt,
      finishedDims: bom.finishedDims,
      cutDims: bom.cutDims,
      grainDirection: bom.grainDirection,
      requiresCnc: bom.requiresCnc,
      hasMiter45: bom.hasMiter45,
      cncOps: bom.cncOps,
      route: bom.route,
      assemblyGroupId: bom.assemblyGroupId ?? null,
      integrityMode: bom.integrityMode,
      miterTiming: bom.miterTiming,
      blankId: bom.blankId,
      parentBlankId: bom.parentBlankId,
      splitStage: bom.splitStage,
      consumableMeta: bom.consumableMeta,
      accessoryMeta: bom.accessoryMeta,
      staveMeta: bom.staveMeta,
      seamPartitionMeta: bom.seamPartitionMeta,
    },
  }));
}

describe('M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters)', () => {
  beforeEach(() => {
    localStorage.clear();
    useStudioStore.getState().loadDraft(createDefaultStudioDraft('ORD-GOLDEN-RESET'));
    useStudioStore.getState().setDisplayUnit('cm');
  });

  afterEach(() => {
    cleanup();
  });

  it('Scenario 1: 2-stave L column (MITER 1-edge on each stave) -> compile -> Snapshot v3 round-trip -> 3D orthogonal placement -> cutlist/nesting', () => {
    const lRow = createPresetRow('col_l_2stave', { rowId: 'col-l-1', rowOrder: 0, thicknessMm: 16 });
    const draft = makeDraft([lRow], { orderId: 'ORD-SC1', thicknessMm: 16 });

    const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-SC1' });
    expect(plan.schemaVersion).toBe(3);
    expect(plan.dfm.status).toBe('OK');
    expect(plan.rows[0]!.columnGeometries).toHaveLength(1);
    expect(plan.rows[0]!.columnGeometries[0]!.edges).toHaveLength(2);

    // Snapshot v3 round-trip
    const snapV3 = createOrderSnapshot('ORD-SC1', {
      workshopStandardsSnapshot: plan.workshopStandards,
      approvedPartsSnapshot: plan.approvedPartsSnapshot,
      manufacturingSnapshot: plan.manufacturingSnapshot,
    });
    const roundTripped = readOrderSnapshot(JSON.stringify(snapV3));
    expect(roundTripped.kind).toBe('APPROVED');
    if (roundTripped.kind === 'APPROVED') {
      expect(roundTripped.schemaVersion).toBe(3);
    }

    // 3D placement: two staves rotated orthogonally (90 deg apart)
    const scene = buildStudioScene(plan, { scope: 'active_row', activeRowId: 'col-l-1', draft });
    const stavePlacements = plan.placements3D.filter((p) => p.partKey.startsWith('stave-'));
    expect(stavePlacements).toHaveLength(2);
    const angleDiffRad = Math.abs(stavePlacements[0]!.rotationRad.y - stavePlacements[1]!.rotationRad.y);
    expect(Math.abs(angleDiffRad - Math.PI / 2)).toBeLessThan(1e-3);
    expect(scene.componentCount).toBe(2);

    // Cutlist / Nesting / PDF parity
    const adaptedPlan = adaptCanonicalOrderPlanForNesting(plan);
    const adaptedSnap = adaptOrderSnapshotForNesting(snapV3, { bomItems: plan.bomItems });
    expect(adaptedPlan.nestableRawParts).toHaveLength(2);
    expect(adaptedPlan.excludedParts.every((e) => e.partKind === 'SUB_ASSEMBLY')).toBe(true);
    expect(adaptedSnap.summary).toEqual(adaptedPlan.summary);

    const nested = optimizeMultiMaterial(adaptedPlan.allRawParts, {
      sheetWidth: 2800,
      sheetHeight: 2070,
      trim: 10,
      kerf: 3.2,
    });
    expect(nested.grandTotalParts).toBe(2);

    const pdfParts = normalizeOrderPartsForPdf({
      cuttingListItems: bomToCuttingListItems(plan.bomItems),
    });
    const pdfStaves = pdfParts.filter((p) => p.sheetNestable);
    expect(pdfStaves).toHaveLength(2);
    expect(pdfStaves.every((p) => p.hasMiter45 && p.miterSideCount === 1 && p.miterEdgeTagFa === '۱ طول')).toBe(true);
  });

  it('Scenario 2: 3-stave U column (400 + 800 + 400 mm, ASSEMBLY_OUTER 800x400) -> exact outer dimensions & 3D U-shape', () => {
    const uRow = createPresetRow('col_u_3stave', { rowId: 'col-u-2', rowOrder: 0, thicknessMm: 16 });
    const draft = makeDraft([uRow], { orderId: 'ORD-SC2', thicknessMm: 16 });

    const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-SC2' });
    expect(plan.dfm.status).toBe('OK');

    const staveBoms = plan.bomItems.filter((b) => b.partKey.startsWith('stave-'));
    expect(staveBoms.map((s) => s.finishedDims.widthMm)).toEqual([400, 800, 400]);

    const geom = plan.rows[0]!.columnGeometries[0]!;
    const xs = geom.outerVertices.map((v) => v.xMm);
    const ys = geom.outerVertices.map((v) => v.yMm);
    const spanX = Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10;
    const spanY = Math.round((Math.max(...ys) - Math.min(...ys)) * 10) / 10;
    expect(Math.max(spanX, spanY)).toBe(800);
    expect(Math.min(spanX, spanY)).toBe(400);

    // 3D U-shape placement: left cheek, front face, right cheek have distinct 90-deg turns summing to 180 deg U
    const stavePlacements = plan.placements3D.filter((p) => p.partKey.startsWith('stave-'));
    expect(stavePlacements).toHaveLength(3);
    expect(Math.abs(stavePlacements[0]!.rotationRad.y - stavePlacements[2]!.rotationRad.y)).toBeCloseTo(
      Math.PI,
      3,
    );
  });

  it('Scenario 3: 6-stave customer column (100,150,200,200,150,100 mm; FLAT/FLUTED/DOOR_FRAME) -> zero leakage + synchronized 3-view UI highlight', async () => {
    const row6 = createPresetRow('col_customer_6stave', {
      rowId: 'col-6-sc3',
      rowOrder: 0,
      thicknessMm: 16,
    });
    const draft = makeDraft([row6], { orderId: 'ORD-SC3', thicknessMm: 16 });

    const plan = compileStudioDraftToOrderPlan(draft, { orderId: 'ORD-SC3' });
    expect(plan.dfm.status).toBe('OK');

    const staveBoms = plan.bomItems.filter((b) => b.partKey.startsWith('stave-'));
    expect(staveBoms.map((s) => s.finishedDims.widthMm)).toEqual([100, 150, 200, 200, 150, 100]);
    // Re-entrant inside miters on stave-2 (+16mm) and stave-6 (+16mm)
    expect(staveBoms[1]!.rawCutDims.widthMm).toBe(166);
    expect(staveBoms[5]!.rawCutDims.widthMm).toBe(116);

    // Zero leakage between staves
    expect(resolveRowFaceCanvas(row6, 'stave-1')).toBeNull();
    expect(resolveRowFaceCanvas(row6, 'stave-2')?.zones[0]?.profile).toBe('FLUTED');
    expect(resolveRowFaceCanvas(row6, 'stave-3')?.zones[0]?.profile).toBe('SHAKER');
    expect(resolveRowFaceCanvas(row6, 'stave-4')?.zones[0]?.profile).toBe('SHAKER');
    expect(resolveRowFaceCanvas(row6, 'stave-5')?.zones[0]?.profile).toBe('FLUTED');
    expect(resolveRowFaceCanvas(row6, 'stave-6')).toBeNull();

    // Synchronized 3-view UI highlight
    act(() => {
      useStudioStore.getState().loadDraft(draft);
      useStudioStore.getState().setActiveRow('col-6-sc3');
    });
    render(
      <div>
        <StudioStage2D />
        <StudioCommandGrid />
      </div>,
    );
    // The viewer is a cold dynamic import in the full suite. Keep the selection
    // assertions synchronous once the actual viewer (not its fallback) mounts.
    const mountStart = performance.now();
    await screen.findByTestId('studio-viewer-3d', {}, { timeout: 10_000 });
    console.info(`[v63] viewer ready in ${(performance.now() - mountStart).toFixed(1)}ms`);

    fireEvent.click(screen.getByTestId('top-plan-stave-F4'));
    expect(screen.getByTestId('top-plan-stave-F4').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('unrolled-face-F4').getAttribute('data-active')).toBe('true');
    expect(screen.getByTestId('stave-row-stave-4').getAttribute('data-active-stave')).toBe('true');
    expect(screen.getByTestId('studio-viewer-3d').getAttribute('data-active-face-id')).toBe('stave-4');
  });

  it('Scenario 4: 5-stave column with 3 connected staves in Group A + 2 SEPARATE staves -> 1 SUB_ASSEMBLY + 2 independent COMPONENT BOM items & grouped PDF card', () => {
    const chain5: ColumnChainSpecInput = {
      kind: 'STAVE_CHAIN',
      dimensionBasis: 'FINISHED_FACE',
      widthDistribution: 'MANUAL_WITH_LOCKS',
      form: 'STEPPED_N',
      heightMm: 2400,
      thicknessMm: 16,
      closedLoop: false,
      generateBulkheads: false,
      staves: [
        {
          id: 'stave-1',
          label: 'لت ۱',
          quantity: 1,
          widthMm: 150,
          heightMm: 2400,
          thicknessMm: 16,
          role: 'VISIBLE_FACADE',
          miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
          assemblyGroupId: 'group-A',
          integrityMode: 'CONNECTED_TO_END',
        },
        {
          id: 'stave-2',
          label: 'لت ۲',
          quantity: 1,
          widthMm: 300,
          heightMm: 2400,
          thicknessMm: 16,
          role: 'VISIBLE_FACADE',
          jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
          miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'MITER_45', angleDeg: 45 } },
          assemblyGroupId: 'group-A',
          integrityMode: 'CONNECTED_TO_END',
        },
        {
          id: 'stave-3',
          label: 'لت ۳',
          quantity: 1,
          widthMm: 150,
          heightMm: 2400,
          thicknessMm: 16,
          role: 'VISIBLE_FACADE',
          jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
          miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
          assemblyGroupId: 'group-A',
          integrityMode: 'CONNECTED_TO_END',
        },
        {
          id: 'stave-4',
          label: 'لت ۴ منفک',
          quantity: 1,
          widthMm: 120,
          heightMm: 2400,
          thicknessMm: 16,
          role: 'VISIBLE_FACADE',
          jointToPrev: { kind: 'NONE', angleDeg: 0, deductFrom: 'NEITHER' },
          miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
          assemblyGroupId: null,
          integrityMode: 'SEPARATE',
        },
        {
          id: 'stave-5',
          label: 'لت ۵ منفک',
          quantity: 1,
          widthMm: 120,
          heightMm: 2400,
          thicknessMm: 16,
          role: 'VISIBLE_FACADE',
          jointToPrev: { kind: 'NONE', angleDeg: 0, deductFrom: 'NEITHER' },
          miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'NONE', angleDeg: 0 } },
          assemblyGroupId: null,
          integrityMode: 'SEPARATE',
        },
      ],
    };

    const row: StudioDraft['rows'][number] = {
      studioRowId: 'col-5-sc4',
      rowOrder: 0,
      label: 'ستون ۵ لته گروه A + منفک',
      quantity: 1,
      kind: 'COLUMN',
      spec: { columnSpec: chain5 },
    };

    const plan = compileStudioDraftToOrderPlan(makeDraft([row], { orderId: 'ORD-SC4' }), {
      orderId: 'ORD-SC4',
    });
    expect(plan.dfm.status).toBe('OK');

    const subAssemblies = plan.bomItems.filter((b) => b.partKind === 'SUB_ASSEMBLY');
    expect(subAssemblies).toHaveLength(1);
    expect(subAssemblies[0]!.assemblyGroupId).toBe('group-A');

    const separateStaves = plan.bomItems.filter(
      (b) => b.partKind === 'COMPONENT' && b.integrityMode === 'SEPARATE',
    );
    expect(separateStaves).toHaveLength(2);
    expect(separateStaves.map((s) => s.partKey)).toEqual(['stave-stave-4', 'stave-stave-5']);
    expect(separateStaves.every((s) => s.assemblyGroupId === null)).toBe(true);

    // Group A bindings only link staves 1..3 to the SUB_ASSEMBLY parent
    const boundChildIds = plan.assemblyBindings.map((b) => b.childPartId);
    expect(boundChildIds).toHaveLength(3);
    expect(boundChildIds.some((id) => id.includes('stave-4') || id.includes('stave-5'))).toBe(false);

    // PDF unit grouping puts Group A staves under one group card
    const pdfParts = normalizeOrderPartsForPdf({
      cuttingListItems: bomToCuttingListItems(plan.bomItems),
    });
    const cards = buildUnitSheetCards(pdfParts);
    const groupACard = cards.find((c) => c.assemblyGroupId === 'group-A');
    expect(groupACard).toBeTruthy();
    expect(groupACard!.frontRows).toHaveLength(3);
  });

  it('Scenario 5: VENEER + miterTiming AFTER_COATING -> route VENEER_PRESS -> ... -> MITER -> ASSM -> TRIM -> QC_PACK + station tablet & reprint label badges', async () => {
    const seq = sequenceProductionRoute({
      stations: ['SAW', 'VENEER_PRESS', 'CNC', 'MITER', 'ASSM', 'TRIM', 'QC_PACK'],
      coating: 'VENEER',
      miterTiming: 'AFTER_COATING',
      requiresCnc: true,
      hasMiter: true,
    });
    expect(seq.issues).toEqual([]);
    const st = seq.route.stations;
    expect(st.indexOf('SAW')).toBeLessThan(st.indexOf('VENEER_PRESS'));
    expect(st.indexOf('VENEER_PRESS')).toBeLessThan(st.indexOf('MITER'));
    expect(st.indexOf('MITER')).toBeLessThan(st.indexOf('ASSM'));
    expect(st.indexOf('ASSM')).toBeLessThan(st.indexOf('TRIM'));
    expect(st.indexOf('TRIM')).toBeLessThan(st.indexOf('QC_PACK'));

    // Also verify full studio compile of VENEER + AFTER_COATING column
    const colRow = createPresetRow('col_customer_6stave', {
      rowId: 'col-veneer-sc5',
      rowOrder: 0,
      thicknessMm: 16,
    });
    const plan = compileStudioDraftToOrderPlan(makeDraft([colRow], { orderId: 'ORD-SC5' }), {
      orderId: 'ORD-SC5',
    });
    expect(plan.dfm.status).toBe('OK');
    const stave2Bom = plan.bomItems.find((b) => b.partKey === 'stave-stave-2')!;
    expect(stave2Bom.miterTiming).toBe('AFTER_COATING');
    expect(stave2Bom.route.stations.indexOf('VENEER_PRESS')).toBeLessThan(
      stave2Bom.route.stations.indexOf('MITER'),
    );
    expect(stave2Bom.route.stations.indexOf('MITER')).toBeLessThan(
      stave2Bom.route.stations.indexOf('ASSM'),
    );

    // StationVisualTableWorkspace renders group, timing, blank provenance, and route badges
    const cli = bomToCuttingListItems([stave2Bom])[0]!;
    const tabletPiece: CncPieceInput = {
      id: 'piece-sc5-1',
      name: stave2Bom.partName,
      barcode: '69S005-001',
      width: stave2Bom.cutDims.widthMm,
      height: stave2Bom.cutDims.heightMm,
      thickness: stave2Bom.thicknessMm,
      hasMiter45: true,
      requiresCnc: true,
      fullRoute: stave2Bom.route.stations,
      snapshot: {
        ...(cli.designSnapshot as Record<string, unknown>),
        blankId: 'blank-group-A',
        surfaceSummary: {
          faceId: 'stave-2',
          machiningOpKinds: ['FLUTED'],
          consumableLinearMeters: 0,
          maxOverlapDepthMm: 3.5,
          remainingWebMm: 12.5,
          bevelEdgeInterference: false,
        },
      } as unknown as CncPieceInput['snapshot'],
    };

    const workStates = new Map<string, PieceWorkVisualState>([['piece-sc5-1', 'UNTOUCHED']]);
    const { unmount: unmountStation } = render(
      <StationVisualTableWorkspace
        stationCode="MITER"
        stationName="فارسی‌بر"
        pieces={[tabletPiece]}
        workStateById={workStates}
        counts={{ untouched: 1, done: 0, defect: 0 }}
        defective={{}}
        onInspect={() => {}}
        onToggleDone={() => {}}
        onReportDefect={() => {}}
      />,
    );
    expect(screen.getByTestId('station-piece-group-badge-piece-sc5-1').textContent).toContain('group-A');
    expect(screen.getByTestId('station-piece-timing-badge-piece-sc5-1').textContent).toContain(
      'فارسی بعد از روکش',
    );
    expect(screen.getByTestId('station-piece-blank-badge-piece-sc5-1').textContent).toContain(
      'blank-',
    );
    const routeStrip = screen.getByTestId('station-piece-route-strip-piece-sc5-1').textContent ?? '';
    expect(routeStrip).toContain('VENEER_PRESS');
    expect(routeStrip.indexOf('VENEER_PRESS')).toBeLessThan(routeStrip.indexOf('MITER'));
    unmountStation();

    // PartBarcodeReprintDialog renders group, timing, blank provenance & 50x50 label route
    apiMocks.reprintPartBarcode.mockResolvedValue({
      success: true,
      message: 'ok',
      action: 'REPRINT',
      pieceIndex: 1,
      piecePrintCount: 1,
      rowPrintCount: 1,
      orderCode: '69S005',
      customerName: 'مشتری نمونه',
      part: {
        ...cli,
        id: 'item-1',
        designSnapshot: tabletPiece.snapshot,
      },
      printData: {
        barcode: '69S005-001',
        partName: stave2Bom.partName,
        orderCode: '69S005',
        pieceIndex: 1,
        printCount: 1,
      },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PartBarcodeReprintDialog
          open
          onOpenChange={() => {}}
          part={{
            id: 'item-1',
            productionOrderId: 'ORD-SC5',
            partName: stave2Bom.partName,
            materialType: stave2Bom.materialType,
            lengthMm: stave2Bom.cutDims.heightMm,
            widthMm: stave2Bom.cutDims.widthMm,
            thicknessMm: stave2Bom.thicknessMm,
            quantity: 1,
            grainDirection: 'NONE',
            barcode: '69S005-001',
            isCut: true,
            isEdged: false,
            isCncDone: false,
            isAssembled: false,
            status: 'PENDING',
            createdAt: new Date().toISOString(),
            designSnapshot: tabletPiece.snapshot,
          }}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('reprint-studio-metadata-badges').textContent).toContain('فارسی بعد از روکش');
    fireEvent.click(screen.getByRole('button', { name: /تایید و صدور لیبل مجدد/ }));
    const label = await screen.findByTestId('piece-label-50');
    const routeChipsText = label.querySelector('[data-testid="route-chips"]')?.textContent ?? '';
    expect(routeChipsText).toContain('VENEER_PRESS');
    expect(routeChipsText).toContain('MITER');
    expect(routeChipsText.indexOf('VENEER_PRESS')).toBeLessThan(routeChipsText.indexOf('MITER'));
  });

  it('Scenario 6: Stave with PlusChoob door frame + asymmetric margins 60, 100, 100, 140 mm (6, 10, 10, 14 cm) -> direct canvas margin edit updates ResolvedFaceCanvas & CNC ops', () => {
    const row6 = createPresetRow('col_customer_6stave', {
      rowId: 'col-sc6',
      rowOrder: 0,
      thicknessMm: 16,
    });
    const draft = makeDraft([row6], { orderId: 'ORD-SC6', thicknessMm: 16 });
    act(() => {
      useStudioStore.getState().loadDraft(draft);
      useStudioStore.getState().setActiveRow('col-sc6');
      useStudioStore.getState().setActiveFace('stave-3');
      useStudioStore.getState().setDisplayUnit('cm');
    });

    const st0 = useStudioStore.getState();
    render(
      <Stage2DBlueprintSvg
        row={st0.draft.rows[0]!}
        compiledRow={st0.compiledPlan.rows[0]!}
        activeFaceId="stave-3"
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="cm"
      />,
    );

    const applyMarginCm = (side: 'top' | 'bottom' | 'left' | 'right', valCm: string) => {
      fireEvent.click(screen.getByTestId(`blueprint-margin-badge-${side}`));
      const inp = screen.getByTestId('blueprint-margin-popover-input') as HTMLInputElement;
      fireEvent.change(inp, { target: { value: valCm } });
      fireEvent.click(screen.getByTestId('blueprint-margin-popover-apply'));
    };

    // 6, 10, 10, 14 cm -> 60, 100, 100, 140 mm
    applyMarginCm('top', '6');
    applyMarginCm('left', '10');
    applyMarginCm('right', '10');
    applyMarginCm('bottom', '14');

    const stAfter = useStudioStore.getState();
    const updatedRow = stAfter.draft.rows[0]!;
    const rawCanvas = resolveRowFaceCanvas(updatedRow, 'stave-3')!;
    expect(rawCanvas.margins).toEqual({ top: 60, left: 100, right: 100, bottom: 140 });

    const compiledStave3 = stAfter.compiledPlan.rows[0]!.resolvedFaceCanvases.find(
      (c) => c.faceId === 'stave-3',
    )!;
    // Wait: stave-3 width is 200mm; left 100 + right 100 would collapse innerWidth to 0!
    // Use stave width 400mm (or verify exact margins on 400mm stave) so innerFrame is strictly positive & CNC ops emit cleanly!
    expect(compiledStave3).toBeUndefined(); // because 200 - 100 - 100 = 0 collapses innerFrame

    // Update stave-3 width to 400mm (40cm) and re-verify ResolvedFaceCanvas + CNC ops
    act(() => {
      useStudioStore.getState().updateColumnStave('col-sc6', 'stave-3', (s) => ({
        ...s,
        widthMm: 400,
      }));
    });
    const compiled400 = useStudioStore.getState().compiledPlan.rows[0]!.resolvedFaceCanvases.find(
      (c) => c.faceId === 'stave-3',
    )!;
    expect(compiled400.innerFrame).toEqual({
      xMm: 100,
      yMm: 60,
      widthMm: 200,
      heightMm: 2200,
    });
    expect((compiled400.cncOps ?? []).length).toBeGreaterThan(0);
  });

  it('Scenario 7: 800x400 RECT_FILLETED at R20 (BLOCKED for 5+3 + suggested alternatives), R100 (corners + bulkheads), and R400 (180 deg semicircle + developCurveSkin & placeCurveSeams + 0mm tangents omitted)', () => {
    const standards = makeCalibratedStandards();

    // 1. R20 with 5+3 -> BLOCKED with alternatives
    const r20Row = createPresetRow('col_rect_filleted_r20', { rowId: 'rf-r20', thicknessMm: 18 });
    const r20Plan = compileStudioDraftToOrderPlan(
      makeDraft([r20Row], { orderId: 'ORD-RF20', thicknessMm: 18, standards }),
      { orderId: 'ORD-RF20' },
    );
    expect(r20Plan.dfm.status).toBe('BLOCKED');
    const r20Issue = r20Plan.dfm.issues.find(
      (i) => i.severity === 'BLOCKED' && /RADIUS|METHOD/i.test(i.code),
    );
    expect(r20Issue).toBeTruthy();
    expect(r20Issue!.suggestedFix?.alternatives?.length ?? 0).toBeGreaterThan(0);
    // Cross-section preview still resolves
    expect(r20Plan.rows[0]!.columnGeometries).toHaveLength(1);

    // 2. R100 -> OK with curved arcs + flat staves + bulkheads
    const r100Row = createPresetRow('col_rect_filleted_r100', { rowId: 'rf-r100', thicknessMm: 18 });
    const r100Plan = compileStudioDraftToOrderPlan(
      makeDraft([r100Row], { orderId: 'ORD-RF100', thicknessMm: 18, standards }),
      { orderId: 'ORD-RF100' },
    );
    expect(r100Plan.dfm.status).toBe('OK');
    expect(r100Plan.rows[0]!.columnGeometries[0]!.curvedArcs?.length).toBe(2);
    expect(r100Plan.rows[0]!.columnGeometries[0]!.bulkheads.length).toBeGreaterThanOrEqual(4);
    expect(r100Plan.bomItems.some((b) => b.partKey.startsWith('bulkhead-'))).toBe(true);

    // 3. R400 -> exact 180 deg semicircle + developCurveSkin & placeCurveSeams + 0mm tangents omitted
    const r400Row = createPresetRow('col_rect_filleted_r400_semi', {
      rowId: 'rf-r400',
      thicknessMm: 18,
    });
    const r400Plan = compileStudioDraftToOrderPlan(
      makeDraft([r400Row], { orderId: 'ORD-RF400', thicknessMm: 18, standards }),
      { orderId: 'ORD-RF400' },
    );
    expect(r400Plan.dfm.status).toBe('OK');
    const r400Geom = r400Plan.rows[0]!.columnGeometries[0]!;
    expect(r400Geom.curvedArcs).toHaveLength(1);
    expect(r400Geom.curvedArcs![0]!.sweepDeg).toBe(180);
    expect(r400Geom.curvedArcs![0]!.finishedRadiusMm).toBe(400);
    expect(r400Plan.rows[0]!.curveDevelopments.length).toBeGreaterThanOrEqual(1);
    // 0mm straight tangents omitted from flat StaveSpec BOM parts
    for (const item of r400Plan.bomItems) {
      expect(item.cutDims.widthMm).toBeGreaterThan(0);
      expect(item.cutDims.heightMm).toBeGreaterThan(0);
    }
    const r400Spec = (r400Row.spec as StudioColumnRowSpec).columnSpec as RectFilletedSpec;
    expect(r400Spec.shellMode).toBe('CONTINUOUS_SHELL');
  });

  it('Scenario 8: FLUTED stave + LIGHT_LINER (widthMm 18, depthMm 8, offsetMm 10) -> valid CNC ops, consumable BOM excluded from nesting, remaining-web check (10>=4 OK, 3<4 BLOCKED), plus MONOLITHIC_BLANK child exclusion', () => {
    const buildScenario8Row = (linerDepthMm: number, integrityMode: 'CONNECTED_TO_END' | 'MONOLITHIC_BLANK' = 'CONNECTED_TO_END'): StudioDraft['rows'][number] => {
      const chain: ColumnChainSpecInput = {
        kind: 'STAVE_CHAIN',
        dimensionBasis: 'FINISHED_FACE',
        widthDistribution: 'MANUAL_WITH_LOCKS',
        form: 'L_2',
        heightMm: 2400,
        thicknessMm: 18,
        closedLoop: false,
        generateBulkheads: false,
        finish: 'VENEER',
        staves: [
          {
            id: 'stave-1',
            label: 'لت راه‌راه + لاینر',
            quantity: 1,
            widthMm: 300,
            heightMm: 2400,
            thicknessMm: 18,
            role: 'VISIBLE_FACADE',
            miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } },
            assemblyGroupId: 'grp-sc8',
            integrityMode,
            miterTiming: 'AFTER_COATING',
            surface: {
              machiningOperations: [
                {
                  id: 'fluted-1',
                  kind: 'FLUTED',
                  orientation: 'VERTICAL',
                  grooveWidthMm: 8,
                  depthMm: 4,
                  pitchMm: 22,
                  lineCount: 6,
                  withFrame: false,
                  margins: { top: 40, bottom: 40, left: 60, right: 60 },
                },
              ],
              surfaceElements: [
                {
                  id: 'liner-1',
                  kind: 'LIGHT_LINER',
                  orientation: 'VERTICAL',
                  refEdge: 'LEFT',
                  offsetMm: 10,
                  widthMm: 18,
                  depthMm: linerDepthMm,
                  spanMode: 'FULL',
                  startMarginMm: 0,
                  endMarginMm: 0,
                  variant: 'recessed',
                },
              ],
              independentAccessories: [
                {
                  id: 'acc-rack-1',
                  kind: 'STEMWARE_RACK',
                  mode: 'HARDWARE_ACCESSORY',
                  quantity: 1,
                  widthMm: 300,
                  depthMm: 220,
                  sku: 'SKU-RACK-1',
                  label: 'جاگیلاسی استیل',
                },
              ],
            },
          },
          {
            id: 'stave-2',
            label: 'لت بغل',
            quantity: 1,
            widthMm: 200,
            heightMm: 2400,
            thicknessMm: 18,
            role: 'VISIBLE_FACADE',
            jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
            miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } },
            assemblyGroupId: 'grp-sc8',
            integrityMode,
            miterTiming: 'AFTER_COATING',
          },
        ],
      };
      return {
        studioRowId: 'col-sc8',
        rowOrder: 0,
        label: 'ستون سناریو ۸',
        quantity: 1,
        kind: 'COLUMN',
        spec: { finish: 'VENEER', columnSpec: chain },
      };
    };

    // 1. Remaining web 18 - 8 = 10 >= 4 -> OK
    const okPlan = compileStudioDraftToOrderPlan(
      makeDraft([buildScenario8Row(8)], { orderId: 'ORD-SC8-OK', thicknessMm: 18 }),
      { orderId: 'ORD-SC8-OK' },
    );
    expect(okPlan.dfm.status).toBe('OK');

    const stave1Bom = okPlan.bomItems.find((b) => b.partKey === 'stave-stave-1')!;
    expect(stave1Bom.cncOps.some((op) => op.type === 'LIGHT_LINER_CHANNEL')).toBe(true);
    expect(stave1Bom.cncOps.some((op) => op.type === 'FLUTED_GROOVES')).toBe(true);

    const linerBom = okPlan.bomItems.find((b) => b.bomKind === 'CONSUMABLE')!;
    expect(linerBom).toBeTruthy();
    expect(linerBom.sheetNestable).toBe(false);
    expect(linerBom.materialCostExempt).toBe(true);
    expect(linerBom.consumableMeta?.linearMeters).toBe(2.4);

    // studio-nesting-adapter excludes LIGHT_LINER consumable & HARDWARE_ACCESSORY & SUB_ASSEMBLY
    const adaptedOk = adaptCanonicalOrderPlanForNesting(okPlan);
    expect(adaptedOk.nestableRawParts).toHaveLength(2);
    expect(adaptedOk.nestableRawParts.some((p) => p.bomKind === 'CONSUMABLE')).toBe(false);
    expect(adaptedOk.nestableRawParts.some((p) => p.bomKind === 'HARDWARE_ACCESSORY')).toBe(false);
    expect(adaptedOk.nonNestableBreakdown.consumables).toHaveLength(1);
    expect(adaptedOk.nonNestableBreakdown.totalConsumableLinearMeters).toBe(2.4);
    expect(adaptedOk.nonNestableBreakdown.accessories).toHaveLength(1);
    expect(adaptedOk.nonNestableBreakdown.totalAccessoryCount).toBe(1);

    const aggAdapted = adaptAggregatedCutlistForNesting(okPlan);
    expect(aggAdapted.nestableRawParts).toHaveLength(2);
    expect(aggAdapted.nonNestableBreakdown.totalConsumableLinearMeters).toBe(2.4);

    // Workshop PDF surfaces LIGHT_LINER offset tags cleanly
    const pdfParts = normalizeOrderPartsForPdf({
      cuttingListItems: bomToCuttingListItems(okPlan.bomItems),
    });
    const pdfStave1 = pdfParts.find((p) => p.rawItem?.partKey === 'stave-stave-1')!;
    expect(pdfStave1.surfaceElementTags?.some((t) => t.includes('لاینر نوری') && t.includes('10'))).toBe(true);

    const smartCut = resolveOrderSmartCutPlan({}, pdfParts);
    expect(smartCut.sheetNestableParts).toHaveLength(2);
    expect(smartCut.nonSheetParts.some((p) => p.bomKind === 'CONSUMABLE')).toBe(true);

    const { container } = render(
      <WoodUnitsSheet
        order={{
          code: '69S008',
          customerName: 'کارفرمای آزمایشی',
          cuttingListItems: bomToCuttingListItems(okPlan.bomItems),
        }}
        dimUnit="mm"
      />,
    );
    expect(container.textContent).toContain('فارسی بعد از روکش');
    expect(container.textContent).toContain('لاینر نوری');
    cleanup();

    // 2. Remaining web 18 - 15 = 3 < 4 -> BLOCKED
    const blockedPlan = compileStudioDraftToOrderPlan(
      makeDraft([buildScenario8Row(15)], { orderId: 'ORD-SC8-BLK', thicknessMm: 18 }),
      { orderId: 'ORD-SC8-BLK' },
    );
    expect(blockedPlan.dfm.status).toBe('BLOCKED');
    expect(blockedPlan.dfm.issues.some((i) => i.code === 'REMAINING_WEB_BELOW_MIN')).toBe(true);

    // 3. MONOLITHIC_BLANK: only parent ManufacturingBlank is nestable; child FinishedPieces are excluded
    const monoPlan = compileStudioDraftToOrderPlan(
      makeDraft([buildScenario8Row(8, 'MONOLITHIC_BLANK')], {
        orderId: 'ORD-SC8-MONO',
        thicknessMm: 18,
      }),
      { orderId: 'ORD-SC8-MONO' },
    );
    expect(monoPlan.dfm.status).toBe('OK');
    const adaptedMono = adaptCanonicalOrderPlanForNesting(monoPlan);
    expect(adaptedMono.nestableRawParts).toHaveLength(1);
    expect(adaptedMono.nestableRawParts[0]!.partKey).toContain('blank-');
    expect(adaptedMono.nonNestableBreakdown.monolithicChildPieceCount).toBe(2);

    const cliMono = adaptCuttingListItemsForNesting(bomToCuttingListItems(monoPlan.bomItems));
    expect(cliMono.nestableRawParts).toHaveLength(1);
    expect(cliMono.nonNestableBreakdown.monolithicChildPieceCount).toBe(2);
  });
});
