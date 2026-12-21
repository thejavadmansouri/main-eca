"use client";

import { planDoorOperations } from "@/lib/wood-door-operations";
import { planSheets } from "@/lib/wood-sheet-plan";
import { uuid } from "@/lib/uuid";
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Building2,
  BadgePercent,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  Factory,
  FileCheck2,
  FileEdit,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderOpen,
  FolderTree,
  HardHat,
  HelpCircle,
  Layers,
  LayoutGrid,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  PackageCheck,
  Percent,
  Phone,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCw,
  Ruler,
  Save,
  Scissors,
  Search,
  Send,
  Settings2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  User,
  UserCheck,
  Users,
  Warehouse,
  Wrench,
  X,
  Printer,
  Split,
} from "lucide-react";
import { toast } from "sonner";

import * as woodApi from "@/lib/api";
import {
  compileStudioDraft,
  createWoodProductionOrder,
  createCustomer,
  searchCustomers,
  getCustomer,
  lookupCustomer,
  getWarehouses,
  checkFormulaStock,
  type WoodMaterialStockCheckItem,
  sendTrackingLinkSms,
  getWorkshopServiceRates, saveWorkshopServiceRate, type WorkshopServiceRate,
  getBoms,
  getBomById,
  getShopSettings,
  getActiveCustomerCategories,
  getOffcuts,
} from "@/lib/api";
import {
  compileStudioDraftIncremental,
  compileStudioDraftToOrderPlan,
  createIncrementalCompileCache,
  type CanonicalOrderPlan,
  type DfmIssue,
  type IncrementalCompileCache,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import type { AutosaveStatus } from "./door-facade-studio/ProjectDefaultsBar";
import { formatDfmIssueFa } from "./door-facade-studio/dfm-messages-fa";
import { StudioOrderSummaryTable } from "./door-facade-studio/StudioOrderSummaryTable";
import { useStudioStore } from "./door-facade-studio/studio-store";
import {
  buildCompileStudioDraftPayload,
  createDefaultStudioDraftForWizard,
  isStudioDraftActive,
  shouldDefaultToDoorFacadeStudio,
  studioPlanToWizardCustomUnits,
  studioPlanToWizardNestingParts,
} from "./door-facade-studio/studio-wizard-adapter";
import { useAuthStore } from "@/lib/auth-store";
import {
  ContextualNotice,
  evaluateOrderPostSubmitStatus,
  type OrderStatusGuidance,
} from "./order-wizard-guide";
import { OrderOfficialInvoiceDialog, type OfficialInvoiceData, type InvoiceItem } from "./order-official-invoice-dialog";
import { CustomerDossierDialog } from "./customer-dossier-dialog";
import {
  OrderDraftsDialog,
  clearLocalEmergencyDraft,
  hasMeaningfulQuickEntrySnapshot,
  hasMeaningfulStudioSnapshot,
  readLocalEmergencyDraft,
  writeLocalEmergencyDraft,
  type LocalEmergencyDraftEntry,
} from "./order-drafts-manager";
import { type CustomPartItem, type TechnicalReadinessStatus } from "@/lib/wood-order-types";
import {
  TestBlumStep2Container,
  DEFAULT_SAW_OPTIMIZER_STATE,
  customPartToRawPart,
  isNestableCustomPart,
  isNestableRawPart,
  rawPartToCustomPart,
  sanitizeStudioDesignSnapshot,
  sawStateToNestingOptions,
  type KardoStep2Metrics,
  type KardoStep2SyncPayload,
  type Step2Mode,
  type Step2UiDraftState,
} from "./test-blum/TestBlumStep2Container";
import type { QuickEntryDraftSnapshot } from "./test-blum/QuickEntryGrid";
import type { SawOptimizerState } from "./test-blum/SawOptimizerToolbar";
import type { RawPartItem } from "./test-blum/edge-deduction";
import { optimizeMultiMaterial, type MultiMaterialNestingResult } from "./test-blum/nesting-engine";
import {
  buildLockedNestingPlan,
  lockedSawStateToSawOptimizerState,
  sawOptimizerStateToLockedSawState,
  type LockedNestingPlanV1,
} from "@/lib/locked-nesting-plan";
import { deduplicateSharedParts } from "@/lib/design-library/apply";
import { CABINET_DOOR_TEMPLATE_CODES, groupDoorRows } from "@/lib/design-library/door-row";
import { partSnapshot } from "@/lib/design-library";
import {
  applyDoorMetadataToSnapshot,
  extractDoorPartMetadata,
} from "@/lib/door-spec-metadata";
import {
  attachRouteStepsToSnapshot,
  edgeBandValue,
  snapshotFromImportedPart,
  workflowStepsToRouteSteps,
} from "@/lib/design-library/imported";
import {
  analyzePieceCncRequirement,
  getStationShortLabelFa,
  normalizeRoutingStationCode,
  resolvePieceRoute,
  sortStationCodesCanonically,
} from "@/lib/piece-routing";
import { ProductSearchSelect } from "@/components/product-search-select";
import { currencyConfig, fromDisplay, toDisplay, unitLabel } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/money-input";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { amount, faDate, faToEn, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  Customer,
  HardwareScope,
  Warehouse as WarehouseType,
  Role,
  WoodOrderDraftSummary,
} from "@/lib/types";

interface ModernOrderWizardProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  sourceLead?: { id: string; customerId?: string | null; contactName: string; contactPhone: string; title: string } | null;
  initialCustomer?: { id: string; fullName: string; phone?: string; address?: string } | null;
  initialDraftId?: string | null;
  initialLocalDraftPayload?: Record<string, any> | null;
  onActiveDraftChange?: (info: { id: string | null; title: string | null }) => void;
}

const WIZARD_STEPS = [
  { id: 1, title: "مشتری و پروژه", subtitle: "طرف قرارداد و محل اجرا", icon: UserCheck },
  { id: 2, title: "مشخصات ساخت", subtitle: "ابعاد، مسیر تولید و مواد", icon: Ruler },
  { id: 3, title: "قیمت و ثبت سفارش", subtitle: "شرایط مالی و تحویل", icon: Receipt },
];

const HARDWARE_SCOPE_OPTIONS: ReadonlyArray<{
  value: HardwareScope;
  title: string;
  subtitle: string;
  routeHint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: "WORKSHOP",
    title: "تأمین و نصب یراق در کارگاه",
    subtitle: "تأمین لولا و یراق‌آلات، لولازنی و مونتاژ کامل در کارگاه",
    routeHint: "شامل ایستگاه مونتاژ کارگاهی",
    icon: Wrench,
  },
  {
    value: "ON_SITE",
    title: "نصب توسط کابینت‌کار در محل پروژه",
    subtitle: "تحویل قطعات آماده؛ نصب لولا و یراق توسط نصاب در محل اجرا",
    routeHint: "بدون ایستگاه مونتاژ کارگاهی",
    icon: HardHat,
  },
  {
    value: "NONE",
    title: "بدون لولا و یراق‌آلات",
    subtitle: "فقط خدمات برش، نوار و ورق بدون یراق‌آلات و مونتاژ",
    routeHint: "بدون یراق و مونتاژ",
    icon: Package,
  },
];

function getHardwareScopeLabel(scope: HardwareScope): string {
  return HARDWARE_SCOPE_OPTIONS.find((opt) => opt.value === scope)?.title ?? "تأمین و نصب یراق در کارگاه";
}

function formatWizardError(err: unknown, fallbackMessage: string): string {
  const rawMessage =
    typeof err === "string"
      ? err
      : err && typeof err === "object" && "message" in err
        ? String((err as { message?: unknown }).message ?? "")
        : "";
  const trimmed = rawMessage.trim();
  const isOffline =
    typeof navigator !== "undefined" && navigator.onLine === false;
  const isNetworkErr =
    isOffline ||
    err instanceof TypeError ||
    /failed to fetch|network\s*error|load failed|err_connection|econnrefused|abort/i.test(trimmed);
  if (isNetworkErr) {
    return "ارتباط با سرور برقرار نشد؛ لطفاً اتصال بک‌اند را بررسی کنید.";
  }
  if (!trimmed || trimmed === "خطای غیرمنتظره" || trimmed === "خطای غیرمنتظره رخ داد") {
    return fallbackMessage;
  }
  return trimmed;
}

const MANUAL_CARCASS_DRILL_PATTERN =
  /پین|طبقه|shelf|لولا|hinge|گازور|الیت|مینی\s*فیکس|minifix|دوبل|dowel|سوراخکاری دستی/i;

function isManualCarcassDrillOp(op: unknown): boolean {
  if (!op || typeof op !== "object") return false;
  const rec = op as { type?: unknown; label?: unknown; id?: unknown };
  if (String(rec.type ?? "").toUpperCase() !== "DRILL") return false;
  const text = `${String(rec.label ?? "")} ${String(rec.id ?? "")}`;
  return MANUAL_CARCASS_DRILL_PATTERN.test(text);
}

const GENERIC_CNC_REASONS = new Set([
  "دارای عملیات ساختاریافته CNC",
  "دارای عملیات طراحی CNC",
  "دارای عملیات CNC در شناسنامه طرح",
  "تعیین صریح نیاز به CNC",
  "عملیات CNC",
  "عملیات CNC (نیازمند تأیید فنی)",
]);

function isGenericCncOpLabel(label?: string | null): boolean {
  const clean = String(label ?? "").trim();
  return !clean || GENERIC_CNC_REASONS.has(clean) || /^عملیات\s*CNC/i.test(clean);
}

function mapCncTextToChip(text: string, opType?: string): string | null {
  const clean = text.trim();
  const lower = clean.toLowerCase();
  if (!clean && !opType) return null;

  if (/shaker|classic|neoclassic|frame|قاب|فریم|کلاسیک|ابزار درب|ابزار قاب|طرح درب/i.test(lower)) {
    return "طرح قاب درب";
  }
  if (/arc|curved|قوس|منحنی|دایره|کمان/i.test(lower)) {
    return "برش قوس";
  }
  if (/led|لاینر|نوری|نور مخفی/i.test(lower)) {
    return "شیار LED";
  }
  if (/sink|لگن|سینک/i.test(lower)) {
    return "برش لگن";
  }
  if (/hob|گاز/i.test(lower)) {
    return "برش صفحه گاز";
  }
  if (/miter|فارسی|45|۴۵/i.test(lower)) {
    return "فارسی‌بر ۴۵°";
  }
  if (/glass|شیشه|نشیمن/i.test(lower)) {
    return "نشیمن شیشه‌خور";
  }
  if (/فیبر پشت|back\s*groove|شیار پشت/i.test(lower)) {
    return "شیار فیبر پشت";
  }
  if (/استیل|steel/i.test(lower)) {
    return "شیار تسمه استیل";
  }
  if (/cutout|برش داخلی/i.test(lower)) {
    return "برش داخلی";
  }
  if (/پاکت دستگیره|دستگیره مخفی/i.test(lower)) {
    return "پاکت دستگیره";
  }
  if (clean && !GENERIC_CNC_REASONS.has(clean) && clean !== "عملیات CNC" && !/^الگوی ابزارزنی CNC/.test(clean)) {
    return clean;
  }
  if (opType) {
    switch (opType.toUpperCase()) {
      case "POCKET":
        return "پاکت‌تراشی";
      case "GROOVE":
        return "شیارزنی CNC";
      case "PROFILE":
        return "برش فرم CNC";
      case "ENGRAVE":
        return "حکاکی CNC";
      case "DRILL":
        return "سوراخ‌کاری CNC";
      default:
        return null;
    }
  }
  return null;
}

export interface RealCncPartDetail {
  part: CustomPartItem;
  chips: string[];
  unapprovedCount: number;
}

function getRealCncPartDetails(part: CustomPartItem): RealCncPartDetail | null {
  const snapOps = part.designSnapshot?.cncOps ?? [];
  const directOps = part.designOps ?? [];
  const snapOpsAreGenericOnly =
    snapOps.length > 0 && snapOps.every((op) => isGenericCncOpLabel(op.label));
  const rawOps =
    directOps.length > 0 && (snapOps.length === 0 || snapOpsAreGenericOnly)
      ? directOps
      : snapOps.length > 0
        ? snapOps
        : directOps;
  const realOps = rawOps.filter((op) => !isManualCarcassDrillOp(op));
  const onlyManualDrills = rawOps.length > 0 && realOps.length === 0;
  const isCarcassOnly = !part.isDoor && part.partType !== "DOOR";

  const sanitizedPart: CustomPartItem = {
    ...part,
    isCnc: onlyManualDrills ? false : part.isCnc,
    designOps: realOps,
    designSnapshot: part.designSnapshot
      ? {
          ...part.designSnapshot,
          ...(onlyManualDrills && isCarcassOnly ? { style: "FLAT" as any } : {}),
          cncOps: realOps,
        }
      : undefined,
  };

  const analysis = analyzePieceCncRequirement({
    ...sanitizedPart,
    hasHingeHoles: false,
  });

  if (!analysis.requiresCnc) {
    return null;
  }

  const unapprovedOps = realOps.filter(
    (op) =>
      op.depthSource !== "TECH_APPROVED" ||
      !op.approvedBy?.trim() ||
      !op.machineProfileId?.trim(),
  );

  // اگر تمام عملیات واقعی CNC قبلاً تأیید فنی شده‌اند، در لیست در انتظار تأیید نشان نده
  if (realOps.length > 0 && unapprovedOps.length === 0) {
    return null;
  }

  const chips: string[] = [];
  const pushChip = (chip: string | null) => {
    if (chip && !chips.includes(chip)) {
      chips.push(chip);
    }
  };

  for (const op of unapprovedOps.length > 0 ? unapprovedOps : realOps) {
    pushChip(mapCncTextToChip(op.label || "", op.type));
  }
  for (const reason of part.cncReasons ?? []) {
    pushChip(mapCncTextToChip(reason));
  }
  if (chips.length === 0) {
    for (const reason of analysis.reasons) {
      if (GENERIC_CNC_REASONS.has(reason)) continue;
      pushChip(mapCncTextToChip(reason));
    }
  }

  if (chips.length === 0) {
    if (part.isDoor || part.partType === "DOOR" || part.doorModelCode) {
      chips.push("طرح قاب درب");
    } else {
      chips.push("ماشین‌کاری CNC");
    }
  }

  return {
    part,
    chips,
    unapprovedCount: unapprovedOps.length,
  };
}

// انواع اصلی محصولات صنایع چوب
export type WoodProductType = "" | "CABINET" | "DOOR" | "FACADE" | "CLOSET" | "DESK" | "CUSTOM";

// فرمول‌های استاندارد تولید هر محصول بر اساس تجارب صنایع چوب

// Query the whole customer directory, rather than filtering a local first page.
function useWizardPeopleSearch(input: string, enabled: boolean) {
  const query = faToEn(input.trim());
  const [debounced, setDebounced] = React.useState(query);

  React.useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => setDebounced(query), 250);
    return () => window.clearTimeout(timer);
  }, [enabled, query]);

  const needsInput = query.length < 2;
  const waiting = query !== debounced;
  const search = useQuery<Customer[]>({
    queryKey: ["customers", "wood-order-search", debounced],
    queryFn: () => searchCustomers(debounced, 25),
    enabled: enabled && !needsInput && !waiting,
    retry: false,
    staleTime: 30_000,
  });

  return {
    matches: needsInput || waiting || search.isError ? [] : search.data ?? [],
    needsInput,
    isSearching: !needsInput && (waiting || search.isFetching),
    isError: !needsInput && !waiting && search.isError,
    retry: search.refetch,
  };
}

const TERMINAL_WORKSHOP_STATIONS = ["ASSM", "QC_PACK", "LOAD"] as const;
const TERMINAL_STATION_SET = new Set<string>(TERMINAL_WORKSHOP_STATIONS);

/**
 * محاسبه خودکار مسیر کلی تولید سفارش (`customRoute`) از اجتماع ایستگاه‌های کانونی
 * تمام قطعات گام ۲ (مرتب‌شده با `sortStationCodesCanonically` و همواره مختوم به ASSM, QC_PACK, LOAD)
 * ضمن حفظ مسیر اختصاصی هر قطعه (`customWorkflowSteps` / `designSnapshot.route.steps`).
 */
export function computeOrderCustomRouteFromParts(
  parts: ReadonlyArray<CustomPartItem>,
  hardwareScope?: HardwareScope,
): string[] | undefined {
  if (!Array.isArray(parts) || parts.length === 0) return undefined;

  const skipWorkshopAssembly = hardwareScope === "NONE" || hardwareScope === "ON_SITE";
  const nonTerminal = new Set<string>(["SAW"]);
  for (const part of parts) {
    const explicitRoute = resolvePieceRoute(undefined, part);
    const effectiveRoute =
      explicitRoute.length > 0
        ? explicitRoute
        : resolvePieceRoute(
            skipWorkshopAssembly
              ? ["SAW", "EDGE", "QC_PACK"]
              : ["SAW", "EDGE", "ASSM", "QC_PACK"],
            part,
          );
    for (const rawCode of effectiveRoute) {
      const code = normalizeRoutingStationCode(rawCode);
      if (!code || code === "INST" || TERMINAL_STATION_SET.has(code)) continue;
      nonTerminal.add(code);
    }
    if (Array.isArray(part.canonicalStationCodes)) {
      for (const rawCode of part.canonicalStationCodes) {
        const code = normalizeRoutingStationCode(rawCode);
        if (
          !code ||
          code === "EDGE" ||
          code === "CNC" ||
          code === "INST" ||
          TERMINAL_STATION_SET.has(code)
        ) {
          continue;
        }
        nonTerminal.add(code);
      }
    }
    if (part.partType === "GLASS" || part.glassSpec) {
      nonTerminal.add("GLASS");
    }
  }

  const terminalStations = skipWorkshopAssembly
    ? (["QC_PACK", "LOAD"] as const)
    : TERMINAL_WORKSHOP_STATIONS;

  return [
    ...sortStationCodesCanonically(Array.from(nonTerminal)),
    ...terminalStations,
  ];
}

export function buildWizardCuttingRows(
  parts: CustomPartItem[],
  materials: { bodyMaterial?: string; doorMaterial?: string } = {},
) {
  return parts.map((p) => {
    const designPart =
      p.design?.parts.find((item) => item.key === p.designPartKey) ?? p.design?.parts?.[0];
    const resolvedMaterial =
      p.material || (p.partType === "DOOR" ? materials.doorMaterial : materials.bodyMaterial);
    const isDoor = Boolean(p.isDoor || p.partType === "DOOR");
    const isCnc = Boolean(p.isCnc || (p.designOps && p.designOps.length > 0));
    const routeSteps = p.designRouteSteps?.length
      ? p.designRouteSteps
      : p.customWorkflowSteps?.length
        ? workflowStepsToRouteSteps(p.customWorkflowSteps)
        : p.canonicalStationCodes?.length
          ? workflowStepsToRouteSteps(
              p.canonicalStationCodes.map((code, idx) => ({
                id: `canonical-${idx + 1}-${code.toLowerCase()}`,
                stationCode: normalizeRoutingStationCode(code) || code,
                title: getStationShortLabelFa(code),
                stationBadge: getStationShortLabelFa(code),
                active: true,
                done: false,
                note: getStationShortLabelFa(code),
              })),
            )
          : undefined;

    // snapshot ذخیره‌شدهٔ قطعهٔ واردشده بر بازسازی از build کتابخانه اولویت دارد؛
    // اگر قطعه هیچ snapshot نداشته باشد، از مشخصات خودش یک snapshot می‌سازیم.
    let designSnapshot =
      p.designSnapshot ??
      (p.design && designPart ? partSnapshot(p.design, designPart, p.designInstanceId) : undefined) ??
      (snapshotFromImportedPart({
        id: p.id,
        name: p.name,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        thicknessMm: p.thicknessMm,
        material: resolvedMaterial,
        isDoor,
        isCnc,
        grain: p.grain,
        edgeL1: p.edgeL1,
        edgeL2: p.edgeL2,
        edgeW1: p.edgeW1,
        edgeW2: p.edgeW2,
        designInstanceId: p.designInstanceId,
        designSource: "PARAMETRIC",
        allowOutlineFallback: true,
        notes: p.notes,
        routeSteps,
        ...(p.designOps?.length ? { cncOps: p.designOps } : {}),
      }) ?? undefined);

    if (designSnapshot && routeSteps?.length) {
      designSnapshot = attachRouteStepsToSnapshot(
        designSnapshot,
        routeSteps,
        isDoor ? "FRONT" : "CARCASS",
      );
    }

    const meta = extractDoorPartMetadata(p as unknown as Record<string, unknown>, designSnapshot);
    if (designSnapshot) {
      designSnapshot = applyDoorMetadataToSnapshot(designSnapshot, meta);
    }

    if (designSnapshot) {
      const prodUpper = String(designSnapshot.readiness?.production ?? "").trim().toUpperCase();
      const hasSpoofedCnc =
        designSnapshot.cncOps?.some(
          (op) =>
            String(op.depthSource ?? "").trim().toUpperCase() === "TECH_APPROVED" ||
            Boolean(op.approvedBy) ||
            Boolean(op.approvedAt) ||
            Boolean(op.approvedVersion) ||
            Boolean(op.machineProfileId),
        ) ||
        prodUpper === "TECH_APPROVED" ||
        (Boolean(designSnapshot.cncOps?.length) && prodUpper === "PRODUCTION_READY");
      if (hasSpoofedCnc) {
        designSnapshot = sanitizeStudioDesignSnapshot(designSnapshot) ?? designSnapshot;
      }
    }

    const hasMiter = Boolean((meta.miter && meta.miter !== "none") || p.hasMiter45);
    const hasGlass = Boolean(
      meta.doorControlSpecs?.glassPattern && meta.doorControlSpecs.glassPattern !== "none",
    );
    const hasBackGroove = Boolean(
      (meta.doorControlSpecs?.backGroove && meta.doorControlSpecs.backGroove !== "none") ||
        p.hasBackGroove,
    );

    return {
      partName: p.name,
      lengthMm: p.lengthMm,
      widthMm: p.widthMm,
      thicknessMm: p.thicknessMm,
      quantity: p.count,
      materialType: resolvedMaterial,
      grainDirection:
        p.grain === "VERTICAL" ? "LENGTHWISE" : p.grain === "HORIZONTAL" ? "WIDTHWISE" : "NONE",
      edgeL1: p.edgeL1,
      edgeL2: p.edgeL2,
      edgeW1: p.edgeW1,
      edgeW2: p.edgeW2,
      notes: p.notes,
      designSnapshot,
      ...(meta.doorModelCode
        ? { doorModelCode: meta.doorModelCode, doorPattern: meta.doorModelCode }
        : {}),
      ...(meta.ralCode ? { ralCode: meta.ralCode } : {}),
      ...(meta.ralNameFa ? { ralNameFa: meta.ralNameFa } : {}),
      ...(meta.colorHex ? { colorHex: meta.colorHex } : {}),
      ...(meta.colorAssignMode ? { colorAssignMode: meta.colorAssignMode } : {}),
      ...(meta.itemKind ? { itemKind: meta.itemKind } : {}),
      ...(meta.hingeSide ? { hingeSide: meta.hingeSide } : {}),
      ...(meta.hingeCount !== undefined ? { hingeCount: meta.hingeCount } : {}),
      ...(meta.hasHingeHoles !== undefined ? { hasHingeHoles: meta.hasHingeHoles } : {}),
      ...(meta.steelStrip && meta.steelStrip !== "none" ? { steelStrip: meta.steelStrip } : {}),
      ...(meta.liner && meta.liner !== "none" ? { liner: meta.liner } : {}),
      ...(meta.miter && meta.miter !== "none" ? { miter: meta.miter } : {}),
      ...(hasMiter ? { hasMiter45: true } : {}),
      ...(hasGlass ? { hasGlassRebate: true } : {}),
      ...(hasBackGroove ? { hasBackGroove: true } : {}),
      ...(meta.doorControlSpecs ? { doorControlSpecs: meta.doorControlSpecs } : {}),
      ...(meta.cncOversizeMm !== undefined ? { cncOversizeMm: meta.cncOversizeMm } : {}),
      ...(p.partKind ? { partKind: p.partKind } : {}),
      ...(p.materialRole ? { materialRole: p.materialRole } : {}),
      ...(p.sheetNestable !== undefined ? { sheetNestable: p.sheetNestable } : {}),
      ...(p.materialCostExempt !== undefined ? { materialCostExempt: p.materialCostExempt } : {}),
    };
  });
}

/**
 * تفکیک نام کامل در ثبت سریع کارفرما / معرف بدون افزودن پسوند ساختگی «—» برای نام‌های تک‌بخشی
 */
export function splitQuickCreateFullName(rawName: string): {
  firstName: string;
  lastName?: string;
} {
  const parts = rawName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? "";
  const rest = parts.slice(1).join(" ").trim();
  return {
    firstName,
    lastName: rest || undefined,
  };
}

export function ModernOrderWizard({
  open,
  onClose,
  onSuccess,
  sourceLead,
  initialCustomer,
  initialDraftId,
  initialLocalDraftPayload,
  onActiveDraftChange,
}: ModernOrderWizardProps) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const userRole = currentUser?.role as Role | undefined;

  // راهنمایی و نتیجه سفارش پس از ثبت
  const [submittedOrderGuidance, setSubmittedOrderGuidance] = React.useState<OrderStatusGuidance | null>(null);
  const [createdOrderSummary, setCreatedOrderSummary] = React.useState<any | null>(null);

  // شماره مرحله فعال (۱ تا ۵)
  const [currentStep, setCurrentStep] = React.useState<number>(1);
  const stepContent = React.useRef<HTMLElement>(null);
  React.useEffect(() => { stepContent.current?.scrollTo({ top: 0 }); }, [currentStep]);

  // شناسه یکتای جلوگیری از ثبت تکراری در هر نشست ویزارد و وضعیت بازیابی استودیو
  const [clientRequestId, setClientRequestId] = React.useState<string>(() => uuid());
  const [studioPendingOrderId, setStudioPendingOrderId] = React.useState<string | null>(null);
  const [studioExpectedRevision, setStudioExpectedRevision] = React.useState<number | undefined>(undefined);
  const [studioPendingOrderSummary, setStudioPendingOrderSummary] = React.useState<any | null>(null);
  const [doorFacadeStudioDraft, setDoorFacadeStudioDraft] = React.useState<StudioDraft | null>(null);
  const doorFacadeStudioDraftRef = React.useRef<StudioDraft | null>(null);
  doorFacadeStudioDraftRef.current = doorFacadeStudioDraft;
  const [studioAutosaveStatus, setStudioAutosaveStatus] = React.useState<AutosaveStatus>("idle");
  const [isCompilingStudioDraft, setIsCompilingStudioDraft] = React.useState<boolean>(false);
  const [dfmWarningAckDialogOpen, setDfmWarningAckDialogOpen] = React.useState<boolean>(false);
  const [dfmWarningIssues, setDfmWarningIssues] = React.useState<DfmIssue[]>([]);
  const [dfmWarningAckNote, setDfmWarningAckNote] = React.useState<string>("");

  React.useEffect(() => {
    useStudioStore.getState().setRecoveryState({
      clientRequestId,
      pendingOrderId: studioPendingOrderId,
      expectedRevision: studioExpectedRevision,
    });
  }, [clientRequestId, studioPendingOrderId, studioExpectedRevision]);
  const draftScopeKey = React.useMemo(
    () =>
      initialCustomer?.id
        ? `cust:${initialCustomer.id}`
        : sourceLead?.id
          ? `lead:${sourceLead.id}`
          : "new",
    [initialCustomer?.id, sourceLead?.id],
  );

  // ───────────────────────── داده‌های مرحله ۱: هویت و منشأ پروژه (مرحله ORD-01) ─────────────────────────
  const [projectOrigin, setProjectOrigin] = React.useState<"" | "DIRECT" | "COLLABORATOR_REFERRAL">("");

  // مشتری نهایی (Final Customer)
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>("");
  const [customerSearchQuery, setCustomerSearchQuery] = React.useState<string>("");
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = React.useState<boolean>(false);
  const [customerName, setCustomerName] = React.useState<string>("");
  const [customerPhone, setCustomerPhone] = React.useState<string>("");
  const [customerPhoneConflict, setCustomerPhoneConflict] = React.useState<Customer | null>(null);
  const [customerSimilarNames, setCustomerSimilarNames] = React.useState<Customer[]>([]);

  // همکار معرف (Collaborator Referrer)
  const [selectedReferrerId, setSelectedReferrerId] = React.useState<string>("");
  const [referrerSearchQuery, setReferrerSearchQuery] = React.useState<string>("");
  const [isReferrerDropdownOpen, setIsReferrerDropdownOpen] = React.useState<boolean>(false);
  const [referrerName, setReferrerName] = React.useState<string>("");
  const [referrerPhone, setReferrerPhone] = React.useState<string>("");
  const [referrerPhoneConflict, setReferrerPhoneConflict] = React.useState<Customer | null>(null);
  const [referrerSimilarNames, setReferrerSimilarNames] = React.useState<Customer[]>([]);

  const [customerType, setCustomerType] = React.useState<"B2C" | "B2B">("B2C");
  const [projectTitle, setProjectTitle] = React.useState<string>("");
  const [projectAddress, setProjectAddress] = React.useState<string>("");
  const [projectSite, setProjectSite] = React.useState({
    city: "", postalCode: "", floor: "", unit: "",
    contactName: "", contactPhone: "", accessNotes: "", brief: "",
  });

  const formattedProjectAddress = [
    projectSite.city.trim(),
    projectAddress.trim(),
    projectSite.floor.trim() && "طبقه " + projectSite.floor.trim(),
    projectSite.unit.trim() && "واحد " + projectSite.unit.trim(),
  ].filter(Boolean).join("، ");
  const [deliveryDestination, setDeliveryDestination] = React.useState<"NOT_SPECIFIED" | "WORKSHOP" | "PROJECT_ADDRESS">("NOT_SPECIFIED");
  const [hardwareScope, setHardwareScope] = React.useState<HardwareScope>("WORKSHOP");

  // فیلدهای اطلاعات تکمیلی و پرونده مشتری جدید
  const [showExtraCustomerFields, setShowExtraCustomerFields] = React.useState<boolean>(false);
  const [showProjectBrief, setShowProjectBrief] = React.useState<boolean>(false);
  const [nationalId, setNationalId] = React.useState<string>("");
  const [additionalPhones, setAdditionalPhones] = React.useState<string[]>([]);
  const contactPhones = additionalPhones.map(phone => phone.trim()).filter(Boolean);
  function distinctPhones() {
    const numbers = [customerPhone, ...contactPhones].map(phone => faToEn(phone).replace(/[\s()-]/g, "").replace(/^(?:\+98|0098)/, "0").replace(/^98(?=9\d{9}$)/, "0").replace(/^(9\d{9})$/, "0$1"));
    if (new Set(numbers).size === numbers.length) return true;
    toast.error("این شماره تماس قبلاً وارد شده است.");
    return false;
  }
  const addPhoneButton = <Button type="button" variant="outline" size="icon" aria-label="افزودن شماره تماس" title="افزودن شماره تماس" onClick={() => setAdditionalPhones(previous => [...previous, ""])}><Plus className="size-4" /></Button>;
  const extraPhoneFields = additionalPhones.map((phone, i) => <div key={i} className="mt-2 flex items-center gap-2">
    <Input type="tel" dir="ltr" aria-label={`شماره تماس ${toFa(i + 2)}`} value={phone} onChange={e => setAdditionalPhones(previous => previous.map((p, index) => index === i ? e.target.value : p))} />
    <Button type="button" variant="ghost" size="icon" aria-label={`حذف شماره تماس ${toFa(i + 2)} از سفارش`} onClick={() => setAdditionalPhones(previous => previous.filter((_, index) => index !== i))}><X className="size-4" /></Button>
  </div>);
  const [customerAddress, setCustomerAddress] = React.useState<string>("");
  const [customerCategoryId, setCustomerCategoryId] = React.useState<string>("");
  const [creditDays, setCreditDays] = React.useState<number>(0);
  const [creditLimitTomans, setCreditLimitTomans] = React.useState<number>(0);
  const [customerSpecialNotes, setCustomerSpecialNotes] = React.useState<string>("");

  const customerCategoriesQ = useQuery({
    queryKey: ["customer-categories", "active"],
    queryFn: getActiveCustomerCategories,
    enabled: open,
  });

  // دیالوگ پرونده ۳۶۰ درجه مشتری
  const [isDossierOpen, setIsDossierOpen] = React.useState<boolean>(false);
  const [dossierCustomerId, setDossierCustomerId] = React.useState<string | null>(null);
  const [dossierCustomer, setDossierCustomer] = React.useState<Customer | null>(null);

  // ۴ وضعیت صریح آمادگی فنی و نقشه در مرحله ۲
  const [technicalReadinessStatus, setTechnicalReadinessStatus] = React.useState<TechnicalReadinessStatus>("");

  // مدیریت پیش‌نویس‌های سرور، ذخیره خودکار اضطراری، وضعیت ذخیره و قفل هم‌زمان
  const [isDraftsDialogOpen, setIsDraftsDialogOpen] = React.useState<boolean>(false);
  const [isCustomDraftDialogOpen, setIsCustomDraftDialogOpen] = React.useState<boolean>(false);
  const [navConfirmDialog, setNavConfirmDialog] = React.useState<
    | { action: "next"; fromStep: number; toStep: number }
    | { action: "submit"; fromStep: number }
    | { action: "prev"; fromStep: number; toStep: number }
    | { action: "cancel"; fromStep: number }
    | null
  >(null);
  const [customDraftTitle, setCustomDraftTitle] = React.useState<string>("");
  const [draftHandoverNote, setDraftHandoverNote] = React.useState<string>("");
  const [activeDraftId, setActiveDraftId] = React.useState<string | null>(null);
  const [activeDraftTitle, setActiveDraftTitle] = React.useState<string | null>(null);
  const [activeDraftRevision, setActiveDraftRevision] = React.useState<number>(1);
  const activeDraftIdRef = React.useRef<string | null>(null);
  activeDraftIdRef.current = activeDraftId;
  const activeDraftTitleRef = React.useRef<string | null>(null);
  activeDraftTitleRef.current = activeDraftTitle;
  const activeDraftRevisionRef = React.useRef<number>(1);
  activeDraftRevisionRef.current = activeDraftRevision;
  const onActiveDraftChangeRef = React.useRef(onActiveDraftChange);
  onActiveDraftChangeRef.current = onActiveDraftChange;
  const [lastSavedAtIso, setLastSavedAtIso] = React.useState<string | null>(null);
  const [isDirtySinceSave, setIsDirtySinceSave] = React.useState<boolean>(false);
  const [localEmergencyDraft, setLocalEmergencyDraft] = React.useState<LocalEmergencyDraftEntry | null>(null);
  const [pendingResumeDraftId, setPendingResumeDraftId] = React.useState<string | null>(null);
  const [pendingDeleteDraftId, setPendingDeleteDraftId] = React.useState<string | null>(null);
  const [pendingDuplicateDraftId, setPendingDuplicateDraftId] = React.useState<string | null>(null);
  const [pendingMetaDraftId, setPendingMetaDraftId] = React.useState<string | null>(null);
  const [isBulkDeletingDrafts, setIsBulkDeletingDrafts] = React.useState<boolean>(false);
  const [undoDraftState, setUndoDraftState] = React.useState<{
    label: string;
    ids: string[];
  } | null>(null);
  const [isSavingDraft, setIsSavingDraft] = React.useState<boolean>(false);
  const [isOnline, setIsOnline] = React.useState<boolean>(true);
  const isRestoringRef = React.useRef<boolean>(false);
  const hasEditedInSessionRef = React.useRef<boolean>(false);
  const didAutoSaveMountRef = React.useRef<boolean>(false);
  const handledInitialDraftRef = React.useRef<string | null>(null);
  const undoTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // ───────────────────────── داده‌های مرحله ۲: نوع محصول، ابعاد، واردسازی اکسل و ۳ بعدی ─────────────────────────
  const [productSections, setProductSections] = React.useState<WoodProductType[]>([]);
  const [productType, setProductType] = React.useState<WoodProductType>("");

  // ابعاد پارامتریک متناسب با نوع محصول
  // ۱. برای کابینت:
  const [baseLengthM, setBaseLengthM] = React.useState<number>(0); // متر زمینی
  const [wallLengthM, setWallLengthM] = React.useState<number>(0); // متر هوایی
  const [cabinetHeightCm, setCabinetHeightCm] = React.useState<number>(0);

  // ۲. برای درب:
  const [doorHeightMm, setDoorHeightMm] = React.useState<number>(0);
  const [doorWidthMm, setDoorWidthMm] = React.useState<number>(0);
  const [doorThicknessMm, setDoorThicknessMm] = React.useState<number>(0);
  const [doorCount, setDoorCount] = React.useState<number>(0);
  const [doorSwing, setDoorSwing] = React.useState<"RIGHT" | "LEFT" | "DOUBLE">("RIGHT");

  // ۳. برای کمد و کلوزت:
  const [closetLengthM, setClosetLengthM] = React.useState<number>(0);
  const [closetHeightM, setClosetHeightM] = React.useState<number>(0);
  const [closetDepthCm, setClosetDepthCm] = React.useState<number>(0);
  const [closetDoorsCount, setClosetDoorsCount] = React.useState<number>(0);
  const [closetDoorType, setClosetDoorType] = React.useState<"SLIDING" | "HINGED">("SLIDING");

  // ۴. برای میز اداری:
  const [deskLengthCm, setDeskLengthCm] = React.useState<number>(0);
  const [deskWidthCm, setDeskWidthCm] = React.useState<number>(0);
  const [deskHeightCm, setDeskHeightCm] = React.useState<number>(0);
  const [hasLReturn, setHasLReturn] = React.useState<boolean>(false);

  // متریال و روکش‌ها
  const [bodyMaterial, setBodyMaterial] = React.useState<string>("");
  const [doorMaterial, setDoorMaterial] = React.useState<string>("");
  const [edgePvc, setEdgePvc] = React.useState<string>("");
  const [hardwareBrand, setHardwareBrand] = React.useState<string>("");
  const [sectionRuns,setSectionRuns]=React.useState<Record<string,number>>({});
  const [sectionMaterials,setSectionMaterials]=React.useState<Record<string,{bodyMaterial:string;doorMaterial:string;edgePvc:string;hardwareBrand:string;countertopType:string}>>({});
  const [countertopType, setCountertopType] = React.useState<string>("");

  // دیالوگ پیش‌نمایش سند رسمی چاپی A4
  const [showOfficialInvoiceDialog, setShowOfficialInvoiceDialog] = React.useState<boolean>(false);

  // لیست یونیت‌ها و قطعات سفارشی
  const [customUnits, setCustomUnits] = React.useState<CustomPartItem[]>([]);

  // ───────────────────────── داده‌های گام دوم (چیدمان، کتابخانه طراحی و پارامتریک) ─────────────────────────
  const gridPartsRef = React.useRef<(() => RawPartItem[] | undefined) | null>(null);
  const readQuickEntrySnapshotRef = React.useRef<(() => QuickEntryDraftSnapshot) | null>(null);
  const [pendingExcelParts, setPendingExcelParts] = React.useState<RawPartItem[] | null>(null);
  const [pendingDxfParts, setPendingDxfParts] = React.useState<RawPartItem[] | null>(null);
  const [testBlumParts, setTestBlumParts] = React.useState<RawPartItem[]>([]);
  const [testBlumNestingResult, setTestBlumNestingResult] = React.useState<MultiMaterialNestingResult | null>(null);
  const [lockedNestingPlan, setLockedNestingPlan] = React.useState<LockedNestingPlanV1 | null>(null);
  const [studioSuggestedMetrics, setStudioSuggestedMetrics] = React.useState<KardoStep2Metrics | null>(null);
  const [studioSnapshot, setStudioSnapshot] = React.useState<Record<string, any> | null>(null);
  const studioSnapshotRef = React.useRef<Record<string, any> | null>(null);
  const [quickEntryDraftState, setQuickEntryDraftState] = React.useState<QuickEntryDraftSnapshot | null>(null);
  const quickEntryDraftStateRef = React.useRef<QuickEntryDraftSnapshot | null>(null);
  const [step2UiState, setStep2UiState] = React.useState<Step2UiDraftState>({});
  const [draftRestoreToken, setDraftRestoreToken] = React.useState<number>(0);
  const [step2Mode, setStep2Mode] = React.useState<Step2Mode>("question");
  const [showQuickEntryBottomSummary, setShowQuickEntryBottomSummary] = React.useState(false);
  const [step2SawState, setStep2SawState] = React.useState<SawOptimizerState>(
    () => ({ ...DEFAULT_SAW_OPTIMIZER_STATE }),
  );

  // همگام‌سازی ابعاد/تعداد درب برای قواعد مالی گام ۳ از روی ردیف‌های واقعی
  React.useEffect(() => {
    const rows = groupDoorRows(customUnits).filter((r) => (CABINET_DOOR_TEMPLATE_CODES as readonly string[]).includes(r.templateCode));
    const leaves = rows.reduce((sum, r) => sum + r.count, 0);
    if (leaves > 0) {
      setDoorCount(leaves);
      const first = rows[0].build;
      setDoorWidthMm(Math.round(first.geometry.widthMm));
      setDoorHeightMm(Math.round(first.geometry.heightMm));
      setDoorThicknessMm(Number(first.params.thickness ?? 18));
    }
  }, [customUnits]);

  // ───────────────────────── داده‌های مرحله ۳: نوع سند، فرمول ساخت و قیمت‌گذاری BOM ─────────────────────────
  const [documentMode, setDocumentMode] = React.useState<"PROFORMA" | "FINAL_INVOICE">("PROFORMA");

  type OrderRateEntry = {
    amount: number;
    productId?: string;
    name?: string;
    dimensions?: string | null;
    material?: string | null;
    color?: string | null;
    thicknessMm?: number | null;
  };
  const [orderRates, setOrderRates] = React.useState<Record<string, OrderRateEntry>>({});
  const [serviceLines, setServiceLines] = React.useState<(WorkshopServiceRate & { quantity: number; code?: string; source?: string })[]>([]);
  const serviceRates = useQuery({ queryKey: ["workshop-service-rates"], queryFn: getWorkshopServiceRates, enabled: open && currentStep === 3 });
  const [showNewServiceForm, setShowNewServiceForm] = React.useState(false);
  const [newServiceName, setNewServiceName] = React.useState("");
  const [newServiceUnit, setNewServiceUnit] = React.useState("متر مربع");
  const [newServiceAmount, setNewServiceAmount] = React.useState<number>(0);
  const [isSavingNewService, setIsSavingNewService] = React.useState(false);
  const serviceTotal = serviceLines.reduce((sum, row) => sum + Math.round(row.quantity * row.amount), 0);

  async function handleCreateInlineService(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newServiceName.trim();
    if (!trimmed || newServiceAmount <= 0 || isSavingNewService) return;
    setIsSavingNewService(true);
    try {
      const created = await saveWorkshopServiceRate({
        name: trimmed,
        unit: newServiceUnit,
        amount: newServiceAmount,
      });
      await queryClient.invalidateQueries({ queryKey: ["workshop-service-rates"] });
      setServiceLines((lines) => [...lines, { ...created, quantity: 1 }]);
      setNewServiceName("");
      setNewServiceAmount(0);
      setShowNewServiceForm(false);
      toast.success("خدمت جدید در نرخ‌نامه ثبت و به سفارش اضافه شد");
    } catch {
      toast.error("ثبت خدمت جدید موفق نبود");
    } finally {
      setIsSavingNewService(false);
    }
  }
  function enterRate(key: string, value: string) {
    setOrderRates(prev => {
      const next = { ...prev };
      if (!value.trim()) delete next[key];
      else next[key] = { ...prev[key], amount: Math.max(0, Number(value) || 0) };
      return next;
    });
  }
  function formatProductAttrs(entry?: OrderRateEntry): string {
    if (!entry) return "";
    return [
      entry.dimensions ? `ابعاد: ${entry.dimensions}` : null,
      entry.material ? `جنس: ${entry.material}` : null,
      entry.color ? `رنگ: ${entry.color}` : null,
      entry.thicknessMm != null ? `ضخامت: ${toFa(entry.thicknessMm)} mm` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function catalogRate(key: "bodySheetUnitPrice" | "doorSheetUnitPrice" | "edgeTapeUnitPrice" | "hingeUnitPrice" | "countertopUnitPrice", unit: string) {
    const selectedRate = orderRates[key];
    const attrsText = formatProductAttrs(selectedRate);
    return (
      <div className="space-y-1">
        <ProductSearchSelect
          value={selectedRate?.productId}
          placeholder={selectedRate?.name || "انتخاب از قیمت کالا"}
          onChange={p => {
            if (!p) return;
            const amount = p.prices?.[0]?.salePrice ?? p.salePrice;
            if (p.unit?.trim() !== unit || amount == null) {
              toast.error(`کالایی با واحد «${unit}» و قیمت فروش ثبت‌شده انتخاب کنید.`); return;
            }
            const setMaterialName = {
              bodySheetUnitPrice: setBodyMaterial, doorSheetUnitPrice: setDoorMaterial,
              edgeTapeUnitPrice: setEdgePvc, hingeUnitPrice: setHardwareBrand, countertopUnitPrice: setCountertopType,
            }[key];
            setMaterialName?.(p.name);
            setOrderRates(prev => ({
              ...prev,
              [key]: {
                amount,
                productId: p.id,
                name: p.name,
                dimensions: p.dimensions,
                material: p.material,
                color: p.color,
                thicknessMm: p.thicknessMm,
              },
            }));
          }}
        />
        {attrsText && (
          <div className="text-[10px] text-muted-foreground text-start leading-tight">{attrsText}</div>
        )}
      </div>
    );
  }

  // ۱. نوار لبه PVC
  const edgeTapeUnitPrice = orderRates["edgeTapeUnitPrice"]?.amount ?? 0;
  const [edgeTapeCustomMeters, setEdgeTapeCustomMeters] = React.useState<number | null>(null);

  // ۲. ورق‌های بدنه MDF
  const bodySheetUnitPrice = orderRates["bodySheetUnitPrice"]?.amount ?? 0;
  const [bodySheetsCustomCount, setBodySheetsCustomCount] = React.useState<number | null>(null);

  // ۳. ورق‌های نما و هایگلاس
  const doorSheetUnitPrice = orderRates["doorSheetUnitPrice"]?.amount ?? 0;
  const [doorSheetsCustomCount, setDoorSheetsCustomCount] = React.useState<number | null>(null);

  // ۴. یراق‌آلات و لولاها
  const hingeUnitPrice = orderRates["hingeUnitPrice"]?.amount ?? 0;
  const [hingesCustomCount, setHingesCustomCount] = React.useState<number | null>(null);

  // ۵. صفحه رویه کابینت
  const countertopUnitPrice = orderRates["countertopUnitPrice"]?.amount ?? 0;
  const [countertopCustomMeters, setCountertopCustomMeters] = React.useState<number | null>(null);

  // ۶. اجرت کارگاهی (برش، لبه‌چسبان، مونتاژ)


  // ۷. هزینه نصب و لجستیک
  const installationFee = orderRates["installationFee"]?.amount ?? 0;

  // ۸. تخفیف و شرایط پرداخت
  const [discountType, setDiscountType] = React.useState<"PERCENT" | "FIXED">("PERCENT");
  const [discountPercent, setDiscountPercent] = React.useState<number>(0); // درصد تخفیف
  const [discountFixedAmount, setDiscountFixedAmount] = React.useState<number>(0);
  const [depositPercent, setDepositPercent] = React.useState<number>(0); // درصد بیعانه
  const [validityDays, setValidityDays] = React.useState<number>(7); // مهلت اعتبار

  // فرمول تولید و ایستگاه‌های سفارشی (قابل ویرایش توسط مدیر کل و مدیر تولید)
  const [bomId, setBomId] = React.useState("");
  const formulas = useQuery({ queryKey: ["wood-order-active-boms"], queryFn: () => getBoms({ isActive: true }), enabled: open && (currentStep === 2 || currentStep === 3) });
  const formula = useQuery({ queryKey: ["wood-order-bom", bomId], queryFn: () => getBomById(bomId), enabled: open && !!bomId });
  const shopSettingsQuery = useQuery({
    queryKey: ["shop-settings"],
    queryFn: () => getShopSettings(),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const offcutsQuery = useQuery({
    queryKey: ["wood-offcuts", "available"],
    queryFn: () => getOffcuts({ status: "AVAILABLE" }),
    enabled: open && (currentStep === 2 || currentStep === 3),
    staleTime: 60_000,
  });
  const studioOffcuts = React.useMemo(() => offcutsQuery.data ?? [], [offcutsQuery.data]);
  // ───────────────────────── استعلام انبار در گام مشخصات ساخت WMS ─────────────────────────
  const [selectedWarehouseId, setSelectedWarehouseId] = React.useState<string>("");

  // ───────────────────────── جزئیات تحویل: زمان‌بندی تولید و پیامک ─────────────────────────
  const [orderPriority, setOrderPriority] = React.useState<number>(1);
  const [targetQuantity, setTargetQuantity] = React.useState<number>(1);
  const [dueDate, setDueDate] = React.useState<string>("");
  const [orderNotes, setOrderNotes] = React.useState<string>("");
  const [sendSmsTracking, setSendSmsTracking] = React.useState<boolean>(false);
  const [showAllCncParts, setShowAllCncParts] = React.useState<boolean>(false);

  // توابع امن ارتباط با API پیش‌نویس‌ها (برای سازگاری با تست‌های بدون موک کامل)
  const draftApi = React.useMemo(() => {
    const safeGet = <T extends (...args: any[]) => any>(name: keyof typeof woodApi): T | null => {
      try {
        const fn = (woodApi as any)[name];
        return typeof fn === "function" ? (fn as T) : null;
      } catch {
        return null;
      }
    };
    return {
      list: safeGet<typeof woodApi.getWoodOrderDrafts>("getWoodOrderDrafts"),
      getById: safeGet<typeof woodApi.getWoodOrderDraftById>("getWoodOrderDraftById"),
      create: safeGet<typeof woodApi.createWoodOrderDraft>("createWoodOrderDraft"),
      update: safeGet<typeof woodApi.updateWoodOrderDraft>("updateWoodOrderDraft"),
      updateMeta: safeGet<typeof woodApi.updateWoodOrderDraftMeta>("updateWoodOrderDraftMeta"),
      duplicate: safeGet<typeof woodApi.duplicateWoodOrderDraft>("duplicateWoodOrderDraft"),
      restore: safeGet<typeof woodApi.restoreWoodOrderDraft>("restoreWoodOrderDraft"),
      bulkDelete: safeGet<typeof woodApi.bulkDeleteWoodOrderDrafts>("bulkDeleteWoodOrderDrafts"),
      bulkRestore: safeGet<typeof woodApi.bulkRestoreWoodOrderDrafts>("bulkRestoreWoodOrderDrafts"),
      lock: safeGet<typeof woodApi.lockWoodOrderDraft>("lockWoodOrderDraft"),
      unlock: safeGet<typeof woodApi.unlockWoodOrderDraft>("unlockWoodOrderDraft"),
      upsertAutoSave: safeGet<typeof woodApi.upsertWoodOrderAutoSaveDraft>("upsertWoodOrderAutoSaveDraft"),
      remove: safeGet<typeof woodApi.deleteWoodOrderDraft>("deleteWoodOrderDraft"),
      clearAutoSave: safeGet<typeof woodApi.clearWoodOrderAutoSaveDraft>("clearWoodOrderAutoSaveDraft"),
    };
  }, []);

  const draftsQuery = useQuery({
    queryKey: ["wood-order-drafts"],
    queryFn: async () => {
      if (!draftApi.list) return [] as WoodOrderDraftSummary[];
      try {
        return await draftApi.list();
      } catch {
        return [] as WoodOrderDraftSummary[];
      }
    },
    enabled: open && Boolean(draftApi.list),
    staleTime: 10_000,
    retry: false,
  });

  const serverDrafts = draftsQuery.data ?? [];
  const serverManualDraftsCount = React.useMemo(
    () => serverDrafts.filter((d) => !d.isAutoSave).length,
    [serverDrafts],
  );
  const hasServerAutoSave = React.useMemo(
    () => serverDrafts.some((d) => d.isAutoSave),
    [serverDrafts],
  );
  const totalDraftsBadgeCount =
    serverManualDraftsCount + (hasServerAutoSave || Boolean(localEmergencyDraft) ? 1 : 0);

  // پایش اتصال شبکه و خواندن ذخیره اضطراری محلی / میراثی بدون بازنویسی آن
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    setLocalEmergencyDraft(readLocalEmergencyDraft(draftScopeKey, currentUser?.id));

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [draftScopeKey, currentUser?.id, open]);

  const buildDraftPayload = React.useCallback((): Record<string, any> => {
    const liveQuickEntrySnapshot =
      readQuickEntrySnapshotRef.current?.() ?? quickEntryDraftStateRef.current;
    const liveStudioSnapshot = studioSnapshotRef.current ?? studioSnapshot;
    return {
      savedAt: new Date().toISOString(),
      wizardVersion: 4,
      activeDraftId: activeDraftIdRef.current,
      activeDraftTitle: activeDraftTitleRef.current,
      currentStep,
      targetQuantity,
      projectOrigin,
      selectedCustomerId,
      customerName,
      customerPhone,
      selectedReferrerId,
      referrerName,
      referrerPhone,
      customerType,
      projectTitle,
      projectAddress,
      projectSite,
      deliveryDestination,
      hardwareScope,
      showExtraCustomerFields,
      showProjectBrief,
      nationalId,
      additionalPhones,
      customerAddress,
      customerCategoryId,
      creditDays,
      creditLimitTomans,
      customerSpecialNotes,
      sectionRuns,
      sectionMaterials,
      productSections,
      productType,
      technicalReadinessStatus,
      baseLengthM,
      wallLengthM,
      cabinetHeightCm,
      doorHeightMm,
      doorWidthMm,
      doorThicknessMm,
      doorCount,
      doorSwing,
      closetLengthM,
      closetHeightM,
      closetDepthCm,
      closetDoorsCount,
      closetDoorType,
      deskLengthCm,
      deskWidthCm,
      deskHeightCm,
      hasLReturn,
      bodyMaterial,
      doorMaterial,
      edgePvc,
      hardwareBrand,
      countertopType,
      customUnits,
      testBlumParts,
      pendingExcelParts,
      pendingDxfParts,
      studioSuggestedMetrics,
      studioSnapshot: liveStudioSnapshot,
      doorFacadeStudioDraft: doorFacadeStudioDraftRef.current,
      studioRecovery: {
        clientRequestId,
        pendingOrderId: studioPendingOrderId,
        expectedRevision: studioExpectedRevision,
        pendingOrderSummary: studioPendingOrderSummary,
      },
      quickEntryDraftState: liveQuickEntrySnapshot,
      step2UiState,
      step2Mode,
      step2SawState,
      lockedNestingPlan,
      documentMode,
      orderRates,
      serviceLines,
      edgeTapeCustomMeters,
      bodySheetsCustomCount,
      doorSheetsCustomCount,
      hingesCustomCount,
      countertopCustomMeters,
      bomId,
      selectedWarehouseId,
      discountType,
      discountPercent,
      discountFixedAmount,
      depositPercent,
      validityDays,
      dueDate,
      orderPriority,
      orderNotes,
      sendSmsTracking,
      draftHandoverNote,
    };
  }, [
    currentStep, targetQuantity, projectOrigin, selectedCustomerId, customerName, customerPhone,
    selectedReferrerId, referrerName, referrerPhone, customerType, projectTitle, projectAddress,
    projectSite, deliveryDestination, hardwareScope, showExtraCustomerFields, showProjectBrief,
    nationalId, additionalPhones, customerAddress, customerCategoryId, creditDays, creditLimitTomans,
    customerSpecialNotes, sectionRuns, sectionMaterials, productSections, productType,
    technicalReadinessStatus, baseLengthM, wallLengthM, cabinetHeightCm, doorHeightMm,
    doorWidthMm, doorThicknessMm, doorCount, doorSwing, closetLengthM, closetHeightM,
    closetDepthCm, closetDoorsCount, closetDoorType, deskLengthCm, deskWidthCm, deskHeightCm,
    hasLReturn, bodyMaterial, doorMaterial, edgePvc, hardwareBrand, countertopType, customUnits,
    testBlumParts, pendingExcelParts, pendingDxfParts, studioSuggestedMetrics, studioSnapshot,
    doorFacadeStudioDraft, clientRequestId, studioPendingOrderId, studioExpectedRevision, studioPendingOrderSummary,
    quickEntryDraftState, step2UiState, step2Mode,
    step2SawState, lockedNestingPlan, documentMode, orderRates, serviceLines, edgeTapeCustomMeters,
    bodySheetsCustomCount, doorSheetsCustomCount, hingesCustomCount, countertopCustomMeters, bomId,
    selectedWarehouseId, discountType, discountPercent, discountFixedAmount, depositPercent,
    validityDays, dueDate, orderPriority, orderNotes, sendSmsTracking, draftHandoverNote,
  ]);
  const latestBuildDraftPayloadRef = React.useRef(buildDraftPayload);
  latestBuildDraftPayloadRef.current = buildDraftPayload;

  const hasMeaningfulFormInput = React.useMemo(
    () =>
      Boolean(
        projectOrigin ||
          customerName.trim() ||
          customerPhone.trim() ||
          referrerName.trim() ||
          referrerPhone.trim() ||
          projectTitle.trim() ||
          projectAddress.trim() ||
          nationalId.trim() ||
          additionalPhones.some((p) => p.trim()) ||
          Object.values(projectSite).some((value) => value.trim()) ||
          productType ||
          technicalReadinessStatus ||
          baseLengthM > 0 ||
          wallLengthM > 0 ||
          doorCount > 0 ||
          closetLengthM > 0 ||
          deskLengthCm > 0 ||
          (step2Mode && step2Mode !== "question") ||
          hasMeaningfulStudioSnapshot(studioSnapshot) ||
          isStudioDraftActive(doorFacadeStudioDraft) ||
          Boolean(studioPendingOrderId) ||
          hasMeaningfulQuickEntrySnapshot(quickEntryDraftState) ||
          step2UiState.collaboratorRefNote?.trim() ||
          step2UiState.pendingStep2Ral?.ralCode?.trim() ||
          customUnits.length > 0 ||
          testBlumParts.length > 0 ||
          serviceLines.length > 0 ||
          Object.keys(orderRates).length > 0 ||
          bomId ||
          orderNotes.trim() ||
          dueDate.trim(),
      ),
    [
      projectOrigin, customerName, customerPhone, referrerName, referrerPhone,
      projectTitle, projectAddress, nationalId, additionalPhones, projectSite,
      productType, technicalReadinessStatus, baseLengthM, wallLengthM, doorCount,
      closetLengthM, deskLengthCm, step2Mode, studioSnapshot, doorFacadeStudioDraft, studioPendingOrderId, quickEntryDraftState,
      step2UiState, customUnits.length, testBlumParts.length,
      serviceLines.length, orderRates, bomId, orderNotes, dueDate,
    ],
  );
  const hasMeaningfulFormInputRef = React.useRef(hasMeaningfulFormInput);
  hasMeaningfulFormInputRef.current = hasMeaningfulFormInput;

  const resetWizardFields = React.useCallback(() => {
    setCurrentStep(1);
    setProjectOrigin("");
    setSelectedCustomerId("");
    setCustomerSearchQuery("");
    setIsCustomerDropdownOpen(false);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerPhoneConflict(null);
    setCustomerSimilarNames([]);
    setSelectedReferrerId("");
    setReferrerSearchQuery("");
    setIsReferrerDropdownOpen(false);
    setReferrerName("");
    setReferrerPhone("");
    setReferrerPhoneConflict(null);
    setReferrerSimilarNames([]);
    setCustomerType("B2C");
    setProjectTitle("");
    setProjectAddress("");
    setProjectSite({
      city: "", postalCode: "", floor: "", unit: "",
      contactName: "", contactPhone: "", accessNotes: "", brief: "",
    });
    setDeliveryDestination("NOT_SPECIFIED");
    setHardwareScope("WORKSHOP");
    setShowExtraCustomerFields(false);
    setShowProjectBrief(false);
    setNationalId("");
    setAdditionalPhones([]);
    setCustomerAddress("");
    setCustomerCategoryId("");
    setCreditDays(0);
    setCreditLimitTomans(0);
    setCustomerSpecialNotes("");
    setTechnicalReadinessStatus("");
    setProductSections([]);
    setProductType("");
    setBaseLengthM(0);
    setWallLengthM(0);
    setCabinetHeightCm(0);
    setDoorHeightMm(0);
    setDoorWidthMm(0);
    setDoorThicknessMm(0);
    setDoorCount(0);
    setDoorSwing("RIGHT");
    setClosetLengthM(0);
    setClosetHeightM(0);
    setClosetDepthCm(0);
    setClosetDoorsCount(0);
    setClosetDoorType("SLIDING");
    setDeskLengthCm(0);
    setDeskWidthCm(0);
    setDeskHeightCm(0);
    setHasLReturn(false);
    setBodyMaterial("");
    setDoorMaterial("");
    setEdgePvc("");
    setHardwareBrand("");
    setSectionRuns({});
    setSectionMaterials({});
    setCountertopType("");
    setCustomUnits([]);
    setPendingExcelParts(null);
    setPendingDxfParts(null);
    setTestBlumParts([]);
    setTestBlumNestingResult(null);
    setLockedNestingPlan(null);
    setStudioSuggestedMetrics(null);
    studioSnapshotRef.current = null;
    setStudioSnapshot(null);
    doorFacadeStudioDraftRef.current = null;
    setDoorFacadeStudioDraft(null);
    setClientRequestId(uuid());
    setStudioPendingOrderId(null);
    setStudioExpectedRevision(undefined);
    setStudioPendingOrderSummary(null);
    setStudioAutosaveStatus("idle");
    setIsCompilingStudioDraft(false);
    setDfmWarningAckDialogOpen(false);
    setDfmWarningIssues([]);
    setDfmWarningAckNote("");
    setNavConfirmDialog(null);
    useStudioStore.getState().loadDraft(createDefaultStudioDraftForWizard(), {
      pendingOrderId: null,
      expectedRevision: undefined,
    });
    quickEntryDraftStateRef.current = null;
    setQuickEntryDraftState(null);
    setStep2UiState({});
    setDraftRestoreToken((t) => t + 1);
    setStep2Mode("question");
    setStep2SawState({ ...DEFAULT_SAW_OPTIMIZER_STATE });
    setDocumentMode("PROFORMA");
    setOrderRates({});
    setServiceLines([]);
    setEdgeTapeCustomMeters(null);
    setBodySheetsCustomCount(null);
    setDoorSheetsCustomCount(null);
    setHingesCustomCount(null);
    setCountertopCustomMeters(null);
    setBomId("");
    setSelectedWarehouseId("");
    setDiscountType("PERCENT");
    setDiscountPercent(0);
    setDiscountFixedAmount(0);
    setDepositPercent(0);
    setValidityDays(7);
    setOrderPriority(1);
    setTargetQuantity(1);
    setDueDate("");
    setOrderNotes("");
    setSendSmsTracking(false);
    setShowAllCncParts(false);
    setDraftHandoverNote("");
    setIsDirtySinceSave(false);
    setLastSavedAtIso(null);
  }, []);

  const applyDraftPayload = React.useCallback(
    (
      draftData: Record<string, any>,
      meta?: {
        id?: string | null;
        title?: string | null;
        revision?: number | null;
        silent?: boolean;
        fromEmergencyAutosave?: boolean;
      },
    ) => {
      if (!draftData || typeof draftData !== "object") return;
      isRestoringRef.current = true;
      try {
        resetWizardFields();
        if (draftData.projectOrigin) setProjectOrigin(draftData.projectOrigin);
        if (draftData.selectedCustomerId !== undefined) setSelectedCustomerId(draftData.selectedCustomerId || "");
        if (draftData.customerName) setCustomerName(draftData.customerName);
        if (draftData.customerPhone) setCustomerPhone(draftData.customerPhone);
        if (draftData.selectedReferrerId !== undefined) setSelectedReferrerId(draftData.selectedReferrerId || "");
        if (draftData.referrerName) setReferrerName(draftData.referrerName);
        if (draftData.referrerPhone) setReferrerPhone(draftData.referrerPhone);
        if (draftData.customerType) setCustomerType(draftData.customerType);
        if (draftData.projectTitle) setProjectTitle(draftData.projectTitle);
        if (draftData.projectAddress) setProjectAddress(draftData.projectAddress);
        if (draftData.projectSite && typeof draftData.projectSite === "object") {
          setProjectSite((previous) => {
            const restored = { ...previous };
            for (const key of Object.keys(previous) as (keyof typeof previous)[]) {
              if (typeof draftData.projectSite[key] === "string") restored[key] = draftData.projectSite[key];
            }
            return restored;
          });
        }
        if (draftData.deliveryDestination) setDeliveryDestination(draftData.deliveryDestination);
        if (
          draftData.hardwareScope === "WORKSHOP" ||
          draftData.hardwareScope === "ON_SITE" ||
          draftData.hardwareScope === "NONE"
        ) {
          setHardwareScope(draftData.hardwareScope);
        }
        if (draftData.showExtraCustomerFields !== undefined) setShowExtraCustomerFields(Boolean(draftData.showExtraCustomerFields));
        if (draftData.showProjectBrief !== undefined) setShowProjectBrief(Boolean(draftData.showProjectBrief));
        if (typeof draftData.nationalId === "string") setNationalId(draftData.nationalId);
        setAdditionalPhones(
          Array.isArray(draftData.additionalPhones)
            ? draftData.additionalPhones.filter((v: unknown) => typeof v === "string")
            : [],
        );
        if (typeof draftData.customerAddress === "string") setCustomerAddress(draftData.customerAddress);
        if (typeof draftData.customerCategoryId === "string") setCustomerCategoryId(draftData.customerCategoryId);
        if (draftData.creditDays !== undefined) setCreditDays(Number(draftData.creditDays) || 0);
        if (draftData.creditLimitTomans !== undefined) setCreditLimitTomans(Number(draftData.creditLimitTomans) || 0);
        if (typeof draftData.customerSpecialNotes === "string") setCustomerSpecialNotes(draftData.customerSpecialNotes);

        setSectionRuns(
          Object.fromEntries(
            Object.entries(draftData.sectionRuns ?? {}).filter(
              ([, n]) => typeof n === "number" && Number.isSafeInteger(n) && n > 0,
            ),
          ) as Record<string, number>,
        );
        setSectionMaterials(draftData.sectionMaterials ?? {});
        setProductSections(
          draftData.productSections ?? (draftData.productType ? [draftData.productType] : []),
        );
        if (draftData.productType) setProductType(draftData.productType);
        setBomId(draftData.bomId || "");
        if (draftData.technicalReadinessStatus) setTechnicalReadinessStatus(draftData.technicalReadinessStatus);
        if (draftData.baseLengthM !== undefined) setBaseLengthM(draftData.baseLengthM);
        if (draftData.wallLengthM !== undefined) setWallLengthM(draftData.wallLengthM);
        if (draftData.cabinetHeightCm !== undefined) setCabinetHeightCm(draftData.cabinetHeightCm);
        if (draftData.doorHeightMm !== undefined) setDoorHeightMm(draftData.doorHeightMm);
        if (draftData.doorWidthMm !== undefined) setDoorWidthMm(draftData.doorWidthMm);
        if (draftData.doorThicknessMm !== undefined) setDoorThicknessMm(draftData.doorThicknessMm);
        if (draftData.doorCount !== undefined) setDoorCount(draftData.doorCount);
        if (draftData.doorSwing) setDoorSwing(draftData.doorSwing);
        if (draftData.closetLengthM !== undefined) setClosetLengthM(draftData.closetLengthM);
        if (draftData.closetHeightM !== undefined) setClosetHeightM(draftData.closetHeightM);
        if (draftData.closetDepthCm !== undefined) setClosetDepthCm(draftData.closetDepthCm);
        if (draftData.closetDoorsCount !== undefined) setClosetDoorsCount(draftData.closetDoorsCount);
        if (draftData.closetDoorType) setClosetDoorType(draftData.closetDoorType);
        if (draftData.deskLengthCm !== undefined) setDeskLengthCm(draftData.deskLengthCm);
        if (draftData.deskWidthCm !== undefined) setDeskWidthCm(draftData.deskWidthCm);
        if (draftData.deskHeightCm !== undefined) setDeskHeightCm(draftData.deskHeightCm);
        if (draftData.hasLReturn !== undefined) setHasLReturn(draftData.hasLReturn);
        if (draftData.bodyMaterial) setBodyMaterial(draftData.bodyMaterial);
        if (draftData.doorMaterial) setDoorMaterial(draftData.doorMaterial);
        if (draftData.edgePvc) setEdgePvc(draftData.edgePvc);
        if (draftData.hardwareBrand) setHardwareBrand(draftData.hardwareBrand);
        if (draftData.countertopType) setCountertopType(draftData.countertopType);

        const draftCustomUnitsRaw =
          Array.isArray(draftData.customUnits) && draftData.customUnits.length > 0
            ? draftData.customUnits
            : Array.isArray(draftData.initialMaterials?.sectionParts)
              ? draftData.initialMaterials.sectionParts
              : [];
        const restoredUnits: CustomPartItem[] = draftCustomUnitsRaw.map((u: CustomPartItem) => ({ ...u }));
        const mappings = draftData.initialMaterials?.materialMappings;
        if (Array.isArray(mappings)) {
          for (const m of mappings) {
            for (const u of restoredUnits) {
              const raw = (u.rawMaterial || u.material || "").trim();
              const thick = u.thicknessMm ?? 16;
              if (raw === m.rawMaterial && thick === m.thicknessMm && !u.materialProductId) {
                u.materialProductId = m.productId;
                u.material = m.productName;
              }
            }
          }
        }

        let restoredRawParts: RawPartItem[] =
          Array.isArray(draftData.testBlumParts) && draftData.testBlumParts.length > 0
            ? [...draftData.testBlumParts]
            : restoredUnits.length > 0
              ? restoredUnits.map((u, idx) => customPartToRawPart(u, idx))
              : [];

        if (restoredRawParts.length === 0) {
          const legacySynth: RawPartItem[] = [];
          const dBaseM = Number(draftData.baseLengthM || 0);
          const dWallM = Number(draftData.wallLengthM || 0);
          const dDoorH = Number(draftData.doorHeightMm || 0);
          const dDoorW = Number(draftData.doorWidthMm || 0);
          const dDoorT = Number(draftData.doorThicknessMm || 18);
          const dDoorC = Number(draftData.doorCount || 0);
          const dClosetL = Number(draftData.closetLengthM || 0);
          const dClosetH = Number(draftData.closetHeightM || 2.4);
          const dClosetD = Number(draftData.closetDepthCm || 60);
          const dDeskL = Number(draftData.deskLengthCm || 0);
          const dDeskW = Number(draftData.deskWidthCm || 60);

          if (dBaseM > 0) {
            legacySynth.push({
              id: "legacy-base-carcass",
              name: `بدنه کابینت زمینی (${dBaseM} متر)`,
              length: Math.round(dBaseM * 1000),
              height: Math.round(dBaseM * 1000),
              width: 560,
              thickness: 16,
              count: 1,
              material: draftData.bodyMaterial || "ام‌دی‌اف سفید ۱۶ میل",
              allowRotation: true,
              edges: { top: true, bottom: false, left: false, right: false },
              edgeThickness: 2,
            });
          }
          if (dWallM > 0) {
            legacySynth.push({
              id: "legacy-wall-carcass",
              name: `بدنه کابینت هوایی (${dWallM} متر)`,
              length: Math.round(dWallM * 1000),
              height: Math.round(dWallM * 1000),
              width: 340,
              thickness: 16,
              count: 1,
              material: draftData.bodyMaterial || "ام‌دی‌اف سفید ۱۶ میل",
              allowRotation: true,
              edges: { top: true, bottom: false, left: false, right: false },
              edgeThickness: 2,
            });
          }
          if (dDoorC > 0 && dDoorH > 0 && dDoorW > 0) {
            legacySynth.push({
              id: "legacy-door-leaf",
              name: "درب پیش‌نویس قبلی",
              length: dDoorH,
              height: dDoorH,
              width: dDoorW,
              thickness: dDoorT || 18,
              count: dDoorC,
              material: draftData.doorMaterial || "ام‌دی‌اف ۱۸ میل",
              isDoor: true,
              allowRotation: false,
              edges: { top: true, bottom: true, left: true, right: true },
              edgeThickness: 2,
            });
          }
          if (dClosetL > 0) {
            legacySynth.push({
              id: "legacy-closet-panel",
              name: `یونیت کمد و کلوزت (${dClosetL} متر)`,
              length: Math.round(dClosetH * 1000),
              height: Math.round(dClosetH * 1000),
              width: Math.round(dClosetD * 10),
              thickness: 16,
              count: Math.max(1, Math.round(dClosetL)),
              material: draftData.bodyMaterial || "ام‌دی‌اف سفید ۱۶ میل",
              allowRotation: true,
              edges: { top: true, bottom: false, left: false, right: false },
              edgeThickness: 2,
            });
          }
          if (dDeskL > 0) {
            legacySynth.push({
              id: "legacy-desk-top",
              name: `صفحه میز (${dDeskL}×${dDeskW} cm)`,
              length: Math.round(dDeskL * 10),
              height: Math.round(dDeskL * 10),
              width: Math.round(dDeskW * 10),
              thickness: 18,
              count: 1,
              material: draftData.bodyMaterial || "ام‌دی‌اف ۱۸ میل",
              allowRotation: true,
              edges: { top: true, bottom: true, left: true, right: true },
              edgeThickness: 2,
            });
          }
          if (legacySynth.length > 0) {
            restoredRawParts = legacySynth;
            restoredUnits.push(...legacySynth.map((p, idx) => rawPartToCustomPart(p, idx)));
          }
        }

        const restoredSawState: SawOptimizerState =
          draftData.step2SawState && typeof draftData.step2SawState === "object"
            ? {
                ...DEFAULT_SAW_OPTIMIZER_STATE,
                ...draftData.step2SawState,
                exclusionZones: Array.isArray(draftData.step2SawState.exclusionZones)
                  ? draftData.step2SawState.exclusionZones
                  : [],
              }
            : { ...DEFAULT_SAW_OPTIMIZER_STATE };
        setStep2SawState(restoredSawState);
        const restoredStudioSnapshot =
          draftData.studioSnapshot && typeof draftData.studioSnapshot === "object"
            ? draftData.studioSnapshot
            : null;
        studioSnapshotRef.current = restoredStudioSnapshot;
        setStudioSnapshot(restoredStudioSnapshot);

        const restoredQuickEntrySnapshot =
          draftData.quickEntryDraftState && typeof draftData.quickEntryDraftState === "object"
            ? (draftData.quickEntryDraftState as QuickEntryDraftSnapshot)
            : null;
        quickEntryDraftStateRef.current = restoredQuickEntrySnapshot;
        setQuickEntryDraftState(restoredQuickEntrySnapshot);

        const restoredStep2UiState =
          draftData.step2UiState && typeof draftData.step2UiState === "object"
            ? (draftData.step2UiState as Step2UiDraftState)
            : {};
        setStep2UiState(restoredStep2UiState);

        const restoredRecovery =
          draftData.studioRecovery && typeof draftData.studioRecovery === "object"
            ? (draftData.studioRecovery as {
                clientRequestId?: unknown;
                pendingOrderId?: unknown;
                expectedRevision?: unknown;
                pendingOrderSummary?: unknown;
              })
            : null;
        const restoredClientRequestId =
          typeof restoredRecovery?.clientRequestId === "string" &&
          restoredRecovery.clientRequestId.trim()
            ? restoredRecovery.clientRequestId.trim()
            : typeof draftData.clientRequestId === "string" && draftData.clientRequestId.trim()
              ? draftData.clientRequestId.trim()
              : uuid();
        const restoredPendingOrderId =
          typeof restoredRecovery?.pendingOrderId === "string" &&
          restoredRecovery.pendingOrderId.trim()
            ? restoredRecovery.pendingOrderId.trim()
            : null;
        const restoredExpectedRevision =
          typeof restoredRecovery?.expectedRevision === "number" &&
          Number.isFinite(restoredRecovery.expectedRevision)
            ? restoredRecovery.expectedRevision
            : undefined;
        setClientRequestId(restoredClientRequestId);
        setStudioPendingOrderId(restoredPendingOrderId);
        setStudioExpectedRevision(restoredExpectedRevision);
        setStudioPendingOrderSummary(
          restoredRecovery?.pendingOrderSummary &&
            typeof restoredRecovery.pendingOrderSummary === "object"
            ? restoredRecovery.pendingOrderSummary
            : null,
        );

        const restoredDoorFacadeStudioDraft =
          draftData.doorFacadeStudioDraft &&
          typeof draftData.doorFacadeStudioDraft === "object" &&
          Array.isArray(draftData.doorFacadeStudioDraft.rows)
            ? (draftData.doorFacadeStudioDraft as StudioDraft)
            : null;
        doorFacadeStudioDraftRef.current = restoredDoorFacadeStudioDraft;
        setDoorFacadeStudioDraft(restoredDoorFacadeStudioDraft);
        if (restoredDoorFacadeStudioDraft) {
          useStudioStore.getState().loadDraft(restoredDoorFacadeStudioDraft, {
            clientRequestId: restoredClientRequestId,
            pendingOrderId: restoredPendingOrderId,
            expectedRevision: restoredExpectedRevision,
          });
        } else {
          useStudioStore.getState().setRecoveryState({
            clientRequestId: restoredClientRequestId,
            pendingOrderId: restoredPendingOrderId,
            expectedRevision: restoredExpectedRevision,
          });
        }

        const validStep2Modes: Step2Mode[] = [
          "question",
          "door_facade_studio",
          "studio_3d",
          "quick_entry",
          "file_import",
          "nesting",
          "dxf_import",
          "excel_import",
        ];
        if (validStep2Modes.includes(draftData.step2Mode)) {
          const restoredMode: Step2Mode =
            draftData.step2Mode === "dxf_import" || draftData.step2Mode === "excel_import"
              ? "file_import"
              : draftData.step2Mode;
          setStep2Mode(restoredMode);
        } else if (isStudioDraftActive(restoredDoorFacadeStudioDraft)) {
          setStep2Mode("door_facade_studio");
        } else if (restoredStudioSnapshot) {
          setStep2Mode("studio_3d");
        } else if (
          restoredQuickEntrySnapshot &&
          Array.isArray(restoredQuickEntrySnapshot.rows) &&
          restoredQuickEntrySnapshot.rows.length > 0
        ) {
          setStep2Mode("quick_entry");
        } else if (restoredRawParts.length > 0) {
          setStep2Mode("nesting");
        } else if (
          shouldDefaultToDoorFacadeStudio({
            productType: draftData.productType,
            savedStep2Mode: draftData.step2Mode,
            hasLegacyParts: restoredRawParts.length > 0,
            hasStudioDraft: isStudioDraftActive(restoredDoorFacadeStudioDraft),
          })
        ) {
          setStep2Mode("door_facade_studio");
        }

        if (Array.isArray(draftData.pendingExcelParts)) setPendingExcelParts(draftData.pendingExcelParts);
        if (Array.isArray(draftData.pendingDxfParts)) setPendingDxfParts(draftData.pendingDxfParts);
        if (draftData.studioSuggestedMetrics) setStudioSuggestedMetrics(draftData.studioSuggestedMetrics);

        const nestableRestored = restoredRawParts.filter(isNestableRawPart);
        setCustomUnits(restoredUnits);
        setTestBlumParts(restoredRawParts);
        setTestBlumNestingResult(
          nestableRestored.length > 0
            ? optimizeMultiMaterial(
                nestableRestored,
                sawStateToNestingOptions(restoredSawState, studioOffcuts),
              )
            : null,
        );
        const restoredLockedPlan =
          draftData.lockedNestingPlan ??
          draftData.initialMaterials?.lockedNestingPlan ??
          null;
        setLockedNestingPlan(
          restoredLockedPlan && restoredLockedPlan.version === 1
            ? (restoredLockedPlan as LockedNestingPlanV1)
            : null,
        );
        setEdgeTapeCustomMeters(draftData.edgeTapeCustomMeters ?? null);
        setBodySheetsCustomCount(draftData.bodySheetsCustomCount ?? null);
        setDoorSheetsCustomCount(draftData.doorSheetsCustomCount ?? null);
        setHingesCustomCount(draftData.hingesCustomCount ?? null);
        setCountertopCustomMeters(draftData.countertopCustomMeters ?? null);
        setOrderRates(draftData.orderRates || {});
        setServiceLines(draftData.serviceLines || []);
        if (draftData.documentMode) setDocumentMode(draftData.documentMode);
        if (draftData.discountType) setDiscountType(draftData.discountType);
        if (draftData.discountPercent !== undefined) setDiscountPercent(draftData.discountPercent);
        if (draftData.discountFixedAmount !== undefined) setDiscountFixedAmount(draftData.discountFixedAmount);
        if (draftData.depositPercent !== undefined) setDepositPercent(draftData.depositPercent);
        if (draftData.validityDays !== undefined) setValidityDays(draftData.validityDays);
        if (draftData.dueDate) setDueDate(draftData.dueDate);
        if (draftData.orderPriority !== undefined) setOrderPriority(draftData.orderPriority);
        if (draftData.orderNotes) setOrderNotes(draftData.orderNotes);
        if (draftData.sendSmsTracking !== undefined) setSendSmsTracking(Boolean(draftData.sendSmsTracking));
        if (draftData.selectedWarehouseId) setSelectedWarehouseId(draftData.selectedWarehouseId);
        if (draftData.targetQuantity > 0) setTargetQuantity(draftData.targetQuantity);
        const savedStep = Number(draftData.currentStep) || 1;
        setCurrentStep(
          draftData.wizardVersion !== 3 && draftData.wizardVersion !== 4 && savedStep === 4
            ? 2
            : Math.min(3, Math.max(1, savedStep)),
        );

        const resolvedActiveDraftId =
          meta && meta.id !== undefined
            ? meta.id
            : typeof draftData.activeDraftId === "string" && draftData.activeDraftId.trim()
              ? draftData.activeDraftId.trim()
              : null;
        const resolvedActiveDraftTitle =
          meta && meta.title !== undefined
            ? meta.title
            : typeof draftData.activeDraftTitle === "string" && draftData.activeDraftTitle.trim()
              ? draftData.activeDraftTitle.trim()
              : null;

        const resolvedRevision =
          typeof meta?.revision === "number" && meta.revision >= 1
            ? meta.revision
            : typeof draftData.activeDraftRevision === "number" && draftData.activeDraftRevision >= 1
              ? draftData.activeDraftRevision
              : 1;

        activeDraftIdRef.current = resolvedActiveDraftId;
        activeDraftTitleRef.current = resolvedActiveDraftTitle;
        activeDraftRevisionRef.current = resolvedRevision;
        setActiveDraftId(resolvedActiveDraftId);
        setActiveDraftTitle(resolvedActiveDraftTitle);
        setActiveDraftRevision(resolvedRevision);
        onActiveDraftChangeRef.current?.({
          id: resolvedActiveDraftId,
          title: resolvedActiveDraftTitle,
        });
        if (typeof draftData.draftHandoverNote === "string") {
          setDraftHandoverNote(draftData.draftHandoverNote);
        }
        setLastSavedAtIso(typeof draftData.savedAt === "string" ? draftData.savedAt : new Date().toISOString());
        const preserveEmergencyDirty = Boolean(meta?.fromEmergencyAutosave);
        setIsDirtySinceSave(preserveEmergencyDirty);
        hasEditedInSessionRef.current = preserveEmergencyDirty;
        setDraftRestoreToken((t) => t + 1);

        if (!meta?.silent) {
          toast.success(
            meta?.title
              ? `پیش‌نویس «${meta.title}» با موفقیت بازیابی شد.`
              : "پیش‌نویس قبلی سفارش با موفقیت بازیابی شد.",
          );
        }
      } catch (err) {
        isRestoringRef.current = false;
        throw err;
      }
    },
    [resetWizardFields, studioOffcuts],
  );

  React.useEffect(() => {
    if (!open) {
      setSubmittedOrderGuidance(null);
      setCreatedOrderSummary(null);
      setNavConfirmDialog(null);
      handledInitialDraftRef.current = null;
      return;
    }

    const initKey = initialDraftId
      ? `id:${initialDraftId}`
      : initialLocalDraftPayload
        ? "local"
        : null;
    if (initKey && handledInitialDraftRef.current !== initKey) {
      handledInitialDraftRef.current = initKey;
      if (initialLocalDraftPayload) {
        const linkedId =
          typeof initialLocalDraftPayload.activeDraftId === "string" &&
          initialLocalDraftPayload.activeDraftId.trim()
            ? initialLocalDraftPayload.activeDraftId.trim()
            : null;
        const linkedTitle =
          typeof initialLocalDraftPayload.activeDraftTitle === "string" &&
          initialLocalDraftPayload.activeDraftTitle.trim()
            ? initialLocalDraftPayload.activeDraftTitle.trim()
            : null;
        applyDraftPayload(initialLocalDraftPayload, {
          id: linkedId,
          title: linkedTitle,
          fromEmergencyAutosave: true,
        });
        return;
      }
      if (initialDraftId && draftApi.getById) {
        setPendingResumeDraftId(initialDraftId);
        void draftApi
          .getById(initialDraftId)
          .then((detail) => {
            applyDraftPayload(detail.payload, {
              id: detail.isAutoSave ? null : detail.id,
              title: detail.isAutoSave ? null : detail.title,
            });
            if (detail.handoverNote) {
              setDraftHandoverNote(detail.handoverNote);
            }
          })
          .catch(() => {
            toast.error("بازیابی پیش‌نویس انتخاب‌شده ناموفق بود.");
          })
          .finally(() => {
            setPendingResumeDraftId(null);
          });
        return;
      }
    }

    if (initialCustomer) {
      setCurrentStep(1);
      setSelectedCustomerId(initialCustomer.id || "");
      setCustomerName(initialCustomer.fullName || "");
      setCustomerPhone(initialCustomer.phone || "");
      if (initialCustomer.address) {
        setProjectAddress(initialCustomer.address);
        setDeliveryDestination("PROJECT_ADDRESS");
      }
      setAdditionalPhones([]);
      setProjectTitle(`پروژه ساخت ${initialCustomer.fullName || ""}`);
      handleSelectProjectOrigin("DIRECT");
      return;
    }
    if (!sourceLead) return;
    setCurrentStep(1);
    setSelectedCustomerId(sourceLead.customerId || "");
    setCustomerName(sourceLead.contactName);
    setCustomerPhone(sourceLead.contactPhone);
    setAdditionalPhones([]);
    setProjectTitle(sourceLead.title);
    handleSelectProjectOrigin("DIRECT");
  }, [
    open,
    sourceLead,
    initialCustomer,
    initialDraftId,
    initialLocalDraftPayload,
    draftApi,
    applyDraftPayload,
  ]);

  React.useEffect(() => {
    try { localStorage.removeItem("kardo_wood_wizard_draft"); } catch {}
  }, []);

  // ذخیره خودکار اضطراری و ردیابی تغییرات ذخیره‌نشده (فقط پس از ویرایش کاربر در این نشست)
  React.useEffect(() => {
    if (!open || typeof window === "undefined") return;
    if (isRestoringRef.current) {
      didAutoSaveMountRef.current = true;
      return;
    }
    if (!didAutoSaveMountRef.current) {
      didAutoSaveMountRef.current = true;
      return;
    }
    if (!hasMeaningfulFormInput) return;
    hasEditedInSessionRef.current = true;
    setIsDirtySinceSave(true);
    setStudioAutosaveStatus("saving");

    const localTimer = setTimeout(() => {
      if (!hasEditedInSessionRef.current) return;
      const latestPayload = latestBuildDraftPayloadRef.current();
      const storeRecovery = useStudioStore.getState().recovery;
      const mergedPayload =
        !latestPayload.studioRecovery?.pendingOrderId && storeRecovery.pendingOrderId
          ? {
              ...latestPayload,
              studioRecovery: {
                ...latestPayload.studioRecovery,
                clientRequestId:
                  latestPayload.studioRecovery?.clientRequestId ?? storeRecovery.clientRequestId,
                pendingOrderId: storeRecovery.pendingOrderId,
                expectedRevision:
                  latestPayload.studioRecovery?.expectedRevision ?? storeRecovery.expectedRevision,
              },
            }
          : latestPayload;
      writeLocalEmergencyDraft(draftScopeKey, mergedPayload, currentUser?.id);
      setLocalEmergencyDraft(readLocalEmergencyDraft(draftScopeKey, currentUser?.id));
      if (!isOnline || !draftApi.upsertAutoSave) {
        setStudioAutosaveStatus("saved");
      }
    }, 250);

    const serverTimer =
      isOnline && draftApi.upsertAutoSave
        ? setTimeout(() => {
            if (!hasEditedInSessionRef.current || !draftApi.upsertAutoSave) return;
            const studioRowsCount = Array.isArray(doorFacadeStudioDraftRef.current?.rows)
              ? doorFacadeStudioDraftRef.current!.rows.length
              : 0;
            const studioUnitsCount = Array.isArray(studioSnapshotRef.current?.store?.wallUnits)
              ? studioSnapshotRef.current.store.wallUnits.length
              : 0;
            const quickRowsCount = Array.isArray(quickEntryDraftStateRef.current?.rows)
              ? quickEntryDraftStateRef.current.rows.filter(
                  (r) => r.name?.trim() || r.width?.trim() || r.height?.trim(),
                ).length
              : 0;
            const partsCount =
              studioRowsCount > 0
                ? studioRowsCount
                : customUnits.length > 0
                  ? customUnits.length
                  : testBlumParts.length > 0
                    ? testBlumParts.length
                    : quickRowsCount > 0
                      ? quickRowsCount
                      : studioUnitsCount;
            void draftApi
              .upsertAutoSave({
                title: "ذخیره خودکار اضطراری",
                currentStep,
                customerName: customerName.trim() || undefined,
                customerPhone: customerPhone.trim() || undefined,
                projectTitle: projectTitle.trim() || undefined,
                productType: productType || undefined,
                partsCount,
                scopeKey: draftScopeKey,
                payload: latestBuildDraftPayloadRef.current(),
              })
              .then(() => {
                setStudioAutosaveStatus("saved");
                void queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
              })
              .catch(() => {
                // Silent emergency fallback: local copy is already preserved
                setStudioAutosaveStatus("saved");
              });
          }, 2000)
        : null;

    return () => {
      clearTimeout(localTimer);
      if (serverTimer) clearTimeout(serverTimer);
    };
  }, [
    open,
    draftScopeKey,
    currentUser?.id,
    isOnline,
    draftApi,
    queryClient,
    hasMeaningfulFormInput,
    buildDraftPayload,
    currentStep,
    step2Mode,
    step2SawState,
    customerName,
    customerPhone,
    projectTitle,
    productType,
    customUnits.length,
    testBlumParts.length,
  ]);

  // پاک‌سازی هم‌زمان پرچم بازیابی پس از اجرای افکت ذخیره خودکار و هیدراسیون ابزارها
  React.useEffect(() => {
    if (!isRestoringRef.current) return;
    const timer = setTimeout(() => {
      isRestoringRef.current = false;
    }, 0);
    return () => clearTimeout(timer);
  }, [draftRestoreToken, selectedWarehouseId]);

  // ذخیره هم‌زمان در حافظه محلی هنگام رفرش (F5) یا بستن تب برای جلوگیری از ازدست‌رفتن آخرین تغییرات
  React.useEffect(() => {
    if (!open || submittedOrderGuidance || typeof window === "undefined") return;
    const flushEmergencyDraftToLocal = () => {
      if (!hasMeaningfulFormInputRef.current) return;
      const payload = latestBuildDraftPayloadRef.current();
      writeLocalEmergencyDraft(draftScopeKey, payload, currentUser?.id);
    };
    window.addEventListener("pagehide", flushEmergencyDraftToLocal);
    window.addEventListener("beforeunload", flushEmergencyDraftToLocal);
    return () => {
      window.removeEventListener("pagehide", flushEmergencyDraftToLocal);
      window.removeEventListener("beforeunload", flushEmergencyDraftToLocal);
    };
  }, [open, submittedOrderGuidance, draftScopeKey, currentUser?.id]);

  // قفل نرم ویرایش هم‌زمان برای پیش‌نویس‌های سروری بازشده
  React.useEffect(() => {
    if (!open || !activeDraftId || !draftApi.lock) return;
    let cancelled = false;
    const lockedId = activeDraftId;
    void draftApi
      .lock(lockedId)
      .then((res) => {
        if (!cancelled && res?.conflictEditor) {
          toast.warning(
            `توجه: این پیش‌نویس هم‌زمان توسط «${res.conflictEditor.fullName}» در حال ویرایش است.`,
          );
        }
      })
      .catch((err: any) => {
        if (!cancelled && err?.status === 409) {
          toast.warning(
            err?.message || "این پیش‌نویس هم‌اکنون در قفل ویرایش کاربر دیگری است.",
          );
        }
      });

    const heartbeat = setInterval(() => {
      if (!cancelled && draftApi.lock) {
        void draftApi.lock(lockedId).catch(() => {});
      }
    }, 45_000);

    return () => {
      cancelled = true;
      clearInterval(heartbeat);
      if (draftApi.unlock) {
        void draftApi.unlock(lockedId).catch(() => {});
      }
    };
  }, [open, activeDraftId, draftApi]);

  const computeSuggestedDraftTitle = React.useCallback(() => {
    if (activeDraftTitle) return activeDraftTitle;
    const auto = [projectTitle.trim(), customerName.trim()].filter(Boolean).join(" — ");
    return auto || `پیش‌نویس سفارش (مرحله ${toFa(currentStep)})`;
  }, [activeDraftTitle, projectTitle, customerName, currentStep]);

  const triggerUndoBanner = React.useCallback((label: string, ids: string[]) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoDraftState({ label, ids });
    undoTimerRef.current = setTimeout(() => {
      setUndoDraftState(null);
    }, 8000);
  }, []);

  React.useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const draftMetricsRef = React.useRef({
    totalMeters: 0,
    canPriceOrder: false,
    missingRates: true,
    finalTotal: 0,
  });

  const handleSaveDraft = React.useCallback(
    async (opts?: { customTitle?: string; handoverNote?: string; forceNew?: boolean }): Promise<boolean> => {
      if (isSavingDraft) return false;
      setIsSavingDraft(true);
      try {
        const payload = buildDraftPayload();
        const studioRowsCount = Array.isArray(payload.doorFacadeStudioDraft?.rows)
          ? payload.doorFacadeStudioDraft.rows.length
          : 0;
        const studioUnitsCount = Array.isArray(payload.studioSnapshot?.store?.wallUnits)
          ? payload.studioSnapshot.store.wallUnits.length
          : 0;
        const quickRowsCount = Array.isArray(payload.quickEntryDraftState?.rows)
          ? payload.quickEntryDraftState.rows.filter(
              (r: any) => r?.name?.trim() || r?.width?.trim() || r?.height?.trim(),
            ).length
          : 0;
        const partsCount =
          studioRowsCount > 0
            ? studioRowsCount
            : customUnits.length > 0
              ? customUnits.length
              : testBlumParts.length > 0
                ? testBlumParts.length
                : quickRowsCount > 0
                  ? quickRowsCount
                  : studioUnitsCount;
        const explicitTitle = opts?.customTitle?.trim() || undefined;
        const effectiveNote =
          opts?.handoverNote !== undefined
            ? opts.handoverNote.trim()
            : draftHandoverNote.trim();
        if (opts?.handoverNote !== undefined) {
          setDraftHandoverNote(opts.handoverNote);
          payload.draftHandoverNote = opts.handoverNote;
        }
        const liveMetrics = draftMetricsRef.current;
        const hasCustomerReady = Boolean(
          projectOrigin && customerName.trim() && customerPhone.trim(),
        );
        const hasSpecsReady = Boolean(
          technicalReadinessStatus &&
            (customUnits.length > 0 ||
              testBlumParts.length > 0 ||
              studioRowsCount > 0 ||
              studioUnitsCount > 0 ||
              quickRowsCount > 0 ||
              liveMetrics.totalMeters > 0 ||
              technicalReadinessStatus === "NEEDS_MEASUREMENT"),
        );
        const hasPricingReady = Boolean(
          liveMetrics.canPriceOrder && !liveMetrics.missingRates && liveMetrics.finalTotal > 0,
        );
        const dto = {
          title: explicitTitle,
          currentStep,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          projectTitle: projectTitle.trim() || undefined,
          productType: productType || undefined,
          partsCount,
          handoverNote: effectiveNote || undefined,
          estimatedTotal: liveMetrics.finalTotal > 0 ? liveMetrics.finalTotal : undefined,
          hasCustomerInfo: hasCustomerReady,
          hasSpecsInfo: hasSpecsReady,
          hasPricingInfo: hasPricingReady,
          scopeKey: draftScopeKey,
          payload,
        };

        const shouldUpdateExisting = Boolean(activeDraftId && !opts?.forceNew && draftApi.update);
        const savedStamp = new Date().toISOString();

        if (shouldUpdateExisting && activeDraftId && draftApi.update) {
          const updated = await draftApi.update(activeDraftId, {
            ...dto,
            expectedRevision: activeDraftRevisionRef.current ?? 1,
          });
          const nextRev =
            typeof updated.revision === "number" && updated.revision >= 1
              ? updated.revision
              : (activeDraftRevisionRef.current ?? 1) + 1;
          activeDraftIdRef.current = updated.id;
          activeDraftTitleRef.current = updated.title;
          activeDraftRevisionRef.current = nextRev;
          setActiveDraftId(updated.id);
          setActiveDraftTitle(updated.title);
          setActiveDraftRevision(nextRev);
          onActiveDraftChangeRef.current?.({ id: updated.id, title: updated.title });
          setIsDirtySinceSave(false);
          setLastSavedAtIso(updated.updatedAt || savedStamp);
          hasEditedInSessionRef.current = false;
          clearLocalEmergencyDraft(draftScopeKey, currentUser?.id);
          setLocalEmergencyDraft(null);
          if (draftApi.clearAutoSave) {
            void draftApi.clearAutoSave(draftScopeKey).catch(() => {});
          }
          await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
          toast.success(`پیش‌نویس «${updated.title}» بروزرسانی شد.`);
        } else if (draftApi.create) {
          const created = await draftApi.create(dto);
          const createdRev =
            typeof created.revision === "number" && created.revision >= 1 ? created.revision : 1;
          activeDraftIdRef.current = created.id;
          activeDraftTitleRef.current = created.title;
          activeDraftRevisionRef.current = createdRev;
          setActiveDraftId(created.id);
          setActiveDraftTitle(created.title);
          setActiveDraftRevision(createdRev);
          onActiveDraftChangeRef.current?.({ id: created.id, title: created.title });
          setIsDirtySinceSave(false);
          setLastSavedAtIso(created.updatedAt || savedStamp);
          hasEditedInSessionRef.current = false;
          clearLocalEmergencyDraft(draftScopeKey, currentUser?.id);
          setLocalEmergencyDraft(null);
          if (draftApi.clearAutoSave) {
            void draftApi.clearAutoSave(draftScopeKey).catch(() => {});
          }
          await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
          toast.success(`پیش‌نویس «${created.title}» در سامانه ذخیره شد.`);
        } else {
          writeLocalEmergencyDraft(draftScopeKey, payload, currentUser?.id);
          setLocalEmergencyDraft(readLocalEmergencyDraft(draftScopeKey, currentUser?.id));
          setIsDirtySinceSave(false);
          setLastSavedAtIso(savedStamp);
          toast.success("پیش‌نویس در حافظه مرورگر ذخیره شد.");
        }
        setIsCustomDraftDialogOpen(false);
        return true;
      } catch (err) {
        writeLocalEmergencyDraft(draftScopeKey, buildDraftPayload(), currentUser?.id);
        setLocalEmergencyDraft(readLocalEmergencyDraft(draftScopeKey, currentUser?.id));
        toast.warning(
          `ذخیره در سرور ناموفق بود و در حافظه موقت مرورگر نگهداری شد: ${formatWizardError(err, "خطای ارتباط با سرور")}`,
        );
        return false;
      } finally {
        setIsSavingDraft(false);
      }
    },
    [
      isSavingDraft,
      buildDraftPayload,
      customUnits.length,
      testBlumParts.length,
      draftHandoverNote,
      projectOrigin,
      customerName,
      customerPhone,
      technicalReadinessStatus,
      currentStep,
      projectTitle,
      productType,
      draftScopeKey,
      activeDraftId,
      draftApi,
      currentUser?.id,
      queryClient,
    ],
  );

  // میانبر Ctrl+S / Cmd+S برای ذخیره سریع پیش‌نویس در هر مرحله
  React.useEffect(() => {
    if (!open || submittedOrderGuidance) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveDraft();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submittedOrderGuidance, handleSaveDraft]);

  function handleRequestClose() {
    if (submittedOrderGuidance) {
      setNavConfirmDialog(null);
      onClose();
      return;
    }
    setNavConfirmDialog({ action: "cancel", fromStep: currentStep });
  }

  async function handleResumeServerDraft(draft: WoodOrderDraftSummary) {
    if (!draftApi.getById) return;
    setPendingResumeDraftId(draft.id);
    try {
      const detail = await draftApi.getById(draft.id);
      applyDraftPayload(detail.payload, {
        id: detail.isAutoSave ? null : detail.id,
        title: detail.isAutoSave ? null : detail.title,
        revision: detail.isAutoSave ? 1 : (detail.revision ?? draft.revision ?? 1),
      });
      if (detail.handoverNote) {
        setDraftHandoverNote(detail.handoverNote);
      }
      setIsDraftsDialogOpen(false);
    } catch (err) {
      toast.error(formatWizardError(err, "بازیابی پیش‌نویس ناموفق بود."));
    } finally {
      setPendingResumeDraftId(null);
    }
  }

  function handleResumeLocalDraft(localDraft: LocalEmergencyDraftEntry) {
    const p = localDraft.payload || {};
    const linkedId =
      typeof p.activeDraftId === "string" && p.activeDraftId.trim()
        ? p.activeDraftId.trim()
        : null;
    const linkedTitle =
      typeof p.activeDraftTitle === "string" && p.activeDraftTitle.trim()
        ? p.activeDraftTitle.trim()
        : null;
    applyDraftPayload(p, {
      id: linkedId,
      title: linkedTitle,
      fromEmergencyAutosave: true,
    });
    setIsDraftsDialogOpen(false);
  }

  async function handleDeleteServerDraft(draft: WoodOrderDraftSummary) {
    if (!draftApi.remove) return;
    setPendingDeleteDraftId(draft.id);
    try {
      await draftApi.remove(draft.id);
      if (activeDraftId === draft.id) {
        activeDraftIdRef.current = null;
        activeDraftTitleRef.current = null;
        setActiveDraftId(null);
        setActiveDraftTitle(null);
        onActiveDraftChangeRef.current?.({ id: null, title: null });
      }
      if (draft.isAutoSave) {
        clearLocalEmergencyDraft(draftScopeKey, currentUser?.id);
        setLocalEmergencyDraft(null);
      } else if (draftApi.restore) {
        triggerUndoBanner(`پیش‌نویس «${draft.title}» حذف شد.`, [draft.id]);
      }
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast.info(`پیش‌نویس «${draft.title}» حذف شد.`);
    } catch (err) {
      toast.error(formatWizardError(err, "حذف پیش‌نویس ناموفق بود."));
    } finally {
      setPendingDeleteDraftId(null);
    }
  }

  async function handleUpdateDraftMeta(
    draft: WoodOrderDraftSummary,
    patch: { title?: string; handoverNote?: string },
  ) {
    if (!draftApi.updateMeta) return;
    setPendingMetaDraftId(draft.id);
    try {
      const updated = await draftApi.updateMeta(draft.id, {
        ...patch,
        ...(typeof draft.revision === "number" ? { expectedRevision: draft.revision } : {}),
      });
      if (activeDraftId === draft.id) {
        setActiveDraftTitle(updated.title);
        if (typeof updated.revision === "number" && updated.revision >= 1) {
          activeDraftRevisionRef.current = updated.revision;
          setActiveDraftRevision(updated.revision);
        }
        if (patch.handoverNote !== undefined) {
          setDraftHandoverNote(patch.handoverNote);
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast.success(`مشخصات پیش‌نویس «${updated.title}» ذخیره شد.`);
    } catch (err) {
      toast.error(formatWizardError(err, "ویرایش مشخصات پیش‌نویس ناموفق بود."));
    } finally {
      setPendingMetaDraftId(null);
    }
  }

  async function handleDuplicateDraft(draft: WoodOrderDraftSummary) {
    if (!draftApi.duplicate) return;
    setPendingDuplicateDraftId(draft.id);
    try {
      const copy = await draftApi.duplicate(draft.id);
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast.success(`کپی «${copy.title}» ایجاد شد.`);
    } catch (err) {
      toast.error(formatWizardError(err, "کپی پیش‌نویس ناموفق بود."));
    } finally {
      setPendingDuplicateDraftId(null);
    }
  }

  async function handleBulkDeleteDrafts(ids: string[]) {
    if (!draftApi.bulkDelete || ids.length === 0) return;
    setIsBulkDeletingDrafts(true);
    try {
      const res = await draftApi.bulkDelete(ids);
      if (activeDraftId && ids.includes(activeDraftId)) {
        activeDraftIdRef.current = null;
        activeDraftTitleRef.current = null;
        setActiveDraftId(null);
        setActiveDraftTitle(null);
        onActiveDraftChangeRef.current?.({ id: null, title: null });
      }
      if (res.deletedIds.length > 0 && draftApi.bulkRestore) {
        triggerUndoBanner(`${toFa(res.deletedCount)} پیش‌نویس حذف شدند.`, res.deletedIds);
      }
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast.info(`${toFa(res.deletedCount)} پیش‌نویس حذف شد.`);
    } catch (err) {
      toast.error(formatWizardError(err, "حذف گروهی پیش‌نویس‌ها ناموفق بود."));
    } finally {
      setIsBulkDeletingDrafts(false);
    }
  }

  async function handleUndoDraftDelete() {
    if (!undoDraftState) return;
    const { ids } = undoDraftState;
    try {
      if (ids.length === 1 && draftApi.restore) {
        await draftApi.restore(ids[0]!);
      } else if (ids.length > 0 && draftApi.bulkRestore) {
        await draftApi.bulkRestore(ids);
      }
      setUndoDraftState(null);
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast.success("پیش‌نویس‌های حذف‌شده بازگردانی شدند.");
    } catch (err) {
      toast.error(formatWizardError(err, "بازگردانی پیش‌نویس ناموفق بود."));
    }
  }

  function handleDeleteLocalDraft(localDraft: LocalEmergencyDraftEntry) {
    try {
      window.localStorage.removeItem(localDraft.storageKey);
    } catch {}
    clearLocalEmergencyDraft(draftScopeKey, currentUser?.id);
    setLocalEmergencyDraft(null);
    toast.info("پیش‌نویس ذخیره‌شده در مرورگر حذف شد.");
  }

  function handleStartFreshFromDrafts() {
    isRestoringRef.current = true;
    try {
      resetWizardFields();
      setActiveDraftId(null);
      setActiveDraftTitle(null);
      hasEditedInSessionRef.current = false;
      didAutoSaveMountRef.current = false;
      setIsDraftsDialogOpen(false);
      toast.info("فرم خام جدید آماده ثبت سفارش است.");
    } finally {
      setTimeout(() => {
        isRestoringRef.current = false;
      }, 0);
    }
  }

  const customerSearch = useWizardPeopleSearch(customerSearchQuery, open && isCustomerDropdownOpen);
  const referrerSearch = useWizardPeopleSearch(referrerSearchQuery, open && isReferrerDropdownOpen);
  const filteredCustomers = customerSearch.matches;
  const filteredReferrers = referrerSearch.matches;
  const { data: selectedCustomer } = useQuery({
    queryKey: ["customers", "wood-order-detail", selectedCustomerId],
    queryFn: () => getCustomer(selectedCustomerId),
    enabled: open && !!selectedCustomerId,
    staleTime: 30_000,
  });
  const { data: selectedReferrer } = useQuery({
    queryKey: ["customers", "wood-order-detail", selectedReferrerId],
    queryFn: () => getCustomer(selectedReferrerId),
    enabled: open && !!selectedReferrerId,
    staleTime: 30_000,
  });
  const selectedCustomerAddress = selectedCustomer?.address ||
    (initialCustomer?.id === selectedCustomerId ? initialCustomer?.address : undefined);

  // بارگذاری انبارها و انتخاب خودکار اولین انبار فعال در صورت خالی بودن
  const { data: warehouses = [] } = useQuery<WarehouseType[]>({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
    enabled: open,
  });

  React.useEffect(() => {
    if (open && !selectedWarehouseId && warehouses.length > 0) {
      const firstActive = warehouses.find((w) => w.isActive !== false) ?? warehouses[0];
      if (firstActive?.id) {
        if (!hasEditedInSessionRef.current) {
          isRestoringRef.current = true;
        }
        setSelectedWarehouseId(firstActive.id);
      }
    }
  }, [open, selectedWarehouseId, warehouses]);

  // تغییر منشأ پروژه («مراجعهٔ مستقیم» یا «معرفی همکار»)
  function handleSelectProjectOrigin(origin: "DIRECT" | "COLLABORATOR_REFERRAL") {
    setProjectOrigin(origin);
    setCustomerType(origin === "COLLABORATOR_REFERRAL" ? "B2B" : "B2C");
    if (origin === "DIRECT") {
      // اگر پروژه از «معرفی همکار» به «مستقیم» تغییر کرد، شناسهٔ معرف باید هم در فرم و هم در رکورد ذخیره‌شده خالی باشد
      setSelectedReferrerId("");
      setReferrerName("");
      setReferrerPhone("");
      setReferrerSearchQuery("");
      setReferrerPhoneConflict(null);
      setReferrerSimilarNames([]);
    }
  }

  // استعلام زنده برای شماره و نام مشتری نهایی
  React.useEffect(() => {
    const hasPhone = Boolean(customerPhone.trim());
    const hasName = customerName.trim().length >= 2;
    if (selectedCustomerId || (!hasPhone && !hasName)) {
      setCustomerPhoneConflict(null);
      setCustomerSimilarNames([]);
      return;
    }
    const timer = setTimeout(() => {
      lookupCustomer({ phone: hasPhone ? customerPhone : undefined, name: hasName ? customerName.trim() : undefined })
        .then((res) => {
          if (res.exactMatch && res.exactMatch.id !== selectedCustomerId) {
            setCustomerPhoneConflict(res.exactMatch);
          } else {
            setCustomerPhoneConflict(null);
          }
          if (res.similarCustomers && res.similarCustomers.length > 0) {
            setCustomerSimilarNames(res.similarCustomers.filter((c) => c.id !== selectedCustomerId));
          } else {
            setCustomerSimilarNames([]);
          }
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [customerPhone, customerName, selectedCustomerId]);

  // استعلام زنده برای شماره و نام همکار معرف
  React.useEffect(() => {
    const hasRefPhone = Boolean(referrerPhone.trim());
    const hasRefName = referrerName.trim().length >= 2;
    if (projectOrigin !== "COLLABORATOR_REFERRAL" || selectedReferrerId || (!hasRefPhone && !hasRefName)) {
      setReferrerPhoneConflict(null);
      setReferrerSimilarNames([]);
      return;
    }
    const timer = setTimeout(() => {
      lookupCustomer({ phone: hasRefPhone ? referrerPhone : undefined, name: hasRefName ? referrerName.trim() : undefined })
        .then((res) => {
          if (res.exactMatch && res.exactMatch.id !== selectedReferrerId) {
            setReferrerPhoneConflict(res.exactMatch);
          } else {
            setReferrerPhoneConflict(null);
          }
          if (res.similarCustomers && res.similarCustomers.length > 0) {
            setReferrerSimilarNames(res.similarCustomers.filter((c) => c.id !== selectedReferrerId));
          } else {
            setReferrerSimilarNames([]);
          }
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [projectOrigin, referrerPhone, referrerName, selectedReferrerId]);

  // انتخاب مشتری نهایی
  function handleSelectCustomer(cust: Customer) {
    const full = cust.fullName || `${cust.firstName || ""} ${cust.lastName || ""}`;
    const ph = (cust.phones?.find(p => p.isPrimary) ?? cust.phones?.[0])?.phone || "";
    setAdditionalPhones((cust.phones || []).filter(p => p.phone !== ph).map(p => p.phone));
    queryClient.setQueryData(["customers", "wood-order-detail", cust.id], cust);
    setSelectedCustomerId(cust.id);
    setCustomerName(full.trim());
    setCustomerPhone(ph);

    if (cust.nationalId) setNationalId(cust.nationalId);
    if (cust.creditLimit) setCreditLimitTomans(toDisplay(cust.creditLimit));
    setCustomerPhoneConflict(null);
    setCustomerSimilarNames([]);
    setIsCustomerDropdownOpen(false);
    toast.success(`مشتری نهایی «${full}» انتخاب شد.`);
  }

  // انتخاب همکار معرف
  function handleSelectReferrer(ref: Customer) {
    const full = ref.fullName || `${ref.firstName || ""} ${ref.lastName || ""}`;
    const ph = ref.phones?.[0]?.phone || "";
    queryClient.setQueryData(["customers", "wood-order-detail", ref.id], ref);
    setSelectedReferrerId(ref.id);
    setReferrerName(full.trim());
    setReferrerPhone(ph);
    setReferrerPhoneConflict(null);
    setReferrerSimilarNames([]);
    setIsReferrerDropdownOpen(false);
    toast.success(`همکار معرف «${full}» انتخاب شد.`);
  }

  // ثبت سریع مشتری نهایی
  const createCustomerMutation = useMutation({
    mutationFn: (body: any) => createCustomer(body),
    onSuccess: (newCust: Customer) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.setQueryData(["customers", "wood-order-detail", newCust.id], newCust);
      setSelectedCustomerId(newCust.id);
      setCustomerPhoneConflict(null);
      setCustomerSimilarNames([]);
      setIsCustomerDropdownOpen(false);
      toast.success(`پرونده کارفرما «${customerName}» ثبت و به سفارش متصل گردید.`);
    },
    onError: (err: any) => {
      if (err?.error === "PHONE_ALREADY_USED" && err?.customerId) {
        toast.error(`این شماره قبلاً برای «${err.customerName || "شخص دیگری"}» ثبت شده است.`);
        setCustomerPhoneConflict({
          id: err.customerId,
          firstName: err.customerName || "کارفرما",
          fullName: err.customerName,
          phones: [{ phone: err.phone || customerPhone }],
        } as any);
        return;
      }
      toast.error(
        `خطا در ثبت مشتری: ${formatWizardError(err, "ثبت پرونده مشتری در سرور انجام نشد؛ لطفاً دوباره تلاش کنید.")}`,
      );
    },
  });

  function handleCreateNewCustomer() {
    if (!customerName.trim()) {
      toast.error("لطفاً نام و نام خانوادگی مشتری نهایی را وارد نمایید.");
      return;
    }
    if (!customerPhone.trim()) {
      toast.error("شماره تماس همراه کارفرما جهت ثبت پرونده الزامی است.");
      return;
    }
    if (!distinctPhones()) return;
    const { firstName, lastName } = splitQuickCreateFullName(customerName);

    createCustomerMutation.mutate({
      firstName,
      lastName,
      nationalId: nationalId.trim() || undefined,
      address: customerAddress.trim() || undefined,
      categoryId: customerCategoryId || undefined,
      creditLimit: creditLimitTomans ? Math.min(Math.round(fromDisplay(creditLimitTomans)), 2000000000) : undefined,
      creditDays: creditDays > 0 ? creditDays : undefined,
      note: customerSpecialNotes.trim() || undefined,
      phones: [
        { phone: customerPhone.trim(), isPrimary: true, label: "موبایل" },
        ...contactPhones.map(phone => ({ phone, isPrimary: false, label: "تماس تکمیلی" })),
      ],
    });
  }

  // ثبت سریع همکار معرف
  const createReferrerMutation = useMutation({
    mutationFn: (body: any) => createCustomer(body),
    onSuccess: (newRef: Customer) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.setQueryData(["customers", "wood-order-detail", newRef.id], newRef);
      setSelectedReferrerId(newRef.id);
      setReferrerPhoneConflict(null);
      setReferrerSimilarNames([]);
      setIsReferrerDropdownOpen(false);
      toast.success(`پرونده همکار معرف «${referrerName}» ثبت و متصل شد.`);
    },
    onError: (err: any) => {
      if (err?.error === "PHONE_ALREADY_USED" && err?.customerId) {
        toast.error(`این شماره قبلاً برای «${err.customerName || "همکار دیگری"}» ثبت شده است.`);
        setReferrerPhoneConflict({
          id: err.customerId,
          firstName: err.customerName || "همکار معرف",
          fullName: err.customerName,
          phones: [{ phone: err.phone || referrerPhone }],
        } as any);
        return;
      }
      toast.error(
        `خطا در ثبت همکار معرف: ${formatWizardError(err, "ثبت پرونده همکار معرف در سرور انجام نشد؛ لطفاً دوباره تلاش کنید.")}`,
      );
    },
  });

  function handleCreateNewReferrer() {
    if (!referrerName.trim()) {
      toast.error("لطفاً نام همکار معرف را وارد نمایید.");
      return;
    }
    if (!referrerPhone.trim()) {
      toast.error("شماره تماس همراه همکار معرف الزامی است.");
      return;
    }
    const { firstName, lastName } = splitQuickCreateFullName(referrerName);

    createReferrerMutation.mutate({
      firstName,
      lastName,
      note: "ثبت‌شده به عنوان همکار معرف در سفارشات کارگاهی",
      phones: [{ phone: referrerPhone.trim(), isPrimary: true, label: "موبایل" }],
    });
  }

  // محاسبات متراژ کل بر اساس نوع محصول
  const hasActiveStudioRows = isStudioDraftActive(doorFacadeStudioDraft);
  const studioCompileCacheRef = React.useRef<IncrementalCompileCache | null>(null);
  const studioCompiledPlan = React.useMemo<CanonicalOrderPlan | null>(() => {
    if (!hasActiveStudioRows || !doorFacadeStudioDraft) return null;
    const targetOrderId = studioPendingOrderId ?? doorFacadeStudioDraft.orderId ?? "draft-order";
    if (!studioCompileCacheRef.current) {
      studioCompileCacheRef.current = createIncrementalCompileCache(targetOrderId);
    }
    return compileStudioDraftIncremental(
      doorFacadeStudioDraft,
      { orderId: targetOrderId },
      studioCompileCacheRef.current,
    ).plan;
  }, [hasActiveStudioRows, doorFacadeStudioDraft, studioPendingOrderId]);

  const studioNestingAdaptation = React.useMemo(
    () => (studioCompiledPlan ? studioPlanToWizardNestingParts(studioCompiledPlan) : null),
    [studioCompiledPlan],
  );

  const studioDerivedCustomUnits = React.useMemo<CustomPartItem[]>(
    () => (studioCompiledPlan ? studioPlanToWizardCustomUnits(studioCompiledPlan) : []),
    [studioCompiledPlan],
  );

  const activeWizardCustomUnits = hasActiveStudioRows ? studioDerivedCustomUnits : customUnits;

  const sections = productSections.length ? productSections : productType ? [productType] : [];
  const productionParts=React.useMemo(()=>{
    const withRun = activeWizardCustomUnits.map(p=>{
      // قطعات کتابخانهٔ طراحی و اجزای همراه تیراژ مستقل خود را در `count` حمل میکنند؛
      // نباید دوبار در تیراژ بخش (sectionRuns) ضرب شوند.
      const designRunApplied = p.ignoreSectionRun === true || Boolean(p.designInstanceId && p.design && p.ignoreSectionRun !== false);
      const run = designRunApplied ? 1 : (sectionRuns[p.section||productType]??1);
      return {...p,count:p.count*run};
    });
    // قطعهٔ مشترک (تاج/پاخور سراسری) بین چند ردیف فقط یک بار محاسبه میشود
    return deduplicateSharedParts(withRun);
  },[activeWizardCustomUnits,sectionRuns,productType]);

  const hasCabinet = sections.includes("CABINET");
  const sectionMeters = Number(sections.reduce((sum, section) => {
    const run = sectionRuns[section] ?? 1;
    if (section === "DOOR") return sum + run * doorHeightMm * doorWidthMm / 1e6 * doorCount * 1.5;
    if (section === "CLOSET") return sum + run * closetLengthM * closetHeightM / 2.4;
    if (section === "DESK") return sum + run * deskLengthCm * deskWidthCm / 10000 * 2.2;
    return section === "CABINET" ? sum + run * (baseLengthM + wallLengthM * 0.7) : sum;
  }, 0).toFixed(2));

  const partsAreaMeters = React.useMemo(() => {
    if (productionParts.length === 0) return 0;
    const areaSqm = productionParts.reduce((sum, p) => {
      if (p.partKind === "SUB_ASSEMBLY" || p.sheetNestable === false || p.materialCostExempt === true) {
        return sum;
      }
      return sum + (((p.lengthMm || 0) * (p.widthMm || 0)) / 1_000_000) * (p.count || 1);
    }, 0);
    return Number(areaSqm.toFixed(2));
  }, [productionParts]);

  const totalMeters = sectionMeters > 0 ? sectionMeters : partsAreaMeters;

  const canPriceOrder = technicalReadinessStatus !== "NEEDS_MEASUREMENT"
    && (totalMeters > 0 || activeWizardCustomUnits.length > 0);
  const canConfirmFinalInvoice = canPriceOrder
    && technicalReadinessStatus !== "PRELIMINARY_ESTIMATE";
  const requiredServices = React.useMemo(() => {
    if (!canPriceOrder) return [];
    const services = new Set<string>();
    if (productionParts.length > 0) services.add("SAW");
    if (activeWizardCustomUnits.some((p) => [p.edgeL1, p.edgeL2, p.edgeW1, p.edgeW2].some((edge) => Boolean(edgeBandValue(edge))))) {
      services.add("EDGE");
    }
    if (activeWizardCustomUnits.some((p) => p.isCnc || (p.designOps?.length ?? 0) > 0)) {
      services.add("CNC");
    }
    if (hardwareScope === "WORKSHOP" && productionParts.length > 0) {
      services.add("ASSEMBLY");
    } else {
      services.delete("ASSEMBLY");
    }
    if (installationFee > 0) services.add("INST");
    return Array.from(services);
  }, [canPriceOrder, productionParts.length, activeWizardCustomUnits, hardwareScope, installationFee]);

  React.useEffect(() => {
    if (!canConfirmFinalInvoice) setDocumentMode("PROFORMA");
  }, [canConfirmFinalInvoice]);

  const effectiveNesting = React.useMemo<MultiMaterialNestingResult | null>(() => {
    if (!canPriceOrder) return null;
    if (hasActiveStudioRows && currentStep === 2 && step2Mode === "door_facade_studio") {
      return null;
    }
    const sawOpts = sawStateToNestingOptions(step2SawState, studioOffcuts);
    if (hasActiveStudioRows && studioNestingAdaptation) {
      return studioNestingAdaptation.nestableRawParts.length > 0
        ? optimizeMultiMaterial(studioNestingAdaptation.nestableRawParts, sawOpts)
        : null;
    }
    const nestableProd = productionParts.filter(isNestableCustomPart);
    const nestableTb = testBlumParts.filter(isNestableRawPart);
    const normGrain = (g?: string, allowRot?: boolean) =>
      g === "VERTICAL" || g === "HORIZONTAL" ? g : allowRot === false ? "VERTICAL" : "NONE";
    const prodSig = nestableProd
      .map(
        (p) =>
          `${p.id}:${p.lengthMm}x${p.widthMm}x${p.thicknessMm ?? 16}x${p.count}:${p.material ?? ""}:${normGrain(p.grain)}`,
      )
      .join("|");
    const tbSig = nestableTb
      .map(
        (p) =>
          `${p.id ?? ""}:${p.length || p.height || 0}x${p.width}x${p.thickness ?? 16}x${p.count}:${p.material ?? ""}:${normGrain(p.grain, p.allowRotation)}`,
      )
      .join("|");
    if (testBlumNestingResult && nestableTb.length > 0 && prodSig === tbSig) {
      return testBlumNestingResult;
    }
    if (nestableProd.length > 0) {
      const raw = nestableProd.map((p, idx) => customPartToRawPart(p, idx));
      return optimizeMultiMaterial(raw, sawOpts);
    }
    if (nestableTb.length > 0) {
      return optimizeMultiMaterial(nestableTb, sawOpts);
    }
    return null;
  }, [canPriceOrder, hasActiveStudioRows, currentStep, step2Mode, studioNestingAdaptation, productionParts, testBlumParts, testBlumNestingResult, step2SawState, studioOffcuts]);

  const realPartMetrics = React.useMemo(() => {
    if (productionParts.length === 0) return null;
    let pvcMetersRaw = 0;
    let hingesCount = 0;
    let hasBodyBoard = false;
    let hasDoorBoard = false;

    for (const p of productionParts) {
      if (p.partKind === "SUB_ASSEMBLY" || p.sheetNestable === false || p.materialCostExempt === true) {
        continue;
      }
      const count = p.count || 1;
      const L = (p.lengthMm || 0) / 1000;
      const W = (p.widthMm || 0) / 1000;
      const hasEdge = (e?: string) => Boolean(edgeBandValue(e));
      if (
        typeof p.totalEdgeBandLengthMm === "number" &&
        Number.isFinite(p.totalEdgeBandLengthMm) &&
        p.totalEdgeBandLengthMm > 0
      ) {
        pvcMetersRaw += (p.totalEdgeBandLengthMm / 1000) * count;
      } else {
        pvcMetersRaw +=
          ((hasEdge(p.edgeL1) ? L : 0) +
            (hasEdge(p.edgeL2) ? L : 0) +
            (hasEdge(p.edgeW1) ? W : 0) +
            (hasEdge(p.edgeW2) ? W : 0)) *
          count;
      }

      const isDoor = Boolean(p.isDoor || p.partType === "DOOR");
      if (isDoor) {
        hasDoorBoard = true;
        const hMm = Math.max(p.lengthMm || 0, p.widthMm || 0);
        const perLeaf = hMm > 2000 ? 5 : hMm > 1500 ? 4 : hMm > 1000 ? 3 : 2;
        hingesCount += perLeaf * count;
      } else if (p.partType !== "GLASS") {
        hasBodyBoard = true;
      }
    }

    let bodySheets = 0;
    let doorSheets = 0;
    if (effectiveNesting && effectiveNesting.groups.length > 0) {
      for (const grp of effectiveNesting.groups) {
        const sheetsCount = grp.newSheetsCount > 0 ? grp.newSheetsCount : grp.totalSheetsCount;
        let grpBodyArea = 0;
        let grpDoorArea = 0;
        for (const s of grp.sheets) {
          for (const placed of s.parts) {
            const area = (placed.width || 0) * (placed.height || 0);
            if (placed.isDoor) grpDoorArea += area;
            else grpBodyArea += area;
          }
        }
        if (grpDoorArea > 0 && grpBodyArea === 0) {
          doorSheets += sheetsCount;
        } else if (grpBodyArea > 0 && grpDoorArea === 0) {
          bodySheets += sheetsCount;
        } else if (grpDoorArea + grpBodyArea > 0) {
          const doorShare = grpDoorArea / (grpDoorArea + grpBodyArea);
          const dCount = Math.max(1, Math.round(sheetsCount * doorShare));
          doorSheets += dCount;
          bodySheets += Math.max(0, sheetsCount - dCount);
        }
      }
    } else {
      if (hasBodyBoard) bodySheets = Math.max(1, Math.ceil(partsAreaMeters / 2.9));
      if (hasDoorBoard) doorSheets = Math.max(1, Math.ceil(partsAreaMeters / 2.9));
    }

    return {
      pvcMeters: Math.ceil(pvcMetersRaw),
      bodySheets,
      doorSheets,
      hingesCount,
    };
  }, [productionParts, effectiveNesting, partsAreaMeters]);

  // محاسبات متریال مصرفی (مبتنی بر قطعات و چیدمان واقعی در گام ۲)
  const effectivePvcMeters = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    if (edgeTapeCustomMeters !== null) return edgeTapeCustomMeters;
    if (studioSuggestedMetrics) return studioSuggestedMetrics.pvcMeters;
    if (realPartMetrics) return realPartMetrics.pvcMeters;
    return Math.max(15, Math.round(totalMeters * 12));
  }, [canPriceOrder, edgeTapeCustomMeters, studioSuggestedMetrics, realPartMetrics, totalMeters]);

  const effectiveBodySheets = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    if (bodySheetsCustomCount !== null) return bodySheetsCustomCount;
    if (studioSuggestedMetrics) return studioSuggestedMetrics.bodySheets;
    if (realPartMetrics) return realPartMetrics.bodySheets;
    return Math.max(2, Math.ceil(totalMeters * 1.6));
  }, [canPriceOrder, bodySheetsCustomCount, studioSuggestedMetrics, realPartMetrics, totalMeters]);

  const effectiveDoorSheets = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    if (doorSheetsCustomCount !== null) return doorSheetsCustomCount;
    if (studioSuggestedMetrics) return studioSuggestedMetrics.doorSheets;
    if (realPartMetrics) return realPartMetrics.doorSheets;
    return Math.max(1, Math.ceil(totalMeters * 1.1));
  }, [canPriceOrder, doorSheetsCustomCount, studioSuggestedMetrics, realPartMetrics, totalMeters]);

  const effectiveHingesCount = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    if (hardwareScope === "NONE") return 0;
    if (hingesCustomCount !== null) return hingesCustomCount;
    if (studioSuggestedMetrics) return studioSuggestedMetrics.hingesCount;
    if (realPartMetrics) return realPartMetrics.hingesCount;
    return Math.max(8, Math.ceil(totalMeters * 6));
  }, [canPriceOrder, hingesCustomCount, hardwareScope, studioSuggestedMetrics, realPartMetrics, totalMeters]);

  const effectiveCountertopMeters = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    if (countertopCustomMeters !== null) return countertopCustomMeters;
    if (baseLengthM > 0) return baseLengthM;
    return productionParts.length > 0 ? 0 : 1;
  }, [canPriceOrder, countertopCustomMeters, baseLengthM, productionParts.length]);

  const missingRates = [
    [effectivePvcMeters, orderRates.edgeTapeUnitPrice],
    [effectiveBodySheets, orderRates.bodySheetUnitPrice],
    [effectiveDoorSheets, orderRates.doorSheetUnitPrice],
    [effectiveHingesCount, orderRates.hingeUnitPrice],
    [hasCabinet ? effectiveCountertopMeters : 0, orderRates.countertopUnitPrice],
  ].some(([quantity, rate]) => Number(quantity) > 0 && !rate);
  const pricesComplete = canPriceOrder && !missingRates;
  // محاسبات ریالی تفکیکی اجزای سفارش
  const edgeTapeTotal = React.useMemo(() => effectivePvcMeters * edgeTapeUnitPrice, [effectivePvcMeters, edgeTapeUnitPrice]);
  const bodySheetsTotal = React.useMemo(() => effectiveBodySheets * bodySheetUnitPrice, [effectiveBodySheets, bodySheetUnitPrice]);
  const doorSheetsTotal = React.useMemo(() => effectiveDoorSheets * doorSheetUnitPrice, [effectiveDoorSheets, doorSheetUnitPrice]);
  const hingesTotal = React.useMemo(
    () => (hardwareScope === "NONE" ? 0 : effectiveHingesCount * hingeUnitPrice),
    [hardwareScope, effectiveHingesCount, hingeUnitPrice],
  );
  const countertopTotal = React.useMemo(() => Math.round(effectiveCountertopMeters * countertopUnitPrice), [effectiveCountertopMeters, countertopUnitPrice]);
  const laborRateKey = totalMeters > 0 ? "laborPriceRate" : "laborProjectFee";
  const laborPriceRate = orderRates[laborRateKey]?.amount ?? 0;
  const rawLaborTotal = Math.round((totalMeters || 1) * laborPriceRate);
  const customUnitsTotal = React.useMemo(
    () =>
      productionParts.reduce(
        (acc, u) =>
          u.partKind === "SUB_ASSEMBLY" || u.materialCostExempt === true
            ? acc
            : acc + (u.price ? u.price * u.count : 0),
        0,
      ),
    [productionParts],
  );

  // مجموع کل متریال پایه (با کسر صرفه‌جویی پرتی)
  const rawMaterialTotal = React.useMemo(() => {
    const gross = bodySheetsTotal + doorSheetsTotal + edgeTapeTotal + hingesTotal + (hasCabinet ? countertopTotal : 0);
    return Math.max(0, gross);
  }, [bodySheetsTotal, doorSheetsTotal, edgeTapeTotal, hingesTotal, countertopTotal, hasCabinet]);

  // تحلیل هوشمند چیدمان برش و محاسبه پرتی ورق‌ها (CutMaster Nesting Optimizer)
  const nestingAnalysis = React.useMemo(
    () =>
      planSheets(
        productionParts.filter(
          (part) =>
            part.sheetNestable !== false &&
            part.partKind !== "SUB_ASSEMBLY" &&
            part.materialCostExempt !== true,
        ),
      ),
    [productionParts],
  );

  // جمع کل قبل از تخفیف
  const subTotal = React.useMemo(() => {
    return canPriceOrder ? rawMaterialTotal + rawLaborTotal + installationFee + customUnitsTotal + serviceTotal : 0;
  }, [canPriceOrder, rawMaterialTotal, rawLaborTotal, installationFee, customUnitsTotal, serviceTotal]);

  // مبلغ تخفیف
  const discountAmount = React.useMemo(() => {
    if (discountType === "PERCENT") {
      return Math.round((subTotal * discountPercent) / 100);
    }
    return Math.min(subTotal, discountFixedAmount);
  }, [subTotal, discountType, discountPercent, discountFixedAmount]);

  // مبلغ نهایی فاکتور
  const finalTotal = React.useMemo(() => Math.max(0, subTotal - discountAmount), [subTotal, discountAmount]);
  const depositAmount = React.useMemo(() => Math.round((finalTotal * depositPercent) / 100), [finalTotal, depositPercent]);
  const balanceAmount = React.useMemo(() => finalTotal - depositAmount, [finalTotal, depositAmount]);

  draftMetricsRef.current = {
    totalMeters,
    canPriceOrder,
    missingRates,
    finalTotal,
  };

  const step2StockMaterials = React.useMemo<WoodMaterialStockCheckItem[]>(() => {
    if (!canPriceOrder) return [];
    const batch = Math.max(1, targetQuantity || 1);
    const items: WoodMaterialStockCheckItem[] = [];

    if (effectiveNesting && effectiveNesting.groups.length > 0) {
      for (const grp of effectiveNesting.groups) {
        const sheetsNeeded =
          (grp.newSheetsCount > 0 ? grp.newSheetsCount : grp.totalSheetsCount) * batch;
        if (sheetsNeeded <= 0) continue;
        const matchedUnit = productionParts.find(
          (p) =>
            p.materialProductId &&
            ((p.material && p.material.trim() === grp.materialName.trim()) ||
              (p.rawMaterial && p.rawMaterial.trim() === grp.materialName.trim())),
        );
        const thicknessUnit = productionParts.find(
          (p) =>
            (p.material && p.material.trim() === grp.materialName.trim()) ||
            (p.rawMaterial && p.rawMaterial.trim() === grp.materialName.trim()),
        );
        items.push({
          productId: matchedUnit?.materialProductId,
          materialName: grp.materialName,
          thicknessMm: thicknessUnit?.thicknessMm,
          requiredQty: sheetsNeeded,
          unit: "ورق",
        });
      }
    } else {
      if (effectiveBodySheets > 0) {
        items.push({
          productId: orderRates.bodySheetUnitPrice?.productId,
          materialName: bodyMaterial || "ورق بدنه MDF",
          requiredQty: effectiveBodySheets * batch,
          unit: "ورق",
        });
      }
      if (effectiveDoorSheets > 0) {
        items.push({
          productId: orderRates.doorSheetUnitPrice?.productId,
          materialName: doorMaterial || "ورق درب و نما",
          requiredQty: effectiveDoorSheets * batch,
          unit: "ورق",
        });
      }
    }

    if (effectivePvcMeters > 0) {
      items.push({
        productId: orderRates.edgeTapeUnitPrice?.productId,
        materialName: edgePvc || "نوار لبه PVC",
        requiredQty: effectivePvcMeters * batch,
        unit: "متر",
      });
    }

    return items;
  }, [
    canPriceOrder,
    targetQuantity,
    effectiveNesting,
    productionParts,
    effectiveBodySheets,
    effectiveDoorSheets,
    effectivePvcMeters,
    orderRates.bodySheetUnitPrice?.productId,
    orderRates.doorSheetUnitPrice?.productId,
    orderRates.edgeTapeUnitPrice?.productId,
    bodyMaterial,
    doorMaterial,
    edgePvc,
  ]);

  const materialsStockSig = React.useMemo(
    () =>
      step2StockMaterials
        .map(
          (m) =>
            `${m.productId ?? ""}:${m.materialName}:${m.thicknessMm ?? ""}:${m.requiredQty}:${m.unit ?? ""}`,
        )
        .join("|"),
    [step2StockMaterials],
  );

  const checkMaterialsStockFn = React.useMemo(() => {
    try {
      const fn = woodApi.checkWoodMaterialsStock;
      return typeof fn === "function" ? fn : null;
    } catch {
      return null;
    }
  }, []);

  const materialsStockQuery = useQuery({
    queryKey: ["wood-order-all-warehouses-stock", materialsStockSig, targetQuantity],
    queryFn: async () => {
      if (!checkMaterialsStockFn) return null;
      return checkMaterialsStockFn({
        materials: step2StockMaterials,
        warehouseId: "ALL",
        targetQuantity: Math.max(1, targetQuantity),
      });
    },
    enabled:
      open &&
      (currentStep === 2 || currentStep === 3) &&
      canPriceOrder &&
      !bomId &&
      step2StockMaterials.length > 0 &&
      Boolean(checkMaterialsStockFn),
    retry: false,
  });

  const stockPreview = useQuery({
    queryKey: ["wood-order-formula-stock", bomId, targetQuantity, selectedWarehouseId],
    queryFn: () =>
      checkFormulaStock(
        bomId,
        targetQuantity,
        selectedWarehouseId || undefined,
      ),
    enabled:
      open &&
      (currentStep === 2 || currentStep === 3) &&
      canPriceOrder &&
      !!bomId &&
      targetQuantity > 0,
    retry: false,
  });

  const finalizeSubmittedOrder = React.useCallback(
    (order: any) => {
      hasEditedInSessionRef.current = false;
      setIsDirtySinceSave(false);
      clearLocalEmergencyDraft(draftScopeKey, currentUser?.id);
      setLocalEmergencyDraft(null);
      if (draftApi.clearAutoSave) {
        void draftApi.clearAutoSave(draftScopeKey).catch(() => {});
      }
      if (activeDraftId && draftApi.remove) {
        const consumedId = activeDraftId;
        setActiveDraftId(null);
        setActiveDraftTitle(null);
        void draftApi.remove(consumedId).catch(() => {});
      }
      void queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });

      const guidance = evaluateOrderPostSubmitStatus({
        id: order.id,
        code: order.code,
        status: order.status,
        currentStage: order.currentStage,
        intakeStage: order.intakeStage,
        quoteValidUntil: order.quoteValidUntil,
        isProforma: order.isProforma ?? (!canConfirmFinalInvoice || documentMode === "PROFORMA"),
        designPending: order.designPending,
      });

      setSubmittedOrderGuidance(guidance);
      setCreatedOrderSummary(order);

      toast.success(guidance.title, {
        description: guidance.description,
        duration: 6000,
      });
      if (onSuccess) onSuccess();
    },
    [
      draftScopeKey,
      currentUser?.id,
      draftApi,
      activeDraftId,
      queryClient,
      canConfirmFinalInvoice,
      documentMode,
      onSuccess,
    ],
  );

  // میوتیشن ثبت سفارش با هندلینگ قطعی و ایمن
  const createOrderMutation = useMutation({
    mutationFn: (rawInput: any) => {
      const { __studioDeferred, ...body } = rawInput ?? {};
      return createWoodProductionOrder(body);
    },
    onSuccess: (order: any, variables: any) => {
      if (variables?.__studioDeferred) {
        // Critical crash-safe invariant: preserve emergency draft & record pendingOrderId + expectedRevision
        // before calling POST /orders/:id/compile-studio-draft
        const rev = Number(order?.revision ?? order?.currentRevisionNumber ?? 0);
        setStudioPendingOrderId(order.id);
        setStudioExpectedRevision(rev);
        setStudioPendingOrderSummary(order);
        useStudioStore.getState().setRecoveryState({
          clientRequestId,
          pendingOrderId: order.id,
          expectedRevision: rev,
        });
        const emergencyPayload = {
          ...latestBuildDraftPayloadRef.current(),
          studioRecovery: {
            clientRequestId,
            pendingOrderId: order.id,
            expectedRevision: rev,
            pendingOrderSummary: order,
          },
        };
        writeLocalEmergencyDraft(draftScopeKey, emergencyPayload, currentUser?.id);
        setLocalEmergencyDraft(readLocalEmergencyDraft(draftScopeKey, currentUser?.id));
        return;
      }
      finalizeSubmittedOrder(order);
    },
    onError: (err: any) => {
      toast.error(
        `خطا در ثبت سفارش: ${formatWizardError(err, "ثبت سفارش در سرور انجام نشد؛ لطفاً مشخصات فرم و اتصال بک‌اند را بررسی کنید.")}`,
      );
    },
  });

  // همگام‌سازی و اعتبارسنجی قطعات یکپارچه گام ۲
  function applyImportedParts(parts: RawPartItem[], nestingResult?: MultiMaterialNestingResult) {
    const previewExistingById = new Map(customUnits.map((u) => [u.id, u]));
    const previewUnits: CustomPartItem[] = parts.map((p, idx) =>
      rawPartToCustomPart(p, idx, p.id ? previewExistingById.get(p.id) : undefined),
    );
    const shouldValidateStrictly =
      technicalReadinessStatus === "" ||
      technicalReadinessStatus === "READY_DESIGN" ||
      technicalReadinessStatus === "COLLABORATOR_DIMENSIONS";
    if (!validateCuttingRows(previewUnits, shouldValidateStrictly)) return false;

    const preservedRawParts = parts.map((p, idx) => {
      const unit = previewUnits[idx];
      const customWorkflowSteps = p.customWorkflowSteps ?? unit?.customWorkflowSteps;
      const designRouteSteps =
        p.designRouteSteps ?? unit?.designRouteSteps ?? p.designSnapshot?.route?.steps;
      const canonicalStationCodes = p.canonicalStationCodes ?? unit?.canonicalStationCodes;
      const cncReasons = p.cncReasons ?? unit?.cncReasons;
      return {
        ...p,
        ...(customWorkflowSteps ? { customWorkflowSteps: customWorkflowSteps.map((s) => ({ ...s })) } : {}),
        ...(designRouteSteps ? { designRouteSteps: designRouteSteps.map((s) => ({ ...s })) } : {}),
        ...(canonicalStationCodes?.length ? { canonicalStationCodes: [...canonicalStationCodes] } : {}),
        ...(cncReasons?.length ? { cncReasons: [...cncReasons] } : {}),
      };
    });

    setTestBlumParts(preservedRawParts);
    setCustomUnits((prevCustomUnits) => {
      const existingById = new Map(prevCustomUnits.map((u) => [u.id, u]));
      return preservedRawParts.map((p, idx) =>
        rawPartToCustomPart(p, idx, p.id ? existingById.get(p.id) : undefined),
      );
    });
    if (nestingResult) {
      setTestBlumNestingResult(nestingResult);
      setLockedNestingPlan((prev) =>
        step2Mode === "studio_3d" &&
        (prev?.source === "studio_3d" || prev?.source === "test-blum-3d") &&
        prev.sheets?.length
          ? prev
          : buildLockedNestingPlan({
              source: step2Mode === "studio_3d" ? "studio_3d" : "step2_nesting",
              sawState: step2SawState,
              result: nestingResult,
            }),
      );
    } else if (preservedRawParts.length > 0) {
      const nestableRaw = preservedRawParts.filter(
        (p, idx) =>
          isNestableRawPart(p) &&
          previewUnits[idx]?.sheetNestable !== false &&
          previewUnits[idx]?.partType !== "GLASS",
      );
      const computedNesting =
        nestableRaw.length > 0
          ? optimizeMultiMaterial(nestableRaw, sawStateToNestingOptions(step2SawState, studioOffcuts))
          : null;
      setTestBlumNestingResult(computedNesting);
      setLockedNestingPlan(
        computedNesting
          ? buildLockedNestingPlan({
              source: step2Mode === "studio_3d" ? "studio_3d" : "step2_nesting",
              sawState: step2SawState,
              result: computedNesting,
            })
          : null,
      );
    } else {
      setTestBlumNestingResult(null);
      setLockedNestingPlan(null);
    }
    setTechnicalReadinessStatus((prev) =>
      prev === "COLLABORATOR_DIMENSIONS" ||
      prev === "PRELIMINARY_ESTIMATE" ||
      prev === "NEEDS_MEASUREMENT"
        ? prev
        : parts.length > 0
          ? "READY_DESIGN"
          : prev,
    );
    if (parts.length > 0) {
      if (parts.every((p) => p.isDoor)) {
        setProductType("DOOR");
        setProductSections(["DOOR"]);
      } else {
        setProductType((prev) => prev || "CABINET");
      }
      if (parts.some((p) => p.isDoor)) {
        setDoorCount(parts.filter((p) => p.isDoor).reduce((sum, p) => sum + (p.count || 1), 0));
      }
    }
    if (step2Mode !== "studio_3d") {
      setStudioSuggestedMetrics(null);
    }
    return true;
  }

  const handleStudioSnapshotChange = React.useCallback(
    (snapshot: Record<string, any> | null) => {
      studioSnapshotRef.current = snapshot;
      setStudioSnapshot(snapshot);
    },
    [],
  );

  const handleQuickEntryDraftSnapshotChange = React.useCallback(
    (snapshot: QuickEntryDraftSnapshot | null) => {
      quickEntryDraftStateRef.current = snapshot;
      setQuickEntryDraftState(snapshot);
    },
    [],
  );

  const handleStep2UiStateChange = React.useCallback(
    (patch: Partial<Step2UiDraftState>) => {
      setStep2UiState((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const handleStudioSync = React.useCallback(
    (payload: KardoStep2SyncPayload, isCommit: boolean) => {
      if (payload.studioSnapshot !== undefined) {
        studioSnapshotRef.current = payload.studioSnapshot ?? null;
        setStudioSnapshot(payload.studioSnapshot ?? null);
      }
      setStudioSuggestedMetrics(
        payload.suggestedMetrics
          ? {
              ...payload.suggestedMetrics,
              ...(hardwareScope === "NONE" ? { hingesCount: 0 } : {}),
            }
          : null,
      );
      if (payload.lockedNestingPlan) {
        setLockedNestingPlan(payload.lockedNestingPlan);
        if (payload.lockedNestingPlan.sawState) {
          setStep2SawState((prev) =>
            lockedSawStateToSawOptimizerState(payload.lockedNestingPlan!.sawState, prev),
          );
        }
      }

      const incomingServices = Array.isArray(payload.serviceLines) ? payload.serviceLines : [];
      setServiceLines((prev) => {
        const manualLines = prev.filter((line) => line.source !== "studio_3d");
        const merged = [...manualLines];
        for (const svc of incomingServices) {
          if (!svc || !(Number(svc.quantity) > 0)) continue;
          const code = String(svc.code || svc.id || svc.title).trim();
          if (!code) continue;
          if (
            hardwareScope === "NONE" &&
            /hinge|handle|hardware|لولا|دستگیره|یراق/i.test(`${code} ${svc.title || ""}`)
          ) {
            continue;
          }
          const existingIdx = merged.findIndex(
            (m) => (m.code && m.code === code) || m.id === (svc.id || `studio-svc-${code}`),
          );
          const nextRow = {
            id: svc.id || `studio-svc-${code}`,
            code,
            name: svc.title || code,
            unit: svc.unit || "واحد",
            amount: Math.max(0, Number(svc.amount) || 0),
            quantity: Number(svc.quantity) || 0,
            source: "studio_3d",
          };
          if (existingIdx >= 0) {
            merged[existingIdx] = nextRow;
          } else {
            merged.push(nextRow);
          }
        }
        return merged;
      });

      if (isCommit && !payload.validationSummary?.blockers && payload.parts.length > 0) {
        setTechnicalReadinessStatus((prev) =>
          prev === "COLLABORATOR_DIMENSIONS" ? prev : "READY_DESIGN",
        );
        setCurrentStep(3);
      }
    },
    [hardwareScope],
  );

  function validateStep1ForNext(): boolean {
    if (!projectOrigin) { toast.error("نوع مراجعه را انتخاب کنید."); return false; }
    if (!distinctPhones()) return false;
    if (!customerName.trim()) {
      toast.error("لطفاً نام و نام خانوادگی مشتری نهایی را وارد نمایید.");
      return false;
    }
    if (!customerPhone.trim()) {
      toast.error("لطفاً شماره تلفن همراه مشتری نهایی را جهت ارسال پیامک رهگیری وارد نمایید.");
      return false;
    }
    if (projectOrigin === "COLLABORATOR_REFERRAL") {
      if (!referrerName.trim()) {
        toast.error("در پروژه با «معرفی همکار»، انتخاب یا ثبت مشخصات همکار معرف الزامی است.");
        return false;
      }
      if (!referrerPhone.trim()) {
        toast.error("لطفاً شماره تلفن همراه همکار معرف را وارد نمایید.");
        return false;
      }
      if (selectedCustomerId && selectedReferrerId && selectedCustomerId === selectedReferrerId) {
        toast.error("مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند. لطفاً شخص دیگری را به عنوان معرف انتخاب کنید یا پروژه را به صورت مراجعه مستقیم ثبت نمایید.");
        return false;
      }
    }
    return true;
  }

  function validateStep2ForNext(): boolean {
    const isMeasurement = technicalReadinessStatus === "NEEDS_MEASUREMENT";
    const isPreliminary = technicalReadinessStatus === "PRELIMINARY_ESTIMATE";
    const hasPreliminaryMeters = baseLengthM + wallLengthM > 0 || totalMeters > 0;
    const hasExistingParts = customUnits.length > 0 || testBlumParts.length > 0 || hasActiveStudioRows;

    let pendingParts: RawPartItem[] | null = null;
    if (isMeasurement || hasActiveStudioRows || (isPreliminary && (hasPreliminaryMeters || hasExistingParts))) {
      pendingParts = pendingExcelParts?.length
        ? pendingExcelParts
        : pendingDxfParts?.length
          ? pendingDxfParts
          : null;
    } else {
      pendingParts = gridPartsRef.current
        ? gridPartsRef.current() ?? null
        : pendingExcelParts?.length
          ? pendingExcelParts
          : pendingDxfParts?.length
            ? pendingDxfParts
            : null;

      if (gridPartsRef.current && !pendingParts) {
        return false;
      }
    }

    const shouldValidateImportedStrictly =
      technicalReadinessStatus === "" ||
      technicalReadinessStatus === "READY_DESIGN" ||
      technicalReadinessStatus === "COLLABORATOR_DIMENSIONS";

    const previewExistingById = new Map(customUnits.map((u) => [u.id, u]));
    if (pendingParts?.length) {
      const previewUnits = pendingParts.map((p, idx) =>
        rawPartToCustomPart(p, idx, p.id ? previewExistingById.get(p.id) : undefined),
      );
      if (!validateCuttingRows(previewUnits, shouldValidateImportedStrictly)) return false;
    } else if (!hasActiveStudioRows && customUnits.length === 0 && testBlumParts.length > 0) {
      const previewUnits = testBlumParts.map((p, idx) =>
        rawPartToCustomPart(p, idx, p.id ? previewExistingById.get(p.id) : undefined),
      );
      if (!validateCuttingRows(previewUnits, shouldValidateImportedStrictly)) return false;
    }

    const effectiveRows =
      hasActiveStudioRows
        ? studioDerivedCustomUnits
        : customUnits.length > 0
          ? customUnits
          : testBlumParts.map((p, idx) => rawPartToCustomPart(p, idx));

    const nextReadiness: TechnicalReadinessStatus =
      technicalReadinessStatus ||
      (pendingParts?.length || effectiveRows.length > 0 || hasActiveStudioRows ? "READY_DESIGN" : "");
    if (!nextReadiness) {
      toast.error("وضعیت آمادگی فنی و اندازه‌ها را انتخاب کنید.");
      return false;
    }

    const confirmed = nextReadiness === "READY_DESIGN" || nextReadiness === "COLLABORATOR_DIMENSIONS";
    if (!pendingParts?.length && !validateCuttingRows(effectiveRows, confirmed)) return false;

    if (nextReadiness === "PRELIMINARY_ESTIMATE") {
      if (!pendingParts?.length && !hasExistingParts && !hasPreliminaryMeters) {
        toast.error("برای برآورد اولیه، متراژ یا ابعاد حدودی را وارد کنید یا حداقل یک قطعه اضافه نمایید.");
        return false;
      }
    } else if (
      nextReadiness !== "NEEDS_MEASUREMENT" &&
      totalMeters <= 0 &&
      !pendingParts?.length &&
      effectiveRows.length === 0
    ) {
      toast.error("اندازه یا قطعه‌ای اضافه کنید؛ اگر ابعاد هنوز مشخص نیست، «نیاز به اندازه‌گیری» را انتخاب کنید.");
      return false;
    }

    return true;
  }

  function handleRequestNextStep() {
    try {
      if (currentStep === 1 && !validateStep1ForNext()) return;
      if (currentStep === 2 && !validateStep2ForNext()) return;
      const nextStep = Math.min(WIZARD_STEPS.length, currentStep + 1);
      if (nextStep === currentStep) return;
      setNavConfirmDialog({ action: "next", fromStep: currentStep, toStep: nextStep });
    } catch (err) {
      toast.error(
        formatWizardError(
          err,
          "در بررسی اطلاعات این مرحله خطایی رخ داد؛ لطفاً ابعاد و مشخصات قطعات را بررسی کنید.",
        ),
      );
    }
  }

  function handleNextStep() {
    try {
      if (currentStep === 1) {
        if (!validateStep1ForNext()) return;
      } else if (currentStep === 2) {
        const isMeasurement = technicalReadinessStatus === "NEEDS_MEASUREMENT";
        const isPreliminary = technicalReadinessStatus === "PRELIMINARY_ESTIMATE";
        const hasPreliminaryMeters = baseLengthM + wallLengthM > 0 || totalMeters > 0;
        const hasExistingParts = customUnits.length > 0 || testBlumParts.length > 0 || hasActiveStudioRows;

        let pendingParts: RawPartItem[] | null = null;
        if (isMeasurement || hasActiveStudioRows || (isPreliminary && (hasPreliminaryMeters || hasExistingParts))) {
          pendingParts = pendingExcelParts?.length
            ? pendingExcelParts
            : pendingDxfParts?.length
              ? pendingDxfParts
              : null;
        } else {
          pendingParts = gridPartsRef.current
            ? gridPartsRef.current() ?? null
            : pendingExcelParts?.length
              ? pendingExcelParts
              : pendingDxfParts?.length
                ? pendingDxfParts
                : null;

          if (gridPartsRef.current && !pendingParts) {
            return;
          }
        }

        if (pendingParts?.length) {
          if (!applyImportedParts(pendingParts)) return;
        } else if (!hasActiveStudioRows && customUnits.length === 0 && testBlumParts.length > 0) {
          if (!applyImportedParts(testBlumParts)) return;
        }

        const effectiveRows =
          hasActiveStudioRows
            ? studioDerivedCustomUnits
            : customUnits.length > 0
              ? customUnits
              : testBlumParts.map((p, idx) => rawPartToCustomPart(p, idx));

        if (hasActiveStudioRows && !productType) {
          setProductType("DOOR");
        }

        const nextReadiness: TechnicalReadinessStatus =
          technicalReadinessStatus ||
          (pendingParts?.length || effectiveRows.length > 0 || hasActiveStudioRows ? "READY_DESIGN" : "");
        if (!nextReadiness) {
          toast.error("وضعیت آمادگی فنی و اندازه‌ها را انتخاب کنید.");
          return;
        }
        if (!technicalReadinessStatus) {
          setTechnicalReadinessStatus(nextReadiness);
        }

        const confirmed = nextReadiness === "READY_DESIGN" || nextReadiness === "COLLABORATOR_DIMENSIONS";
        if (!pendingParts?.length && !validateCuttingRows(effectiveRows, confirmed)) return;

        if (nextReadiness === "PRELIMINARY_ESTIMATE") {
          if (!pendingParts?.length && !hasExistingParts && !hasPreliminaryMeters) {
            toast.error("برای برآورد اولیه، متراژ یا ابعاد حدودی را وارد کنید یا حداقل یک قطعه اضافه نمایید.");
            return;
          }
          if (baseLengthM + wallLengthM > 0 && !productType) {
            setProductType("CABINET");
          }
        } else if (
          nextReadiness !== "NEEDS_MEASUREMENT" &&
          totalMeters <= 0 &&
          !pendingParts?.length &&
          effectiveRows.length === 0
        ) {
          toast.error("اندازه یا قطعه‌ای اضافه کنید؛ اگر ابعاد هنوز مشخص نیست، «نیاز به اندازه‌گیری» را انتخاب کنید.");
          return;
        }
      }
      setCurrentStep((prev) => Math.min(WIZARD_STEPS.length, prev + 1));
    } catch (err) {
      toast.error(
        formatWizardError(
          err,
          "در بررسی اطلاعات این مرحله خطایی رخ داد؛ لطفاً ابعاد و مشخصات قطعات را بررسی کنید.",
        ),
      );
    }
  }

  function handleRequestPrevStep(targetStep?: number) {
    const dest =
      typeof targetStep === "number"
        ? Math.max(1, Math.min(currentStep - 1, targetStep))
        : Math.max(1, currentStep - 1);
    if (dest === currentStep) return;
    setNavConfirmDialog({ action: "prev", fromStep: currentStep, toStep: dest });
  }

  function handlePrevStep(targetStep?: number) {
    const dest =
      typeof targetStep === "number"
        ? Math.max(1, Math.min(WIZARD_STEPS.length, targetStep))
        : Math.max(1, currentStep - 1);
    setCurrentStep(dest);
  }

  // ثبت نهایی سفارش
  const hasConfirmedDimensions = technicalReadinessStatus === "READY_DESIGN" || technicalReadinessStatus === "COLLABORATOR_DIMENSIONS";
  function validateCuttingRows(rows = activeWizardCustomUnits, confirmed = hasConfirmedDimensions) {
    if (!confirmed) return true;
    if (hasActiveStudioRows && rows.length === 0 && studioDerivedCustomUnits.length > 0) {
      return true;
    }
    const invalid = rows.find(p => !(p.material?.trim() && p.lengthMm > 0 && p.widthMm > 0 && (p.thicknessMm ?? 0) > 0 && Number.isSafeInteger(p.count) && p.count > 0));
    if (!invalid) return true;
    toast.error(`جنس، طول، عرض، ضخامت و تعداد «${invalid.name}» را در لیست قطعات بررسی کنید.`);
    return false;
  }

  function resolveEffectiveProductType(): WoodProductType {
    if (productType) return productType;
    if (hasActiveStudioRows) {
      return "DOOR";
    }
    if (customUnits.length > 0) {
      const allDoors = customUnits.every(
        (u) => u.isDoor || u.partType === "DOOR" || u.section === "DOOR",
      );
      return allDoors ? "DOOR" : "CABINET";
    }
    if (testBlumParts.length > 0) {
      return testBlumParts.every((p) => p.isDoor) ? "DOOR" : "CABINET";
    }
    if (baseLengthM + wallLengthM > 0) {
      return "CABINET";
    }
    if (
      technicalReadinessStatus === "PRELIMINARY_ESTIMATE" ||
      technicalReadinessStatus === "NEEDS_MEASUREMENT"
    ) {
      return "CUSTOM";
    }
    return "";
  }

  function handleRequestFinalSubmit() {
    if (!projectOrigin) {
      setCurrentStep(1);
      toast.error("نوع مراجعه و منشأ پروژه در گام ۱ انتخاب نشده است.");
      return;
    }
    const effectiveProductType = resolveEffectiveProductType();
    if (!technicalReadinessStatus) {
      setCurrentStep(2);
      toast.error("وضعیت آمادگی فنی و اندازه‌های سفارش در گام ۲ انتخاب نشده است.");
      return;
    }
    if (!effectiveProductType) {
      setCurrentStep(2);
      toast.error("نوع محصول یا قطعات سفارش در گام ۲ مشخص نشده است.");
      return;
    }
    if (!distinctPhones()) { setCurrentStep(1); return; }
    if (!validateCuttingRows()) { setCurrentStep(2); return; }
    if (canPriceOrder && bomId && (formula.isError || !formula.data?.isActive)) {
      setCurrentStep(2);
      toast.error("فرمول ساخت در دسترس نیست. فرمول انتخابی را بررسی کنید.");
      return;
    }
    if (canPriceOrder && missingRates) {
      setCurrentStep(3);
      toast.error("برای اقلام مصرفی نرخ وارد کنید یا مقدار اقلام استفاده‌نشده را صفر کنید. پیش‌نویس شما حفظ می‌شود.");
      return;
    }
    if (canPriceOrder && serviceLines.some(r => r.quantity <= 0)) {
      setCurrentStep(3);
      toast.error("مقدار هر خدمت را وارد کنید.");
      return;
    }

    if (hasActiveStudioRows && doorFacadeStudioDraft) {
      const freshPlan = compileStudioDraftToOrderPlan(doorFacadeStudioDraft, {
        orderId: studioPendingOrderId ?? doorFacadeStudioDraft.orderId ?? "draft-order",
      });
      if (freshPlan.dfm.status === "BLOCKED") {
        const blockedReasons = freshPlan.dfm.issues
          .filter((i) => i.severity === "BLOCKED")
          .slice(0, 3)
          .map((i) => {
            const fa = formatDfmIssueFa(i);
            return `${fa.titleFa} (${fa.fixFa})`;
          })
          .join(" · ");
        toast.error(
          `خطاهای مهندسی مسدودکننده (BLOCKED) مانع ثبت سفارش شدند: ${blockedReasons || "بررسی استودیو درب و نما"}`,
        );
        return;
      }
      if (freshPlan.dfm.status === "WARNING") {
        setDfmWarningIssues(freshPlan.dfm.issues.filter((i) => i.severity === "WARNING"));
        setDfmWarningAckDialogOpen(true);
        return;
      }
    }

    setNavConfirmDialog({ action: "submit", fromStep: currentStep });
  }

  async function handleFinalSubmit(ackOpts?: {
    acknowledgeDfmWarnings?: boolean;
    warningAcknowledgmentNote?: string;
  }) {
    if (!projectOrigin) {
      setCurrentStep(1);
      toast.error("نوع مراجعه و منشأ پروژه در گام ۱ انتخاب نشده است.");
      return;
    }
    const effectiveProductType: WoodProductType = resolveEffectiveProductType();
    if (!technicalReadinessStatus) {
      setCurrentStep(2);
      toast.error("وضعیت آمادگی فنی و اندازه‌های سفارش در گام ۲ انتخاب نشده است.");
      return;
    }
    if (!effectiveProductType) {
      setCurrentStep(2);
      toast.error("نوع محصول یا قطعات سفارش در گام ۲ مشخص نشده است.");
      return;
    }
    if (!productType && effectiveProductType) {
      setProductType(effectiveProductType);
    }
    if (!distinctPhones()) { setCurrentStep(1); return; }
    if (!validateCuttingRows()) { setCurrentStep(2); return; }
    if (canPriceOrder && bomId && (formula.isError || !formula.data?.isActive)) {
      setCurrentStep(2);
      toast.error("فرمول ساخت در دسترس نیست. فرمول انتخابی را بررسی کنید.");
      return;
    }
    if (canPriceOrder && missingRates) { setCurrentStep(3); toast.error("برای اقلام مصرفی نرخ وارد کنید یا مقدار اقلام استفاده‌نشده را صفر کنید. پیش‌نویس شما حفظ می‌شود."); return; }
    if (canPriceOrder && serviceLines.some(r => r.quantity <= 0)) { setCurrentStep(3); toast.error("مقدار هر خدمت را وارد کنید."); return; }

    const effectiveIsProforma = !canConfirmFinalInvoice || documentMode === "PROFORMA";

    const comprehensiveNotes = [
      `[نوع سند: ${effectiveIsProforma ? "پیش‌فاکتور استعلامی" : "فاکتور قطعی خط تولید"}]`,
      `[منشأ پروژه: ${projectOrigin === "COLLABORATOR_REFERRAL" ? "معرفی همکار" : "مراجعه مستقیم"}]`,
      projectOrigin === "COLLABORATOR_REFERRAL" && referrerName ? `[همکار معرف: ${referrerName} (${referrerPhone})]` : "",
      `[وضعیت آمادگی فنی: ${technicalReadinessStatus === "READY_DESIGN" ? "طرح و نقشه آماده ساخت" : technicalReadinessStatus === "COLLABORATOR_DIMENSIONS" ? "اندازه‌های دریافتی از همکار" : technicalReadinessStatus === "NEEDS_MEASUREMENT" ? "نیاز به اندازه‌گیری در محل" : "برآورد اولیه و تخمینی"}]`,
      effectiveProductType ? `[نوع محصول: ${effectiveProductType}]` : "",
      `[متراژ کل معادل: ${toFa(totalMeters)} متر]`,
      `[بدنه: ${bodyMaterial}]`,
      `[درب و نما: ${doorMaterial}]`,
      `[نوار PVC: ${edgePvc}]`,
      hardwareScope === "NONE" ? "" : `[یراق: ${hardwareBrand}]`,
      hardwareScope === "NONE"
        ? "[بدون لولا و یراق‌آلات]"
        : `[وضعیت لولا و یراق‌آلات: ${getHardwareScopeLabel(hardwareScope)}]`,
      `[صفحه رویه: ${countertopType}]`,
      canPriceOrder ? `[مبلغ کل فاکتور: ${money(finalTotal)}]` : '[قیمت: پس از تکمیل اندازه‌ها تعیین می‌شود]',
      canPriceOrder ? `[بیعانه مقرر: ${money(depositAmount)} (${toFa(depositPercent)}٪)]` : '',
      nationalId ? `[کد ملی/شناسه: ${nationalId}]` : "",
      contactPhones.length ? `[شماره‌های تماس تکمیلی: ${contactPhones.join("، ")}]` : "",
      projectSite.brief.trim() ? `[شرح درخواست پروژه: ${projectSite.brief.trim()}]` : "",
      projectAddress.trim() ? `[محل اجرا/بازدید: ${[projectSite.city, projectAddress, projectSite.floor && "طبقه " + projectSite.floor, projectSite.unit && "واحد " + projectSite.unit].filter(Boolean).join("، ")}]` : "",
      projectSite.contactName || projectSite.contactPhone ? `[هماهنگ‌کننده محل: ${projectSite.contactName} - ${projectSite.contactPhone}]` : "",
      projectSite.accessNotes.trim() ? `[شرایط دسترسی محل: ${projectSite.accessNotes.trim()}]` : "",
      orderNotes ? `[یادداشت کارگاهی: ${orderNotes}]` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const orderPayloadBase = {
      clientRequestId,
      status: "DRAFT",
      isProforma: effectiveIsProforma,
      projectOrigin,
      customerId: selectedCustomerId || undefined,
      crmLeadId: sourceLead?.id,
      referrerId: projectOrigin === "COLLABORATOR_REFERRAL" ? (selectedReferrerId || undefined) : undefined,
      referrerName: projectOrigin === "COLLABORATOR_REFERRAL" ? (referrerName.trim() || undefined) : undefined,
      referrerPhone: projectOrigin === "COLLABORATOR_REFERRAL" ? (referrerPhone.trim() || undefined) : undefined,
      customerType: projectOrigin === "COLLABORATOR_REFERRAL" ? "B2B" : "B2C",
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      endClientName: projectOrigin === "COLLABORATOR_REFERRAL" ? customerName.trim() : undefined,
      projectTitle: projectTitle.trim(),
      targetQuantity: targetQuantity || 1,
      priority: orderPriority,
      dueDate: dueDate,
      deliveryDestination,
      deliveryAddress: deliveryDestination === "PROJECT_ADDRESS" ? formattedProjectAddress : null,
      projectAddress: deliveryDestination === "PROJECT_ADDRESS" ? formattedProjectAddress : undefined,
      requiredServices,
      hardwareScope,
      initialMaterials: {
        sectionMaterials:{...sectionMaterials,[effectiveProductType]:{bodyMaterial,doorMaterial,edgePvc,hardwareBrand,countertopType}},
        sectionRuns, productSections: sections.length ? sections : [effectiveProductType], sectionParts: activeWizardCustomUnits, sectionDimensions: {baseLengthM,wallLengthM,doorHeightMm,doorWidthMm,doorCount,doorThicknessMm,closetLengthM,closetHeightM,closetDepthCm,deskLengthCm,deskWidthCm,deskHeightCm},
        proposedDoorOperations: planDoorOperations(productionParts, nestingAnalysis),
        facadeDesigns: activeWizardCustomUnits.filter(p => p.facade),
        designLibrary: {
          templates: Array.from(new Map(
            activeWizardCustomUnits
              .filter((p) => p.design)
              .map((p) => [
                `${p.design!.templateCode}@${p.design!.templateVersion}`,
                {
                  code: p.design!.templateCode,
                  version: p.design!.templateVersion,
                  nameFa: p.design!.nameFa,
                  style: p.design!.style,
                  source: p.design!.source,
                  readiness: p.design!.readiness,
                },
              ]),
          ).values()),
          parts: activeWizardCustomUnits
            .filter((p) => p.design)
            .map((p) => ({
              partKey: p.designPartKey,
              designInstanceId: p.designInstanceId,
              name: p.name,
              templateCode: p.design!.templateCode,
              templateVersion: p.design!.templateVersion,
              status: p.designStatus ?? p.design!.readiness.production,
              workFace: p.designWorkFace,
              cncOps: p.designOps?.length ?? 0,
            })),
        },
        additionalPhones: contactPhones,
        ...(!hasConfirmedDimensions && activeWizardCustomUnits.length ? { preliminaryParts: activeWizardCustomUnits } : {}),
        materialMappings: activeWizardCustomUnits
          .filter((u) => u.materialProductId)
          .map((u) => ({
            rawMaterial: u.rawMaterial || u.material,
            thicknessMm: u.thicknessMm ?? 16,
            productId: u.materialProductId,
            productName: u.material,
          })),
        technicalReadinessStatus,
        orderRates, serviceLines, priceLines: canPriceOrder ? officialInvoiceData.items : [],
        pricingSummary: canPriceOrder
          ? {
              subTotal,
              discountAmount,
              finalTotal,
              depositPercent,
              depositAmount,
              balanceAmount,
              validityDays,
            }
          : undefined,
        pricingStatus: canPriceOrder ? "ESTIMATED" : "PENDING_MEASUREMENT",
        projectSite: { ...projectSite, address: projectAddress.trim() },
        productType: effectiveProductType,
        bodyMaterial,
        doorMaterial,
        edgePvc,
        hardwareBrand: hardwareScope === "NONE" ? "" : hardwareBrand,
        hardwareScope,
        countertopType,
        effectiveBodySheets,
        effectiveDoorSheets,
        ...((lockedNestingPlan || effectiveNesting)
          ? {
              lockedNestingPlan: lockedNestingPlan
                ? {
                    ...lockedNestingPlan,
                    sawState:
                      lockedNestingPlan.sawState ??
                      sawOptimizerStateToLockedSawState(step2SawState),
                    ...(lockedNestingPlan.result || lockedNestingPlan.sheets?.length
                      ? {}
                      : effectiveNesting
                        ? { result: effectiveNesting }
                        : {}),
                  }
                : buildLockedNestingPlan({
                    source: step2Mode === "studio_3d" ? "studio_3d" : "step2_nesting",
                    sawState: step2SawState,
                    result: effectiveNesting!,
                  }),
            }
          : {}),
        ...((studioSuggestedMetrics?.claimedOffcutIds?.length ||
          effectiveNesting?.grandReusedOffcutIds?.length)
          ? {
              claimedOffcutIds: studioSuggestedMetrics?.claimedOffcutIds?.length
                ? studioSuggestedMetrics.claimedOffcutIds
                : effectiveNesting!.grandReusedOffcutIds,
            }
          : {}),
      },
      notes: comprehensiveNotes,
      sendSms: canPriceOrder && sendSmsTracking,
      bomId: canPriceOrder && bomId ? bomId : undefined,
      ...(hasConfirmedDimensions && productionParts.length > 0
        ? { customRoute: computeOrderCustomRouteFromParts(productionParts, hardwareScope) }
        : {}),
      salePrice: finalTotal,
      depositRequired: depositAmount,
      validityDays,
      totalCost: rawMaterialTotal,
      totalMaterialCost: rawMaterialTotal,
      totalLaborCost: canPriceOrder ? rawLaborTotal + installationFee + serviceTotal : 0,
    };

    if (hasActiveStudioRows && doorFacadeStudioDraft) {
      // 1. Deterministic full engineering validation before any server call
      const freshPlan = compileStudioDraftToOrderPlan(doorFacadeStudioDraft, {
        orderId: studioPendingOrderId ?? doorFacadeStudioDraft.orderId ?? "draft-order",
      });
      if (freshPlan.dfm.status === "BLOCKED") {
        const blockedReasons = freshPlan.dfm.issues
          .filter((i) => i.severity === "BLOCKED")
          .slice(0, 3)
          .map((i) => {
            const fa = formatDfmIssueFa(i);
            return `${fa.titleFa} (${fa.fixFa})`;
          })
          .join(" · ");
        toast.error(
          `خطاهای مهندسی مسدودکننده (BLOCKED) مانع ثبت سفارش شدند: ${blockedReasons || "بررسی استودیو درب و نما"}`,
        );
        return;
      }

      const acknowledged = Boolean(ackOpts?.acknowledgeDfmWarnings);
      if (freshPlan.dfm.status === "WARNING" && !acknowledged) {
        setDfmWarningIssues(freshPlan.dfm.issues.filter((i) => i.severity === "WARNING"));
        setDfmWarningAckDialogOpen(true);
        return;
      }

      setIsCompilingStudioDraft(true);
      let targetOrderId = studioPendingOrderId;
      let targetOrderSummary = studioPendingOrderSummary ?? createdOrderSummary;
      let targetRevision = studioExpectedRevision ?? 0;
      let shellOrderFailed = false;
      try {
        // 2. Reuse pendingOrderId if already created; otherwise create shell order with cuttingRows: undefined
        if (!targetOrderId) {
          try {
            const shellOrder = await createOrderMutation.mutateAsync({
              ...orderPayloadBase,
              cuttingRows: undefined,
              __studioDeferred: true,
            });
            targetOrderId = shellOrder.id;
            targetOrderSummary = shellOrder;
            targetRevision = Number(shellOrder.revision ?? shellOrder.currentRevisionNumber ?? 0);
          } catch (shellErr) {
            shellOrderFailed = true;
            throw shellErr;
          }
        }

        if (!targetOrderId) {
          throw new Error("شناسه سفارش برای کامپایل استودیو در دسترس نیست.");
        }

        // 3. Call compile-studio-draft with ONLY the 6 whitelisted keys (NEVER payloadHash)
        const draftForCompile: StudioDraft = {
          ...doorFacadeStudioDraft,
          orderId: targetOrderId,
        };
        const compilePayload = buildCompileStudioDraftPayload({
          studioDraft: draftForCompile,
          recovery: {
            clientRequestId,
            pendingOrderId: targetOrderId,
            expectedRevision: targetRevision,
          },
          ...(acknowledged ? { acknowledgeDfmWarnings: true } : {}),
          ...(ackOpts?.warningAcknowledgmentNote?.trim()
            ? { warningAcknowledgmentNote: ackOpts.warningAcknowledgmentNote.trim() }
            : {}),
          reason: "wizard_studio_submit",
        });

        const compileRes = await compileStudioDraft(targetOrderId, compilePayload as any);

        // 4. Only after compile-studio-draft succeeds: clear emergency drafts and finalize
        const finalSummary = targetOrderSummary ?? {
          id: targetOrderId,
          code: compileRes?.orderCode || compileRes?.code || targetOrderId,
          status: "DRAFT",
          intakeStage: "READY_FOR_PRODUCTION",
          isProforma: effectiveIsProforma,
          customerName: customerName.trim(),
          salePrice: finalTotal,
        };
        setStudioPendingOrderId(null);
        setStudioExpectedRevision(undefined);
        setStudioPendingOrderSummary(null);
        useStudioStore.getState().setRecoveryState({
          pendingOrderId: null,
          expectedRevision: undefined,
        });
        finalizeSubmittedOrder(finalSummary);
      } catch (err: any) {
        // 5. Preserve pendingOrderId & emergency draft intact on compile failure / BLOCKED / 409
        const persistedPendingOrderId =
          targetOrderId ??
          studioPendingOrderId ??
          useStudioStore.getState().recovery.pendingOrderId ??
          null;
        const latestEmergency = {
          ...latestBuildDraftPayloadRef.current(),
          studioRecovery: {
            clientRequestId,
            pendingOrderId: persistedPendingOrderId,
            expectedRevision:
              targetOrderId
                ? targetRevision
                : (studioExpectedRevision ?? useStudioStore.getState().recovery.expectedRevision),
            pendingOrderSummary: targetOrderSummary ?? studioPendingOrderSummary,
          },
        };
        writeLocalEmergencyDraft(draftScopeKey, latestEmergency, currentUser?.id);
        setLocalEmergencyDraft(readLocalEmergencyDraft(draftScopeKey, currentUser?.id));
        if (!shellOrderFailed) {
          toast.error(
            `خطا در کامپایل مهندسی استودیو (سفارش موقت جهت ادامه بدون تکرار حفظ شد): ${formatWizardError(err, "کامپایل استودیو در سرور انجام نشد.")}`,
          );
        }
      } finally {
        setIsCompilingStudioDraft(false);
      }
      return;
    }

    createOrderMutation.mutate({
      ...orderPayloadBase,
      cuttingRows: hasConfirmedDimensions
        ? buildWizardCuttingRows(productionParts, { bodyMaterial, doorMaterial })
        : undefined,
    });
  }

  // داده‌های چاپی رسمی A4 فاکتور و پیش‌فاکتور
  const officialInvoiceData: OfficialInvoiceData = React.useMemo(() => {
    const rawItems: (InvoiceItem | null)[] = [
      effectiveBodySheets > 0 && bodySheetsTotal > 0
        ? {
            id: "i1",
            name: bodyMaterial ? `ورق مغز و بدنه ام‌دی‌اف (${bodyMaterial})` : "ورق مغز و بدنه ام‌دی‌اف",
            material: [bodyMaterial, orderRates["bodySheetUnitPrice"]?.material, orderRates["bodySheetUnitPrice"]?.color].filter(Boolean).join(" · ") || "MDF",
            dimensions: orderRates["bodySheetUnitPrice"]?.dimensions || (orderRates["bodySheetUnitPrice"]?.thicknessMm ? `ضخامت ${toFa(orderRates["bodySheetUnitPrice"].thicknessMm)} mm` : "۲۸۰ × ۱۲۲ سانتی‌متر"),
            quantity: effectiveBodySheets,
            unit: "ورق",
            unitPrice: bodySheetUnitPrice,
            totalPrice: bodySheetsTotal,
          }
        : null,
      effectiveDoorSheets > 0 && doorSheetsTotal > 0
        ? {
            id: "i2",
            name: doorMaterial ? `ورق روکش و درب‌ها (${doorMaterial})` : "ورق روکش و درب‌ها",
            material: [doorMaterial, orderRates["doorSheetUnitPrice"]?.material, orderRates["doorSheetUnitPrice"]?.color].filter(Boolean).join(" · ") || "روکش درب",
            dimensions: orderRates["doorSheetUnitPrice"]?.dimensions || (orderRates["doorSheetUnitPrice"]?.thicknessMm ? `ضخامت ${toFa(orderRates["doorSheetUnitPrice"].thicknessMm)} mm` : "۲۸۰ × ۱۲۲ سانتی‌متر"),
            quantity: effectiveDoorSheets,
            unit: "ورق",
            unitPrice: doorSheetUnitPrice,
            totalPrice: doorSheetsTotal,
          }
        : null,
      effectivePvcMeters > 0 && edgeTapeTotal > 0
        ? {
            id: "i3",
            name: edgePvc ? `نوار لبه PVC (${edgePvc})` : "نوار لبه PVC",
            material: [edgePvc, orderRates["edgeTapeUnitPrice"]?.material, orderRates["edgeTapeUnitPrice"]?.color].filter(Boolean).join(" · ") || "نوار لبه",
            dimensions: orderRates["edgeTapeUnitPrice"]?.dimensions || (orderRates["edgeTapeUnitPrice"]?.thicknessMm ? `ضخامت ${toFa(orderRates["edgeTapeUnitPrice"].thicknessMm)} mm` : "ضخامت ۲ میلی‌متر"),
            quantity: effectivePvcMeters,
            unit: "متر",
            unitPrice: edgeTapeUnitPrice,
            totalPrice: edgeTapeTotal,
          }
        : null,
      hardwareScope !== "NONE" && effectiveHingesCount > 0 && hingesTotal > 0
        ? {
            id: "i4",
            name: hardwareBrand ? `یراق‌آلات و لولای آرام‌بند (${hardwareBrand})` : "یراق‌آلات و لولای آرام‌بند",
            material: [hardwareBrand, orderRates["hingeUnitPrice"]?.material].filter(Boolean).join(" · ") || "یراق‌آلات",
            dimensions: orderRates["hingeUnitPrice"]?.dimensions || "لولای آرام‌بند",
            quantity: effectiveHingesCount,
            unit: "عدد",
            unitPrice: hingeUnitPrice,
            totalPrice: hingesTotal,
          }
        : null,
      hasCabinet && effectiveCountertopMeters > 0 && countertopTotal > 0
        ? {
            id: "i5",
            name: countertopType ? `صفحه رویه کابینت (${countertopType})` : "صفحه رویه کابینت",
            material: [countertopType, orderRates["countertopUnitPrice"]?.material, orderRates["countertopUnitPrice"]?.color].filter(Boolean).join(" · ") || "صفحه رویه",
            dimensions: orderRates["countertopUnitPrice"]?.dimensions || "عرض ۶۰ سانتی‌متر",
            quantity: effectiveCountertopMeters,
            unit: "متر",
            unitPrice: countertopUnitPrice,
            totalPrice: countertopTotal,
          }
        : null,
      rawLaborTotal > 0
        ? {
            id: "i6",
            name: "خدمات فنی، برش و مونتاژ کارگاهی",
            material: "خط تولید صنایع چوب",
            dimensions: totalMeters > 0 ? `${toFa(totalMeters)} متر معادل ساخت` : "اجرت کل پروژه",
            quantity: totalMeters || 1,
            unit: totalMeters > 0 ? "متر" : "پروژه",
            unitPrice: totalMeters > 0 ? laborPriceRate : rawLaborTotal,
            totalPrice: rawLaborTotal,
          }
        : null,
      installationFee > 0
        ? {
            id: "i7",
            name: "لجستیک، حمل و اکیپ نصب تخصصی در محل",
            material: "اکیپ نصب کارگاه",
            dimensions: projectAddress ? projectAddress.slice(0, 35) : "محل پروژه",
            quantity: 1,
            unit: "پروژه",
            unitPrice: installationFee,
            totalPrice: installationFee,
          }
        : null,
      ...serviceLines.map(r => ({ id: r.id, name: r.name, material: "خدمت", dimensions: "", quantity: r.quantity, unit: r.unit, unitPrice: r.amount, totalPrice: Math.round(r.quantity * r.amount) })),
      ...productionParts
        .filter((u) => (u.price || 0) > 0)
        .map((u, idx) => ({
          id: `u-${idx}`,
          name: u.name || `یونیت سفارشی #${idx + 1}`,
          material: u.material || "سفارشی",
          dimensions: u.lengthMm && u.widthMm ? `${u.lengthMm} × ${u.widthMm} mm` : "کاتالوگ",
          quantity: u.count || 1,
          unit: "عدد",
          unitPrice: u.price || 0,
          totalPrice: (u.price || 0) * (u.count || 1),
        })),
    ];

    const validItems = rawItems.filter(Boolean) as InvoiceItem[];
    const items = validItems.length > 0 ? validItems : [
      {
        id: "fallback-item",
        name: projectTitle.trim() || "خدمات سفارشی طراحی و ساخت",
        material: [bodyMaterial, doorMaterial].filter(Boolean).join(" / ") || "سفارشی",
        dimensions: "مطابق نقشه‌ها و مشخصات فنی توافق‌شده",
        quantity: 1,
        unit: "پروژه",
        unitPrice: finalTotal,
        totalPrice: finalTotal,
      },
    ];

    return {
      orderCode: createdOrderSummary?.code || "کد پس از ثبت تعیین می‌شود",
      documentMode: !canConfirmFinalInvoice ? "PROFORMA" : documentMode,
      issueDate: faDate(new Date().toISOString()),
      dueDate: dueDate,
      validityDays,
      trackingToken: createdOrderSummary?.trackingToken || undefined,
      customerName: customerName.trim() || "کارفرمای محترم",
      customerPhone: customerPhone.trim() || "—",
      referrerName: projectOrigin === "COLLABORATOR_REFERRAL" ? (referrerName.trim() || undefined) : undefined,
      nationalId: nationalId?.trim() || undefined,
      projectTitle: projectTitle.trim() || (customerName.trim() ? `پروژه ${customerName.trim()}` : "پروژه صنایع چوب کاردو"),
      projectAddress: (deliveryDestination === "PROJECT_ADDRESS" && projectAddress.trim())
        ? projectAddress.trim()
        : "تحویل حضوری در کارگاه",
      productType,
      items,
      subTotal,
      discountAmount,
      finalTotal,
      depositAmount,
      balanceAmount,
      depositPercent,
      notes: orderNotes,
    };
  }, [
    createdOrderSummary?.code,
    createdOrderSummary?.trackingToken,
    canConfirmFinalInvoice,
    documentMode,
    dueDate,
    customerName,
    customerPhone,
    projectOrigin,
    referrerName,
    nationalId,
    projectTitle,
    deliveryDestination,
    projectAddress,
    productType,
    bodyMaterial,
    effectiveBodySheets,
    bodySheetUnitPrice,
    bodySheetsTotal,
    doorMaterial,
    effectiveDoorSheets,
    doorSheetUnitPrice,
    doorSheetsTotal,
    edgePvc,
    effectivePvcMeters,
    edgeTapeUnitPrice,
    edgeTapeTotal,
    hardwareBrand,
    hardwareScope,
    effectiveHingesCount,
    hingeUnitPrice,
    hingesTotal,
    countertopType,
    effectiveCountertopMeters,
    countertopUnitPrice,
    countertopTotal,
    totalMeters,
    productionParts, hasCabinet, laborPriceRate,
    rawLaborTotal, serviceLines,
    installationFee,
    customUnits,
    subTotal,
    discountAmount,
    finalTotal,
    depositAmount,
    balanceAmount,
    depositPercent,
    orderNotes,
    orderRates,
    validityDays,
  ]);

  const studioCustomerContext = React.useMemo(
    () => ({
      id: selectedCustomerId || undefined,
      name: customerName,
      phone: customerPhone,
      city: projectSite.city || projectAddress,
    }),
    [selectedCustomerId, customerName, customerPhone, projectSite.city, projectAddress],
  );
  const studioCurrencyContext = React.useMemo(
    () => ({
      storedUnit: currencyConfig().stored,
      panelUnit: currencyConfig().panel,
    }),
    [shopSettingsQuery.data],
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground overflow-hidden font-sans dir-rtl">
      {/* ───────────────────────── نوار بالای آرام و شیشه‌ای ───────────────────────── */}
      <header className="shrink-0 h-14 border-b border-[var(--separator)] bg-card/85 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRequestClose}
            className="h-9 px-3 gap-1.5 text-xs font-semibold border-[var(--separator-strong)] bg-muted/40 text-foreground hover:bg-muted rounded-[10px]"
          >
            <ArrowRight className="size-4" />
            <span>بازگشت</span>
          </Button>
          <div className="h-4 w-px bg-[var(--separator-strong)] hidden sm:block" />
          <span className="hidden sm:inline text-sm font-semibold text-foreground truncate">
            ثبت سفارش جدید
          </span>
          {!isOnline && (
            <Badge variant="outline" className="text-[10px] text-rose-600 border-rose-500/30 bg-rose-500/10 gap-1 font-medium">
              <span className="size-1.5 rounded-full bg-rose-600 inline-block" />
              آفلاین
            </Badge>
          )}
        </div>

        {/* مسیر ۳ مرحله‌ای ساده + دکمه مدیریت پیش‌نویس‌ها */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <nav aria-label="مراحل ثبت سفارش" className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto">
            {WIZARD_STEPS.map((s, idx) => {
              const isActive = currentStep === s.id;
              const isCompleted = currentStep > s.id;
              return (
                <React.Fragment key={s.id}>
                  {idx > 0 && (
                    <div
                      className={cn(
                        "h-px w-4 sm:w-6 transition-colors hidden sm:block",
                        isCompleted ? "bg-primary/60" : "bg-[var(--separator-strong)]",
                      )}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (s.id < currentStep) handleRequestPrevStep(s.id);
                    }}
                    aria-label={s.title}
                    aria-current={isActive ? "step" : undefined}
                    disabled={s.id > currentStep}
                    className={cn(
                      "flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] text-xs transition-colors shrink-0",
                      isActive
                        ? "text-foreground font-semibold"
                        : isCompleted
                          ? "text-foreground/80 hover:bg-muted/60 cursor-pointer"
                          : "text-muted-foreground/60 cursor-not-allowed",
                    )}
                  >
                    <span
                      className={cn(
                        "size-5 rounded-full flex items-center justify-center text-[11px] font-medium tabular-nums transition-colors",
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : isCompleted
                            ? "bg-primary/15 text-primary"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {isCompleted ? <Check className="size-3 stroke-[2.5]" /> : toFa(s.id)}
                    </span>
                    <span className="hidden md:inline">{s.title}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </nav>

          <div className="h-4 w-px bg-[var(--separator-strong)] shrink-0" />

          {activeDraftId && activeDraftTitle && (
            <Badge
              variant="outline"
              className="hidden lg:inline-flex max-w-[180px] truncate rounded-[8px] border-[#007aff]/30 bg-[#007aff]/10 px-2 py-0.5 text-[11px] font-semibold text-[#005ecb] dark:text-[#64b5ff]"
              title={activeDraftTitle}
            >
              پیش‌نویس: {activeDraftTitle}
            </Badge>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="wizard-open-drafts-btn"
            onClick={() => setIsDraftsDialogOpen(true)}
            className={cn(
              "h-8 shrink-0 gap-1.5 rounded-[9px] px-2.5 text-xs font-semibold",
              totalDraftsBadgeCount > 0 && "border-[#007aff]/35 bg-[#007aff]/[0.06] text-[#005ecb] hover:bg-[#007aff]/10 dark:text-[#64b5ff]",
            )}
          >
            <FolderOpen className="size-3.5" />
            <span>پیش‌نویس‌ها</span>
            {totalDraftsBadgeCount > 0 && (
              <span className="rounded-[6px] bg-[#007aff] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                {toFa(totalDraftsBadgeCount)}
              </span>
            )}
          </Button>
        </div>
      </header>

      {/* ───────────────────────── بدنه فرم مراحل ───────────────────────── */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <main ref={stepContent} className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-6 bg-muted/20">
          {/* ═════════════════════════ گام ۱: اطلاعات مشتری و پروژه ═════════════════════════ */}
          {currentStep === 1 && (
            <div className="max-w-2xl mx-auto space-y-6">
              {/* بخش اول: طرف قرارداد و مشتری */}
              <section className="space-y-2">
                <h2 className="text-xs font-semibold text-muted-foreground px-1">
                  طرف قرارداد و مشتری
                </h2>

                <div className="rounded-[14px] border border-[var(--separator)] bg-card divide-y divide-[var(--separator)]">
                  {/* ردیف ۱: نوع مراجعه */}
                  <div className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-foreground">نوع مراجعه</span>
                      <div
                        role="group"
                        aria-label="نوع مراجعه"
                        className="inline-flex items-center rounded-[10px] border border-[var(--separator)] bg-muted/70 p-0.5"
                      >
                        <button
                          type="button"
                          aria-label="مشتری مستقیم"
                          aria-pressed={projectOrigin === "DIRECT"}
                          onClick={() => handleSelectProjectOrigin("DIRECT")}
                          className={cn(
                            "rounded-[8px] px-3.5 py-1.5 text-xs transition-all",
                            projectOrigin === "DIRECT"
                              ? "bg-card text-foreground font-semibold shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          مشتری مستقیم
                        </button>
                        <button
                          type="button"
                          aria-label="معرفی همکار"
                          aria-pressed={projectOrigin === "COLLABORATOR_REFERRAL"}
                          onClick={() => handleSelectProjectOrigin("COLLABORATOR_REFERRAL")}
                          className={cn(
                            "rounded-[8px] px-3.5 py-1.5 text-xs transition-all",
                            projectOrigin === "COLLABORATOR_REFERRAL"
                              ? "bg-card text-foreground font-semibold shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          معرفی همکار
                        </button>
                      </div>
                    </div>
                    {projectOrigin === "COLLABORATOR_REFERRAL" && (
                      <p className="text-[11px] text-muted-foreground">
                        فاکتور به نام همکار صادر می‌شود؛ اطلاعات کارفرما برای هماهنگی اجرا ثبت می‌گردد.
                      </p>
                    )}
                  </div>

                  {/* ردیف ۲: همکار معرف (فقط در حالت معرفی همکار) */}
                  {projectOrigin === "COLLABORATOR_REFERRAL" && (
                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">همکار معرف (طرف حساب)</span>
                        {selectedReferrerId && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDossierCustomerId(selectedReferrerId);
                                setDossierCustomer(selectedReferrer ?? null);
                                setIsDossierOpen(true);
                              }}
                              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              سوابق
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedReferrerId("");
                                setReferrerName("");
                                setReferrerPhone("");
                                setReferrerPhoneConflict(null);
                                setReferrerSimilarNames([]);
                              }}
                              className="h-7 px-2 text-[11px] text-rose-600 hover:bg-rose-500/10"
                            >
                              تغییر
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="relative">
                        <div className="relative">
                          <Input
                            placeholder="جست‌وجوی همکار با نام یا شماره تماس..."
                            value={referrerSearchQuery}
                            onChange={(e) => {
                              setReferrerSearchQuery(e.target.value);
                              setIsReferrerDropdownOpen(true);
                            }}
                            onFocus={() => setIsReferrerDropdownOpen(true)}
                            className="h-9 text-xs pr-9 ps-9 rounded-[10px]"
                          />
                          <Search className="size-3.5 text-muted-foreground absolute right-3 top-2.5 pointer-events-none" />
                          <button
                            type="button"
                            onClick={() => setIsReferrerDropdownOpen(!isReferrerDropdownOpen)}
                            className="absolute left-3 top-2.5 text-muted-foreground hover:text-foreground"
                          >
                            <ChevronDown className="size-3.5" />
                          </button>
                        </div>

                        {isReferrerDropdownOpen && (
                          <div className="absolute top-full mt-1 right-0 left-0 z-40 bg-popover border border-[var(--separator-strong)] rounded-[12px] shadow-md max-h-64 overflow-y-auto p-1.5 divide-y divide-[var(--separator)]">
                            <div className="px-2 py-1.5 text-[11px] text-muted-foreground flex justify-between items-center">
                              <span>{toFa(filteredReferrers.length)} مورد</span>
                              <button
                                type="button"
                                onClick={() => setIsReferrerDropdownOpen(false)}
                                className="text-[11px] text-muted-foreground hover:text-foreground"
                              >
                                بستن
                              </button>
                            </div>
                            {referrerSearch.needsInput ? (
                              <p role="status" className="p-3 text-xs text-muted-foreground">برای جست‌وجو حداقل دو حرف یا دو رقم وارد کنید.</p>
                            ) : referrerSearch.isSearching ? (
                              <p role="status" className="p-3 text-xs text-muted-foreground">در حال جست‌وجو…</p>
                            ) : referrerSearch.isError ? (
                              <div role="alert" className="space-y-2 p-3 text-xs">
                                <p>جست‌وجو انجام نشد.</p>
                                <Button type="button" variant="outline" size="sm" onClick={() => void referrerSearch.retry()}>تلاش دوباره</Button>
                              </div>
                            ) : filteredReferrers.length === 0 ? (
                              <div className="space-y-2 p-3 text-center text-xs text-muted-foreground">
                                <p>پرونده‌ای یافت نشد.</p>
                                <Button type="button" variant="outline" size="sm" onClick={() => {
                                  setSelectedReferrerId("");
                                  setIsReferrerDropdownOpen(false);
                                  requestAnimationFrame(() => document.getElementById("order-referrer-name")?.focus());
                                }}>ثبت همکار جدید</Button>
                              </div>
                            ) : (
                              filteredReferrers.map((ref) => {
                                const full = ref.fullName || `${ref.firstName || ""} ${ref.lastName || ""}`;
                                return (
                                  <button
                                    key={ref.id}
                                    type="button"
                                    onClick={() => handleSelectReferrer(ref)}
                                    className="w-full p-2 rounded-[8px] flex items-center justify-between gap-2 text-start hover:bg-muted/60 transition-colors"
                                  >
                                    <span className="font-medium text-xs text-foreground truncate">{full}</span>
                                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">{ref.phones?.[0]?.phone || "بدون تلفن"}</span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>

                      {selectedReferrerId ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-muted/40 px-3 py-2 text-xs">
                          <span className="font-semibold text-foreground">{referrerName}</span>
                          <span className="font-mono text-muted-foreground" dir="ltr">{referrerPhone || "—"}</span>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label htmlFor="order-referrer-name" className="text-xs font-medium text-muted-foreground block mb-1">
                                نام همکار معرف *
                              </label>
                              <Input
                                id="order-referrer-name"
                                placeholder="نام کامل همکار"
                                value={referrerName}
                                onChange={(e) => setReferrerName(e.target.value)}
                                className="h-9 text-xs rounded-[10px]"
                              />
                            </div>
                            <div>
                              <label htmlFor="order-referrer-phone" className="text-xs font-medium text-muted-foreground block mb-1">
                                شماره همراه همکار *
                              </label>
                              <Input
                                id="order-referrer-phone"
                                aria-label="شماره همراه همکار"
                                placeholder="09xxxxxxxxx"
                                value={referrerPhone}
                                onChange={(e) => setReferrerPhone(e.target.value)}
                                className="h-9 text-xs font-mono rounded-[10px]"
                                dir="ltr"
                              />
                            </div>
                          </div>

                          {referrerPhoneConflict && (
                            <div className="rounded-[10px] border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                              <span className="text-foreground">
                                این شماره متعلق به <strong>{referrerPhoneConflict.fullName || referrerPhoneConflict.firstName}</strong> است.
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleSelectReferrer(referrerPhoneConflict)}
                                className="h-7 text-[11px] rounded-[8px]"
                              >
                                انتخاب همین همکار
                              </Button>
                            </div>
                          )}

                          {referrerSimilarNames.length > 0 && !referrerPhoneConflict && (
                            <div className="rounded-[10px] border border-[var(--separator)] bg-muted/40 px-3 py-2 text-xs space-y-1.5">
                              <span className="text-muted-foreground block">پرونده‌های مشابه:</span>
                              <div className="flex flex-wrap gap-1.5">
                                {referrerSimilarNames.map((sim) => (
                                  <Button
                                    key={sim.id}
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleSelectReferrer(sim)}
                                    className="h-7 text-[11px] rounded-[8px] gap-1"
                                  >
                                    <span>{sim.fullName || sim.firstName}</span>
                                    <span className="font-mono text-[10px] text-muted-foreground">({sim.phones?.[0]?.phone || "—"})</span>
                                  </Button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex justify-end">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={createReferrerMutation.isPending || !referrerName.trim() || !referrerPhone.trim()}
                              onClick={handleCreateNewReferrer}
                              className="h-8 text-xs rounded-[8px]"
                            >
                              {createReferrerMutation.isPending ? "در حال ثبت..." : "ثبت سریع پرونده همکار معرف"}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* ردیف ۳: مشتری نهایی */}
                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {projectOrigin === "COLLABORATOR_REFERRAL" ? "مشتری نهایی (تحویل و اجرا)" : "مشخصات مشتری"}
                      </span>
                      {selectedCustomerId && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setDossierCustomerId(selectedCustomerId);
                              setDossierCustomer(selectedCustomer ?? null);
                              setIsDossierOpen(true);
                            }}
                            className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            پرونده
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedCustomerId("");
                              setCustomerName("");
                              setCustomerPhone("");
                              setAdditionalPhones([]);
                              setCustomerPhoneConflict(null);
                              setCustomerSimilarNames([]);
                            }}
                            className="h-7 px-2 text-[11px] text-rose-600 hover:bg-rose-500/10"
                          >
                            تغییر
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="relative">
                      <div className="relative">
                        <Input
                          placeholder="جست‌وجو با نام یا شماره تماس..."
                          value={customerSearchQuery}
                          onChange={(e) => {
                            setCustomerSearchQuery(e.target.value);
                            setIsCustomerDropdownOpen(true);
                          }}
                          onFocus={() => setIsCustomerDropdownOpen(true)}
                          className="h-9 text-xs pr-9 ps-9 rounded-[10px]"
                        />
                        <Search className="size-3.5 text-muted-foreground absolute right-3 top-2.5 pointer-events-none" />
                        <button
                          type="button"
                          onClick={() => setIsCustomerDropdownOpen(!isCustomerDropdownOpen)}
                          className="absolute left-3 top-2.5 text-muted-foreground hover:text-foreground"
                        >
                          <ChevronDown className="size-3.5" />
                        </button>
                      </div>

                      {isCustomerDropdownOpen && (
                        <div className="absolute top-full mt-1 right-0 left-0 z-40 bg-popover border border-[var(--separator-strong)] rounded-[12px] shadow-md max-h-64 overflow-y-auto p-1.5 divide-y divide-[var(--separator)]">
                          <div className="px-2 py-1.5 text-[11px] text-muted-foreground flex justify-between items-center">
                            <span>{toFa(filteredCustomers.length)} مورد</span>
                            <button
                              type="button"
                              onClick={() => setIsCustomerDropdownOpen(false)}
                              className="text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              بستن
                            </button>
                          </div>
                          {customerSearch.needsInput ? (
                            <p role="status" className="p-3 text-xs text-muted-foreground">برای جست‌وجو حداقل دو حرف یا دو رقم وارد کنید.</p>
                          ) : customerSearch.isSearching ? (
                            <p role="status" className="p-3 text-xs text-muted-foreground">در حال جست‌وجو…</p>
                          ) : customerSearch.isError ? (
                            <div role="alert" className="space-y-2 p-3 text-xs">
                              <p>جست‌وجو انجام نشد.</p>
                              <Button type="button" variant="outline" size="sm" onClick={() => void customerSearch.retry()}>تلاش دوباره</Button>
                            </div>
                          ) : filteredCustomers.length === 0 ? (
                            <div className="space-y-2 p-3 text-center text-xs text-muted-foreground">
                              <p>مشتری با این مشخصات یافت نشد.</p>
                              <Button type="button" variant="outline" size="sm" onClick={() => {
                                setSelectedCustomerId("");
                                setIsCustomerDropdownOpen(false);
                                requestAnimationFrame(() => document.getElementById("order-customer-name")?.focus());
                              }}>ثبت مشتری جدید</Button>
                            </div>
                          ) : (
                            filteredCustomers.map((c) => {
                              const full = c.fullName || `${c.firstName || ""} ${c.lastName || ""}`;
                              return (
                                <div key={c.id} className="p-1.5 rounded-[8px] flex items-center justify-between gap-2 hover:bg-muted/60 transition-colors">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectCustomer(c)}
                                    className="flex-1 text-start min-w-0"
                                  >
                                    <div className="font-medium text-xs text-foreground truncate">{full}</div>
                                    <div className="text-[11px] text-muted-foreground flex items-center gap-2">
                                      <span className="font-mono">{c.phones?.[0]?.phone || "بدون تلفن"}</span>
                                      {c.address && <span className="truncate max-w-[160px]">· {c.address}</span>}
                                    </div>
                                  </button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDossierCustomerId(c.id);
                                      setDossierCustomer(c);
                                      setIsDossierOpen(true);
                                    }}
                                    className="h-7 px-2 text-[11px] text-muted-foreground shrink-0"
                                  >
                                    پرونده
                                  </Button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>

                    {selectedCustomerId ? (
                      <div className="rounded-[10px] bg-muted/40 px-3 py-2.5 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{customerName}</span>
                          <span className="font-mono text-muted-foreground" dir="ltr">{customerPhone || "—"}</span>
                        </div>
                        {selectedCustomerAddress && (
                          <div className="text-[11px] text-muted-foreground truncate">
                            نشانی: {selectedCustomerAddress}
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          {addPhoneButton}
                          <span className="text-[11px] text-muted-foreground">افزودن شماره تماس دیگر</span>
                        </div>
                        {extraPhoneFields}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="order-customer-name" className="text-xs font-medium text-muted-foreground block mb-1">
                              نام و نام خانوادگی *
                            </label>
                            <Input
                              id="order-customer-name"
                              aria-label="نام و نام خانوادگی مشتری نهایی"
                              value={customerName}
                              onChange={(e) => setCustomerName(e.target.value)}
                              placeholder="نام کامل مشتری"
                              className="h-9 text-xs rounded-[10px]"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-medium text-muted-foreground block mb-1">
                              شماره همراه *
                            </label>
                            <div className="flex items-center gap-1.5">
                              <Input
                                type="tel"
                                aria-label="شماره همراه مشتری نهایی"
                                value={customerPhone}
                                onChange={(e) => setCustomerPhone(e.target.value)}
                                placeholder="09xxxxxxxxx"
                                className="h-9 text-xs font-mono rounded-[10px]"
                                dir="ltr"
                              />
                              {addPhoneButton}
                            </div>
                            {extraPhoneFields}
                          </div>
                        </div>

                        {customerPhoneConflict && (
                          <div className="rounded-[10px] border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                            <span className="text-foreground">
                              این شماره متعلق به پرونده <strong>«{customerPhoneConflict.fullName || customerPhoneConflict.firstName}»</strong> است.
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleSelectCustomer(customerPhoneConflict)}
                              className="h-7 text-[11px] rounded-[8px]"
                            >
                              انتخاب پرونده موجود
                            </Button>
                          </div>
                        )}

                        {customerSimilarNames.length > 0 && !customerPhoneConflict && (
                          <div className="rounded-[10px] border border-[var(--separator)] bg-muted/40 px-3 py-2 text-xs space-y-1.5">
                            <span className="text-muted-foreground block">مشتریان با نام مشابه (در صورت نیاز انتخاب کنید):</span>
                            <div className="flex flex-wrap gap-1.5">
                              {customerSimilarNames.map((sim) => (
                                <Button
                                  key={sim.id}
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleSelectCustomer(sim)}
                                  className="h-7 text-[11px] rounded-[8px] gap-1"
                                >
                                  <span>{sim.fullName || sim.firstName}</span>
                                  <span className="font-mono text-[10px] text-muted-foreground">({sim.phones?.[0]?.phone || "—"})</span>
                                </Button>
                              ))}
                            </div>
                          </div>
                        )}

                        {showExtraCustomerFields && (
                          <div className="pt-3 border-t border-[var(--separator)] space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="font-medium text-muted-foreground block mb-1">کد ملی / شناسه اقتصادی</label>
                                <Input
                                  placeholder="کد ملی ۱۰ رقمی"
                                  value={nationalId}
                                  onChange={(e) => setNationalId(e.target.value)}
                                  className="h-8.5 text-xs font-mono rounded-[8px]"
                                  dir="ltr"
                                />
                              </div>
                              <div>
                                <label className="font-medium text-muted-foreground block mb-1">دسته‌بندی مشتری</label>
                                <Select value={customerCategoryId} onValueChange={setCustomerCategoryId}>
                                  <SelectTrigger className="h-8.5 text-xs rounded-[8px]">
                                    <SelectValue placeholder="انتخاب..." />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {customerCategoriesQ.data?.map((cat) => (
                                      <SelectItem key={cat.id} value={cat.id}>
                                        {cat.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="font-medium text-muted-foreground block mb-1">نشانی مشتری</label>
                                <Input
                                  placeholder="نشانی پستی"
                                  value={customerAddress}
                                  onChange={(e) => setCustomerAddress(e.target.value)}
                                  className="h-8.5 text-xs rounded-[8px]"
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="font-medium text-muted-foreground block mb-1">سقف اعتبار ({unitLabel()})</label>
                                  <Input
                                    type="number"
                                    step="10000000"
                                    value={creditLimitTomans}
                                    onChange={(e) => setCreditLimitTomans(Number(e.target.value) || 0)}
                                    className="h-8.5 text-xs font-mono rounded-[8px]"
                                  />
                                </div>
                                <div>
                                  <label className="font-medium text-muted-foreground block mb-1">مهلت (روز)</label>
                                  <Input
                                    type="number"
                                    value={creditDays}
                                    onChange={(e) => setCreditDays(Number(e.target.value) || 0)}
                                    placeholder="۰"
                                    className="h-8.5 text-xs font-mono rounded-[8px]"
                                  />
                                </div>
                              </div>
                            </div>

                            <div>
                              <label className="font-medium text-muted-foreground block mb-1">یادداشت پرونده</label>
                              <Input
                                placeholder="توضیحات تکمیلی"
                                value={customerSpecialNotes}
                                onChange={(e) => setCustomerSpecialNotes(e.target.value)}
                                className="h-8.5 text-xs rounded-[8px]"
                              />
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setShowExtraCustomerFields(!showExtraCustomerFields)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                          >
                            {showExtraCustomerFields ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                            <span>{showExtraCustomerFields ? "بستن اطلاعات تکمیلی" : "اطلاعات تکمیلی مشتری"}</span>
                          </button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={createCustomerMutation.isPending || !customerName.trim() || !customerPhone.trim()}
                            onClick={handleCreateNewCustomer}
                            className="h-8 text-xs rounded-[8px]"
                          >
                            {createCustomerMutation.isPending ? "در حال ثبت..." : "ثبت سریع پرونده مشتری نهایی"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* بخش دوم: مشخصات پروژه و تحویل */}
              <section className="space-y-2">
                <h2 className="text-xs font-semibold text-muted-foreground px-1">
                  مشخصات پروژه و تحویل
                </h2>

                <div className="rounded-[14px] border border-[var(--separator)] bg-card divide-y divide-[var(--separator)]">
                  {/* عنوان و شرح پروژه */}
                  <div className="p-4 space-y-3">
                    <div>
                      <label htmlFor="project-title" className="text-xs font-medium text-muted-foreground block mb-1">
                        عنوان پروژه
                      </label>
                      <Input
                        id="project-title"
                        placeholder="مثلاً کابینت آشپزخانه یا سفارش درب"
                        value={projectTitle}
                        onChange={(event) => setProjectTitle(event.target.value)}
                        className="h-9.5 text-xs rounded-[10px]"
                      />
                    </div>

                    {showProjectBrief || projectSite.brief.trim().length > 0 ? (
                      <div>
                        <label htmlFor="project-brief" className="text-xs font-medium text-muted-foreground block mb-1">
                          شرح درخواست مشتری
                        </label>
                        <Textarea
                          id="project-brief"
                          placeholder="توضیحات یا نکات توافق اولیه"
                          value={projectSite.brief}
                          onChange={(event) => setProjectSite((previous) => ({ ...previous, brief: event.target.value }))}
                          rows={2}
                          className="text-xs rounded-[10px]"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowProjectBrief(true)}
                        className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        + افزودن شرح درخواست
                      </button>
                    )}
                  </div>

                  {/* وضعیت لولا و یراق‌آلات */}
                  <fieldset className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <legend className="text-xs font-semibold text-foreground">وضعیت لولا و یراق‌آلات</legend>
                      <span className="text-[11px] text-muted-foreground">ایستگاه مونتاژ بر این اساس تنظیم می‌شود</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {HARDWARE_SCOPE_OPTIONS.map((opt) => {
                        const isSelected = hardwareScope === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setHardwareScope(opt.value)}
                            className={cn(
                              "rounded-[10px] border p-3 text-start transition-colors flex flex-col justify-between gap-1.5",
                              isSelected
                                ? "border-primary bg-primary/[0.06] text-foreground"
                                : "border-[var(--separator)] bg-background hover:bg-muted/40 text-foreground",
                            )}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-xs font-semibold leading-snug">{opt.title}</span>
                              {isSelected && <Check className="size-3.5 text-primary shrink-0 mt-0.5" />}
                            </div>
                            <span className="text-[11px] text-muted-foreground">{opt.routeHint}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  {/* محل تحویل */}
                  <div className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">محل تحویل</span>
                      <div
                        role="group"
                        aria-label="محل تحویل"
                        className="inline-flex flex-wrap items-center rounded-[10px] border border-[var(--separator)] bg-muted/70 p-0.5"
                      >
                        {([
                          { value: "NOT_SPECIFIED", title: "بعداً مشخص می‌شود" },
                          { value: "WORKSHOP", title: "تحویل در کارگاه" },
                          { value: "PROJECT_ADDRESS", title: "ارسال به محل پروژه" },
                        ] as const).map((destination) => {
                          const isSelected = deliveryDestination === destination.value;
                          return (
                            <button
                              key={destination.value}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => setDeliveryDestination(destination.value)}
                              className={cn(
                                "rounded-[8px] px-3 py-1.5 text-xs transition-all",
                                isSelected
                                  ? "bg-card text-foreground font-semibold shadow-xs"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {destination.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {deliveryDestination === "PROJECT_ADDRESS" && (
                      <div className="pt-2 space-y-3 border-t border-[var(--separator)]">
                        <div className="flex flex-wrap gap-2">
                          {selectedCustomerId && selectedCustomerAddress && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setProjectAddress(selectedCustomerAddress || "")}
                              className="h-7 text-[11px] rounded-[8px]"
                            >
                              استفاده از نشانی مشتری
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setProjectSite((previous) => ({
                                ...previous,
                                contactName: customerName,
                                contactPhone: customerPhone,
                              }))
                            }
                            className="h-7 text-[11px] rounded-[8px]"
                          >
                            هماهنگ‌کننده همان مشتری است
                          </Button>
                        </div>

                        <div>
                          <label htmlFor="site-address" className="block text-xs font-medium text-muted-foreground mb-1">
                            نشانی محل اجرا
                          </label>
                          <Textarea
                            id="site-address"
                            value={projectAddress}
                            onChange={(event) => setProjectAddress(event.target.value)}
                            placeholder="خیابان، کوچه و پلاک"
                            rows={2}
                            className="text-xs rounded-[10px]"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label htmlFor="site-city" className="block text-xs font-medium text-muted-foreground mb-1">استان و شهر</label>
                            <Input id="site-city" value={projectSite.city} onChange={(e) => setProjectSite((p) => ({ ...p, city: e.target.value }))} placeholder="شهر" className="h-9 text-xs rounded-[10px]" />
                          </div>
                          <div>
                            <label htmlFor="site-contactName" className="block text-xs font-medium text-muted-foreground mb-1">نام هماهنگ‌کننده</label>
                            <Input id="site-contactName" value={projectSite.contactName} onChange={(e) => setProjectSite((p) => ({ ...p, contactName: e.target.value }))} placeholder="نام شخص" className="h-9 text-xs rounded-[10px]" />
                          </div>
                          <div>
                            <label htmlFor="site-contactPhone" className="block text-xs font-medium text-muted-foreground mb-1">شماره هماهنگ‌کننده</label>
                            <Input id="site-contactPhone" type="tel" dir="ltr" value={projectSite.contactPhone} onChange={(e) => setProjectSite((p) => ({ ...p, contactPhone: e.target.value }))} placeholder="09xxxxxxxxx" className="h-9 text-xs font-mono rounded-[10px]" />
                          </div>
                        </div>

                        <details className="rounded-[10px] border border-[var(--separator)] bg-muted/25 p-3 text-xs">
                          <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground select-none">
                            جزئیات بیشتر (کد پستی، طبقه، واحد و شرایط ورود)
                          </summary>
                          <div className="pt-3 space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label htmlFor="site-postalCode" className="block text-xs font-medium text-muted-foreground mb-1">کد پستی</label>
                                <Input id="site-postalCode" inputMode="numeric" maxLength={10} dir="ltr" value={projectSite.postalCode} onChange={(e) => setProjectSite((p) => ({ ...p, postalCode: e.target.value }))} placeholder="۱۰ رقمی" className="h-8.5 text-xs font-mono rounded-[8px]" />
                              </div>
                              <div>
                                <label htmlFor="site-floor" className="block text-xs font-medium text-muted-foreground mb-1">طبقه</label>
                                <Input id="site-floor" value={projectSite.floor} onChange={(e) => setProjectSite((p) => ({ ...p, floor: e.target.value }))} placeholder="طبقه" className="h-8.5 text-xs rounded-[8px]" />
                              </div>
                              <div>
                                <label htmlFor="site-unit" className="block text-xs font-medium text-muted-foreground mb-1">واحد</label>
                                <Input id="site-unit" value={projectSite.unit} onChange={(e) => setProjectSite((p) => ({ ...p, unit: e.target.value }))} placeholder="واحد" className="h-8.5 text-xs rounded-[8px]" />
                              </div>
                            </div>
                            <div>
                              <label htmlFor="site-access" className="block text-xs font-medium text-muted-foreground mb-1">شرایط ورود، حمل و بازدید</label>
                              <Textarea id="site-access" value={projectSite.accessNotes} onChange={(e) => setProjectSite((p) => ({ ...p, accessNotes: e.target.value }))} placeholder="ساعت ورود یا شرایط آسانسور" rows={2} className="text-xs rounded-[8px]" />
                            </div>
                          </div>
                        </details>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* ═════════════════════════ گام ۲ یکپارچه: طراحی پارامتریک ۳D، کتابخانه طرح و چیدمان ═════════════════════════ */}
          {currentStep === 2 && (
            <div className="space-y-4">
              <TestBlumStep2Container
                orderName={projectTitle || "سفارش جدید"}
                orderCode={createdOrderSummary?.code || ""}
                projectTitle={projectTitle || undefined}
                onProjectTitleChange={(nextTitle) => setProjectTitle(nextTitle)}
                customerName={customerName || undefined}
                mode={step2Mode}
                onModeChange={setStep2Mode}
                sawState={step2SawState}
                onSawStateChange={setStep2SawState}
                lockedNestingPlan={lockedNestingPlan}
                onLockedNestingPlanChange={setLockedNestingPlan}
                initialParts={testBlumParts}
                customUnits={customUnits}
                onCustomUnitsChange={setCustomUnits}
                gridPartsRef={gridPartsRef}
                readQuickEntrySnapshotRef={readQuickEntrySnapshotRef}
                studioSnapshot={studioSnapshot}
                onStudioSnapshotChange={handleStudioSnapshotChange}
                quickEntryDraftSnapshot={quickEntryDraftState}
                onQuickEntryDraftSnapshotChange={handleQuickEntryDraftSnapshotChange}
                step2UiState={step2UiState}
                onStep2UiStateChange={handleStep2UiStateChange}
                draftRestoreToken={draftRestoreToken}
                doorFacadeStudioDraft={doorFacadeStudioDraft}
                onDoorFacadeStudioDraftChange={(nextDraft) => {
                  doorFacadeStudioDraftRef.current = nextDraft;
                  setDoorFacadeStudioDraft(nextDraft);
                }}
                studioAutosaveStatus={studioAutosaveStatus}
                orderId={studioPendingOrderId ?? undefined}
                onExcelPreviewChange={setPendingExcelParts}
                onDxfPreviewChange={setPendingDxfParts}
                onPartsChange={applyImportedParts}
                onStudioSync={handleStudioSync}
                technicalReadinessStatus={technicalReadinessStatus}
                onTechnicalReadinessStatusChange={setTechnicalReadinessStatus}
                productType={productType}
                onProductTypeChange={setProductType}
                bodyMaterial={bodyMaterial}
                doorMaterial={doorMaterial}
                edgePvc={edgePvc}
                hardwareScope={hardwareScope}
                warehouseId={selectedWarehouseId}
                customerContext={studioCustomerContext}
                currencyContext={studioCurrencyContext}
                availableOffcuts={studioOffcuts}
                offcuts={studioOffcuts}
                canManageDesignLibrary={userRole === "ADMIN" || userRole === "MANAGER"}
                baseLengthM={baseLengthM}
                onBaseLengthMChange={setBaseLengthM}
                wallLengthM={wallLengthM}
                onWallLengthMChange={setWallLengthM}
                doorCount={doorCount}
                onDoorCountChange={setDoorCount}
                doorWidthMm={doorWidthMm}
                onDoorWidthMmChange={setDoorWidthMm}
                doorHeightMm={doorHeightMm}
                onDoorHeightMmChange={setDoorHeightMm}
                closetLengthM={closetLengthM}
                onClosetLengthMChange={setClosetLengthM}
                closetHeightM={closetHeightM}
                onClosetHeightMChange={setClosetHeightM}
                deskLengthCm={deskLengthCm}
                onDeskLengthCmChange={setDeskLengthCm}
                deskWidthCm={deskWidthCm}
                onDeskWidthCmChange={setDeskWidthCm}
                onMeasurement={() => {
                  setTechnicalReadinessStatus("NEEDS_MEASUREMENT");
                  setCurrentStep(3);
                }}
              />
            </div>
          )}

          {currentStep === 2 && canPriceOrder && (() => {
            const cncPendingParts = productionParts
              .map((part) => getRealCncPartDetails(part))
              .filter((item): item is RealCncPartDetail => item !== null);
            const hasNestingSummary = Boolean(effectiveNesting && effectiveNesting.groups.length > 0);
            const hasStep2Content =
              step2Mode !== "question" ||
              productionParts.length > 0 ||
              Boolean(bomId) ||
              technicalReadinessStatus === "PRELIMINARY_ESTIMATE";
            if (!hasStep2Content) return null;
            const collapseQuickSummary =
              step2Mode === "quick_entry" &&
              !showQuickEntryBottomSummary &&
              (hasNestingSummary || cncPendingParts.length > 0);
            const hasMoreThanFive = cncPendingParts.length > 5;
            const visibleCncParts =
              hasMoreThanFive && !showAllCncParts
                ? cncPendingParts.slice(0, 5)
                : cncPendingParts;

            return (
            <section className="mx-auto max-w-5xl space-y-3">
              {collapseQuickSummary ? (
                <div
                  data-testid="step2-quick-summary-bar"
                  className="rounded-[12px] border border-[var(--separator)] bg-card px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <Scissors className="size-3.5 text-foreground shrink-0" />
                    <span className="font-semibold text-foreground">خلاصه برش و CNC</span>
                    {hasNestingSummary && effectiveNesting && (
                      <span className="font-mono text-[11px]">
                        ورق نو: {toFa(effectiveNesting.grandNewSheets)} · راندمان: {toFa(effectiveNesting.overallEfficiency)}٪ · نوار PVC: {toFa(effectivePvcMeters)}m
                      </span>
                    )}
                    {cncPendingParts.length > 0 && (
                      <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        · CNC: {toFa(cncPendingParts.length)} قطعه
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowQuickEntryBottomSummary(true)}
                    className="h-7 px-2 text-[11px] font-medium text-primary hover:bg-primary/10 rounded-[8px] gap-1"
                  >
                    <span>مشاهده جزئیات</span>
                    <ChevronDown className="size-3.5" />
                  </Button>
                </div>
              ) : (
                <>
                  {step2Mode === "quick_entry" && (hasNestingSummary || cncPendingParts.length > 0) && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowQuickEntryBottomSummary(false)}
                        className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                      >
                        <span>بستن خلاصه</span>
                        <ChevronUp className="size-3.5" />
                      </Button>
                    </div>
                  )}

                  {/* خلاصه چیدمان و متریال محاسبه‌شده */}
                  {hasNestingSummary && effectiveNesting && (
                    <div className="rounded-[14px] border border-[var(--separator)] bg-card p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          <Scissors className="size-3.5 text-muted-foreground" />
                          <span>خلاصه چیدمان و ورق‌های مورد نیاز</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-muted-foreground">
                          <span>ورق نو: <strong className="text-foreground">{toFa(effectiveNesting.grandNewSheets)}</strong></span>
                          {effectiveNesting.grandReusedOffcuts > 0 && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              پرتی بازیافتی: {toFa(effectiveNesting.grandReusedOffcuts)}
                            </span>
                          )}
                          <span>راندمان: <strong className="text-foreground">{toFa(effectiveNesting.overallEfficiency)}٪</strong></span>
                          <span>نوار PVC: <strong className="text-foreground">{toFa(effectivePvcMeters)}m</strong></span>
                        </div>
                      </div>
                      <div className="divide-y divide-[var(--separator)] rounded-[10px] border border-[var(--separator)]">
                        {effectiveNesting.groups.map((grp) => (
                          <div key={grp.groupKey} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium truncate text-foreground">{grp.materialName}</span>
                            <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                              {toFa(grp.totalPartsCount)} قطعه · راندمان {toFa(grp.averageEfficiency)}٪ ·{" "}
                              <strong className="text-foreground">
                                {toFa(grp.newSheetsCount > 0 ? grp.newSheetsCount : grp.totalSheetsCount)} ورق
                              </strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* قطعات دارای عملیات ماشین‌کاری CNC */}
                  {cncPendingParts.length > 0 && (
                    <div
                      data-testid="step2-cnc-parts-card"
                      aria-label="وضعیت تأیید فنی قطعات CNC"
                      className="rounded-[14px] border border-[var(--separator)] bg-card p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-foreground">
                          <span className="size-2 rounded-full bg-amber-500 shrink-0" />
                          <span>قطعات دارای عملیات ماشین‌کاری CNC ({toFa(cncPendingParts.length)} قطعه)</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          تأیید نهایی عمق و تیغ پس از ثبت سفارش
                        </span>
                      </div>
                      <ul className="divide-y divide-[var(--separator)] rounded-[10px] border border-[var(--separator)]">
                        {visibleCncParts.map(({ part, chips }) => (
                          <li
                            key={part.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                          >
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-medium text-foreground">{part.name}</span>
                              {part.lengthMm > 0 && part.widthMm > 0 && (
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  {toFa(part.lengthMm)}×{toFa(part.widthMm)} mm
                                  {(part.count || 1) > 1 ? ` · ${toFa(part.count)} عدد` : ""}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              {chips.map((chip) => (
                                <span
                                  key={chip}
                                  className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground"
                                >
                                  {chip}
                                </span>
                              ))}
                            </div>
                          </li>
                        ))}
                      </ul>
                      {hasMoreThanFive && (
                        <div className="pt-1 flex justify-center">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            data-testid="toggle-all-cnc-parts"
                            onClick={() => setShowAllCncParts((prev) => !prev)}
                            className="h-7 rounded-[8px] text-[11px] font-medium text-muted-foreground hover:text-foreground"
                          >
                            {showAllCncParts
                              ? "بستن لیست (نمایش ۵ قطعه اول)"
                              : `مشاهده همه (${toFa(cncPendingParts.length)} قطعه)`}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* استعلام خودکار موجودی در کل انبارها (+ تنظیمات اختیاری فرمول ساخت و تیراژ در بخش جمع‌شونده) */}
              <div
                data-testid="step2-all-warehouses-stock-card"
                className="rounded-[14px] border border-[var(--separator)] bg-card p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--separator)]">
                  <div className="flex items-center gap-2 font-semibold text-xs text-foreground">
                    <Warehouse className="size-3.5 text-muted-foreground" />
                    <span>استعلام خودکار موجودی در کل انبارها</span>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      ({bomId
                        ? "فرمول ساخت"
                        : warehouses.length > 0
                          ? `${toFa(warehouses.length)} انبار فعال`
                          : "کل انبارها"})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(bomId ? stockPreview.data?.hasShortage : materialsStockQuery.data?.hasShortage) && (
                      <span className="rounded-full bg-rose-500/12 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                        کسری موجودی
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={bomId ? stockPreview.isFetching : materialsStockQuery.isFetching}
                      onClick={() => {
                        if (bomId) void stockPreview.refetch();
                        else void materialsStockQuery.refetch();
                      }}
                      className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                    >
                      <RefreshCw className={cn("size-3", (bomId ? stockPreview.isFetching : materialsStockQuery.isFetching) && "animate-spin")} />
                      <span>بروزرسانی</span>
                    </Button>
                  </div>
                </div>

                <div aria-live="polite" className="text-xs space-y-3">
                  {bomId ? (
                    stockPreview.isError ? (
                      <ContextualNotice
                        variant="critical"
                        title="استعلام موجودی فرمول انجام نشد"
                        reason={formatWizardError(
                          stockPreview.error,
                          "ارتباط با سرور انبار برقرار نشد؛ می‌توانید بدون توقف به مرحله بعد ادامه دهید.",
                        )}
                        action={{
                          label: "تلاش دوباره",
                          onClick: () => void stockPreview.refetch(),
                        }}
                      />
                    ) : !stockPreview.data ? (
                      <div className="p-3 text-center text-xs text-muted-foreground">
                        در حال استعلام موجودی...
                      </div>
                    ) : stockPreview.data.feasibilityStatus === "PENDING_SPECIFICATIONS" ? (
                      <ContextualNotice
                        variant="warning"
                        title="واحد یا مقدار مصرفی در فرمول ساخت ناقص است"
                        reason="ضرایب یا واحدهای مصرف متریال در فرمول مشخص نیست."
                        action={{
                          label: "تکمیل مشخصات در فرمول‌های ساخت",
                          href: "/admin/manufacturing?tab=boms",
                        }}
                        userRole={userRole}
                        allowedRoles={["ADMIN", "MANAGER"]}
                      />
                    ) : (
                      <div className="space-y-2.5">
                        <div className="overflow-x-auto rounded-[10px] border border-[var(--separator)]">
                          <table className="w-full text-start text-xs">
                            <thead className="bg-muted/40 border-b border-[var(--separator)] text-muted-foreground text-[11px]">
                              <tr>
                                <th className="p-2 text-start font-medium">متریال</th>
                                <th className="p-2 text-start font-medium">واحد</th>
                                <th className="p-2 text-start font-medium">نیاز ({toFa(targetQuantity)}×)</th>
                                <th className="p-2 text-start font-medium">موجودی</th>
                                <th className="p-2 text-start font-medium">کسری</th>
                                <th className="p-2 text-start font-medium">وضعیت</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--separator)]">
                              {stockPreview.data.materials.map((row, index) => {
                                const isShort = row.shortageQty > 0;
                                return (
                                  <tr key={index} className={isShort ? "bg-rose-500/[0.04]" : ""}>
                                    <td className="p-2 font-medium">{row.materialName}</td>
                                    <td className="p-2 text-muted-foreground">{row.unit}</td>
                                    <td className="p-2 font-mono">{toFa(row.requiredQty)}</td>
                                    <td className="p-2 font-mono">{toFa(row.stockQty)}</td>
                                    <td className={cn("p-2 font-mono font-semibold", isShort ? "text-rose-600" : "text-muted-foreground")}>
                                      {toFa(row.shortageQty)}
                                    </td>
                                    <td className="p-2">
                                      {isShort ? (
                                        <span className="rounded-full bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10px] font-semibold px-2 py-0.5">کسری دارد</span>
                                      ) : (
                                        <span className="rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold px-2 py-0.5">کافی است</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {stockPreview.data.hasShortage ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <ContextualNotice
                              variant="info"
                              title="متریال به کارگاه رسیده است؟"
                              reason="برای ثبت مستقیم موجودی از بخش عملیات انبار استفاده کنید."
                              action={{
                                label: "ورودی انبار",
                                href: "/admin/inventory?tab=operations",
                              }}
                              userRole={userRole}
                              allowedRoles={["ADMIN", "MANAGER", "STAFF"]}
                            />
                            <ContextualNotice
                              variant="warning"
                              title="متریال هنوز خریداری نشده؟"
                              reason="در صورت نیاز به تأمین، درخواست در کارتابل کسری متریال ثبت می‌شود."
                              action={{
                                label: "ثبت در کسری و خرید",
                                href: "/admin/shortages",
                              }}
                              userRole={userRole}
                              allowedRoles={["ADMIN", "MANAGER", "STAFF", "SALES"]}
                            />
                          </div>
                        ) : (
                          <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                            <CheckCircle2 className="size-3.5 shrink-0" />
                            <span>موجودی انبار پاسخگوی نیاز سفارش است.</span>
                          </div>
                        )}
                      </div>
                    )
                  ) : materialsStockQuery.isLoading ? (
                    <div className="p-3 text-center text-xs text-muted-foreground">
                      در حال استعلام موجودی متریال...
                    </div>
                  ) : materialsStockQuery.isError ? (
                    <ContextualNotice
                      variant="info"
                      title="استعلام آنلاین موجودی در دسترس نیست"
                      reason={formatWizardError(
                        materialsStockQuery.error,
                        "استعلام خودکار موجودی انجام نشد؛ می‌توانید به مرحله بعد ادامه دهید.",
                      )}
                      action={{
                        label: "تلاش دوباره",
                        onClick: () => void materialsStockQuery.refetch(),
                      }}
                    />
                  ) : materialsStockQuery.data && materialsStockQuery.data.materials.length > 0 ? (
                    <div className="space-y-2.5">
                      <div className="overflow-x-auto rounded-[10px] border border-[var(--separator)]">
                        <table className="w-full text-start text-xs">
                          <thead className="bg-muted/40 border-b border-[var(--separator)] text-muted-foreground text-[11px]">
                            <tr>
                              <th className="p-2 text-start font-medium">متریال سفارش</th>
                              <th className="p-2 text-start font-medium">واحد</th>
                              <th className="p-2 text-start font-medium">نیاز</th>
                              <th className="p-2 text-start font-medium">موجودی کل</th>
                              <th className="p-2 text-start font-medium">کسری</th>
                              <th className="p-2 text-start font-medium">وضعیت</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--separator)]">
                            {materialsStockQuery.data.materials.map((row, index) => {
                              const isShort = row.shortageQty > 0 || row.status === "SHORTAGE";
                              const isUnmatched =
                                row.status === "UNMAPPED" || row.status === "UNMATCHED";
                              return (
                                <tr key={`${row.productId ?? row.materialName}-${index}`} className={isShort ? "bg-rose-500/[0.04]" : ""}>
                                  <td className="p-2">
                                    <div className="font-medium text-foreground">{row.materialName}</div>
                                    {row.warehouses && row.warehouses.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5 mt-0.5 text-[10px] text-muted-foreground">
                                        {row.warehouses.map((wh, whIdx) => (
                                          <span key={wh.warehouseId || `${wh.warehouseName}-${whIdx}`}>
                                            {wh.warehouseName}: {toFa(wh.qty ?? wh.stockQty ?? 0)}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-2 text-muted-foreground">{row.unit}</td>
                                  <td className="p-2 font-mono">{toFa(row.requiredQty)}</td>
                                  <td className="p-2 font-mono">{toFa(row.stockQty)}</td>
                                  <td className={cn("p-2 font-mono font-semibold", isShort ? "text-rose-600" : "text-muted-foreground")}>
                                    {toFa(row.shortageQty)}
                                  </td>
                                  <td className="p-2">
                                    {isUnmatched ? (
                                      <span className="rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300 text-[10px] font-semibold px-2 py-0.5">
                                        نیاز به تطبیق
                                      </span>
                                    ) : isShort ? (
                                      <span className="rounded-full bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10px] font-semibold px-2 py-0.5">کسری دارد</span>
                                    ) : (
                                      <span className="rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold px-2 py-0.5">کافی است</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {!materialsStockQuery.data.hasShortage && (
                        <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="size-3.5 shrink-0" />
                          <span>موجودی کل انبارها پاسخگوی متریال این سفارش است.</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>متریال برآوردی:</span>
                      {step2StockMaterials.map((m, idx) => (
                        <span key={`${m.materialName}-${idx}`} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                          {m.materialName}: {toFa(m.requiredQty)} {m.unit || "ورق"}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* تنظیمات پیشرفته اختیاری فرمول ساخت (BOM)، تیراژ و انتخاب انبار خاص */}
                <details className="rounded-[10px] border border-[var(--separator)] bg-muted/25 p-3 text-xs">
                  <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground select-none">
                    تنظیمات پیشرفته فرمول ساخت و تیراژ — اختیاری
                  </summary>
                  <div className="pt-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="order-target-quantity" className="font-medium text-muted-foreground block mb-1">تیراژ سفارش (بچ تولید)</label>
                        <Input
                          id="order-target-quantity"
                          type="number"
                          min={1}
                          value={targetQuantity}
                          onChange={(e) => setTargetQuantity(Math.max(1, Number(e.target.value) || 1))}
                          className="h-8.5 text-xs font-mono text-center rounded-[8px]"
                        />
                      </div>
                      <div>
                        <label htmlFor="order-formula-select" className="font-medium text-muted-foreground block mb-1">فرمول ساخت (BOM)</label>
                        <select
                          className="w-full h-8.5 rounded-[8px] border border-input bg-background px-2.5 text-xs"
                          id="order-formula-select"
                          value={bomId}
                          onChange={(event) => setBomId(event.target.value)}
                        >
                          <option value="">بدون فرمول (خودکار)</option>
                          {formulas.data?.map((b) => (
                            <option key={b.id} value={b.id}>{b.name} · {b.code}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="order-warehouse-select" className="font-medium text-muted-foreground block mb-1">فیلتر انبار (اختیاری)</label>
                        <select
                          id="order-warehouse-select"
                          value={selectedWarehouseId}
                          onChange={(e) => setSelectedWarehouseId(e.target.value)}
                          className="w-full h-8.5 rounded-[8px] border border-input bg-background px-2.5 text-xs"
                        >
                          <option value="">همه انبارهای فعال (خودکار)</option>
                          {warehouses.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name} ({w.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {(formulas.isError || (bomId && formula.isError)) && (
                      <ContextualNotice
                        variant="critical"
                        title="خواندن فرمول ساخت موفق نبود"
                        reason={formatWizardError(
                          formula.error ?? formulas.error,
                          "ارتباط با سرور برای دریافت اطلاعات فرمول ساخت برقرار نشد.",
                        )}
                        action={{
                          label: "تلاش دوباره",
                          onClick: () => { void formulas.refetch(); if (bomId) void formula.refetch(); },
                        }}
                      />
                    )}

                    {bomId && formula.data && (!formula.data.operations || formula.data.operations.length === 0) && (
                      <ContextualNotice
                        variant="warning"
                        title="فرمول انتخاب‌شده عملیات ساخت تعریف‌شده ندارد"
                        reason="در صورت نبود عملیات در فرمول، مسیر پیش‌فرض از ایستگاه‌های فعال کارگاه پیشنهاد می‌شود."
                        action={{
                          label: "تکمیل عملیات در فرمول ساخت",
                          href: "/admin/manufacturing?tab=boms",
                        }}
                        userRole={userRole}
                        allowedRoles={["ADMIN", "MANAGER"]}
                        unauthorizedNotice="برای ویرایش عملیات فرمول، مدیر کارگاه یا تولید باید به بخش فرمول‌های ساخت مراجعه کند."
                      />
                    )}

                    {bomId && formula.data && (!formula.data.items || formula.data.items.length === 0) && (
                      <ContextualNotice
                        variant="warning"
                        title="مواد اولیه و ضرایب مصرف در فرمول ناقص است"
                        reason="این فرمول ماده اولیه متصل ندارد. جهت مقایسه خودکار نیاز با موجودی انبار، اقلام فرمول را تکمیل فرمایید."
                        action={{
                          label: "تکمیل اقلام همین فرمول",
                          href: `/admin/manufacturing?tab=boms&editMaterials=${encodeURIComponent(bomId)}`,
                        }}
                        userRole={userRole}
                        allowedRoles={["ADMIN", "MANAGER"]}
                        unauthorizedNotice="برای تکمیل مواد فرمول، مدیر تولید یا کارگاه باید اقلام مصرفی را تعریف کند."
                      />
                    )}
                  </div>
                </details>
              </div>
            </section>
            );
          })()}
          {/* ═════════════════════════ گام ۳: سند مالی، قیمت‌گذاری تفکیکی و فرمول ساخت کارگاه ═════════════════════════ */}
          {currentStep === 3 && !canPriceOrder && (
            <section className="max-w-3xl mx-auto rounded-2xl border border-amber-400/50 bg-amber-50/60 dark:bg-amber-950/20 p-6 space-y-4">
              <h2 className="text-lg font-bold">در انتظار اندازه‌گیری و تکمیل مشخصات</h2>
              <p className="text-sm leading-7">هنوز اطلاعات کافی برای تعیین اقلام و قیمت این سفارش نداریم. پس از ثبت اندازه‌ها و تأیید قطعات، قیمت‌گذاری و بررسی متریال انجام می‌شود.</p>
              <div className="rounded-xl border bg-card p-4 text-sm">وضعیت قیمت: تعیین نشده<br />متریال و زمان ساخت: پس از تکمیل اطلاعات</div>
              <Button type="button" variant="outline" onClick={() => handleRequestPrevStep(2)}>بازگشت به مشخصات و اندازه‌ها</Button>
              <p className="text-sm text-muted-foreground">با «ثبت درخواست و پیگیری اندازه‌گیری» درخواست را ذخیره کنید.</p>
            </section>
          )}

          {currentStep === 3 && canPriceOrder && (
            <div className="max-w-5xl mx-auto space-y-5 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
              <div className="space-y-1">
                <h2 className="text-lg font-black text-foreground flex items-center gap-2">
                  <Receipt className="size-5 text-primary" />
                  قیمت و شرایط سفارش
                </h2>
                <p className="text-xs text-muted-foreground">
                  نوع سند را انتخاب کنید، مبلغ اقلام را بررسی کنید و تخفیف و بیعانهٔ پیشنهادی را تعیین کنید.
                </p>
              </div>


{!pricesComplete ? <p role="status" className="rounded-lg border p-3">قیمت سفارش در انتظار تکمیل نرخ اقلام است. مقدار هر قلم مصرف‌نشده را صفر کنید.</p> : <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" aria-live="polite">
                <div className="rounded-2xl bg-primary p-5 text-primary-foreground"><span className="text-sm">مبلغ نهایی پیشنهادی</span><strong className="block text-xl mt-2 tabular-nums">{money(finalTotal)} <small className="text-xs font-normal">{unitLabel()}</small></strong></div>
                <div className="rounded-2xl border border-blue-500/30 bg-blue-50 dark:bg-blue-950/25 p-5"><span className="text-sm text-blue-900 dark:text-blue-200">بیعانهٔ مقرر — دریافت‌نشده</span><strong className="block text-xl mt-2 tabular-nums">{money(depositAmount)} <small className="text-xs font-normal">{unitLabel()}</small></strong></div>
                <div className="rounded-2xl border border-border bg-card p-5"><span className="text-sm text-muted-foreground">باقی‌مانده پس از دریافت بیعانه</span><strong className="block text-xl mt-2 tabular-nums">{money(balanceAmount)} <small className="text-xs font-normal">{unitLabel()}</small></strong></div>
              </div>}

              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">نوع سند</legend>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex gap-2">
                    <Button type="button" variant={documentMode === "PROFORMA" ? "default" : "outline"} aria-pressed={documentMode === "PROFORMA"} onClick={() => setDocumentMode("PROFORMA")}>پیش‌فاکتور</Button>
                    <Button
                      type="button"
                      variant={documentMode === "FINAL_INVOICE" ? "default" : "outline"}
                      aria-pressed={documentMode === "FINAL_INVOICE"}
                      disabled={!canConfirmFinalInvoice}
                      onClick={() => {
                        if (canConfirmFinalInvoice) setDocumentMode("FINAL_INVOICE");
                      }}
                    >
                      فاکتور قطعی
                    </Button>
                  </div>
                  {documentMode === "PROFORMA" && (
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span>اعتبار برآورد (روز کاری):</span>
                      <Input
                        type="number"
                        min={1}
                        max={90}
                        value={validityDays}
                        onChange={(e) => setValidityDays(Math.max(1, Number(e.target.value) || 7))}
                        className="h-8 w-20 text-center font-mono text-xs font-bold"
                      />
                    </label>
                  )}
                </div>
                {!canConfirmFinalInvoice ? (
                  <p role="note" className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    {technicalReadinessStatus === "PRELIMINARY_ESTIMATE"
                      ? "در وضعیت «برآورد اولیه و تخمینی»، صدور فاکتور قطعی مجاز نیست و فقط پیش‌فاکتور ثبت می‌شود. پس از تأیید ابعاد قطعی می‌توانید فاکتور قطعی صادر کنید."
                      : "در وضعیت «نیاز به اندازه‌گیری در محل»، تا پیش از برداشت ابعاد امکان صدور فاکتور قطعی وجود ندارد."}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">{documentMode === "PROFORMA" ? `اعتبار برآورد: ${toFa(validityDays)} روز کاری` : "شروع تولید پس از تأیید مالی کارگاه"}</p>
                )}
              </fieldset>
              {/* جدول تفکیکی قیمت اقلام، متریال مصرفی و خدمات (BOM Cost Breakdown) */}
              <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
                <div className="text-sm font-semibold">اقلام، متریال مصرفی و نرخ واحد</div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="block flex-1 min-w-[220px] text-sm font-semibold">افزودن خدمت از نرخ‌نامه
                      <select className="mt-1 w-full rounded border bg-background p-2" value="" onChange={e => {
                        const rate = serviceRates.data?.find(r => r.id === e.target.value);
                        if (rate) setServiceLines(lines => [...lines, { ...rate, quantity: 1 }]);
                      }}>
                        <option value="">انتخاب خدمت</option>
                        {serviceRates.data?.filter(r => !serviceLines.some(l => l.id === r.id)).map(r =>
                          <option key={r.id} value={r.id}>{r.name} · {money(r.amount)} / {r.unit}</option>)}
                      </select>
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 gap-1.5 text-xs font-bold border-primary/40 text-primary hover:bg-primary/10"
                      onClick={() => setShowNewServiceForm((v) => !v)}
                    >
                      <Plus className="size-3.5" />
                      اضافه کردن اجرت یا خدمات جدید
                    </Button>
                  </div>

                  {showNewServiceForm && (
                    <form
                      onSubmit={handleCreateInlineService}
                      className="rounded-xl border border-primary/30 bg-muted/30 p-3 grid gap-2.5 sm:grid-cols-4 items-end"
                    >
                      <div className="space-y-1">
                        <label htmlFor="wizard-new-service-name" className="text-xs font-semibold text-foreground/80">
                          نام خدمت / اجرت جدید
                        </label>
                        <Input
                          id="wizard-new-service-name"
                          required
                          maxLength={120}
                          placeholder="مثلاً: سی‌ان‌سی کف‌تراش، حکاکی..."
                          value={newServiceName}
                          onChange={(e) => setNewServiceName(e.target.value)}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="wizard-new-service-unit" className="text-xs font-semibold text-foreground/80">
                          واحد محاسبه
                        </label>
                        <select
                          id="wizard-new-service-unit"
                          value={newServiceUnit}
                          onChange={(e) => setNewServiceUnit(e.target.value)}
                          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                        >
                          {["متر مربع", "متر طول", "پروژه", "ساعت", "عدد", "ورق", "یونیت"].map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="wizard-new-service-amount" className="text-xs font-semibold text-foreground/80">
                          نرخ واحد ({unitLabel()})
                        </label>
                        <MoneyInput
                          id="wizard-new-service-amount"
                          value={newServiceAmount}
                          onChange={(val) => setNewServiceAmount(val ?? 0)}
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          type="submit"
                          size="sm"
                          className="h-9 flex-1 text-xs font-bold"
                          disabled={isSavingNewService || !newServiceName.trim() || newServiceAmount <= 0}
                        >
                          {isSavingNewService ? "در حال ثبت…" : "ثبت و افزودن"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-9 text-xs"
                          onClick={() => setShowNewServiceForm(false)}
                        >
                          لغو
                        </Button>
                      </div>
                    </form>
                  )}
                  {serviceRates.isError ? <button type="button" onClick={() => serviceRates.refetch()}>خطای دریافت نرخ‌نامه · تلاش دوباره</button>
                    : serviceRates.data?.length === 0 && <p className="text-sm">مدیر می‌تواند اولین خدمت را در «نرخ‌نامه کالا و خدمات ← نرخ خدمات کارگاه» ثبت کند.</p>}
                  {serviceLines.map(line => <div key={line.id} className="flex flex-wrap items-center gap-3">
                    <label>{line.name} · مقدار ({line.unit}) <Input type="number" min="0.001" step="any" value={line.quantity || ""}
                      onChange={e => setServiceLines(lines => lines.map(r => r.id === line.id ? { ...r, quantity: Math.max(0, Number(e.target.value)) } : r))} /></label>
                    <span>{money(Math.round(line.quantity * line.amount))}</span>
                    <Button type="button" variant="ghost" onClick={() => setServiceLines(lines => lines.filter(r => r.id !== line.id))}>حذف خدمت</Button>
                  </div>)}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead>
                      <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
                        <th className="p-2.5 text-start">شرح قلم / متریال</th>
                        <th className="p-2.5 text-center">وضعیت نرخ</th>
                        <th className="p-2.5 text-center w-28">مقدار / متراژ</th>
                        <th className="p-2.5 text-center w-36">نرخ واحد ({unitLabel(currencyConfig().stored)})</th>
                        <th className="p-2.5 text-end">مجموع سطر</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {/* ۱. نوار پی‌وی‌سی */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Scissors className="size-3.5 text-emerald-600" />
                            نوار لبه PVC ({edgePvc})
                          </div>
                          <span className="text-xs text-muted-foreground">ضخامت ۲ میل مقاومت بالا</span>
                        </td>
                        <td className="p-2.5 text-center">
                          {catalogRate("edgeTapeUnitPrice", "متر")}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              type="number"
                              value={effectivePvcMeters}
                              onChange={(e) => setEdgeTapeCustomMeters(Number(e.target.value) || 0)}
                              className="h-10 w-24 text-center font-mono text-xs"
                            />
                            <span className="text-xs text-muted-foreground">متر</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="10000"
                            min="0" placeholder="تعیین نشده" value={orderRates["edgeTapeUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("edgeTapeUnitPrice", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-emerald-600">
                          {money(edgeTapeTotal)}
                        </td>
                      </tr>

                      {/* ۲. ورق بدنه MDF */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Package className="size-3.5 text-primary" />
                            ورق بدنه یونیت‌ها ({bodyMaterial})
                          </div>
                          <span className="text-xs text-muted-foreground">ابعاد استاندارد ۲۸۰ × ۱۲۲</span>
                        </td>
                        <td className="p-2.5 text-center">
                          {catalogRate("bodySheetUnitPrice", "ورق")}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              type="number"
                              value={effectiveBodySheets}
                              onChange={(e) => setBodySheetsCustomCount(Number(e.target.value) || 0)}
                              className="h-10 w-24 text-center font-mono text-xs"
                            />
                            <span className="text-xs text-muted-foreground">ورق</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="500000"
                            min="0" placeholder="تعیین نشده" value={orderRates["bodySheetUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("bodySheetUnitPrice", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(bodySheetsTotal)}
                        </td>
                      </tr>

                      {/* ۳. ورق نما و درب‌ها */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Layers className="size-3.5 text-indigo-600" />
                            ورق درب و نما ({doorMaterial})
                          </div>
                          <span className="text-xs text-muted-foreground">سوپرمات یا های‌گلاس</span>
                        </td>
                        <td className="p-2.5 text-center">
                          {catalogRate("doorSheetUnitPrice", "ورق")}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              type="number"
                              value={effectiveDoorSheets}
                              onChange={(e) => setDoorSheetsCustomCount(Number(e.target.value) || 0)}
                              className="h-10 w-24 text-center font-mono text-xs"
                            />
                            <span className="text-xs text-muted-foreground">ورق</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="500000"
                            min="0" placeholder="تعیین نشده" value={orderRates["doorSheetUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("doorSheetUnitPrice", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(doorSheetsTotal)}
                        </td>
                      </tr>

                      {/* ۴. یراق‌آلات و لولاها (در حالت «بدون لولا و یراق‌آلات» کاملاً مخفی) */}
                      {hardwareScope !== "NONE" && (
                        <tr className="hover:bg-muted/20 transition-colors">
                          <td className="p-2.5">
                            <div className="font-bold text-foreground flex items-center gap-1.5">
                              <Wrench className="size-3.5 text-amber-600" />
                              لولا و مکانیزم ({hardwareBrand})
                            </div>
                            <span className="text-xs text-muted-foreground">آرام‌بند هیدرولیک</span>
                          </td>
                          <td className="p-2.5 text-center">
                            {catalogRate("hingeUnitPrice", "عدد")}
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <Input
                                type="number"
                                value={effectiveHingesCount}
                                onChange={(e) => setHingesCustomCount(Number(e.target.value) || 0)}
                                className="h-10 w-24 text-center font-mono text-xs"
                              />
                              <span className="text-xs text-muted-foreground">عدد</span>
                            </div>
                          </td>
                          <td className="p-2.5 text-center">
                            <Input
                              type="number"
                              step="50000"
                              min="0" placeholder="تعیین نشده" value={orderRates["hingeUnitPrice"]?.amount ?? ""}
                              onChange={e => enterRate("hingeUnitPrice", e.target.value)}
                              className="h-10 w-32 text-center font-mono text-xs font-bold"
                            />
                          </td>
                          <td className="p-2.5 text-end font-mono font-bold text-foreground">
                            {money(hingesTotal)}
                          </td>
                        </tr>
                      )}

                      {/* ۵. صفحه رویه کابینت (فقط برای کابینت) */}
                      {hasCabinet && (
                        <tr className="hover:bg-muted/20 transition-colors">
                          <td className="p-2.5">
                            <div className="font-bold text-foreground flex items-center gap-1.5">
                              <LayoutGrid className="size-3.5 text-purple-600" />
                              صفحه رویه ({countertopType})
                            </div>
                            <span className="text-xs text-muted-foreground">ضخامت ۵ سانتی‌متر دوبل</span>
                          </td>
                          <td className="p-2.5 text-center">
                            {catalogRate("countertopUnitPrice", "متر")}
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <Input
                                type="number"
                                step="0.5"
                                value={effectiveCountertopMeters}
                                onChange={(e) => setCountertopCustomMeters(Number(e.target.value) || 0)}
                                className="h-10 w-24 text-center font-mono text-xs"
                              />
                              <span className="text-xs text-muted-foreground">متر</span>
                            </div>
                          </td>
                          <td className="p-2.5 text-center">
                            <Input
                              type="number"
                              step="500000"
                              min="0" placeholder="تعیین نشده" value={orderRates["countertopUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("countertopUnitPrice", e.target.value)}
                              className="h-10 w-32 text-center font-mono text-xs font-bold"
                            />
                          </td>
                          <td className="p-2.5 text-end font-mono font-bold text-foreground">
                            {money(countertopTotal)}
                          </td>
                        </tr>
                      )}

                      {/* ۶. اجرت کارگاهی ساخت */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Factory className="size-3.5 text-blue-600" />
                            اجرت ساخت و برش کارگاهی
                          </div>
                          <span className="text-xs text-muted-foreground">برش پانل، پی‌وی‌سی، سوراخ‌کاری و مونتاژ</span>
                        </td>
                        <td className="p-2.5 text-center">
                          <span className="text-xs bg-muted px-2 py-0.5 rounded font-mono">{totalMeters > 0 ? "نرخ هر متر" : "مبلغ کل پروژه"}</span>
                        </td>
                        <td className="p-2.5 text-center font-mono font-semibold">
                          {totalMeters > 0 ? `${toFa(totalMeters)} متر` : "۱ پروژه"}
                        </td>
                        <td className="p-2.5 text-center">
                          <label htmlFor="order-workshop-labor" className="block text-xs">{unitLabel()}</label>
                          <MoneyInput id="order-workshop-labor" aria-label={`اجرت ساخت و برش (${unitLabel()})`} selectOnFocus placeholder="مبلغ اجرت" value={laborPriceRate}
                            onChange={value => enterRate(laborRateKey, String(value))}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(rawLaborTotal)}
                        </td>
                      </tr>

                      {/* ۷. هزینه حمل و نصب */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Truck className="size-3.5 text-orange-600" />
                            هزینه لجستیک و نصب در محل
                          </div>
                          <span className="text-xs text-muted-foreground">اکیپ تخصصی و وانت مسقف</span>
                        </td>
                        <td className="p-2.5 text-center">
                          <span className="text-xs bg-muted px-2 py-0.5 rounded font-mono">هزینه ثابت</span>
                        </td>
                        <td className="p-2.5 text-center font-mono font-semibold">۱ پروژه</td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="500000"
                            min="0" placeholder="تعیین نشده" value={orderRates["installationFee"]?.amount ?? ""}
                            onChange={e => enterRate("installationFee", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(installationFee)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="p-4 rounded-xl border border-dashed bg-muted/20 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold block mb-1">نوع تخفیف:</label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={discountType === "PERCENT" ? "default" : "outline"}
                        onClick={() => setDiscountType("PERCENT")}
                        className="h-8 text-xs flex-1"
                      >
                        درصدی (٪)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={discountType === "FIXED" ? "default" : "outline"}
                        onClick={() => setDiscountType("FIXED")}
                        className="h-8 text-xs flex-1"
                      >
                        مبلغ ثابت
                      </Button>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold block mb-1">
                      {discountType === "PERCENT" ? "درصد تخفیف:" : "مبلغ تخفیف (ریال):"}
                    </label>
                    {discountType === "PERCENT" ? (
                      <Input
                        type="number"
                        min="0"
                        max="50"
                        value={discountPercent}
                        onChange={(e) => setDiscountPercent(Number(e.target.value) || 0)}
                        className="h-8 text-xs font-mono font-bold text-center"
                      />
                    ) : (
                      <Input
                        type="number"
                        step="1000000"
                        value={discountFixedAmount}
                        onChange={(e) => setDiscountFixedAmount(Number(e.target.value) || 0)}
                        className="h-8 text-xs font-mono font-bold text-center"
                      />
                    )}
                  </div>

                  <div>
                    <label className="font-bold block mb-1">بیعانهٔ پیشنهادی (درصد):</label>
                    <Input
                      type="number"
                      min="10"
                      max="100"
                      step="5"
                      value={depositPercent}
                      onChange={(e) => setDepositPercent(Number(e.target.value) || 0)}
                      className="h-8 text-xs font-mono font-bold text-center"
                    />
                  </div>
                </div>
              </div>

              {/* کارت پیش‌نمایش و چاپ سند رسمی A4 */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card p-5 rounded-2xl border border-border/80 shadow-xs">
                <div>
                  <h4 className="text-xs font-black text-foreground flex items-center gap-2">
                    <Printer className="size-4 text-primary" />
                    پیش‌نمایش سند رسمی چاپی (A4)
                  </h4>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    مشاهده فرمت نهایی {documentMode === "PROFORMA" ? "پیش‌فاکتور / خلاصه سفارش در انتظار" : "فاکتور قطعی"} با اقلام محاسبه‌شده و مسیر ساخت
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!pricesComplete}
                    onClick={() => setShowOfficialInvoiceDialog(true)}
                    className="gap-2 text-xs font-black border-primary/40 text-primary hover:bg-primary/10 shadow-xs"
                  >
                    <FileText className="size-4" />
                    مشاهده و چاپ سند رسمی A4
                  </Button>
                  {createdOrderSummary?.id && (
                    <Button asChild type="button" variant="secondary" size="sm" className="gap-1.5 text-xs font-bold">
                      <a href={`/admin/print/pending-order/${encodeURIComponent(createdOrderSummary.id)}?size=a4`} target="_blank" rel="noreferrer">
                        <ExternalLink className="size-3.5" />
                        <span>چاپ خلاصه سفارش در انتظار</span>
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ═════════════════════════ جزئیات اختیاری زمان‌بندی و پیامک ═════════════════════════ */}
          {currentStep === 3 && canPriceOrder && (
            <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
              <details className="rounded-xl border bg-card p-4 space-y-4"><summary className="cursor-pointer font-semibold">تنظیمات تحویل، زمان‌بندی و پیامک</summary>
              <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
                {/* ردیف زمان‌بندی و اولویت صف تولید */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-foreground block mb-1.5">موعد تحویل و نصب نهایی (شمسی):</label>
                    <JalaliDateInput value={dueDate} onChange={(val) => setDueDate(val || "")} />
                  </div>

                  <div>
                    <label className="font-bold text-foreground block mb-1">اولویت صف خط تولید:</label>
                    <select
                      value={orderPriority}
                      onChange={(e) => setOrderPriority(Number(e.target.value))}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 font-bold"
                    >
                      <option value={1}>عادی (استاندارد کارخانه)</option>
                      <option value={2}>فوری (اولویت بالا)</option>
                      <option value={3}>بسیار فوری / اضطراری VIP</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-foreground block mb-1">
                    دستورالعمل‌های ویژه تولید، بسته‌بندی و تحویل:
                  </label>
                  <Textarea
                    rows={2}
                    placeholder="نکات رگلاژ، محافظت از لبه‌ها، جهت رگه‌های چوب، نحوه ورود به ساختمان..."
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    className="text-xs resize-none"
                  />
                </div>
              </div>

              {/* کارت فعال‌سازی پیامک رهگیری به کارفرما همراه با پیش‌نمایش زنده */}
              <div className="rounded-2xl border-2 border-primary/40 bg-card p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <Smartphone className="size-5 text-primary" />
                    <span className="font-black text-sm text-foreground">
                      ارسال خودکار پیامک اطلاع‌رسانی و لینک رهگیری زنده به کارفرما
                    </span>
                  </div>
                  <label className="flex items-center gap-2.5 cursor-pointer font-bold text-xs bg-primary/10 px-3 py-1.5 rounded-xl border border-primary/20">
                    <Switch
                      checked={sendSmsTracking}
                      onCheckedChange={setSendSmsTracking}
                    />
                    <span>ارسال پیامک فعال باشد</span>
                  </label>
                </div>

                {sendSmsTracking ? (
                  <div className="p-4 rounded-xl bg-muted/40 border border-border/80 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Send className="size-3.5 text-primary" />
                        پیش‌نمایش پیامک ارسالی به شماره {customerPhone || "شماره مشتری"}:
                      </span>
                      <span className="font-mono text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded">
                        قالب سامانه پیامکی کاردو
                      </span>
                    </div>

                    <div className="p-3 bg-background rounded-lg border font-mono text-xs leading-relaxed text-foreground select-text" dir="rtl">
                      کارفرمای گرامی جناب آقای/خانم {customerName || "مشتری"}
                      <br />
                      {documentMode === "PROFORMA" ? "پیش‌فاکتور استعلامی" : "سفارش قطعی"} شما با کد <strong>{createdOrderSummary?.code || "کد پس از ثبت تعیین می‌شود"}</strong> در سیستم صنایع چوب کاردو ثبت گردید.
                      <br />
                      جهت مشاهده پیشرفت لحظه‌ای ایستگاه‌ها، تصاویر قطعات و بارکدها:
                      <br />
                      <span className="text-primary underline">
                        {createdOrderSummary?.trackingToken
                          ? `https://kardo.ir/track/${createdOrderSummary.trackingToken}`
                          : "لینک رهگیری پس از ثبت صادر می‌شود"}
                      </span>
                      <br />
                      کاردو OS — خط تولید هوشمند صنایع چوب
                    </div>
                  </div>
                ) : (
                  <div className="p-3 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl">
                    ارسال خودکار پیامک برای این سفارش غیرفعال شده است.
                  </div>
                )}

              </div>
              </details>
                {/* پیش‌نمایش مرحله بعدی بر مبنای نوع سند و وضعیت فنی */}
                <div className="pt-2">
                  {technicalReadinessStatus === "PRELIMINARY_ESTIMATE" ? (
                    <ContextualNotice
                      variant="warning"
                      title="برآورد اولیه در انتظار تأیید ابعاد"
                      reason="پیش از شروع تولید، ابعاد و مشخصات قطعات باید در پرونده سفارش تکمیل و تأیید شوند."
                    />
                  ) : documentMode === "PROFORMA" ? (
                    <ContextualNotice
                      variant="info"
                      title="مرحلهٔ بعدی پس از ثبت: چاپ و ارسال پیش‌فاکتور به مشتری"
                      reason="پیش‌فاکتور استعلام قیمت صادر می‌شود و متریال قفل نمی‌گردد. لینک رهگیری زنده برای مشتری پیامک شده و پس از تأیید و پرداخت بیعانه، تبدیل به سفارش قطعی ساخت خواهد شد."
                    />
                  ) : (
                    <ContextualNotice
                      variant="warning"
                      title="مرحلهٔ بعدی پس از ثبت: دریافت بیعانه یا تأیید اعتباری مدیر (ORD-02)"
                      reason="فاکتور قطعی صادر می‌شود اما ورود به خط تولید و صف ایستگاه‌ها مستلزم ثبت سند بیعانه در خزانه‌داری یا تأیید مجوز اعتباری مدیر کارگاه خواهد بود."
                    />
                  )}
                </div>
            </div>
          )}
        {currentStep === 3 && (
        <section className={cn("mx-auto w-full rounded-2xl border bg-card p-5 space-y-4 shadow-xs", !canPriceOrder ? "max-w-3xl" : "max-w-5xl")}>
          <h3 className="text-sm font-black">خلاصه سفارش</h3>
          {/* کارت نمادین نوع سند */}
          <div
            className={cn(
              "p-4 rounded-2xl border space-y-2 text-xs",
              documentMode === "PROFORMA"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
                : "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold flex items-center gap-1.5">
                {documentMode === "PROFORMA" ? <FileText className="size-4" /> : <FileCheck2 className="size-4" />}
                {documentMode === "PROFORMA" ? "پیش‌فاکتور استعلامی" : "فاکتور قطعی ساخت"}
              </span>
              <span className="font-mono text-[11px] font-bold">{faDate(new Date().toISOString())}</span>
            </div>
            <p className="text-[11px] opacity-90 leading-relaxed">
              {documentMode === "PROFORMA"
                ? `این برآورد تا ${toFa(validityDays)} روز کاری معتبر است و برای مشتری ارسال می‌شود.`
                : "شروع تولید پس از تأیید فنی و دریافت وجه یا مجوز اعتباری انجام می‌شود."}
            </p>
            {canPriceOrder && (
              <div className="flex flex-wrap gap-2 mt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!pricesComplete}
                  onClick={() => setShowOfficialInvoiceDialog(true)}
                  className="flex-1 text-xs font-bold gap-2 bg-background/80 hover:bg-background border border-current/20 shadow-xs"
                >
                  <Printer className="size-3.5 text-primary" />
                  <span>مشاهده و چاپ سند رسمی A4</span>
                </Button>
                {createdOrderSummary?.id && (
                  <Button asChild type="button" variant="outline" size="sm" className="text-xs font-bold gap-1.5 bg-background/80">
                    <a href={`/admin/print/pending-order/${encodeURIComponent(createdOrderSummary.id)}?size=a4`} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-3.5" />
                      <span>چاپ خلاصه سفارش در انتظار</span>
                    </a>
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* اطلاعات طرفین قرارداد و پروژه */}
          <div className="rounded-2xl border bg-card p-4 space-y-2.5 text-xs shadow-xs">
            <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider block">
              طرفین قرارداد و پروژه
            </span>

            {/* سطر صریح طرف قرارداد و بدهکار مالی */}
            <div className="p-2.5 rounded-xl bg-muted/40 border space-y-1">
              <span className="text-[10px] text-muted-foreground block font-bold">
                طرف قرارداد و بدهکار مالی:
              </span>
              <div className="font-black text-xs text-foreground flex items-center gap-1.5">
                <UserCheck className="size-3.5 text-emerald-600 shrink-0" />
                <span>
                  {projectOrigin === "COLLABORATOR_REFERRAL"
                    ? (referrerName ? `${referrerName} (همکار معرف)` : "— در انتظار انتخاب همکار —")
                    : (customerName ? `${customerName} (مشتری مستقیم)` : "— در انتظار انتخاب مشتری —")}
                </span>
              </div>
              {projectOrigin === "COLLABORATOR_REFERRAL" && referrerPhone && (
                <div className="text-[10px] font-mono text-muted-foreground ps-5">{referrerPhone}</div>
              )}
            </div>

            {/* سطر صریح مشتری نهایی */}
            <div className="p-2.5 rounded-xl bg-muted/20 border border-dashed space-y-1">
              <span className="text-[10px] text-muted-foreground block font-semibold">
                مشتری نهایی (تحویل و نصب):
              </span>
              <div className="font-bold text-xs text-foreground flex items-center gap-1.5">
                <User className="size-3.5 text-primary shrink-0" />
                <span>{customerName || "— نامشخص —"}</span>
              </div>
              {customerPhone && (
                <div className="text-[10px] font-mono text-muted-foreground ps-5">{customerPhone}</div>
              )}
            </div>

            {/* برچسب تخمینی بودن در صورت انتخاب وضعیت‌های تخمینی */}
            {(technicalReadinessStatus === "NEEDS_MEASUREMENT" || technicalReadinessStatus === "PRELIMINARY_ESTIMATE") && (
              <Badge variant="outline" className="w-full justify-center py-1 border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 font-bold text-[10px]">
                ⚠️ مقادیر و ابعاد تخمینی است
              </Badge>
            )}

            <div className="text-[11px] font-semibold text-primary pt-1 border-t border-border/70">{projectTitle}</div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span>وضعیت لولا و یراق‌آلات:</span>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-bold",
                  hardwareScope === "WORKSHOP"
                    ? "border-primary/40 bg-primary/10 text-foreground"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                )}
              >
                {getHardwareScopeLabel(hardwareScope)}
                {hardwareScope !== "WORKSHOP" ? " · بدون مونتاژ" : ""}
              </Badge>
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>متراژ معادل:</span>
              <strong className="font-mono text-foreground font-bold">
                {!canPriceOrder ? "در انتظار اندازه‌ها" : `${toFa(totalMeters)} متر`}
              </strong>
            </div>
          </div>

          {/* خلاصه مالی زنده */}
          <div className="rounded-2xl border bg-card p-4 space-y-2.5 text-xs shadow-xs">
            <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider block">
              خلاصه ریزمالی لحظه‌ای (تفکیکی)
            </span>
            {currentStep < 3 || !pricesComplete ? (
              <div className="py-6 text-center space-y-2 bg-muted/30 rounded-xl border border-dashed border-border/80 my-1">
                <Calculator className="size-6 text-muted-foreground/60 mx-auto" />
                <div className="font-bold text-foreground text-xs">قیمت پس از تکمیل مشخصات و نرخ اقلام تعیین می‌شود</div>
                <p className="text-[11px] text-muted-foreground px-3 leading-relaxed">
                  مبالغ اقلام، متریال، صرفه‌جویی پرتی و دستمزدها پس از تعیین ابعاد دقیق در گام ۳ محاسبه و نمایش داده خواهند شد.
                </p>
                <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground bg-background">
                  مبالغ در این مرحله مخفی است
                </Badge>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">ورق بدنه و نما:</span>
                  <span className="font-mono">{money(bodySheetsTotal + doorSheetsTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">نوار PVC ({toFa(effectivePvcMeters)}m):</span>
                  <span className="font-mono text-emerald-600 font-bold">{money(edgeTapeTotal)}</span>
                </div>
                {hardwareScope !== "NONE" && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">یراق و لولا ({toFa(effectiveHingesCount)}عدد):</span>
                    <span className="font-mono">{money(hingesTotal)}</span>
                  </div>
                )}
                {hasCabinet && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">صفحه رویه ({toFa(effectiveCountertopMeters)}m):</span>
                    <span className="font-mono">{money(countertopTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">اجرت و ساخت کارگاه:</span>
                  <span className="font-mono">{money(rawLaborTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">حمل و نصب در محل:</span>
                  <span className="font-mono">{money(installationFee)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-rose-600 font-bold">
                    <span>تخفیف اعمال‌شده:</span>
                    <span className="font-mono">-{money(discountAmount)}</span>
                  </div>
                )}
                <div className="border-t border-dashed pt-2 flex justify-between font-black text-foreground">
                  <span>جمع کل فاکتور:</span>
                  <span className="font-mono text-primary text-sm">{money(finalTotal)}</span>
                </div>
                <div className="flex justify-between bg-primary/5 p-2 rounded-lg font-bold text-primary">
                  <span>بیعانه مقرر ({toFa(depositPercent)}٪):</span>
                  <span className="font-mono">{money(depositAmount)}</span>
                </div>
              </>
            )}
          </div>

          <div className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
            {canPriceOrder ? "بررسی موجودی مواد اولیه از بخش استعلام انبار گام دوم قابل کنترل است." : "بررسی موجودی پس از تعیین قطعات انجام می‌شود."}
          </div>
        </section>
        )}
        </main>
      </div>

      {/* ───────────────────────── نوار پایینی ثابت ───────────────────────── */}
      <footer className="shrink-0 border-t border-[var(--separator-strong)] bg-card/95 backdrop-blur-md px-4 sm:px-6 py-3.5 shadow-[0_-6px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.28)] flex flex-col-reverse sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="wizard-save-draft-btn"
            disabled={isSavingDraft}
            onClick={() => void handleSaveDraft()}
            className="h-9 px-3.5 rounded-[10px] text-xs font-semibold gap-1.5 border-[#007aff]/35 text-[#005ecb] hover:bg-[#007aff]/10 dark:text-[#64b5ff]"
          >
            {isSavingDraft ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            <span>{activeDraftId ? "بروزرسانی پیش‌نویس" : "ذخیره پیش‌نویس"}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="wizard-save-draft-as-btn"
            disabled={isSavingDraft}
            onClick={() => {
              setCustomDraftTitle(computeSuggestedDraftTitle());
              setIsCustomDraftDialogOpen(true);
            }}
            className="h-9 px-3 rounded-[10px] text-xs font-medium text-muted-foreground hover:text-foreground gap-1.5"
          >
            <FileEdit className="size-3.5" />
            <span>{activeDraftId ? "ذخیره به نام جدید" : "ذخیره با نام دلخواه"}</span>
          </Button>
          {isDirtySinceSave && hasMeaningfulFormInput ? (
            <span
              data-testid="wizard-draft-dirty-status"
              className="hidden md:inline-flex items-center gap-1 rounded-[8px] bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300"
            >
              <span className="size-1.5 rounded-full bg-amber-500" />
              تغییرات ذخیره‌نشده
            </span>
          ) : lastSavedAtIso ? (
            <span
              data-testid="wizard-draft-saved-status"
              className="hidden md:inline-flex items-center gap-1 rounded-[8px] bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
            >
              <Check className="size-3" />
              ذخیره شد ·{" "}
              {new Date(lastSavedAtIso).toLocaleTimeString("fa-IR", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 sm:gap-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            data-testid="wizard-cancel-btn"
            onClick={handleRequestClose}
            className="h-12 sm:h-[52px] min-w-[118px] px-5 rounded-[14px] border border-rose-500/45 bg-rose-500/10 text-[#d70015] hover:bg-rose-500/20 hover:border-rose-500/65 dark:text-rose-300 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-sm font-semibold gap-2 shadow-xs"
          >
            <X className="size-5" />
            <span>انصراف</span>
          </Button>

          {currentStep > 1 && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              data-testid="wizard-prev-step-btn"
              onClick={() => handleRequestPrevStep()}
              className="h-12 sm:h-[52px] min-w-[172px] px-5 rounded-[14px] border border-[var(--separator-strong)] bg-secondary/90 text-foreground hover:bg-secondary text-sm font-semibold gap-2 shadow-xs"
            >
              <ChevronRight className="size-5" />
              <span>بازگشت به مرحله قبل</span>
            </Button>
          )}

          {currentStep < WIZARD_STEPS.length ? (
            <Button
              type="button"
              size="lg"
              data-testid="wizard-next-step-btn"
              onClick={handleRequestNextStep}
              className="h-12 sm:h-[52px] flex-1 sm:flex-initial min-w-[196px] sm:min-w-[224px] px-7 rounded-[14px] bg-[#007aff] hover:bg-[#0066d6] text-white text-[15px] font-bold gap-2.5 shadow-[0_6px_18px_rgba(0,122,255,0.32)] ring-2 ring-[#007aff]/20"
            >
              <span>ادامه</span>
              <ChevronLeft className="size-5 stroke-[2.5]" />
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              data-testid="wizard-submit-order-btn"
              disabled={createOrderMutation.isPending || isCompilingStudioDraft}
              onClick={handleRequestFinalSubmit}
              className="h-12 sm:h-[52px] flex-1 sm:flex-initial min-w-[232px] sm:min-w-[264px] px-7 rounded-[14px] bg-emerald-600 hover:bg-emerald-700 text-white text-[15px] font-bold gap-2.5 shadow-[0_6px_18px_rgba(5,150,105,0.32)] ring-2 ring-emerald-500/20"
            >
              <CheckCircle2 className="size-5 stroke-[2.25]" />
              <span>
                {createOrderMutation.isPending || isCompilingStudioDraft
                  ? "در حال ثبت سفارش..."
                  : !canPriceOrder
                  ? "ثبت درخواست و پیگیری اندازه‌گیری"
                  : documentMode === "PROFORMA"
                  ? "ثبت و صدور پیش‌فاکتور رسمی"
                  : "ثبت سفارش و پیگیری مجوز تولید"}
              </span>
            </Button>
          )}
        </div>
      </footer>

      {/* ───────────────────────── دیالوگ تایید هشدارهای مهندسی DFM استودیو ───────────────────────── */}
      <Dialog open={dfmWarningAckDialogOpen} onOpenChange={setDfmWarningAckDialogOpen}>
        <DialogContent
          data-testid="dfm-warning-ack-dialog"
          className="w-[92vw] max-w-lg rounded-[16px]"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle className="text-[15px] font-bold flex items-center gap-2 text-amber-600">
              <ShieldAlert className="size-4" />
              <span>تأیید هشدارهای مهندسی پیش از ثبت سفارش</span>
            </DialogTitle>
            <DialogDescription className="text-[12px] leading-relaxed">
              سفارش دارای {toFa(dfmWarningIssues.length)} هشدار مهندسی است. جزئیات و راه اصلاح را در ادامه ببینید؛ اگر مقادیر فعلی مورد تأیید است می‌توانید سفارش را ثبت کنید یا به مرحله ۲ (استودیو درب و نما) برگردید و آن را اصلاح نمایید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <ul className="max-h-64 overflow-y-auto space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
              {dfmWarningIssues.map((iss, idx) => {
                const fa = formatDfmIssueFa(iss);
                return (
                  <li
                    key={`${iss.code}-${idx}`}
                    data-testid={`dfm-warning-item-${iss.code}`}
                    className="space-y-1.5 rounded-lg border border-amber-500/20 bg-background/80 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-amber-800 dark:text-amber-300">
                        {fa.titleFa}
                      </span>
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                        {fa.severityFa}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-foreground/90">
                      {fa.detailFa}
                    </p>
                    <div className="rounded-md border border-sky-500/25 bg-sky-500/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-sky-900 dark:text-sky-200">
                      <span className="font-bold">راه اصلاح: </span>
                      <span>{fa.fixFa}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="space-y-1.5">
              <label htmlFor="dfm-warning-ack-note" className="text-xs font-semibold text-foreground">
                توضیحات تأیید مهندسی (اختیاری)
              </label>
              <Textarea
                id="dfm-warning-ack-note"
                value={dfmWarningAckNote}
                onChange={(e) => setDfmWarningAckNote(e.target.value)}
                placeholder="مثلاً: مقادیر پیش‌فرض کارگاه با هماهنگی استادکار مورد تایید است"
                rows={2}
                className="text-xs rounded-[10px]"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              size="sm"
              data-testid="dfm-warning-ack-confirm"
              disabled={createOrderMutation.isPending || isCompilingStudioDraft}
              onClick={() => {
                setDfmWarningAckDialogOpen(false);
                void handleFinalSubmit({
                  acknowledgeDfmWarnings: true,
                  warningAcknowledgmentNote: dfmWarningAckNote.trim() || "تأیید شده در ویزارد سفارش",
                });
              }}
              className="h-9 rounded-[10px] bg-amber-600 hover:bg-amber-700 px-4 text-xs font-bold text-white"
            >
              تأیید هشدارها و ادامه ثبت سفارش
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDfmWarningAckDialogOpen(false);
                setCurrentStep(2);
              }}
              className="h-9 rounded-[10px] text-xs"
            >
              بازگشت به استودیو برای اصلاح
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDfmWarningAckDialogOpen(false)}
              className="h-9 rounded-[10px] text-xs"
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───────────────────────── دیالوگ مدیریت پیش‌نویس‌ها ───────────────────────── */}
      <OrderDraftsDialog
        open={isDraftsDialogOpen}
        onOpenChange={setIsDraftsDialogOpen}
        mode="wizard"
        drafts={serverDrafts}
        localEmergencyDraft={localEmergencyDraft}
        isLoading={draftsQuery.isLoading}
        currentUserId={currentUser?.id}
        currentUserName={currentUser?.fullName || currentUser?.username}
        activeDraftId={activeDraftId}
        pendingResumeId={pendingResumeDraftId}
        pendingDeleteId={pendingDeleteDraftId}
        pendingDuplicateId={pendingDuplicateDraftId}
        pendingMetaId={pendingMetaDraftId}
        isBulkDeleting={isBulkDeletingDrafts}
        undoState={
          undoDraftState
            ? { label: undoDraftState.label, onUndo: handleUndoDraftDelete }
            : null
        }
        onDismissUndo={() => setUndoDraftState(null)}
        onResumeServerDraft={(draft) => void handleResumeServerDraft(draft)}
        onResumeLocalDraft={handleResumeLocalDraft}
        onDeleteServerDraft={(draft) => void handleDeleteServerDraft(draft)}
        onDeleteLocalDraft={handleDeleteLocalDraft}
        onUpdateDraftMeta={draftApi.updateMeta ? handleUpdateDraftMeta : undefined}
        onDuplicateDraft={draftApi.duplicate ? handleDuplicateDraft : undefined}
        onBulkDeleteDrafts={draftApi.bulkDelete ? handleBulkDeleteDrafts : undefined}
        onStartFreshOrder={activeDraftId || hasMeaningfulFormInput ? handleStartFreshFromDrafts : undefined}
      />

      {/* ───────────────────────── دیالوگ ذخیره پیش‌نویس با نام دلخواه و یادداشت پیگیری ───────────────────────── */}
      <Dialog open={isCustomDraftDialogOpen} onOpenChange={setIsCustomDraftDialogOpen}>
        <DialogContent className="w-[92vw] max-w-md rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-bold">
              {activeDraftId ? "ذخیره پیش‌نویس به نام جدید" : "ذخیره پیش‌نویس با نام دلخواه"}
            </DialogTitle>
            <DialogDescription className="text-[12px]">
              در هر مرحله و با هر مقدار اطلاعات می‌توانید این فرم را به عنوان پیش‌نویس جداگانه ذخیره کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <label htmlFor="wizard-custom-draft-title" className="text-xs font-semibold text-foreground">
                عنوان پیش‌نویس
              </label>
              <Input
                id="wizard-custom-draft-title"
                value={customDraftTitle}
                onChange={(e) => setCustomDraftTitle(e.target.value)}
                placeholder="مثلاً: کابینت آشپزخانه آقای احمدی"
                className="h-10 rounded-[10px] text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="wizard-custom-draft-note" className="text-xs font-semibold text-foreground">
                یادداشت پیگیری / پیام برای همکار (اختیاری)
              </label>
              <Input
                id="wizard-custom-draft-note"
                value={draftHandoverNote}
                onChange={(e) => setDraftHandoverNote(e.target.value)}
                placeholder="مثلاً: منتظر تایید رنگ روکش از طرف مشتری"
                className="h-10 rounded-[10px] text-xs"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              size="sm"
              disabled={isSavingDraft}
              onClick={() =>
                void handleSaveDraft({
                  customTitle: customDraftTitle,
                  handoverNote: draftHandoverNote,
                  forceNew: true,
                })
              }
              className="h-9 rounded-[10px] bg-[#007aff] px-4 text-xs font-bold text-white hover:bg-[#0066d6]"
            >
              {isSavingDraft ? <Loader2 className="size-3.5 animate-spin ml-1.5" /> : null}
              ذخیره پیش‌نویس جدید
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsCustomDraftDialogOpen(false)}
              className="h-9 rounded-[10px] text-xs"
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───────────────────────── دیالوگ تأیید ادامه، بازگشت به مرحله قبل و انصراف ───────────────────────── */}
      <Dialog
        open={navConfirmDialog !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setNavConfirmDialog(null);
        }}
      >
        <DialogContent
          data-testid="wizard-nav-confirm-dialog"
          data-nav-action={navConfirmDialog?.action ?? ""}
          className={cn(
            "w-[94vw] rounded-[18px] p-6",
            hasActiveStudioRows &&
              doorFacadeStudioDraft &&
              studioCompiledPlan &&
              (navConfirmDialog?.action === "submit" ||
                (navConfirmDialog?.action === "next" && navConfirmDialog.fromStep === 2))
              ? "max-h-[90vh] max-w-4xl overflow-y-auto"
              : "max-w-md",
          )}
          dir="rtl"
        >
          {(() => {
            if (!navConfirmDialog) return null;
            const fromMeta = WIZARD_STEPS.find((s) => s.id === navConfirmDialog.fromStep) ?? WIZARD_STEPS[0]!;
            const toMeta =
              "toStep" in navConfirmDialog
                ? WIZARD_STEPS.find((s) => s.id === navConfirmDialog.toStep) ?? WIZARD_STEPS[0]!
                : null;
            const hasUnsavedChanges =
              navConfirmDialog.action === "cancel" && isDirtySinceSave && hasMeaningfulFormInput;

            if (navConfirmDialog.action === "next" && toMeta) {
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="text-[16px] font-bold flex items-center gap-2.5 text-foreground">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-[#007aff]/12 text-[#007aff]">
                        <ArrowLeft className="size-5" />
                      </span>
                      <span>رفتن به مرحله {toFa(toMeta.id)} ({toMeta.title})؟</span>
                    </DialogTitle>
                    <DialogDescription className="text-[13px] leading-relaxed pt-1">
                      آیا مطمئن هستید که اطلاعات مرحله {toFa(fromMeta.id)} ({fromMeta.title}) کامل است و می‌خواهید به مرحله {toFa(toMeta.id)} ({toMeta.title}) بروید، یا در همین مرحله بمانید؟
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--separator)] bg-muted/40 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-muted-foreground">
                      مرحله {toFa(fromMeta.id)}: {fromMeta.title}
                    </span>
                    <ArrowLeft className="size-4 text-[#007aff] shrink-0" />
                    <span className="font-bold text-[#005ecb] dark:text-[#64b5ff]">
                      مرحله {toFa(toMeta.id)}: {toMeta.title}
                    </span>
                  </div>
                  {fromMeta.id === 2 && hasActiveStudioRows && doorFacadeStudioDraft && studioCompiledPlan && (
                    <StudioOrderSummaryTable
                      draft={doorFacadeStudioDraft}
                      compiledPlan={studioCompiledPlan}
                      displayUnit="mm"
                      projectTitle={projectTitle.trim() || undefined}
                      customerName={customerName.trim() || undefined}
                      compact
                    />
                  )}
                  <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-start gap-2.5 pt-2">
                    <Button
                      type="button"
                      size="lg"
                      data-testid="wizard-confirm-proceed-btn"
                      onClick={() => {
                        setNavConfirmDialog(null);
                        handleNextStep();
                      }}
                      className="h-11 rounded-[12px] bg-[#007aff] hover:bg-[#0066d6] px-5 text-[13.5px] font-bold text-white gap-1.5"
                    >
                      <span>بله، برو به مرحله بعد</span>
                      <ChevronLeft className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      data-testid="wizard-confirm-stay-btn"
                      onClick={() => setNavConfirmDialog(null)}
                      className="h-11 rounded-[12px] border-[var(--separator-strong)] px-4 text-[13.5px] font-semibold"
                    >
                      ماندن در همین مرحله
                    </Button>
                  </DialogFooter>
                </>
              );
            }

            if (navConfirmDialog.action === "submit") {
              const submitTitle = !canPriceOrder
                ? "تأیید ثبت درخواست اندازه‌گیری"
                : documentMode === "PROFORMA"
                  ? "تأیید ثبت و صدور پیش‌فاکتور رسمی"
                  : "تأیید ثبت نهایی سفارش";
              const submitActionLabel = !canPriceOrder
                ? "بله، ثبت درخواست"
                : documentMode === "PROFORMA"
                  ? "بله، صدور پیش‌فاکتور"
                  : "بله، ثبت نهایی سفارش";
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="text-[16px] font-bold flex items-center gap-2.5 text-foreground">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-emerald-500/14 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-5" />
                      </span>
                      <span>{submitTitle}</span>
                    </DialogTitle>
                    <DialogDescription className="text-[13px] leading-relaxed pt-1">
                      آیا مطمئن هستید که تمام مشخصات و مبلغ سفارش بررسی شده و می‌خواهید آن را ثبت کنید، یا در همین مرحله بمانید؟
                    </DialogDescription>
                  </DialogHeader>
                  <div className="rounded-[12px] border border-[var(--separator)] bg-muted/40 px-3.5 py-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">مشتری نهایی:</span>
                      <span className="font-semibold text-foreground">{customerName.trim() || "—"}</span>
                    </div>
                    {projectTitle.trim() ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">عنوان پروژه:</span>
                        <span className="font-semibold text-foreground truncate max-w-[220px]">{projectTitle.trim()}</span>
                      </div>
                    ) : null}
                    {canPriceOrder ? (
                      <div className="flex items-center justify-between gap-2 border-t border-[var(--separator)] pt-1.5">
                        <span className="text-muted-foreground">جمع کل فاکتور:</span>
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{money(finalTotal)}</span>
                      </div>
                    ) : null}
                  </div>
                  {hasActiveStudioRows && doorFacadeStudioDraft && studioCompiledPlan && (
                    <StudioOrderSummaryTable
                      draft={doorFacadeStudioDraft}
                      compiledPlan={studioCompiledPlan}
                      displayUnit="mm"
                      projectTitle={projectTitle.trim() || undefined}
                      customerName={customerName.trim() || undefined}
                      compact
                    />
                  )}
                  <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-start gap-2.5 pt-2">
                    <Button
                      type="button"
                      size="lg"
                      data-testid="wizard-confirm-proceed-btn"
                      disabled={createOrderMutation.isPending || isCompilingStudioDraft}
                      onClick={() => {
                        setNavConfirmDialog(null);
                        void handleFinalSubmit();
                      }}
                      className="h-11 rounded-[12px] bg-emerald-600 hover:bg-emerald-700 px-5 text-[13.5px] font-bold text-white gap-1.5"
                    >
                      <CheckCircle2 className="size-4" />
                      <span>{submitActionLabel}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      data-testid="wizard-confirm-stay-btn"
                      onClick={() => setNavConfirmDialog(null)}
                      className="h-11 rounded-[12px] border-[var(--separator-strong)] px-4 text-[13.5px] font-semibold"
                    >
                      ماندن در همین مرحله
                    </Button>
                  </DialogFooter>
                </>
              );
            }

            if (navConfirmDialog.action === "prev" && toMeta) {
              const isImmediatePrev = toMeta.id === fromMeta.id - 1;
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="text-[16px] font-bold flex items-center gap-2.5 text-foreground">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-amber-500/14 text-amber-600 dark:text-amber-400">
                        <ArrowRight className="size-5" />
                      </span>
                      <span>بازگشت به مرحله {toFa(toMeta.id)} ({toMeta.title})؟</span>
                    </DialogTitle>
                    <DialogDescription className="text-[13px] leading-relaxed pt-1">
                      آیا مطمئن هستید که می‌خواهید از مرحله {toFa(fromMeta.id)} ({fromMeta.title}) به مرحله {toFa(toMeta.id)} ({toMeta.title}) برگردید، یا در همین مرحله بمانید؟ اطلاعات ثبت‌شده شما حفظ خواهد شد.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--separator)] bg-muted/40 px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-300">
                      مرحله {toFa(toMeta.id)}: {toMeta.title}
                    </span>
                    <ArrowRight className="size-4 text-amber-600 shrink-0" />
                    <span className="font-semibold text-muted-foreground">
                      مرحله {toFa(fromMeta.id)}: {fromMeta.title}
                    </span>
                  </div>
                  <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-start gap-2.5 pt-2">
                    <Button
                      type="button"
                      size="lg"
                      data-testid="wizard-confirm-proceed-btn"
                      onClick={() => {
                        const target = navConfirmDialog.toStep;
                        setNavConfirmDialog(null);
                        handlePrevStep(target);
                      }}
                      className="h-11 rounded-[12px] bg-amber-600 hover:bg-amber-700 px-5 text-[13.5px] font-bold text-white gap-1.5"
                    >
                      <ChevronRight className="size-4" />
                      <span>{isImmediatePrev ? "بله، بازگشت به مرحله قبل" : `بله، بازگشت به مرحله ${toFa(toMeta.id)}`}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      data-testid="wizard-confirm-stay-btn"
                      onClick={() => setNavConfirmDialog(null)}
                      className="h-11 rounded-[12px] border-[var(--separator-strong)] px-4 text-[13.5px] font-semibold"
                    >
                      ماندن در همین مرحله
                    </Button>
                  </DialogFooter>
                </>
              );
            }

            // action === "cancel"
            return (
              <div data-testid={hasUnsavedChanges ? "wizard-unsaved-exit-dialog" : "wizard-cancel-exit-dialog"} className="flex flex-col gap-4">
                <DialogHeader>
                  <DialogTitle className="text-[16px] font-bold flex items-center gap-2.5 text-foreground">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-rose-500/12 text-[#d70015] dark:text-rose-400">
                      <ShieldAlert className="size-5" />
                    </span>
                    <span>
                      {hasUnsavedChanges
                        ? "انصراف از ثبت سفارش (تغییرات ذخیره‌نشده)"
                        : "انصراف از ثبت سفارش؟"}
                    </span>
                  </DialogTitle>
                  <DialogDescription className="text-[13px] leading-relaxed pt-1">
                    {hasUnsavedChanges
                      ? `شما در مرحله ${toFa(fromMeta.id)} (${fromMeta.title}) هستید و تغییرات ذخیره‌نشده در فرم وجود دارد. آیا مطمئن هستید که می‌خواهید انصراف داده و خارج شوید، یا ترجیح می‌دهید در همین مرحله بمانید؟`
                      : `آیا مطمئن هستید که می‌خواهید از فرم ثبت سفارش انصراف داده و خارج شوید، یا در مرحله ${toFa(fromMeta.id)} (${fromMeta.title}) بمانید؟`}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter className="flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-start gap-2.5 pt-2">
                  {hasUnsavedChanges ? (
                    <>
                      <Button
                        type="button"
                        size="lg"
                        data-testid="wizard-confirm-save-exit-btn"
                        disabled={isSavingDraft}
                        onClick={async () => {
                          await handleSaveDraft();
                          setNavConfirmDialog(null);
                          onClose();
                        }}
                        className="h-11 rounded-[12px] bg-[#007aff] px-4 text-[13.5px] font-bold text-white hover:bg-[#0066d6]"
                      >
                        {isSavingDraft ? <Loader2 className="size-4 animate-spin ml-1.5" /> : null}
                        ذخیره در پیش‌نویس و خروج
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        data-testid="wizard-confirm-cancel-exit-btn"
                        onClick={() => {
                          setNavConfirmDialog(null);
                          onClose();
                        }}
                        className="h-11 rounded-[12px] border-rose-500/40 bg-rose-500/10 px-4 text-[13.5px] font-semibold text-[#d70015] hover:bg-rose-500/20 dark:text-rose-300"
                      >
                        خروج بدون ذخیره
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="lg"
                      data-testid="wizard-confirm-cancel-exit-btn"
                      onClick={() => {
                        setNavConfirmDialog(null);
                        onClose();
                      }}
                      className="h-11 rounded-[12px] bg-[#d70015] hover:bg-rose-700 px-5 text-[13.5px] font-bold text-white"
                    >
                      بله، انصراف و خروج
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    data-testid="wizard-confirm-stay-btn"
                    onClick={() => setNavConfirmDialog(null)}
                    className="h-11 rounded-[12px] border-[var(--separator-strong)] px-4 text-[13.5px] font-semibold"
                  >
                    ماندن در همین مرحله
                  </Button>
                </DialogFooter>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ───────────────────────── دیالوگ رسمی چاپی پیش‌فاکتور/فاکتور A4 ───────────────────────── */}
      <OrderOfficialInvoiceDialog
        open={showOfficialInvoiceDialog}
        onClose={() => setShowOfficialInvoiceDialog(false)}
        data={officialInvoiceData}
        shopSettings={shopSettingsQuery.data}
        pendingPrintHref={
          createdOrderSummary?.id
            ? `/admin/print/pending-order/${encodeURIComponent(createdOrderSummary.id)}?size=a4`
            : undefined
        }
      />

      {/* ───────────────────────── دیالوگ پرونده ۳۶۰ درجه مشتری ───────────────────────── */}
      <CustomerDossierDialog
        open={isDossierOpen}
        onClose={() => setIsDossierOpen(false)}
        customerId={dossierCustomerId}
        customer={dossierCustomer}
        onSelectCustomer={handleSelectCustomer}
      />

      {/* ───────────────────────── دیالوگ مرحله بعدی و وضعیت سفارش پس از ثبت (Post-Submit Guidance) ───────────────────────── */}
      {submittedOrderGuidance && createdOrderSummary && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-xs font-sans dir-rtl">
          <div className="w-full max-w-lg bg-card text-foreground rounded-3xl border border-primary/30 shadow-2xl overflow-hidden p-6 space-y-5 animate-in fade-in-50 zoom-in-95 text-right">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-6 text-emerald-600" />
                <h3 className="font-black text-base text-foreground">
                  سفارش با موفقیت در سامانه ثبت شد
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant={submittedOrderGuidance.badgeVariant} className="text-xs font-bold px-2.5 py-0.5">
                  {submittedOrderGuidance.badgeLabel}
                </Badge>
                {submittedOrderGuidance.isQuoteExpired && (
                  <Badge variant="destructive" className="text-xs font-bold px-2 py-0.5">
                    {submittedOrderGuidance.quoteExpiredLabel || "پیش‌فاکتور منقضی"}
                  </Badge>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-muted/30 border space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">شماره پیگیری سفارش:</span>
                  <span className="font-mono font-black text-primary text-sm">{createdOrderSummary.code}</span>
                </div>
                {createdOrderSummary.trackingToken && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">توکن رهگیری آنلاین:</span>
                    <span className="font-mono font-bold text-foreground">{createdOrderSummary.trackingToken}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">کارفرمای سفارش:</span>
                  <span className="font-bold text-foreground">{createdOrderSummary.customerName || customerName}</span>
                </div>
                {Number(createdOrderSummary.salePrice ?? createdOrderSummary.totalCost ?? 0) > 0 && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">مبلغ برآوردی / نهایی:</span>
                    <span className="font-mono font-bold text-foreground">
                      {money(Number(createdOrderSummary.salePrice ?? createdOrderSummary.totalCost ?? 0))} {unitLabel()}
                    </span>
                  </div>
                )}
                {submittedOrderGuidance.stationName && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">ایستگاه اول صف ساخت:</span>
                    <span className="font-bold text-emerald-600">{submittedOrderGuidance.stationName}</span>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 space-y-1">
                <div className="font-black text-xs text-foreground flex items-center gap-1.5">
                  <Sparkles className="size-4 text-primary" />
                  <span>{submittedOrderGuidance.title}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {submittedOrderGuidance.description}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <Button
                asChild
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs h-10 gap-2 cursor-pointer shadow-sm"
              >
                <a href={submittedOrderGuidance.nextActionHref}>
                  <span>{submittedOrderGuidance.nextActionLabel}</span>
                  <ArrowLeft className="size-4" />
                </a>
              </Button>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowOfficialInvoiceDialog(true)}
                  className="text-xs font-bold h-9 gap-1.5"
                >
                  <Printer className="size-3.5" />
                  <span>سند چاپی A4</span>
                </Button>

                {createdOrderSummary?.id && (
                  <Button asChild type="button" variant="outline" className="text-xs font-bold h-9 gap-1.5">
                    <a
                      href={`/admin/print/pending-order/${encodeURIComponent(createdOrderSummary.id)}?size=a4`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileText className="size-3.5" />
                      <span>چاپ سفارش در انتظار</span>
                    </a>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSubmittedOrderGuidance(null);
                    setCreatedOrderSummary(null);
                    onClose();
                  }}
                  className="text-xs text-muted-foreground hover:text-foreground h-9 cursor-pointer"
                >
                  بستن و بازگشت به کارگاه
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
