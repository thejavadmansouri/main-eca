import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  CALIBRATION_KEYS,
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import {
  buildCompileStudioDraftPayload,
  shouldDefaultToDoorFacadeStudio,
  studioPlanToWizardNestingParts,
} from '../studio-wizard-adapter';
import { StudioErrorBoundary } from '../StudioErrorBoundary';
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
const { mockOptimizeMultiMaterial } = vi.hoisted(() => ({
  mockOptimizeMultiMaterial: vi.fn(),
}));

vi.mock('../../test-blum/nesting-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../test-blum/nesting-engine')>();
  mockOptimizeMultiMaterial.mockImplementation((...args: Parameters<typeof actual.optimizeMultiMaterial>) =>
    actual.optimizeMultiMaterial(...args),
  );
  return {
    ...actual,
    optimizeMultiMaterial: mockOptimizeMultiMaterial,
  };
});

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
  listOrderRevisions: vi.fn().mockResolvedValue({ orderId: 'ord-1', currentRevisionNumber: 0, revisions: [] }),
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
        materialIds: ['MAT-MDF-16-RAW', 'raw_mdf_16', 'oak_18', 'sub_mdf_16'],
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
      raw_mdf_16: {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
      'MAT-MDF-16-RAW': {
        minRadiusMm: 250,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        structuralGrade: 'STRUCTURAL_MDF',
        verificationStatus: 'MATERIAL_VERIFIED',
      },
    },
    calibration: {
      standards: verified as NonNullable<WorkshopStandards['calibration']>['standards'],
    },
  };
}

function makeOkStudioDraft(orderId = 'draft-order'): StudioDraft {
  return {
    draftVersion: 2,
    orderId,
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'MAT-MDF-16-RAW',
      materialType: 'ام‌دی‌اف خام ۱۶ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ۱۶ میل',
      thicknessMm: 16,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
      pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
      cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
    },
    rows: [
      {
        studioRowId: 'row-door-1',
        rowOrder: 0,
        label: 'درب لابی ۱',
        quantity: 2,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          partName: 'درب لابی ۱',
          widthMm: 500,
          heightMm: 720,
          thicknessMm: 16,
          hingeSide: 'left',
          hasHingeCup: true,
          hingeCupDepthMm: 12.5,
          frontGrooveDepthMm: 0,
        },
      },
    ],
  };
}

function makeColumnStudioDraftWithSubAssembly(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: 'draft-col-sub',
    workshopStandards: makeCalibratedStandards(),
    projectDefaults: {
      materialId: 'MAT-MDF-16-RAW',
      materialType: 'ام‌دی‌اف خام ۱۶ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ۱۶ میل',
      thicknessMm: 16,
      sheetId: 'sheet_std',
      cncBedId: 'cnc_main',
    },
    rows: [
      {
        studioRowId: 'row-col-sub-1',
        rowOrder: 0,
        label: 'ستون ۸ ضلعی سالن',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          partName: 'ستون ۸ ضلعی سالن',
          columnSpec: {
            kind: 'REGULAR',
            heightMm: 1200,
            thicknessMm: 16,
            sideCount: 4,
            diameterMm: 300,
            diameterType: 'INSCRIBED',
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

function makeBaseLocalDraftPayload(overrides: Record<string, unknown> = {}) {
  return {
    savedAt: '2026-12-13T01:00:00.000Z',
    wizardVersion: 4,
    currentStep: 3,
    projectOrigin: 'DIRECT',
    customerName: 'علی رضایی',
    customerPhone: '09121112233',
    projectTitle: 'پروژه درب لابی',
    productType: 'DOOR',
    technicalReadinessStatus: 'READY_DESIGN',
    step2Mode: 'door_facade_studio',
    doorFacadeStudioDraft: makeOkStudioDraft(),
    orderRates: {
      doorSheetUnitPrice: { amount: 1000000 },
      bodySheetUnitPrice: { amount: 800000 },
      edgeTapeUnitPrice: { amount: 50000 },
      hingeUnitPrice: { amount: 80000 },
      laborPriceRate: { amount: 200000 },
    },
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  useStudioStore.getState().loadDraft(makeOkStudioDraft(), {
    clientRequestId: 'req-init-1',
    pendingOrderId: null,
    expectedRevision: undefined,
  });
  mockCreateWoodProductionOrder.mockReset().mockResolvedValue({
    id: 'ord-shell-1',
    code: 'KD-1001',
    revision: 0,
    status: 'DRAFT',
    intakeStage: 'READY_FOR_PRODUCTION',
  });
  mockCompileStudioDraft.mockReset().mockResolvedValue({
    orderId: 'ord-shell-1',
    orderCode: 'KD-1001',
    revisionNumber: 1,
    createdItemsCount: 1,
  });
  mockUpsertAutoSave.mockReset().mockResolvedValue({ id: 'autosave-1' });
  mockClearAutoSave.mockReset().mockResolvedValue({ deletedCount: 1 });
  mockToastError.mockReset();
  mockToastSuccess.mockReset();
  mockToastInfo.mockReset();
  mockOptimizeMultiMaterial.mockClear();
});

afterEach(() => {
  cleanup();
});

describe('Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration', () => {
  it('shouldDefaultToDoorFacadeStudio defaults DOOR/FACADE to studio and preserves legacy drafts', () => {
    expect(shouldDefaultToDoorFacadeStudio({ productType: 'DOOR' })).toBe(true);
    expect(shouldDefaultToDoorFacadeStudio({ productType: 'FACADE' })).toBe(true);
    expect(shouldDefaultToDoorFacadeStudio({ productType: 'CABINET' })).toBe(false);
    expect(shouldDefaultToDoorFacadeStudio({ productType: '' })).toBe(false);
    expect(
      shouldDefaultToDoorFacadeStudio({
        productType: 'CABINET',
        hasStudioDraft: true,
      }),
    ).toBe(true);
    expect(
      shouldDefaultToDoorFacadeStudio({
        productType: 'DOOR',
        savedStep2Mode: 'quick_entry',
        hasStudioDraft: false,
      }),
    ).toBe(false);
    expect(
      shouldDefaultToDoorFacadeStudio({
        productType: 'DOOR',
        savedStep2Mode: 'studio_3d',
        hasStudioDraft: false,
      }),
    ).toBe(false);
    expect(
      shouldDefaultToDoorFacadeStudio({
        productType: 'FACADE',
        hasLegacyParts: true,
        hasStudioDraft: false,
      }),
    ).toBe(false);
  });

  it('TestBlumStep2Container renders exact tab order, defaults to DoorFacadeStudio on DOOR, and preserves legacy quick_entry drafts', () => {
    const qc = createQueryClient();
    const draft = makeOkStudioDraft();

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="سفارش درب"
          productType="DOOR"
          doorFacadeStudioDraft={draft}
        />
      </QueryClientProvider>,
    );

    const tablist = screen.getByRole('tablist', { name: 'روش ورود اطلاعات سفارش' });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.trim())).toEqual([
      'استودیو درب و نما',
      'کاردو دیزاین ۳D',
      'ورود سریع کلاسیک',
      'ورود فایل',
      expect.stringMatching(/^چیدمان و برش/),
    ]);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('door-facade-studio')).toBeTruthy();

    // Legacy quick_entry draft must open in quick_entry untouched
    rerender(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="سفارش قدیمی"
          productType="DOOR"
          mode="quick_entry"
        />
      </QueryClientProvider>,
    );
    const updatedTablist = screen.getByRole('tablist', { name: 'روش ورود اطلاعات سفارش' });
    const updatedTabs = within(updatedTablist).getAllByRole('tab');
    expect(updatedTabs[2]?.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('quick-entry-control-panel')).toBeTruthy();
  });

  it('excludes SUB_ASSEMBLY parts from NestingPanel while retaining sheet-nestable COMPONENT parts', () => {
    const colDraft = makeColumnStudioDraftWithSubAssembly();
    const compiled = compileStudioDraftToOrderPlan(colDraft, { orderId: 'ord-col-nest' });
    const adapted = studioPlanToWizardNestingParts(compiled);

    expect(adapted.excludedParts.some((p) => p.partKind === 'SUB_ASSEMBLY')).toBe(true);
    expect(adapted.nestableRawParts.every((p) => p.partKind !== 'SUB_ASSEMBLY')).toBe(true);
    expect(adapted.nestableRawParts.length).toBeGreaterThan(0);

    const qc = createQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TestBlumStep2Container
          orderName="ستون ۸ ضلعی"
          productType="FACADE"
          doorFacadeStudioDraft={colDraft}
        />
      </QueryClientProvider>,
    );

    // Click Nesting tab ("چیدمان و برش")
    const tablist = screen.getByRole('tablist', { name: 'روش ورود اطلاعات سفارش' });
    fireEvent.click(within(tablist).getByRole('tab', { name: /چیدمان و برش/ }));

    // NestingPanel must show only eligible physical pieces (staves, NOT the SUB_ASSEMBLY parent column)
    expect(screen.getByText('ورق‌های مورد نیاز:')).toBeTruthy();
    expect(screen.getByText('راندمان متوسط چیدمان:')).toBeTruthy();
    expect(screen.queryByText(/مجموعه مونتاژی/)).toBeNull();
  });

  it('buildCompileStudioDraftPayload emits strictly the 6 whitelisted keys and NEVER includes payloadHash', () => {
    const draft = makeOkStudioDraft('ord-77');
    const payload = buildCompileStudioDraftPayload({
      studioDraft: draft,
      recovery: {
        clientRequestId: 'req-77',
        pendingOrderId: 'ord-77',
        expectedRevision: 2,
      },
      acknowledgeDfmWarnings: true,
      warningAcknowledgmentNote: 'تأیید استادکار',
      reason: 'wizard_studio_submit',
    });

    expect(Object.keys(payload).sort()).toEqual([
      'acknowledgeDfmWarnings',
      'expectedRevision',
      'idempotencyKey',
      'reason',
      'studioDraft',
      'warningAcknowledgmentNote',
    ]);
    expect('payloadHash' in payload).toBe(false);
    expect(payload.idempotencyKey).toMatch(/^compile:ord-77:2:/);
    expect(payload.expectedRevision).toBe(2);
  });

  it('StudioErrorBoundary catches render errors with Persian recovery UI and resets cleanly', () => {
    let shouldThrow = true;
    function Bomb(): React.JSX.Element {
      if (shouldThrow) {
        throw new Error('WebGL crash simulation');
      }
      return <div data-testid="recovered-child">OK</div>;
    }

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <StudioErrorBoundary>
        <Bomb />
      </StudioErrorBoundary>,
    );

    expect(screen.getByTestId('studio-error-boundary')).toBeTruthy();
    expect(screen.getByText('خطا در بارگذاری استودیو / نمای سه‌بعدی')).toBeTruthy();

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: /تلاش مجدد/ }));
    expect(screen.getByTestId('recovered-child')).toBeTruthy();
    consoleSpy.mockRestore();
  });

  it('crash-safe submit: sends cuttingRows: undefined, preserves pendingOrderId & emergency draft on compile failure, and skips createWoodProductionOrder on reload retry', async () => {
    const qc = createQueryClient();
    const onSuccess = vi.fn();

    // 1. Simulate compileStudioDraft failing on first submit attempt
    mockCompileStudioDraft.mockRejectedValueOnce(new Error('Network timeout during compile'));

    const initialPayload = makeBaseLocalDraftPayload({
      studioRecovery: {
        clientRequestId: 'req-crash-safe-1',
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

    // Must send cuttingRows: undefined so zero duplicate cutting rows are created
    const createBody = mockCreateWoodProductionOrder.mock.calls[0]![0];
    expect(createBody.cuttingRows).toBeUndefined();
    expect(createBody.clientRequestId).toBe('req-crash-safe-1');

    // Compile request must NEVER contain payloadHash
    const [compiledOrderId, compiledBody] = mockCompileStudioDraft.mock.calls[0]!;
    expect(compiledOrderId).toBe('ord-shell-1');
    expect('payloadHash' in compiledBody).toBe(false);

    // On compile failure, onSuccess must NOT have fired and local emergency draft MUST persist with pendingOrderId
    expect(onSuccess).not.toHaveBeenCalled();
    const emergencyKey = getAutoSaveStorageKey('new');
    const emergencyRaw = localStorage.getItem(emergencyKey);
    expect(emergencyRaw).toBeTruthy();
    const emergencyParsed = JSON.parse(emergencyRaw!);
    expect(emergencyParsed.studioRecovery.pendingOrderId).toBe('ord-shell-1');
    expect(emergencyParsed.studioRecovery.expectedRevision).toBe(0);
    expect(emergencyParsed.studioRecovery.clientRequestId).toBe('req-crash-safe-1');

    // 2. Simulate full page reload & resume from persisted emergency draft
    unmount();
    mockCreateWoodProductionOrder.mockClear();
    mockCompileStudioDraft.mockReset().mockResolvedValueOnce({
      orderId: 'ord-shell-1',
      orderCode: 'KD-1001',
      revisionNumber: 1,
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

    // CRITICAL: Must NOT call createWoodProductionOrder again on reload retry!
    expect(mockCreateWoodProductionOrder).not.toHaveBeenCalled();
    expect(mockCompileStudioDraft.mock.calls[0]![0]).toBe('ord-shell-1');

    // Emergency draft is cleared ONLY after compileStudioDraft succeeds
    await waitFor(() => {
      expect(localStorage.getItem(emergencyKey)).toBeNull();
    });
    expect(mockClearAutoSave).toHaveBeenCalled();
  });

  it('blocks submission when DFM status is BLOCKED and requires explicit acknowledgment dialog when DFM status is WARNING', async () => {
    const qc = createQueryClient();

    // 1. BLOCKED DFM draft: frontGrooveDepth + hingeCupDepth exceeds thickness - minRemainingWeb
    const blockedDraft = makeOkStudioDraft();
    (blockedDraft.rows[0]!.spec as Record<string, unknown>).frontGrooveDepthMm = 10;

    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          onClose={vi.fn()}
          initialLocalDraftPayload={makeBaseLocalDraftPayload({
            doorFacadeStudioDraft: blockedDraft,
          })}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری/ }),
    );
    expect(mockCreateWoodProductionOrder).not.toHaveBeenCalled();
    expect(mockCompileStudioDraft).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith(expect.stringContaining('BLOCKED'));

    cleanup();

    // 2. WARNING DFM draft: uncalibrated workshopStandards -> opens acknowledgment modal first
    const warningDraft = makeOkStudioDraft();
    warningDraft.workshopStandards = initialWorkshopStandards();

    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          onClose={vi.fn()}
          initialLocalDraftPayload={makeBaseLocalDraftPayload({
            doorFacadeStudioDraft: warningDraft,
          })}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری/ }),
    );

    // Must not call API yet; dialog must open with Persian explanation & fix instructions
    expect(mockCreateWoodProductionOrder).not.toHaveBeenCalled();
    const ackDialog = await screen.findByTestId('dfm-warning-ack-dialog');
    expect(ackDialog).toBeTruthy();
    expect(ackDialog.textContent).toContain('استانداردهای کارگاهی روی مقادیر پیش‌فرض');
    expect(ackDialog.textContent).toContain('محدودیت میز CNC');
    expect(ackDialog.textContent).toContain('راه اصلاح:');
    expect(ackDialog.textContent).not.toContain('Workshop standards still use DEFAULT');

    fireEvent.change(screen.getByLabelText(/توضیحات تأیید مهندسی/), {
      target: { value: 'تأیید شد توسط مسئول فنی' },
    });
    fireEvent.click(screen.getByTestId('dfm-warning-ack-confirm'));

    await waitFor(() => {
      expect(mockCreateWoodProductionOrder).toHaveBeenCalledTimes(1);
      expect(mockCompileStudioDraft).toHaveBeenCalledTimes(1);
    });

    const [, compileBody] = mockCompileStudioDraft.mock.calls[0]!;
    expect(compileBody.acknowledgeDfmWarnings).toBe(true);
    expect(compileBody.warningAcknowledgmentNote).toBe('تأیید شد توسط مسئول فنی');
    expect('payloadHash' in compileBody).toBe(false);
  });

  it('does not invoke optimizeMultiMaterial on Studio keystrokes in Step 2 door_facade_studio, and computes Nesting with SUB_ASSEMBLY excluded on nesting tab and Step 3', async () => {
    const qc = createQueryClient();
    const colDraft = makeColumnStudioDraftWithSubAssembly();

    render(
      <QueryClientProvider client={qc}>
        <ModernOrderWizard
          open
          onClose={vi.fn()}
          initialLocalDraftPayload={makeBaseLocalDraftPayload({
            currentStep: 2,
            productType: 'FACADE',
            step2Mode: 'door_facade_studio',
            doorFacadeStudioDraft: colDraft,
          })}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('door-facade-studio')).toBeTruthy();
    expect(mockOptimizeMultiMaterial).not.toHaveBeenCalled();

    // Edit Studio row label (keystroke) while on Step 2 door_facade_studio
    const titleInput = screen.getByLabelText('عنوان ردیف 1') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'ستون ۸ ضلعی ویرایش‌شده' } });

    await waitFor(() => {
      expect(useStudioStore.getState().draft.rows[0]?.label).toBe('ستون ۸ ضلعی ویرایش‌شده');
    });
    expect(mockOptimizeMultiMaterial).not.toHaveBeenCalled();

    // Switch to Nesting tab ("چیدمان و برش") -> must compute Nesting with SUB_ASSEMBLY excluded
    const tablist = screen.getByRole('tablist', { name: 'روش ورود اطلاعات سفارش' });
    fireEvent.click(within(tablist).getByRole('tab', { name: /چیدمان و برش/ }));

    await waitFor(() => {
      expect(mockOptimizeMultiMaterial).toHaveBeenCalled();
    });
    for (const call of mockOptimizeMultiMaterial.mock.calls) {
      const passedParts = call[0] as Array<{ partKind?: string }>;
      expect(passedParts.length).toBeGreaterThan(0);
      expect(passedParts.every((p) => p.partKind !== 'SUB_ASSEMBLY')).toBe(true);
    }

    // Return to DoorFacadeStudio tab, edit again (must NOT call optimizeMultiMaterial), then advance to Step 3
    mockOptimizeMultiMaterial.mockClear();
    fireEvent.click(within(tablist).getByRole('tab', { name: /استودیو درب و نما/ }));
    expect(mockOptimizeMultiMaterial).not.toHaveBeenCalled();

    const titleInputAgain = screen.getByLabelText('عنوان ردیف 1') as HTMLInputElement;
    fireEvent.change(titleInputAgain, { target: { value: 'ستون ۸ ضلعی نهایی' } });
    await waitFor(() => {
      expect(useStudioStore.getState().draft.rows[0]?.label).toBe('ستون ۸ ضلعی نهایی');
    });
    expect(mockOptimizeMultiMaterial).not.toHaveBeenCalled();

    // Advance to Step 3 -> effectiveNesting must compute with SUB_ASSEMBLY excluded
    fireEvent.click(screen.getByRole('button', { name: /ادامه/ }));
    fireEvent.click(await screen.findByTestId('wizard-confirm-proceed-btn'));
    await waitFor(() => {
      expect(mockOptimizeMultiMaterial).toHaveBeenCalled();
    });
    const step3Parts = mockOptimizeMultiMaterial.mock.calls.at(-1)?.[0] as Array<{ partKind?: string }>;
    expect(step3Parts.length).toBeGreaterThan(0);
    expect(step3Parts.every((p) => p.partKind !== 'SUB_ASSEMBLY')).toBe(true);
  });

  it('forwards projectTitle and customerName into DoorFacadeStudio top-right header badge', () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <TestBlumStep2Container
          orderName="سفارش کارگاه"
          orderCode="KD-202"
          projectTitle="پروژه کابینت نیاوران"
          customerName="مهندس کریمی"
          mode="door_facade_studio"
          doorFacadeStudioDraft={makeOkStudioDraft()}
          productType="DOOR"
          bodyMaterial="MDF 16"
          doorMaterial="MDF 18"
          edgePvc="2mm"
        />
      </QueryClientProvider>,
    );

    const badge = screen.getByTestId('studio-project-customer-badge');
    expect(badge).toBeTruthy();
    expect(screen.getByTestId('studio-header-project-title').textContent).toBe(
      'پروژه کابینت نیاوران',
    );
    expect(screen.getByTestId('studio-header-customer-name').textContent).toBe('مهندس کریمی');
  });
});
