import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
  type FaceCanvas,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { adaptCanonicalOrderPlanForNesting } from '@/lib/studio-nesting-adapter';
import { DoorFacadeStudio } from '../DoorFacadeStudio';
import { useStudioStore } from '../studio-store';
import { TestBlumStep2Container } from '../../test-blum/TestBlumStep2Container';
import { ModernOrderWizard } from '../../modern-order-wizard';
import { getAutoSaveStorageKey } from '../../order-drafts-manager';

const mockCreateWoodProductionOrder = vi.fn();
const mockCompileStudioDraft = vi.fn();
const mockUpsertAutoSave = vi.fn();
const mockClearAutoSave = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastInfo = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    error: (...args: any[]) => mockToastError(...args),
    success: (...args: any[]) => mockToastSuccess(...args),
    info: (...args: any[]) => mockToastInfo(...args),
    warning: vi.fn(),
  },
}));

vi.mock('@/lib/api', () => ({
  apiUrl: () => 'http://localhost:3000',
  apiFetch: vi.fn().mockResolvedValue({ revisions: [] }),
  createWoodProductionOrder: (...args: any[]) => mockCreateWoodProductionOrder(...args),
  compileStudioDraft: (...args: any[]) => mockCompileStudioDraft(...args),
  listOrderRevisions: vi.fn().mockResolvedValue({ orderId: 'ord-e2e', currentRevisionNumber: 0, revisions: [] }),
  deleteStudioRow: vi.fn().mockResolvedValue({ deleted: true }),
  createCustomer: vi.fn(),
  searchCustomers: vi.fn().mockResolvedValue([]),
  getCustomer: vi.fn().mockResolvedValue(null),
  lookupCustomer: vi.fn().mockResolvedValue({ exactMatch: null, similarCustomers: [] }),
  getWarehouses: vi
    .fn()
    .mockResolvedValue([{ id: 'wh-1', code: 'MAIN', name: 'انبار مرکزی', isActive: true }]),
  checkFormulaStock: vi.fn().mockResolvedValue(null),
  getProducts: vi.fn().mockResolvedValue([]),
  searchProducts: vi.fn().mockResolvedValue([]),
  getCategories: vi.fn().mockResolvedValue([]),
  getUsers: vi.fn().mockResolvedValue([]),
  sendTrackingLinkSms: vi.fn(),
  getDesignerOrder: vi.fn(),
  getWorkshopServiceRates: vi.fn().mockResolvedValue([]),
  getBoms: vi.fn().mockResolvedValue([]),
  getBomById: vi.fn().mockResolvedValue(null),
  getWoodWorkstations: vi.fn().mockResolvedValue([]),
  getShopSettings: vi.fn().mockResolvedValue({ storedUnit: 'RIAL', panelUnit: 'TOMAN' }),
  getActiveCustomerCategories: vi.fn().mockResolvedValue([]),
  getOffcuts: vi.fn().mockResolvedValue([]),
  createOffcut: vi.fn(),
  getDesignTemplates: vi.fn().mockResolvedValue([]),
  getWoodOrderDrafts: vi.fn().mockResolvedValue([]),
  upsertWoodOrderAutoSaveDraft: (...args: any[]) => mockUpsertAutoSave(...args),
  clearWoodOrderAutoSaveDraft: (...args: any[]) => mockClearAutoSave(...args),
}));

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (typeof Element !== 'undefined') {
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
    if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => {};
  }
});

function makeCalibratedStandards(): WorkshopStandards {
  const std = initialWorkshopStandards();
  const verified: Record<string, { status: 'WORKSHOP_VERIFIED' | 'MATERIAL_VERIFIED' }> = {};
  for (const key of CALIBRATION_KEYS) {
    verified[key] = {
      status: key === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED',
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
    calibration: {
      standards: verified as NonNullable<WorkshopStandards['calibration']>['standards'],
    },
  };
}

function makeFaceCanvas(
  faceId: string,
  profile: FaceCanvas['zones'][number]['profile'],
  opts: {
    depthMm?: number;
    symmetric?: boolean;
    margins?: { top: number; bottom: number; left: number; right: number };
  } = {},
): FaceCanvas {
  return {
    faceId,
    margins: opts.margins ?? { top: 45, bottom: 45, left: 45, right: 45 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: opts.symmetric ?? true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [
      {
        id: `${faceId}-z1`,
        size: { unit: 'FLEX', weight: 1 },
        profile,
        depthMm: opts.depthMm ?? 4,
      },
    ],
  };
}

function make6RowMixedStudioDraft(orderId = 'draft-order-6row'): StudioDraft {
  const octagonProfiles: Array<
    [FaceCanvas['zones'][number]['profile'], number, string, 'NONE' | 'LENGTHWISE' | 'WIDTHWISE']
  > = [
    ['SHAKER', 4, 'MATTE_PU', 'LENGTHWISE'],
    ['DOUBLE_FRAME', 4, 'MATTE_PU', 'WIDTHWISE'],
    ['FLUTED', 3.5, 'SATIN_PU', 'LENGTHWISE'],
    ['HORIZONTAL_GROOVE', 3.5, 'SATIN_PU', 'WIDTHWISE'],
    ['SHAKER', 4, 'MATTE_PU', 'LENGTHWISE'],
    ['ARCH', 4, 'MATTE_PU', 'WIDTHWISE'],
    ['GLASS', 3, 'MATTE_PU', 'LENGTHWISE'],
    ['FLAT', 0, 'RAW', 'NONE'],
  ];

  const faceOverrides: Record<string, any> = {};
  for (let i = 0; i < 8; i++) {
    const faceName = `F${i + 1}`;
    const [profile, depthMm, finish, grainDirection] = octagonProfiles[i]!;
    faceOverrides[`face-${i}`] = {
      faceId: faceName,
      role: i === 7 ? 'HIDDEN_WALL' : 'VISIBLE_FACADE',
      canvas: makeFaceCanvas(faceName, profile, { depthMm }),
      ...(i === 0 ? { materialId: 'walnut_18', materialType: 'ام‌دی‌اف گردو ۱۸ میل' } : {}),
      finish,
      grainDirection,
      bookmatchGroup: 'bm-oct-8',
      grainSequence: i + 1,
    };
  }

  return {
    draftVersion: 2,
    orderId,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'oak_18',
      materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
      thicknessMm: 18,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      edgeBandsMm: { state: 'EXPLICIT_ZERO' },
    },
    rows: [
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
            depthMm: 3,
          }),
        },
      },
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

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function makeWizardPayload(overrides: Record<string, unknown> = {}) {
  return {
    savedAt: '2026-12-13T02:00:00.000Z',
    wizardVersion: 4,
    currentStep: 3,
    projectOrigin: 'DIRECT',
    customerName: 'مهدی کریمی',
    customerPhone: '09123334455',
    projectTitle: 'پروژه ترکیبی ۶ ردیفی',
    productType: 'DOOR',
    technicalReadinessStatus: 'READY_DESIGN',
    step2Mode: 'door_facade_studio',
    doorFacadeStudioDraft: make6RowMixedStudioDraft(),
    orderRates: {
      doorSheetUnitPrice: { amount: 1200000 },
      bodySheetUnitPrice: { amount: 900000 },
      edgeTapeUnitPrice: { amount: 55000 },
      hingeUnitPrice: { amount: 90000 },
      laborPriceRate: { amount: 250000 },
    },
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  useStudioStore.getState().loadDraft(make6RowMixedStudioDraft(), {
    clientRequestId: 'req-e2e-6row-1',
    pendingOrderId: null,
    expectedRevision: undefined,
  });
  mockCreateWoodProductionOrder.mockReset().mockResolvedValue({
    id: 'ord-6row-shell-1',
    code: 'KD-6001',
    revision: 0,
    status: 'DRAFT',
    intakeStage: 'READY_FOR_PRODUCTION',
  });
  mockCompileStudioDraft.mockReset().mockResolvedValue({
    orderId: 'ord-6row-shell-1',
    orderCode: 'KD-6001',
    revisionNumber: 1,
    createdItemsCount: 6,
  });
  mockUpsertAutoSave.mockReset().mockResolvedValue({ id: 'autosave-6row' });
  mockClearAutoSave.mockReset().mockResolvedValue({ deletedCount: 1 });
  mockToastError.mockReset();
  mockToastSuccess.mockReset();
  mockToastInfo.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('Wave 4 Milestone 2.6b — Combined 6-Row Acceptance E2E', () => {
  it('renders 6-row mixed draft in DoorFacadeStudio with exact summary, OK DFM status, and full Nesting parity excluding SUB_ASSEMBLY', () => {
    const draft = make6RowMixedStudioDraft();
    const compiledPlan = compileStudioDraftToOrderPlan(draft, { orderId: 'ord-e2e-nest' });
    expect(compiledPlan.dfm.status).toBe('OK');

    const adapted = adaptCanonicalOrderPlanForNesting(compiledPlan);
    const eligibleBom = compiledPlan.bomItems.filter(
      (b) => b.partKind !== 'SUB_ASSEMBLY' && b.sheetNestable && !b.materialCostExempt,
    );
    expect(adapted.excludedParts.length).toBe(4); // Rows 3, 4, 5, 6 SUB_ASSEMBLY records
    expect(adapted.excludedParts.every((p) => p.partKind === 'SUB_ASSEMBLY')).toBe(true);
    expect(adapted.nestableRawParts.length).toBe(eligibleBom.length);
    expect(adapted.nestableRawParts.every((p) => p.partKind !== 'SUB_ASSEMBLY')).toBe(true);

    // Verify 0.1mm cutDims, materials, roles, studioRowId/partId, CNC ops, routes parity across all 6 rows
    const studioRowsCovered = new Set(adapted.nestableRawParts.map((p) => p.studioRowId));
    expect(studioRowsCovered).toEqual(
      new Set([
        'Row1-Door',
        'Row2-Drawer',
        'Row3-Composite-13pc',
        'Row4-Octagon-8',
        'Row5-Concave-5plus3',
        'Row6-DoubleEdge-Seg',
      ]),
    );
    for (let i = 0; i < eligibleBom.length; i++) {
      const bom = eligibleBom[i]!;
      const raw = adapted.nestableRawParts[i]!;
      expect(raw.partId).toBe(bom.partId);
      expect(raw.studioRowId).toBe(bom.studioRowId);
      expect(raw.materialId).toBe(bom.materialId);
      expect(raw.materialRole).toBe(bom.materialRole);
      expect(raw.cutDims).toEqual(bom.cutDims);
      expect(raw.cncOps).toEqual(bom.cncOps);
      expect(raw.route?.stations).toEqual(bom.route.stations);
    }

    const enterNesting = vi.fn();
    render(<DoorFacadeStudio onEnterNesting={enterNesting} />);
    const bottomBar = screen.getByTestId('studio-bottom-bar');
    const totalBomPieces = compiledPlan.bomItems.reduce((sum, b) => sum + b.quantity, 0);
    expect(bottomBar.textContent).toContain('تعداد قطعات:');
    expect(bottomBar.textContent).toContain(String(totalBomPieces));
    expect(bottomBar.textContent).toContain('هشدارها: 0');
    expect(bottomBar.textContent).toContain('خطاها: 0');
    const enterNestingBtn = within(bottomBar).getByRole('button', { name: /ورود به چیدمان/ });
    expect((enterNestingBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(enterNestingBtn);
    expect(enterNesting).toHaveBeenCalledOnce();

    cleanup();

    // Render TestBlumStep2Container with 6-row draft and verify NestingPanel renders without SUB_ASSEMBLY
    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="سفارش ۶ ردیفی ترکیبی"
          productType="DOOR"
          doorFacadeStudioDraft={draft}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('door-facade-studio')).toBeTruthy();

    const tablist = screen.getByRole('tablist', { name: 'روش ورود اطلاعات سفارش' });
    fireEvent.click(within(tablist).getByRole('tab', { name: /چیدمان و برش/ }));
    expect(screen.getByText('ورق‌های مورد نیاز:')).toBeTruthy();
    expect(screen.getByText('راندمان متوسط چیدمان:')).toBeTruthy();
    expect(screen.queryByText(/مجموعه مونتاژی/)).toBeNull();
  });

  it('ModernOrderWizard two-tier autosave (250ms local + 2000ms server) persists 6-row doorFacadeStudioDraft and studioRecovery', async () => {
    vi.useFakeTimers();
    const qc = createQueryClient();
    const emergencyKey = getAutoSaveStorageKey('new');

    const initialPayload = makeWizardPayload({
      currentStep: 1,
      studioRecovery: {
        clientRequestId: 'req-autosave-6row',
        pendingOrderId: 'ord-existing-77',
        expectedRevision: 2,
      },
    });

    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          onClose={vi.fn()}
          initialLocalDraftPayload={initialPayload}
        />
      </QueryClientProvider>,
    );

    // Flush mount/restore cycle
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    // Trigger a user edit in Step 1 (customerName) so autosave effect runs
    const customerInput = screen.getByLabelText('نام و نام خانوادگی مشتری نهایی');
    fireEvent.change(customerInput, { target: { value: 'مهدی کریمی ویرایش‌شده' } });

    // Tier 1: 250ms local emergency draft
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    const savedLocalRaw = localStorage.getItem(emergencyKey);
    expect(savedLocalRaw).toBeTruthy();
    const savedLocal = JSON.parse(savedLocalRaw!);
    expect(savedLocal.doorFacadeStudioDraft.rows).toHaveLength(6);
    expect(savedLocal.studioRecovery).toMatchObject({
      clientRequestId: 'req-autosave-6row',
      pendingOrderId: 'ord-existing-77',
      expectedRevision: 2,
    });
    expect(mockUpsertAutoSave).not.toHaveBeenCalled();

    // Tier 2: 2000ms server upsertAutoSave
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });

    expect(mockUpsertAutoSave).toHaveBeenCalledTimes(1);
    const serverCall = mockUpsertAutoSave.mock.calls[0]![0];
    expect(serverCall.partsCount).toBe(6);
    expect(serverCall.payload.doorFacadeStudioDraft.rows).toHaveLength(6);
    expect(serverCall.payload.studioRecovery).toMatchObject({
      clientRequestId: 'req-autosave-6row',
      pendingOrderId: 'ord-existing-77',
      expectedRevision: 2,
    });
  });

  it('crash-safe submit and reload recovery on 6-row order: zero duplicate orders/rows, strict 6-key DTO without payloadHash, clears emergency draft only on full success', async () => {
    const qc = createQueryClient();
    const onSuccess = vi.fn();
    const emergencyKey = getAutoSaveStorageKey('new');

    mockCompileStudioDraft.mockRejectedValueOnce(new Error('Compile service timeout'));

    const initialPayload = makeWizardPayload({
      studioRecovery: {
        clientRequestId: 'req-6row-submit-1',
        pendingOrderId: null,
      },
    });

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          onClose={vi.fn()}
          onSuccess={onSuccess}
          initialLocalDraftPayload={initialPayload}
        />
      </QueryClientProvider>,
    );

    const submitBtn = await screen.findByRole('button', {
      name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری/,
    });
    fireEvent.click(submitBtn);
    fireEvent.click(await screen.findByTestId('wizard-confirm-proceed-btn'));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
      expect(mockCompileStudioDraft).toHaveBeenCalledTimes(1);
    });

    // Shell order must omit cuttingRows and carry clientRequestId
    const shellBody = mockCreateWoodProductionOrder.mock.calls[0]![0];
    expect(shellBody.cuttingRows).toBeUndefined();
    expect(shellBody.clientRequestId).toBe('req-6row-submit-1');

    // First compile failed -> emergency draft retains pendingOrderId & clientRequestId & all 6 rows
    expect(onSuccess).not.toHaveBeenCalled();
    let emergencyParsed: any;
    await waitFor(() => {
      const emergencyRaw = localStorage.getItem(emergencyKey);
      expect(emergencyRaw).toBeTruthy();
      emergencyParsed = JSON.parse(emergencyRaw!);
      expect(emergencyParsed.studioRecovery.pendingOrderId).toBe('ord-6row-shell-1');
    });
    expect(emergencyParsed.studioRecovery.expectedRevision).toBe(0);
    expect(emergencyParsed.studioRecovery.clientRequestId).toBe('req-6row-submit-1');
    expect(emergencyParsed.doorFacadeStudioDraft.rows).toHaveLength(6);

    // Full reload from emergency draft & retry
    unmount();
    mockCreateWoodProductionOrder.mockClear();
    mockCompileStudioDraft.mockReset().mockResolvedValueOnce({
      orderId: 'ord-6row-shell-1',
      orderCode: 'KD-6001',
      revisionNumber: 1,
      createdItemsCount: 6,
    });

    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          onClose={vi.fn()}
          onSuccess={onSuccess}
          initialLocalDraftPayload={emergencyParsed}
        />
      </QueryClientProvider>,
    );

    const retrySubmitBtn = await screen.findByRole('button', {
      name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری/,
    });
    fireEvent.click(retrySubmitBtn);
    fireEvent.click(await screen.findByTestId('wizard-confirm-proceed-btn'));

    await waitFor(() => {
      expect(mockCompileStudioDraft).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    // Shell order MUST NOT be created a second time
    expect(mockCreateWoodProductionOrder).not.toHaveBeenCalled();

    const [orderIdArg, compileBody] = mockCompileStudioDraft.mock.calls[0]!;
    expect(orderIdArg).toBe('ord-6row-shell-1');
    expect('payloadHash' in compileBody).toBe(false);
    expect(
      Object.keys(compileBody).every((k) =>
        [
          'studioDraft',
          'idempotencyKey',
          'expectedRevision',
          'acknowledgeDfmWarnings',
          'warningAcknowledgmentNote',
          'reason',
        ].includes(k),
      ),
    ).toBe(true);
    expect(compileBody.studioDraft.rows.map((r: any) => r.studioRowId)).toEqual([
      'Row1-Door',
      'Row2-Drawer',
      'Row3-Composite-13pc',
      'Row4-Octagon-8',
      'Row5-Concave-5plus3',
      'Row6-DoubleEdge-Seg',
    ]);

    await waitFor(() => {
      expect(localStorage.getItem(emergencyKey)).toBeNull();
    });
    expect(mockClearAutoSave).toHaveBeenCalled();
  });
});
