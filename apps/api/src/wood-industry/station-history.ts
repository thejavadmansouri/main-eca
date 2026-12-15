import { resolvePieceBarcode } from './order-code';
import { resolvePieceRoute } from './piece-routing';
import {
  CANONICAL_STATION_ORDER,
  getStationLabelFa,
  getStationOrder,
  normalizeStationCode,
} from './station-registry';

export type StationHistoryEventKind =
  | 'PASSED'
  | 'DEFECT'
  | 'RETURNED_FOR_REWORK'
  | 'SCAN';

export type StationHistoryStatusFilter = 'ALL' | 'PASSED' | 'DEFECT' | 'SCAN';

export interface StationHistoryQuery {
  q?: string;
  orderId?: string;
  status?: StationHistoryStatusFilter;
  from?: string;
  to?: string;
  limit?: number;
}

export interface StationHistoryCollaboratorSnapshot {
  userId: string;
  operatorName: string;
  role: string;
  sharePercent: number;
}

export interface StationHistoryPieceEntry {
  key: string;
  partId: string;
  partName: string;
  pieceIndex: number;
  quantity: number;
  pieceBarcode: string;
  materialType: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  eventKind: StationHistoryEventKind;
  status: string;
  source: 'HANDOVER' | 'PIECE_STATE' | 'SCAN' | 'FINAL_PACK';
  passedAt: string;
  operatorName: string | null;
  nextStationCode: string | null;
  nextStationLabel: string | null;
  currentStationCode: string | null;
  currentStationLabel: string | null;
  currentPieceStatus: string | null;
  defectReason: string | null;
  defectNotes: string | null;
  disposition: string | null;
  notes: string | null;
  collaborators?: StationHistoryCollaboratorSnapshot[];
}

export interface StationHistoryOrderEntry {
  orderId: string;
  orderCode: string;
  shortCode: string | null;
  customerName: string;
  projectTitle: string | null;
  orderStatus: string;
  currentStage: string | null;
  currentStageLabel: string;
  progressPercent: number;
  stationApplicablePieces: number;
  passedPiecesCount: number;
  remainingPiecesCount: number;
  defectEventsCount: number;
  isStationComplete: boolean;
  lastActivityAt: string;
  operators: string[];
  pieces: StationHistoryPieceEntry[];
}

export interface StationHistoryEventEntry {
  id: string;
  eventKind: StationHistoryEventKind;
  source: 'HANDOVER' | 'SCAN' | 'STAGE_UPDATE' | 'PIECE_STATE';
  timestamp: string;
  orderId: string | null;
  orderCode: string | null;
  customerName: string | null;
  projectTitle: string | null;
  partId: string | null;
  partName: string | null;
  pieceIndex: number | null;
  pieceBarcode: string | null;
  dimensions: string | null;
  materialType: string | null;
  fromStationCode: string | null;
  fromStationLabel: string | null;
  toStationCode: string | null;
  toStationLabel: string | null;
  operatorName: string | null;
  status: string;
  disposition: string | null;
  defectReason: string | null;
  defectNotes: string | null;
  message: string | null;
}

export interface StationHistorySummary {
  totalOrders: number;
  completedOrders: number;
  partialOrders: number;
  totalPassedPieces: number;
  todayOrders: number;
  todayPieces: number;
  defectEventsCount: number;
  scanEventsCount: number;
  totalEvents: number;
}

export interface StationHistoryResponse {
  stationCode: string;
  stationLabel: string;
  station: Record<string, any> | null;
  summary: StationHistorySummary;
  orders: StationHistoryOrderEntry[];
  events: StationHistoryEventEntry[];
}

export interface RawHistoryCuttingItem {
  id: string;
  productionOrderId: string;
  partName: string;
  materialType: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  quantity: number;
  barcode: string;
  pieceStartSeq?: number | null;
  pieceEndSeq?: number | null;
  pieceBarcodes?: string[] | null;
  status?: string | null;
  isCut?: boolean | null;
  isEdged?: boolean | null;
  isCncDone?: boolean | null;
  isAssembled?: boolean | null;
  edgeL1?: string | null;
  edgeL2?: string | null;
  edgeW1?: string | null;
  edgeW2?: string | null;
  partKind?: string | null;
  materialRole?: string | null;
  currentStationCode?: string | null;
  completedStations?: string[] | null;
  pieceStatuses?: unknown;
  designSnapshot?: unknown;
  notes?: string | null;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

export interface RawHistoryStageUpdate {
  id: string;
  productionOrderId: string;
  stationCode: string;
  title?: string | null;
  notes?: string | null;
  operatorName?: string | null;
  createdAt: Date | string;
}

export interface RawHistoryOrder {
  id: string;
  code: string;
  customerName?: string | null;
  projectTitle?: string | null;
  status: string;
  currentStage?: string | null;
  progressPercent?: number | null;
  customRoute?: string[] | null;
  actualEndDate?: Date | string | null;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
  cuttingListItems?: RawHistoryCuttingItem[];
  stageUpdates?: RawHistoryStageUpdate[];
}

export interface RawHistoryHandoverLog {
  id: string;
  productionOrderId: string;
  partId?: string | null;
  fromStationCode: string;
  toStationCode: string;
  operatorName?: string | null;
  operatorUserId?: string | null;
  pieceIndex?: number | null;
  status: string;
  defectReason?: string | null;
  defectNotes?: string | null;
  disposition?: string | null;
  collaboratorsSnapshot?: unknown;
  createdAt: Date | string;
  productionOrder?: {
    id: string;
    code: string;
    customerName?: string | null;
    projectTitle?: string | null;
    status?: string | null;
    currentStage?: string | null;
    progressPercent?: number | null;
    customRoute?: string[] | null;
    updatedAt?: Date | string | null;
  } | null;
  part?: {
    id: string;
    partName: string;
    materialType?: string | null;
    lengthMm?: number | null;
    widthMm?: number | null;
    thicknessMm?: number | null;
    quantity?: number | null;
    barcode?: string | null;
    pieceStartSeq?: number | null;
    pieceBarcodes?: string[] | null;
  } | null;
}

export interface RawHistoryScanLog {
  id: string;
  productionOrderId?: string | null;
  barcode: string;
  operatorName?: string | null;
  stationCode: string;
  action: string;
  scannedAt: Date | string;
  isSuccess: boolean;
  message?: string | null;
  productionOrder?: {
    id: string;
    code: string;
    customerName?: string | null;
    projectTitle?: string | null;
    status?: string | null;
    currentStage?: string | null;
    progressPercent?: number | null;
  } | null;
}

export interface BuildStationHistoryInput {
  stationCode: string;
  station?: Record<string, any> | null;
  workstations?: Array<{ code: string; name: string }>;
  orders: RawHistoryOrder[];
  handoverLogs: RawHistoryHandoverLog[];
  scanLogs: RawHistoryScanLog[];
  query?: StationHistoryQuery;
  now?: Date;
}

const DEFECT_STATUSES = new Set([
  'DEFECT_REPORTED',
  'REWORK',
  'MANAGER_REVIEW',
  'SCRAPPED',
]);

const TERMINAL_PIECE_STATUSES = new Set([
  'COMPLETED',
  'DONE',
  'INSTALLED',
  'FINISHED',
]);

const READY_STAGE_CODES = new Set([
  'READY_FOR_DELIVERY',
  'COMPLETED',
  'DONE',
  'FINISHED',
]);

const STATUS_IMPLIED_STATION_DONE: Record<string, string> = {
  CUT: 'SAW',
  EDGED: 'EDGE',
  CNC_DONE: 'CNC',
  ASSEMBLED: 'ASSM',
  PACKED: 'QC_PACK',
};

export function normalizeHistorySearchText(input?: string | null): string {
  if (!input) return '';
  return String(input)
    .trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .toLowerCase();
}

function toIsoString(value?: Date | string | null, fallback?: string): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? (fallback ?? new Date(0).toISOString())
      : value.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return fallback ?? new Date(0).toISOString();
}

function toTimestampMs(value?: Date | string | null): number {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 0 : value.getTime();
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function parseOptionalDateBound(
  raw: string | undefined,
  endOfDay = false,
): number | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = new Date(
    isDateOnly
      ? `${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
      : trimmed,
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

function tehranDayKey(dateInput: Date | string): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function formatStageLabel(
  rawCode: string | null | undefined,
  workstationNameByCode: Map<string, string>,
): string {
  const rawUpper = String(rawCode ?? '').trim().toUpperCase();
  if (!rawUpper) return 'نامشخص';
  if (READY_STAGE_CODES.has(rawUpper)) return 'آماده تحویل';
  const normalized = normalizeStationCode(rawUpper);
  const configured =
    workstationNameByCode.get(rawUpper) ?? workstationNameByCode.get(normalized);
  if (configured) return configured;
  if (CANONICAL_STATION_ORDER.includes(normalized)) {
    return getStationLabelFa(normalized);
  }
  return rawUpper;
}

function isForwardHandoverLog(log: RawHistoryHandoverLog): boolean {
  const status = String(log.status || '').trim().toUpperCase();
  const disposition = String(log.disposition || '').trim().toUpperCase();
  return status === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED';
}

function isDefectHandoverLog(log: RawHistoryHandoverLog): boolean {
  const status = String(log.status || '').trim().toUpperCase();
  return DEFECT_STATUSES.has(status);
}

function isSyntheticDuplicateScan(scan: RawHistoryScanLog): boolean {
  const action = String(scan.action || '').trim();
  return (
    action.startsWith('HANDOVER_ACCEPTED_FROM_') ||
    action.startsWith('BATCH_INCOMING_APPROVED_FROM_') ||
    action.startsWith('ارتقای وضعیت مرحله سفارش به')
  );
}

function isSupersededScrapPiece(piece: any, rowStatus?: string | null): boolean {
  const status = String(piece?.status ?? rowStatus ?? '').trim().toUpperCase();
  return (
    status === 'SCRAPPED' &&
    (piece?.supersededByRemake === true || Boolean(piece?.replacedByPieceBarcode))
  );
}

function parseCollaboratorsSnapshot(
  raw: unknown,
): StationHistoryCollaboratorSnapshot[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const rows: StationHistoryCollaboratorSnapshot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const operatorName = String(obj.operatorName ?? '').trim();
    if (!operatorName) continue;
    rows.push({
      userId: String(obj.userId ?? ''),
      operatorName,
      role: String(obj.role ?? 'HELPER'),
      sharePercent: Number(obj.sharePercent ?? 0) || 0,
    });
  }
  return rows.length > 0 ? rows : undefined;
}

function formatDimensions(
  lengthMm?: number | null,
  widthMm?: number | null,
  thicknessMm?: number | null,
): string | null {
  const l = Number(lengthMm) || 0;
  const w = Number(widthMm) || 0;
  const t = Number(thicknessMm) || 0;
  if (!l && !w) return null;
  return t ? `${l} × ${w} × ${t} mm` : `${l} × ${w} mm`;
}

function resolvePieceEffectiveRoute(
  orderRoute: string[] | null | undefined,
  item: RawHistoryCuttingItem,
  piece: Record<string, any> | null,
): string[] {
  if (Array.isArray(piece?.customWorkflowSteps) && piece.customWorkflowSteps.length > 0) {
    const custom = piece.customWorkflowSteps
      .map((step: unknown) => normalizeStationCode(String(step ?? '')))
      .filter(Boolean);
    if (custom.length > 0) return custom;
  }
  return resolvePieceRoute(orderRoute, item).route;
}

function checkLegacyStationFlag(
  stationCode: string,
  item: RawHistoryCuttingItem,
): boolean {
  if (stationCode === 'SAW') return Boolean(item.isCut);
  if (stationCode === 'EDGE') return Boolean(item.isEdged);
  if (stationCode === 'CNC') return Boolean(item.isCncDone);
  if (stationCode === 'ASSM') return Boolean(item.isAssembled);
  return false;
}

export function buildStationHistory(
  input: BuildStationHistoryInput,
): StationHistoryResponse {
  const targetStation = normalizeStationCode(input.stationCode);
  const now = input.now ?? new Date();
  const todayKey = tehranDayKey(now);

  const workstationNameByCode = new Map<string, string>();
  for (const ws of input.workstations ?? []) {
    if (!ws?.code) continue;
    workstationNameByCode.set(ws.code.trim().toUpperCase(), ws.name);
    workstationNameByCode.set(normalizeStationCode(ws.code), ws.name);
  }
  if (input.station?.code && input.station?.name) {
    workstationNameByCode.set(
      String(input.station.code).trim().toUpperCase(),
      String(input.station.name),
    );
    workstationNameByCode.set(
      normalizeStationCode(String(input.station.code)),
      String(input.station.name),
    );
  }

  const stationLabel = formatStageLabel(
    input.station?.code ?? targetStation,
    workstationNameByCode,
  );

  const query = input.query ?? {};
  const searchNeedle = normalizeHistorySearchText(query.q);
  const statusFilter: StationHistoryStatusFilter =
    query.status && ['ALL', 'PASSED', 'DEFECT', 'SCAN'].includes(query.status)
      ? query.status
      : 'ALL';
  const fromMs = parseOptionalDateBound(query.from, false);
  const toMs = parseOptionalDateBound(query.to, true);
  const limit = Math.max(1, Math.min(500, Number(query.limit) || 100));
  const eventLimit = Math.max(limit * 3, 200);

  const matchesDateRange = (isoOrDate: Date | string): boolean => {
    const ms = toTimestampMs(isoOrDate);
    if (fromMs !== null && ms < fromMs) return false;
    if (toMs !== null && ms > toMs) return false;
    return true;
  };

  // Index handover logs for this station (sorted newest first)
  const sortedHandovers = [...(input.handoverLogs ?? [])].sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt),
  );

  const pieceHandoversByKey = new Map<string, RawHistoryHandoverLog[]>();
  const orderLevelHandoversByOrderId = new Map<string, RawHistoryHandoverLog[]>();
  const allDefectHandoverCountByOrder = new Map<string, number>();

  for (const log of sortedHandovers) {
    const fromNorm = normalizeStationCode(log.fromStationCode);
    const toNorm = normalizeStationCode(log.toStationCode);
    const isOutboundFromTarget = fromNorm === targetStation;
    const isReturnedDefectToTarget =
      toNorm === targetStation &&
      fromNorm !== targetStation &&
      isDefectHandoverLog(log);

    if (!isOutboundFromTarget && !isReturnedDefectToTarget) continue;

    if (isDefectHandoverLog(log) && matchesDateRange(log.createdAt)) {
      allDefectHandoverCountByOrder.set(
        log.productionOrderId,
        (allDefectHandoverCountByOrder.get(log.productionOrderId) ?? 0) + 1,
      );
    }

    if (log.partId) {
      const pieceIdx = Math.max(1, Number(log.pieceIndex) || 1);
      const key = `${log.productionOrderId}:${log.partId}:${pieceIdx}`;
      const list = pieceHandoversByKey.get(key) ?? [];
      list.push(log);
      pieceHandoversByKey.set(key, list);
    } else {
      const list = orderLevelHandoversByOrderId.get(log.productionOrderId) ?? [];
      list.push(log);
      orderLevelHandoversByOrderId.set(log.productionOrderId, list);
    }
  }

  // Index direct scans for this station (excluding handover synthetic duplicates)
  const sortedScans = [...(input.scanLogs ?? [])]
    .filter(
      (scan) =>
        scan.isSuccess !== false &&
        normalizeStationCode(scan.stationCode) === targetStation &&
        !isSyntheticDuplicateScan(scan),
    )
    .sort((a, b) => toTimestampMs(b.scannedAt) - toTimestampMs(a.scannedAt));

  const scansByOrderAndBarcode = new Map<string, RawHistoryScanLog[]>();
  const scansByOrderId = new Map<string, RawHistoryScanLog[]>();

  for (const scan of sortedScans) {
    if (!scan.productionOrderId) continue;
    const list = scansByOrderId.get(scan.productionOrderId) ?? [];
    list.push(scan);
    scansByOrderId.set(scan.productionOrderId, list);

    const normCode = normalizeHistorySearchText(scan.barcode);
    if (normCode) {
      const key = `${scan.productionOrderId}:${normCode}`;
      const bcList = scansByOrderAndBarcode.get(key) ?? [];
      bcList.push(scan);
      scansByOrderAndBarcode.set(key, bcList);
    }
  }

  // Merge orders map (from explicit orders list + any order only referenced in logs)
  const ordersById = new Map<string, RawHistoryOrder>();
  for (const ord of input.orders ?? []) {
    if (!ord?.id) continue;
    const st = String(ord.status || '').trim().toUpperCase();
    if (st === 'DRAFT' || st === 'CANCELLED') continue;
    ordersById.set(ord.id, ord);
  }
  for (const log of sortedHandovers) {
    if (!log.productionOrderId || ordersById.has(log.productionOrderId)) continue;
    if (!log.productionOrder) continue;
    const st = String(log.productionOrder.status || '').trim().toUpperCase();
    if (st === 'DRAFT' || st === 'CANCELLED') continue;
    ordersById.set(log.productionOrderId, {
      id: log.productionOrder.id,
      code: log.productionOrder.code,
      customerName: log.productionOrder.customerName,
      projectTitle: log.productionOrder.projectTitle,
      status: log.productionOrder.status || 'IN_PROGRESS',
      currentStage: log.productionOrder.currentStage,
      progressPercent: log.productionOrder.progressPercent,
      customRoute: log.productionOrder.customRoute,
      updatedAt: log.productionOrder.updatedAt,
      cuttingListItems: [],
      stageUpdates: [],
    });
  }
  for (const scan of sortedScans) {
    if (!scan.productionOrderId || ordersById.has(scan.productionOrderId)) continue;
    if (!scan.productionOrder) continue;
    const st = String(scan.productionOrder.status || '').trim().toUpperCase();
    if (st === 'DRAFT' || st === 'CANCELLED') continue;
    ordersById.set(scan.productionOrderId, {
      id: scan.productionOrder.id,
      code: scan.productionOrder.code,
      customerName: scan.productionOrder.customerName,
      projectTitle: scan.productionOrder.projectTitle,
      status: scan.productionOrder.status || 'IN_PROGRESS',
      currentStage: scan.productionOrder.currentStage,
      progressPercent: scan.productionOrder.progressPercent,
      cuttingListItems: [],
      stageUpdates: [],
    });
  }

  // Build order-level and piece-level history records
  const candidateOrders: StationHistoryOrderEntry[] = [];
  const synthesizedEvents: StationHistoryEventEntry[] = [];

  for (const order of ordersById.values()) {
    const orderId = order.id;
    const orderStatus = String(order.status || 'IN_PROGRESS').trim().toUpperCase();
    const isOrderCompleted = orderStatus === 'COMPLETED';
    const orderHandovers = orderLevelHandoversByOrderId.get(orderId) ?? [];
    const latestOrderForwardHandover = orderHandovers.find(
      (h) =>
        normalizeStationCode(h.fromStationCode) === targetStation &&
        isForwardHandoverLog(h),
    );
    const stageUpdates = [...(order.stageUpdates ?? [])].sort(
      (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt),
    );
    const readyStageUpdate = stageUpdates.find((u) =>
      READY_STAGE_CODES.has(String(u.stationCode || '').trim().toUpperCase()),
    );
    const stationStageUpdate = stageUpdates.find(
      (u) => normalizeStationCode(u.stationCode) === targetStation,
    );

    const items = order.cuttingListItems ?? [];
    let stationApplicablePieces = 0;
    let passedPiecesCount = 0;
    const orderPieces: StationHistoryPieceEntry[] = [];
    const orderOperators = new Set<string>();
    let latestActivityMs = 0;

    for (const item of items) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const storedPieces = Array.isArray(item.pieceStatuses)
        ? (item.pieceStatuses as Array<Record<string, any>>)
        : [];
      const hasStoredPieces = storedPieces.length > 0;
      const itemCompletedSet = new Set<string>(
        (item.completedStations ?? [])
          .map((c) => normalizeStationCode(c))
          .filter(Boolean),
      );
      const legacyFlagDone = checkLegacyStationFlag(targetStation, item);

      for (let pieceIndex = 1; pieceIndex <= qty; pieceIndex++) {
        const pieceObj =
          storedPieces.find((p) => Number(p?.index) === pieceIndex) ?? null;
        const pieceKey = `${orderId}:${item.id}:${pieceIndex}`;
        const pieceLogs = pieceHandoversByKey.get(pieceKey) ?? [];
        const pieceBarcode =
          String(pieceObj?.pieceBarcode || '').trim() ||
          resolvePieceBarcode(item, pieceIndex);

        const scanMatches = [
          ...(scansByOrderAndBarcode.get(
            `${orderId}:${normalizeHistorySearchText(pieceBarcode)}`,
          ) ?? []),
          ...(qty === 1
            ? (scansByOrderAndBarcode.get(
                `${orderId}:${normalizeHistorySearchText(item.barcode)}`,
              ) ?? [])
            : []),
        ].sort((a, b) => toTimestampMs(b.scannedAt) - toTimestampMs(a.scannedAt));

        const supersededScrap = isSupersededScrapPiece(pieceObj, item.status);
        const effectiveRoute = resolvePieceEffectiveRoute(
          order.customRoute,
          item,
          pieceObj,
        );
        const targetRouteIdx = effectiveRoute.indexOf(targetStation);
        const isInRoute = targetRouteIdx >= 0;

        const completedRaw = Array.isArray(pieceObj?.completedStations)
          ? pieceObj.completedStations
          : !hasStoredPieces && Array.isArray(item.completedStations)
            ? item.completedStations
            : [];
        const completedSet = new Set<string>(
          completedRaw
            .map((c: unknown) => normalizeStationCode(String(c ?? '')))
            .filter(Boolean),
        );
        if (!hasStoredPieces) {
          for (const st of itemCompletedSet) completedSet.add(st);
        }

        const rawPieceStatus = String(
          pieceObj?.status ?? item.status ?? 'PENDING',
        )
          .trim()
          .toUpperCase();
        const impliedDone = STATUS_IMPLIED_STATION_DONE[rawPieceStatus];
        if (impliedDone) completedSet.add(impliedDone);

        const rawCurrentStation = String(
          pieceObj?.currentStationCode ?? item.currentStationCode ?? '',
        )
          .trim()
          .toUpperCase();
        const normalizedCurrentStation = READY_STAGE_CODES.has(rawCurrentStation)
          ? 'READY_FOR_DELIVERY'
          : normalizeStationCode(rawCurrentStation);
        const isPieceDefective = DEFECT_STATUSES.has(rawPieceStatus);
        const isCurrentlyDefectiveAtTarget =
          isPieceDefective && normalizedCurrentStation === targetStation;

        const latestPieceHandover = pieceLogs[0] ?? null;
        const latestForwardPieceHandover =
          pieceLogs.find(
            (h) =>
              normalizeStationCode(h.fromStationCode) === targetStation &&
              isForwardHandoverLog(h),
          ) ?? null;
        const latestDefectPieceHandover =
          pieceLogs.find((h) => isDefectHandoverLog(h)) ?? null;
        const latestScan = scanMatches[0] ?? null;

        const currentRouteIdx =
          normalizedCurrentStation && normalizedCurrentStation !== 'READY_FOR_DELIVERY'
            ? effectiveRoute.indexOf(normalizedCurrentStation)
            : -1;
        const passedByRouteOrder =
          isInRoute &&
          !isPieceDefective &&
          (isOrderCompleted ||
            TERMINAL_PIECE_STATUSES.has(rawPieceStatus) ||
            normalizedCurrentStation === 'READY_FOR_DELIVERY' ||
            (currentRouteIdx >= 0 && currentRouteIdx > targetRouteIdx) ||
            (currentRouteIdx < 0 &&
              normalizedCurrentStation &&
              getStationOrder(normalizedCurrentStation) >
                getStationOrder(targetStation) &&
              getStationOrder(targetStation) >= 0));

        const passedByExplicitCompletion =
          completedSet.has(targetStation) ||
          (!hasStoredPieces && legacyFlagDone) ||
          (legacyFlagDone &&
            !isPieceDefective &&
            normalizedCurrentStation !== targetStation);

        const hasPassedStation =
          !supersededScrap &&
          !isCurrentlyDefectiveAtTarget &&
          (Boolean(latestForwardPieceHandover) ||
            passedByExplicitCompletion ||
            passedByRouteOrder);

        const hasStationTouch =
          hasPassedStation ||
          Boolean(latestPieceHandover) ||
          Boolean(latestScan);

        if (!supersededScrap && (isInRoute || hasStationTouch)) {
          stationApplicablePieces += 1;
        }

        if (!hasStationTouch) continue;

        let eventKind: StationHistoryEventKind = 'PASSED';
        let source: StationHistoryPieceEntry['source'] = 'PIECE_STATE';
        let statusText = rawPieceStatus || 'ACCEPTED';
        let passedAtIso = '';
        let operatorName: string | null = null;
        let nextStationCode: string | null = null;
        let defectReason: string | null = null;
        let defectNotes: string | null = null;
        let disposition: string | null = null;
        let collaborators: StationHistoryCollaboratorSnapshot[] | undefined;

        const isLatestEventReturnOrDefect =
          Boolean(latestDefectPieceHandover) &&
          (!latestForwardPieceHandover ||
            toTimestampMs(latestDefectPieceHandover!.createdAt) >=
              toTimestampMs(latestForwardPieceHandover.createdAt)) &&
          (!hasPassedStation || isCurrentlyDefectiveAtTarget);

        if (isLatestEventReturnOrDefect && latestDefectPieceHandover) {
          const fromNorm = normalizeStationCode(
            latestDefectPieceHandover.fromStationCode,
          );
          eventKind =
            fromNorm === targetStation ? 'DEFECT' : 'RETURNED_FOR_REWORK';
          source = 'HANDOVER';
          statusText = latestDefectPieceHandover.status;
          passedAtIso = toIsoString(latestDefectPieceHandover.createdAt);
          operatorName = latestDefectPieceHandover.operatorName?.trim() || null;
          nextStationCode =
            normalizeStationCode(latestDefectPieceHandover.toStationCode) ||
            null;
          defectReason = latestDefectPieceHandover.defectReason || null;
          defectNotes = latestDefectPieceHandover.defectNotes || null;
          disposition = latestDefectPieceHandover.disposition || null;
        } else if (hasPassedStation) {
          eventKind = 'PASSED';
          const isFinalStationInRoute =
            effectiveRoute.length > 0 &&
            effectiveRoute[effectiveRoute.length - 1] === targetStation;
          const isFinalPacked =
            isFinalStationInRoute &&
            (isOrderCompleted ||
              normalizedCurrentStation === 'READY_FOR_DELIVERY');

          if (latestForwardPieceHandover) {
            source = 'HANDOVER';
            statusText = latestForwardPieceHandover.status || 'ACCEPTED';
            passedAtIso = toIsoString(latestForwardPieceHandover.createdAt);
            operatorName =
              latestForwardPieceHandover.operatorName?.trim() || null;
            nextStationCode =
              normalizeStationCode(latestForwardPieceHandover.toStationCode) ||
              null;
            disposition = latestForwardPieceHandover.disposition || null;
            collaborators = parseCollaboratorsSnapshot(
              latestForwardPieceHandover.collaboratorsSnapshot,
            );
          } else if (isFinalPacked) {
            source = 'FINAL_PACK';
            statusText = 'COMPLETED';
            passedAtIso = toIsoString(
              readyStageUpdate?.createdAt ??
                stationStageUpdate?.createdAt ??
                order.actualEndDate ??
                pieceObj?.updatedAt ??
                item.updatedAt ??
                order.updatedAt,
            );
            operatorName =
              readyStageUpdate?.operatorName?.trim() ||
              stationStageUpdate?.operatorName?.trim() ||
              null;
            nextStationCode = 'READY_FOR_DELIVERY';
            disposition = 'FINAL_COMPLETED';
          } else if (latestOrderForwardHandover) {
            source = 'HANDOVER';
            statusText = latestOrderForwardHandover.status || 'ACCEPTED';
            passedAtIso = toIsoString(latestOrderForwardHandover.createdAt);
            operatorName =
              latestOrderForwardHandover.operatorName?.trim() || null;
            nextStationCode =
              normalizeStationCode(latestOrderForwardHandover.toStationCode) ||
              (targetRouteIdx >= 0 && targetRouteIdx + 1 < effectiveRoute.length
                ? effectiveRoute[targetRouteIdx + 1]
                : null);
            disposition = latestOrderForwardHandover.disposition || null;
          } else if (latestScan) {
            source = 'SCAN';
            statusText = rawPieceStatus || 'SCANNED';
            passedAtIso = toIsoString(latestScan.scannedAt);
            operatorName = latestScan.operatorName?.trim() || null;
            nextStationCode =
              targetRouteIdx >= 0 && targetRouteIdx + 1 < effectiveRoute.length
                ? effectiveRoute[targetRouteIdx + 1]
                : null;
          } else {
            source = 'PIECE_STATE';
            statusText = rawPieceStatus || 'ACCEPTED';
            passedAtIso = toIsoString(
              pieceObj?.updatedAt ??
                stationStageUpdate?.createdAt ??
                item.updatedAt ??
                order.updatedAt ??
                order.createdAt,
            );
            operatorName = stationStageUpdate?.operatorName?.trim() || null;
            nextStationCode =
              targetRouteIdx >= 0 && targetRouteIdx + 1 < effectiveRoute.length
                ? effectiveRoute[targetRouteIdx + 1]
                : normalizedCurrentStation !== targetStation
                  ? normalizedCurrentStation || null
                  : null;
          }

          // Synthesize an event row when piece passed without an explicit handover/scan row
          if (source === 'FINAL_PACK' || source === 'PIECE_STATE') {
            if (matchesDateRange(passedAtIso)) {
              synthesizedEvents.push({
                id: `${source.toLowerCase()}-${orderId}-${item.id}-${pieceIndex}`,
                eventKind: 'PASSED',
                source: source === 'FINAL_PACK' ? 'STAGE_UPDATE' : 'PIECE_STATE',
                timestamp: passedAtIso,
                orderId,
                orderCode: order.code,
                customerName: order.customerName || 'مشتری عمومی',
                projectTitle: order.projectTitle || null,
                partId: item.id,
                partName: item.partName,
                pieceIndex,
                pieceBarcode,
                dimensions: formatDimensions(
                  item.lengthMm,
                  item.widthMm,
                  item.thicknessMm,
                ),
                materialType: item.materialType || null,
                fromStationCode: targetStation,
                fromStationLabel: stationLabel,
                toStationCode: nextStationCode,
                toStationLabel: nextStationCode
                  ? formatStageLabel(nextStationCode, workstationNameByCode)
                  : null,
                operatorName,
                status: statusText,
                disposition,
                defectReason: null,
                defectNotes: null,
                message:
                  source === 'FINAL_PACK'
                    ? `تکمیل مرحله پایانی در ${stationLabel} و آماده تحویل`
                    : `عبور ثبت‌شده از ${stationLabel}`,
              });
            }
          }
        } else if (latestScan) {
          eventKind = 'SCAN';
          source = 'SCAN';
          statusText = rawPieceStatus || 'SCANNED';
          passedAtIso = toIsoString(latestScan.scannedAt);
          operatorName = latestScan.operatorName?.trim() || null;
          nextStationCode =
            targetRouteIdx >= 0 && targetRouteIdx + 1 < effectiveRoute.length
              ? effectiveRoute[targetRouteIdx + 1]
              : null;
        } else {
          continue;
        }

        if (!matchesDateRange(passedAtIso)) continue;

        if (eventKind === 'PASSED') {
          passedPiecesCount += 1;
        }
        if (operatorName) orderOperators.add(operatorName);
        const tsMs = toTimestampMs(passedAtIso);
        if (tsMs > latestActivityMs) latestActivityMs = tsMs;

        orderPieces.push({
          key: `${item.id}:${pieceIndex}`,
          partId: item.id,
          partName: item.partName,
          pieceIndex,
          quantity: qty,
          pieceBarcode,
          materialType: item.materialType || '',
          lengthMm: Number(item.lengthMm) || 0,
          widthMm: Number(item.widthMm) || 0,
          thicknessMm: Number(item.thicknessMm) || 0,
          eventKind,
          status: statusText,
          source,
          passedAt: passedAtIso,
          operatorName,
          nextStationCode,
          nextStationLabel: nextStationCode
            ? formatStageLabel(nextStationCode, workstationNameByCode)
            : null,
          currentStationCode: normalizedCurrentStation || null,
          currentStationLabel: normalizedCurrentStation
            ? formatStageLabel(normalizedCurrentStation, workstationNameByCode)
            : null,
          currentPieceStatus: rawPieceStatus || null,
          defectReason,
          defectNotes,
          disposition,
          notes: item.notes || null,
          ...(collaborators ? { collaborators } : {}),
        });
      }
    }

    // Order-level handover/scan without item rows (e.g. service orders or batch log only)
    const inDateOrderHandovers = orderHandovers.filter((h) =>
      matchesDateRange(h.createdAt),
    );
    const inDateOrderScans = (scansByOrderId.get(orderId) ?? []).filter((s) =>
      matchesDateRange(s.scannedAt),
    );

    for (const h of inDateOrderHandovers) {
      if (h.operatorName?.trim()) orderOperators.add(h.operatorName.trim());
      const ms = toTimestampMs(h.createdAt);
      if (ms > latestActivityMs) latestActivityMs = ms;
    }
    for (const s of inDateOrderScans) {
      if (s.operatorName?.trim()) orderOperators.add(s.operatorName.trim());
      const ms = toTimestampMs(s.scannedAt);
      if (ms > latestActivityMs) latestActivityMs = ms;
    }

    const hasOrderActivity =
      orderPieces.length > 0 ||
      inDateOrderHandovers.length > 0 ||
      inDateOrderScans.length > 0;
    if (!hasOrderActivity) continue;

    orderPieces.sort(
      (a, b) =>
        toTimestampMs(b.passedAt) - toTimestampMs(a.passedAt) ||
        a.partName.localeCompare(b.partName, 'fa') ||
        a.pieceIndex - b.pieceIndex,
    );

    const remainingPiecesCount = Math.max(
      0,
      stationApplicablePieces - passedPiecesCount,
    );
    const isStationComplete =
      stationApplicablePieces > 0
        ? passedPiecesCount >= stationApplicablePieces
        : Boolean(latestOrderForwardHandover);

    const defectEventsCount =
      allDefectHandoverCountByOrder.get(orderId) ??
      orderPieces.filter(
        (p) =>
          p.eventKind === 'DEFECT' || p.eventKind === 'RETURNED_FOR_REWORK',
      ).length;

    const currentStageRaw = order.currentStage || null;
    const currentStageNormalized = currentStageRaw
      ? READY_STAGE_CODES.has(currentStageRaw.trim().toUpperCase())
        ? 'READY_FOR_DELIVERY'
        : normalizeStationCode(currentStageRaw)
      : null;

    candidateOrders.push({
      orderId,
      orderCode: order.code,
      shortCode: null,
      customerName: order.customerName || 'مشتری عمومی',
      projectTitle: order.projectTitle || null,
      orderStatus,
      currentStage: currentStageNormalized,
      currentStageLabel: formatStageLabel(
        currentStageNormalized ?? currentStageRaw,
        workstationNameByCode,
      ),
      progressPercent: Math.max(
        0,
        Math.min(100, Number(order.progressPercent) || (isOrderCompleted ? 100 : 0)),
      ),
      stationApplicablePieces,
      passedPiecesCount,
      remainingPiecesCount,
      defectEventsCount,
      isStationComplete,
      lastActivityAt: toIsoString(
        latestActivityMs > 0
          ? new Date(latestActivityMs)
          : order.updatedAt ?? order.createdAt,
      ),
      operators: Array.from(orderOperators),
      pieces: orderPieces,
    });
  }

  // Build flat chronological event stream from real handover logs + direct scan logs + synthesized piece/final-pack events
  const allEvents: StationHistoryEventEntry[] = [];

  for (const log of sortedHandovers) {
    const fromNorm = normalizeStationCode(log.fromStationCode);
    const toNorm = normalizeStationCode(log.toStationCode);
    const isOutboundFromTarget = fromNorm === targetStation;
    const isReturnedDefectToTarget =
      toNorm === targetStation &&
      fromNorm !== targetStation &&
      isDefectHandoverLog(log);
    if (!isOutboundFromTarget && !isReturnedDefectToTarget) continue;
    if (!matchesDateRange(log.createdAt)) continue;

    const orderMeta = ordersById.get(log.productionOrderId);
    const eventKind: StationHistoryEventKind = isDefectHandoverLog(log)
      ? fromNorm === targetStation
        ? 'DEFECT'
        : 'RETURNED_FOR_REWORK'
      : 'PASSED';

    const pieceIdx = log.partId ? Math.max(1, Number(log.pieceIndex) || 1) : null;
    const pieceBarcode =
      log.part && pieceIdx !== null
        ? resolvePieceBarcode(log.part as any, pieceIdx)
        : null;

    allEvents.push({
      id: log.id,
      eventKind,
      source: 'HANDOVER',
      timestamp: toIsoString(log.createdAt),
      orderId: log.productionOrderId,
      orderCode: orderMeta?.code ?? log.productionOrder?.code ?? null,
      customerName:
        orderMeta?.customerName ?? log.productionOrder?.customerName ?? 'مشتری عمومی',
      projectTitle:
        orderMeta?.projectTitle ?? log.productionOrder?.projectTitle ?? null,
      partId: log.partId ?? null,
      partName: log.part?.partName ?? null,
      pieceIndex: pieceIdx,
      pieceBarcode,
      dimensions: log.part
        ? formatDimensions(
            log.part.lengthMm,
            log.part.widthMm,
            log.part.thicknessMm,
          )
        : null,
      materialType: log.part?.materialType ?? null,
      fromStationCode: fromNorm || null,
      fromStationLabel: fromNorm
        ? formatStageLabel(fromNorm, workstationNameByCode)
        : null,
      toStationCode: toNorm || null,
      toStationLabel: toNorm
        ? formatStageLabel(toNorm, workstationNameByCode)
        : null,
      operatorName: log.operatorName?.trim() || null,
      status: log.status,
      disposition: log.disposition ?? null,
      defectReason: log.defectReason ?? null,
      defectNotes: log.defectNotes ?? null,
      message:
        log.defectNotes ||
        (eventKind === 'PASSED'
          ? `تحویل از ${formatStageLabel(fromNorm, workstationNameByCode)} به ${formatStageLabel(toNorm, workstationNameByCode)}`
          : eventKind === 'RETURNED_FOR_REWORK'
            ? `برگشت از ${formatStageLabel(fromNorm, workstationNameByCode)} برای اصلاح در ${stationLabel}`
            : `ثبت ایراد کیفی در ${stationLabel}`),
    });
  }

  for (const scan of sortedScans) {
    if (!matchesDateRange(scan.scannedAt)) continue;
    const orderMeta = scan.productionOrderId
      ? ordersById.get(scan.productionOrderId)
      : undefined;
    const scanNeedle = normalizeHistorySearchText(scan.barcode);
    let matchedItem: RawHistoryCuttingItem | null = null;
    let matchedPieceIndex: number | null = null;
    if (orderMeta?.cuttingListItems?.length && scanNeedle) {
      for (const item of orderMeta.cuttingListItems) {
        if (normalizeHistorySearchText(item.barcode) === scanNeedle) {
          matchedItem = item;
          matchedPieceIndex = 1;
          break;
        }
        const qty = Math.max(1, Number(item.quantity) || 1);
        for (let idx = 1; idx <= qty; idx++) {
          const pb = resolvePieceBarcode(item, idx);
          if (normalizeHistorySearchText(pb) === scanNeedle) {
            matchedItem = item;
            matchedPieceIndex = idx;
            break;
          }
        }
        if (matchedItem) break;
      }
    }
    allEvents.push({
      id: scan.id,
      eventKind: 'SCAN',
      source: 'SCAN',
      timestamp: toIsoString(scan.scannedAt),
      orderId: scan.productionOrderId ?? null,
      orderCode: orderMeta?.code ?? scan.productionOrder?.code ?? null,
      customerName:
        orderMeta?.customerName ?? scan.productionOrder?.customerName ?? null,
      projectTitle:
        orderMeta?.projectTitle ?? scan.productionOrder?.projectTitle ?? null,
      partId: matchedItem?.id ?? null,
      partName: matchedItem?.partName ?? null,
      pieceIndex: matchedPieceIndex,
      pieceBarcode: scan.barcode || null,
      dimensions: matchedItem
        ? formatDimensions(
            matchedItem.lengthMm,
            matchedItem.widthMm,
            matchedItem.thicknessMm,
          )
        : null,
      materialType: matchedItem?.materialType ?? null,
      fromStationCode: targetStation,
      fromStationLabel: stationLabel,
      toStationCode: null,
      toStationLabel: null,
      operatorName: scan.operatorName?.trim() || null,
      status: 'SCANNED',
      disposition: null,
      defectReason: null,
      defectNotes: null,
      message: scan.message || scan.action || null,
    });
  }

  allEvents.push(...synthesizedEvents);

  // Apply search filter (q) before summary so KPIs reflect the active search/date scope
  const searchedOrders = searchNeedle
    ? candidateOrders
        .map((ord) => {
          const orderMatches = [
            ord.orderCode,
            ord.shortCode,
            ord.customerName,
            ord.projectTitle,
            ...ord.operators,
          ].some((field) =>
            normalizeHistorySearchText(field).includes(searchNeedle),
          );
          if (orderMatches) return ord;

          const matchedPieces = ord.pieces.filter((p) =>
            [
              p.partName,
              p.pieceBarcode,
              p.materialType,
              p.operatorName,
              p.nextStationLabel,
              p.currentStationLabel,
              p.defectReason,
              p.defectNotes,
            ].some((field) =>
              normalizeHistorySearchText(field).includes(searchNeedle),
            ),
          );
          if (matchedPieces.length === 0) return null;
          return { ...ord, pieces: matchedPieces };
        })
        .filter((ord): ord is StationHistoryOrderEntry => ord !== null)
    : candidateOrders;

  const searchedEvents = searchNeedle
    ? allEvents.filter((ev) =>
        [
          ev.orderCode,
          ev.customerName,
          ev.projectTitle,
          ev.partName,
          ev.pieceBarcode,
          ev.materialType,
          ev.operatorName,
          ev.fromStationLabel,
          ev.toStationLabel,
          ev.defectReason,
          ev.defectNotes,
          ev.message,
        ].some((field) =>
          normalizeHistorySearchText(field).includes(searchNeedle),
        ),
      )
    : allEvents;

  // Compute summary over search/date-scoped records (before status tab filter)
  const todayOrderIds = new Set<string>();
  let todayPieces = 0;
  let totalPassedPieces = 0;
  let completedOrders = 0;
  let partialOrders = 0;

  for (const ord of searchedOrders) {
    const passedInVisiblePieces = ord.pieces.filter(
      (p) => p.eventKind === 'PASSED',
    ).length;
    if (ord.passedPiecesCount > 0 || ord.isStationComplete) {
      if (ord.isStationComplete) completedOrders += 1;
      else partialOrders += 1;
    }
    totalPassedPieces +=
      ord.pieces.length > 0 ? passedInVisiblePieces : ord.passedPiecesCount;

    let orderHasTodayPassed = false;
    for (const p of ord.pieces) {
      if (p.eventKind === 'PASSED' && tehranDayKey(p.passedAt) === todayKey) {
        todayPieces += 1;
        orderHasTodayPassed = true;
      }
    }
    if (
      !orderHasTodayPassed &&
      ord.isStationComplete &&
      tehranDayKey(ord.lastActivityAt) === todayKey
    ) {
      orderHasTodayPassed = true;
    }
    if (orderHasTodayPassed) {
      todayOrderIds.add(ord.orderId);
    }
  }

  const defectEventsCount = searchedEvents.filter(
    (e) => e.eventKind === 'DEFECT' || e.eventKind === 'RETURNED_FOR_REWORK',
  ).length;
  const scanEventsCount = searchedEvents.filter(
    (e) => e.eventKind === 'SCAN',
  ).length;

  const summary: StationHistorySummary = {
    totalOrders: searchedOrders.length,
    completedOrders,
    partialOrders,
    totalPassedPieces,
    todayOrders: todayOrderIds.size,
    todayPieces,
    defectEventsCount,
    scanEventsCount,
    totalEvents: searchedEvents.length,
  };

  // Apply status filter for returned lists
  const matchesStatusFilter = (kind: StationHistoryEventKind): boolean => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'PASSED') return kind === 'PASSED';
    if (statusFilter === 'DEFECT') {
      return kind === 'DEFECT' || kind === 'RETURNED_FOR_REWORK';
    }
    if (statusFilter === 'SCAN') return kind === 'SCAN';
    return true;
  };

  const filteredOrders = searchedOrders
    .map((ord) => {
      if (statusFilter === 'ALL') return ord;
      const filteredPieces = ord.pieces.filter((p) =>
        matchesStatusFilter(p.eventKind),
      );
      if (filteredPieces.length > 0) {
        return { ...ord, pieces: filteredPieces };
      }
      // Keep order-level matches when order has no piece rows
      if (
        statusFilter === 'PASSED' &&
        ord.pieces.length === 0 &&
        ord.isStationComplete
      ) {
        return ord;
      }
      if (statusFilter === 'DEFECT' && ord.defectEventsCount > 0) {
        return { ...ord, pieces: filteredPieces };
      }
      return null;
    })
    .filter((ord): ord is StationHistoryOrderEntry => ord !== null)
    .sort(
      (a, b) =>
        toTimestampMs(b.lastActivityAt) - toTimestampMs(a.lastActivityAt),
    )
    .slice(0, limit);

  const filteredEvents = searchedEvents
    .filter((ev) => matchesStatusFilter(ev.eventKind))
    .sort((a, b) => toTimestampMs(b.timestamp) - toTimestampMs(a.timestamp))
    .slice(0, eventLimit);

  return {
    stationCode: targetStation,
    stationLabel,
    station: input.station ?? null,
    summary,
    orders: filteredOrders,
    events: filteredEvents,
  };
}
