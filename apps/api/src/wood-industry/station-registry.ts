export const CANONICAL_STATION_ORDER: readonly string[] = [
  'SAW',
  'VENEER_PRESS',
  'EDGE',
  'CNC',
  'DRILL',
  'MITER',
  'SANDING',
  'GLUE',
  'VACUUM',
  'TRIM',
  'PAINT',
  'GLASS',
  'ASSM',
  'QC_PACK',
  'LOAD',
  'INST',
];

export const STATION_LABELS_FA: Record<string, string> = {
  SAW: 'برش ورق',
  VENEER_PRESS: 'پرس روکش',
  EDGE: 'نوار لبه',
  CNC: 'سی‌ان‌سی و ابزار',
  DRILL: 'سوراخ‌کاری و لولا',
  MITER: 'فارسی‌بر ۴۵ درجه',
  SANDING: 'سنباده و زیرسازی',
  GLUE: 'چسب وکیوم',
  VACUUM: 'پرس وکیوم ممبران',
  TRIM: 'برش نهایی / تریم',
  PAINT: 'رنگ‌کاری',
  GLASS: 'شیشه و آلومینیوم',
  ASSM: 'مونتاژ یونیت',
  QC_PACK: 'کنترل کیفیت و بسته‌بندی',
  LOAD: 'بارگیری و ارسال',
  INST: 'نصب در محل',
};

const STATION_ALIAS_MAP: Record<string, string> = {
  // SAW
  SAW: 'SAW',
  CUTTING: 'SAW',
  CUT: 'SAW',
  WOOD_CUT: 'SAW',
  // VENEER_PRESS
  VENEER_PRESS: 'VENEER_PRESS',
  PRESS: 'VENEER_PRESS',
  VENEER: 'VENEER_PRESS',
  PRESS_VENEER: 'VENEER_PRESS',
  ROOKESH: 'VENEER_PRESS',
  // EDGE
  EDGE: 'EDGE',
  EDGE_BANDING: 'EDGE',
  EDGEBANDING: 'EDGE',
  PVC: 'EDGE',
  // CNC
  CNC: 'CNC',
  CNC1: 'CNC',
  CNC2: 'CNC',
  CNC_DRILLING: 'CNC',
  CNC_MACHINING: 'CNC',
  // DRILL
  DRILL: 'DRILL',
  DRILLING: 'DRILL',
  // MITER
  MITER: 'MITER',
  MITER_45: 'MITER',
  // SANDING
  SANDING: 'SANDING',
  SAND: 'SANDING',
  // GLUE
  GLUE: 'GLUE',
  VACUUM_GLUE: 'GLUE',
  ADHESIVE: 'GLUE',
  // VACUUM
  VACUUM: 'VACUUM',
  MEMBRANE: 'VACUUM',
  // TRIM
  TRIM: 'TRIM',
  TRIMMING: 'TRIM',
  FINAL_TRIM: 'TRIM',
  // PAINT
  PAINT: 'PAINT',
  PAINTING: 'PAINT',
  FINISHING: 'PAINT',
  COLOR: 'PAINT',
  // GLASS
  GLASS: 'GLASS',
  GLASS_ALUMINUM: 'GLASS',
  ALUMINUM: 'GLASS',
  // ASSM
  ASSM: 'ASSM',
  ASSEMBLY: 'ASSM',
  // QC_PACK
  QC_PACK: 'QC_PACK',
  QC_PACKING: 'QC_PACK',
  PACKING: 'QC_PACK',
  PACK: 'QC_PACK',
  QC: 'QC_PACK',
  // LOAD
  LOAD: 'LOAD',
  LOADING: 'LOAD',
  READY_FOR_DELIVERY: 'LOAD',
  READY_TO_INSTALL: 'LOAD',
  DELIVERY: 'LOAD',
  LOAD_DELIVERY: 'LOAD',
  // INST
  INST: 'INST',
  INSTALLATION: 'INST',
  INSTALLED: 'INST',
  // Persian aliases
  برش: 'SAW',
  'برش ورق': 'SAW',
  اره: 'SAW',
  'پرس روکش': 'VENEER_PRESS',
  پرس: 'VENEER_PRESS',
  روکش: 'VENEER_PRESS',
  'روکش طبیعی': 'VENEER_PRESS',
  نوار: 'EDGE',
  'نوار لبه': 'EDGE',
  نوارکاری: 'EDGE',
  لبه: 'EDGE',
  لبه‌چسبان: 'EDGE',
  'پی وی سی': 'EDGE',
  'سی‌ان‌سی': 'CNC',
  'سی ان سی': 'CNC',
  ماشین‌کاری: 'CNC',
  سوراخ‌کاری: 'DRILL',
  دریل: 'DRILL',
  فارسی‌بر: 'MITER',
  فارسی: 'MITER',
  سنباده: 'SANDING',
  پرداخت: 'SANDING',
  'چسب وکیوم': 'GLUE',
  چسب: 'GLUE',
  'زیرسازی وکیوم': 'GLUE',
  وکیوم: 'VACUUM',
  ممبران: 'VACUUM',
  تریم: 'TRIM',
  'برش نهایی': 'TRIM',
  'برش نهایی / تریم': 'TRIM',
  رنگ: 'PAINT',
  'رنگ‌کاری': 'PAINT',
  'سالن رنگ': 'PAINT',
  شیشه: 'GLASS',
  'شیشه و آلومینیوم': 'GLASS',
  مونتاژ: 'ASSM',
  سرهم‌بندی: 'ASSM',
  بسته‌بندی: 'QC_PACK',
  'بسته بندی': 'QC_PACK',
  'کنترل کیفیت': 'QC_PACK',
  بارگیری: 'LOAD',
  نصب: 'INST',
};

export function normalizeStationCode(code?: string | null): string {
  const raw = String(code ?? '').trim();
  if (!raw) return '';
  if (STATION_ALIAS_MAP[raw]) return STATION_ALIAS_MAP[raw];
  const upper = raw.toUpperCase();
  if (STATION_ALIAS_MAP[upper]) return STATION_ALIAS_MAP[upper];
  return upper;
}

export function getStationAliases(code?: string | null): string[] {
  const raw = String(code ?? '').trim();
  const normalized = normalizeStationCode(raw);
  if (!normalized) return [];
  const aliases = new Set<string>([normalized]);
  if (raw) {
    aliases.add(raw);
    aliases.add(raw.toUpperCase());
  }
  for (const [alias, target] of Object.entries(STATION_ALIAS_MAP)) {
    if (target === normalized) {
      aliases.add(alias);
    }
  }
  return Array.from(aliases);
}

export function getStationLabelFa(code?: string | null): string {
  const normalized = normalizeStationCode(code);
  return STATION_LABELS_FA[normalized] ?? 'ایستگاه کارگاه';
}

export function getStationOrder(code?: string | null): number {
  const normalized = normalizeStationCode(code);
  if (!normalized) return -1;
  return CANONICAL_STATION_ORDER.indexOf(normalized);
}

const DEFAULT_FALLBACK_ROUTE = ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'];
const ALWAYS_TERMINAL_STATUSES = new Set([
  'COMPLETED',
  'DONE',
  'INSTALLED',
  'FINISHED',
  'CONSUMED_IN_ASSEMBLY',
]);
const TERMINAL_RAW_STATIONS = new Set(['COMPLETED', 'DONE', 'FINISHED']);
const DEFECTIVE_STATUSES = new Set(['DEFECT_REPORTED', 'REWORK', 'MANAGER_REVIEW', 'SCRAPPED']);
const STATUS_IMPLIED_STATION_DONE: Record<string, string> = {
  CUT: 'SAW',
  EDGED: 'EDGE',
  CNC_DONE: 'CNC',
  ASSEMBLED: 'ASSM',
  PACKED: 'QC_PACK',
};

export interface OrderPieceMetrics {
  stationPieceCounts: Record<string, number>;
  piecesTotal: number;
  piecesDone: number;
  progressPercent: number;
  earliestActiveStation: string | null;
  itemPassedCounts: {
    cutCount: number;
    edgeCount: number;
    cncCount: number;
    assembledCount: number;
  };
}

interface PieceLike {
  currentStationCode?: string | null;
  status?: string | null;
  completedStations?: unknown;
  customWorkflowSteps?: unknown;
  supersededByRemake?: boolean | null;
  replacedByPieceBarcode?: string | null;
}

export interface CuttingItemLike {
  quantity?: number | null;
  currentStationCode?: string | null;
  status?: string | null;
  completedStations?: unknown;
  pieceStatuses?: unknown;
  isCut?: boolean | null;
  isEdged?: boolean | null;
  isCncDone?: boolean | null;
  isAssembled?: boolean | null;
}

export function aggregateOrderPieceMetrics(
  items: CuttingItemLike[] | undefined | null,
  customRoute?: string[] | null,
  orderStage?: string | null,
  orderStatus?: string | null,
): OrderPieceMetrics {
  const stationPieceCounts: Record<string, number> = {};
  for (const code of CANONICAL_STATION_ORDER) {
    stationPieceCounts[code] = 0;
  }

  const normalizedOrderRoute = (customRoute || [])
    .map((c) => normalizeStationCode(c))
    .filter((c) => CANONICAL_STATION_ORDER.includes(c));
  const baseRoute = normalizedOrderRoute.length > 0 ? normalizedOrderRoute : DEFAULT_FALLBACK_ROUTE;
  const isOrderCompleted = String(orderStatus || '').trim().toUpperCase() === 'COMPLETED';
  const normalizedOrderStage = normalizeStationCode(orderStage);

  let piecesTotal = 0;
  let piecesDone = 0;
  let progressSum = 0;
  let cutCount = 0;
  let edgeCount = 0;
  let cncCount = 0;
  let assembledCount = 0;

  for (const item of items || []) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const storedPieces = Array.isArray(item.pieceStatuses)
      ? (item.pieceStatuses as PieceLike[])
      : [];

    const pieceEntries: PieceLike[] = [];
    if (storedPieces.length > 0) {
      for (const p of storedPieces) {
        pieceEntries.push(p || {});
      }
      for (let i = storedPieces.length; i < qty; i++) {
        pieceEntries.push({
          currentStationCode: item.currentStationCode,
          status: item.status,
          completedStations: item.completedStations,
        });
      }
    } else {
      for (let i = 0; i < qty; i++) {
        pieceEntries.push({
          currentStationCode: item.currentStationCode,
          status: item.status,
          completedStations: item.completedStations,
        });
      }
    }

    const useLegacyItemFlags =
      storedPieces.length === 0 && !item.currentStationCode;

    let itemAllSaw = true;
    let itemAllEdge = true;
    let itemAllCnc = true;
    let itemAllAssm = true;

    for (const piece of pieceEntries) {
      const rawStatus = String(piece.status ?? item.status ?? 'PENDING')
        .trim()
        .toUpperCase();
      if (
        rawStatus === 'SCRAPPED' &&
        (piece.supersededByRemake === true || Boolean(piece.replacedByPieceBarcode))
      ) {
        continue;
      }

      piecesTotal += 1;

      const pieceRouteRaw = Array.isArray(piece.customWorkflowSteps)
        ? piece.customWorkflowSteps
            .map((c) => normalizeStationCode(String(c || '')))
            .filter((c) => CANONICAL_STATION_ORDER.includes(c))
        : [];
      const effectiveRoute = pieceRouteRaw.length > 0 ? pieceRouteRaw : baseRoute;
      const lastRouteStation = effectiveRoute[effectiveRoute.length - 1];

      const rawStation = String(piece.currentStationCode ?? item.currentStationCode ?? '')
        .trim()
        .toUpperCase();

      const completedRaw = Array.isArray(piece.completedStations)
        ? piece.completedStations
        : Array.isArray(item.completedStations)
          ? item.completedStations
          : [];
      const completedSet = new Set<string>(
        completedRaw
          .map((c) => normalizeStationCode(String(c || '')))
          .filter(Boolean),
      );

      if (useLegacyItemFlags) {
        if (item.isCut) completedSet.add('SAW');
        if (item.isEdged) completedSet.add('EDGE');
        if (item.isCncDone) completedSet.add('CNC');
        if (item.isAssembled) completedSet.add('ASSM');
      }

      const impliedDoneStation = STATUS_IMPLIED_STATION_DONE[rawStatus];
      if (impliedDoneStation) {
        completedSet.add(impliedDoneStation);
      }

      const isDefective = DEFECTIVE_STATUSES.has(rawStatus);
      const isPackedTerminal =
        rawStatus === 'PACKED' &&
        (lastRouteStation === 'QC_PACK' ||
          (!effectiveRoute.includes('LOAD') && !effectiveRoute.includes('INST')));
      const isReadyDeliveryTerminal =
        rawStation === 'READY_FOR_DELIVERY' &&
        !effectiveRoute.includes('LOAD') &&
        !isDefective;
      const allRouteCompleted =
        !isDefective && effectiveRoute.every((st) => completedSet.has(st));

      const isPieceDone =
        isOrderCompleted ||
        (!isDefective &&
          (ALWAYS_TERMINAL_STATUSES.has(rawStatus) ||
            TERMINAL_RAW_STATIONS.has(rawStation) ||
            isPackedTerminal ||
            isReadyDeliveryTerminal ||
            allRouteCompleted));

      let activeStation = normalizeStationCode(
        piece.currentStationCode ?? item.currentStationCode ?? '',
      );
      if (!activeStation || TERMINAL_RAW_STATIONS.has(rawStation)) {
        const firstIncomplete = effectiveRoute.find((st) => !completedSet.has(st));
        activeStation =
          firstIncomplete ||
          (CANONICAL_STATION_ORDER.includes(normalizedOrderStage)
            ? normalizedOrderStage
            : effectiveRoute[0] || 'SAW');
      }

      const activeIdxInRoute = effectiveRoute.indexOf(activeStation);
      const activeCanonicalOrder = getStationOrder(activeStation);
      const isTargetStrictlyBeforeActive = (stationCode: string): boolean => {
        if (!activeStation) return true;
        if (activeStation === stationCode) return false;
        const targetIdxInRoute = effectiveRoute.indexOf(stationCode);
        if (activeIdxInRoute >= 0 && targetIdxInRoute >= 0) {
          return targetIdxInRoute < activeIdxInRoute;
        }
        const targetOrder = getStationOrder(stationCode);
        if (activeCanonicalOrder >= 0 && targetOrder >= 0) {
          return targetOrder < activeCanonicalOrder;
        }
        return true;
      };
      const hasPassed = (stationCode: string, legacyBool?: boolean | null): boolean => {
        if (useLegacyItemFlags && legacyBool) return true;
        if (isPieceDone) return true;
        if (isDefective) {
          return completedSet.has(stationCode) && isTargetStrictlyBeforeActive(stationCode);
        }
        if (impliedDoneStation && impliedDoneStation === stationCode) return true;
        if (completedSet.has(stationCode)) {
          if (activeStation && (rawStatus === 'ACCEPTED' || rawStatus === 'PENDING')) {
            return isTargetStrictlyBeforeActive(stationCode);
          }
          return true;
        }
        const targetIdxInRoute = effectiveRoute.indexOf(stationCode);
        if (activeIdxInRoute >= 0 && targetIdxInRoute >= 0) {
          return activeIdxInRoute > targetIdxInRoute;
        }
        const targetOrder = getStationOrder(stationCode);
        return (
          activeCanonicalOrder > targetOrder &&
          targetOrder >= 0
        );
      };

      if (!hasPassed('SAW', item.isCut)) itemAllSaw = false;
      if (!hasPassed('EDGE', item.isEdged)) itemAllEdge = false;
      if (!hasPassed('CNC', item.isCncDone)) itemAllCnc = false;
      if (!hasPassed('ASSM', item.isAssembled)) itemAllAssm = false;

      if (isPieceDone) {
        piecesDone += 1;
        progressSum += 1;
      } else {
        if (CANONICAL_STATION_ORDER.includes(activeStation)) {
          stationPieceCounts[activeStation] = (stationPieceCounts[activeStation] ?? 0) + 1;
        }
        const completedInRoute = effectiveRoute.filter((st) => hasPassed(st)).length;
        if (activeIdxInRoute >= 0) {
          const passedCount = isDefective
            ? completedInRoute
            : Math.max(completedInRoute, activeIdxInRoute);
          progressSum += Math.min(0.99, passedCount / effectiveRoute.length);
        } else {
          const lastOrder = getStationOrder(lastRouteStation);
          const ratio =
            !isDefective && activeCanonicalOrder >= 0 && lastOrder > 0
              ? Math.min(0.95, activeCanonicalOrder / (lastOrder + 1))
              : completedInRoute / effectiveRoute.length;
          progressSum += Math.max(completedInRoute / effectiveRoute.length, ratio);
        }
      }
    }

    if (itemAllSaw) cutCount += 1;
    if (itemAllEdge) edgeCount += 1;
    if (itemAllCnc) cncCount += 1;
    if (itemAllAssm) assembledCount += 1;
  }

  const progressPercent =
    piecesTotal > 0
      ? Math.max(0, Math.min(100, Math.round((progressSum / piecesTotal) * 100)))
      : isOrderCompleted
        ? 100
        : 0;

  const earliestActiveStation =
    baseRoute.find((code) => (stationPieceCounts[code] ?? 0) > 0) ??
    CANONICAL_STATION_ORDER.find((code) => (stationPieceCounts[code] ?? 0) > 0) ??
    null;

  return {
    stationPieceCounts,
    piecesTotal,
    piecesDone,
    progressPercent,
    earliestActiveStation,
    itemPassedCounts: {
      cutCount,
      edgeCount,
      cncCount,
      assembledCount,
    },
  };
}
