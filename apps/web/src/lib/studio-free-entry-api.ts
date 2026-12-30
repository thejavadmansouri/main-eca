import {
  LEGACY_MATERIAL_MAP,
  type StudioDraft,
  type WoodMaterialProfile,
  type WorkshopStandards,
  initialWorkshopStandards,
} from "@warehouse-os/wood-engine";
import { ApiException } from "./api-error-messages";
import { apiFetch } from "./api";

export interface FreeEntryCustomerSummary {
  id: string;
  fullName: string;
  phone: string;
}

export interface FreeEntryDraftRecord {
  id: string;
  title: string;
  projectTitle: string;
  isFreeEntry: boolean;
  revision: number;
  updatedAt: string;
  customerId?: string | null;
  customer?: FreeEntryCustomerSummary | null;
  convertedOrderId?: string | null;
  convertedOrderCode?: string | null;
  approvalStatus?: string;
  createdByAgent?: boolean;
  clientApprovedName?: string | null;
  clientApprovedAt?: string | null;
  clientNote?: string | null;
  managerApprovedAt?: string | null;
  managerNote?: string | null;
  draft: StudioDraft;
}

// The list endpoint omits the model. Only the detail endpoint returns a loadable draft.
export type FreeEntryListItem = FreeEntryDraftRecord | (
  Omit<FreeEntryDraftRecord, "draft"> & { draft?: never; partsCount: number }
);

export interface WorkshopEngineeringSettingsVersionEntry {
  id?: string;
  version: number;
  isActive: boolean;
  isExperimental?: boolean;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  calibratedAt?: string | null;
  calibrationNote?: string | null;
  calibratedByName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  standards?: WorkshopStandards;
}

export interface WorkshopEngineeringSettingsResponse {
  id?: string;
  version: number;
  standards: WorkshopStandards;
  isExperimental?: boolean;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  calibratedAt?: string | null;
  calibrationNote?: string | null;
  updatedAt?: string;
  updatedByName?: string;
  versions?: WorkshopEngineeringSettingsVersionEntry[];
}

export interface CalibrateEngineeringSettingsInput {
  target: "sheetLimits" | "cncBedLimits" | "materialLimits" | "all";
  key?: string;
  caliperReadingMm?: number;
  note?: string;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  version?: number;
}

interface RawEngineeringSettingsEntity {
  id?: string;
  version?: number;
  isActive?: boolean;
  settingsJson?: WorkshopStandards;
  standards?: WorkshopStandards;
  isExperimental?: boolean;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  calibratedAt?: string | null;
  calibrationNote?: string | null;
  calibratedBy?: { fullName?: string | null; username?: string | null } | null;
  createdAt?: string | null;
  updatedAt?: string;
  updatedByName?: string;
}

function unwrapEngineeringSettingsResponse(
  raw: RawEngineeringSettingsEntity & {
    active?: RawEngineeringSettingsEntity | null;
    versions?: RawEngineeringSettingsEntity[];
  },
): WorkshopEngineeringSettingsResponse | null {
  const entity = raw?.active ?? raw;
  const standards = entity?.settingsJson ?? entity?.standards ?? raw?.standards;
  if (!standards) return null;
  const versions = Array.isArray(raw?.versions)
    ? raw.versions.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        version: Number(v.version ?? 0),
        isActive: Boolean(v.isActive),
        ...(typeof v.isExperimental === "boolean" ? { isExperimental: v.isExperimental } : {}),
        ...(v.calibrationStatus ? { calibrationStatus: v.calibrationStatus } : {}),
        ...(v.calibratedAt !== undefined ? { calibratedAt: v.calibratedAt } : {}),
        ...(v.calibrationNote !== undefined ? { calibrationNote: v.calibrationNote } : {}),
        ...(v.calibratedBy
          ? {
              calibratedByName:
                v.calibratedBy.fullName ?? v.calibratedBy.username ?? null,
            }
          : {}),
        ...(v.createdAt !== undefined ? { createdAt: v.createdAt } : {}),
        ...(v.updatedAt !== undefined ? { updatedAt: v.updatedAt } : {}),
        ...((v.settingsJson ?? v.standards)
          ? { standards: v.settingsJson ?? v.standards }
          : {}),
      }))
    : undefined;
  return {
    ...(entity?.id ? { id: entity.id } : {}),
    version: raw?.active?.version ?? entity?.version ?? raw?.version ?? 1,
    standards,
    isExperimental: raw?.active?.isExperimental ?? entity?.isExperimental ?? raw?.isExperimental,
    ...(entity?.calibrationStatus ? { calibrationStatus: entity.calibrationStatus } : {}),
    ...(entity?.calibratedAt !== undefined ? { calibratedAt: entity.calibratedAt } : {}),
    ...(entity?.calibrationNote !== undefined ? { calibrationNote: entity.calibrationNote } : {}),
    ...(entity?.updatedAt ? { updatedAt: entity.updatedAt } : {}),
    ...(entity?.updatedByName ? { updatedByName: entity.updatedByName } : {}),
    ...(versions ? { versions } : {}),
  };
}

const FREE_INDEX_STORAGE_KEY = "kardo-free-projects-index-v1";
const FREE_PROJECT_PREFIX = "kardo-free-project-v1:";

export function createNewFreeEntryProjectId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `free-${crypto.randomUUID()}`;
  }
  return `free-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Link to a production order converted from a free-entry studio project.
 * The wood-industry workshop page opens an order through its `?order=<id>` deep link
 * (same convention used by the customer wood tab and workshop reports); there is no
 * `/admin/wood-industry/orders/:id` route.
 */
export function buildConvertedOrderHref(orderId: string): string {
  return `/admin/wood-industry?order=${encodeURIComponent(orderId)}`;
}

export interface WarehouseProductSearchItem {
  id: string;
  sku?: string | null;
  name: string;
  unit?: string | null;
}

export interface WoodMaterialBankProductInfo {
  id: string;
  sku?: string | null;
  name: string;
  unit?: string | null;
  isActive?: boolean;
  inventorySummary?: {
    totalQuantity: number;
    locationCount: number;
  };
}

export interface WoodMaterialBankItem extends WoodMaterialProfile {
  product?: WoodMaterialBankProductInfo | null;
  isActive?: boolean;
  defaultGrain?: WoodMaterialProfile["grainDirection"];
}

export interface CreateWoodMaterialInput {
  code: string;
  nameFa: string;
  materialKind: WoodMaterialProfile["materialKind"];
  nominalThicknessMm: number;
  actualThicknessMm?: number | null;
  allowedSheetSizes: Array<{ widthMm: number; heightMm: number; trimMm?: number }>;
  hasGrain?: boolean;
  defaultGrain?: WoodMaterialProfile["grainDirection"];
  allowRotation?: boolean;
  veneerType?: string | null;
  colorCode?: string | null;
  bendable?: boolean;
  minBendRadiusMm?: number | null;
  productId?: string | null;
  mappingStatus?: WoodMaterialProfile["mappingStatus"];
  isExperimental?: boolean;
  isActive?: boolean;
}

export interface UpdateWoodMaterialInput {
  nameFa?: string;
  materialKind?: WoodMaterialProfile["materialKind"];
  nominalThicknessMm?: number;
  actualThicknessMm?: number | null;
  allowedSheetSizes?: Array<{ widthMm: number; heightMm: number; trimMm?: number }>;
  hasGrain?: boolean;
  defaultGrain?: WoodMaterialProfile["grainDirection"];
  allowRotation?: boolean;
  veneerType?: string | null;
  colorCode?: string | null;
  bendable?: boolean;
  minBendRadiusMm?: number | null;
  productId?: string | null;
  mappingStatus?: WoodMaterialProfile["mappingStatus"];
  isExperimental?: boolean;
  isActive?: boolean;
}

export const WOOD_MATERIALS_UPDATED_EVENT = "kardo:materials-updated";

export function notifyWoodMaterialsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WOOD_MATERIALS_UPDATED_EVENT));
  }
}

function normalizeWoodMaterialItem(raw: WoodMaterialBankItem): WoodMaterialBankItem {
  return {
    ...raw,
    grainDirection: raw.grainDirection ?? raw.defaultGrain ?? "NONE",
  };
}

export function getFallbackMaterialProfiles(): WoodMaterialBankItem[] {
  const profiles: WoodMaterialBankItem[] = [];
  const seen = new Set<string>();
  for (const [legacyId, entry] of Object.entries(LEGACY_MATERIAL_MAP)) {
    const id = entry.id || legacyId;
    if (seen.has(id)) continue;
    seen.add(id);
    profiles.push({
      ...entry,
      id,
    });
  }
  return profiles;
}

export async function listWoodMaterials(): Promise<{
  materials: WoodMaterialBankItem[];
  fromApi: boolean;
}> {
  try {
    const res = await apiFetch<WoodMaterialBankItem[] | { items: WoodMaterialBankItem[] }>(
      "/wood-industry/materials",
    );
    const items = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
    if (items.length > 0) {
      return {
        materials: items.map(normalizeWoodMaterialItem),
        fromApi: true,
      };
    }
    return { materials: getFallbackMaterialProfiles(), fromApi: false };
  } catch {
    return { materials: getFallbackMaterialProfiles(), fromApi: false };
  }
}

export async function createWoodMaterial(
  input: CreateWoodMaterialInput,
): Promise<WoodMaterialBankItem> {
  const res = await apiFetch<WoodMaterialBankItem>("/wood-industry/materials", {
    method: "POST",
    body: input,
  });
  return normalizeWoodMaterialItem(res);
}

export async function updateWoodMaterial(
  id: string,
  input: UpdateWoodMaterialInput,
): Promise<WoodMaterialBankItem> {
  const res = await apiFetch<WoodMaterialBankItem>(
    `/wood-industry/materials/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return normalizeWoodMaterialItem(res);
}

export async function seedDefaultWoodMaterials(): Promise<{
  seeded: number;
  skipped: number;
}> {
  return apiFetch<{ seeded: number; skipped: number }>(
    "/wood-industry/materials/seed-defaults",
    { method: "POST", body: {} },
  );
}

export async function searchWarehouseProducts(
  query: string,
): Promise<WarehouseProductSearchItem[]> {
  const res = await apiFetch<
    WarehouseProductSearchItem[] | { items?: WarehouseProductSearchItem[] }
  >(`/products/search?q=${encodeURIComponent(query.trim())}`);
  const items = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
  return items.map((p) => ({
    id: String(p.id),
    sku: p.sku ?? null,
    name: String(p.name ?? p.id),
    unit: p.unit ?? null,
  }));
}

export async function getWorkshopEngineeringSettings(): Promise<{
  data: WorkshopEngineeringSettingsResponse;
  fromApi: boolean;
}> {
  try {
    const res = await apiFetch<
      RawEngineeringSettingsEntity & {
        active?: RawEngineeringSettingsEntity | null;
        versions?: RawEngineeringSettingsEntity[];
      }
    >("/wood-industry/engineering-settings");
    const unwrapped = unwrapEngineeringSettingsResponse(res);
    if (unwrapped) {
      return { data: unwrapped, fromApi: true };
    }
  } catch {
    // Fallback cleanly when endpoint is unavailable/offline
  }
  return {
    fromApi: false,
    data: {
      version: 0,
      standards: initialWorkshopStandards(),
      isExperimental: true,
    },
  };
}

export async function updateWorkshopEngineeringSettings(
  standards: WorkshopStandards,
  expectedVersion?: number,
  isExperimental?: boolean,
): Promise<WorkshopEngineeringSettingsResponse> {
  const stdWithFlag = standards as WorkshopStandards & { isExperimental?: boolean };
  const resolvedExperimental =
    typeof stdWithFlag.isExperimental === "boolean"
      ? stdWithFlag.isExperimental
      : typeof isExperimental === "boolean"
        ? isExperimental
        : true;
  const normalizedExpectedVersion =
    typeof expectedVersion === "number" && Number.isInteger(expectedVersion) && expectedVersion >= 0
      ? expectedVersion
      : 0;
  const res = await apiFetch<
    RawEngineeringSettingsEntity & {
      active?: RawEngineeringSettingsEntity | null;
      versions?: RawEngineeringSettingsEntity[];
    }
  >("/wood-industry/engineering-settings", {
    method: "PUT",
    body: {
      settingsJson: standards,
      isExperimental: resolvedExperimental,
      expectedVersion: normalizedExpectedVersion,
    },
  });
  return (
    unwrapEngineeringSettingsResponse(res) ?? {
      version: normalizedExpectedVersion + 1,
      standards,
      isExperimental: true,
    }
  );
}

export async function calibrateWorkshopEngineeringSettings(
  input: CalibrateEngineeringSettingsInput,
): Promise<WorkshopEngineeringSettingsResponse> {
  const hasCaliper =
    typeof input.caliperReadingMm === "number" &&
    Number.isFinite(input.caliperReadingMm) &&
    input.caliperReadingMm > 0;
  const resolvedStatus =
    input.calibrationStatus === "WORKSHOP_VERIFIED" ||
    input.calibrationStatus === "MATERIAL_VERIFIED"
      ? input.calibrationStatus
      : hasCaliper
        ? "MATERIAL_VERIFIED"
        : "WORKSHOP_VERIFIED";
  const res = await apiFetch<
    RawEngineeringSettingsEntity & {
      active?: RawEngineeringSettingsEntity | null;
      versions?: RawEngineeringSettingsEntity[];
    }
  >("/wood-industry/engineering-settings/calibrate", {
    method: "POST",
    body: {
      calibrationStatus: resolvedStatus,
      calibrationNote: input.note?.trim() || "تأیید کالیبراسیون کارگاه",
      ...(input.target ? { target: input.target } : {}),
      ...(hasCaliper ? { caliperReadingMm: input.caliperReadingMm } : {}),
      ...(typeof input.version === "number" && input.version >= 1 ? { version: input.version } : {}),
    },
  });
  return (
    unwrapEngineeringSettingsResponse(res) ?? {
      version: input.version && input.version >= 1 ? input.version : 1,
      standards: initialWorkshopStandards(),
      isExperimental: false,
      calibrationStatus: resolvedStatus,
    }
  );
}

export function listLocalFreeEntryProjects(): FreeEntryDraftRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const rawIdx = window.localStorage.getItem(FREE_INDEX_STORAGE_KEY);
    if (!rawIdx) return [];
    const ids = JSON.parse(rawIdx) as string[];
    if (!Array.isArray(ids)) return [];
    const out: FreeEntryDraftRecord[] = [];
    for (const id of ids) {
      const rawItem = window.localStorage.getItem(`${FREE_PROJECT_PREFIX}${id}`);
      if (!rawItem) continue;
      const parsed = JSON.parse(rawItem) as FreeEntryDraftRecord;
      if (parsed && parsed.id && parsed.draft) {
        out.push(parsed);
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function saveLocalFreeEntryProject(record: FreeEntryDraftRecord): FreeEntryDraftRecord | null {
  if (typeof window === "undefined") return record;
  try {
    window.localStorage.setItem(`${FREE_PROJECT_PREFIX}${record.id}`, JSON.stringify(record));
    const rawIdx = window.localStorage.getItem(FREE_INDEX_STORAGE_KEY);
    const ids = rawIdx ? ((JSON.parse(rawIdx) as string[]) ?? []) : [];
    const nextIds = Array.from(new Set([record.id, ...ids])).slice(0, 50);
    window.localStorage.setItem(FREE_INDEX_STORAGE_KEY, JSON.stringify(nextIds));
  } catch {
    return null;
  }
  return record;
}

export function loadLocalFreeEntryProject(projectId: string): FreeEntryDraftRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${FREE_PROJECT_PREFIX}${projectId}`);
    if (!raw) return null;
    return JSON.parse(raw) as FreeEntryDraftRecord;
  } catch {
    return null;
  }
}

export async function listRemoteFreeEntryDrafts(): Promise<FreeEntryListItem[]> {
  try {
    const raw = await apiFetch<Array<Record<string, unknown>> | { items?: Array<Record<string, unknown>> }>(
      "/wood-industry/order-drafts?isFreeEntry=true",
    );
    const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
    const out: FreeEntryListItem[] = [];
    for (const r of rows) {
      const payload = (r.payload ?? {}) as Record<string, unknown>;
      const draftObj = (payload.studioDraft ??
        payload.doorFacadeStudioDraft ??
        payload.draft) as StudioDraft | undefined;
      if (!draftObj || !Array.isArray(draftObj.rows)) {
        if (typeof r.id !== "string" || !r.id || r.isFreeEntry !== true || r.payload != null) continue;
        const title = String(r.projectTitle ?? r.title ?? "پروژه آزاد");
        out.push({
          id: r.id, title, projectTitle: title, isFreeEntry: true,
          partsCount: Number(r.partsCount ?? 0), revision: Number(r.revision ?? 1),
          updatedAt: String(r.updatedAt ?? ""),
          convertedOrderId: typeof r.convertedOrderId === "string" ? r.convertedOrderId : null,
        });
        continue;
      }
      out.push({
        id: String(r.id ?? draftObj.orderId),
        title: String(r.projectTitle ?? r.title ?? draftObj.projectTitle ?? "پروژه آزاد"),
        projectTitle: String(r.projectTitle ?? r.title ?? draftObj.projectTitle ?? "پروژه آزاد"),
        isFreeEntry: true,
        revision: Number(r.revision ?? 1),
        updatedAt: String(r.updatedAt ?? new Date().toISOString()),
        customerId: typeof r.customerId === "string" ? r.customerId : null,
        convertedOrderId: typeof r.convertedOrderId === "string" ? r.convertedOrderId : null,
        approvalStatus: typeof r.approvalStatus === "string" ? r.approvalStatus : "DRAFT",
        createdByAgent: Boolean(r.createdByAgent),
        clientApprovedName: typeof r.clientApprovedName === "string" ? r.clientApprovedName : null,
        clientApprovedAt: typeof r.clientApprovedAt === "string" ? r.clientApprovedAt : null,
        clientNote: typeof r.clientNote === "string" ? r.clientNote : null,
        managerApprovedAt: typeof r.managerApprovedAt === "string" ? r.managerApprovedAt : null,
        managerNote: typeof r.managerNote === "string" ? r.managerNote : null,
        draft: draftObj,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function loadRemoteFreeEntryDraft(
  draftId: string,
): Promise<FreeEntryDraftRecord | null> {
  const r = await apiFetch<Record<string, unknown>>(
    `/wood-industry/order-drafts/${encodeURIComponent(draftId)}`,
  );
  const payload = (r?.payload ?? {}) as Record<string, unknown>;
  const draftObj = (payload.studioDraft ??
    payload.doorFacadeStudioDraft ??
    payload.draft) as StudioDraft | undefined;
  if (!draftObj || !Array.isArray(draftObj.rows)) return null;
  return {
    id: String(r.id ?? draftObj.orderId ?? draftId),
    title: String(r.projectTitle ?? r.title ?? draftObj.projectTitle ?? "پروژه طراحی"),
    projectTitle: String(r.projectTitle ?? r.title ?? draftObj.projectTitle ?? "پروژه طراحی"),
    isFreeEntry: true,
    revision: Number(r.revision ?? 1),
    updatedAt: String(r.updatedAt ?? new Date().toISOString()),
    customerId: typeof r.customerId === "string" ? r.customerId : null,
    customer:
      r.customerName
        ? {
            id: String(r.customerId ?? ""),
            fullName: String(r.customerName),
            phone: String(r.customerPhone ?? ""),
          }
        : null,
    convertedOrderId: typeof r.convertedOrderId === "string" ? r.convertedOrderId : null,
    approvalStatus: typeof r.approvalStatus === "string" ? r.approvalStatus : "DRAFT",
    createdByAgent: Boolean(r.createdByAgent),
    clientApprovedName: typeof r.clientApprovedName === "string" ? r.clientApprovedName : null,
    clientApprovedAt: typeof r.clientApprovedAt === "string" ? r.clientApprovedAt : null,
    clientNote: typeof r.clientNote === "string" ? r.clientNote : null,
    managerApprovedAt: typeof r.managerApprovedAt === "string" ? r.managerApprovedAt : null,
    managerNote: typeof r.managerNote === "string" ? r.managerNote : null,
    draft: draftObj,
  };
}

export async function saveFreeEntryDraftRemote(params: {
  draftId?: string | null;
  projectId: string;
  title: string;
  draft: StudioDraft;
  expectedRevision?: number;
  customerId?: string | null;
}): Promise<{ id: string; revision: number; updatedAt: string }> {
  const payload = {
    studioDraft: params.draft,
    doorFacadeStudioDraft: params.draft,
    isFreeEntry: true,
    projectId: params.projectId,
  };
  const body = {
    title: params.title,
    projectTitle: params.title,
    partsCount: params.draft.rows.length,
    scopeKey: `free_entry:${params.projectId}`,
    isFreeEntry: true,
    ...(params.customerId ? { customerId: params.customerId } : {}),
    ...(params.expectedRevision !== undefined ? { expectedRevision: params.expectedRevision } : {}),
    payload,
  };

  if (params.draftId) {
    const patchBody = {
      ...body,
      expectedRevision:
        typeof params.expectedRevision === "number" && params.expectedRevision >= 1
          ? params.expectedRevision
          : 1,
    };
    const res = await apiFetch<{ id: string; revision?: number; updatedAt?: string }>(
      `/wood-industry/order-drafts/${encodeURIComponent(params.draftId)}`,
      { method: "PATCH", body: patchBody },
    );
    return {
      id: res.id,
      revision: typeof res.revision === "number" ? res.revision : (params.expectedRevision ?? 1) + 1,
      updatedAt: res.updatedAt ?? new Date().toISOString(),
    };
  }
  const res = await apiFetch<{ id: string; revision?: number; updatedAt?: string }>(
    "/wood-industry/order-drafts",
    { method: "POST", body },
  );
  return {
    id: res.id,
    revision: typeof res.revision === "number" ? res.revision : 1,
    updatedAt: res.updatedAt ?? new Date().toISOString(),
  };
}

export function isRevisionConflictError(err: unknown): boolean {
  if (err instanceof ApiException) {
    return err.status === 409;
  }
  if (typeof err === "object" && err !== null && "status" in err) {
    return (err as { status?: number }).status === 409;
  }
  return false;
}

export async function assignCustomerToFreeDraft(params: {
  draftId: string;
  expectedRevision: number;
  customerId?: string;
  newCustomer?: { fullName: string; phone: string };
}): Promise<{ draftId: string; revision?: number; customer: FreeEntryCustomerSummary }> {
  const res = await apiFetch<{
    draftId?: string;
    id?: string;
    revision?: number;
    draft?: { revision?: number };
    customer?: FreeEntryCustomerSummary | null;
    customerId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
  }>(`/wood-industry/order-drafts/${encodeURIComponent(params.draftId)}/assign-customer`, {
    method: "POST",
    body: {
      expectedRevision: params.expectedRevision,
      ...(params.customerId ? { customerId: params.customerId } : {}),
      ...(params.newCustomer ? { newCustomer: params.newCustomer } : {}),
    },
  });
  const nextRevision =
    typeof res.revision === "number"
      ? res.revision
      : typeof res.draft?.revision === "number"
        ? res.draft.revision
        : undefined;
  return {
    draftId: res.draftId ?? res.id ?? params.draftId,
    ...(typeof nextRevision === "number" ? { revision: nextRevision } : {}),
    customer: res.customer ?? {
      id: String(res.customerId ?? params.customerId ?? ""),
      fullName: String(res.customerName ?? params.newCustomer?.fullName ?? ""),
      phone: String(res.customerPhone ?? params.newCustomer?.phone ?? ""),
    },
  };
}

export async function convertFreeDraftToOrder(params: {
  draftId: string;
  idempotencyKey: string;
  expectedRevision: number;
  customerId?: string;
  projectTitle?: string;
  allowExperimentalMaterials?: boolean;
}): Promise<{ orderId: string; orderCode?: string; revision?: number }> {
  const res = await apiFetch<{
    orderId?: string;
    orderCode?: string;
    revision?: number;
    order?: { id?: string; orderNumber?: string; code?: string; revision?: number };
    draft?: { revision?: number };
  }>(`/wood-industry/order-drafts/${encodeURIComponent(params.draftId)}/convert-to-order`, {
    method: "POST",
    body: {
      idempotencyKey: params.idempotencyKey,
      expectedRevision: params.expectedRevision,
      ...(params.customerId ? { customerId: params.customerId } : {}),
      ...(params.projectTitle ? { projectTitle: params.projectTitle } : {}),
      ...(typeof params.allowExperimentalMaterials === "boolean"
        ? { allowExperimentalMaterials: params.allowExperimentalMaterials }
        : {}),
    },
  });
  return {
    orderId: res.orderId ?? res.order?.id ?? "",
    orderCode: res.orderCode ?? res.order?.orderNumber ?? res.order?.code,
    revision: res.revision ?? res.draft?.revision ?? res.order?.revision,
  };
}
