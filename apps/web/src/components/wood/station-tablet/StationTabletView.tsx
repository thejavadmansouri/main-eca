"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { onlineManager, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiException } from "@/lib/api-error-messages";
import {
  Scissors,
  Wrench,
  Clock,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  ChevronRight,
  FileText,
  Play,
  Printer,
  Layers,
  ArrowRight,
  UserCheck,
  Barcode,
  Search,
  Check,
  Camera,
  Lock,
  Recycle,
  MoreHorizontal,
  X,
  ShieldCheck,
  Ruler,
  Cpu,
  CircleDot,
  Triangle,
  Droplets,
  Wind,
  Paintbrush,
  Square,
  PackageCheck,
  Truck,
  Home,
  History,
  ClipboardList,
  Pencil,
  MessageSquare,
  type LucideIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import * as apiModule from "@/lib/api";
import {
  finishWorkshopPacking,
  type PendingWorkshopPiece,
  getStationQueue,
  getStationBatchReview,
  processStationHandover,
  processShopFloorScan,
  getWoodWorkstations,
  getOffcuts,
  getOffcutSuggestions,
  consumeOffcut,
  createOffcut,
  getActiveWorkSessions,
  startWorkSession,
  finishWorkSession,
  issuePartLabel,
  openOrderProjectChatGroup,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import {
  SCAN_NETWORK_UNKNOWN_OUTCOME_MESSAGE,
  SCAN_OFFLINE_UNSENT_MESSAGE,
  ScanClientPreconditionError,
  createWorkshopScanSessionBinding,
  resolveWorkshopOperatorIdentity,
  useKioskOperatorStore,
  verifyWorkshopScanSessionBinding,
  type WorkshopScanSessionBinding,
} from "@/lib/kiosk-operator-store";
import { useConnectionStore } from "@/lib/connection-store";
import { useRealtimeStore } from "@/lib/realtime-store";
import { KioskOperatorSwitchBar } from "./KioskOperatorSwitchBar";
import { StationShiftChecklistBar } from "@/components/shift-checklists/StationShiftChecklistBar";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TabbedSheetsView } from "../test-blum/TabbedSheetsView";
import {
  optimizeMultiMaterial,
  type SheetResult,
  type PlacedPart,
  type StockOffcutInput,
} from "../test-blum/nesting-engine";
import { buildAllSheetsCombinedDxf, triggerTextDownload } from "../test-blum/sheet-dxf-exporter";
import { build2DCuttingReportHtml, openPrintableCuttingReport } from "../test-blum/cutting-report-pdf";
import type { RawPartItem } from "../test-blum/edge-deduction";
import { Label5x5Modal } from "../test-blum/Label5x5Modal";
import { generatePartLabelData, type LabelData } from "../test-blum/print-label-5x5";
import {
  generateDefaultWorkflow,
  getNextStation,
  type WorkflowStep,
} from "../test-blum/workflow-generator";
import { MasterProductionDossierModal } from "../test-blum/MasterProductionDossierModal";
import { veneerPiecesFromStation } from "../test-blum/veneer-station";
import { MobileBarcodeCameraDialog } from "@/components/wood/mobile-barcode-camera-dialog";
import { StationHandoverDialog } from "@/components/wood/station-handover-dialog";

import { DesignPreview } from "../design-preview";
import { SurfaceSpecification } from "./SurfaceSpecification";
import {
  extractPieceSequence,
  parseScannedBarcode,
  pieceSearchCode,
  shortPieceCode,
} from "@/lib/piece-search-code";
import {
  normalizeEdgeBand,
  normalizeGrainDirection,
  normalizeStationCode,
  resolvePieceCode,
} from "@/lib/piece-label";
import { CncSheetQueue } from "./CncSheetQueue";
import { StationVisualTableWorkspace } from "./StationVisualTableWorkspace";
import { CncApprovalDialog } from "../cnc/CncApprovalDialog";
import { SawOffcutAlertBanner } from "./SawOffcutAlertBanner";
import { StationIncomingReviewModal } from "./StationIncomingReviewModal";
import { StationVeneerConsumptionPanel } from "./StationVeneerConsumptionPanel";
import { StationPaintBatchPanel } from "./StationPaintBatchPanel";
import { StationHistoryPanel } from "./StationHistoryPanel";
import { DefectDossierPanel } from "../defect-dossier-panel";
import { StationMemoryPanel } from "../station-memory-panel";
import type { StationHistorySummary, StationIncomingReviewState } from "@/lib/types";
import {
  buildDeterministicMaterialKey,
  buildMatchedOffcutSummary,
  enrichOffcutForNesting,
  type SawMatchedOffcutEntry,
} from "./material-key";
import {
  analyzePieceCncRequirement,
  getNextPieceStation,
  getPreviousPieceStation,
  resolvePieceRoute,
} from "@/lib/piece-routing";
import {
  buildDetailedCncPieceInfo,
  formatDefectReasonFa,
  getPieceWorkCardClasses,
  getPieceWorkLabelFa,
  isPieceStatusDefective,
  resolvePieceWorkVisualState,
  type PieceDefectInfo,
} from "./piece-work-state";
import { buildDoorSpecDisplay, extractDoorPartMetadata } from "@/lib/door-spec-metadata";
import {
  adaptLockedPlanToNestingResult,
  extractLockedNestingPlan,
  isDraftOrSyntheticPartId,
  lockedSawStateToNestingOptions,
} from "@/lib/locked-nesting-plan";
import {
  convertToRawPart,
  normalizeCustomWorkflowSteps,
} from "@/lib/kardo-ai/kardo-ai-engine";
import type { RouteStep } from "@/lib/design-library/types";
import {
  WORKSHOP_STATION_REGISTRY,
  getStationMeta,
  normalizeWorkshopStationCode,
  stationLabelFa,
  stationShortFa,
} from "@/lib/workshop-stations";
import {
  BigActionButton,
  ProdCard,
  ProdEmptyState,
  ProdPage,
  ProdSection,
  StatPill,
  StationChip,
} from "@/components/production";

const VeneerPressWorkspace = dynamic(() =>
  import("../test-blum/VeneerPressWorkspace").then((module) => module.VeneerPressWorkspace),
);

const STATION_ICON_MAP: Record<string, LucideIcon> = {
  Scissors,
  Layers,
  Spline: Ruler,
  Ruler,
  Cpu,
  CircleDot,
  Triangle,
  Sparkles,
  Droplets,
  Wind,
  Paintbrush,
  Square,
  Wrench,
  PackageCheck,
  Truck,
  Home,
};

export type StationCode = string;

function edgeBand(value?: string | null) {
  return normalizeEdgeBand(value);
}

function countOrderPieces(order: any): number {
  const items = Array.isArray(order?.cuttingListItems) ? order.cuttingListItems : [];
  return items.reduce((sum: number, item: any) => {
    const qty = Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0
      ? item.pieceStatuses.length
      : Number(item.quantity) || 1;
    return sum + qty;
  }, 0);
}

export interface StationTabletViewProps {
  initialOrderId?: string;
  initialStationCode?: StationCode;
  initialTab?: "queue" | "history";
  lockStationToUser?: boolean;
  backUrl?: string;
  className?: string;
}

export function StationTabletView({
  initialOrderId,
  initialStationCode,
  initialTab = "queue",
  lockStationToUser = false,
  backUrl,
  className,
}: StationTabletViewProps = {}) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const kioskActiveOperator = useKioskOperatorStore((s) => s.operator);
  const kioskStationUserId = useKioskOperatorStore((s) => s.stationUserId);
  const kioskEpoch = useKioskOperatorStore((s) => s.sessionEpoch);
  const effectiveKioskOperator =
    currentUser?.id && kioskStationUserId === currentUser.id ? kioskActiveOperator : null;
  const lastKioskEpochRef = React.useRef(kioskEpoch);
  React.useEffect(() => {
    if (lastKioskEpochRef.current === kioskEpoch) return;
    lastKioskEpochRef.current = kioskEpoch;
    void Promise.all(
      [
        "active-work-sessions",
        "wood-station-queue",
        "wood-station-history",
        "station-batch-review",
      ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
  }, [kioskEpoch, queryClient]);
  const isApiOnline = useConnectionStore((s) => s.online);
  const realtimeStatus = useRealtimeStore((s) => s.status);

  const workstationsQuery = useQuery({
    queryKey: ["wood-workstations", currentUser?.id],
    enabled: Boolean(currentUser),
    queryFn: getWoodWorkstations,
    staleTime: 60000,
  });

  const staffOptionsQuery = useQuery({
    queryKey: ["station-tablet-staff-options", currentUser?.id],
    enabled: Boolean(currentUser),
    queryFn: async () => {
      try {
        const fn = (apiModule as Record<string, unknown>).getStaffOptions;
        return typeof fn === "function"
          ? ((await fn()) as Awaited<ReturnType<typeof apiModule.getStaffOptions>>)
          : [];
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const availablePanelUsers = React.useMemo(
    () =>
      (staffOptionsQuery.data ?? []).map((u) => ({
        id: u.id,
        fullName: u.fullName || u.username,
        role: u.role,
      })),
    [staffOptionsQuery.data],
  );

  const userStation = React.useMemo(() => {
    if (!currentUser || !workstationsQuery.data) return null;
    return workstationsQuery.data.find(
      (w) => w.isActive !== false && w.assignedUserId === currentUser.id,
    );
  }, [currentUser, workstationsQuery.data]);

  const [selectedStationCode, setActiveStationCode] = React.useState<StationCode>(
    (initialStationCode && normalizeWorkshopStationCode(initialStationCode)) || "SAW",
  );
  const [activeTab, setActiveTab] = React.useState<"queue" | "history">(
    initialTab === "history" ? "history" : "queue",
  );
  const [historySummaryByStation, setHistorySummaryByStation] = React.useState<
    Record<string, StationHistorySummary>
  >({});

  const operatorView =
    currentUser?.role === "STAFF" ||
    (lockStationToUser && !["ADMIN", "MANAGER"].includes(currentUser?.role ?? ""));

  const configuredStations = React.useMemo(
    () =>
      (workstationsQuery.data ?? []).map((row) => ({
        ...row,
        code: normalizeWorkshopStationCode(row.code),
      })),
    [workstationsQuery.data],
  );

  const stations = React.useMemo(() => {
    const registryStations = WORKSHOP_STATION_REGISTRY.map((meta) => ({
      code: meta.code,
      name: meta.nameFa,
      shortName: meta.shortFa,
      helpFa: meta.helpFa,
      icon: STATION_ICON_MAP[meta.icon] ?? Layers,
    }));
    const knownCodes = new Set(registryStations.map((s) => s.code));
    const extras = configuredStations
      .filter((row) => row.isActive !== false && row.code && !knownCodes.has(row.code))
      .map((row) => {
        const meta = getStationMeta(row.code);
        return {
          code: row.code,
          name: row.name || meta.nameFa,
          shortName: row.name || meta.shortFa,
          helpFa: row.description || meta.helpFa,
          icon: STATION_ICON_MAP[meta.icon] ?? Wrench,
        };
      });
    return [...registryStations, ...extras];
  }, [configuredStations]);

  const userStationCode = userStation ? normalizeWorkshopStationCode(userStation.code) : "";
  const assignedStation = stations.find((station) => station.code === userStationCode);
  const stationLocked = Boolean((lockStationToUser || operatorView) && userStationCode);

  const availableStations = operatorView
    ? stations.filter((station) =>
        configuredStations.some(
          (row) => row.code === station.code && row.isActive !== false && !row.assignedUserId,
        ),
      )
    : stations;

  const activeStationCode = stationLocked
    ? assignedStation?.code || userStationCode
    : availableStations.find((station) => station.code === selectedStationCode)?.code ??
      availableStations[0]?.code;

  const activeStationMeta = getStationMeta(activeStationCode);
  const activeStation =
    stations.find((s) => s.code === activeStationCode) || {
      code: activeStationCode || "SAW",
      name: stationLabelFa(activeStationCode || "SAW"),
      shortName: stationShortFa(activeStationCode || "SAW"),
      helpFa: activeStationMeta.helpFa,
      icon: STATION_ICON_MAP[activeStationMeta.icon] ?? Layers,
    };

  const [selectedOrderId, setSelectedOrderId] = React.useState(initialOrderId ?? "");
  const [openingOrderChat, setOpeningOrderChat] = React.useState(false);
  const [orderSearch, setOrderSearch] = React.useState("");
  const [selectedMaterialIndex, setSelectedMaterialIndex] = React.useState<number | null>(null);
  const [cutPartsStatus, setCutPartsStatus] = React.useState<Record<string, { isCut: boolean }>>({});
  const [defectivePartsStatus, setDefectivePartsStatus] = React.useState<
    Record<string, PieceDefectInfo>
  >({});
  const [autoPrintMode, setAutoPrintMode] = React.useState<boolean>(true);

  const [labelModalOpen, setLabelModalOpen] = React.useState<boolean>(false);
  const [activeLabelData, setActiveLabelData] = React.useState<LabelData | null>(null);
  const [activeSheetLabels, setActiveSheetLabels] = React.useState<LabelData[]>([]);
  const [activeLabelContexts, setActiveLabelContexts] = React.useState<
    Array<{ partId: string; pieceIndex: number }>
  >([]);
  const labelRequestRef = React.useRef<string>("");
  const nextRequestId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const readLiveAuthState = () =>
    typeof (useAuthStore as any)?.getState === "function"
      ? useAuthStore.getState()
      : { user: currentUser, token: null, sessionEpoch: 0 };

  const readLiveKioskState = () =>
    typeof (useKioskOperatorStore as any)?.getState === "function"
      ? useKioskOperatorStore.getState()
      : null;

  const captureWorkshopActionSession = () => {
    const liveAuth = readLiveAuthState();
    const liveKiosk = readLiveKioskState();
    const liveIdentity = resolveWorkshopOperatorIdentity({
      user: liveAuth?.user ?? currentUser,
      kioskState: liveKiosk,
      nowMs: Date.now(),
    });
    if (liveIdentity.status !== "valid") {
      if (
        liveIdentity.status === "expired" &&
        typeof liveKiosk?.markExpired === "function"
      ) {
        liveKiosk.markExpired(liveAuth?.user?.id ?? currentUser?.id ?? null);
      }
      throw new ScanClientPreconditionError(
        liveIdentity.status === "expired"
          ? "OPERATOR_TOKEN_EXPIRED"
          : "MISSING_OPERATOR_IDENTITY",
        liveIdentity.message,
        liveIdentity.status === "expired" ? 401 : undefined,
      );
    }
    const sessionBinding = createWorkshopScanSessionBinding({
      authState: liveAuth,
      kioskState: liveKiosk,
      source: liveIdentity.source,
    });
    return {
      operatorName: liveIdentity.name,
      sessionBinding,
    };
  };

  const assertWorkshopSessionOnlineAndBound = (
    binding: WorkshopScanSessionBinding,
  ) => {
    if (
      !onlineManager.isOnline() ||
      (typeof navigator !== "undefined" && navigator.onLine === false)
    ) {
      throw new ScanClientPreconditionError(
        "SCAN_OFFLINE_UNSENT",
        SCAN_OFFLINE_UNSENT_MESSAGE,
      );
    }
    const liveAuth = readLiveAuthState();
    const liveKiosk = readLiveKioskState();
    const verification = verifyWorkshopScanSessionBinding({
      binding,
      authState: liveAuth,
      kioskState: liveKiosk,
      nowMs: Date.now(),
    });
    if (!verification.ok) {
      if (
        verification.shouldMarkExpired &&
        typeof liveKiosk?.markExpired === "function"
      ) {
        liveKiosk.markExpired(liveAuth?.user?.id ?? currentUser?.id ?? null);
      }
      throw new ScanClientPreconditionError(
        verification.code,
        verification.message,
        verification.code === "OPERATOR_TOKEN_EXPIRED" ? 401 : undefined,
      );
    }
  };

  const formatWorkshopMutationError = (err: unknown, fallback: string) => {
    if (err instanceof ScanClientPreconditionError) return err.message;
    if (
      err instanceof TypeError ||
      !onlineManager.isOnline() ||
      (typeof navigator !== "undefined" && navigator.onLine === false)
    ) {
      if (err instanceof Error && err.message && !(err instanceof TypeError)) {
        return err.message;
      }
      return SCAN_NETWORK_UNKNOWN_OUTCOME_MESSAGE;
    }
    if (err instanceof Error && err.message) return err.message;
    return fallback;
  };

  const buildScopedSessionRequestKey = (
    orderId: string,
    stationCode: string,
    binding: WorkshopScanSessionBinding,
  ) => {
    const actorScope =
      binding.source === "kiosk"
        ? `k_${binding.kioskEmployeeId ?? "none"}_${binding.kioskEpoch}`
        : `u_${binding.stationUserId ?? "none"}_${binding.authEpoch}`;
    return `kardo_ws_request_${orderId}_${stationCode}_${actorScope}`;
  };

  const [dossierModalOpen, setDossierModalOpen] = React.useState<boolean>(false);
  const [cncApprovalOpen, setCncApprovalOpen] = React.useState<boolean>(false);
  const [handoverModalOpen, setHandoverModalOpen] = React.useState<boolean>(false);
  const [moreMenuOpen, setMoreMenuOpen] = React.useState<boolean>(false);
  const [endChecklistToken, setEndChecklistToken] = React.useState<number>(0);
  const hasPendingEndChecklistRef = React.useRef<boolean>(false);

  const [scannedBarcode, setScannedBarcode] = React.useState<string>("");
  const [activeInspectedPiece, setActiveInspectedPiece] = React.useState<any | null>(null);
  const [cameraScannerOpen, setCameraScannerOpen] = React.useState<boolean>(false);
  const [isBatchTransferring, setIsBatchTransferring] = React.useState<boolean>(false);

  const [defectDialogOpen, setDefectDialogOpen] = React.useState<boolean>(false);
  const [defectReason, setDefectReason] = React.useState<string>("SAW_CHIP");
  const [defectNotes, setDefectNotes] = React.useState<string>("");
  const [defectTargetStation, setDefectTargetStation] = React.useState<string>("");

  const [incomingReviewOpen, setIncomingReviewOpen] = React.useState<boolean>(false);
  const [incomingReviewEditMode, setIncomingReviewEditMode] = React.useState<boolean>(false);
  const [incomingReviewPromptReason, setIncomingReviewPromptReason] = React.useState<
    string | undefined
  >(undefined);
  const [reviewedOrdersMap, setReviewedOrdersMap] = React.useState<
    Record<string, StationIncomingReviewState>
  >({});
  const pendingPostReviewActionRef = React.useRef<
    | { type: "MARK_PIECE"; pieceId: string }
    | { type: "START_SESSION" }
    | { type: "TRANSFER" }
    | null
  >(null);

  const [focusedOffcutSheet, setFocusedOffcutSheet] = React.useState<{
    offcutId: string;
    token: number;
  } | null>(null);
  const [consumingOffcutId, setConsumingOffcutId] = React.useState<string | null>(null);
  const cuttingMapRef = React.useRef<HTMLDivElement | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["wood-station-queue", currentUser?.id, activeStationCode, initialOrderId],
    queryFn: () => getStationQueue(activeStationCode!, initialOrderId),
    enabled: Boolean(currentUser && activeStationCode),
  });

  const ordersList = ordersQuery.data?.orders || [];
  const filteredOrders = React.useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return ordersList;
    return ordersList.filter((ord: any) => {
      const fields = [ord.code, ord.shortCode, ord.customerName, ord.projectTitle]
        .filter(Boolean)
        .map((val) => String(val).toLowerCase());
      if (fields.some((f) => f.includes(q))) return true;
      const items = Array.isArray(ord.cuttingListItems) ? ord.cuttingListItems : [];
      return items.some((it: any) =>
        [it.partName, it.barcode]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    });
  }, [ordersList, orderSearch]);

  const currentOrder =
    ordersList.find((order) => order.id === selectedOrderId || order.code === selectedOrderId) ||
    (initialOrderId && selectedOrderId === initialOrderId ? undefined : ordersList[0]);
  const isOrderPaused = Boolean(currentOrder?.isPaused);

  const route =
    currentOrder?.customRoute?.map((code) => normalizeWorkshopStationCode(code)).filter(Boolean) ?? [];
  const isFinalStation = !!activeStationCode && route.at(-1) === activeStationCode;
  const activeRouteIndex = activeStationCode ? route.indexOf(activeStationCode) : -1;
  const previousStationCode =
    activeRouteIndex > 0
      ? route[activeRouteIndex - 1]
      : route.length === 0 && activeStationCode && activeStationCode !== "SAW"
        ? "SAW"
        : null;

  const earlierStations = React.useMemo(() => {
    if (activeRouteIndex > 0) {
      return route.slice(0, activeRouteIndex).map((code) => ({
        code,
        name: stationLabelFa(code),
      }));
    }
    if (previousStationCode) {
      return [
        {
          code: previousStationCode,
          name: stationLabelFa(previousStationCode),
        },
      ];
    }
    return [];
  }, [route, activeRouteIndex, previousStationCode]);

  const previousStationName = previousStationCode ? stationLabelFa(previousStationCode) : "";
  const reviewKey =
    currentOrder && activeStationCode ? `${currentOrder.id}:${activeStationCode}` : "";

  const batchReviewQuery = useQuery({
    queryKey: ["station-batch-review", currentOrder?.id, activeStationCode],
    queryFn: () =>
      typeof getStationBatchReview === "function"
        ? getStationBatchReview(currentOrder!.id, activeStationCode!)
        : Promise.resolve({ review: null }),
    enabled: Boolean(
      currentOrder?.id &&
        activeStationCode &&
        previousStationCode &&
        activeStationCode !== "SAW",
    ),
  });
  const serverIncomingReview: StationIncomingReviewState | null =
    (currentOrder as any)?.incomingReview ?? batchReviewQuery.data?.review ?? null;
  const effectiveIncomingReview: StationIncomingReviewState | null =
    (reviewKey ? reviewedOrdersMap[reviewKey] : undefined) ?? serverIncomingReview;
  const currentReviewStatus = effectiveIncomingReview
    ? effectiveIncomingReview.rejectedPieceKeys.length > 0
      ? "REJECTED"
      : "APPROVED"
    : undefined;

  const [pendingPieces, setPendingPieces] = React.useState<PendingWorkshopPiece[]>([]);
  const [warehouseOffcuts, setWarehouseOffcuts] = React.useState<StockOffcutInput[]>([]);
  const [recomputeWithWarehouse, setRecomputeWithWarehouse] = React.useState<boolean>(false);
  const cuttingItems = currentOrder?.cuttingListItems || [];
  const sheetPlanItems = currentOrder?.sheetPlanItems || cuttingItems;

  const lockedNestingPlan = React.useMemo(
    () => extractLockedNestingPlan(currentOrder),
    [currentOrder],
  );
  const hasLockedDesignMap = Boolean(
    lockedNestingPlan &&
      ((lockedNestingPlan.result?.groups?.length ?? 0) > 0 ||
        (lockedNestingPlan.sheets?.length ?? 0) > 0 ||
        Boolean(lockedNestingPlan.sawState)),
  );
  const isLockedDesignMapActive = hasLockedDesignMap && !recomputeWithWarehouse;

  const offcutSuggestionsQuery = useQuery({
    queryKey: ["wood-offcut-suggestions", currentOrder?.id],
    queryFn: () => getOffcutSuggestions(currentOrder!.id),
    enabled: Boolean(
      currentUser &&
        activeStationCode === "SAW" &&
        currentOrder?.id &&
        typeof getOffcutSuggestions === "function",
    ),
    staleTime: 30000,
  });

  React.useEffect(() => {
    if (activeStationCode !== "SAW" || typeof window === "undefined") return;
    let cancelled = false;
    getOffcuts({ status: "AVAILABLE" })
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setWarehouseOffcuts(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeStationCode, currentOrder?.id]);

  React.useEffect(() => {
    setActiveInspectedPiece(null);
    setPendingPieces([]);
    setCutPartsStatus({});
    setDefectivePartsStatus({});
    setSelectedMaterialIndex(null);
    setLabelModalOpen(false);
    setActiveSheetLabels([]);
    setActiveLabelContexts([]);
    setDefectDialogOpen(false);
    setDossierModalOpen(false);
    setCncApprovalOpen(false);
    setIncomingReviewOpen(false);
    setIncomingReviewEditMode(false);
    setIncomingReviewPromptReason(undefined);
    pendingPostReviewActionRef.current = null;
    setHandoverModalOpen(false);
    setMoreMenuOpen(false);
    setFocusedOffcutSheet(null);
    setRecomputeWithWarehouse(false);
  }, [currentUser?.id, activeStationCode, currentOrder?.id]);

  const nestingResult = React.useMemo(() => {
    if (!cuttingItems || cuttingItems.length === 0) {
      return {
        groups: [],
        grandTotalSheets: 0,
        grandNewSheets: 0,
        grandReusedOffcuts: 0,
        grandReusedOffcutsAreaM2: 0,
        grandReusedOffcutIds: [],
        grandEstimatedSavedSheets: 0,
        grandEstimatedSavings: 0,
        grandTotalParts: 0,
        grandTotalAreaM2: 0,
        grandUsedAreaM2: 0,
        grandTotalCuts: 0,
        grandTotalCutMeters: 0,
        overallEfficiency: 0,
        totalCandidatesEvaluated: 0,
      };
    }

    if (lockedNestingPlan && !recomputeWithWarehouse) {
      const adaptedLocked = adaptLockedPlanToNestingResult(lockedNestingPlan, cuttingItems, {
        catalogItems: sheetPlanItems,
      });
      if (adaptedLocked && adaptedLocked.groups.length > 0 && adaptedLocked.grandTotalParts > 0) {
        return adaptedLocked;
      }
    }

    const rawParts: RawPartItem[] = [];

    cuttingItems.forEach((it: any, idx: number) => {
      const qty = Number(it.quantity) || 1;
      const mat = it.materialType || "MDF سفید ۱۶ میل";
      const thickness = Number(it.thicknessMm) || 16;
      const colorCode = it.colorCode ?? it.designSnapshot?.material?.colorCode ?? null;
      const matId = buildDeterministicMaterialKey(mat, thickness, colorCode);

      const grain = normalizeGrainDirection(it.grainDirection);
      const hasContinuousGrain = Boolean(it.designSnapshot?.installMeta?.continuousGrain);
      const allowRotation =
        it.allowRotation !== undefined && it.allowRotation !== null
          ? Boolean(it.allowRotation)
          : grain === "NONE" && !hasContinuousGrain;
      const cncAnalysis = analyzePieceCncRequirement(it);

      rawParts.push({
        id: it.id || `part-${idx + 1}`,
        baseId: it.id || `part-${idx + 1}`,
        name: it.partName || `قطعه ${idx + 1}`,
        width: Number(it.widthMm) || 400,
        height: Number(it.lengthMm) || 600,
        pieceIndices: it.pieceStatuses?.map((piece: { index: number }) => piece.index),
        pieceBarcodes: it.pieceBarcodes ?? undefined,
        pieceStatuses: it.pieceStatuses ?? undefined,
        count: qty,
        quantity: qty,
        thickness,
        materialId: matId,
        material: mat,
        grain,
        allowRotation,
        edges: {
          top: Boolean(edgeBand(it.edgeL1)),
          bottom: Boolean(edgeBand(it.edgeL2)),
          left: Boolean(edgeBand(it.edgeW1)),
          right: Boolean(edgeBand(it.edgeW2)),
        },
        designSnapshot: it.designSnapshot ?? null,
        customWorkflowSteps: normalizeCustomWorkflowSteps(it.customWorkflowSteps),
        isDoor: Boolean(
          it.isDoor ||
            it.designSnapshot?.category === "FRONT" ||
            it.partName?.includes("درب"),
        ),
        isCnc: cncAnalysis.requiresCnc,
        barcode: it.barcode || `ORD-${idx + 1}`,
      });
    });

    const enrichedOffcuts = warehouseOffcuts.map(enrichOffcutForNesting);

    if (lockedNestingPlan?.sawState) {
      const lockedOpts = lockedSawStateToNestingOptions(
        lockedNestingPlan.sawState,
        enrichedOffcuts,
      );
      return optimizeMultiMaterial(rawParts, {
        ...lockedOpts,
        useOffcutsFirst: recomputeWithWarehouse
          ? true
          : lockedOpts.useOffcutsFirst ?? true,
        availableOffcuts: enrichedOffcuts,
      });
    }

    return optimizeMultiMaterial(rawParts, {
      kerf: 4,
      trim: 10,
      rotationMode: "smart",
      searchMode: "balanced",
      sawMode: "panel_saw",
      useOffcutsFirst: true,
      availableOffcuts: enrichedOffcuts,
    });
  }, [cuttingItems, sheetPlanItems, warehouseOffcuts, lockedNestingPlan, recomputeWithWarehouse]);

  const defaultMaterialIndex = React.useMemo(() => {
    const withActiveParts = nestingResult.groups.findIndex((g) => (g.totalPartsCount ?? 0) > 0);
    if (withActiveParts >= 0) return withActiveParts;
    const idx = nestingResult.groups.findIndex(
      (g) => (g.sheets?.length ?? 0) > 0 || (g.totalSheetsCount ?? 0) > 0,
    );
    return idx >= 0 ? idx : 0;
  }, [nestingResult.groups]);

  const activeMaterialIndex =
    selectedMaterialIndex !== null && selectedMaterialIndex < nestingResult.groups.length
      ? selectedMaterialIndex
      : defaultMaterialIndex;

  const activeGroup = nestingResult.groups[activeMaterialIndex] || nestingResult.groups[0] || null;

  const matchedOffcutEntries = React.useMemo(
    () =>
      activeStationCode === "SAW"
        ? buildMatchedOffcutSummary(
            nestingResult,
            offcutSuggestionsQuery.data?.suggestions ?? [],
            warehouseOffcuts,
          )
        : [],
    [activeStationCode, nestingResult, offcutSuggestionsQuery.data?.suggestions, warehouseOffcuts],
  );

  const activeGroupSheets = React.useMemo(() => {
    if (!activeGroup) return [];
    if (!focusedOffcutSheet) return activeGroup.sheets;
    const idx = activeGroup.sheets.findIndex(
      (s) =>
        s.offcutId === focusedOffcutSheet.offcutId ||
        String(s.sheetNumber) === focusedOffcutSheet.offcutId,
    );
    if (idx <= 0) return activeGroup.sheets;
    const next = [...activeGroup.sheets];
    const [target] = next.splice(idx, 1);
    return [target, ...next];
  }, [activeGroup, focusedOffcutSheet]);

  const handleJumpToOffcutSheet = (
    groupIndex: number,
    _sheetIndex: number,
    offcutId: string,
  ) => {
    setSelectedMaterialIndex(groupIndex);
    setFocusedOffcutSheet((prev) => ({ offcutId, token: (prev?.token ?? 0) + 1 }));
    cuttingMapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleConsumeMatchedOffcut = async (entry: SawMatchedOffcutEntry) => {
    if (!currentOrder) return;
    setConsumingOffcutId(entry.offcutId);
    try {
      await consumeOffcut(entry.offcutId, {
        barcode: entry.barcode,
        consumedInOrderId: currentOrder.id,
        cuttingListItemId: entry.primaryCuttingListItemId,
        materialType: entry.materialType,
        colorCode: entry.colorCode ?? undefined,
        thicknessMm: entry.thicknessMm,
        lengthMm: entry.lengthMm,
        widthMm: entry.widthMm,
      });
      setWarehouseOffcuts((prev) => prev.filter((o) => o.id !== entry.offcutId));
      queryClient.invalidateQueries({
        queryKey: ["wood-offcut-suggestions", currentOrder.id],
      });
      queryClient.invalidateQueries({ queryKey: ["wood-offcuts"] });
      toast.success(
        `پرتی ${entry.barcode} برای سفارش ${toFa(currentOrder.code)} مصرف و از انبار پرتی کسر شد.`,
      );
    } catch (err: any) {
      toast.error(err?.message || "ثبت مصرف پرتی ناموفق بود.");
    } finally {
      setConsumingOffcutId(null);
    }
  };

  const stationPieces = React.useMemo(
    () =>
      cuttingItems.flatMap((item, index) => {
        const rawPart = convertToRawPart(item, index);
        const rawSteps = rawPart.customWorkflowSteps?.length
          ? rawPart.customWorkflowSteps
          : generateDefaultWorkflow(rawPart);
        const normalizedSteps = normalizeCustomWorkflowSteps(rawSteps) ?? [];
        const engineering = normalizedSteps.filter(
          (step) =>
            step.active !== false &&
            normalizeWorkshopStationCode(step.stationCode) === activeStationCode,
        );
        const snapshot = item.designSnapshot;
        const doorMeta = extractDoorPartMetadata(
          item as unknown as Record<string, unknown>,
          snapshot,
        );
        const doorSpec = buildDoorSpecDisplay(doorMeta);
        const cncAnalysis = analyzePieceCncRequirement(item);
        const fullRoute = resolvePieceRoute(route, item);
        const steps = (snapshot?.route?.steps ?? []).filter(
          (step: RouteStep) =>
            normalizeWorkshopStationCode(step.stationCode) === activeStationCode,
        );

        const copies = item.pieceStatuses?.length
          ? item.pieceStatuses
          : Array.from({ length: item.quantity }, (_, i) => ({ index: i + 1 }));
        return copies.map((copy: any) => ({
          id: `${item.id}-${copy.index}`,
          baseId: item.id,
          pieceIndex: Number(copy.index),
          snapshot,
          doorMeta,
          doorSpec,
          steps,
          engineering,
          notes: item.notes,
          grainDirection: item.grainDirection,
          allowRotation: (item as { allowRotation?: boolean | null }).allowRotation,
          name: item.partName,
          material: item.materialType,
          width: item.widthMm,
          height: item.lengthMm,
          thickness: item.thicknessMm,
          barcode: copy.pieceBarcode || resolvePieceCode(currentOrder, item, Number(copy.index)),
          status: copy.status ?? item.status ?? "PENDING",
          disposition: copy.disposition ?? (item as any).disposition ?? null,
          defectReason: copy.defectReason ?? (item as any).defectReason ?? null,
          defectNotes: copy.defectNotes ?? (item as any).defectNotes ?? null,
          completedStations: Array.isArray(copy.completedStations)
            ? copy.completedStations
            : Array.isArray(item.completedStations)
              ? item.completedStations
              : [],
          isCut: Boolean(item.isCut),
          isEdged: Boolean(item.isEdged),
          isCncDone: Boolean(item.isCncDone),
          isAssembled: Boolean(item.isAssembled),
          partKind: (item as any).partKind ?? null,
          materialRole: (item as any).materialRole ?? null,
          hasMiter45: (item as any).hasMiter45 ?? null,
          requiresCnc: Boolean((item as any).requiresCnc || cncAnalysis.requiresCnc),
          cncReasons: cncAnalysis.reasons,
          fullRoute,
          edges: {
            top: edgeBand(item.edgeL1),
            bottom: edgeBand(item.edgeL2),
            left: edgeBand(item.edgeW1),
            right: edgeBand(item.edgeW2),
          },
        }));
      }),
    [cuttingItems, activeStationCode, currentOrder, route],
  );

  const needsIncomingReview = Boolean(
    previousStationCode &&
      activeStationCode &&
      activeStationCode !== "SAW" &&
      stationPieces.length > 0 &&
      !effectiveIncomingReview,
  );

  const incomingReviewPieces = React.useMemo(() => {
    const base = stationPieces.map((p) => ({
      id: p.id,
      baseId: p.baseId,
      pieceIndex: p.pieceIndex,
      name: p.name,
      barcode: p.barcode,
      width: p.width,
      height: p.height,
      thickness: p.thickness,
      material: p.material,
      wasPreviouslyRejected: false,
    }));
    const rejectedKeys = new Set(effectiveIncomingReview?.rejectedPieceKeys ?? []);
    if (rejectedKeys.size === 0) return base;
    const seenKeys = new Set(base.map((p) => `${p.baseId}:${p.pieceIndex}`));
    for (const item of sheetPlanItems) {
      const copies = Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0
        ? item.pieceStatuses
        : Array.from({ length: item.quantity || 1 }, (_, i) => ({ index: i + 1 }));
      for (const copy of copies as any[]) {
        const pieceIndex = Number(copy.index);
        const key = `${item.id}:${pieceIndex}`;
        if (!seenKeys.has(key) && rejectedKeys.has(key)) {
          seenKeys.add(key);
          base.push({
            id: `${item.id}-${pieceIndex}`,
            baseId: item.id,
            pieceIndex,
            name: item.partName,
            barcode: copy.pieceBarcode || resolvePieceCode(currentOrder, item, pieceIndex),
            width: item.widthMm,
            height: item.lengthMm,
            thickness: item.thicknessMm,
            material: item.materialType,
            wasPreviouslyRejected: true,
          });
        }
      }
    }
    return base;
  }, [stationPieces, effectiveIncomingReview?.rejectedPieceKeys, sheetPlanItems, currentOrder]);

  const effectiveDefectivePartsStatus = React.useMemo(() => {
    const merged: Record<string, PieceDefectInfo> = {};
    for (const piece of stationPieces) {
      const local = defectivePartsStatus[piece.id];
      if (local?.isDefective) {
        merged[piece.id] = { ...local, source: "local" };
      } else if (
        isPieceStatusDefective({
          status: piece.status,
          disposition: piece.disposition,
          defectReason: piece.defectReason,
        })
      ) {
        merged[piece.id] = {
          isDefective: true,
          defectReason: piece.defectReason,
          defectNotes: piece.defectNotes,
          source: "server",
        };
      }
    }
    for (const [id, info] of Object.entries(defectivePartsStatus)) {
      if (info?.isDefective && !merged[id]) {
        merged[id] = { ...info, source: "local" };
      }
    }
    return merged;
  }, [stationPieces, defectivePartsStatus]);

  const stationPieceWorkStates = React.useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolvePieceWorkVisualState>>();
    let untouched = 0;
    let done = 0;
    let defect = 0;
    for (const piece of stationPieces) {
      const state = resolvePieceWorkVisualState({
        stationCode: activeStationCode,
        isMarkedDone: Boolean(cutPartsStatus[piece.id]?.isCut),
        localDefect: effectiveDefectivePartsStatus[piece.id],
        status: piece.status,
        disposition: piece.disposition,
        defectReason: piece.defectReason,
        completedStations: piece.completedStations,
        isCut: piece.isCut,
        isEdged: piece.isEdged,
        isCncDone: piece.isCncDone,
        isAssembled: piece.isAssembled,
      });
      map.set(piece.id, state);
      if (state === "DEFECT") defect += 1;
      else if (state === "DONE") done += 1;
      else untouched += 1;
    }
    return { map, untouched, done, defect };
  }, [stationPieces, activeStationCode, cutPartsStatus, effectiveDefectivePartsStatus]);

  const orderPaintDefaults = React.useMemo(() => {
    let defaultColorCode: string | undefined;
    let defaultCoatingType: "POLYURETHANE" | "POLYESTER" | "SEALER_CLEAR" | "STAIN" | undefined;
    for (const p of stationPieces) {
      const m = p.doorMeta;
      if (!defaultColorCode && m?.ralCode) {
        defaultColorCode =
          m.ralNameFa && m.ralNameFa !== m.ralCode
            ? `${m.ralCode} ${m.ralNameFa}`
            : m.ralCode;
      }
      if (!defaultCoatingType && m?.doorControlSpecs?.finishType === "POLYURETHANE") {
        defaultCoatingType = "POLYURETHANE";
      }
      if (defaultColorCode && defaultCoatingType) break;
    }
    if (!defaultColorCode) {
      for (const item of cuttingItems) {
        const m = extractDoorPartMetadata(
          item as unknown as Record<string, unknown>,
          item.designSnapshot,
        );
        if (m.ralCode) {
          defaultColorCode =
            m.ralNameFa && m.ralNameFa !== m.ralCode
              ? `${m.ralCode} ${m.ralNameFa}`
              : m.ralCode;
          break;
        }
      }
    }
    return { colorCode: defaultColorCode, coatingType: defaultCoatingType };
  }, [stationPieces, cuttingItems]);

  const completedPieces = stationPieces.filter((piece) => cutPartsStatus[piece.id]?.isCut);

  // پرس روکش طبیعی و تخته‌چسبانی دقیقاً به VENEER_PRESS متصل است (VACUUM صرفاً برای پرس وکیوم ممبران)
  const veneerPieces = React.useMemo(
    () => (activeStationCode === "VENEER_PRESS" ? veneerPiecesFromStation(stationPieces) : []),
    [activeStationCode, stationPieces],
  );

  const transferLock = React.useRef(false);

  const defectReturnOptions = React.useMemo(() => {
    if (!activeStationCode) return [] as Array<{ code: string; name: string }>;
    const pieceItem = activeInspectedPiece
      ? cuttingItems.find((it) => it.id === (activeInspectedPiece.baseId || activeInspectedPiece.id))
      : undefined;
    const pieceRoute =
      pieceItem || activeInspectedPiece
        ? resolvePieceRoute(
            route,
            pieceItem ?? {
              partName: activeInspectedPiece?.name,
              edges: activeInspectedPiece?.edges,
              designSnapshot: activeInspectedPiece?.snapshot,
            },
          )
        : route;
    const activeIdx = pieceRoute.indexOf(activeStationCode);
    if (activeIdx > 0) {
      return pieceRoute
        .slice(0, activeIdx)
        .reverse()
        .map((code) => ({ code, name: stationLabelFa(code) }));
    }
    const prevFromPiece =
      pieceItem || activeInspectedPiece
        ? getPreviousPieceStation(
            route,
            pieceItem ?? {
              partName: activeInspectedPiece?.name,
              edges: activeInspectedPiece?.edges,
              designSnapshot: activeInspectedPiece?.snapshot,
            },
            activeStationCode,
          )
        : null;
    if (prevFromPiece && prevFromPiece !== activeStationCode) {
      return [{ code: prevFromPiece, name: stationLabelFa(prevFromPiece) }];
    }
    return earlierStations.filter((st) => st.code !== activeStationCode).reverse();
  }, [activeStationCode, activeInspectedPiece, cuttingItems, route, earlierStations]);

  React.useEffect(() => {
    if (!defectDialogOpen) return;
    const defaultTarget = defectReturnOptions[0]?.code || "__MANAGER__";
    setDefectTargetStation(defaultTarget);
  }, [defectDialogOpen, defectReturnOptions]);

  const handoverMutation = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async (vars: {
      body: Parameters<typeof processStationHandover>[0];
      sessionBinding: WorkshopScanSessionBinding;
    }) => {
      assertWorkshopSessionOnlineAndBound(vars.sessionBinding);
      return processStationHandover(vars.body);
    },
    onSuccess: () => {
      void Promise.all(
        [
          "wood-station-queue",
          "wood-station-history",
          "production-matrix",
          "shopfloor-matrix",
          "production-orders",
          "cutting-list",
          "workshop-control-center",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
    },
  });

  const activeSessionsQuery = useQuery({
    queryKey: [
      "active-work-sessions",
      currentUser?.id,
      effectiveKioskOperator?.employeeId ?? null,
      kioskEpoch,
    ],
    queryFn: () => getActiveWorkSessions(),
    enabled: Boolean(currentUser),
    refetchInterval: 60000,
  });

  const currentWorkSession = React.useMemo(() => {
    if (!currentUser || !currentOrder) return null;
    const kioskExpectedName = effectiveKioskOperator
      ? (effectiveKioskOperator.fullName?.trim() || effectiveKioskOperator.personnelCode?.trim() || "")
      : "";
    return (
      (activeSessionsQuery.data || []).find((row) => {
        if (
          row.productionOrderId !== currentOrder.id ||
          normalizeWorkshopStationCode(row.stationCode) !== activeStationCode
        ) {
          return false;
        }
        if (effectiveKioskOperator) {
          if (row.operatorUserId && row.operatorUserId !== currentUser.id) {
            return Boolean(
              effectiveKioskOperator.linkedUserId &&
                row.operatorUserId === effectiveKioskOperator.linkedUserId,
            );
          }
          if (row.operatorName && kioskExpectedName) {
            return row.operatorName === kioskExpectedName;
          }
          return !row.operatorUserId || row.operatorUserId === currentUser.id;
        }
        return !row.operatorUserId || row.operatorUserId === currentUser.id;
      }) || null
    );
  }, [activeSessionsQuery.data, currentUser, currentOrder, activeStationCode, effectiveKioskOperator]);

  const startSessionMutation = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async (vars: {
      orderId: string;
      stationCode: string;
      operatorName: string;
      sessionBinding: WorkshopScanSessionBinding;
      requestKey: string;
    }) => {
      assertWorkshopSessionOnlineAndBound(vars.sessionBinding);
      let requestId = "";
      try {
        requestId = sessionStorage.getItem(vars.requestKey) || "";
      } catch {}
      if (!requestId) {
        requestId = nextRequestId();
        try {
          sessionStorage.setItem(vars.requestKey, requestId);
        } catch {}
      }
      return startWorkSession({
        requestId,
        productionOrderId: vars.orderId,
        stationCode: vars.stationCode,
        notes: `شروع کار ${vars.operatorName}`.trim(),
      });
    },
    onSuccess: (_data, vars) => {
      try {
        sessionStorage.removeItem(vars.requestKey);
      } catch {}
      queryClient.invalidateQueries({ queryKey: ["active-work-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["rep", "workshop"] });
      toast.success("جلسهٔ کار آغاز شد و زمان‌سنج در سرور ثبت شد.");
    },
    onError: (err: unknown) => {
      toast.error(formatWorkshopMutationError(err, "ثبت شروع جلسهٔ کار ناموفق بود."));
    },
  });

  const finishSessionMutation = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async (vars: {
      id: string;
      sessionBinding: WorkshopScanSessionBinding;
      requestKey: string;
    }) => {
      assertWorkshopSessionOnlineAndBound(vars.sessionBinding);
      return finishWorkSession(vars.id);
    },
    onSuccess: (_data, vars) => {
      if (vars.requestKey) {
        try {
          sessionStorage.removeItem(vars.requestKey);
        } catch {}
      }
      queryClient.invalidateQueries({ queryKey: ["active-work-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["rep", "workshop"] });
      toast.success("جلسهٔ کار بسته شد و دقیقه‌های کار به سفارش افزوده شد.");
    },
    onError: (err: unknown) => {
      toast.error(formatWorkshopMutationError(err, "ثبت پایان جلسهٔ کار ناموفق بود."));
    },
  });

  const labelIssueMutation = useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async (vars: {
      contexts: Array<{ partId: string; pieceIndex: number }>;
      initialRequestId: string;
      operatorName: string;
      sessionBinding: WorkshopScanSessionBinding;
    }) => {
      if (vars.contexts.length === 0) throw new Error("قطعهٔ برچسب مشخص نیست.");
      let lastResult: Awaited<ReturnType<typeof issuePartLabel>> | null = null;
      for (let i = 0; i < vars.contexts.length; i++) {
        assertWorkshopSessionOnlineAndBound(vars.sessionBinding);
        const ctx = vars.contexts[i];
        const reqId = i === 0 ? vars.initialRequestId : nextRequestId();
        lastResult = await issuePartLabel(ctx.partId, {
          requestId: reqId,
          pieceIndex: ctx.pieceIndex,
          printedBy: vars.operatorName,
        });
      }
      return lastResult!;
    },
    onSuccess: (data, vars) => {
      labelRequestRef.current = nextRequestId();
      queryClient.invalidateQueries({ queryKey: ["part-labels"] });
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      queryClient.invalidateQueries({ queryKey: ["rep", "workshop"] });
      toast.success(
        vars.contexts.length > 1
          ? `صدور ${toFa(vars.contexts.length)} برچسب ورق ثبت شد.`
          : `برچسب نسخهٔ ${toFa(data.pieceIndex)} ثبت شد (${toFa(data.piecePrintCount)} بار تاکنون).`,
      );
    },
    onError: (err: unknown) => {
      toast.error(formatWorkshopMutationError(err, "ثبت صدور برچسب ناموفق بود."));
    },
  });

  const triggerStartSession = () => {
    if (!currentOrder || !activeStationCode) {
      toast.error("سفارش یا ایستگاه مشخص نیست.");
      return;
    }
    try {
      const { operatorName, sessionBinding } = captureWorkshopActionSession();
      const requestKey = buildScopedSessionRequestKey(
        currentOrder.id,
        activeStationCode,
        sessionBinding,
      );
      startSessionMutation.mutate({
        orderId: currentOrder.id,
        stationCode: activeStationCode,
        operatorName,
        sessionBinding,
        requestKey,
      });
    } catch (err) {
      toast.error(formatWorkshopMutationError(err, "ثبت شروع جلسهٔ کار ناموفق بود."));
    }
  };

  const triggerFinishSession = (id: string) => {
    try {
      const { sessionBinding } = captureWorkshopActionSession();
      const requestKey =
        currentOrder && activeStationCode
          ? buildScopedSessionRequestKey(currentOrder.id, activeStationCode, sessionBinding)
          : "";
      finishSessionMutation.mutate({ id, sessionBinding, requestKey });
    } catch (err) {
      toast.error(formatWorkshopMutationError(err, "ثبت پایان جلسهٔ کار ناموفق بود."));
    }
  };

  const triggerLabelIssue = async () => {
    let session: ReturnType<typeof captureWorkshopActionSession>;
    try {
      session = captureWorkshopActionSession();
    } catch (err) {
      toast.error(formatWorkshopMutationError(err, "ثبت صدور برچسب ناموفق بود."));
      throw err;
    }
    return labelIssueMutation.mutateAsync({
      contexts: [...activeLabelContexts],
      initialRequestId: labelRequestRef.current || nextRequestId(),
      operatorName: session.operatorName,
      sessionBinding: session.sessionBinding,
    });
  };

  const buildOrderLabelForPlacedPart = async (part: PlacedPart) => {
    const sourceItem = cuttingItems.find((item) => item.id === (part.baseId || part.id));
    const mergedPart = sourceItem
      ? {
          ...part,
          ...sourceItem,
          pieceIndex: Number(part.pieceIndex) || 1,
          workflow: part.workflow,
          edges: part.edges,
          designSnapshot: sourceItem.designSnapshot ?? part.designSnapshot,
        }
      : part;
    return generatePartLabelData({
      part: mergedPart,
      orderName: currentOrder?.projectTitle || currentOrder?.code,
      orderCode: currentOrder?.code,
      order: currentOrder,
      workflow: part.workflow,
    });
  };

  const handleSawPartClick = async (
    part: PlacedPart,
    _sheetIdx: number,
    _partIdx: number,
    shouldPrint: boolean,
  ) => {
    if (!currentOrder) return;
    if (currentOrder.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    const currentIsCut = Boolean(cutPartsStatus[part.id]?.isCut);
    const newIsCut = !currentIsCut;

    setCutPartsStatus((prev) => ({
      ...prev,
      [part.id]: { isCut: newIsCut },
    }));
    if (newIsCut) {
      setDefectivePartsStatus((prev) => {
        if (!prev[part.id]) return prev;
        const next = { ...prev };
        delete next[part.id];
        return next;
      });
    }

    if (newIsCut) {
      toast.success(`قطعه ${part.name} برای انتقال علامت خورد.`);
      if (shouldPrint) {
        const label = await buildOrderLabelForPlacedPart(part);
        setActiveSheetLabels([]);
        setActiveLabelContexts([
          {
            partId: part.baseId || part.id,
            pieceIndex: Number(part.pieceIndex) || 1,
          },
        ]);
        labelRequestRef.current = nextRequestId();
        setActiveLabelData(label);
        setLabelModalOpen(true);
      }
    } else {
      toast.info(`علامت برش قطعه ${part.name} برداشته شد.`);
    }
  };

  const handlePrintSheetLabels = async (sheet: SheetResult) => {
    if (!currentOrder || !sheet.parts || sheet.parts.length === 0) return;
    const allLabels = await Promise.all(
      sheet.parts.map((part) => buildOrderLabelForPlacedPart(part)),
    );
    setActiveSheetLabels(allLabels);
    setActiveLabelContexts(
      sheet.parts.map((part) => ({
        partId: part.baseId || part.id,
        pieceIndex: Number(part.pieceIndex) || 1,
      })),
    );
    labelRequestRef.current = nextRequestId();
    setActiveLabelData(allLabels[0] ?? null);
    setLabelModalOpen(true);
  };

  const handlePrintStationLabels = async () => {
    if (!currentOrder || stationPieces.length === 0) {
      toast.info("قطعه‌ای برای چاپ برچسب در این ایستگاه وجود ندارد.");
      return;
    }
    const labels = await Promise.all(
      stationPieces.map((piece) => {
        const sourceItem = cuttingItems.find((item) => item.id === piece.baseId);
        const mergedPart = sourceItem
          ? {
              ...piece,
              ...sourceItem,
              pieceIndex: piece.pieceIndex,
              edges: piece.edges,
              designSnapshot: sourceItem.designSnapshot ?? piece.snapshot,
            }
          : piece;
        return generatePartLabelData({
          part: mergedPart as any,
          orderName: currentOrder.projectTitle || currentOrder.code,
          orderCode: currentOrder.code,
          order: currentOrder,
        });
      }),
    );
    setActiveSheetLabels(labels);
    setActiveLabelContexts(
      stationPieces.map((piece) => ({
        partId: piece.baseId,
        pieceIndex: piece.pieceIndex,
      })),
    );
    labelRequestRef.current = nextRequestId();
    setActiveLabelData(labels[0] ?? null);
    setLabelModalOpen(true);
  };

  const cutPartsCount = React.useMemo(
    () => Object.values(cutPartsStatus).filter((s) => s.isCut).length,
    [cutPartsStatus],
  );

  const handleBatchTransferCutParts = async () => {
    if (!currentOrder || transferLock.current) return;
    if (currentOrder.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    const cutPlacedParts: PlacedPart[] = [];
    nestingResult.groups.forEach((g) => {
      g.sheets.forEach((sh) => {
        sh.parts.forEach((p) => {
          if (cutPartsStatus[p.id]?.isCut) {
            cutPlacedParts.push(p);
          }
        });
      });
    });

    if (cutPlacedParts.length === 0) {
      toast.error("هنوز هیچ قطعه‌ای روی نقشه برش علامت نخورده است. لطفاً قطعات برش‌خورده را لمس نمایید.");
      return;
    }

    // گارد هویت قطعه: هیچ شناسه پیش‌نویس (draft-order/...) یا قطعهٔ خارج از صف واقعی SAW نباید به سرور ارسال شود
    const activeItemsById = new Map(cuttingItems.map((item) => [item.id, item]));
    const invalidParts = cutPlacedParts.filter((part) => {
      const targetPartId = String(part.baseId || part.id || "").trim();
      if (isDraftOrSyntheticPartId(targetPartId)) return true;
      const sourceItem = activeItemsById.get(targetPartId);
      if (!sourceItem) return true;
      const pieceIndex = Number(part.pieceIndex) || 1;
      if (Array.isArray(sourceItem.pieceStatuses) && sourceItem.pieceStatuses.length > 0) {
        return !sourceItem.pieceStatuses.some((ps: any) => Number(ps?.index) === pieceIndex);
      }
      return false;
    });

    if (invalidParts.length > 0) {
      toast.error(
        "شناسهٔ واقعی برخی قطعات روی نقشه با صف فعلی ایستگاه برش همخوان نیست. نقشه در حال به‌روزرسانی است؛ لطفاً دوباره تلاش کنید.",
      );
      setCutPartsStatus({});
      await queryClient.invalidateQueries({ queryKey: ["wood-station-queue"] });
      return;
    }

    const sawIndex = route.indexOf("SAW");
    const isSawLastStation = isFinalStation || (sawIndex >= 0 && sawIndex === route.length - 1);
    if (isSawLastStation) {
      await finishPacking();
      return;
    }

    transferLock.current = true;
    setIsBatchTransferring(true);
    const destinationCounts = new Map<string, number>();

    try {
      const { operatorName, sessionBinding } = captureWorkshopActionSession();
      const batchRequestPrefix = buildScopedSessionRequestKey(
        currentOrder.id,
        activeStationCode,
        sessionBinding,
      );
      for (const part of cutPlacedParts) {
        assertWorkshopSessionOnlineAndBound(sessionBinding);
        const sourceItem = cuttingItems.find(
          (item) => item.id === (part.baseId || part.id),
        );
        const routingTarget = sourceItem ?? part;
        const computedNext = getNextPieceStation(route, routingTarget, "SAW");
        const rawWorkflowNext =
          !computedNext && part.workflow && part.workflow.length > 0
            ? getNextStation(part.workflow).stationCode
            : undefined;
        const workflowNext = rawWorkflowNext
          ? normalizeWorkshopStationCode(rawWorkflowNext)
          : undefined;
        const destination =
          computedNext ??
          (workflowNext && workflowNext !== "SAW" ? workflowNext : undefined);

        if (!destination) {
          toast.info("ایستگاه بعدی در مسیر این سفارش تعریف نشده است. مسیر یا تحویل نهایی را در پروندهٔ سفارش بررسی کنید.");
          return;
        }
        destinationCounts.set(destination, (destinationCounts.get(destination) ?? 0) + 1);

        const targetPieceIdx = part.pieceIndex || 1;
        const pieceStatusEntry = Array.isArray(sourceItem?.pieceStatuses)
          ? sourceItem.pieceStatuses.find((ps: any) => Number(ps?.index) === targetPieceIdx)
          : undefined;
        const isReworkRelease = isPieceStatusDefective({
          status: pieceStatusEntry?.status ?? sourceItem?.status,
          disposition: pieceStatusEntry?.disposition ?? (sourceItem as any)?.disposition,
          defectReason: pieceStatusEntry?.defectReason ?? (sourceItem as any)?.defectReason,
        });

        await processStationHandover({
          productionOrderId: currentOrder.id,
          partId: part.baseId || part.id,
          pieceIndex: targetPieceIdx,
          fromStationCode: "SAW",
          toStationCode: destination,
          status: "ACCEPTED",
          disposition: isReworkRelease ? "REWORK_ACCEPTED" : "ACCEPTED",
          operatorName,
          requestId: `${batchRequestPrefix}_${part.baseId || part.id}_${targetPieceIdx}`,
        } as Parameters<typeof processStationHandover>[0]);
        setCutPartsStatus((prev) => ({ ...prev, [part.id]: { isCut: false } }));
      }

      const summaryParts = Array.from(destinationCounts.entries()).map(
        ([dest, count]) => `${toFa(count)} قطعه به ${stationShortFa(dest)}`,
      );
      toast.success(`${summaryParts.join("، ")} تحویل شد.`);
    } catch (err: any) {
      toast.error(formatWorkshopMutationError(err, "خطا در ارسال وضعیت برخی قطعات به سرور."));
    } finally {
      await Promise.all(
        [
          "wood-station-queue",
          "wood-station-history",
          "production-matrix",
          "shopfloor-matrix",
          "production-orders",
          "cutting-list",
          "workshop-control-center",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      transferLock.current = false;
      setIsBatchTransferring(false);
    }
  };

  const handleBarcodeSubmit = async (code: string) => {
    const parsedCode = parseScannedBarcode(code);
    if (!parsedCode) {
      toast.error("لطفاً بارکد قطعه را وارد یا اسکن کنید.");
      return;
    }

    const cleanCode = parsedCode.toUpperCase();
    const isShortSeqOnly = /^\d{1,5}$/.test(cleanCode);
    const shortSeq = isShortSeqOnly ? Number(cleanCode) : null;

    const exact = stationPieces.find(
      (piece) =>
        piece.barcode.toUpperCase() === cleanCode ||
        piece.id.toUpperCase() === cleanCode,
    );
    const matches = exact
      ? [exact]
      : stationPieces.filter((piece) => {
          if (shortPieceCode(piece.barcode) === pieceSearchCode(cleanCode)) return true;
          if (shortSeq !== null) {
            const seq = extractPieceSequence(piece.barcode);
            return seq === shortSeq;
          }
          return false;
        });

    if (matches.length > 1) {
      toast.error("این کد کوتاه چند نتیجه دارد. بارکد کامل قطعه را اسکن کنید.");
      return;
    }
    const foundPart = matches[0];

    if (foundPart) {
      setActiveInspectedPiece(foundPart);
      setScannedBarcode("");
      toast.success(`نقشه فنی قطعه ${foundPart.name} بازخوانی شد.`);
      return;
    }

    const liveUser =
      typeof (useAuthStore as any)?.getState === "function"
        ? useAuthStore.getState().user
        : currentUser;
    const kioskStoreState =
      typeof (useKioskOperatorStore as any)?.getState === "function"
        ? useKioskOperatorStore.getState()
        : null;
    const liveIdentity = resolveWorkshopOperatorIdentity({
      user: liveUser,
      kioskState: kioskStoreState,
    });
    if (liveIdentity.status !== "valid") {
      if (
        liveIdentity.status === "expired" &&
        typeof kioskStoreState?.markExpired === "function"
      ) {
        kioskStoreState.markExpired(liveUser?.id ?? null);
      }
      setActiveInspectedPiece(null);
      toast.error(liveIdentity.message);
      return;
    }

    try {
      const scanRes = await processShopFloorScan({
        barcode: parsedCode,
        stationCode: activeStationCode || "SAW",
        operatorName: liveIdentity.name,
      });

      if (scanRes?.isSuccess) {
        setScannedBarcode("");
        queryClient.invalidateQueries({ queryKey: ["wood-station-queue"] });
        queryClient.invalidateQueries({ queryKey: ["wood-station-history"] });
        toast.success(scanRes.message || "اسکن قطعه در سرور ثبت شد.");
        if (scanRes.part) {
          const scannedItem = scanRes.part;
          const resolvedPieceIndex =
            Number(scanRes?.pieceIndex ?? scannedItem?.pieceIndex ?? 1) || 1;
          const resolvedBarcode =
            scanRes?.pieceBarcode ??
            scannedItem?.pieceBarcodes?.[resolvedPieceIndex - 1] ??
            scannedItem?.pieceBarcode ??
            scannedItem?.barcode ??
            parsedCode;
          const snapshot = scannedItem.designSnapshot;
          const doorMeta = extractDoorPartMetadata(scannedItem as Record<string, unknown>, snapshot);
          const doorSpec = buildDoorSpecDisplay(doorMeta);
          const steps = (snapshot?.route?.steps ?? []).filter(
            (step: RouteStep) =>
              normalizeStationCode(step.stationCode) === activeStationCode,
          );
          setActiveInspectedPiece({
            id: `${scannedItem.id}-${resolvedPieceIndex}`,
            baseId: scannedItem.id,
            pieceIndex: resolvedPieceIndex,
            snapshot,
            doorMeta,
            doorSpec,
            steps,
            engineering: [],
            notes: scannedItem.notes,
            grainDirection: scannedItem.grainDirection,
            allowRotation: scannedItem.allowRotation,
            name: scannedItem.partName || "قطعه",
            material: scannedItem.materialType || "",
            width: scannedItem.widthMm || 0,
            height: scannedItem.lengthMm || 0,
            thickness: scannedItem.thicknessMm || 16,
            barcode: resolvedBarcode,
            edges: {
              top: edgeBand(scannedItem.edgeL1),
              bottom: edgeBand(scannedItem.edgeL2),
              left: edgeBand(scannedItem.edgeW1),
              right: edgeBand(scannedItem.edgeW2),
            },
          });
        }
      } else {
        setActiveInspectedPiece(null);
        toast.error(scanRes?.message || "این بارکد در صف این سفارش و ایستگاه پیدا نشد.");
      }
    } catch (err: any) {
      setActiveInspectedPiece(null);
      toast.error(err?.message || "این بارکد در صف این سفارش و ایستگاه پیدا نشد.");
    }
  };

  async function transferCompletedPieces(skipReviewGate = false) {
    if (transferLock.current || !currentOrder || !activeStationCode || !stationPieces.length) return;
    if (currentOrder.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    if (!skipReviewGate && needsIncomingReview) {
      pendingPostReviewActionRef.current = { type: "TRANSFER" };
      setIncomingReviewEditMode(false);
      setIncomingReviewPromptReason(
        "پیش از ارسال قطعات این سفارش، لطفاً ابتدا تأیید یا عدم تأیید قطعات ورودی از ایستگاه قبلی را مشخص کنید.",
      );
      setIncomingReviewOpen(true);
      return;
    }

    const targetPieces = completedPieces.length > 0 ? completedPieces : stationPieces;
    const plannedTransfers = targetPieces.map((piece) => {
      const sourceItem = cuttingItems.find((item) => item.id === piece.baseId);
      const destination = getNextPieceStation(
        route,
        sourceItem ?? {
          partName: piece.name,
          edges: piece.edges,
          designSnapshot: piece.snapshot,
        },
        activeStationCode,
      );
      return { piece, destination };
    });

    const validTransfers = plannedTransfers.filter(
      (entry): entry is { piece: (typeof stationPieces)[number]; destination: string } =>
        Boolean(entry.destination),
    );

    if (validTransfers.length === 0) {
      toast.info("ایستگاه بعدی در مسیر این سفارش تعریف نشده است. مسیر یا تحویل نهایی را در پروندهٔ سفارش بررسی کنید.");
      return;
    }

    transferLock.current = true;
    setIsBatchTransferring(true);
    const destinationCounts = new Map<string, number>();

    try {
      const { operatorName, sessionBinding } = captureWorkshopActionSession();
      const batchRequestPrefix = buildScopedSessionRequestKey(
        currentOrder.id,
        activeStationCode,
        sessionBinding,
      );
      for (const { piece, destination } of validTransfers) {
        assertWorkshopSessionOnlineAndBound(sessionBinding);
        const isReworkRelease = isPieceStatusDefective({
          status: piece.status,
          disposition: piece.disposition,
          defectReason: piece.defectReason,
        });
        await processStationHandover({
          productionOrderId: currentOrder.id,
          partId: piece.baseId,
          pieceIndex: piece.pieceIndex,
          fromStationCode: activeStationCode,
          toStationCode: destination,
          status: "ACCEPTED",
          disposition: isReworkRelease ? "REWORK_ACCEPTED" : "ACCEPTED",
          operatorName,
          requestId: `${batchRequestPrefix}_${piece.baseId}_${piece.pieceIndex}`,
        } as Parameters<typeof processStationHandover>[0]);
        destinationCounts.set(destination, (destinationCounts.get(destination) ?? 0) + 1);
      }
      setCutPartsStatus({});
      const summaryParts = Array.from(destinationCounts.entries()).map(
        ([dest, count]) => `${toFa(count)} قطعه به ${stationShortFa(dest)}`,
      );
      toast.success(`${summaryParts.join("، ")} تحویل شد.`);
    } catch (error: any) {
      toast.error(formatWorkshopMutationError(error, "ثبت انتقال ناموفق بود."));
    } finally {
      await Promise.all(
        [
          "wood-station-queue",
          "wood-station-history",
          "production-matrix",
          "shopfloor-matrix",
          "production-orders",
          "cutting-list",
          "workshop-control-center",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      transferLock.current = false;
      setIsBatchTransferring(false);
    }
  }

  async function finishPacking() {
    if (transferLock.current || !currentOrder || !activeStationCode || !isFinalStation) return;
    if (currentOrder.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    transferLock.current = true;
    setIsBatchTransferring(true);
    try {
      const result = await finishWorkshopPacking(
        currentOrder.id,
        activeStationCode,
        completedPieces.map((piece) => piece.id),
      );
      setPendingPieces(result.pending);
      setActiveInspectedPiece(null);
      if (result.completed) {
        toast.success(`سفارش ${toFa(currentOrder.code)} در انبار آمادهٔ تحویل ثبت شد.`);
        await Promise.all(
          [
            "wood-station-queue",
            "wood-station-history",
            "production-orders",
            "production-matrix",
            "shopfloor-matrix",
            "inventory",
          ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
        );
        setSelectedOrderId("");
      }
    } catch (err: any) {
      toast.error((err as any)?.message || "ثبت بسته‌بندی ناموفق بود.");
    } finally {
      transferLock.current = false;
      setIsBatchTransferring(false);
    }
  }

  function executeMarkStationPiece(id: string) {
    if (transferLock.current) return;
    if (currentOrder?.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    const marked = !cutPartsStatus[id]?.isCut;
    setCutPartsStatus((previous) => ({ ...previous, [id]: { isCut: marked } }));
    if (marked) {
      setDefectivePartsStatus((previous) => {
        if (!previous[id]) return previous;
        const next = { ...previous };
        delete next[id];
        return next;
      });
    }
    setActiveInspectedPiece(null);
  }

  function markStationPiece(id: string) {
    if (transferLock.current) return;
    if (currentOrder?.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    const willMarkDone = !cutPartsStatus[id]?.isCut;
    if (willMarkDone && needsIncomingReview) {
      pendingPostReviewActionRef.current = { type: "MARK_PIECE", pieceId: id };
      setIncomingReviewEditMode(false);
      setIncomingReviewPromptReason(
        "قبل از شروع کار روی اولین قطعه، لطفاً مشخص کنید آیا قطعات ورودی از ایستگاه قبلی مورد تأیید هستند یا خیر.",
      );
      setActiveInspectedPiece(null);
      setIncomingReviewOpen(true);
      return;
    }
    executeMarkStationPiece(id);
  }

  function handleSawReportDefect(part: PlacedPart) {
    if (currentOrder?.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    const matchedPiece =
      stationPieces.find((p) => p.id === part.id) ??
      stationPieces.find(
        (p) => p.baseId === (part.baseId || part.id) && p.pieceIndex === (Number(part.pieceIndex) || 1),
      );
    setActiveInspectedPiece(
      matchedPiece ?? {
        id: part.id,
        baseId: part.baseId || part.id,
        pieceIndex: Number(part.pieceIndex) || 1,
        name: part.name,
        barcode: part.barcode || part.id,
        width: part.width,
        height: part.height,
        thickness: part.thickness,
        material: part.material,
      },
    );
    setDefectDialogOpen(true);
  }

  function handleStationReportDefect(pieceOrId: string | (typeof stationPieces)[number]) {
    if (currentOrder?.isPaused) {
      toast.error("این سفارش متوقف شده است.");
      return;
    }
    const piece =
      typeof pieceOrId === "string"
        ? stationPieces.find((p) => p.id === pieceOrId)
        : pieceOrId;
    if (!piece) return;
    setActiveInspectedPiece(piece);
    setDefectDialogOpen(true);
  }

  const openReportProblemFlow = () => {
    if (previousStationCode && stationPieces.length > 0 && activeStationCode !== "SAW") {
      setIncomingReviewEditMode(false);
      setIncomingReviewPromptReason(undefined);
      setIncomingReviewOpen(true);
    } else {
      setHandoverModalOpen(true);
    }
  };

  const queueMessage =
    !currentUser || (operatorView && workstationsQuery.isPending)
      ? "در حال دریافت ایستگاه اپراتور…"
      : operatorView && workstationsQuery.isError
        ? "دریافت ایستگاه اپراتور ناموفق بود."
        : !activeStationCode
          ? "ایستگاه فعالی برای این پروفایل در تبلت تعریف نشده است."
          : ordersQuery.isError
            ? "دریافت صف ایستگاه ناموفق بود."
            : ordersQuery.isPending
              ? "در حال دریافت صف ایستگاه…"
              : !currentOrder
                ? "سفارشی در صف این ایستگاه نیست."
                : null;

  return (
    <ProdPage
      title={activeStationCode ? stationLabelFa(activeStationCode) : "ایستگاه کارگاه"}
      helper={activeStation.helpFa}
      maxWidth="wide"
      className={cn("select-none", className)}
      actions={
        <div className="flex flex-wrap items-center gap-2.5">
          {backUrl && (
            <Link href={backUrl}>
              <BigActionButton variant="secondary" size="md" className="px-3.5">
                <ChevronRight className="h-4 w-4" />
                <span>بازگشت</span>
              </BigActionButton>
            </Link>
          )}
          <StationChip code={activeStationCode} size="md" />
          <StatPill
            label="وضعیت"
            value={
              !isApiOnline
                ? "قطع ارتباط"
                : realtimeStatus === "up"
                  ? "آنلاین"
                  : realtimeStatus === "connecting"
                    ? "در حال اتصال"
                    : "بدون همگام‌سازی زنده"
            }
            tone={
              !isApiOnline
                ? "danger"
                : realtimeStatus === "up"
                  ? "success"
                  : "warning"
            }
          />
          <KioskOperatorSwitchBar
            onRequestEndShift={() => {
              if (!hasPendingEndChecklistRef.current) return false;
              setEndChecklistToken((n) => n + 1);
              return true;
            }}
          />
        </div>
      }
    >
      {/* انتخاب ایستگاه (فقط در حالت غیرقفل‌شده سرپرست / ادمین؛ همه ۱۵ ایستگاه استاندارد) */}
      {!stationLocked && (
        <ProdCard padding="sm" data-testid="station-switcher-bar">
          <div className="flex flex-wrap items-center gap-2">
            {availableStations.map((st) => {
              const Icon = st.icon;
              const isSelected = activeStationCode === st.code;
              return (
                <button
                  key={st.code}
                  type="button"
                  disabled={isBatchTransferring}
                  onClick={() => {
                    setSelectedOrderId("");
                    setActiveStationCode(st.code);
                    setActiveInspectedPiece(null);
                  }}
                  className={cn(
                    "h-11 min-h-[44px] px-3.5 rounded-[12px] border text-[13px] font-semibold transition-colors inline-flex items-center gap-2 shrink-0",
                    isSelected
                      ? "bg-[#007aff] text-white border-[#007aff]"
                      : "bg-[#f5f5f7] text-[#1d1d1f] border-black/[0.08] hover:border-[#007aff]/50 dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-white/[0.12]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{st.shortName}</span>
                </button>
              );
            })}
          </div>
        </ProdCard>
      )}

      {/* نوار تفکیکی صف کار فعال / تاریخچهٔ عبور از ایستگاه (همیشه در دسترس برای هر ایستگاه) */}
      {activeStationCode && (
        <StationShiftChecklistBar
          stationCode={activeStationCode}
          openEndRequestToken={endChecklistToken}
          endContinueLabel="پایان نوبت بدون تکمیل"
          onPendingEndChange={(hasPending) => {
            hasPendingEndChecklistRef.current = hasPending;
          }}
          onEndChecklistCompleteOrSkip={() => {
            useKioskOperatorStore.getState().clear();
            queryClient.invalidateQueries({ queryKey: ["shift-checklists-my-active"] });
            queryClient.invalidateQueries({ queryKey: ["wood-station-queue"] });
          }}
        />
      )}
      {activeStationCode && (
        <div
          data-testid="station-mode-tabs"
          className="flex flex-wrap items-center justify-between gap-2.5"
        >
          <div
            role="tablist"
            aria-label="بخش‌های ایستگاه کاری"
            className="inline-flex rounded-[12px] bg-black/[0.06] p-1 dark:bg-white/[0.09]"
          >
            <button
              type="button"
              role="tab"
              data-testid="station-tab-queue"
              aria-selected={activeTab === "queue"}
              onClick={() => setActiveTab("queue")}
              className={cn(
                "inline-flex min-h-[40px] items-center gap-2 rounded-[9px] px-4 text-[13px] font-semibold transition-all",
                activeTab === "queue"
                  ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                  : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
              )}
            >
              <ClipboardList className="h-4 w-4" />
              <span>صف کار فعال</span>
              <span className="rounded-full bg-[#007aff]/12 px-2 py-0.5 text-[11.5px] font-bold text-[#005ecb] dark:text-[#66b0ff] tabular-nums">
                {toFa(ordersList.length)}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="station-tab-history"
              aria-selected={activeTab === "history"}
              onClick={() => setActiveTab("history")}
              className={cn(
                "inline-flex min-h-[40px] items-center gap-2 rounded-[9px] px-4 text-[13px] font-semibold transition-all",
                activeTab === "history"
                  ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                  : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
              )}
            >
              <History className="h-4 w-4" />
              <span>تاریخچهٔ {activeStation.shortName}</span>
              {historySummaryByStation[activeStationCode] && (
                <span className="rounded-full bg-[#248a3d]/14 px-2 py-0.5 text-[11.5px] font-bold text-[#1d7232] dark:text-[#4cd964] tabular-nums">
                  {toFa(historySummaryByStation[activeStationCode].totalPassedPieces)} قطعه
                </span>
              )}
            </button>
          </div>

          {activeTab === "history" && (
            <span className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              گزارش سفارش‌ها و قطعات عبورکرده، اسکن‌شده و برگشتی در ایستگاه{" "}
              <strong className="text-[#1d1d1f] dark:text-white">{activeStation.name}</strong>
            </span>
          )}
        </div>
      )}

      {activeTab === "history" && activeStationCode ? (
        <div className="space-y-4">
          <StationHistoryPanel
            stationCode={activeStationCode}
            stationName={activeStation.name}
            onSummaryChange={(nextSummary) => {
              setHistorySummaryByStation((prev) => {
                const curr = prev[activeStationCode];
                if (
                  curr &&
                  curr.totalOrders === nextSummary.totalOrders &&
                  curr.totalPassedPieces === nextSummary.totalPassedPieces &&
                  curr.defectEventsCount === nextSummary.defectEventsCount
                ) {
                  return prev;
                }
                return { ...prev, [activeStationCode]: nextSummary };
              });
            }}
          />
          <StationMemoryPanel
            defaultStationCode={activeStationCode}
            availableUsers={availablePanelUsers}
          />
          <DefectDossierPanel
            defaultDiscoveryStationCode={activeStationCode}
            availableUsers={availablePanelUsers}
            availableOrders={ordersList.map((o: any) => ({
              id: o.id,
              code: o.code,
              customerName: o.customerName,
              projectTitle: o.projectTitle,
            }))}
          />
        </div>
      ) : (operatorView && workstationsQuery.isError) || ordersQuery.isError ? (
        (() => {
          const queueErr = (operatorView && workstationsQuery.isError
            ? workstationsQuery.error
            : ordersQuery.error) as unknown;
          const isForbidden =
            queueErr instanceof ApiException && queueErr.status === 403;
          const errMessage = isForbidden
            ? queueErr.message || "دسترسی به صف این ایستگاه مجاز نیست."
            : queueErr instanceof ApiException && queueErr.message
              ? `دریافت صف ایستگاه ناموفق بود: ${queueErr.message}`
              : operatorView && workstationsQuery.isError
                ? "دریافت ایستگاه اپراتور ناموفق بود."
                : "دریافت صف ایستگاه ناموفق بود.";
          return (
            <div
              role="alert"
              className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center space-y-3"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
                {isForbidden
                  ? "عدم دسترسی به ایستگاه"
                  : "خطا در ارتباط با سرور کارگاه"}
              </p>
              <p className="text-xs text-muted-foreground">{errMessage}</p>
              <div className="flex justify-center pt-1">
                <BigActionButton
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    if (operatorView && workstationsQuery.isError) {
                      void workstationsQuery.refetch();
                    } else {
                      void ordersQuery.refetch();
                    }
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>تلاش مجدد</span>
                </BigActionButton>
              </div>
            </div>
          );
        })()
      ) : queueMessage || !currentOrder ? (
        <div role="status">
          <ProdEmptyState
            title={queueMessage || "سفارشی در صف این ایستگاه نیست."}
            description="هنگامی که سفارشی به این ایستگاه ارسال شود، کارت سفارش در اینجا نمایش داده می‌شود."
            action={
              activeStationCode && !ordersQuery.isPending ? (
                <BigActionButton
                  variant="secondary"
                  size="md"
                  onClick={() => setActiveTab("history")}
                >
                  <History className="h-4 w-4 text-[#007aff]" />
                  <span>مشاهده تاریخچه عبور از {activeStation.shortName}</span>
                </BigActionButton>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          {/* انتخاب سفارش با کارت‌های لمسی بزرگ و جستجوی سریع */}
          <ProdSection
            title="انتخاب سفارش فعال"
            helper="روی کارت سفارش بزنید تا نقشه و قطعات همان سفارش باز شود."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <StatPill label="ردیف‌ها" value={toFa(cuttingItems.length)} />
                <StatPill
                  label={`سهم ${activeStation.shortName}`}
                  value={`${toFa(stationPieces.length)} قطعه`}
                  tone="primary"
                />
                {currentOrder?.id && (
                  <BigActionButton
                    variant="secondary"
                    size="md"
                    data-testid="station-order-chat-btn"
                    disabled={openingOrderChat}
                    onClick={async () => {
                      if (!currentOrder?.id || openingOrderChat) return;
                      if (typeof openOrderProjectChatGroup !== "function") {
                        window.location.assign("/admin/chat");
                        return;
                      }
                      setOpeningOrderChat(true);
                      try {
                        const group = await openOrderProjectChatGroup(currentOrder.id);
                        window.location.assign(
                          `/admin/chat?channel=${encodeURIComponent(group.channelId)}`,
                        );
                      } catch (err: any) {
                        toast.error(
                          err?.message || "امکان بازکردن گروه گفتگوی این سفارش وجود ندارد.",
                        );
                      } finally {
                        setOpeningOrderChat(false);
                      }
                    }}
                  >
                    <MessageSquare className="h-4 w-4 text-[#007aff]" />
                    <span>{openingOrderChat ? "در حال بازکردن گفتگو…" : "گفتگوی سفارش"}</span>
                  </BigActionButton>
                )}
                {currentWorkSession ? (
                  <BigActionButton
                    variant="secondary"
                    size="md"
                    disabled={isOrderPaused || finishSessionMutation.isPending}
                    onClick={() => triggerFinishSession(currentWorkSession.id)}
                  >
                    <Clock className="h-4 w-4 text-[#248a3d]" />
                    <span>
                      {finishSessionMutation.isPending
                        ? "در حال بستن…"
                        : `پایان جلسه (${new Date(currentWorkSession.startedAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })})`}
                    </span>
                  </BigActionButton>
                ) : (
                  <BigActionButton
                    variant="secondary"
                    size="md"
                    disabled={isOrderPaused || startSessionMutation.isPending}
                    onClick={() => {
                      if (needsIncomingReview) {
                        pendingPostReviewActionRef.current = { type: "START_SESSION" };
                        setIncomingReviewEditMode(false);
                        setIncomingReviewPromptReason(
                          "قبل از شروع کار روی این سفارش، لطفاً وضعیت تأیید قطعات ورودی از ایستگاه قبلی را مشخص کنید.",
                        );
                        setIncomingReviewOpen(true);
                        return;
                      }
                      triggerStartSession();
                    }}
                  >
                    <Play className="h-4 w-4 text-[#007aff]" />
                    <span>
                      {startSessionMutation.isPending ? "در حال ثبت…" : "شروع ثبت زمان کار"}
                    </span>
                  </BigActionButton>
                )}
              </div>
            }
          >
            <div className="space-y-3">
              <div className="relative">
                <Search className="h-4 w-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6e6e73]" />
                <Input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="جستجوی سریع سفارش (کد سفارش، نام مشتری، پروژه یا بارکد)..."
                  className="h-11 min-h-[44px] pr-10 rounded-[12px] border-black/[0.12] bg-[#f5f5f7] text-[13px] dark:border-white/[0.14] dark:bg-[#2c2c2e]"
                />
              </div>

              {filteredOrders.length === 0 ? (
                <p className="py-4 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  سفارشی مطابق با جستجو پیدا نشد.
                </p>
              ) : (
                <div
                  data-testid="order-cards-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto"
                >
                  {filteredOrders.map((ord: any) => {
                    const isSelected = currentOrder.id === ord.id;
                    const totalCount = countOrderPieces(ord);
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        disabled={isBatchTransferring}
                        onClick={() => {
                          setSelectedOrderId(ord.id);
                          setSelectedMaterialIndex(null);
                          setActiveInspectedPiece(null);
                        }}
                        className={cn(
                          "min-h-[56px] w-full rounded-[12px] border p-3 text-right transition-colors flex flex-col justify-between gap-2",
                          isSelected
                            ? "border-[#007aff] bg-[#007aff]/[0.08] dark:bg-[#007aff]/[0.16]"
                            : "border-black/[0.08] bg-[#f5f5f7]/70 hover:border-[#007aff]/50 dark:border-white/[0.12] dark:bg-[#2c2c2e]/70",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                            {isSelected && <Check className="h-4 w-4 text-[#007aff] shrink-0" />}
                            <span>{toFa(ord.shortCode || ord.code)}</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            {ord.isPaused && (
                              <span className="rounded-[8px] border border-[#d70015]/30 bg-[#d70015]/10 px-2 py-0.5 text-[12px] font-semibold text-[#b80012] dark:text-[#ff6961]">
                                متوقف‌شده
                              </span>
                            )}
                            <StationChip
                              code={ord.currentStage || activeStationCode}
                              short
                              size="sm"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          <span className="truncate">
                            {ord.customerName || "عمومی"}
                            {ord.projectTitle ? ` · ${ord.projectTitle}` : ""}
                          </span>
                          <span className="shrink-0 rounded-[8px] border border-black/[0.08] bg-white px-2 py-0.5 font-semibold text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-white">
                            {toFa(totalCount)} قطعه
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </ProdSection>

          {isOrderPaused && (
            <div
              role="alert"
              data-testid="paused-order-banner"
              className="rounded-[12px] border border-[#d70015]/30 bg-[#d70015]/10 px-4 py-3 text-[13px] font-semibold text-[#b80012] dark:border-[#d70015]/40 dark:bg-[#d70015]/15 dark:text-[#ff6961] flex items-center gap-2.5"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 text-[#d70015] dark:text-[#ff6961]" />
              <span>
                این سفارش متوقف شده است
                {currentOrder?.pauseReason ? ` (${currentOrder.pauseReason})` : ""}
                {" — "}تا زمان فعال‌سازی مجدد، ثبت عملیات، تکمیل و انتقال قطعات غیرفعال است.
              </span>
            </div>
          )}

          {/* بدنه اصلی: ۱. ایستگاه برش ورق‌محور   ۲. سایر ایستگاه‌ها اسکن‌محور */}
          {activeStationCode === "SAW" ? (
            <div className="space-y-4">
              <SawOffcutAlertBanner
                entries={matchedOffcutEntries}
                consumingId={consumingOffcutId}
                onJumpToOffcutSheet={handleJumpToOffcutSheet}
                onConsumeOffcut={handleConsumeMatchedOffcut}
              />

              {nestingResult.groups.length > 1 && (
                <ProdCard padding="sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] px-1">
                      انتخاب جنس ورق:
                    </span>
                    {nestingResult.groups.map((group, gIdx) => (
                      <button
                        key={group.groupKey}
                        type="button"
                        onClick={() => setSelectedMaterialIndex(gIdx)}
                        className={cn(
                          "h-11 min-h-[44px] px-3.5 rounded-[12px] border text-[13px] font-semibold transition-colors inline-flex items-center gap-2",
                          activeMaterialIndex === gIdx
                            ? "bg-[#007aff] text-white border-[#007aff]"
                            : "bg-[#f5f5f7] text-[#1d1d1f] border-black/[0.08] hover:border-[#007aff]/50 dark:bg-[#2c2c2e] dark:text-white dark:border-white/[0.12]",
                        )}
                      >
                        <span>{group.materialName}</span>
                        <span className="rounded-[8px] bg-black/[0.08] px-2 py-0.5 text-[12px]">
                          {toFa(group.totalSheetsCount)} ورق
                        </span>
                      </button>
                    ))}
                  </div>
                </ProdCard>
              )}

              {/* نوار اقدام اصلی ایستگاه برش: یک دکمه اصلی بزرگ + حداکثر ۲ اقدام فرعی + منوی بیشتر */}
              <ProdCard>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                        پیشرفت برش: {toFa(cutPartsCount)} از {toFa(nestingResult.grandTotalParts)} قطعه
                      </span>
                      {isLockedDesignMapActive ? (
                        <span
                          data-testid="saw-locked-map-badge"
                          className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#007aff]/25 bg-[#007aff]/10 px-2.5 py-1 text-[12px] font-semibold text-[#005ecb] dark:text-[#66b0ff]"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>نقشه قفل‌شده از مرحله طراحی</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-black/[0.08] bg-[#f5f5f7] px-2.5 py-1 text-[12px] font-medium text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                          <Sparkles className="h-3.5 w-3.5 text-[#007aff]" />
                          <span>پردازش هوشمند کاردو</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatPill
                        label="کل ورق‌ها"
                        value={`${toFa(nestingResult.grandTotalSheets)} ورق`}
                        tone="primary"
                      />
                      <StatPill
                        label="راندمان"
                        value={`${toFa(nestingResult.overallEfficiency)}٪`}
                        tone="success"
                      />
                      {nestingResult.grandReusedOffcuts > 0 && (
                        <span className="inline-flex items-center gap-1.5 rounded-[12px] border border-[#b25000]/25 bg-[#b25000]/10 px-3 py-1.5 text-[13px] font-semibold text-[#9c4500] dark:text-[#ffb340]">
                          <Recycle className="h-4 w-4" />
                          <span>{toFa(nestingResult.grandReusedOffcuts)} پرتی انبار</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 relative">
                    <BigActionButton
                      variant="success"
                      size="lg"
                      onClick={isFinalStation ? finishPacking : handleBatchTransferCutParts}
                      disabled={isOrderPaused || (!isFinalStation && cutPartsCount === 0) || isBatchTransferring}
                    >
                      {isBatchTransferring ? (
                        <>
                          <RotateCcw className="h-5 w-5 animate-spin" />
                          <span>در حال انتقال قطعات...</span>
                        </>
                      ) : (
                        <>
                          <ArrowRight className="h-5 w-5 rotate-180" />
                          <span>
                            {isFinalStation
                              ? "تأیید مرحله پایانی، تکمیل سفارش و رفتن به سفارش بعدی"
                              : "انتقال قطعات به ایستگاه‌های بعدی"}
                          </span>
                        </>
                      )}
                    </BigActionButton>

                    <BigActionButton
                      variant="secondary"
                      size="md"
                      disabled={!activeGroupSheets[0]?.parts?.length}
                      onClick={() => {
                        if (activeGroupSheets[0]) void handlePrintSheetLabels(activeGroupSheets[0]);
                      }}
                    >
                      <Printer className="h-4 w-4" />
                      <span>چاپ برچسب ۵۰×۵۰</span>
                    </BigActionButton>

                    <BigActionButton
                      variant="secondary"
                      size="md"
                      disabled={isOrderPaused}
                      onClick={() => setHandoverModalOpen(true)}
                    >
                      <AlertTriangle className="h-4 w-4 text-[#b25000]" />
                      <span>ثبت مشکل / توقف</span>
                    </BigActionButton>

                    <div className="relative">
                      <BigActionButton
                        variant="secondary"
                        size="md"
                        aria-expanded={moreMenuOpen}
                        onClick={() => setMoreMenuOpen((prev) => !prev)}
                        className="px-3"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        <span>بیشتر</span>
                      </BigActionButton>
                      {moreMenuOpen && (
                        <div className="absolute left-0 top-12 z-20 min-w-[230px] rounded-[12px] border border-black/[0.1] bg-white p-1.5 shadow-lg dark:border-white/[0.14] dark:bg-[#2c2c2e]">
                          {nestingResult.grandTotalSheets > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setMoreMenuOpen(false);
                                  const html = build2DCuttingReportHtml(nestingResult, {
                                    orderName:
                                      currentOrder?.projectTitle ||
                                      currentOrder?.product?.name ||
                                      "سفارش برش",
                                    orderCode: currentOrder?.code,
                                    colorMode: "color",
                                  });
                                  openPrintableCuttingReport(html);
                                }}
                                className="w-full min-h-[44px] px-3 rounded-[10px] text-right text-[13px] font-medium hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] flex items-center gap-2"
                              >
                                <Printer className="h-4 w-4" />
                                <span>چاپ / پی‌دی‌اف نقشه برش</span>
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  setMoreMenuOpen(false);
                                  const res = await buildAllSheetsCombinedDxf(nestingResult);
                                  triggerTextDownload(res.filename, res.content);
                                  toast.success("فایل نقشه برش دانلود شد.");
                                }}
                                className="w-full min-h-[44px] px-3 rounded-[10px] text-right text-[13px] font-medium hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] flex items-center gap-2"
                              >
                                <Layers className="h-4 w-4" />
                                <span>خروجی نقشه سی‌ان‌سی</span>
                              </button>
                            </>
                          )}
                          {hasLockedDesignMap && (
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setRecomputeWithWarehouse((prev) => !prev);
                              }}
                              className="w-full min-h-[44px] px-3 rounded-[10px] text-right text-[13px] font-medium hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] flex items-center gap-2"
                            >
                              <RotateCcw className="h-4 w-4" />
                              <span>
                                {recomputeWithWarehouse
                                  ? "بازگشت به نقشه قفل‌شده"
                                  : "بازمحاسبه با انبار"}
                              </span>
                            </button>
                          )}
                          {!operatorView && (
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setDossierModalOpen(true);
                              }}
                              className="w-full min-h-[44px] px-3 rounded-[10px] text-right text-[13px] font-medium hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] flex items-center gap-2"
                            >
                              <FileText className="h-4 w-4" />
                              <span>شناسنامه ساخت و نقشه خوشه‌ای</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </ProdCard>

              <div ref={cuttingMapRef}>
                {activeGroup ? (
                  <TabbedSheetsView
                    key={`${activeGroup.groupKey}-${focusedOffcutSheet?.token ?? 0}`}
                    sheets={activeGroupSheets}
                    materialName={activeGroup.materialName}
                    cutPartsStatus={cutPartsStatus}
                    defectivePartsStatus={effectiveDefectivePartsStatus}
                    workStatusColorMode
                    autoPrintEnabled={autoPrintMode}
                    onToggleAutoPrint={setAutoPrintMode}
                    onPartClick={handleSawPartClick}
                    onReportPartDefect={handleSawReportDefect}
                    onPrintSheetLabels={handlePrintSheetLabels}
                    onSaveOffcut={async (offcut) => {
                      const lengthMm = Math.max(offcut.width, offcut.height);
                      const widthMm = Math.min(offcut.width, offcut.height);
                      try {
                        const saved = await createOffcut({
                          materialType: offcut.materialName || activeGroup.materialName,
                          lengthMm,
                          widthMm,
                          thicknessMm: activeGroup.sheets[0]?.parts[0]?.thickness ?? 16,
                          sourceOrderId: currentOrder?.id,
                        });
                        setWarehouseOffcuts((prev) => [saved, ...prev]);
                        toast.success(
                          `قطعه پرتی ${lengthMm}×${widthMm} mm با بارکد ${saved.barcode} در انبار ثبت شد.`,
                        );
                      } catch {
                        toast.success(
                          `قطعه پرتی با ابعاد ${offcut.width}×${offcut.height} mm برای ثبت در انبار ضایعات آماده شد.`,
                        );
                      }
                    }}
                  />
                ) : (
                  <ProdEmptyState
                    title="هیچ قطعه‌ای برای چیدمان برش یافت نشد."
                    description="لیست برش این سفارش در حال حاضر خالی است."
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* کادر اسکن بارکد قطعه */}
              <ProdCard>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="h-11 w-11 rounded-[12px] bg-[#007aff]/10 text-[#007aff] flex items-center justify-center shrink-0">
                        <Barcode className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                          اسکن بارکد لیبل ۵۰×۵۰ در {activeStation.name}
                        </h3>
                        <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          بارکد روی قطعه را اسکن کنید یا شماره قطعه را بنویسید تا نقشه باز شود.
                        </p>
                      </div>
                    </div>
                    <StatPill
                      label="سهم ایستگاه"
                      value={`${toFa(stationPieces.length)} قطعه`}
                      tone="primary"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="h-4 w-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6e6e73]" />
                      <Input
                        value={scannedBarcode}
                        onChange={(e) => setScannedBarcode(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleBarcodeSubmit(scannedBarcode);
                        }}
                        placeholder="بارکد لیبل را اسکن کنید (مثلاً CUT-0da0cb405aa442318cd11966b0646969-2)..."
                        className="pr-10 h-12 min-h-[48px] text-[13px] rounded-[12px] bg-[#f5f5f7] border-black/[0.12] font-mono dark:bg-[#2c2c2e] dark:border-white/[0.14]"
                        autoFocus
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <BigActionButton
                        variant="secondary"
                        size="lg"
                        onClick={() => setCameraScannerOpen(true)}
                      >
                        <Camera className="h-4 w-4" />
                        <span>اسکن با دوربین</span>
                      </BigActionButton>
                      <BigActionButton
                        variant="primary"
                        size="lg"
                        onClick={() => handleBarcodeSubmit(scannedBarcode)}
                      >
                        <Search className="h-4 w-4" />
                        <span>بازخوانی</span>
                      </BigActionButton>
                    </div>
                  </div>
                </div>
              </ProdCard>

              {/* پنل تخصصی وکیوم ممبران (صرفاً برای VACUUM) */}
              {activeStationCode === "VACUUM" && (
                <StationVeneerConsumptionPanel
                  orderId={currentOrder.id}
                  orderCode={currentOrder.code}
                  partsCount={stationPieces.length}
                  operatorName={currentUser?.fullName || activeStation.name}
                />
              )}

              {/* نقشه چیدمان بستر پرس روکش طبیعی (صرفاً برای VENEER_PRESS) */}
              {activeStationCode === "VENEER_PRESS" && veneerPieces.length > 0 && (
                <VeneerPressWorkspace
                  key={currentOrder.id}
                  pieces={veneerPieces}
                  orderName={currentOrder.projectTitle || currentOrder.code}
                />
              )}

              {/* پنل توزین و بچ رنگ (صرفاً برای PAINT) */}
              {activeStationCode === "PAINT" && (
                <StationPaintBatchPanel
                  orderId={currentOrder.id}
                  orderCode={currentOrder.code}
                  operatorName={currentUser?.fullName || activeStation.name}
                  defaultColorCode={orderPaintDefaults.colorCode}
                  defaultCoatingType={orderPaintDefaults.coatingType}
                  estimatedAreaSqM={Math.max(
                    1,
                    Number(
                      stationPieces
                        .reduce(
                          (sum, piece) =>
                            sum + ((piece.width || 0) * (piece.height || 0) * 2) / 1_000_000,
                          0,
                        )
                        .toFixed(2),
                    ),
                  )}
                />
              )}

              {/* نوار اقدام اصلی ایستگاه: یک دکمه اصلی بزرگ + حداکثر ۲ اقدام فرعی + منوی بیشتر */}
              <ProdCard>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <StationChip code={activeStationCode} size="md" />
                    <StatPill
                      label="تکمیل‌شده"
                      value={`${toFa(completedPieces.length)} از ${toFa(stationPieces.length)}`}
                      tone={
                        stationPieces.length > 0 && completedPieces.length === stationPieces.length
                          ? "success"
                          : "neutral"
                      }
                    />
                    {currentReviewStatus === "APPROVED" && (
                      <StatPill label="ورودی" value="تأییدشده" tone="success" />
                    )}
                    {currentReviewStatus === "REJECTED" && (
                      <StatPill label="ورودی" value="ارجاع بخشی" tone="warning" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 relative">
                    <BigActionButton
                      variant="success"
                      size="lg"
                      disabled={isOrderPaused || isBatchTransferring || (!isFinalStation && stationPieces.length === 0)}
                      onClick={() => (isFinalStation ? finishPacking() : transferCompletedPieces())}
                    >
                      {isBatchTransferring ? (
                        <>
                          <RotateCcw className="h-5 w-5 animate-spin" />
                          <span>در حال ثبت…</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-5 w-5" />
                          <span>
                            {isFinalStation
                              ? activeStationCode === "QC_PACK"
                                ? "تأیید کنترل کیفیت، بسته‌بندی و تکمیل سفارش"
                                : activeStationCode === "LOAD"
                                  ? "تأیید بارگیری و تکمیل سفارش"
                                  : "تأیید مرحله پایانی، تکمیل سفارش و رفتن به سفارش بعدی"
                              : completedPieces.length > 0 &&
                                  completedPieces.length < stationPieces.length
                                ? `ارسال ${toFa(completedPieces.length)} قطعه تکمیل‌شده به ایستگاه بعدی`
                                : `تکمیل و ارسال ${toFa(stationPieces.length)} قطعه به ایستگاه بعدی`}
                          </span>
                        </>
                      )}
                    </BigActionButton>

                    <BigActionButton
                      variant="secondary"
                      size="md"
                      disabled={isOrderPaused}
                      onClick={openReportProblemFlow}
                    >
                      <AlertTriangle className="h-4 w-4 text-[#b25000]" />
                      <span>ثبت مشکل / توقف</span>
                    </BigActionButton>

                    <BigActionButton
                      variant="secondary"
                      size="md"
                      disabled={stationPieces.length === 0}
                      onClick={handlePrintStationLabels}
                    >
                      <Printer className="h-4 w-4" />
                      <span>چاپ برچسب ۵۰×۵۰</span>
                    </BigActionButton>

                    <div className="relative">
                      <BigActionButton
                        variant="secondary"
                        size="md"
                        aria-expanded={moreMenuOpen}
                        onClick={() => setMoreMenuOpen((prev) => !prev)}
                        className="px-3"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        <span>بیشتر</span>
                      </BigActionButton>
                      {moreMenuOpen && (
                        <div className="absolute left-0 top-12 z-20 min-w-[230px] rounded-[12px] border border-black/[0.1] bg-white p-1.5 shadow-lg dark:border-white/[0.14] dark:bg-[#2c2c2e]">
                          <button
                            type="button"
                            disabled={isOrderPaused}
                            onClick={() => {
                              setMoreMenuOpen(false);
                              setHandoverModalOpen(true);
                            }}
                            className="w-full min-h-[44px] px-3 rounded-[10px] text-right text-[13px] font-medium hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <ArrowRight className="h-4 w-4 rotate-180" />
                            <span>تحویل و انتخاب ایستگاه دستی</span>
                          </button>
                          {previousStationCode && stationPieces.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setIncomingReviewEditMode(false);
                                setIncomingReviewPromptReason(undefined);
                                setIncomingReviewOpen(true);
                              }}
                              className="w-full min-h-[44px] px-3 rounded-[10px] text-right text-[13px] font-medium hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] flex items-center gap-2"
                            >
                              <ShieldCheck className="h-4 w-4 text-[#007aff]" />
                              <span>
                                {effectiveIncomingReview
                                  ? `نتیجه بررسی ورودی از ${previousStationName}`
                                  : `بررسی ورودی از ${previousStationName}`}
                              </span>
                            </button>
                          )}
                          {!operatorView && (
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setDossierModalOpen(true);
                              }}
                              className="w-full min-h-[44px] px-3 rounded-[10px] text-right text-[13px] font-medium hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] flex items-center gap-2"
                            >
                              <FileText className="h-4 w-4" />
                              <span>شناسنامه ساخت و نقشه خوشه‌ای</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </ProdCard>

              {/* نوار وضعیت تأیید / ویرایش قطعات ورودی از ایستگاه قبل */}
              {previousStationCode && activeStationCode !== "SAW" && stationPieces.length > 0 && (
                <ProdCard padding="sm" data-testid="station-incoming-review-banner">
                  {effectiveIncomingReview ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <Lock className="h-4 w-4 text-[#248a3d] shrink-0" />
                        <span className="font-semibold text-[#1d1d1f] dark:text-white">
                          بررسی ورودی از {previousStationName} ثبت شده است
                        </span>
                        <span className="rounded-full bg-[#248a3d]/12 px-2.5 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                          تأیید:{" "}
                          {effectiveIncomingReview.action === "APPROVE_ALL"
                            ? toFa(effectiveIncomingReview.totalPiecesAtReview || stationPieces.length)
                            : toFa(effectiveIncomingReview.approvedPieceKeys.length)}
                        </span>
                        {effectiveIncomingReview.rejectedPieceKeys.length > 0 && (
                          <span className="rounded-full bg-[#d70015]/12 px-2.5 py-0.5 text-[12px] font-semibold text-[#b80012] dark:text-[#ff6961]">
                            ارجاع: {toFa(effectiveIncomingReview.rejectedPieceKeys.length)}
                          </span>
                        )}
                        {effectiveIncomingReview.isEdited && (
                          <span className="rounded-full bg-[#007aff]/12 px-2.5 py-0.5 text-[12px] font-semibold text-[#005ecb] dark:text-[#66b0ff]">
                            ویرایش‌شده
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <BigActionButton
                          variant="secondary"
                          size="md"
                          onClick={() => {
                            setIncomingReviewEditMode(false);
                            setIncomingReviewPromptReason(undefined);
                            setIncomingReviewOpen(true);
                          }}
                        >
                          <span>مشاهده جزئیات</span>
                        </BigActionButton>
                        <BigActionButton
                          variant="primary"
                          size="md"
                          onClick={() => {
                            setIncomingReviewEditMode(true);
                            setIncomingReviewPromptReason(undefined);
                            setIncomingReviewOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                          <span>ویرایش بررسی ورودی</span>
                        </BigActionButton>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-[13px]">
                        <AlertTriangle className="h-4 w-4 text-[#b25000] shrink-0" />
                        <span className="font-semibold text-[#1d1d1f] dark:text-white">
                          ورودی از {previousStationName} هنوز بررسی نشده است ({toFa(stationPieces.length)} قطعه)
                        </span>
                        <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          با شروع کار روی اولین قطعه نیز این سؤال پرسیده می‌شود.
                        </span>
                      </div>
                      <BigActionButton
                        variant="primary"
                        size="md"
                        onClick={() => {
                          setIncomingReviewEditMode(false);
                          setIncomingReviewPromptReason(undefined);
                          setIncomingReviewOpen(true);
                        }}
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>بررسی و تأیید قطعات ورودی</span>
                      </BigActionButton>
                    </div>
                  )}
                </ProdCard>
              )}

              {/* فهرست قطعات این ایستگاه */}
              <ProdSection
                title={`قطعات ${activeStation.name} (${toFa(stationPieces.length)} قطعه)`}
                helper="برای دیدن نقشه و دستور کار، روی قطعه بزنید و در پایان گزینه «انجام شد» را انتخاب کنید."
              >
                {activeStationCode === "CNC" ? (
                  <CncSheetQueue
                    pieces={stationPieces}
                    completed={cutPartsStatus}
                    defective={effectiveDefectivePartsStatus}
                    inspect={(id) =>
                      setActiveInspectedPiece(stationPieces.find((piece) => piece.id === id))
                    }
                    onToggleDone={markStationPiece}
                    onReportDefect={handleStationReportDefect}
                    disabled={isOrderPaused || isBatchTransferring}
                    cncPendingApprovalCount={currentOrder?.cncPendingApprovalCount ?? 0}
                    onOpenCncApproval={() => setCncApprovalOpen(true)}
                    orderCode={currentOrder?.code}
                    orderTitle={currentOrder?.projectTitle}
                    customerName={currentOrder?.customerName}
                    totalOrderPieces={currentOrder?.totalOrderPieces}
                    orderRoute={route}
                  />
                ) : stationPieces.length === 0 ? (
                  <ProdEmptyState
                    title="قطعه‌ای برای این ایستگاه ثبت نشده است."
                    description="در این سفارش قطعه‌ای که نیاز به عملیات این ایستگاه داشته باشد وجود ندارد."
                  />
                ) : (
                  <StationVisualTableWorkspace
                    stationCode={activeStationCode}
                    stationName={activeStation.name}
                    pieces={stationPieces}
                    workStateById={stationPieceWorkStates.map}
                    counts={{
                      untouched: stationPieceWorkStates.untouched,
                      done: stationPieceWorkStates.done,
                      defect: stationPieceWorkStates.defect,
                    }}
                    defective={effectiveDefectivePartsStatus}
                    disabled={isOrderPaused || isBatchTransferring}
                    onInspect={(piece) => setActiveInspectedPiece(piece)}
                    onToggleDone={markStationPiece}
                    onReportDefect={handleStationReportDefect}
                  />
                )}
              </ProdSection>
            </div>
          )}

          {isFinalStation && pendingPieces.length > 0 && (
            <ProdCard>
              <div role="alert" className="space-y-2">
                <strong className="text-[14px] text-[#b25000]">قطعات باقی‌ماندهٔ سفارش</strong>
                <ul className="space-y-1 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {pendingPieces.map((piece, i) => (
                    <li key={i}>
                      {piece.name} · نسخهٔ {toFa(piece.index)} · {stationLabelFa(piece.station)} ·{" "}
                      {piece.reason}
                    </li>
                  ))}
                </ul>
              </div>
            </ProdCard>
          )}
        </>
      )}

      {/* مودال ساده ۲ دکمه‌ای قطعه اسکن‌شده / انتخاب‌شده */}
      {activeInspectedPiece && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setActiveInspectedPiece(null);
          }}
        >
          <DialogContent
            showCloseButton={false}
            dir="rtl"
            className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl rounded-[16px] border border-black/[0.08] bg-white p-5 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
          >
            <DialogHeader className="pe-0">
              <div className="flex items-center justify-between gap-3">
                <DialogTitle className="text-[17px] font-semibold text-[#1d1d1f] dark:text-white">
                  نقشهٔ قطعه · {activeInspectedPiece.name}
                </DialogTitle>
                <button
                  type="button"
                  aria-label="بازگشت به فهرست قطعات"
                  onClick={() => setActiveInspectedPiece(null)}
                  className="min-h-[44px] min-w-[44px] h-11 w-11 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] text-[#1d1d1f] hover:bg-black/[0.06] inline-flex items-center justify-center dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </DialogHeader>

            <div className="space-y-4">
              {/* نوار وضعیت رنگی زنده قطعه (سفید = بدون کار / سبز = انجام شد / قرمز = دارای ایراد) */}
              {(() => {
                const inspectedState = resolvePieceWorkVisualState({
                  stationCode: activeStationCode,
                  isMarkedDone: Boolean(cutPartsStatus[activeInspectedPiece.id]?.isCut),
                  localDefect: effectiveDefectivePartsStatus[activeInspectedPiece.id],
                  status: activeInspectedPiece.status,
                  disposition: activeInspectedPiece.disposition,
                  defectReason: activeInspectedPiece.defectReason,
                  completedStations: activeInspectedPiece.completedStations,
                  isCut: activeInspectedPiece.isCut,
                  isEdged: activeInspectedPiece.isEdged,
                  isCncDone: activeInspectedPiece.isCncDone,
                  isAssembled: activeInspectedPiece.isAssembled,
                });
                const defectMeta = effectiveDefectivePartsStatus[activeInspectedPiece.id];
                const reasonText = defectMeta?.defectReason ?? activeInspectedPiece.defectReason;
                const notesText = defectMeta?.defectNotes ?? activeInspectedPiece.defectNotes;
                return (
                  <div
                    data-testid="inspected-piece-status-banner"
                    data-piece-work-state={inspectedState}
                    className={cn(
                      "rounded-[12px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]",
                      getPieceWorkCardClasses(inspectedState),
                    )}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      {inspectedState === "DONE" && <Check className="size-4 text-[#16a34a]" />}
                      {inspectedState === "DEFECT" && (
                        <AlertTriangle className="size-4 text-[#d70015]" />
                      )}
                      <span>
                        وضعیت قطعه در {activeStation.name}: {getPieceWorkLabelFa(inspectedState)}
                      </span>
                    </div>
                    {inspectedState === "DEFECT" && reasonText && (
                      <span className="text-[12px] font-semibold">
                        علت: {formatDefectReasonFa(reasonText)}
                        {notesText ? ` — ${notesText}` : ""}
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* مشخصات اصلی قطعه */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                <div className="space-y-1">
                  <span className="inline-block rounded-[8px] bg-[#007aff] px-2.5 py-1 font-mono text-[13px] font-semibold text-white">
                    {activeInspectedPiece.barcode || activeInspectedPiece.id}
                  </span>
                  <div className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    متریال: <strong className="text-[#1d1d1f] dark:text-white">{activeInspectedPiece.material}</strong>
                  </div>
                </div>
                <div className="text-left font-mono">
                  <div className="text-[18px] font-bold text-[#007aff] dir-ltr">
                    {activeInspectedPiece.width} × {activeInspectedPiece.height} ×{" "}
                    {activeInspectedPiece.thickness || "؟"} mm
                  </div>
                  <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    ابعاد برش نهایی (میلی‌متر)
                  </div>
                </div>
              </div>

              {/* نقشه ۴ لبه در ایستگاه نوار لبه */}
              {activeStationCode === "EDGE" ? (
                <div className="space-y-2">
                  <div className="text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6] flex items-center justify-between">
                    <span>نقشهٔ چهار لبهٔ قطعه</span>
                    <span className="text-[#b25000] font-semibold">نارنجی = لبه نیازمند نوار</span>
                  </div>
                  <div className="p-6 rounded-[12px] bg-[#1c1c1e] border border-black/[0.12] flex items-center justify-center">
                    <div className="relative w-full max-w-md aspect-video bg-[#2c2c2e] rounded-[12px] border border-white/[0.12] flex flex-col items-center justify-center p-4 text-center">
                      <div
                        className={cn(
                          "absolute top-0 inset-x-0 h-3 rounded-t-[12px]",
                          activeInspectedPiece.edges?.top ? "bg-[#ea580c]" : "bg-white/[0.12]",
                        )}
                      />
                      <span className="absolute top-4 text-[12px] font-semibold text-white">
                        بالا: {activeInspectedPiece.edges?.top || "بدون نوار"}
                      </span>

                      <div
                        className={cn(
                          "absolute bottom-0 inset-x-0 h-3 rounded-b-[12px]",
                          activeInspectedPiece.edges?.bottom ? "bg-[#ea580c]" : "bg-white/[0.12]",
                        )}
                      />
                      <span className="absolute bottom-4 text-[12px] font-semibold text-white">
                        پایین: {activeInspectedPiece.edges?.bottom || "بدون نوار"}
                      </span>

                      <div
                        className={cn(
                          "absolute right-0 inset-y-0 w-3 rounded-r-[12px]",
                          activeInspectedPiece.edges?.right ? "bg-[#ea580c]" : "bg-white/[0.12]",
                        )}
                      />
                      <span className="absolute right-4 text-[12px] font-semibold text-white [writing-mode:vertical-rl]">
                        راست: {activeInspectedPiece.edges?.right || "بدون نوار"}
                      </span>

                      <div
                        className={cn(
                          "absolute left-0 inset-y-0 w-3 rounded-l-[12px]",
                          activeInspectedPiece.edges?.left ? "bg-[#ea580c]" : "bg-white/[0.12]",
                        )}
                      />
                      <span className="absolute left-4 text-[12px] font-semibold text-white [writing-mode:vertical-rl]">
                        چپ: {activeInspectedPiece.edges?.left || "بدون نوار"}
                      </span>

                      <div className="font-mono text-[13px] text-[#a1a1a6]">
                        {activeInspectedPiece.width} × {activeInspectedPiece.height} mm
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {!Array.isArray(activeInspectedPiece.snapshot?.geometry?.primitives) && (
                    <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      این نما فقط ابعاد برش را نشان می‌دهد. نقشهٔ طراحی قطعه در این سفارش ثبت نشده است.
                    </p>
                  )}
                  <DesignPreview
                    geometry={
                      Array.isArray(activeInspectedPiece.snapshot?.geometry?.primitives)
                        ? activeInspectedPiece.snapshot.geometry
                        : {
                            widthMm: activeInspectedPiece.width,
                            heightMm: activeInspectedPiece.height,
                            unit: "mm",
                            origin: "TOP_LEFT",
                            axes: "X_RIGHT_Y_DOWN",
                            primitives: [],
                          }
                    }
                    showCrossSection
                    ariaLabel="نقشهٔ ساخت قطعه"
                  />
                  {activeInspectedPiece.snapshot?.templateCode && (
                    <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      مرجع طراحی سفارش: <bdi>{activeInspectedPiece.snapshot.templateCode}</bdi>
                      {activeInspectedPiece.snapshot.templateVersion && (
                        <>
                          {" "}
                          · نسخهٔ <bdi>{activeInspectedPiece.snapshot.templateVersion}</bdi>
                        </>
                      )}
                      {activeInspectedPiece.snapshot.partKey && (
                        <>
                          {" "}
                          · قطعهٔ <bdi>{activeInspectedPiece.snapshot.partKey}</bdi>
                        </>
                      )}
                    </p>
                  )}
                  {(activeStationCode === "PAINT" ||
                    activeStationCode === "SANDING" ||
                    activeStationCode === "VACUUM" ||
                    activeStationCode === "VENEER_PRESS") && (
                    <SurfaceSpecification snapshot={activeInspectedPiece.snapshot} />
                  )}
                  {activeInspectedPiece.doorSpec?.summaryLine && (
                    <section
                      data-testid="station-piece-door-specs"
                      className="space-y-2 rounded-xl border border-black/[0.08] bg-black/[0.02] p-3 dark:border-white/[0.12] dark:bg-white/[0.04]"
                    >
                      <h4 className="text-[13px] font-bold">مشخصات فنی درب و آپشن‌ها</h4>
                      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                        {activeInspectedPiece.doorSpec.modelBadge && (
                          <span className="rounded-md border border-black/15 px-2 py-0.5 font-mono font-bold dark:border-white/20">
                            مدل: {activeInspectedPiece.doorSpec.modelBadge}
                          </span>
                        )}
                        {activeInspectedPiece.doorSpec.ralBadge && (
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-black/15 px-2 py-0.5 font-semibold dark:border-white/20">
                            {activeInspectedPiece.doorSpec.ralHex && (
                              <span
                                aria-hidden
                                className="inline-block size-3.5 rounded-full border border-black/25"
                                style={{ backgroundColor: activeInspectedPiece.doorSpec.ralHex }}
                              />
                            )}
                            رنگ: {activeInspectedPiece.doorSpec.ralBadge}
                          </span>
                        )}
                        {activeInspectedPiece.doorSpec.finishBadge && (
                          <span className="rounded-md border border-black/15 px-2 py-0.5 dark:border-white/20">
                            پوشش: {activeInspectedPiece.doorSpec.finishBadge}
                          </span>
                        )}
                        {activeInspectedPiece.doorSpec.hingeBadge && (
                          <span className="rounded-md border border-black/15 px-2 py-0.5 dark:border-white/20">
                            {activeInspectedPiece.doorSpec.hingeBadge}
                          </span>
                        )}
                        {activeInspectedPiece.doorSpec.optionBadges.map((badge) => (
                          <span
                            key={badge}
                            className="rounded-md border border-black/15 px-2 py-0.5 dark:border-white/20"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    </section>
                  )}
                  <div className="space-y-1.5">
                    <h4 className="text-[14px] font-semibold">دستور کار {activeStation.shortName}</h4>
                    {activeInspectedPiece.snapshot?.route?.steps?.length > 0 && (
                      <details className="rounded-[12px] border border-black/[0.08] p-3 text-[13px] dark:border-white/[0.12]">
                        <summary className="cursor-pointer font-medium">
                          مسیر طراحی‌شدهٔ این قطعه
                        </summary>
                        <ol className="mt-2 list-inside list-decimal space-y-1">
                          {activeInspectedPiece.snapshot.route.steps.map((step: RouteStep) => (
                            <li key={step.id}>
                              {step.title} · {stationLabelFa(step.stationCode)}
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                    {activeInspectedPiece.steps.length
                      ? activeInspectedPiece.steps.map((step: RouteStep) => (
                          <p key={step.id} className="text-[13px]">
                            {step.title} {step.qc && `· کنترل: ${step.qc}`}
                          </p>
                        ))
                      : activeInspectedPiece.engineering.map((step: WorkflowStep) => (
                          <p key={step.id} className="text-[13px]">
                            {step.title} · {step.note}
                          </p>
                        ))}
                    {!activeInspectedPiece.steps.length &&
                      !activeInspectedPiece.engineering.length && (
                        <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          برای این ایستگاه دستور اختصاصی در طراحی قطعه ثبت نشده است.
                        </p>
                      )}
                    {activeInspectedPiece.notes && (
                      <p className="text-[13px]">{activeInspectedPiece.notes}</p>
                    )}
                    {activeStationCode === "CNC" &&
                      (() => {
                        const cncInfo = buildDetailedCncPieceInfo(activeInspectedPiece);
                        return (
                          <div
                            data-testid="inspected-cnc-detail-panel"
                            className="space-y-3 rounded-[14px] border border-violet-500/30 bg-violet-500/[0.05] p-3.5 dark:border-violet-400/30 dark:bg-violet-950/25"
                          >
                            <div className="space-y-1.5">
                              <div className="text-[13px] font-bold text-violet-800 dark:text-violet-200 flex items-center gap-1.5">
                                <Cpu className="size-4 shrink-0" />
                                <span>چرا این قطعه وارد ایستگاه سی‌ان‌سی شده است؟</span>
                              </div>
                              <ul className="space-y-1 text-[12.5px] leading-relaxed text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {cncInfo.whyInCnc.map((reason, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <span className="mt-2 size-1.5 rounded-full bg-violet-600 shrink-0" />
                                    <span>{reason}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[12px]">
                              <div className="rounded-[10px] border border-black/[0.08] bg-white px-2.5 py-2 dark:border-white/10 dark:bg-[#1c1c1e]">
                                <div className="text-[10.5px] text-muted-foreground">سطح ماشین‌کاری</div>
                                <div className="font-semibold">{cncInfo.workFaceFa}</div>
                              </div>
                              <div className="rounded-[10px] border border-black/[0.08] bg-white px-2.5 py-2 dark:border-white/10 dark:bg-[#1c1c1e]">
                                <div className="text-[10.5px] text-muted-foreground">جهت رگه / چرخش</div>
                                <div className="font-semibold">{cncInfo.grainFa} · {cncInfo.rotationFa}</div>
                              </div>
                              <div className="rounded-[10px] border border-black/[0.08] bg-white px-2.5 py-2 dark:border-white/10 dark:bg-[#1c1c1e]">
                                <div className="text-[10.5px] text-muted-foreground">وضعیت تأیید فنی CNC</div>
                                <div className="font-semibold">{cncInfo.readinessLabelFa}</div>
                              </div>
                              {cncInfo.partRoleFa && (
                                <div className="rounded-[10px] border border-black/[0.08] bg-white px-2.5 py-2 dark:border-white/10 dark:bg-[#1c1c1e]">
                                  <div className="text-[10.5px] text-muted-foreground">نقش قطعه</div>
                                  <div className="font-semibold">{cncInfo.partRoleFa}</div>
                                </div>
                              )}
                              {cncInfo.edgeLabels.length > 0 && (
                                <div className="rounded-[10px] border border-black/[0.08] bg-white px-2.5 py-2 dark:border-white/10 dark:bg-[#1c1c1e] col-span-2">
                                  <div className="text-[10.5px] text-muted-foreground">نوار لبه‌های PVC</div>
                                  <div className="font-semibold">{cncInfo.edgeLabels.join(" · ")}</div>
                                </div>
                              )}
                            </div>

                            {cncInfo.routeLabels.length > 0 && (
                              <div className="text-[12px] rounded-[10px] border border-black/[0.08] bg-white px-3 py-2 dark:border-white/10 dark:bg-[#1c1c1e]">
                                <span className="text-muted-foreground">مسیر تولید قطعه: </span>
                                <strong className="text-foreground">
                                  {cncInfo.routeLabels.join(" ← ")}
                                </strong>
                              </div>
                            )}

                            {(cncInfo.hardwareDetails.length > 0 ||
                              cncInfo.facadeDetails.length > 0 ||
                              cncInfo.studioMetaDetails.length > 0) && (
                              <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                                {[
                                  ...cncInfo.hardwareDetails,
                                  ...cncInfo.facadeDetails,
                                  ...cncInfo.studioMetaDetails,
                                ].map((tag) => (
                                  <span
                                    key={tag}
                                    className="rounded-[8px] border border-violet-500/25 bg-white px-2.5 py-1 font-medium text-violet-950 dark:bg-[#1c1c1e] dark:text-violet-100"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}

                            {cncInfo.ops.length > 0 ? (
                              <div className="space-y-1.5">
                                <div className="text-[12px] font-bold text-foreground">
                                  فهرست دقیق عملیات ماشین‌کاری ({toFa(cncInfo.ops.length)} مورد):
                                </div>
                                {cncInfo.ops.map((op) => (
                                  <div
                                    key={op.id}
                                    className="rounded-[10px] border border-black/[0.08] bg-white p-2.5 text-[12.5px] space-y-1 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <strong className="text-foreground">
                                        {op.label} ({op.typeFa})
                                      </strong>
                                      <span
                                        className={cn(
                                          "rounded-[6px] px-2 py-0.5 text-[10.5px] font-bold",
                                          op.approved
                                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                            : "bg-amber-500/15 text-amber-800 dark:text-amber-300",
                                        )}
                                      >
                                        {op.approved ? "تأیید فنی شده" : "نیازمند تأیید فنی"}
                                      </span>
                                    </div>
                                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                      سطح {op.faceFa} · عمق <strong className="font-mono text-foreground">{op.depthText}</strong> ({op.depthSourceFa})
                                      {op.widthText ? ` · عرض ${op.widthText}` : ""} · ابزار{" "}
                                      <strong className="text-foreground">{op.toolText}</strong>
                                      {op.passesText ? ` · ${op.passesText}` : ""}
                                      {op.machineProfile ? ` · دستگاه ${op.machineProfile}` : ""}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                عملیات ماشین‌کاری ساختاریافته (عمق و ابزار) جداگانه ثبت نشده است؛ از نقشه و دلایل ورود به CNC در بالا استفاده کنید.
                              </p>
                            )}
                          </div>
                        );
                      })()}
                  </div>
                </div>
              )}

              {/* ۲ دکمه بزرگ لمسی: انجام شد + گزارش ایراد / برگشت */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-black/[0.08] dark:border-white/[0.12]">
                <BigActionButton
                  variant="success"
                  size="lg"
                  disabled={isOrderPaused || isBatchTransferring}
                  onClick={() => markStationPiece(activeInspectedPiece.id)}
                  className="w-full"
                >
                  <Check className="h-5 w-5" />
                  <span>
                    {cutPartsStatus[activeInspectedPiece.id]?.isCut
                      ? "انجام شد (لغو تیک)"
                      : "انجام شد"}
                  </span>
                </BigActionButton>

                <BigActionButton
                  variant="danger"
                  size="lg"
                  disabled={isOrderPaused || isBatchTransferring}
                  onClick={() => setDefectDialogOpen(true)}
                  className="w-full"
                >
                  <AlertTriangle className="h-5 w-5" />
                  <span>گزارش ایراد / برگشت</span>
                </BigActionButton>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* مودال شناسنامه ساخت و نقشه خوشه‌ای */}
      {currentOrder && (
        <MasterProductionDossierModal
          open={dossierModalOpen}
          onOpenChange={setDossierModalOpen}
          order={currentOrder}
          cuttingItems={cuttingItems}
          nestingResult={nestingResult}
        />
      )}

      {/* مودال پیش‌نمایش و چاپ برچسب ۵۰×۵۰ */}
      <Label5x5Modal
        open={labelModalOpen}
        onOpenChange={setLabelModalOpen}
        labelData={activeLabelData}
        labels={activeSheetLabels}
        printTargets={activeLabelContexts}
        orderId={currentOrder?.id}
        onConfirm={
          activeLabelContexts.length > 0 ? () => triggerLabelIssue() : undefined
        }
        confirmBusy={labelIssueMutation.isPending}
      />

      {/* دیالوگ تأیید فنی CNC */}
      <CncApprovalDialog
        open={cncApprovalOpen}
        onOpenChange={setCncApprovalOpen}
        orderId={currentOrder?.id ?? null}
        orderCode={currentOrder?.code}
        onApproved={() => ordersQuery.refetch()}
      />

      {/* دیالوگ تحویل دستی به ایستگاه دیگر */}
      {currentOrder && (
        <StationHandoverDialog
          open={handoverModalOpen}
          onOpenChange={setHandoverModalOpen}
          order={currentOrder as any}
          currentStationCode={activeStationCode || "SAW"}
          workstations={workstationsQuery.data ?? []}
          onSuccess={() => {
            void Promise.all(
              [
                "wood-station-queue",
                "wood-station-history",
                "production-matrix",
                "shopfloor-matrix",
                "production-orders",
                "cutting-list",
              ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
            );
          }}
        />
      )}

      {/* مودال تأییدیه کلی ورودی و ارجاع چندقطعه */}
      {previousStationCode && currentOrder && activeStationCode && (
        <StationIncomingReviewModal
          open={incomingReviewOpen}
          onOpenChange={(next) => {
            setIncomingReviewOpen(next);
            if (!next) {
              setIncomingReviewEditMode(false);
              setIncomingReviewPromptReason(undefined);
              pendingPostReviewActionRef.current = null;
            }
          }}
          orderId={currentOrder.id}
          orderCode={currentOrder.code}
          orderTitle={currentOrder.projectTitle || currentOrder.customerName || undefined}
          currentStationCode={activeStationCode}
          currentStationName={activeStation.name}
          previousStationCode={previousStationCode}
          previousStationName={previousStationName}
          earlierStations={earlierStations}
          pieces={incomingReviewPieces}
          operatorName={currentUser?.fullName || activeStation.name}
          existingReview={effectiveIncomingReview}
          initialEditMode={incomingReviewEditMode}
          promptReason={incomingReviewPromptReason}
          onReviewed={(res) => {
            const savedState: StationIncomingReviewState = res.review ?? {
              id: `local-${Date.now()}`,
              orderId: currentOrder.id,
              stationCode: activeStationCode,
              previousStationCode: res.targetPreviousStationCode || previousStationCode,
              action: res.action,
              approvedPieceKeys:
                res.action === "APPROVE_ALL"
                  ? incomingReviewPieces.map((p) => `${p.baseId}:${p.pieceIndex}`)
                  : [],
              rejectedPieceKeys: [],
              totalPiecesAtReview: incomingReviewPieces.length,
              defectReason: null,
              defectNotes: null,
              operatorName: currentUser?.fullName || activeStation.name,
              operatorUserId: currentUser?.id ?? null,
              reviewedAt: new Date().toISOString(),
              isEdited: Boolean(effectiveIncomingReview),
              editCount: effectiveIncomingReview ? effectiveIncomingReview.editCount + 1 : 0,
            };
            if (reviewKey) {
              setReviewedOrdersMap((prev) => ({
                ...prev,
                [reviewKey]: savedState,
              }));
            }
            queryClient.setQueryData(["station-batch-review", currentOrder.id, activeStationCode], {
              review: savedState,
            });

            const pending = pendingPostReviewActionRef.current;
            pendingPostReviewActionRef.current = null;
            setIncomingReviewEditMode(false);
            setIncomingReviewPromptReason(undefined);

            if (pending) {
              if (pending.type === "MARK_PIECE") {
                const targetPiece = stationPieces.find((p) => p.id === pending.pieceId);
                const targetKey = targetPiece ? `${targetPiece.baseId}:${targetPiece.pieceIndex}` : "";
                if (!targetKey || !savedState.rejectedPieceKeys.includes(targetKey)) {
                  executeMarkStationPiece(pending.pieceId);
                }
              } else if (pending.type === "START_SESSION") {
                triggerStartSession();
              } else if (pending.type === "TRANSFER" && res.action !== "REJECT_SELECTED") {
                void transferCompletedPieces(true);
              }
            }

            void Promise.all(
              [
                "station-batch-review",
                "wood-station-queue",
                "wood-station-history",
                "production-matrix",
                "shopfloor-matrix",
                "production-orders",
                "cutting-list",
              ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
            );
          }}
        />
      )}

      {/* دیالوگ اسکن بارکد با دوربین */}
      <MobileBarcodeCameraDialog
        open={cameraScannerOpen}
        onOpenChange={setCameraScannerOpen}
        onScan={(code) => handleBarcodeSubmit(code)}
        stationName={activeStation.name}
      />

      {/* دیالوگ اعلام ایراد و برگشت قطعه */}
      <Dialog open={defectDialogOpen} onOpenChange={setDefectDialogOpen}>
        <DialogContent
          className="max-w-md rounded-[16px] border border-black/[0.08] bg-white text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]"
          dir="rtl"
        >
          {(() => {
            const effectiveTarget =
              defectTargetStation || defectReturnOptions[0]?.code || "__MANAGER__";
            const isEscalatingToManager = effectiveTarget === "__MANAGER__";
            const targetStationLabel = isEscalatingToManager
              ? "مدیر کارگاه"
              : stationLabelFa(effectiveTarget);
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="text-[16px] font-semibold flex items-center gap-2 text-[#d70015]">
                    <AlertTriangle className="h-5 w-5" />
                    <span>
                      {isEscalatingToManager
                        ? "اعلام ایراد کیفی و ارجاع به مدیر کارگاه"
                        : `اعلام ایراد کیفی و برگشت به ${targetStationLabel}`}
                    </span>
                  </DialogTitle>
                </DialogHeader>

                <div className="space-y-4 text-[13px] py-2">
                  <div>
                    <label className="font-semibold block mb-1.5">مقصد ارجاع / برگشت:</label>
                    <select
                      value={effectiveTarget}
                      onChange={(e) => setDefectTargetStation(e.target.value)}
                      className="w-full h-11 min-h-[44px] px-3 rounded-[12px] bg-[#f5f5f7] border border-black/[0.12] text-[13px] dark:bg-[#2c2c2e] dark:border-white/[0.14]"
                    >
                      {defectReturnOptions.map((st, idx) => (
                        <option key={st.code} value={st.code}>
                          {idx === 0
                            ? `برگشت به مرحلهٔ قبل (${st.name})`
                            : `برگشت به ${st.name}`}
                        </option>
                      ))}
                      <option value="__MANAGER__">ارجاع مستقیم به مرکز کنترل مدیر کارگاه</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-semibold block mb-1.5">علت ایراد:</label>
                    <select
                      value={defectReason}
                      onChange={(e) => setDefectReason(e.target.value)}
                      className="w-full h-11 min-h-[44px] px-3 rounded-[12px] bg-[#f5f5f7] border border-black/[0.12] text-[13px] dark:bg-[#2c2c2e] dark:border-white/[0.14]"
                    >
                      <option value="SAW_CHIP">لب‌پریدگی تیغ اره در برش</option>
                      <option value="DIMENSION_ERROR">خطای ابعادی (خارج از تلرانس ۱ میلی‌متر)</option>
                      <option value="EDGE_DEFECT">نقص در چسبندگی نوار لبه</option>
                      <option value="CNC_OFFSET">خطای ابزار یا جابجایی ماشین‌کاری</option>
                      <option value="SCRATCH">خط و خش روی روکش ورق</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-semibold block mb-1.5">توضیحات تکمیلی:</label>
                    <textarea
                      value={defectNotes}
                      onChange={(e) => setDefectNotes(e.target.value)}
                      placeholder={
                        isEscalatingToManager
                          ? "توضیح جهت تصمیم‌گیری مدیر کارگاه..."
                          : `توضیح جهت اپراتور ${targetStationLabel} برای اصلاح...`
                      }
                      rows={3}
                      className="w-full p-3 rounded-[12px] bg-[#f5f5f7] border border-black/[0.12] text-[13px] dark:bg-[#2c2c2e] dark:border-white/[0.14]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <BigActionButton
                    variant="secondary"
                    size="md"
                    onClick={() => setDefectDialogOpen(false)}
                  >
                    انصراف
                  </BigActionButton>
                  <BigActionButton
                    variant="danger"
                    size="lg"
                    disabled={handoverMutation.isPending}
                    onClick={async () => {
                      if (!activeInspectedPiece || !currentOrder || !activeStationCode) return;
                      const targetPartId = activeInspectedPiece.baseId || activeInspectedPiece.id;
                      if (isDraftOrSyntheticPartId(targetPartId)) {
                        toast.error("شناسهٔ واقعی این قطعه روی نقشه معتبر نیست. لطفاً صفحه را تازه‌سازی کنید.");
                        return;
                      }
                      try {
                        const { operatorName, sessionBinding } = captureWorkshopActionSession();
                        await handoverMutation.mutateAsync({
                          body: {
                            productionOrderId: currentOrder.id,
                            partId: targetPartId,
                            pieceIndex: activeInspectedPiece.pieceIndex || 1,
                            fromStationCode: activeStationCode,
                            toStationCode: isEscalatingToManager ? activeStationCode : effectiveTarget,
                            status: isEscalatingToManager ? "MANAGER_REVIEW" : "DEFECT_REPORTED",
                            defectReason,
                            defectNotes,
                            disposition: isEscalatingToManager
                              ? "ESCALATED_TO_MANAGER"
                              : "RETURNED_TO_PREVIOUS_STAGE",
                            operatorName,
                          },
                          sessionBinding,
                        });
                        setCutPartsStatus((prev) => ({
                          ...prev,
                          [activeInspectedPiece.id]: { isCut: false },
                        }));
                        setDefectivePartsStatus((prev) => ({
                          ...prev,
                          [activeInspectedPiece.id]: {
                            isDefective: true,
                            defectReason,
                            defectNotes,
                            source: "local",
                          },
                        }));
                        setDefectDialogOpen(false);
                        setDefectNotes("");
                        setActiveInspectedPiece(null);
                        toast.success(
                          isEscalatingToManager
                            ? "گزارش ایراد ثبت و جهت تصمیم‌گیری به مرکز کنترل مدیر ارجاع شد."
                            : `قطعه جهت اصلاح به ${targetStationLabel} برگشت داده شد.`,
                        );
                      } catch (err: any) {
                        toast.error(formatWorkshopMutationError(err, "خطا در ثبت گزارش ایراد."));
                      }
                    }}
                  >
                    {isEscalatingToManager
                      ? "ثبت ایراد و ارجاع به مدیر"
                      : `ثبت ایراد و برگشت به ${targetStationLabel}`}
                  </BigActionButton>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </ProdPage>
  );
}
