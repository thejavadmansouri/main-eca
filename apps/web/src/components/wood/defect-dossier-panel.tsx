"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileSearch,
  History,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, uploadWorkshopQcImage } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { faDateTime, formatNumberFa, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  WORKSHOP_STATION_REGISTRY,
  stationLabelFa,
} from "@/lib/workshop-stations";

export type DefectSymptomCode =
  | "SAW_CHIP"
  | "DIMENSION_ERROR"
  | "PVC_DEFECT"
  | "CNC_OFFSET"
  | "PAINT_DEFECT"
  | "SCRATCH_WARP"
  | "GRAIN_WRONG"
  | "ASSEMBLY_FIT"
  | "OTHER";

export type DefectRootCause =
  | "WORKMANSHIP"
  | "MACHINE"
  | "DESIGN"
  | "MATERIAL"
  | "TOOL_WEAR"
  | "HANDLING"
  | "SUPPLIER"
  | "UNKNOWN";

export type DefectSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type DefectStatus =
  | "REPORTED"
  | "UNDER_REVIEW"
  | "CONFIRMED"
  | "DISMISSED"
  | "RESOLVED"
  | "CLOSED";

export type DefectReviewStatus =
  | "UNDER_REVIEW"
  | "CONFIRMED"
  | "DISMISSED"
  | "RESOLVED"
  | "CLOSED";

export type DefectAttributionStatus =
  | "UNCONFIRMED"
  | "CONFIRMED"
  | "NO_INDIVIDUAL_FAULT";

export type DefectDisposition =
  | "REWORK"
  | "SCRAP_REMAKE"
  | "ACCEPT_AS_IS"
  | "DISMISSED";

export interface DefectDossierUserBrief {
  id: string;
  fullName: string;
  username?: string;
  role?: string;
}

export interface DefectDossierEventItem {
  id: string;
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  previousResponsibleUserId?: string | null;
  newResponsibleUserId?: string | null;
  previousRootCause?: string | null;
  newRootCause?: string | null;
  note?: string | null;
  createdAt: string;
  actor?: DefectDossierUserBrief | null;
}

export interface DefectDossierItem {
  id: string;
  dossierNumber: string;
  productionOrderId: string;
  partId?: string | null;
  pieceIndex?: number | null;
  pieceBarcode?: string | null;
  discoveryStationCode: string;
  originStationCode?: string | null;
  reworkTargetStationCode?: string | null;
  symptomCode: DefectSymptomCode | string;
  rootCause: DefectRootCause | string;
  severity: DefectSeverity | string;
  status: DefectStatus | string;
  attributionStatus: DefectAttributionStatus | string;
  reporterUserId: string;
  executorUserId?: string | null;
  collaboratorUserIds?: string[];
  reviewerUserId?: string | null;
  responsibleUserId?: string | null;
  description: string;
  evidencePhotos?: string[];
  evidenceSummary?: string | null;
  resolutionNote?: string | null;
  disposition?: DefectDisposition | string | null;
  reworkMinutes?: number | null;
  materialScrapCost?: number | null;
  reworkLaborCost?: number | null;
  overheadCost?: number | null;
  totalDefectCost?: number | null;
  costCurrency?: string | null;
  hasEvidence?: boolean;
  reviewedAt?: string | null;
  resolvedAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt?: string;
  reporter?: DefectDossierUserBrief | null;
  executor?: DefectDossierUserBrief | null;
  reviewer?: DefectDossierUserBrief | null;
  responsible?: DefectDossierUserBrief | null;
  collaborators?: DefectDossierUserBrief[];
  productionOrder?: {
    id: string;
    code: string;
    customerName?: string | null;
    projectTitle?: string | null;
  } | null;
  part?: {
    id: string;
    partName: string;
    barcode?: string | null;
  } | null;
  events?: DefectDossierEventItem[];
}

export interface DefectDossierListResponse {
  items: DefectDossierItem[];
  total: number;
  summary?: {
    totalCost?: number | null;
    costCurrency?: string;
    openCount?: number | null;
    confirmedAttributionCount?: number | null;
    noIndividualFaultCount?: number | null;
  } | null;
}

export interface DefectDossierFilters {
  productionOrderId?: string;
  discoveryStationCode?: string;
  originStationCode?: string;
  status?: string;
  rootCause?: string;
  search?: string;
}

export interface ReportDefectPayload {
  productionOrderId: string;
  partId?: string;
  pieceIndex?: number;
  pieceBarcode?: string;
  discoveryStationCode: string;
  originStationCode?: string;
  symptomCode: DefectSymptomCode;
  severity: DefectSeverity;
  description: string;
  evidencePhotos?: string[];
}

export interface ReviewDefectPayload {
  status: DefectReviewStatus;
  rootCause: DefectRootCause;
  attributionStatus: DefectAttributionStatus;
  originStationCode?: string | null;
  reworkTargetStationCode?: string | null;
  responsibleUserId: string | null;
  disposition?: DefectDisposition | null;
  evidenceSummary?: string | null;
  hasEvidence: boolean;
  resolutionNote?: string | null;
  reworkMinutes?: number;
  materialScrapCost?: number;
  reworkLaborCost?: number;
  overheadCost?: number;
  expectedVersion: number;
  note?: string;
}

export interface PieceTimelineEventRow {
  id: string;
  timestamp: string;
  category: string;
  stationCode?: string | null;
  stationLabel?: string | null;
  title: string;
  subtitle?: string | null;
  actorName?: string | null;
  status?: string | null;
}

export interface PieceTimelineResponse {
  pieceBarcode: string;
  pieceIndex?: number | null;
  part?: { partName?: string | null; materialType?: string | null } | null;
  productionOrder?: { code?: string | null; customerName?: string | null } | null;
  counts?: { totalEvents?: number };
  timeline: PieceTimelineEventRow[];
}

export interface DefectDossierPanelProps {
  productionOrderId?: string;
  productionOrderCode?: string;
  defaultDiscoveryStationCode?: string;
  defaultPartId?: string;
  defaultPieceBarcode?: string;
  defaultPieceIndex?: number;
  canSupervise?: boolean;
  availableUsers?: DefectDossierUserBrief[];
  availableOrders?: Array<{
    id: string;
    code: string;
    customerName?: string | null;
    projectTitle?: string | null;
  }>;
  onFetchDefects?: (
    filters: DefectDossierFilters,
  ) => Promise<DefectDossierListResponse>;
  onReportDefect?: (payload: ReportDefectPayload) => Promise<DefectDossierItem>;
  onReviewDefect?: (
    id: string,
    payload: ReviewDefectPayload,
  ) => Promise<DefectDossierItem>;
  onFetchPieceTimeline?: (barcode: string) => Promise<PieceTimelineResponse>;
  className?: string;
}

export const DEFECT_SYMPTOM_LABELS_FA: Record<DefectSymptomCode, string> = {
  SAW_CHIP: "لب‌پریدگی برش",
  DIMENSION_ERROR: "مغایرت ابعادی",
  PVC_DEFECT: "ایراد نوار لبه (PVC)",
  CNC_OFFSET: "جابجایی یا خطای CNC",
  PAINT_DEFECT: "ایراد رنگ و سطح",
  SCRATCH_WARP: "خراشیدگی یا تابیدگی",
  GRAIN_WRONG: "جهت رگه اشتباه",
  ASSEMBLY_FIT: "عدم انطباق مونتاژ",
  OTHER: "سایر علائم کیفی",
};

export const DEFECT_ROOT_CAUSE_LABELS_FA: Record<DefectRootCause, string> = {
  WORKMANSHIP: "خطای اجرایی / اپراتور",
  MACHINE: "خطای دستگاه / ماشین‌آلات",
  DESIGN: "ایراد طراحی / نقشه",
  MATERIAL: "نقص متریال / ورق",
  TOOL_WEAR: "استهلاک ابزار / تیغه",
  HANDLING: "آسیب حین جابجایی",
  SUPPLIER: "ایراد تأمین‌کننده",
  UNKNOWN: "نامشخص / در انتظار بررسی",
};

export const DEFECT_SEVERITY_LABELS_FA: Record<DefectSeverity, string> = {
  LOW: "جزئی",
  MEDIUM: "متوسط",
  HIGH: "بالا",
  CRITICAL: "بحرانی",
};

export const DEFECT_STATUS_LABELS_FA: Record<DefectStatus, string> = {
  REPORTED: "گزارش اولیه",
  UNDER_REVIEW: "در حال بررسی سرپرست",
  CONFIRMED: "تأییدشده",
  DISMISSED: "ردشده",
  RESOLVED: "برطرف‌شده",
  CLOSED: "بسته‌شده",
};

export const DEFECT_ATTRIBUTION_LABELS_FA: Record<
  DefectAttributionStatus,
  string
> = {
  UNCONFIRMED: "تأییدنشده (در انتظار بررسی)",
  CONFIRMED: "مسئولیت فردی تأییدشده",
  NO_INDIVIDUAL_FAULT: "بدون انتساب فردی (علت غیرفردی)",
};

export const DEFECT_DISPOSITION_LABELS_FA: Record<DefectDisposition, string> = {
  REWORK: "دوباره‌کاری",
  SCRAP_REMAKE: "اسقاط و ساخت مجدد",
  ACCEPT_AS_IS: "پذیرش با ارفاق",
  DISMISSED: "رد گزارش",
};

const EVENT_ACTION_LABELS_FA: Record<string, string> = {
  REPORTED: "ثبت گزارش اولیه",
  REVIEWED: "بررسی سرپرست",
  DECISION_REVISED: "اصلاح تصمیم",
  COST_UPDATED: "به‌روزرسانی هزینه",
  RESOLVED: "بستن و رفع عیب",
  REOPENED: "بازگشایی پرونده",
  COMMENTED: "ثبت یادداشت",
};

const SELECT_CLASS =
  "flex h-9 w-full rounded-[10px] border border-[var(--separator)] bg-card px-3 py-1.5 text-[13px] text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50";

function isForbiddenError(err: unknown): boolean {
  if (err instanceof ApiException && err.status === 403) return true;
  if (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    Number((err as { status?: unknown }).status) === 403
  ) {
    return true;
  }
  return false;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return "خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.";
}

function defaultFetchDefects(
  filters: DefectDossierFilters,
): Promise<DefectDossierListResponse> {
  const qs = new URLSearchParams();
  if (filters.productionOrderId) qs.set("productionOrderId", filters.productionOrderId);
  if (filters.discoveryStationCode)
    qs.set("discoveryStationCode", filters.discoveryStationCode);
  if (filters.originStationCode)
    qs.set("originStationCode", filters.originStationCode);
  if (filters.status) qs.set("status", filters.status);
  if (filters.rootCause) qs.set("rootCause", filters.rootCause);
  if (filters.search) qs.set("search", filters.search);
  const queryStr = qs.toString();
  return apiFetch<DefectDossierListResponse>(
    `/wood-industry/defects${queryStr ? `?${queryStr}` : ""}`,
  );
}

function defaultReportDefect(
  payload: ReportDefectPayload,
): Promise<DefectDossierItem> {
  return apiFetch<DefectDossierItem>("/wood-industry/defects", {
    method: "POST",
    body: payload,
  });
}

function defaultReviewDefect(
  id: string,
  payload: ReviewDefectPayload,
): Promise<DefectDossierItem> {
  return apiFetch<DefectDossierItem>(
    `/wood-industry/defects/${encodeURIComponent(id)}/review`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

function defaultFetchPieceTimeline(
  barcode: string,
): Promise<PieceTimelineResponse> {
  return apiFetch<PieceTimelineResponse>(
    `/wood-industry/pieces/${encodeURIComponent(barcode)}/timeline`,
  );
}

function statusBadgeVariant(
  status: string,
): "default" | "secondary" | "destructive" | "success" | "warning" | "outline" {
  switch (status) {
    case "REPORTED":
      return "warning";
    case "UNDER_REVIEW":
      return "default";
    case "CONFIRMED":
      return "destructive";
    case "RESOLVED":
    case "CLOSED":
      return "success";
    case "DISMISSED":
      return "secondary";
    default:
      return "outline";
  }
}

function severityBadgeVariant(
  severity: string,
): "default" | "secondary" | "destructive" | "warning" | "outline" {
  switch (severity) {
    case "CRITICAL":
    case "HIGH":
      return "destructive";
    case "MEDIUM":
      return "warning";
    case "LOW":
      return "secondary";
    default:
      return "outline";
  }
}

function formatCostDisplay(dossier: DefectDossierItem): {
  text: string;
  isMissing: boolean;
} {
  if (dossier.totalDefectCost === null || dossier.totalDefectCost === undefined) {
    return { text: "ثبت نشده", isMissing: true };
  }
  if (!dossier.reviewedAt && dossier.totalDefectCost === 0) {
    return { text: "در انتظار برآورد", isMissing: true };
  }
  return {
    text: `${formatNumberFa(dossier.totalDefectCost)} ریال`,
    isMissing: false,
  };
}

export function DefectDossierPanel({
  productionOrderId,
  productionOrderCode,
  defaultDiscoveryStationCode = "ASSM",
  defaultPartId,
  defaultPieceBarcode,
  defaultPieceIndex,
  canSupervise,
  availableUsers = [],
  availableOrders = [],
  onFetchDefects,
  onReportDefect,
  onReviewDefect,
  onFetchPieceTimeline,
  className,
}: DefectDossierPanelProps) {
  const authUser = useAuthStore((s) => s.user);
  const effectiveCanSupervise = React.useMemo(() => {
    if (typeof canSupervise === "boolean") return canSupervise;
    if (!authUser) return false;
    if (authUser.role === "ADMIN" || authUser.role === "MANAGER") return true;
    const perms = Array.isArray(authUser.permissions) ? authUser.permissions : [];
    return (
      perms.includes("*") ||
      perms.includes("workshop:supervisor") ||
      perms.includes("workshop:manage")
    );
  }, [canSupervise, authUser]);

  const fetchDefectsFn = onFetchDefects ?? defaultFetchDefects;
  const reportDefectFn = onReportDefect ?? defaultReportDefect;
  const reviewDefectFn = onReviewDefect ?? defaultReviewDefect;
  const fetchTimelineFn = onFetchPieceTimeline ?? defaultFetchPieceTimeline;

  // فیلترها
  const [searchTerm, setSearchTerm] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [causeFilter, setCauseFilter] = React.useState("");
  const [discoveryFilter, setDiscoveryFilter] = React.useState("");

  // وضعیت داده
  const [loading, setLoading] = React.useState(true);
  const [unauthorized, setUnauthorized] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<DefectDossierItem[]>([]);
  const [total, setTotal] = React.useState<number | null>(null);
  const [summary, setSummary] =
    React.useState<DefectDossierListResponse["summary"]>(null);
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>(
    {},
  );

  // دیالوگ ثبت گزارش اولیه (بدون هیچ فیلد مقصر / انتساب فردی)
  const [reportOpen, setReportOpen] = React.useState(false);
  const [reportOrderId, setReportOrderId] = React.useState(
    productionOrderId ?? availableOrders[0]?.id ?? "",
  );
  const [reportDiscoveryStation, setReportDiscoveryStation] = React.useState(
    defaultDiscoveryStationCode,
  );
  const [reportOriginStation, setReportOriginStation] = React.useState("");
  React.useEffect(() => {
    if (defaultDiscoveryStationCode) {
      setReportDiscoveryStation(defaultDiscoveryStationCode);
    }
  }, [defaultDiscoveryStationCode]);
  const [reportSymptom, setReportSymptom] =
    React.useState<DefectSymptomCode>("SAW_CHIP");
  const [reportSeverity, setReportSeverity] =
    React.useState<DefectSeverity>("MEDIUM");
  const [reportPieceBarcode, setReportPieceBarcode] = React.useState(
    defaultPieceBarcode ?? "",
  );
  const [reportDescription, setReportDescription] = React.useState("");
  const [reportPhotosText, setReportPhotosText] = React.useState("");
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [reportSubmitting, setReportSubmitting] = React.useState(false);
  const [reportError, setReportError] = React.useState<string | null>(null);

  // دیالوگ بررسی / اصلاح تصمیم سرپرست
  const [reviewTarget, setReviewTarget] =
    React.useState<DefectDossierItem | null>(null);
  const [reviewStatus, setReviewStatus] =
    React.useState<DefectReviewStatus>("CONFIRMED");
  const [reviewRootCause, setReviewRootCause] =
    React.useState<DefectRootCause>("UNKNOWN");
  const [reviewAttribution, setReviewAttribution] =
    React.useState<DefectAttributionStatus>("NO_INDIVIDUAL_FAULT");
  const [reviewOriginStation, setReviewOriginStation] = React.useState("");
  const [reviewReworkStation, setReviewReworkStation] = React.useState("");
  const [reviewResponsibleUserId, setReviewResponsibleUserId] =
    React.useState("");
  const [reviewDisposition, setReviewDisposition] =
    React.useState<string>("REWORK");
  const [reviewEvidenceSummary, setReviewEvidenceSummary] = React.useState("");
  const [reviewHasEvidence, setReviewHasEvidence] = React.useState(false);
  const [reviewResolutionNote, setReviewResolutionNote] = React.useState("");
  const [reviewNote, setReviewNote] = React.useState("");
  const [reviewReworkMinutes, setReviewReworkMinutes] = React.useState("0");
  const [reviewMaterialScrapCost, setReviewMaterialScrapCost] =
    React.useState("0");
  const [reviewReworkLaborCost, setReviewReworkLaborCost] = React.useState("0");
  const [reviewOverheadCost, setReviewOverheadCost] = React.useState("0");
  const [reviewSubmitting, setReviewSubmitting] = React.useState(false);
  const [reviewError, setReviewError] = React.useState<string | null>(null);

  // دیالوگ خط زمانی قطعه فیزیکی
  const [timelineOpen, setTimelineOpen] = React.useState(false);
  const [timelineLoading, setTimelineLoading] = React.useState(false);
  const [timelineError, setTimelineError] = React.useState<string | null>(null);
  const [timelineData, setTimelineData] =
    React.useState<PieceTimelineResponse | null>(null);

  const stationOptions = React.useMemo(() => {
    const list = [...WORKSHOP_STATION_REGISTRY];
    const seen = new Set<string>(list.map((s) => s.code));
    for (const raw of [
      defaultDiscoveryStationCode,
      discoveryFilter,
      reportDiscoveryStation,
      reportOriginStation,
      reviewOriginStation,
      reviewReworkStation,
    ]) {
      const code = raw?.trim();
      if (code && !seen.has(code)) {
        seen.add(code);
        list.push({ code, nameFa: stationLabelFa(code) || code } as (typeof list)[number]);
      }
    }
    return list;
  }, [
    defaultDiscoveryStationCode,
    discoveryFilter,
    reportDiscoveryStation,
    reportOriginStation,
    reviewOriginStation,
    reviewReworkStation,
  ]);

  const fetchSeqRef = React.useRef(0);
  const listStateRef = React.useRef<{
    items: DefectDossierItem[];
    total: number | null;
    summary: DefectDossierListResponse["summary"];
  }>({ items: [], total: null, summary: null });

  const commitListState = React.useCallback(
    (
      nextItems: DefectDossierItem[],
      nextTotal: number | null,
      nextSummary: DefectDossierListResponse["summary"],
    ) => {
      listStateRef.current = {
        items: nextItems,
        total: nextTotal,
        summary: nextSummary,
      };
      setItems(nextItems);
      setTotal(nextTotal);
      setSummary(nextSummary);
    },
    [],
  );

  const mergeWithMutationResult = React.useCallback(
    (
      baseList: DefectDossierItem[],
      baseTotal: number | null,
      baseSummary: DefectDossierListResponse["summary"],
      mutated: DefectDossierItem,
    ): {
      nextItems: DefectDossierItem[];
      nextTotal: number;
      nextSummary: NonNullable<DefectDossierListResponse["summary"]>;
    } => {
      const isOpen = (status: string) =>
        status === "REPORTED" ||
        status === "UNDER_REVIEW" ||
        status === "CONFIRMED";
      const existing = baseList.find((i) => i.id === mutated.id);
      const mergedItem =
        existing && (existing.version ?? 0) > (mutated.version ?? 0)
          ? existing
          : mutated;
      const nextItems = existing
        ? baseList.map((item) => (item.id === mutated.id ? mergedItem : item))
        : [mergedItem, ...baseList];

      const nextTotal = existing
        ? typeof baseTotal === "number"
          ? Math.max(nextItems.length, baseTotal)
          : nextItems.length
        : typeof baseTotal === "number"
          ? Math.max(nextItems.length, baseTotal + 1)
          : nextItems.length;

      let nextSummary: NonNullable<DefectDossierListResponse["summary"]>;
      if (baseSummary && nextTotal > nextItems.length) {
        const costDelta =
          (Number(mergedItem.totalDefectCost) || 0) -
          (existing ? Number(existing.totalDefectCost) || 0 : 0);
        const openDelta =
          (isOpen(mergedItem.status) ? 1 : 0) -
          (existing && isOpen(existing.status) ? 1 : 0);
        const confirmedDelta =
          (mergedItem.attributionStatus === "CONFIRMED" ? 1 : 0) -
          (existing?.attributionStatus === "CONFIRMED" ? 1 : 0);
        const noFaultDelta =
          (mergedItem.attributionStatus === "NO_INDIVIDUAL_FAULT" ? 1 : 0) -
          (existing?.attributionStatus === "NO_INDIVIDUAL_FAULT" ? 1 : 0);
        nextSummary = {
          costCurrency: baseSummary.costCurrency,
          totalCost: Math.max(0, (Number(baseSummary.totalCost) || 0) + costDelta),
          openCount: Math.max(0, (Number(baseSummary.openCount) || 0) + openDelta),
          confirmedAttributionCount: Math.max(
            0,
            (Number(baseSummary.confirmedAttributionCount) || 0) + confirmedDelta,
          ),
          noIndividualFaultCount: Math.max(
            0,
            (Number(baseSummary.noIndividualFaultCount) || 0) + noFaultDelta,
          ),
        };
      } else {
        nextSummary = {
          costCurrency: baseSummary?.costCurrency,
          totalCost: nextItems.reduce(
            (sum, d) => sum + (Number(d.totalDefectCost) || 0),
            0,
          ),
          openCount: nextItems.filter((d) => isOpen(d.status)).length,
          confirmedAttributionCount: nextItems.filter(
            (d) => d.attributionStatus === "CONFIRMED",
          ).length,
          noIndividualFaultCount: nextItems.filter(
            (d) => d.attributionStatus === "NO_INDIVIDUAL_FAULT",
          ).length,
        };
      }
      return { nextItems, nextTotal, nextSummary };
    },
    [],
  );

  const loadDefects = React.useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setErrorMsg(null);
    setUnauthorized(false);
    try {
      const res = await fetchDefectsFn({
        productionOrderId,
        discoveryStationCode: discoveryFilter || undefined,
        status: statusFilter || undefined,
        rootCause: causeFilter || undefined,
        search: searchTerm.trim() || undefined,
      });
      if (seq !== fetchSeqRef.current) return null;
      const fetched = Array.isArray(res?.items) ? res.items : [];
      const nextTotal = typeof res?.total === "number" ? res.total : fetched.length;
      commitListState(fetched, nextTotal, res?.summary ?? null);
      return fetched;
    } catch (err) {
      if (seq !== fetchSeqRef.current) return null;
      if (isForbiddenError(err)) {
        setUnauthorized(true);
      } else {
        setErrorMsg(getErrorMessage(err));
      }
      commitListState([], null, null);
      return null;
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    fetchDefectsFn,
    productionOrderId,
    discoveryFilter,
    statusFilter,
    causeFilter,
    searchTerm,
    commitListState,
  ]);

  React.useEffect(() => {
    void loadDefects();
  }, [loadDefects]);

  const openReportDialog = () => {
    setReportOrderId(productionOrderId ?? availableOrders[0]?.id ?? "");
    setReportDiscoveryStation(defaultDiscoveryStationCode);
    setReportOriginStation("");
    setReportSymptom("SAW_CHIP");
    setReportSeverity("MEDIUM");
    setReportPieceBarcode(defaultPieceBarcode ?? "");
    setReportDescription("");
    setReportPhotosText("");
    setReportError(null);
    setReportOpen(true);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportError(null);

    const trimmedOrderId = reportOrderId.trim();
    const trimmedDesc = reportDescription.trim();
    if (!trimmedOrderId) {
      setReportError("انتخاب یا وارد کردن سفارش تولید الزامی است.");
      return;
    }
    if (!reportDiscoveryStation) {
      setReportError("ایستگاه محل کشف خرابی الزامی است.");
      return;
    }
    if (!trimmedDesc) {
      setReportError("شرح مشاهده‌شده خرابی الزامی است.");
      return;
    }

    const photos = reportPhotosText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setReportSubmitting(true);
    try {
      const created = await reportDefectFn({
        productionOrderId: trimmedOrderId,
        partId: defaultPartId,
        pieceIndex: defaultPieceIndex,
        pieceBarcode: reportPieceBarcode.trim() || undefined,
        discoveryStationCode: reportDiscoveryStation,
        originStationCode: reportOriginStation || undefined,
        symptomCode: reportSymptom,
        severity: reportSeverity,
        description: trimmedDesc,
        evidencePhotos: photos.length > 0 ? photos : undefined,
      });
      const mutationSeq = ++fetchSeqRef.current;
      const cur = listStateRef.current;
      const optimistic = mergeWithMutationResult(
        cur.items,
        cur.total,
        cur.summary,
        created,
      );
      setLoading(false);
      setErrorMsg(null);
      setUnauthorized(false);
      commitListState(
        optimistic.nextItems,
        optimistic.nextTotal,
        optimistic.nextSummary,
      );
      setReportOpen(false);
      // بازخوانی آرام از سرور با حفظ رکورد ثبت‌شده (جلوگیری از بازنویسی توسط پاسخ قدیمی/شبیه‌ساز)
      try {
        const res = await fetchDefectsFn({
          productionOrderId,
          discoveryStationCode: discoveryFilter || undefined,
          status: statusFilter || undefined,
          rootCause: causeFilter || undefined,
          search: searchTerm.trim() || undefined,
        });
        if (mutationSeq !== fetchSeqRef.current) return;
        const fetched = Array.isArray(res?.items) ? res.items : [];
        const serverHasCreated = fetched.some((i) => i.id === created.id);
        const merged = mergeWithMutationResult(
          fetched,
          typeof res?.total === "number" ? res.total : fetched.length,
          res?.summary ?? null,
          created,
        );
        commitListState(
          merged.nextItems,
          merged.nextTotal,
          serverHasCreated && res?.summary ? res.summary : merged.nextSummary,
        );
      } catch {
        /* لیست خوش‌بینانه حفظ می‌شود */
      }
    } catch (err) {
      setReportError(getErrorMessage(err));
    } finally {
      setReportSubmitting(false);
    }
  };

  const openReviewDialog = (dossier: DefectDossierItem) => {
    setReviewTarget(dossier);
    setReviewStatus(
      dossier.status === "REPORTED"
        ? "CONFIRMED"
        : ((dossier.status as DefectReviewStatus) || "CONFIRMED"),
    );
    const initialCause = (dossier.rootCause as DefectRootCause) || "UNKNOWN";
    setReviewRootCause(initialCause);
    const initialAttr =
      (dossier.attributionStatus as DefectAttributionStatus) ||
      (initialCause === "WORKMANSHIP" ? "UNCONFIRMED" : "NO_INDIVIDUAL_FAULT");
    setReviewAttribution(initialAttr);
    setReviewOriginStation(dossier.originStationCode ?? "");
    setReviewReworkStation(
      dossier.reworkTargetStationCode ?? dossier.originStationCode ?? "",
    );
    setReviewResponsibleUserId(dossier.responsibleUserId ?? "");
    setReviewDisposition(dossier.disposition ?? "REWORK");
    setReviewEvidenceSummary(dossier.evidenceSummary ?? "");
    setReviewHasEvidence(Boolean(dossier.hasEvidence));
    setReviewResolutionNote(dossier.resolutionNote ?? "");
    setReviewNote("");
    setReviewReworkMinutes(String(dossier.reworkMinutes ?? 0));
    setReviewMaterialScrapCost(String(dossier.materialScrapCost ?? 0));
    setReviewReworkLaborCost(String(dossier.reworkLaborCost ?? 0));
    setReviewOverheadCost(String(dossier.overheadCost ?? 0));
    setReviewError(null);
  };

  // قوانین اصل ۷ در فرم بررسی سرپرست: انتخاب فرد مسئول فقط در WORKMANSHIP + شواهد مستند
  const reviewHasDocumentedEvidence = React.useMemo(() => {
    const existingPhotosCount = reviewTarget?.evidencePhotos?.length ?? 0;
    return (
      reviewHasEvidence ||
      reviewEvidenceSummary.trim().length > 0 ||
      existingPhotosCount > 0
    );
  }, [reviewHasEvidence, reviewEvidenceSummary, reviewTarget]);

  const canAttributeIndividual =
    reviewRootCause === "WORKMANSHIP" && reviewHasDocumentedEvidence;

  const handleReviewCauseChange = (nextCause: DefectRootCause) => {
    setReviewRootCause(nextCause);
    if (nextCause !== "WORKMANSHIP") {
      setReviewResponsibleUserId("");
      if (reviewAttribution === "CONFIRMED") {
        setReviewAttribution("NO_INDIVIDUAL_FAULT");
      }
    }
  };

  const reviewCandidateUsers = React.useMemo(() => {
    const map = new Map<string, DefectDossierUserBrief>();
    for (const u of availableUsers) {
      if (u?.id) map.set(u.id, u);
    }
    if (reviewTarget?.executor?.id) {
      map.set(reviewTarget.executor.id, reviewTarget.executor);
    }
    if (reviewTarget?.responsible?.id) {
      map.set(reviewTarget.responsible.id, reviewTarget.responsible);
    }
    for (const col of reviewTarget?.collaborators ?? []) {
      if (col?.id) map.set(col.id, col);
    }
    return Array.from(map.values());
  }, [availableUsers, reviewTarget]);

  const previewTotalCost = React.useMemo(() => {
    const m = Math.max(0, Number(reviewMaterialScrapCost) || 0);
    const l = Math.max(0, Number(reviewReworkLaborCost) || 0);
    const o = Math.max(0, Number(reviewOverheadCost) || 0);
    return m + l + o;
  }, [reviewMaterialScrapCost, reviewReworkLaborCost, reviewOverheadCost]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setReviewError(null);

    const effectiveAttr: DefectAttributionStatus =
      reviewAttribution === "CONFIRMED" && !canAttributeIndividual
        ? reviewRootCause === "WORKMANSHIP"
          ? "UNCONFIRMED"
          : "NO_INDIVIDUAL_FAULT"
        : reviewAttribution;

    if (reviewAttribution === "CONFIRMED" && !canAttributeIndividual) {
      setReviewError(
        reviewRootCause !== "WORKMANSHIP"
          ? "انتساب مسئولیت فردی تنها در علت «خطای اجرایی / اپراتور» مجاز است."
          : "انتساب مسئولیت به فرد بدون ثبت شواهد یا مدرک بررسی مجاز نیست.",
      );
      return;
    }

    if (effectiveAttr === "CONFIRMED" && !reviewResponsibleUserId.trim()) {
      setReviewError("برای وضعیت مسئولیت تأییدشده، انتخاب فرد مسئول الزامی است.");
      return;
    }

    setReviewSubmitting(true);
    try {
      const updated = await reviewDefectFn(reviewTarget.id, {
        status: reviewStatus,
        rootCause: reviewRootCause,
        attributionStatus: effectiveAttr,
        originStationCode: reviewOriginStation || null,
        reworkTargetStationCode: reviewReworkStation || null,
        responsibleUserId:
          effectiveAttr === "CONFIRMED"
            ? reviewResponsibleUserId.trim() || null
            : null,
        disposition: (reviewDisposition as DefectDisposition) || null,
        evidenceSummary: reviewEvidenceSummary.trim() || null,
        hasEvidence: reviewHasDocumentedEvidence,
        resolutionNote: reviewResolutionNote.trim() || null,
        reworkMinutes: Math.max(0, Math.round(Number(reviewReworkMinutes) || 0)),
        materialScrapCost: Math.max(0, Number(reviewMaterialScrapCost) || 0),
        reworkLaborCost: Math.max(0, Number(reviewReworkLaborCost) || 0),
        overheadCost: Math.max(0, Number(reviewOverheadCost) || 0),
        expectedVersion: reviewTarget.version,
        note: reviewNote.trim() || undefined,
      });

      const mutationSeq = ++fetchSeqRef.current;
      const cur = listStateRef.current;
      const optimistic = mergeWithMutationResult(
        cur.items,
        cur.total,
        cur.summary,
        updated,
      );
      setLoading(false);
      setErrorMsg(null);
      setUnauthorized(false);
      commitListState(
        optimistic.nextItems,
        optimistic.nextTotal,
        optimistic.nextSummary,
      );
      setReviewTarget(null);
      try {
        const res = await fetchDefectsFn({
          productionOrderId,
          discoveryStationCode: discoveryFilter || undefined,
          status: statusFilter || undefined,
          rootCause: causeFilter || undefined,
          search: searchTerm.trim() || undefined,
        });
        if (mutationSeq !== fetchSeqRef.current) return;
        const fetched = Array.isArray(res?.items) ? res.items : [];
        const serverItem = fetched.find((i) => i.id === updated.id);
        const serverUpToDate =
          serverItem && (serverItem.version ?? 0) >= (updated.version ?? 0);
        const merged = mergeWithMutationResult(
          fetched,
          typeof res?.total === "number" ? res.total : fetched.length,
          res?.summary ?? null,
          updated,
        );
        commitListState(
          merged.nextItems,
          merged.nextTotal,
          serverUpToDate && res?.summary ? res.summary : merged.nextSummary,
        );
      } catch {
        /* وضعیت تأییدشده حفظ می‌شود */
      }
    } catch (err) {
      setReviewError(getErrorMessage(err));
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleOpenTimeline = async (barcode: string) => {
    setTimelineOpen(true);
    setTimelineLoading(true);
    setTimelineError(null);
    setTimelineData(null);
    try {
      const data = await fetchTimelineFn(barcode);
      setTimelineData(data);
    } catch (err) {
      setTimelineError(getErrorMessage(err));
    } finally {
      setTimelineLoading(false);
    }
  };

  return (
    <section
      dir="rtl"
      className={cn(
        "flex flex-col gap-4 rounded-[18px] border border-[var(--separator)] bg-card/90 p-4 sm:p-5",
        className,
      )}
    >
      {/* هدر پنل */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-5 text-warning" />
            <h2 className="text-[16px] font-semibold text-foreground">
              پرونده مشترک خرابی و ردیابی کیفیت
            </h2>
            {productionOrderCode ? (
              <Badge variant="outline" className="font-mono text-[11px]">
                سفارش {toFa(productionOrderCode)}
              </Badge>
            ) : null}
          </div>
          <p className="text-[12.5px] text-muted-foreground">
            تفکیک ایستگاه محل کشف و محل ایجاد عیب؛ ثبت گزارش اولیه بدون مقصرپنداری
            و بررسی مستند توسط سرپرست کارگاه
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadDefects()}
            disabled={loading}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            بروزرسانی
          </Button>
          {!unauthorized ? (
            <Button type="button" size="sm" onClick={openReportDialog}>
              <Plus className="size-4" />
              ثبت گزارش خرابی جدید
            </Button>
          ) : null}
        </div>
      </div>

      {/* کارت‌های خلاصه (فقط وقتی داده مجاز و بارگذاری شده باشد — هرگز داده ناموجود به‌عنوان ۰ نمایش داده نمی‌شود) */}
      {!loading && !unauthorized && !errorMsg && total !== null ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-[12px] border border-[var(--separator)] bg-muted/35 p-3">
            <div className="text-[11.5px] text-muted-foreground">
              کل پرونده‌ها
            </div>
            <div className="mt-1 text-[16px] font-semibold text-foreground">
              {toFa(total)} پرونده
            </div>
          </div>
          <div className="rounded-[12px] border border-[var(--separator)] bg-muted/35 p-3">
            <div className="text-[11.5px] text-muted-foreground">
              پرونده‌های باز
            </div>
            <div className="mt-1 text-[16px] font-semibold text-foreground">
              {summary?.openCount != null ? `${toFa(summary.openCount)} مورد` : "—"}
            </div>
          </div>
          <div className="rounded-[12px] border border-[var(--separator)] bg-muted/35 p-3">
            <div className="text-[11.5px] text-muted-foreground">
              علل غیرفردی (دستگاه/متریال/...)
            </div>
            <div className="mt-1 text-[16px] font-semibold text-foreground">
              {summary?.noIndividualFaultCount != null
                ? `${toFa(summary.noIndividualFaultCount)} مورد`
                : "—"}
            </div>
          </div>
          <div className="rounded-[12px] border border-[var(--separator)] bg-muted/35 p-3">
            <div className="text-[11.5px] text-muted-foreground">
              برآورد کل هزینه خرابی
            </div>
            <div className="mt-1 text-[15px] font-semibold text-foreground">
              {summary?.totalCost != null
                ? `${formatNumberFa(summary.totalCost)} ریال`
                : "ثبت نشده"}
            </div>
          </div>
        </div>
      ) : null}

      {/* نوار فیلتر */}
      {!unauthorized ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 start-2.5 size-4 text-muted-foreground" />
            <Input
              aria-label="جستجوی پرونده خرابی"
              placeholder="جستجو در شماره پرونده، بارکد، شرح..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="ps-8 text-[13px]"
            />
          </div>

          <select
            aria-label="فیلتر ایستگاه کشف"
            className={SELECT_CLASS}
            value={discoveryFilter}
            onChange={(e) => setDiscoveryFilter(e.target.value)}
          >
            <option value="">همه ایستگاه‌های کشف</option>
            {stationOptions.map((st) => (
              <option key={st.code} value={st.code}>
                {st.nameFa}
              </option>
            ))}
          </select>

          <select
            aria-label="فیلتر وضعیت پرونده"
            className={SELECT_CLASS}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">همه وضعیت‌ها</option>
            {(Object.keys(DEFECT_STATUS_LABELS_FA) as DefectStatus[]).map(
              (st) => (
                <option key={st} value={st}>
                  {DEFECT_STATUS_LABELS_FA[st]}
                </option>
              ),
            )}
          </select>

          <select
            aria-label="فیلتر علت ریشه‌ای"
            className={SELECT_CLASS}
            value={causeFilter}
            onChange={(e) => setCauseFilter(e.target.value)}
          >
            <option value="">همه علل ریشه‌ای</option>
            {(Object.keys(DEFECT_ROOT_CAUSE_LABELS_FA) as DefectRootCause[]).map(
              (cause) => (
                <option key={cause} value={cause}>
                  {DEFECT_ROOT_CAUSE_LABELS_FA[cause]}
                </option>
              ),
            )}
          </select>
        </div>
      ) : null}

      {/* وضعیت‌های مجزا: در حال بارگذاری / عدم دسترسی / خطا / خالی / فهرست */}
      {loading ? (
        <div data-testid="defect-loading" className="flex flex-col gap-3">
          <Skeleton className="h-28 w-full rounded-[14px]" />
          <Skeleton className="h-28 w-full rounded-[14px]" />
        </div>
      ) : unauthorized ? (
        <div
          data-testid="defect-unauthorized"
          className="flex flex-col items-center gap-2 rounded-[14px] border border-[var(--separator)] bg-muted/30 p-6 text-center"
        >
          <Lock className="size-7 text-muted-foreground" />
          <div className="text-[14px] font-semibold text-foreground">
            دسترسی به مشاهده پرونده‌های خرابی ندارید
          </div>
          <p className="max-w-md text-[12.5px] text-muted-foreground">
            برای مشاهده یا ثبت پرونده‌های کیفی کارگاه، مجوز دسترسی کارگاه مورد
            نیاز است.
          </p>
        </div>
      ) : errorMsg ? (
        <div
          data-testid="defect-error"
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-destructive/30 bg-destructive/5 p-4"
        >
          <div className="flex items-center gap-2 text-[13px] text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void loadDefects()}
          >
            تلاش مجدد
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div
          data-testid="defect-empty"
          className="flex flex-col items-center gap-2.5 rounded-[14px] border border-dashed border-[var(--separator-strong)] bg-muted/20 p-8 text-center"
        >
          <CheckCircle2 className="size-8 text-muted-foreground/70" />
          <div className="text-[14px] font-semibold text-foreground">
            هنوز پرونده خرابی با این فیلترها ثبت نشده است
          </div>
          <p className="max-w-md text-[12.5px] text-muted-foreground">
            در صورت مشاهده هرگونه ایراد کیفی در خط تولید، گزارش اولیه را بدون
            قضاوت فردی ثبت کنید تا توسط سرپرست بررسی شود.
          </p>
          <Button type="button" size="sm" onClick={openReportDialog}>
            <Plus className="size-4" />
            ثبت گزارش خرابی جدید
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((dossier) => {
            const costDisplay = formatCostDisplay(dossier);
            const isExpanded = Boolean(expandedIds[dossier.id]);
            const eventsCount = dossier.events?.length ?? 0;

            return (
              <article
                key={dossier.id}
                data-testid={`defect-card-${dossier.id}`}
                className="flex flex-col gap-3 rounded-[14px] border border-[var(--separator)] bg-background/70 p-4 transition-colors hover:border-[var(--separator-strong)]"
              >
                {/* سطر اول: شناسه پرونده، سفارش، شدت، وضعیت، دکمه بررسی سرپرست */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-semibold text-foreground">
                      {toFa(dossier.dossierNumber)}
                    </span>
                    <Badge variant={statusBadgeVariant(dossier.status)}>
                      {DEFECT_STATUS_LABELS_FA[dossier.status as DefectStatus] ??
                        dossier.status}
                    </Badge>
                    <Badge variant={severityBadgeVariant(dossier.severity)}>
                      شدت:{" "}
                      {DEFECT_SEVERITY_LABELS_FA[
                        dossier.severity as DefectSeverity
                      ] ?? dossier.severity}
                    </Badge>
                    <Badge variant="outline">
                      {DEFECT_SYMPTOM_LABELS_FA[
                        dossier.symptomCode as DefectSymptomCode
                      ] ?? dossier.symptomCode}
                    </Badge>
                    {dossier.productionOrder?.code ? (
                      <Badge variant="secondary">
                        سفارش {toFa(dossier.productionOrder.code)}
                      </Badge>
                    ) : null}
                    {dossier.pieceBarcode ? (
                      <button
                        type="button"
                        onClick={() =>
                          void handleOpenTimeline(dossier.pieceBarcode!)
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/5 px-2.5 py-0.5 font-mono text-[11px] font-medium text-primary hover:bg-primary/10"
                      >
                        <FileSearch className="size-3" />
                        قطعه {toFa(dossier.pieceBarcode)}
                      </button>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
                      <Clock className="size-3.5" />
                      {faDateTime(dossier.createdAt)}
                    </span>
                    {effectiveCanSupervise ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={dossier.reviewedAt ? "outline" : "default"}
                        onClick={() => openReviewDialog(dossier)}
                      >
                        <ShieldCheck className="size-3.5" />
                        {dossier.reviewedAt ? "اصلاح تصمیم" : "بررسی پرونده"}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* تفکیک شفاف ایستگاه محل کشف و ایستگاه محل ایجاد */}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="default"
                    data-testid={`discovery-badge-${dossier.id}`}
                  >
                    محل کشف: {stationLabelFa(dossier.discoveryStationCode)}
                  </Badge>
                  <Badge
                    variant={dossier.originStationCode ? "warning" : "secondary"}
                    data-testid={`origin-badge-${dossier.id}`}
                  >
                    محل ایجاد:{" "}
                    {dossier.originStationCode
                      ? stationLabelFa(dossier.originStationCode)
                      : "تعیین نشده"}
                  </Badge>
                  <Badge
                    variant="outline"
                    data-testid={`cause-badge-${dossier.id}`}
                  >
                    علت:{" "}
                    {DEFECT_ROOT_CAUSE_LABELS_FA[
                      dossier.rootCause as DefectRootCause
                    ] ?? dossier.rootCause}
                  </Badge>
                  {dossier.disposition ? (
                    <Badge variant="secondary">
                      تصمیم:{" "}
                      {DEFECT_DISPOSITION_LABELS_FA[
                        dossier.disposition as DefectDisposition
                      ] ?? dossier.disposition}
                    </Badge>
                  ) : null}
                </div>

                {/* شرح خرابی */}
                <p className="text-[13px] leading-relaxed text-foreground">
                  {dossier.description}
                </p>

                {/* تفکیک نقش‌ها (گزارش‌دهنده vs مسئول تأییدشده vs سابقه غیرانتسابی مجری) + هزینه ریال */}
                <div className="grid grid-cols-1 gap-2 rounded-[10px] border border-[var(--separator)] bg-muted/25 p-2.5 text-[12px] sm:grid-cols-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] text-muted-foreground">
                      گزارش‌دهنده
                    </span>
                    <span
                      data-testid={`reporter-${dossier.id}`}
                      className="font-medium text-foreground"
                    >
                      {dossier.reporter?.fullName ?? "ثبت نشده"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] text-muted-foreground">
                      مسئول تأییدشده
                    </span>
                    <span
                      data-testid={`responsible-${dossier.id}`}
                      className={cn(
                        "font-medium",
                        dossier.attributionStatus === "CONFIRMED" &&
                          dossier.responsible
                          ? "text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {dossier.attributionStatus === "CONFIRMED" &&
                      dossier.responsible
                        ? dossier.responsible.fullName
                        : dossier.attributionStatus === "NO_INDIVIDUAL_FAULT"
                          ? "بدون انتساب فردی"
                          : "در انتظار بررسی سرپرست"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] text-muted-foreground">
                      مجری ایستگاه مبدأ (سابقه)
                    </span>
                    <span className="font-medium text-foreground/80">
                      {dossier.executor?.fullName ?? "ثبت نشده"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] text-muted-foreground">
                      هزینه خرابی و دوباره‌کاری
                    </span>
                    <span
                      data-testid={`cost-${dossier.id}`}
                      className={cn(
                        "font-semibold",
                        costDisplay.isMissing
                          ? "text-muted-foreground"
                          : "text-foreground",
                      )}
                    >
                      {costDisplay.text}
                    </span>
                  </div>
                </div>

                {/* شواهد یا نتیجه بررسی */}
                {dossier.evidenceSummary || dossier.resolutionNote ? (
                  <div className="flex flex-col gap-1 rounded-[10px] bg-primary/5 px-3 py-2 text-[12px]">
                    {dossier.evidenceSummary ? (
                      <div>
                        <span className="font-semibold text-foreground">
                          شواهد بررسی:{" "}
                        </span>
                        <span className="text-muted-foreground">
                          {dossier.evidenceSummary}
                        </span>
                      </div>
                    ) : null}
                    {dossier.resolutionNote ? (
                      <div>
                        <span className="font-semibold text-foreground">
                          نتیجه و اقدام اصلاحی:{" "}
                        </span>
                        <span className="text-muted-foreground">
                          {dossier.resolutionNote}
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* تاریخچه تغییرناپذیر بررسی و اصلاح تصمیم */}
                {eventsCount > 0 ? (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({
                          ...prev,
                          [dossier.id]: !prev[dossier.id],
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
                    >
                      <History className="size-3.5" />
                      تاریخچه بررسی و اصلاح تصمیم ({toFa(eventsCount)} رویداد)
                      {isExpanded ? (
                        <ChevronUp className="size-3.5" />
                      ) : (
                        <ChevronDown className="size-3.5" />
                      )}
                    </button>

                    {isExpanded ? (
                      <ol className="mt-2 flex flex-col gap-1.5 border-s-2 border-[var(--separator)] ps-3 text-[12px]">
                        {(dossier.events ?? []).map((ev) => (
                          <li key={ev.id} className="flex flex-col gap-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">
                                {EVENT_ACTION_LABELS_FA[ev.action] ?? ev.action}
                              </span>
                              {ev.actor?.fullName ? (
                                <span className="text-muted-foreground">
                                  توسط {ev.actor.fullName}
                                </span>
                              ) : null}
                              <span className="text-[11px] text-muted-foreground">
                                {faDateTime(ev.createdAt)}
                              </span>
                            </div>
                            {ev.previousRootCause &&
                            ev.newRootCause &&
                            ev.previousRootCause !== ev.newRootCause ? (
                              <span className="text-[11.5px] text-muted-foreground">
                                تغییر علت:{" "}
                                {DEFECT_ROOT_CAUSE_LABELS_FA[
                                  ev.previousRootCause as DefectRootCause
                                ] ?? ev.previousRootCause}{" "}
                                ←{" "}
                                {DEFECT_ROOT_CAUSE_LABELS_FA[
                                  ev.newRootCause as DefectRootCause
                                ] ?? ev.newRootCause}
                              </span>
                            ) : null}
                            {ev.note ? (
                              <span className="text-muted-foreground">
                                {ev.note}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {/* دیالوگ ثبت گزارش خرابی جدید (بدون هیچ فیلد مقصرپنداری) */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent dir="rtl" className="overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>ثبت گزارش خرابی جدید</DialogTitle>
            <DialogDescription>
              گزارش اولیه صرفاً جهت ثبت واقعه و پیگیری اصلاح است؛ علت ریشه‌ای و
              مسئولیت تنها پس از بررسی مستند سرپرست مشخص می‌شود و هیچ اثر خودکار
              بر حقوق یا امتیاز ندارد.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSubmitReport}
            data-testid="report-defect-form"
            className="flex flex-col gap-3"
          >
            {!productionOrderId ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="defect-order-id">سفارش تولید</Label>
                {availableOrders.length > 0 ? (
                  <select
                    id="defect-order-id"
                    className={SELECT_CLASS}
                    value={reportOrderId}
                    onChange={(e) => setReportOrderId(e.target.value)}
                    required
                  >
                    <option value="">انتخاب سفارش تولید...</option>
                    {availableOrders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.code}
                        {o.customerName ? ` — ${o.customerName}` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id="defect-order-id"
                    placeholder="شناسه سفارش تولید"
                    value={reportOrderId}
                    onChange={(e) => setReportOrderId(e.target.value)}
                    required
                  />
                )}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="defect-discovery-station">
                  ایستگاه محل کشف عیب *
                </Label>
                <select
                  id="defect-discovery-station"
                  className={SELECT_CLASS}
                  value={reportDiscoveryStation}
                  onChange={(e) => setReportDiscoveryStation(e.target.value)}
                  required
                >
                  {stationOptions.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.nameFa}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="defect-origin-station">
                  ایستگاه احتمالی ایجاد (اختیاری)
                </Label>
                <select
                  id="defect-origin-station"
                  className={SELECT_CLASS}
                  value={reportOriginStation}
                  onChange={(e) => setReportOriginStation(e.target.value)}
                >
                  <option value="">نامشخص / بررسی شود</option>
                  {stationOptions.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.nameFa}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="defect-symptom">نوع علامت / ایراد *</Label>
                <select
                  id="defect-symptom"
                  className={SELECT_CLASS}
                  value={reportSymptom}
                  onChange={(e) =>
                    setReportSymptom(e.target.value as DefectSymptomCode)
                  }
                >
                  {(
                    Object.keys(DEFECT_SYMPTOM_LABELS_FA) as DefectSymptomCode[]
                  ).map((code) => (
                    <option key={code} value={code}>
                      {DEFECT_SYMPTOM_LABELS_FA[code]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="defect-severity">شدت خرابی</Label>
                <select
                  id="defect-severity"
                  className={SELECT_CLASS}
                  value={reportSeverity}
                  onChange={(e) =>
                    setReportSeverity(e.target.value as DefectSeverity)
                  }
                >
                  {(
                    Object.keys(DEFECT_SEVERITY_LABELS_FA) as DefectSeverity[]
                  ).map((sev) => (
                    <option key={sev} value={sev}>
                      {DEFECT_SEVERITY_LABELS_FA[sev]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="defect-piece-barcode">
                بارکد قطعه فیزیکی (اختیاری)
              </Label>
              <Input
                id="defect-piece-barcode"
                dir="ltr"
                placeholder="مثلاً MO-1405-001-P1-1"
                value={reportPieceBarcode}
                onChange={(e) => setReportPieceBarcode(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="defect-description">شرح مشاهده‌شده *</Label>
              <Textarea
                id="defect-description"
                rows={3}
                placeholder="دقیقاً چه ایرادی روی قطعه مشاهده شده است؟"
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="defect-photos">
                  تصاویر مستندات (بارگذاری فایل یا لینک اختیاری)
                </Label>
                <label className="cursor-pointer text-[11px] font-bold text-primary hover:underline">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingPhoto}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setUploadingPhoto(true);
                      setReportError(null);
                      try {
                        const uploaded = await uploadWorkshopQcImage(file);
                        const nextUrl =
                          uploaded?.url ||
                          (uploaded?.id ? `/uploads/photo/${uploaded.id}` : "");
                        if (nextUrl) {
                          setReportPhotosText((prev) =>
                            prev.trim() ? `${prev.trim()}\n${nextUrl}` : nextUrl,
                          );
                        }
                      } catch (err) {
                        setReportError(getErrorMessage(err));
                      } finally {
                        setUploadingPhoto(false);
                      }
                    }}
                  />
                  {uploadingPhoto ? "در حال آپلود..." : "+ بارگذاری تصویر از دستگاه"}
                </label>
              </div>
              <Input
                id="defect-photos"
                dir="ltr"
                placeholder="/uploads/photo/... یا https://..."
                value={reportPhotosText}
                onChange={(e) => setReportPhotosText(e.target.value)}
              />
            </div>

            {reportError ? (
              <div
                role="alert"
                className="rounded-[10px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
              >
                {reportError}
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReportOpen(false)}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={reportSubmitting}>
                {reportSubmitting ? "در حال ثبت..." : "ثبت گزارش اولیه"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* دیالوگ بررسی و اصلاح تصمیم سرپرست کارگاه */}
      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null);
        }}
      >
        <DialogContent
          dir="rtl"
          className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
        >
          <DialogHeader>
            <DialogTitle>
              {reviewTarget?.reviewedAt
                ? `اصلاح تصمیم پرونده ${toFa(reviewTarget.dossierNumber)}`
                : `بررسی پرونده خرابی ${toFa(reviewTarget?.dossierNumber)}`}
            </DialogTitle>
            <DialogDescription>
              انتساب مسئولیت فردی تنها در صورت «خطای اجرایی / اپراتور» و وجود
              شواهد مستند مجاز است. هر تغییر تصمیم در تاریخچه تغییرناپذیر ثبت
              می‌شود.
            </DialogDescription>
          </DialogHeader>

          {reviewTarget ? (
            <form
              onSubmit={handleSubmitReview}
              data-testid="review-defect-form"
              className="flex flex-col gap-3"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-status">وضعیت پرونده</Label>
                  <select
                    id="review-status"
                    className={SELECT_CLASS}
                    value={reviewStatus}
                    onChange={(e) =>
                      setReviewStatus(e.target.value as DefectReviewStatus)
                    }
                  >
                    <option value="UNDER_REVIEW">در حال بررسی سرپرست</option>
                    <option value="CONFIRMED">تأییدشده</option>
                    <option value="RESOLVED">برطرف‌شده</option>
                    <option value="CLOSED">بسته‌شده</option>
                    <option value="DISMISSED">ردشده</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-root-cause">علت ریشه‌ای *</Label>
                  <select
                    id="review-root-cause"
                    className={SELECT_CLASS}
                    value={reviewRootCause}
                    onChange={(e) =>
                      handleReviewCauseChange(e.target.value as DefectRootCause)
                    }
                  >
                    {(
                      Object.keys(
                        DEFECT_ROOT_CAUSE_LABELS_FA,
                      ) as DefectRootCause[]
                    ).map((cause) => (
                      <option key={cause} value={cause}>
                        {DEFECT_ROOT_CAUSE_LABELS_FA[cause]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-origin-station">
                    ایستگاه محل ایجاد عیب
                  </Label>
                  <select
                    id="review-origin-station"
                    className={SELECT_CLASS}
                    value={reviewOriginStation}
                    onChange={(e) => setReviewOriginStation(e.target.value)}
                  >
                    <option value="">نامشخص</option>
                    {stationOptions.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.nameFa}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-rework-station">
                    ایستگاه مقصد دوباره‌کاری
                  </Label>
                  <select
                    id="review-rework-station"
                    className={SELECT_CLASS}
                    value={reviewReworkStation}
                    onChange={(e) => setReviewReworkStation(e.target.value)}
                  >
                    <option value="">نیاز ندارد / نامشخص</option>
                    {stationOptions.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.nameFa}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* شواهد و مستندات بررسی */}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="review-evidence-summary">
                  خلاصه شواهد و مستندات بررسی
                </Label>
                <Textarea
                  id="review-evidence-summary"
                  rows={2}
                  placeholder="نتیجه بررسی فیزیکی، اندازه‌گیری، مقایسه با نقشه یا وضعیت دستگاه..."
                  value={reviewEvidenceSummary}
                  onChange={(e) => setReviewEvidenceSummary(e.target.value)}
                />
                <label className="mt-1 inline-flex items-center gap-2 text-[12.5px] text-foreground">
                  <input
                    type="checkbox"
                    checked={reviewHasEvidence}
                    onChange={(e) => setReviewHasEvidence(e.target.checked)}
                    className="size-4 rounded border-[var(--separator-strong)]"
                  />
                  شواهد و مستندات بررسی (عکس/اندازه‌گیری/گزارش فنی) تأیید شده
                  است
                </label>
              </div>

              {/* وضعیت انتساب و انتخاب مسئول فردی — فقط وقتی WORKMANSHIP + شواهد */}
              <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--separator)] bg-muted/30 p-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-attribution">
                    وضعیت انتساب مسئولیت
                  </Label>
                  <select
                    id="review-attribution"
                    className={SELECT_CLASS}
                    value={reviewAttribution}
                    onChange={(e) =>
                      setReviewAttribution(
                        e.target.value as DefectAttributionStatus,
                      )
                    }
                  >
                    <option value="NO_INDIVIDUAL_FAULT">
                      {DEFECT_ATTRIBUTION_LABELS_FA.NO_INDIVIDUAL_FAULT}
                    </option>
                    <option value="UNCONFIRMED">
                      {DEFECT_ATTRIBUTION_LABELS_FA.UNCONFIRMED}
                    </option>
                    <option
                      value="CONFIRMED"
                      disabled={!canAttributeIndividual}
                    >
                      {DEFECT_ATTRIBUTION_LABELS_FA.CONFIRMED}
                    </option>
                  </select>
                </div>

                {canAttributeIndividual ? (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="review-responsible-user">
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="size-3.5 text-primary" />
                        فرد مسئول تأییدشده (پس از بررسی مستند)
                      </span>
                    </Label>
                    <select
                      id="review-responsible-user"
                      className={SELECT_CLASS}
                      value={reviewResponsibleUserId}
                      onChange={(e) => {
                        setReviewResponsibleUserId(e.target.value);
                        if (e.target.value) {
                          setReviewAttribution("CONFIRMED");
                        }
                      }}
                    >
                      <option value="">انتخاب فرد مسئول...</option>
                      {reviewCandidateUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div
                    data-testid="responsible-blocked-hint"
                    className="flex items-start gap-2 rounded-[8px] bg-background/80 p-2 text-[12px] text-muted-foreground"
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                    <span>
                      {reviewRootCause !== "WORKMANSHIP"
                        ? "در علل دستگاه، طراحی، متریال، استهلاک ابزار، جابجایی، تأمین‌کننده یا نامشخص امکان انتساب مسئولیت فردی وجود ندارد."
                        : "برای انتخاب فرد مسئول تأییدشده، ابتدا خلاصه شواهد بررسی را بنویسید یا تیک تأیید مستندات را فعال کنید."}
                    </span>
                  </div>
                )}
              </div>

              {/* تصمیم اجرایی و هزینه‌های تفکیک‌شده (ریال / دقیقه) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-disposition">تصمیم اجرایی</Label>
                  <select
                    id="review-disposition"
                    className={SELECT_CLASS}
                    value={reviewDisposition}
                    onChange={(e) => setReviewDisposition(e.target.value)}
                  >
                    <option value="">تعیین نشده</option>
                    {(
                      Object.keys(
                        DEFECT_DISPOSITION_LABELS_FA,
                      ) as DefectDisposition[]
                    ).map((disp) => (
                      <option key={disp} value={disp}>
                        {DEFECT_DISPOSITION_LABELS_FA[disp]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-rework-minutes">
                    زمان دوباره‌کاری (دقیقه)
                  </Label>
                  <Input
                    id="review-rework-minutes"
                    type="number"
                    min={0}
                    dir="ltr"
                    value={reviewReworkMinutes}
                    onChange={(e) => setReviewReworkMinutes(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-scrap-cost">
                    ضایعات متریال (ریال)
                  </Label>
                  <Input
                    id="review-scrap-cost"
                    type="number"
                    min={0}
                    dir="ltr"
                    value={reviewMaterialScrapCost}
                    onChange={(e) => setReviewMaterialScrapCost(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-labor-cost">
                    دستمزد دوباره‌کاری (ریال)
                  </Label>
                  <Input
                    id="review-labor-cost"
                    type="number"
                    min={0}
                    dir="ltr"
                    value={reviewReworkLaborCost}
                    onChange={(e) => setReviewReworkLaborCost(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-overhead-cost">سربار (ریال)</Label>
                  <Input
                    id="review-overhead-cost"
                    type="number"
                    min={0}
                    dir="ltr"
                    value={reviewOverheadCost}
                    onChange={(e) => setReviewOverheadCost(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-[10px] bg-muted/40 px-3 py-2 text-[12.5px]">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Wrench className="size-3.5" />
                  جمع کل هزینه خرابی
                </span>
                <span className="font-semibold text-foreground">
                  {formatNumberFa(previewTotalCost)} ریال
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="review-resolution-note">
                  نتیجه بررسی و راه‌حل اصلاحی
                </Label>
                <Textarea
                  id="review-resolution-note"
                  rows={2}
                  placeholder="اقدام اصلاحی انجام‌شده برای جلوگیری از تکرار..."
                  value={reviewResolutionNote}
                  onChange={(e) => setReviewResolutionNote(e.target.value)}
                />
              </div>

              {reviewTarget.reviewedAt ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="review-revision-note">
                    دلیل اصلاح تصمیم قبلی
                  </Label>
                  <Input
                    id="review-revision-note"
                    placeholder="چرا تصمیم قبلی اصلاح می‌شود؟"
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                  />
                </div>
              ) : null}

              {reviewError ? (
                <div
                  role="alert"
                  className="rounded-[10px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
                >
                  {reviewError}
                </div>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReviewTarget(null)}
                >
                  انصراف
                </Button>
                <Button type="submit" disabled={reviewSubmitting}>
                  {reviewSubmitting
                    ? "در حال ذخیره..."
                    : reviewTarget.reviewedAt
                      ? "ثبت اصلاح تصمیم"
                      : "ثبت تصمیم بررسی"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* دیالوگ خط زمانی یکپارچه قطعه فیزیکی */}
      <Dialog open={timelineOpen} onOpenChange={setTimelineOpen}>
        <DialogContent
          dir="rtl"
          className="max-h-[85dvh] overflow-y-auto sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>خط زمانی قطعه فیزیکی</DialogTitle>
            <DialogDescription>
              تاریخچه یکپارچه چاپ برچسب، اسکن، تحویل ایستگاه، مونتاژ و پرونده‌های
              خرابی
            </DialogDescription>
          </DialogHeader>

          {timelineLoading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-14 w-full rounded-[10px]" />
              <Skeleton className="h-14 w-full rounded-[10px]" />
            </div>
          ) : timelineError ? (
            <div
              role="alert"
              className="rounded-[10px] border border-destructive/30 bg-destructive/10 p-3 text-[12.5px] text-destructive"
            >
              {timelineError}
            </div>
          ) : timelineData ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-muted/40 p-2.5 text-[12px]">
                <span className="font-mono font-semibold">
                  {toFa(timelineData.pieceBarcode)}
                </span>
                {timelineData.part?.partName ? (
                  <Badge variant="outline">{timelineData.part.partName}</Badge>
                ) : null}
                {timelineData.productionOrder?.code ? (
                  <Badge variant="secondary">
                    سفارش {toFa(timelineData.productionOrder.code)}
                  </Badge>
                ) : null}
              </div>

              {timelineData.timeline.length === 0 ? (
                <p className="py-4 text-center text-[12.5px] text-muted-foreground">
                  رویدادی برای این قطعه ثبت نشده است.
                </p>
              ) : (
                <ol className="flex flex-col gap-2 border-s-2 border-[var(--separator)] ps-3">
                  {timelineData.timeline.map((ev) => (
                    <li
                      key={ev.id}
                      className="rounded-[10px] border border-[var(--separator)] bg-card p-2.5 text-[12px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-semibold text-foreground">
                          {ev.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {faDateTime(ev.timestamp)}
                        </span>
                      </div>
                      {ev.subtitle ? (
                        <p className="mt-1 text-muted-foreground">
                          {ev.subtitle}
                        </p>
                      ) : null}
                      {ev.actorName ? (
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          مجری/ثبت‌کننده: {ev.actorName}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
