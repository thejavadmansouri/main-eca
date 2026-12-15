import {
  type CanonicalOrderPlan,
  canonicalPayloadHash,
  type StudioDraft,
  type StudioSubmissionRecoveryState,
} from '@warehouse-os/wood-engine';
import { createKardoWorkshopStandards } from './studio-presets';
import {
  adaptCanonicalOrderPlanForNesting,
  mapEngineGrainToWebGrain,
  type StudioNestingAdaptationResult,
  type StudioRawPartItem,
} from '@/lib/studio-nesting-adapter';
import type { CustomPartItem } from '@/lib/wood-order-types';

export interface CompileStudioDraftRequest {
  studioDraft: StudioDraft;
  idempotencyKey?: string;
  expectedRevision?: number;
  acknowledgeDfmWarnings?: boolean;
  warningAcknowledgmentNote?: string;
  reason?: string;
}

export interface CompileStudioDraftResponse {
  orderId: string;
  revisionId?: string;
  revisionNumber: number;
  idempotentReplay?: boolean;
  plan?: CanonicalOrderPlan;
  createdItemsCount?: number;
  keptItemsCount?: number;
  deletedItemsCount?: number;
  [key: string]: unknown;
}

export interface OrderRevisionSummary {
  id: string;
  revisionNumber: number;
  status?: string;
  reason?: string | null;
  actorId?: string | null;
  createdAt?: string;
}

export interface OrderRevisionsResponse {
  orderId: string;
  orderCode?: string;
  currentRevisionNumber: number;
  activeRevisionId?: string | null;
  revisions: OrderRevisionSummary[];
}

export interface BuildCompileStudioDraftPayloadParams {
  studioDraft: StudioDraft;
  recovery?: Partial<StudioSubmissionRecoveryState> | null;
  acknowledgeDfmWarnings?: boolean;
  warningAcknowledgmentNote?: string;
  reason?: string;
}

/**
 * Strictly constructs the 6-key whitelisted DTO for
 * `POST /wood-industry/orders/:id/compile-studio-draft`.
 * NEVER includes `payloadHash` (server computes it authoritatively;
 * ValidationPipe forbids non-whitelisted fields).
 */
export function buildCompileStudioDraftPayload(
  params: BuildCompileStudioDraftPayloadParams,
): CompileStudioDraftRequest {
  const { studioDraft, recovery, acknowledgeDfmWarnings, warningAcknowledgmentNote, reason } =
    params;
  const pendingOrderId = recovery?.pendingOrderId?.trim();
  const clientRequestId = recovery?.clientRequestId?.trim();
  const expectedRevision =
    typeof recovery?.expectedRevision === 'number' &&
    Number.isInteger(recovery.expectedRevision) &&
    recovery.expectedRevision >= 0
      ? recovery.expectedRevision
      : undefined;

  const draftHash = canonicalPayloadHash(studioDraft);
  const idempotencyKey = pendingOrderId
    ? `compile:${pendingOrderId}:${expectedRevision ?? 0}:${draftHash}`.slice(0, 120)
    : clientRequestId
      ? `compile:${clientRequestId}:${draftHash}`.slice(0, 120)
      : `compile:${draftHash}`.slice(0, 120);

  const payload: CompileStudioDraftRequest = {
    studioDraft,
    idempotencyKey,
  };

  if (expectedRevision !== undefined) {
    payload.expectedRevision = expectedRevision;
  }
  if (typeof acknowledgeDfmWarnings === 'boolean') {
    payload.acknowledgeDfmWarnings = acknowledgeDfmWarnings;
  }
  const trimmedNote = warningAcknowledgmentNote?.trim();
  if (trimmedNote) {
    payload.warningAcknowledgmentNote = trimmedNote;
  }
  const trimmedReason = reason?.trim();
  if (trimmedReason) {
    payload.reason = trimmedReason;
  }

  return payload;
}

export interface CreateDefaultStudioDraftContext {
  orderId?: string;
  bodyMaterial?: string;
  doorMaterial?: string;
  doorThicknessMm?: number;
}

export function createDefaultStudioDraftForWizard(
  ctx: CreateDefaultStudioDraftContext = {},
): StudioDraft {
  const materialLabel =
    ctx.doorMaterial?.trim() || ctx.bodyMaterial?.trim() || 'ام‌دی‌اف خام ۱۶ میل';
  const substructureLabel = ctx.bodyMaterial?.trim() || 'ام‌دی‌اف زیرساخت ۱۶ میل';
  const thicknessMm =
    typeof ctx.doorThicknessMm === 'number' && Number.isFinite(ctx.doorThicknessMm) && ctx.doorThicknessMm > 0
      ? ctx.doorThicknessMm
      : 16;

  return {
    draftVersion: 2,
    ...(ctx.orderId?.trim() ? { orderId: ctx.orderId.trim() } : { orderId: 'draft-order' }),
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: thicknessMm >= 18 ? 'MAT-MDF-18-HG' : 'raw_mdf_16',
      materialType: materialLabel,
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: substructureLabel,
      thicknessMm,
      pressOversizePerSideMm: { state: 'INHERITED' },
      cncTrimOversizePerSideMm: { state: 'INHERITED' },
      edgeBandsMm: { state: 'INHERITED' },
    },
    rows: [],
  };
}

export function studioPlanToWizardNestingParts(
  plan: CanonicalOrderPlan,
): StudioNestingAdaptationResult {
  return adaptCanonicalOrderPlanForNesting(plan);
}

export function isStudioDraftActive(draft?: StudioDraft | null): draft is StudioDraft {
  return Boolean(draft && Array.isArray(draft.rows) && draft.rows.length > 0);
}

const LEGACY_STEP2_MODES = new Set([
  'quick_entry',
  'studio_3d',
  'file_import',
  'nesting',
  'dxf_import',
  'excel_import',
  'parametric_design',
  'design_library',
]);

export function shouldDefaultToDoorFacadeStudio(params: {
  productType?: string | null;
  savedStep2Mode?: string | null;
  hasLegacyParts?: boolean;
  hasStudioDraft?: boolean;
}): boolean {
  if (params.hasStudioDraft) return true;
  const saved = typeof params.savedStep2Mode === 'string' ? params.savedStep2Mode.trim() : '';
  if (saved === 'door_facade_studio') return true;
  if (saved && LEGACY_STEP2_MODES.has(saved)) return false;
  if (params.hasLegacyParts) return false;
  return params.productType === 'DOOR' || params.productType === 'FACADE';
}

function formatEdgeTag(thicknessMm?: number): string | undefined {
  if (typeof thicknessMm !== 'number' || !Number.isFinite(thicknessMm) || thicknessMm <= 0) {
    return undefined;
  }
  return `PVC ${thicknessMm}mm`;
}

/**
 * Converts a compiled `CanonicalOrderPlan` into `CustomPartItem[]` for
 * wizard pricing, material counts, and service-line summaries without
 * duplicating any geometry or cut-dimension calculations.
 */
export function studioPlanToWizardCustomUnits(
  plan: CanonicalOrderPlan,
): CustomPartItem[] {
  const adapted: StudioNestingAdaptationResult = adaptCanonicalOrderPlanForNesting(plan);
  return adapted.allRawParts.map((part: StudioRawPartItem) => ({
    id: part.partId,
    name: part.name,
    lengthMm: part.finishedDims.heightMm,
    widthMm: part.finishedDims.widthMm,
    thicknessMm: part.thicknessMm,
    count: part.quantity,
    price: 0,
    ignoreSectionRun: true,
    partType: part.materialRole === 'VISIBLE_FACADE' ? 'DOOR' : 'CUSTOM',
    isDoor: part.materialRole === 'VISIBLE_FACADE',
    isCnc: Boolean(part.isCnc),
    material: part.materialType,
    rawMaterial: part.materialType,
    materialId: part.materialId,
    grain: mapEngineGrainToWebGrain(part.grainDirection),
    edgeL1: formatEdgeTag(part.edgeBandsMm?.L1),
    edgeL2: formatEdgeTag(part.edgeBandsMm?.L2),
    edgeW1: formatEdgeTag(part.edgeBandsMm?.W1),
    edgeW2: formatEdgeTag(part.edgeBandsMm?.W2),
    partKind: part.partKind,
    materialRole: part.materialRole,
    sheetNestable: part.sheetNestable,
    materialCostExempt: part.materialCostExempt,
    canonicalStationCodes: part.canonicalStationCodes,
    customWorkflowSteps: part.customWorkflowSteps,
    hasMiter45: part.hasMiter45,
    ...(part.polygonEdgeSpecs?.length ? { polygonEdgeSpecs: part.polygonEdgeSpecs } : {}),
    ...(typeof part.totalEdgeBandLengthMm === 'number' && part.totalEdgeBandLengthMm > 0
      ? { totalEdgeBandLengthMm: part.totalEdgeBandLengthMm }
      : {}),
    ...(typeof part.allowOffcut === 'boolean' ? { allowOffcut: part.allowOffcut } : {}),
    ...(part.plateKind ? { plateKind: part.plateKind } : {}),
  }));
}
