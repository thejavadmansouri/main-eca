"use client";

import * as React from "react";
import {
  BookOpen,
  Box,
  Calculator,
  DoorClosed,
  Keyboard,
  FileCode,
  FileSpreadsheet,
  Boxes,
  Check,
  CheckCircle2,
  Layers,
  Maximize2,
  Minimize2,
  ShieldAlert,
  Scissors,
  Recycle,
  MapPin,
  Upload,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  canonicalJsonStringify,
  compileStudioDraftIncremental,
  createIncrementalCompileCache,
  type IncrementalCompileCache,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import { DoorFacadeStudio } from "@/components/wood/door-facade-studio/DoorFacadeStudio";
import type { AutosaveStatus } from "@/components/wood/door-facade-studio/ProjectDefaultsBar";
import { StudioErrorBoundary } from "@/components/wood/door-facade-studio/StudioErrorBoundary";
import { StudioInspector } from "@/components/wood/door-facade-studio/StudioInspector";
import { StudioStage2D } from "@/components/wood/door-facade-studio/StudioStage2D";
import { StudioViewer3DLazy } from "@/components/wood/door-facade-studio/StudioViewer3DLazy";
import { useStudioStore } from "@/components/wood/door-facade-studio/studio-store";
import {
  createDefaultStudioDraftForWizard,
  isStudioDraftActive,
  shouldDefaultToDoorFacadeStudio,
  studioPlanToWizardNestingParts,
} from "@/components/wood/door-facade-studio/studio-wizard-adapter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ProductSearchSelect } from "@/components/product-search-select";
import { toast } from "sonner";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Product } from "@/lib/types";

import { useQuery } from "@tanstack/react-query";
import { apiUrl, getProducts } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { uuid } from "@/lib/uuid";
import { matchMaterialToInventoryProduct } from "./material-auto-match";
import type { HardwareScope } from "@/lib/types";
import { QuickEntryGrid, type QuickEntryDraftSnapshot } from "./QuickEntryGrid";
import {
  customPartToRawPart,
  rawPartToCustomPart,
} from "./ParametricDesignBranch";
import { NestingPanel } from "./NestingPanel";
import { DxfImportCard } from "./DxfImportCard";
import { ExcelImportCard } from "./ExcelImportCard";
import type { ColorAssignmentMode } from "@/lib/ral-colors";
import { findStandardColor } from "@/lib/ral-colors";
import type {
  CustomPartItem,
  ProductType,
  TechnicalReadinessStatus,
} from "@/lib/wood-order-types";
import type { CncOperation, DesignPartSnapshot } from "@/lib/design-library/types";
import type { RawPartItem } from "./edge-deduction";
import {
  optimizeMultiMaterial,
  type MultiMaterialNestingResult,
  type NestingOptions,
  type PlacedPart,
  type StockOffcutInput,
} from "./nesting-engine";
import type { SawOptimizerState } from "./SawOptimizerToolbar";
import {
  adaptLockedPlanToNestingResult,
  buildLockedNestingPlan,
  lockedSawStateToSawOptimizerState,
  type LockedNestingPlanV1,
} from "@/lib/locked-nesting-plan";
import {
  getStationShortLabelFa,
  normalizeRoutingStationCode,
  resolvePieceRoute,
  sortStationCodesCanonically,
} from "@/lib/piece-routing";

export const STUDIO_QUICK_CATEGORIES = [
  { id: "full_kitchen", icon: "🍳", label: "آشپزخانه کامل (۵۰۰+)" },
  { id: "base_kitchen", icon: "🗄️", label: "کابینت زمینی و کنج (۵۰۰+)" },
  { id: "wall_hood", icon: "📐", label: "هوایی و هود (۵۰۰+)" },
  { id: "island_table", icon: "🏝️", label: "جزیره و شبه‌جزیره (۵۰۰+)" },
  { id: "coffee_bar", icon: "☕", label: "کافی‌بار و مینی‌بار (۵۰۰+)" },
  { id: "desks_tables", icon: "🖥️", label: "میز کار، مدیریت و ناهارخوری (۵۰۰+)" },
  { id: "tv_console", icon: "📺", label: "میز TV، تی‌وی‌وال و کنسول (۵۰۰+)" },
  { id: "closet_wardrobe", icon: "🚪", label: "کمد دیواری و کلوزت (۵۰۰+)" },
  { id: "vanity_entry", icon: "🚿", label: "روشویی ضدآب و جاکفشی (۵۰۰+)" },
  { id: "commercial_counter", icon: "🏪", label: "کانتر پذیرش و فروشگاهی (۵۰۰+)" },
] as const;

function getStudioStageBadgeClass(code: string): string {
  switch (code) {
    case "SAW":
      return "border-slate-500/35 bg-slate-500/10 text-slate-700 dark:text-slate-200";
    case "VENEER_PRESS":
      return "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300";
    case "EDGE":
      return "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300";
    case "CNC":
    case "DRILL":
    case "MITER":
      return "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300";
    case "GLUE":
    case "VACUUM":
      return "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300";
    case "PAINT":
    case "SANDING":
      return "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300";
    case "GLASS":
      return "border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300";
    case "ASSM":
    case "QC_PACK":
    case "LOAD":
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    default:
      return "border-border bg-muted/60 text-foreground";
  }
}

export type Step2Mode =
  | "question"
  | "door_facade_studio"
  | "studio_3d"
  | "quick_entry"
  | "file_import"
  | "nesting"
  | "parametric_design"
  | "design_library"
  | "dxf_import"
  | "excel_import";

export interface KardoStep2Metrics {
  bodySheets: number;
  doorSheets: number;
  pvcMeters: number;
  hingesCount: number;
  cncOpsCount: number;
  claimedOffcutIds: string[];
}

export interface KardoStep2ServiceLine {
  id?: string;
  code: string;
  title: string;
  unit?: string;
  amount: number;
  quantity: number;
}

export interface KardoStep2HardwareLine {
  code: string;
  title: string;
  unit: string;
  quantity: number;
  unitPriceStored: number;
}

export interface KardoStep2ValidationSummary {
  blockers: number;
  warnings: number;
  issues: Array<{
    id?: string;
    severity: string;
    code: string;
    title: string;
    message: string;
  }>;
}

export interface KardoStep2SyncPayload {
  ready?: boolean;
  validationSummary?: KardoStep2ValidationSummary;
  parts: RawPartItem[];
  customUnits: CustomPartItem[];
  suggestedMetrics?: KardoStep2Metrics;
  serviceLines?: KardoStep2ServiceLine[];
  hardwareLines?: KardoStep2HardwareLine[];
  nestingResult?: MultiMaterialNestingResult | null;
  lockedNestingPlan?: LockedNestingPlanV1 | null;
  studioSnapshot?: Record<string, any> | null;
}

export interface Step2UiDraftState {
  fileImportTab?: "excel" | "dxf";
  pendingStep2Ral?: Step2RalState;
  collaboratorRefNote?: string;
  cutPartsStatus?: Record<string, { isCut: boolean }>;
  studioInitialCategory?: string | null;
  studioOpenLibrary?: boolean;
}

function resolveStudioApiBaseUrl(): string {
  return apiUrl();
}

function isAllowedStudioOrigin(origin: string): boolean {
  if (!origin || origin === "null") return false;
  if (typeof window !== "undefined" && origin === window.location.origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") {
      return true;
    }
    if (typeof window !== "undefined") {
      return host === window.location.hostname.toLowerCase() && parsed.protocol === window.location.protocol;
    }
    return false;
  } catch {
    return false;
  }
}

export function sanitizeStudioCncOps(ops: unknown): CncOperation[] {
  if (!Array.isArray(ops)) return [];
  return ops.map((rawOp, idx) => {
    const op = (rawOp && typeof rawOp === "object" ? rawOp : {}) as Record<string, unknown>;
    const rawDepth = Number(op.depthMm ?? 0);
    const hasDepth = Number.isFinite(rawDepth) && rawDepth > 0;
    const depthMm = hasDepth ? Number(rawDepth.toFixed(2)) : null;
    const rawSourceUpper = String(op.depthSource ?? "").trim().toUpperCase();
    const depthSource = hasDepth
      ? rawSourceUpper === "SOURCE_FILE"
        ? "SOURCE_FILE"
        : rawSourceUpper === "MODEL_FORMULA"
          ? "MODEL_FORMULA"
          : ("SUGGESTED" as unknown as CncOperation["depthSource"])
      : "UNSET";

    return {
      id: String(op.id || `op-${idx + 1}`),
      partKey: String(op.partKey || "part"),
      face: op.face === "BACK" || op.face === "EDGE" ? op.face : "FRONT",
      type:
        op.type === "POCKET" || op.type === "DRILL" || op.type === "PROFILE" || op.type === "ENGRAVE"
          ? op.type
          : "GROOVE",
      label: String(op.label || "عملیات CNC"),
      geometryIds: Array.isArray(op.geometryIds) ? op.geometryIds.map(String) : [],
      ...(Number(op.widthMm) > 0 ? { widthMm: Number(op.widthMm) } : {}),
      depthMm,
      depthSource,
      depthReference:
        op.depthReference === "BACK_FACE" || op.depthReference === "EDGE"
          ? op.depthReference
          : op.face === "BACK"
            ? "BACK_FACE"
            : op.face === "EDGE"
              ? "EDGE"
              : "FRONT_FACE",
      toolFamily: typeof op.toolFamily === "string" ? op.toolFamily : null,
      passes: Number(op.passes) > 0 ? Number(op.passes) : null,
      passDepthMm: Number(op.passDepthMm) > 0 ? Number(op.passDepthMm) : null,
      order: Number(op.order) > 0 ? Number(op.order) : idx + 1,
      prerequisite: Array.isArray(op.prerequisite) ? op.prerequisite.map(String) : [],
      requiresApproval: true,
      approvedBy: undefined,
      approvedAt: undefined,
      approvedVersion: undefined,
      machineProfileId: undefined,
    };
  });
}

export function sanitizeStudioDesignSnapshot(snapshot: unknown): DesignPartSnapshot | undefined {
  if (!snapshot || typeof snapshot !== "object") return undefined;
  const snap = snapshot as DesignPartSnapshot;
  const cncOps = sanitizeStudioCncOps(snap.cncOps);
  const designUpper = String(snap.readiness?.design ?? "").trim().toUpperCase();
  const readinessDesign = designUpper === "BLOCKED" ? "BLOCKED" : "DESIGN_READY";
  const prodUpper = String(snap.readiness?.production ?? "").trim().toUpperCase();
  const readinessProduction =
    prodUpper === "TECH_APPROVED" || prodUpper === "PRODUCTION_READY"
      ? "DESIGN_READY"
      : prodUpper === "BLOCKED"
        ? "BLOCKED"
        : "DESIGN_READY";

  return {
    ...snap,
    cncOps,
    readiness: {
      design: readinessDesign,
      production: readinessProduction,
      issues: Array.isArray(snap.readiness?.issues) ? snap.readiness.issues : [],
    },
  };
}

export { customPartToRawPart, rawPartToCustomPart };

export const DEFAULT_SAW_OPTIMIZER_STATE: SawOptimizerState = {
  kerf: 4,
  trim: 10,
  deductPvc: true,
  rotationMode: "smart",
  searchMode: "balanced",
  firstCutDirection: "auto",
  sawMode: "panel_saw",
  maxStages: undefined,
  minimizeRotation: false,
  goal: "min_waste",
  sheetPrice: 1_000_000,
  cutCostPerCut: 10_000,
  useOffcutsFirst: true,
  exclusionZones: [],
};

export function sawStateToNestingOptions(
  saw: SawOptimizerState,
  availableOffcuts?: StockOffcutInput[],
): NestingOptions {
  return {
    sheetWidth: saw.sheetWidth,
    sheetHeight: saw.sheetHeight,
    kerf: saw.kerf,
    trim: saw.trim,
    deductPvc: saw.deductPvc,
    rotationMode: saw.rotationMode,
    searchMode: saw.searchMode,
    firstCutDirection: saw.firstCutDirection,
    sawMode: saw.sawMode,
    maxStages: saw.maxStages,
    minimizeRotation: saw.minimizeRotation,
    goal: saw.goal,
    sheetPrice: saw.sheetPrice,
    cutCostPerCut: saw.cutCostPerCut,
    useOffcutsFirst: saw.useOffcutsFirst,
    ...(availableOffcuts ? { availableOffcuts } : {}),
    exclusionZones: saw.exclusionZones,
  };
}

export function isNestableCustomPart(part: CustomPartItem): boolean {
  return (
    part.sheetNestable !== false &&
    part.partKind !== "SUB_ASSEMBLY" &&
    part.materialCostExempt !== true &&
    part.partType !== "GLASS" &&
    part.partCategory !== "GLASS" &&
    part.partCategory !== "ACCESSORY" &&
    part.materialCore !== "GLASS" &&
    part.materialCore !== "METAL" &&
    part.materialCore !== "LED"
  );
}

export function isNestableRawPart(part: RawPartItem): boolean {
  const withFlag = part as RawPartItem & {
    sheetNestable?: boolean;
    partType?: string;
    partKind?: string;
    materialCostExempt?: boolean;
  };
  if (
    withFlag.sheetNestable === false ||
    withFlag.partKind === "SUB_ASSEMBLY" ||
    withFlag.materialCostExempt === true ||
    withFlag.partType === "GLASS"
  ) {
    return false;
  }
  const cat = part.designSnapshot?.category;
  const core = part.designSnapshot?.material?.core;
  return (
    cat !== "GLASS" &&
    cat !== "ACCESSORY" &&
    core !== "GLASS" &&
    core !== "METAL" &&
    core !== "LED"
  );
}

interface Step2RalState {
  mode: ColorAssignmentMode;
  ralCode: string;
  ralNameFa: string;
  hex: string;
}

const UNASSIGNED_STEP2_RAL: Step2RalState = {
  mode: "UNASSIGNED",
  ralCode: "",
  ralNameFa: "",
  hex: "",
};

function upsertRalInNotes(notes: string | undefined, ral: Step2RalState): string | undefined {
  const isAssigned = ral.mode !== "UNASSIGNED" && Boolean(ral.ralCode.trim());
  const partsList = String(notes || "")
    .split("·")
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("رنگ:"));
  if (isAssigned) {
    partsList.push(`رنگ: ${ral.ralCode}${ral.ralNameFa ? ` (${ral.ralNameFa})` : ""}`);
  }
  return partsList.length > 0 ? partsList.join(" · ") : undefined;
}

function hasExplicitRalOrDeferral(part: Pick<CustomPartItem | RawPartItem, "ralCode" | "colorAssignMode" | "designSnapshot">): boolean {
  const snapParams = (part.designSnapshot?.params ?? {}) as Record<string, unknown>;
  const snapRal = typeof snapParams.ralCode === "string" ? snapParams.ralCode.trim() : "";
  const snapMode = typeof snapParams.colorAssignMode === "string" ? snapParams.colorAssignMode : "";
  if (Boolean(part.ralCode?.trim()) || Boolean(snapRal)) return true;
  if (part.colorAssignMode === "UNASSIGNED" || snapMode === "UNASSIGNED") return true;
  return false;
}

function applyStep2RalToCustomPart(part: CustomPartItem, ral: Step2RalState): CustomPartItem {
  const isAssigned = ral.mode !== "UNASSIGNED" && Boolean(ral.ralCode.trim());
  const nextDesign = part.design
    ? {
        ...part.design,
        params: {
          ...part.design.params,
          ralCode: isAssigned ? ral.ralCode : "",
          ralNameFa: isAssigned ? ral.ralNameFa : "",
          colorAssignMode: ral.mode,
          ...(isAssigned && ral.hex ? { displayColor: ral.hex } : {}),
        },
      }
    : undefined;
  const nextSnap = part.designSnapshot
    ? {
        ...part.designSnapshot,
        params: {
          ...part.designSnapshot.params,
          ralCode: isAssigned ? ral.ralCode : "",
          ralNameFa: isAssigned ? ral.ralNameFa : "",
          colorAssignMode: ral.mode,
          ...(isAssigned && ral.hex ? { displayColor: ral.hex } : {}),
        },
        material: {
          ...part.designSnapshot.material,
          ...(isAssigned && ral.hex ? { displayColor: ral.hex } : {}),
        },
      }
    : undefined;
  return {
    ...part,
    ralCode: isAssigned ? ral.ralCode : undefined,
    ralNameFa: isAssigned && ral.ralNameFa ? ral.ralNameFa : undefined,
    colorHex: isAssigned && ral.hex ? ral.hex : undefined,
    colorAssignMode: ral.mode,
    notes: upsertRalInNotes(part.notes, ral),
    ...(nextDesign ? { design: nextDesign } : {}),
    ...(nextSnap ? { designSnapshot: nextSnap } : {}),
  };
}

function applyStep2RalToRawPart(part: RawPartItem, ral: Step2RalState): RawPartItem {
  const isAssigned = ral.mode !== "UNASSIGNED" && Boolean(ral.ralCode.trim());
  const nextSnap = part.designSnapshot
    ? {
        ...part.designSnapshot,
        params: {
          ...part.designSnapshot.params,
          ralCode: isAssigned ? ral.ralCode : "",
          ralNameFa: isAssigned ? ral.ralNameFa : "",
          colorAssignMode: ral.mode,
          ...(isAssigned && ral.hex ? { displayColor: ral.hex } : {}),
        },
        material: {
          ...part.designSnapshot.material,
          ...(isAssigned && ral.hex ? { displayColor: ral.hex } : {}),
        },
      }
    : undefined;
  const nextDesign = part.design
    ? {
        ...part.design,
        params: {
          ...(part.design.params ?? {}),
          ralCode: isAssigned ? ral.ralCode : "",
          ralNameFa: isAssigned ? ral.ralNameFa : "",
          colorAssignMode: ral.mode,
          ...(isAssigned && ral.hex ? { displayColor: ral.hex } : {}),
        },
      }
    : undefined;
  return {
    ...part,
    ralCode: isAssigned ? ral.ralCode : undefined,
    ralNameFa: isAssigned && ral.ralNameFa ? ral.ralNameFa : undefined,
    colorHex: isAssigned && ral.hex ? ral.hex : undefined,
    colorAssignMode: ral.mode,
    notes: upsertRalInNotes(part.notes, ral),
    ...(nextDesign ? { design: nextDesign } : {}),
    ...(nextSnap ? { designSnapshot: nextSnap } : {}),
  };
}

function deriveStep2RalValue(
  effectiveCustomUnits: CustomPartItem[],
  activeParts: RawPartItem[],
  pendingStep2Ral: Step2RalState,
): Step2RalState {
  const candidates = effectiveCustomUnits.length > 0 ? effectiveCustomUnits : activeParts;
  if (candidates.length === 0) return pendingStep2Ral;
  for (const part of candidates) {
    const snapParams = (part.designSnapshot?.params ?? {}) as Record<string, unknown>;
    const ralCode =
      (typeof part.ralCode === "string" && part.ralCode.trim()) ||
      (typeof snapParams.ralCode === "string" && snapParams.ralCode.trim()) ||
      "";
    const matchedStandard = ralCode ? findStandardColor(ralCode) : undefined;
    const mode =
      part.colorAssignMode ??
      (typeof snapParams.colorAssignMode === "string"
        ? (snapParams.colorAssignMode as ColorAssignmentMode)
        : ralCode
          ? (matchedStandard?.system ?? "RAL")
          : "UNASSIGNED");
    if (ralCode && mode !== "UNASSIGNED") {
      const ralEntry = matchedStandard ?? findStandardColor(ralCode);
      const ralNameFa =
        (typeof part.ralNameFa === "string" && part.ralNameFa.trim()) ||
        (typeof snapParams.ralNameFa === "string" && snapParams.ralNameFa.trim()) ||
        ralEntry?.nameFa ||
        "";
      const hex =
        (typeof part.designSnapshot?.material?.displayColor === "string" &&
          part.designSnapshot.material.displayColor.trim()) ||
        (typeof snapParams.displayColor === "string" && snapParams.displayColor.trim()) ||
        ralEntry?.hex ||
        "";
      return { mode, ralCode, ralNameFa, hex };
    }
  }
  return UNASSIGNED_STEP2_RAL;
}

export function buildCustomUnitsSignature(units: CustomPartItem[]): string {
  return units
    .map((u) => {
      const edges = `${u.edgeL1 ?? ""}/${u.edgeL2 ?? ""}/${u.edgeW1 ?? ""}/${u.edgeW2 ?? ""}`;
      const snap = u.designSnapshot;
      const snapParams = (snap?.params ?? {}) as Record<string, unknown>;
      const designParams = (u.design?.params ?? {}) as Record<string, unknown>;
      const snapSig = snap
        ? `${snap.templateCode ?? ""}@${snap.templateVersion ?? ""}:${snap.paramsSignature ?? ""}:${snap.readiness?.production ?? ""}:${snap.geometry?.primitives?.length ?? 0}:${snap.material?.inventoryProductId ?? ""}:${snap.material?.code ?? ""}:${snap.material?.displayColor ?? ""}:${String(snapParams.doorModelCode ?? "")}:${String(snapParams.ralCode ?? "")}:${String(snapParams.colorAssignMode ?? "")}:${(snap.cncOps ?? []).map((o) => `${o.id}:${o.depthMm ?? ""}:${o.depthSource}:${o.approvedBy ?? ""}`).join(",")}:${(snap.route?.steps ?? []).map((s) => `${s.id}:${s.stationCode}:${s.required ? 1 : 0}`).join(",")}`
        : "";
      const routeSig = (u.designRouteSteps ?? [])
        .map((s) => `${s.id}:${s.stationCode}:${s.required ? 1 : 0}`)
        .join(",");
      const wfSig = (u.customWorkflowSteps ?? [])
        .map((s) => `${s.stationCode}:${s.active ? 1 : 0}:${s.title}`)
        .join(",");
      const specs = u.doorControlSpecs;
      const specsSig = specs
        ? `${specs.finishType ?? ""}/${specs.glassPattern ?? ""}/${specs.slatPattern ?? ""}/${specs.columnFlower ?? ""}/${specs.crownPlinth ?? ""}/${specs.stripedPattern ?? ""}/${specs.packaging ?? ""}`
        : "";
      return [
        u.id,
        u.name,
        `${u.lengthMm}x${u.widthMm}x${u.thicknessMm ?? ""}x${u.count}`,
        u.material ?? "",
        u.rawMaterial ?? "",
        u.materialProductId ?? "",
        u.grain ?? "",
        edges,
        u.isDoor ? 1 : 0,
        u.isCnc ? 1 : 0,
        u.itemKind ?? "",
        u.doorModelCode ?? "",
        u.ralCode ?? "",
        u.ralNameFa ?? "",
        u.colorHex ?? "",
        u.colorAssignMode ?? "",
        u.hingeSide ?? "",
        u.hingeCount ?? "",
        u.hasHingeHoles ? 1 : 0,
        u.steelStrip ?? "",
        u.liner ?? "",
        u.miter ?? "",
        u.pvcCode ?? "",
        u.cncOversizeMm ?? "",
        specsSig,
        String(designParams.ralCode ?? ""),
        String(designParams.colorAssignMode ?? ""),
        u.notes ?? "",
        u.designInstanceId ?? "",
        snapSig,
        routeSig,
        wfSig,
      ].join(":");
    })
    .join("|");
}

interface TestBlumStep2ContainerProps {
  orderName?: string;
  orderCode?: string;
  projectTitle?: string;
  onProjectTitleChange?: (nextTitle: string) => void;
  customerName?: string;
  mode?: Step2Mode;
  onModeChange?: (mode: Step2Mode) => void;
  sawState?: SawOptimizerState;
  onSawStateChange?: (next: SawOptimizerState) => void;
  lockedNestingPlan?: LockedNestingPlanV1 | null;
  onLockedNestingPlanChange?: (plan: LockedNestingPlanV1 | null) => void;
  onPartsChange?: (parts: RawPartItem[], nestingResult?: MultiMaterialNestingResult) => boolean | void;
  customUnits?: CustomPartItem[];
  onCustomUnitsChange?: React.Dispatch<React.SetStateAction<CustomPartItem[]>>;
  gridPartsRef?: React.Ref<() => RawPartItem[] | undefined>;
  onExcelPreviewChange?: (parts: RawPartItem[] | null) => void;
  onDxfPreviewChange?: (parts: RawPartItem[] | null) => void;
  onMeasurement?: () => void;
  initialParts?: RawPartItem[];
  technicalReadinessStatus?: TechnicalReadinessStatus;
  onTechnicalReadinessStatusChange?: (status: TechnicalReadinessStatus) => void;
  productType?: ProductType;
  onProductTypeChange?: (type: ProductType) => void;
  bodyMaterial?: string;
  doorMaterial?: string;
  edgePvc?: string;
  hardwareScope?: HardwareScope | "INSTALLER";
  warehouseId?: string;
  customerContext?: {
    id?: string;
    name?: string;
    phone?: string;
    city?: string;
  };
  currencyContext?: {
    storedUnit?: "RIAL" | "TOMAN";
    panelUnit?: "RIAL" | "TOMAN";
  };
  sheetStockPool?: unknown[];
  availableOffcuts?: StockOffcutInput[];
  offcuts?: unknown[];
  onStudioSync?: (payload: KardoStep2SyncPayload, isCommit: boolean) => void;
  canManageDesignLibrary?: boolean;
  baseLengthM?: number;
  onBaseLengthMChange?: (v: number) => void;
  wallLengthM?: number;
  onWallLengthMChange?: (v: number) => void;
  doorCount?: number;
  onDoorCountChange?: (v: number) => void;
  doorWidthMm?: number;
  onDoorWidthMmChange?: (v: number) => void;
  doorHeightMm?: number;
  onDoorHeightMmChange?: (v: number) => void;
  closetLengthM?: number;
  onClosetLengthMChange?: (v: number) => void;
  closetHeightM?: number;
  onClosetHeightMChange?: (v: number) => void;
  deskLengthCm?: number;
  onDeskLengthCmChange?: (v: number) => void;
  deskWidthCm?: number;
  onDeskWidthCmChange?: (v: number) => void;
  studioSnapshot?: Record<string, any> | null;
  onStudioSnapshotChange?: (snapshot: Record<string, any> | null) => void;
  quickEntryDraftSnapshot?: QuickEntryDraftSnapshot | null;
  onQuickEntryDraftSnapshotChange?: (snapshot: QuickEntryDraftSnapshot | null) => void;
  readQuickEntrySnapshotRef?: React.Ref<() => QuickEntryDraftSnapshot>;
  step2UiState?: Step2UiDraftState | null;
  onStep2UiStateChange?: (patch: Partial<Step2UiDraftState>) => void;
  draftRestoreToken?: number;
  doorFacadeStudioDraft?: StudioDraft | null;
  onDoorFacadeStudioDraftChange?: (draft: StudioDraft) => void;
  studioAutosaveStatus?: AutosaveStatus;
  orderId?: string;
}

const READINESS_OPTIONS: Array<{
  id: TechnicalReadinessStatus;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "READY_DESIGN",
    title: "طرح و نقشه آماده ساخت",
    desc: "نقشه اجرایی و ابعاد قطعی و نهایی است",
    icon: CheckCircle2,
  },
  {
    id: "COLLABORATOR_DIMENSIONS",
    title: "اندازه‌های دریافتی از همکار",
    desc: "ابعاد اعلامی همکار بدون اندازه‌گیری مجدد کارگاه",
    icon: Layers,
  },
  {
    id: "PRELIMINARY_ESTIMATE",
    title: "برآورد اولیه و تخمینی",
    desc: "محاسبه بر اساس متراژ حدودی جهت استعلام قیمت",
    icon: Calculator,
  },
];

export function TestBlumStep2Container({
  orderName = "سفارش کارگاه",
  orderCode = "",
  projectTitle,
  onProjectTitleChange,
  customerName,
  mode: controlledMode,
  onModeChange,
  sawState: controlledSawState,
  onSawStateChange,
  lockedNestingPlan: _controlledLockedNestingPlan,
  onLockedNestingPlanChange,
  onPartsChange,
  customUnits: controlledCustomUnits,
  onCustomUnitsChange,
  onExcelPreviewChange,
  onDxfPreviewChange,
  gridPartsRef,
  onMeasurement: _onMeasurement,
  initialParts = [],
  technicalReadinessStatus: controlledReadiness,
  onTechnicalReadinessStatusChange,
  productType: controlledProductType = "",
  onProductTypeChange,
  bodyMaterial = "",
  doorMaterial = "",
  edgePvc = "",
  hardwareScope = "WORKSHOP",
  warehouseId = "",
  customerContext,
  currencyContext,
  sheetStockPool,
  availableOffcuts,
  offcuts,
  onStudioSync,
  canManageDesignLibrary: _canManageDesignLibrary = false,
  baseLengthM: controlledBaseLengthM = 0,
  onBaseLengthMChange,
  wallLengthM: controlledWallLengthM = 0,
  onWallLengthMChange,
  doorCount: controlledDoorCount = 0,
  onDoorCountChange,
  doorWidthMm: controlledDoorWidthMm = 0,
  onDoorWidthMmChange,
  doorHeightMm: controlledDoorHeightMm = 0,
  onDoorHeightMmChange,
  closetLengthM: controlledClosetLengthM = 0,
  onClosetLengthMChange,
  closetHeightM: controlledClosetHeightM = 0,
  onClosetHeightMChange,
  deskLengthCm: controlledDeskLengthCm = 0,
  onDeskLengthCmChange,
  deskWidthCm: controlledDeskWidthCm = 0,
  onDeskWidthCmChange,
  studioSnapshot,
  onStudioSnapshotChange,
  quickEntryDraftSnapshot,
  onQuickEntryDraftSnapshotChange,
  readQuickEntrySnapshotRef,
  step2UiState,
  onStep2UiStateChange,
  draftRestoreToken,
  doorFacadeStudioDraft,
  onDoorFacadeStudioDraftChange,
  studioAutosaveStatus = "idle",
  orderId,
}: TestBlumStep2ContainerProps) {
  const storeStudioDraft = useStudioStore((s) => s.draft);
  const storeCompiledPlan = useStudioStore((s) => s.compiledPlan);

  const [localMode, setLocalMode] = React.useState<Step2Mode>(() => {
    if (initialParts && initialParts.length > 0) return "nesting";
    if (controlledCustomUnits && controlledCustomUnits.length > 0) return "nesting";
    const hasStudioDraftInit = isStudioDraftActive(doorFacadeStudioDraft);
    const hasLegacyPartsInit = Boolean(
      (quickEntryDraftSnapshot &&
        Array.isArray(quickEntryDraftSnapshot.rows) &&
        quickEntryDraftSnapshot.rows.length > 0) ||
        studioSnapshot,
    );
    if (
      shouldDefaultToDoorFacadeStudio({
        productType: controlledProductType,
        savedStep2Mode: controlledMode,
        hasLegacyParts: hasLegacyPartsInit,
        hasStudioDraft: hasStudioDraftInit,
      })
    ) {
      return "door_facade_studio";
    }
    return "question";
  });
  const mode = controlledMode !== undefined ? controlledMode : localMode;
  const effectiveMode: Step2Mode =
    mode === "dxf_import" || mode === "excel_import"
      ? "file_import"
      : mode === "parametric_design" || mode === "design_library"
        ? "question"
        : mode;

  const [fileImportTab, setFileImportTab] = React.useState<"excel" | "dxf">(() =>
    step2UiState?.fileImportTab ?? (mode === "dxf_import" ? "dxf" : "excel"),
  );
  const activeFileTab: "excel" | "dxf" =
    mode === "dxf_import" ? "dxf" : mode === "excel_import" ? "excel" : fileImportTab;

  const [readinessMenuOpen, setReadinessMenuOpen] = React.useState(false);
  const [collaboratorRefNote, setCollaboratorRefNote] = React.useState(
    () => step2UiState?.collaboratorRefNote ?? "",
  );
  const [showQuickEntryMaterialMapping, setShowQuickEntryMaterialMapping] =
    React.useState(false);
  const onStep2UiStateChangeRef = React.useRef(onStep2UiStateChange);
  onStep2UiStateChangeRef.current = onStep2UiStateChange;
  const onStudioSnapshotChangeRef = React.useRef(onStudioSnapshotChange);
  onStudioSnapshotChangeRef.current = onStudioSnapshotChange;

  const setMode = React.useCallback(
    (next: Step2Mode) => {
      setLocalMode(next);
      onModeChange?.(next);
    },
    [onModeChange],
  );

  const [visitedModes, setVisitedModes] = React.useState<Set<Step2Mode>>(
    () => new Set([effectiveMode]),
  );
  React.useEffect(() => {
    setVisitedModes((prev) => {
      if (prev.has(effectiveMode)) return prev;
      const next = new Set(prev);
      next.add(effectiveMode);
      return next;
    });
  }, [effectiveMode]);

  const [localSawState, setLocalSawState] = React.useState<SawOptimizerState>(
    () => controlledSawState ?? DEFAULT_SAW_OPTIMIZER_STATE,
  );
  const sawState = controlledSawState ?? localSawState;
  const sawStateRef = React.useRef(sawState);
  sawStateRef.current = sawState;
  const handleSawStateChange = React.useCallback(
    (next: SawOptimizerState) => {
      setLocalSawState(next);
      onSawStateChange?.(next);
    },
    [onSawStateChange],
  );

  const [localProductType, setLocalProductType] = React.useState<ProductType>(controlledProductType);
  const productType = onProductTypeChange ? controlledProductType : localProductType;
  const handleProductTypeChange = React.useCallback(
    (next: ProductType) => {
      setLocalProductType(next);
      onProductTypeChange?.(next);
    },
    [onProductTypeChange],
  );

  const [localBaseLengthM, setLocalBaseLengthM] = React.useState(controlledBaseLengthM);
  const baseLengthM = onBaseLengthMChange ? controlledBaseLengthM : localBaseLengthM;
  const setBaseLengthM = React.useCallback(
    (v: number) => {
      setLocalBaseLengthM(v);
      onBaseLengthMChange?.(v);
    },
    [onBaseLengthMChange],
  );

  const [localWallLengthM, setLocalWallLengthM] = React.useState(controlledWallLengthM);
  const wallLengthM = onWallLengthMChange ? controlledWallLengthM : localWallLengthM;
  const setWallLengthM = React.useCallback(
    (v: number) => {
      setLocalWallLengthM(v);
      onWallLengthMChange?.(v);
    },
    [onWallLengthMChange],
  );

  const [localDoorCount, setLocalDoorCount] = React.useState(controlledDoorCount);
  const doorCount = onDoorCountChange ? controlledDoorCount : localDoorCount;
  const setDoorCount = React.useCallback(
    (v: number) => {
      setLocalDoorCount(v);
      onDoorCountChange?.(v);
    },
    [onDoorCountChange],
  );

  const [localDoorWidthMm, setLocalDoorWidthMm] = React.useState(controlledDoorWidthMm);
  const doorWidthMm = onDoorWidthMmChange ? controlledDoorWidthMm : localDoorWidthMm;
  const setDoorWidthMm = React.useCallback(
    (v: number) => {
      setLocalDoorWidthMm(v);
      onDoorWidthMmChange?.(v);
    },
    [onDoorWidthMmChange],
  );

  const [localDoorHeightMm, setLocalDoorHeightMm] = React.useState(controlledDoorHeightMm);
  const doorHeightMm = onDoorHeightMmChange ? controlledDoorHeightMm : localDoorHeightMm;
  const setDoorHeightMm = React.useCallback(
    (v: number) => {
      setLocalDoorHeightMm(v);
      onDoorHeightMmChange?.(v);
    },
    [onDoorHeightMmChange],
  );

  const [localClosetLengthM, setLocalClosetLengthM] = React.useState(controlledClosetLengthM);
  const closetLengthM = onClosetLengthMChange ? controlledClosetLengthM : localClosetLengthM;
  const setClosetLengthM = React.useCallback(
    (v: number) => {
      setLocalClosetLengthM(v);
      onClosetLengthMChange?.(v);
    },
    [onClosetLengthMChange],
  );

  const [localClosetHeightM, setLocalClosetHeightM] = React.useState(controlledClosetHeightM);
  const closetHeightM = onClosetHeightMChange ? controlledClosetHeightM : localClosetHeightM;
  const setClosetHeightM = React.useCallback(
    (v: number) => {
      setLocalClosetHeightM(v);
      onClosetHeightMChange?.(v);
    },
    [onClosetHeightMChange],
  );

  const [localDeskLengthCm, setLocalDeskLengthCm] = React.useState(controlledDeskLengthCm);
  const deskLengthCm = onDeskLengthCmChange ? controlledDeskLengthCm : localDeskLengthCm;
  const setDeskLengthCm = React.useCallback(
    (v: number) => {
      setLocalDeskLengthCm(v);
      onDeskLengthCmChange?.(v);
    },
    [onDeskLengthCmChange],
  );

  const [localDeskWidthCm, setLocalDeskWidthCm] = React.useState(controlledDeskWidthCm);
  const deskWidthCm = onDeskWidthCmChange ? controlledDeskWidthCm : localDeskWidthCm;
  const setDeskWidthCm = React.useCallback(
    (v: number) => {
      setLocalDeskWidthCm(v);
      onDeskWidthCmChange?.(v);
    },
    [onDeskWidthCmChange],
  );

  const [localReadiness, setLocalReadiness] = React.useState<TechnicalReadinessStatus>(
    controlledReadiness ?? "READY_DESIGN",
  );
  const technicalReadinessStatus =
    controlledReadiness !== undefined ? controlledReadiness : localReadiness;
  const setTechnicalReadinessStatus = React.useCallback(
    (status: TechnicalReadinessStatus) => {
      setLocalReadiness(status);
      onTechnicalReadinessStatusChange?.(status);
    },
    [onTechnicalReadinessStatusChange],
  );

  const [activeParts, setActiveParts] = React.useState<RawPartItem[]>(() => {
    if (initialParts && initialParts.length > 0) return initialParts;
    if (controlledCustomUnits && controlledCustomUnits.length > 0) {
      return controlledCustomUnits.map((u, idx) => customPartToRawPart(u, idx));
    }
    return [];
  });

  const [localCustomUnits, setLocalCustomUnits] = React.useState<CustomPartItem[]>(() =>
    activeParts.map((p, idx) => rawPartToCustomPart(p, idx)),
  );
  const effectiveCustomUnits = controlledCustomUnits ?? localCustomUnits;

  // همگام‌سازی خودکار در صورت بازیابی پیش‌نویس یا تغییر قطعات از بیرون
  React.useEffect(() => {
    if (initialParts && initialParts.length > 0 && activeParts.length === 0) {
      setActiveParts(initialParts);
      if (effectiveMode === "question") setMode("nesting");
    }
  }, [initialParts, activeParts.length, effectiveMode, setMode]);

  // اگر customUnits مستقیماً توسط زیرماژول‌هایی مثل CabinetDoorStep2 تغییر یافت، activeParts نیز به‌روز شود
  const lastUnitsSigRef = React.useRef<string>(
    controlledCustomUnits ? buildCustomUnitsSignature(controlledCustomUnits) : "",
  );
  React.useEffect(() => {
    if (!controlledCustomUnits) return;
    const sig = buildCustomUnitsSignature(controlledCustomUnits);
    if (sig === lastUnitsSigRef.current) return;
    lastUnitsSigRef.current = sig;
    if (controlledCustomUnits.length > 0) {
      setActiveParts(controlledCustomUnits.map((u, idx) => customPartToRawPart(u, idx)));
    } else if (activeParts.length > 0) {
      setActiveParts([]);
    }
  }, [controlledCustomUnits, activeParts.length]);

  const effectiveOffcuts = React.useMemo<StockOffcutInput[]>(() => {
    const raw = availableOffcuts ?? (Array.isArray(offcuts) ? (offcuts as StockOffcutInput[]) : []);
    return raw.filter(
      (item): item is StockOffcutInput =>
        Boolean(
          item &&
            typeof item === "object" &&
            typeof item.id === "string" &&
            Number(item.lengthMm) > 0 &&
            Number(item.widthMm) > 0,
        ),
    );
  }, [availableOffcuts, offcuts]);
  const effectiveOffcutsRef = React.useRef(effectiveOffcuts);
  effectiveOffcutsRef.current = effectiveOffcuts;

  const [latestNestingResult, setLatestNestingResult] = React.useState<MultiMaterialNestingResult | null>(null);
  const [cutPartsStatus, setCutPartsStatus] = React.useState<Record<string, { isCut: boolean }>>(
    () => step2UiState?.cutPartsStatus ?? {},
  );
  const lastNestingSigRef = React.useRef<string>("");

  const handleCutPart = (part: PlacedPart) => {
    setCutPartsStatus((prev) => {
      const next = {
        ...prev,
        [part.id]: { isCut: !prev[part.id]?.isCut },
      };
      onStep2UiStateChangeRef.current?.({ cutPartsStatus: next });
      return next;
    });
  };

  const onPartsChangeRef = React.useRef(onPartsChange);
  onPartsChangeRef.current = onPartsChange;
  const onCustomUnitsChangeRef = React.useRef(onCustomUnitsChange);
  onCustomUnitsChangeRef.current = onCustomUnitsChange;
  const onLockedNestingPlanChangeRef = React.useRef(onLockedNestingPlanChange);
  onLockedNestingPlanChangeRef.current = onLockedNestingPlanChange;

  const syncPartsToParent = React.useCallback(
    (parts: RawPartItem[], explicitNesting?: MultiMaterialNestingResult) => {
      const nestable = parts.filter(isNestableRawPart);
      const nesting =
        explicitNesting ??
        (nestable.length > 0
          ? optimizeMultiMaterial(
              nestable,
              sawStateToNestingOptions(sawStateRef.current, effectiveOffcutsRef.current),
            )
          : undefined);
      setLatestNestingResult(nesting ?? null);
      if (nesting) {
        onLockedNestingPlanChangeRef.current?.(
          buildLockedNestingPlan({
            source: "step2_nesting",
            sawState: sawStateRef.current,
            result: nesting,
          }),
        );
      } else {
        onLockedNestingPlanChangeRef.current?.(null);
      }
      const result = onPartsChangeRef.current?.(parts, nesting);
      if (result === false) return false;
      setActiveParts(parts);
      if (!onCustomUnitsChangeRef.current) {
        setLocalCustomUnits((prev) => {
          const byId = new Map(prev.map((u) => [u.id, u]));
          return parts.map((p, idx) => rawPartToCustomPart(p, idx, p.id ? byId.get(p.id) : undefined));
        });
      }
      return true;
    },
    [],
  );

  const [pendingStep2Ral, setPendingStep2Ral] = React.useState<Step2RalState>(
    () => step2UiState?.pendingStep2Ral ?? UNASSIGNED_STEP2_RAL,
  );

  const applyPendingRalToIncoming = React.useCallback(
    (rawParts: RawPartItem[], customParts?: CustomPartItem[]) => {
      const allParts = [...rawParts, ...(customParts ?? [])];
      const hasOverride = allParts.some((p) => hasExplicitRalOrDeferral(p));
      if (hasOverride) {
        setPendingStep2Ral(UNASSIGNED_STEP2_RAL);
        onStep2UiStateChangeRef.current?.({ pendingStep2Ral: UNASSIGNED_STEP2_RAL });
        return { rawParts, customParts };
      }
      if (pendingStep2Ral.mode === "UNASSIGNED" || !pendingStep2Ral.ralCode.trim()) {
        return { rawParts, customParts };
      }
      const hasDoorTargets =
        rawParts.some((p) => p.isDoor || p.designSnapshot?.category === "FRONT") ||
        Boolean(customParts?.some((u) => u.isDoor || u.partType === "DOOR" || u.partCategory === "FRONT"));
      const nextRaw = rawParts.map((p) => {
        if (hasDoorTargets && !(p.isDoor || p.designSnapshot?.category === "FRONT")) return p;
        return applyStep2RalToRawPart(p, pendingStep2Ral);
      });
      const nextCustom = customParts?.map((u) => {
        if (hasDoorTargets && !(u.isDoor || u.partType === "DOOR" || u.partCategory === "FRONT")) return u;
        return applyStep2RalToCustomPart(u, pendingStep2Ral);
      });
      setPendingStep2Ral(UNASSIGNED_STEP2_RAL);
      onStep2UiStateChangeRef.current?.({ pendingStep2Ral: UNASSIGNED_STEP2_RAL });
      return { rawParts: nextRaw, customParts: nextCustom };
    },
    [pendingStep2Ral],
  );

  const handleNestingReady = React.useCallback(
    (parts: RawPartItem[]) => {
      const { rawParts } = applyPendingRalToIncoming(parts);
      if (!syncPartsToParent(rawParts)) return;
      setMode("nesting");
    },
    [applyPendingRalToIncoming, syncPartsToParent, setMode],
  );

  const handleAppendParts = React.useCallback(
    (newRawParts: RawPartItem[], newCustomParts?: CustomPartItem[]) => {
      const { rawParts: ralRawParts, customParts: ralCustomParts } = applyPendingRalToIncoming(
        newRawParts,
        newCustomParts,
      );
      const existingIds = new Set(activeParts.map((p) => p.id).filter(Boolean));
      const suffix = Date.now().toString(36);
      const disambiguatedRaw = ralRawParts.map((p, idx) => {
        if (!p.id || !existingIds.has(p.id)) {
          if (p.id) existingIds.add(p.id);
          return p;
        }
        const nextId = `${p.id}__${suffix}-${idx + 1}`;
        existingIds.add(nextId);
        return { ...p, id: nextId, baseId: p.baseId || nextId };
      });
      const mergedRaw = [...activeParts, ...disambiguatedRaw];
      if (!syncPartsToParent(mergedRaw)) return;
      if (ralCustomParts && ralCustomParts.length > 0) {
        const byId = new Map(ralCustomParts.map((u) => [u.id, u]));
        const mergeUnique = (prev: CustomPartItem[]) => {
          const seen = new Set<string>();
          const updated = prev.map((u) => {
            seen.add(u.id);
            return byId.get(u.id) ?? u;
          });
          for (const u of ralCustomParts) {
            if (!seen.has(u.id)) {
              updated.push(u);
            }
          }
          return updated;
        };
        if (onCustomUnitsChange) {
          onCustomUnitsChange(mergeUnique);
        } else {
          setLocalCustomUnits(mergeUnique);
        }
      }
      setMode("nesting");
    },
    [activeParts, applyPendingRalToIncoming, syncPartsToParent, onCustomUnitsChange, setMode],
  );

  const handleQuickGridLiveChange = React.useCallback(
    (parts: RawPartItem[]) => {
      const { rawParts } = applyPendingRalToIncoming(parts);
      syncPartsToParent(rawParts);
    },
    [applyPendingRalToIncoming, syncPartsToParent],
  );

  const latestDxfPreviewRef = React.useRef<RawPartItem[] | null>(null);
  const latestExcelPreviewRef = React.useRef<RawPartItem[] | null>(null);

  const handleDxfPreview = React.useCallback(
    (parts: RawPartItem[] | null) => {
      latestDxfPreviewRef.current = parts;
      if (effectiveMode === "file_import" && activeFileTab === "dxf") {
        onDxfPreviewChange?.(parts);
      }
    },
    [effectiveMode, activeFileTab, onDxfPreviewChange],
  );

  const handleExcelPreview = React.useCallback(
    (parts: RawPartItem[] | null) => {
      latestExcelPreviewRef.current = parts;
      if (effectiveMode === "file_import" && activeFileTab === "excel") {
        onExcelPreviewChange?.(parts);
      }
    },
    [effectiveMode, activeFileTab, onExcelPreviewChange],
  );

  React.useEffect(() => {
    onDxfPreviewChange?.(
      effectiveMode === "file_import" && activeFileTab === "dxf"
        ? latestDxfPreviewRef.current
        : null,
    );
  }, [effectiveMode, activeFileTab, onDxfPreviewChange]);

  React.useEffect(() => {
    onExcelPreviewChange?.(
      effectiveMode === "file_import" && activeFileTab === "excel"
        ? latestExcelPreviewRef.current
        : null,
    );
  }, [effectiveMode, activeFileTab, onExcelPreviewChange]);

  const handleNestingPanelChange = React.useCallback(
    (result: MultiMaterialNestingResult) => {
      setLatestNestingResult(result);
      onLockedNestingPlanChangeRef.current?.(
        buildLockedNestingPlan({
          source: "step2_nesting",
          sawState: sawStateRef.current,
          result,
        }),
      );
      const groupSig = result.groups
        .map((g) => `${g.groupKey}:${g.sheets[0]?.width ?? 0}x${g.sheets[0]?.height ?? 0}:${g.newSheetsCount}`)
        .join(",");
      const sig = `${activeParts.length}:${result.grandTotalSheets}:${result.grandNewSheets}:${result.grandTotalParts}:${result.overallEfficiency}:${result.grandTotalCuts}:${result.grandReusedOffcuts}:${groupSig}`;
      if (sig === lastNestingSigRef.current) return;
      lastNestingSigRef.current = sig;
      onPartsChangeRef.current?.(activeParts, result);
    },
    [activeParts],
  );

  const [matchedProductsById, setMatchedProductsById] = React.useState<Record<string, Product>>({});
  const [editingMaterialKey, setEditingMaterialKey] = React.useState<string | null>(null);
  const manuallyClearedKeysRef = React.useRef<Set<string>>(new Set());

  const inventoryCatalogQuery = useQuery<Product[]>({
    queryKey: ["wood-step2-inventory-products"],
    queryFn: async () => {
      if (typeof getProducts !== "function") return [];
      try {
        const rows = await getProducts();
        return Array.isArray(rows) ? rows : [];
      } catch {
        return [];
      }
    },
    enabled: activeParts.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  const inventoryCatalog = React.useMemo<Product[]>(() => {
    const byId = new Map<string, Product>();
    const poolItems = Array.isArray(sheetStockPool) ? sheetStockPool : [];
    for (const item of poolItems) {
      if (item && typeof item === "object") {
        const candidate = item as Partial<Product>;
        if (typeof candidate.id === "string" && typeof candidate.name === "string") {
          byId.set(candidate.id, candidate as Product);
        }
      }
    }
    for (const p of inventoryCatalogQuery.data ?? []) {
      if (p?.id && !byId.has(p.id)) {
        byId.set(p.id, p);
      }
    }
    return Array.from(byId.values());
  }, [sheetStockPool, inventoryCatalogQuery.data]);

  // گروه‌بندی متریال قطعات برای تطبیق مستقیم با کالای انبار (WMS ProductSearchSelect)
  const rawMaterialGroups = React.useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        rawMaterial: string;
        thicknessMm: number;
        rowsCount: number;
        totalPieces: number;
        matchedProductId?: string;
        matchedProductName?: string;
        matchedProduct?: Product | null;
        initialProduct?: { id: string; name: string } | null;
      }
    >();

    const sourceRows =
      effectiveCustomUnits.length > 0
        ? effectiveCustomUnits
        : activeParts.map((p, idx) => rawPartToCustomPart(p, idx));

    for (const part of sourceRows) {
      const raw = (part.rawMaterial || part.material || "نامشخص").trim();
      const thick = part.thicknessMm ?? 16;
      const key = `${raw}__${thick}`;
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          key,
          rawMaterial: raw,
          thicknessMm: thick,
          rowsCount: 1,
          totalPieces: part.count,
          matchedProductId: part.materialProductId,
          matchedProductName: part.materialProductId ? part.material : undefined,
          matchedProduct: part.materialProductId ? matchedProductsById[part.materialProductId] ?? null : null,
          initialProduct: part.materialProductId
            ? { id: part.materialProductId, name: part.material || "" }
            : null,
        });
      } else {
        existing.rowsCount += 1;
        existing.totalPieces += part.count;
        if (part.materialProductId && !existing.matchedProductId) {
          existing.matchedProductId = part.materialProductId;
          existing.matchedProductName = part.material;
          existing.matchedProduct = matchedProductsById[part.materialProductId] ?? null;
          existing.initialProduct = { id: part.materialProductId, name: part.material || "" };
        }
      }
    }
    return Array.from(groups.values());
  }, [effectiveCustomUnits, activeParts, matchedProductsById]);

  const handleMapGroupToProduct = React.useCallback(
    (rawMaterial: string, thicknessMm: number, product: Product | null) => {
      const groupKey = `${rawMaterial}__${thicknessMm}`;
      if (product) {
        manuallyClearedKeysRef.current.delete(groupKey);
        setMatchedProductsById((prev) => ({ ...prev, [product.id]: product }));
        setEditingMaterialKey((prev) => (prev === groupKey ? null : prev));
      } else {
        manuallyClearedKeysRef.current.add(groupKey);
      }
      const updateCustom = (rows: CustomPartItem[]) =>
        rows.map((part) => {
          const partRaw = (part.rawMaterial || part.material || "نامشخص").trim();
          const partThick = part.thicknessMm ?? 16;
          if (partRaw === rawMaterial && partThick === thicknessMm) {
            if (!product) {
              return {
                ...part,
                rawMaterial: partRaw,
                material: partRaw,
                materialProductId: undefined,
                materialProductName: undefined,
              };
            }
            return {
              ...part,
              rawMaterial: partRaw,
              material: product.name,
              materialProductId: product.id,
              materialProductName: product.name,
            };
          }
          return part;
        });

      const nextCustom = updateCustom(
        effectiveCustomUnits.length > 0
          ? effectiveCustomUnits
          : activeParts.map((p, idx) => rawPartToCustomPart(p, idx)),
      );
      if (onCustomUnitsChange) {
        onCustomUnitsChange(nextCustom);
      } else {
        setLocalCustomUnits(nextCustom);
      }

      const nextRaw = activeParts.map((p, idx) => {
        const pThick = p.thickness ?? 16;
        const matchedCustom = (p.id ? nextCustom.find((u) => u.id === p.id) : undefined) ?? nextCustom[idx];
        const pRaw = (matchedCustom?.rawMaterial || p.rawMaterial || p.material || "نامشخص").trim();
        if (pRaw === rawMaterial && pThick === thicknessMm) {
          return {
            ...p,
            rawMaterial: pRaw,
            material: product ? product.name : pRaw,
            materialProductId: product ? product.id : undefined,
            materialProductName: product ? product.name : undefined,
          };
        }
        return {
          ...p,
          rawMaterial: p.rawMaterial || matchedCustom?.rawMaterial || p.material,
          materialProductId: matchedCustom?.materialProductId ?? p.materialProductId,
          materialProductName: matchedCustom?.materialProductId
            ? matchedCustom.material || p.materialProductName
            : p.materialProductName,
        };
      });
      setActiveParts(nextRaw);
      const nestable = nextRaw.filter(isNestableRawPart);
      const recomputed =
        nestable.length > 0
          ? optimizeMultiMaterial(
              nestable,
              sawStateToNestingOptions(sawStateRef.current, effectiveOffcutsRef.current),
            )
          : undefined;
      setLatestNestingResult(recomputed ?? null);
      onPartsChange?.(nextRaw, recomputed);

      if (product) {
        toast.success(`جنس «${rawMaterial}» (${toFa(thicknessMm)}mm) به کالای انبار «${product.name}» متصل شد.`);
      } else {
        toast.info(`اتصال جنس «${rawMaterial}» به کالا لغو شد.`);
      }
    },
    [effectiveCustomUnits, activeParts, onCustomUnitsChange, onPartsChange],
  );

  // تطبیق خودکار هر متریال طراحی‌شده با نزدیک‌ترین کالای انبار (بر اساس ضخامت و کلیدواژه‌ها)
  React.useEffect(() => {
    if (inventoryCatalog.length === 0 || rawMaterialGroups.length === 0) return;

    const autoMatches = new Map<string, Product>();
    for (const grp of rawMaterialGroups) {
      if (grp.matchedProductId) continue;
      if (manuallyClearedKeysRef.current.has(grp.key)) continue;
      const best = matchMaterialToInventoryProduct(
        grp.rawMaterial,
        grp.thicknessMm,
        inventoryCatalog,
      );
      if (best) {
        autoMatches.set(grp.key, best);
      }
    }

    if (autoMatches.size === 0) return;

    setMatchedProductsById((prev) => {
      const next = { ...prev };
      for (const product of autoMatches.values()) {
        next[product.id] = product;
      }
      return next;
    });

    const sourceCustom =
      effectiveCustomUnits.length > 0
        ? effectiveCustomUnits
        : activeParts.map((p, idx) => rawPartToCustomPart(p, idx));

    const nextCustom = sourceCustom.map((part) => {
      if (part.materialProductId) return part;
      const partRaw = (part.rawMaterial || part.material || "نامشخص").trim();
      const partThick = part.thicknessMm ?? 16;
      const matched = autoMatches.get(`${partRaw}__${partThick}`);
      if (!matched) return part;
      return {
        ...part,
        rawMaterial: partRaw,
        material: matched.name,
        materialProductId: matched.id,
        materialProductName: matched.name,
      };
    });

    const nextRaw = activeParts.map((p, idx) => {
      if (p.materialProductId) return p;
      const pThick = p.thickness ?? 16;
      const matchedCustom =
        (p.id ? nextCustom.find((u) => u.id === p.id) : undefined) ?? nextCustom[idx];
      const pRaw = (matchedCustom?.rawMaterial || p.rawMaterial || p.material || "نامشخص").trim();
      const matched = autoMatches.get(`${pRaw}__${pThick}`);
      if (!matched) return p;
      return {
        ...p,
        rawMaterial: pRaw,
        material: matched.name,
        materialProductId: matched.id,
        materialProductName: matched.name,
      };
    });

    if (onCustomUnitsChangeRef.current) {
      onCustomUnitsChangeRef.current(nextCustom);
    } else {
      setLocalCustomUnits(nextCustom);
    }
    setActiveParts(nextRaw);

    const nestable = nextRaw.filter(isNestableRawPart);
    const recomputed =
      nestable.length > 0
        ? optimizeMultiMaterial(
            nestable,
            sawStateToNestingOptions(sawStateRef.current, effectiveOffcutsRef.current),
          )
        : undefined;
    setLatestNestingResult(recomputed ?? null);
    onPartsChangeRef.current?.(nextRaw, recomputed);
  }, [inventoryCatalog, rawMaterialGroups, effectiveCustomUnits, activeParts]);

  const onDoorFacadeStudioDraftChangeRef = React.useRef(onDoorFacadeStudioDraftChange);
  onDoorFacadeStudioDraftChangeRef.current = onDoorFacadeStudioDraftChange;
  const lastLoadedStudioPropRef = React.useRef<StudioDraft | null | undefined>(undefined);
  const lastEmittedStudioDraftRef = React.useRef<StudioDraft | null>(null);
  const lastStudioRestoreTokenRef = React.useRef<number | undefined>(draftRestoreToken);

  // Sync incoming controlled doorFacadeStudioDraft (or draft restore/reset) into useStudioStore without feedback loops
  React.useEffect(() => {
    const tokenChanged =
      draftRestoreToken !== undefined && draftRestoreToken !== lastStudioRestoreTokenRef.current;
    if (tokenChanged) {
      lastStudioRestoreTokenRef.current = draftRestoreToken;
    }

    if (doorFacadeStudioDraft && doorFacadeStudioDraft !== lastEmittedStudioDraftRef.current) {
      if (doorFacadeStudioDraft !== lastLoadedStudioPropRef.current || tokenChanged) {
        const currentSig = canonicalJsonStringify(useStudioStore.getState().draft);
        const incomingSig = canonicalJsonStringify(doorFacadeStudioDraft);
        lastLoadedStudioPropRef.current = doorFacadeStudioDraft;
        if (currentSig !== incomingSig || tokenChanged) {
          useStudioStore.getState().loadDraft(doorFacadeStudioDraft);
        }
      }
    } else if (tokenChanged && !doorFacadeStudioDraft) {
      const defaultDraft = createDefaultStudioDraftForWizard({
        orderId,
        bodyMaterial,
        doorMaterial,
        doorThicknessMm: controlledDoorCount > 0 ? undefined : undefined,
      });
      lastLoadedStudioPropRef.current = defaultDraft;
      useStudioStore.getState().loadDraft(defaultDraft);
    }
  }, [doorFacadeStudioDraft, draftRestoreToken, orderId, bodyMaterial, doorMaterial, controlledDoorCount]);

  // Emit store edits back to wizard autosave when user modifies Studio draft
  React.useEffect(() => {
    if (storeStudioDraft === lastLoadedStudioPropRef.current) {
      return;
    }
    if (
      doorFacadeStudioDraft &&
      canonicalJsonStringify(storeStudioDraft) === canonicalJsonStringify(doorFacadeStudioDraft)
    ) {
      return;
    }
    lastEmittedStudioDraftRef.current = storeStudioDraft;
    onDoorFacadeStudioDraftChangeRef.current?.(storeStudioDraft);
  }, [storeStudioDraft, doorFacadeStudioDraft]);

  const effectiveStudioDraft =
    doorFacadeStudioDraft !== undefined && doorFacadeStudioDraft !== null
      ? doorFacadeStudioDraft
      : storeStudioDraft;
  const hasActiveStudioRows = isStudioDraftActive(effectiveStudioDraft);

  const studioCompileCacheRef = React.useRef<IncrementalCompileCache | null>(null);
  const effectiveStudioPlan = React.useMemo(() => {
    if (!hasActiveStudioRows || !effectiveStudioDraft) return null;
    if (effectiveStudioDraft === storeStudioDraft) {
      return storeCompiledPlan;
    }
    const targetOrderId = effectiveStudioDraft.orderId ?? orderId ?? "draft-order";
    if (!studioCompileCacheRef.current) {
      studioCompileCacheRef.current = createIncrementalCompileCache(targetOrderId);
    }
    return compileStudioDraftIncremental(
      effectiveStudioDraft,
      { orderId: targetOrderId },
      studioCompileCacheRef.current,
    ).plan;
  }, [hasActiveStudioRows, effectiveStudioDraft, storeStudioDraft, storeCompiledPlan, orderId]);

  const studioNestingAdaptation = React.useMemo(
    () => (effectiveStudioPlan ? studioPlanToWizardNestingParts(effectiveStudioPlan) : null),
    [effectiveStudioPlan],
  );
  const studioNestableParts = React.useMemo(
    () => studioNestingAdaptation?.nestableRawParts ?? [],
    [studioNestingAdaptation],
  );
  const studioTotalPiecesCount = studioNestingAdaptation?.summary.totalEligiblePhysicalPieces ?? 0;

  const totalPiecesCount = React.useMemo(
    () => activeParts.reduce((s, p) => s + (p.count || 1), 0),
    [activeParts],
  );

  const step2RalValue = deriveStep2RalValue(
    effectiveCustomUnits,
    activeParts,
    pendingStep2Ral,
  );

  const handleStep2RalChange = React.useCallback(
    (nextRal: Step2RalState & { partId?: string }) => {
      setPendingStep2Ral(nextRal);
      onStep2UiStateChangeRef.current?.({ pendingStep2Ral: nextRal });

      const sourceCustom =
        effectiveCustomUnits.length > 0
          ? effectiveCustomUnits
          : activeParts.map((p, idx) => rawPartToCustomPart(p, idx));
      if (sourceCustom.length === 0 && activeParts.length === 0) return;

      const hasMatchingPartId = Boolean(
        nextRal.partId &&
          (sourceCustom.some((u) => u.id === nextRal.partId) ||
            activeParts.some((p) => p.id === nextRal.partId)),
      );

      const hasDoorTargets = sourceCustom.some(
        (u) => u.isDoor || u.partType === "DOOR" || u.partCategory === "FRONT",
      );
      const isTargetCustom = (u: CustomPartItem) =>
        hasMatchingPartId
          ? u.id === nextRal.partId
          : !hasDoorTargets || Boolean(u.isDoor || u.partType === "DOOR" || u.partCategory === "FRONT");

      const nextCustom: CustomPartItem[] = sourceCustom.map((u) =>
        isTargetCustom(u) ? applyStep2RalToCustomPart(u, nextRal) : u,
      );

      const nextRaw: RawPartItem[] =
        activeParts.length > 0
          ? activeParts.map((p, idx) => {
              const matched = (p.id ? nextCustom.find((u) => u.id === p.id) : undefined) ?? nextCustom[idx];
              const isTarget = hasMatchingPartId
                ? p.id === nextRal.partId
                : !hasDoorTargets || Boolean(p.isDoor || matched?.partCategory === "FRONT");
              if (!isTarget) return p;
              return applyStep2RalToRawPart(p, nextRal);
            })
          : nextCustom.map((u, idx) => customPartToRawPart(u, idx));

      if (onCustomUnitsChange) {
        onCustomUnitsChange(nextCustom);
      } else {
        setLocalCustomUnits(nextCustom);
      }
      syncPartsToParent(nextRaw);
    },
    [effectiveCustomUnits, activeParts, onCustomUnitsChange, syncPartsToParent],
  );

  const nestableActiveParts = React.useMemo(
    () => activeParts.filter(isNestableRawPart),
    [activeParts],
  );

  const nestingPanelParts = React.useMemo(
    () => (studioNestableParts.length > 0 ? studioNestableParts : nestableActiveParts),
    [studioNestableParts, nestableActiveParts],
  );

  // تحلیل زنده تطبیق پرتی‌های انبار با قطعات فعلی سفارش (برای نمایش در تمام حالت‌های گام ۲ و کاردو AI)
  const offcutMatchBannerData = React.useMemo(() => {
    if (effectiveMode === "door_facade_studio" && hasActiveStudioRows) return null;
    if (nestingPanelParts.length === 0 || effectiveOffcuts.length === 0) return null;
    const baseResult =
      effectiveMode === "nesting" && sawState.useOffcutsFirst && latestNestingResult
        ? latestNestingResult
        : optimizeMultiMaterial(nestingPanelParts, {
            ...sawStateToNestingOptions(sawState, effectiveOffcuts),
            searchMode: "fast",
            useOffcutsFirst: true,
          });
    if (baseResult.grandReusedOffcuts <= 0) return null;

    const reusedOffcuts = baseResult.groups.flatMap((grp) =>
      grp.sheets
        .filter((s) => s.isOffcut)
        .map((s) => ({
          id: s.offcutId || `${grp.groupKey}-${String(s.sheetNumber)}`,
          barcode: s.offcutBarcode || String(s.sheetNumber),
          shelfLocation: s.shelfLocation || null,
          width: s.width,
          height: s.height,
          partsCount: s.parts.length,
          materialName: grp.materialName,
        })),
    );
    const reusedPartsCount = reusedOffcuts.reduce((sum, item) => sum + item.partsCount, 0);
    return {
      reusedOffcutsCount: baseResult.grandReusedOffcuts,
      reusedPartsCount,
      savedSheetsCount: baseResult.grandEstimatedSavedSheets,
      reusedAreaM2: baseResult.grandReusedOffcutsAreaM2,
      reusedOffcuts,
    };
  }, [effectiveMode, hasActiveStudioRows, nestingPanelParts, effectiveOffcuts, sawState, latestNestingResult]);

  // ───────── پل ارتباطی استودیوی ۳D کاردو دیزاین (iframe postMessage) ─────────
  const studioIframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const [studioChannel] = React.useState<string>(() => uuid());
  const [studioBridgeReady, setStudioBridgeReady] = React.useState(false);
  const [isStudioFullscreen, setIsStudioFullscreen] = React.useState(false);
  const [studioInitialCategory, setStudioInitialCategory] = React.useState<string | null>(
    () => step2UiState?.studioInitialCategory ?? null,
  );
  const [studioOpenLibrary, setStudioOpenLibrary] = React.useState<boolean>(
    () => Boolean(step2UiState?.studioOpenLibrary),
  );
  const [studioError, setStudioError] = React.useState<string | null>(null);
  const [studioValidation, setStudioValidation] = React.useState<KardoStep2ValidationSummary | null>(null);
  const [studioMetrics, setStudioMetrics] = React.useState<KardoStep2Metrics | null>(null);
  const onStudioSyncRef = React.useRef(onStudioSync);
  const hardwareScopeRef = React.useRef(hardwareScope);
  hardwareScopeRef.current = hardwareScope;

  const lastUiRestoreTokenRef = React.useRef<number | undefined>(draftRestoreToken);
  React.useEffect(() => {
    if (draftRestoreToken === undefined || draftRestoreToken === lastUiRestoreTokenRef.current) return;
    lastUiRestoreTokenRef.current = draftRestoreToken;
    setFileImportTab(step2UiState?.fileImportTab ?? (mode === "dxf_import" ? "dxf" : "excel"));
    setPendingStep2Ral(step2UiState?.pendingStep2Ral ?? UNASSIGNED_STEP2_RAL);
    setCollaboratorRefNote(step2UiState?.collaboratorRefNote ?? "");
    setCutPartsStatus(step2UiState?.cutPartsStatus ?? {});
    setStudioInitialCategory(step2UiState?.studioInitialCategory ?? null);
    setStudioOpenLibrary(Boolean(step2UiState?.studioOpenLibrary));
  }, [draftRestoreToken, step2UiState, mode]);

  React.useEffect(() => {
    if (effectiveMode !== "studio_3d" && isStudioFullscreen) {
      setIsStudioFullscreen(false);
    }
  }, [effectiveMode, isStudioFullscreen]);

  React.useEffect(() => {
    if (!isStudioFullscreen || mode !== "studio_3d") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsStudioFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isStudioFullscreen, mode]);

  React.useEffect(() => {
    if (hardwareScope === "NONE") {
      setStudioMetrics((prev) => (prev && prev.hingesCount !== 0 ? { ...prev, hingesCount: 0 } : prev));
    }
  }, [hardwareScope]);

  const displayProjectTitle =
    (projectTitle ?? "").trim() ||
    (orderName && orderName !== "سفارش کارگاه" ? orderName.trim() : "");
  const displayCustomerName =
    (customerName ?? "").trim() || (customerContext?.name ?? "").trim();

  const studioContextPayload = React.useMemo(
    () => ({
      apiBaseUrl: resolveStudioApiBaseUrl(),
      authToken:
        typeof (useAuthStore as { getState?: () => { token?: string | null } }).getState === "function"
          ? (useAuthStore as { getState: () => { token?: string | null } }).getState()?.token ?? undefined
          : undefined,
      orderCode,
      projectTitle: displayProjectTitle || orderName,
      productType,
      technicalReadinessStatus,
      hardwareScope,
      customer: displayCustomerName
        ? { ...customerContext, name: displayCustomerName }
        : customerContext,
      materials: {
        bodyMaterial,
        doorMaterial,
        edgePvc,
      },
      warehouseId: warehouseId || undefined,
      currency: {
        storedUnit: currencyContext?.storedUnit || "RIAL",
        panelUnit: currencyContext?.panelUnit || "TOMAN",
      },
      sheetStockPool,
      offcuts: effectiveOffcuts,
      initialParts: activeParts,
      initialCustomUnits: effectiveCustomUnits,
      sawState,
      openLibrary: studioOpenLibrary,
      initialCategory: studioInitialCategory ?? undefined,
      studioSnapshot: studioSnapshot ?? undefined,
      restoreToken: draftRestoreToken ?? 0,
    }),
    [
      orderCode,
      displayProjectTitle,
      orderName,
      productType,
      technicalReadinessStatus,
      hardwareScope,
      displayCustomerName,
      customerContext,
      bodyMaterial,
      doorMaterial,
      edgePvc,
      warehouseId,
      currencyContext,
      sheetStockPool,
      effectiveOffcuts,
      activeParts,
      effectiveCustomUnits,
      sawState,
      studioOpenLibrary,
      studioInitialCategory,
      studioSnapshot,
      draftRestoreToken,
    ],
  );
  const studioContextRef = React.useRef(studioContextPayload);
  const lastSentContextSigRef = React.useRef<string>("");
  const lastSentInitTokenRef = React.useRef<number>(draftRestoreToken ?? 0);
  const verifiedStudioOriginRef = React.useRef<string>("");

  React.useEffect(() => {
    onStudioSyncRef.current = onStudioSync;
    studioContextRef.current = studioContextPayload;
  }, [onStudioSync, studioContextPayload]);

  const buildContextUpdateSig = React.useCallback(
    (ctx: typeof studioContextPayload) =>
      JSON.stringify({
        apiBaseUrl: ctx.apiBaseUrl,
        authToken: ctx.authToken ? "1" : "0",
        orderCode: ctx.orderCode,
        projectTitle: ctx.projectTitle,
        productType: ctx.productType,
        technicalReadinessStatus: ctx.technicalReadinessStatus,
        hardwareScope: ctx.hardwareScope,
        customer: ctx.customer,
        materials: ctx.materials,
        warehouseId: ctx.warehouseId,
        currency: ctx.currency,
        sheetStockLen: ctx.sheetStockPool?.length ?? 0,
        offcutsLen: ctx.offcuts?.length ?? 0,
      }),
    [],
  );

  React.useEffect(() => {
    if (!visitedModes.has("studio_3d")) return;

    const handleStudioMessage = (event: MessageEvent) => {
      const targetWin = studioIframeRef.current?.contentWindow;
      if (!targetWin || event.source !== targetWin) return;
      if (!isAllowedStudioOrigin(event.origin)) return;

      const msg = event.data;
      if (!msg || typeof msg !== "object" || msg.channel !== studioChannel) return;

      if (msg.type === "KARDO_STEP2_READY") {
        const replyOrigin =
          event.origin && event.origin !== "null"
            ? event.origin
            : typeof window !== "undefined"
              ? window.location.origin
              : "";
        if (!replyOrigin || replyOrigin === "null") return;
        verifiedStudioOriginRef.current = replyOrigin;
        lastSentContextSigRef.current = buildContextUpdateSig(studioContextRef.current);
        lastSentInitTokenRef.current = studioContextRef.current.restoreToken ?? 0;
        setStudioBridgeReady(true);
        setStudioError(null);
        targetWin.postMessage(
          {
            type: "KARDO_STEP2_INIT",
            channel: studioChannel,
            payload: studioContextRef.current,
          },
          replyOrigin,
        );
        return;
      }

      if (msg.type === "KARDO_STEP2_TOGGLE_FULLSCREEN") {
        if (typeof msg.payload?.fullscreen === "boolean") {
          setIsStudioFullscreen(msg.payload.fullscreen);
        } else {
          setIsStudioFullscreen((prev) => !prev);
        }
        return;
      }

      if (msg.type === "KARDO_STEP2_ERROR") {
        const errMsg = String(msg.payload?.message || "خطای نامشخص در استودیوی کاردو دیزاین");
        setStudioError(errMsg);
        toast.error(errMsg);
        return;
      }

      if (msg.type === "KARDO_STEP2_SYNC" || msg.type === "KARDO_STEP2_COMMIT") {
        const payload = (msg.payload || {}) as KardoStep2SyncPayload;
        const incomingStudioSnapshot =
          payload.studioSnapshot && typeof payload.studioSnapshot === "object"
            ? payload.studioSnapshot
            : undefined;
        if (incomingStudioSnapshot !== undefined) {
          onStudioSnapshotChangeRef.current?.(incomingStudioSnapshot);
        }
        const incomingRaw = Array.isArray(payload.parts) ? payload.parts : [];
        const incomingCustom = Array.isArray(payload.customUnits) ? payload.customUnits : [];

        const normalizedRaw: RawPartItem[] = incomingRaw.map((raw, idx) => {
          const sanitizedSnapshot = sanitizeStudioDesignSnapshot(raw.designSnapshot);
          const lengthMm = Number(raw.length ?? raw.height ?? 0);
          const widthMm = Number(raw.width ?? 0);
          const finishedWidth = raw.finishedWidth !== undefined ? Number(raw.finishedWidth) : widthMm;
          const finishedHeight = raw.finishedHeight !== undefined ? Number(raw.finishedHeight) : lengthMm;
          const customWorkflowSteps = Array.isArray(raw.customWorkflowSteps)
            ? raw.customWorkflowSteps.map((s) => ({ ...s }))
            : undefined;
          const canonicalStationCodes = Array.isArray(raw.canonicalStationCodes)
            ? raw.canonicalStationCodes
                .map((code) => normalizeRoutingStationCode(code))
                .filter(Boolean)
            : customWorkflowSteps?.length
              ? customWorkflowSteps
                  .filter((s) => s && s.active !== false)
                  .map((s) => normalizeRoutingStationCode(s.stationCode))
                  .filter(Boolean)
              : undefined;
          const cncReasons = Array.isArray(raw.cncReasons)
            ? raw.cncReasons.map((r) => String(r)).filter(Boolean)
            : undefined;
          const isCnc =
            raw.isCnc !== undefined
              ? Boolean(raw.isCnc)
              : Boolean(
                  (sanitizedSnapshot?.cncOps && sanitizedSnapshot.cncOps.length > 0) ||
                    (canonicalStationCodes && canonicalStationCodes.includes("CNC")),
                );
          return {
            ...raw,
            id: raw.id || `studio-part-${idx + 1}`,
            baseId: raw.baseId || raw.id || `studio-part-${idx + 1}`,
            length: lengthMm,
            height: lengthMm,
            width: widthMm,
            finishedWidth,
            finishedHeight,
            edgeDeducted: Boolean(raw.edgeDeducted),
            isCnc,
            ...(cncReasons ? { cncReasons } : {}),
            ...(customWorkflowSteps ? { customWorkflowSteps } : {}),
            ...(canonicalStationCodes?.length ? { canonicalStationCodes } : {}),
            ...(sanitizedSnapshot ? { designSnapshot: sanitizedSnapshot } : {}),
          };
        });

        const normalizedCustom: CustomPartItem[] =
          incomingCustom.length > 0
            ? incomingCustom.map((u, idx) => {
                const matchingRaw = normalizedRaw.find((r) => r.id === u.id) ?? normalizedRaw[idx];
                const sanitizedSnapshot = sanitizeStudioDesignSnapshot(
                  u.designSnapshot ?? matchingRaw?.designSnapshot,
                );
                const sanitizedOps = sanitizeStudioCncOps(u.designOps ?? sanitizedSnapshot?.cncOps);
                const isBespokeSurcharge = Boolean(
                  (u as CustomPartItem & { isBespokeSurcharge?: boolean }).isBespokeSurcharge &&
                    Number(u.price) > 0,
                );
                const customWorkflowSteps = Array.isArray(u.customWorkflowSteps)
                  ? u.customWorkflowSteps.map((s) => ({ ...s }))
                  : matchingRaw?.customWorkflowSteps?.map((s) => ({ ...s }));
                const canonicalStationCodes = Array.isArray(u.canonicalStationCodes)
                  ? u.canonicalStationCodes
                      .map((code) => normalizeRoutingStationCode(code))
                      .filter(Boolean)
                  : matchingRaw?.canonicalStationCodes
                    ? [...matchingRaw.canonicalStationCodes]
                    : customWorkflowSteps?.length
                      ? customWorkflowSteps
                          .filter((s) => s && s.active !== false)
                          .map((s) => normalizeRoutingStationCode(s.stationCode))
                          .filter(Boolean)
                      : undefined;
                const cncReasons = Array.isArray(u.cncReasons)
                  ? u.cncReasons.map((r) => String(r)).filter(Boolean)
                  : matchingRaw?.cncReasons
                    ? [...matchingRaw.cncReasons]
                    : undefined;
                const isCnc =
                  u.isCnc !== undefined
                    ? Boolean(u.isCnc)
                    : matchingRaw?.isCnc !== undefined
                      ? Boolean(matchingRaw.isCnc)
                      : Boolean(
                          sanitizedOps.length > 0 ||
                            (canonicalStationCodes && canonicalStationCodes.includes("CNC")),
                        );
                return {
                  ...u,
                  id: u.id || normalizedRaw[idx]?.id || `studio-unit-${idx + 1}`,
                  price: isBespokeSurcharge ? Number(u.price) : 0,
                  ignoreSectionRun: true,
                  isCnc,
                  ...(cncReasons ? { cncReasons } : {}),
                  ...(customWorkflowSteps ? { customWorkflowSteps } : {}),
                  ...(canonicalStationCodes?.length ? { canonicalStationCodes } : {}),
                  ...(sanitizedSnapshot ? { designSnapshot: sanitizedSnapshot } : {}),
                  ...(sanitizedOps.length ? { designOps: sanitizedOps } : {}),
                  ...(sanitizedSnapshot?.readiness?.production
                    ? { designStatus: sanitizedSnapshot.readiness.production }
                    : {}),
                };
              })
            : normalizedRaw.map((p, idx) => ({
                ...rawPartToCustomPart(p, idx),
                price: 0,
                ignoreSectionRun: true,
              }));

        const hasLockedSheets =
          Array.isArray(payload.lockedNestingPlan?.sheets) &&
          payload.lockedNestingPlan.sheets.length > 0;

        const incomingLockedPlan =
          payload.lockedNestingPlan && typeof payload.lockedNestingPlan === "object"
            ? buildLockedNestingPlan({
                source: payload.lockedNestingPlan.source || "studio_3d",
                sawState: payload.lockedNestingPlan.sawState ?? sawStateRef.current,
                result: hasLockedSheets
                  ? undefined
                  : (payload.lockedNestingPlan.result ?? payload.nestingResult ?? undefined),
                sheets: payload.lockedNestingPlan.sheets,
                lockedAt: payload.lockedNestingPlan.lockedAt,
              })
            : payload.nestingResult
              ? buildLockedNestingPlan({
                  source: "studio_3d",
                  sawState: sawStateRef.current,
                  result: payload.nestingResult,
                })
              : null;

        const adaptedFromLocked = incomingLockedPlan
          ? adaptLockedPlanToNestingResult(incomingLockedPlan)
          : null;
        const effectiveIncomingNesting =
          (hasLockedSheets
            ? adaptedFromLocked
            : (adaptedFromLocked ?? payload.nestingResult)) ?? undefined;

        const accepted = onPartsChangeRef.current?.(normalizedRaw, effectiveIncomingNesting);
        if (accepted === false) {
          setStudioValidation(payload.validationSummary ?? null);
          setStudioError("مشخصات برخی قطعات ارسالی معتبر نیست و به سفارش منتقل نشد.");
          return;
        }
        setActiveParts(normalizedRaw);
        if (incomingLockedPlan?.sawState) {
          const syncedSaw = lockedSawStateToSawOptimizerState(
            incomingLockedPlan.sawState,
            sawStateRef.current,
          );
          setLocalSawState(syncedSaw);
          onSawStateChange?.(syncedSaw);
        }
        if (incomingLockedPlan) {
          onLockedNestingPlanChangeRef.current?.(incomingLockedPlan);
        }
        if (onCustomUnitsChangeRef.current) {
          onCustomUnitsChangeRef.current(normalizedCustom);
        } else {
          setLocalCustomUnits(normalizedCustom);
        }
        const isNoHardware = hardwareScopeRef.current === "NONE";
        const effectiveSuggestedMetrics = payload.suggestedMetrics
          ? {
              ...payload.suggestedMetrics,
              ...(isNoHardware ? { hingesCount: 0 } : {}),
            }
          : undefined;
        const effectiveHardwareLines = isNoHardware ? [] : payload.hardwareLines;

        setStudioValidation(payload.validationSummary ?? null);
        setStudioMetrics(effectiveSuggestedMetrics ?? null);
        setStudioError(null);

        onStudioSyncRef.current?.(
          {
            ...payload,
            parts: normalizedRaw,
            customUnits: normalizedCustom,
            ...(effectiveSuggestedMetrics ? { suggestedMetrics: effectiveSuggestedMetrics } : {}),
            ...(effectiveHardwareLines !== undefined ? { hardwareLines: effectiveHardwareLines } : {}),
            ...(incomingLockedPlan ? { lockedNestingPlan: incomingLockedPlan } : {}),
            ...(incomingStudioSnapshot !== undefined ? { studioSnapshot: incomingStudioSnapshot } : {}),
          },
          msg.type === "KARDO_STEP2_COMMIT",
        );

        if (msg.type === "KARDO_STEP2_COMMIT") {
          toast.success("طراحی ۳D و لیست برش با موفقیت به سفارش منتقل شد.");
        }
      }
    };

    window.addEventListener("message", handleStudioMessage);
    return () => {
      window.removeEventListener("message", handleStudioMessage);
    };
  }, [visitedModes, studioChannel]);

  React.useEffect(() => {
    if (!studioBridgeReady) return;
    const nextToken = draftRestoreToken ?? 0;
    if (nextToken === lastSentInitTokenRef.current) return;
    const targetWin = studioIframeRef.current?.contentWindow;
    if (!targetWin) return;
    const targetOrigin =
      verifiedStudioOriginRef.current ||
      (typeof window !== "undefined" ? window.location.origin : "");
    if (!targetOrigin || targetOrigin === "null") return;
    lastSentInitTokenRef.current = nextToken;
    lastSentContextSigRef.current = buildContextUpdateSig(studioContextRef.current);
    targetWin.postMessage(
      {
        type: "KARDO_STEP2_INIT",
        channel: studioChannel,
        payload: studioContextRef.current,
      },
      targetOrigin,
    );
  }, [studioBridgeReady, draftRestoreToken, studioChannel, buildContextUpdateSig]);

  React.useEffect(() => {
    if (!studioBridgeReady) return;
    const targetWin = studioIframeRef.current?.contentWindow;
    if (!targetWin) return;
    const sig = buildContextUpdateSig(studioContextPayload);
    if (sig === lastSentContextSigRef.current) return;
    lastSentContextSigRef.current = sig;
    const targetOrigin =
      verifiedStudioOriginRef.current ||
      (typeof window !== "undefined" ? window.location.origin : "");
    if (!targetOrigin || targetOrigin === "null") return;
    targetWin.postMessage(
      {
        type: "KARDO_STEP2_CONTEXT_UPDATE",
        channel: studioChannel,
        payload: {
          apiBaseUrl: studioContextPayload.apiBaseUrl,
          authToken: studioContextPayload.authToken,
          orderCode: studioContextPayload.orderCode,
          projectTitle: studioContextPayload.projectTitle,
          productType: studioContextPayload.productType,
          technicalReadinessStatus: studioContextPayload.technicalReadinessStatus,
          hardwareScope: studioContextPayload.hardwareScope,
          customer: studioContextPayload.customer,
          materials: studioContextPayload.materials,
          warehouseId: studioContextPayload.warehouseId,
          currency: studioContextPayload.currency,
          sheetStockPool: studioContextPayload.sheetStockPool,
          offcuts: studioContextPayload.offcuts,
        },
      },
      targetOrigin,
    );
  }, [
    studioBridgeReady,
    studioChannel,
    studioContextPayload.apiBaseUrl,
    studioContextPayload.authToken,
    studioContextPayload.orderCode,
    studioContextPayload.projectTitle,
    studioContextPayload.productType,
    studioContextPayload.technicalReadinessStatus,
    studioContextPayload.hardwareScope,
    studioContextPayload.customer,
    studioContextPayload.materials,
    studioContextPayload.warehouseId,
    studioContextPayload.currency,
    studioContextPayload.sheetStockPool,
    studioContextPayload.offcuts,
    buildContextUpdateSig,
  ]);

  const prevFullscreenSentRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    if (!studioBridgeReady) return;
    if (isStudioFullscreen === prevFullscreenSentRef.current) return;
    const targetWin = studioIframeRef.current?.contentWindow;
    if (!targetWin) return;
    const targetOrigin =
      verifiedStudioOriginRef.current ||
      (typeof window !== "undefined" ? window.location.origin : "");
    if (!targetOrigin || targetOrigin === "null") return;
    prevFullscreenSentRef.current = isStudioFullscreen;
    targetWin.postMessage(
      {
        type: "KARDO_STEP2_FULLSCREEN_STATE",
        channel: studioChannel,
        payload: { fullscreen: isStudioFullscreen },
      },
      targetOrigin,
    );
  }, [isStudioFullscreen, studioBridgeReady, studioChannel]);

  React.useEffect(() => {
    if (!isStudioFullscreen || typeof window === "undefined") return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsStudioFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isStudioFullscreen]);

  const postStudioContextPatch = React.useCallback(
    (patch: Record<string, unknown>) => {
      if (!studioBridgeReady) return false;
      const targetWin = studioIframeRef.current?.contentWindow;
      if (!targetWin) return false;
      const targetOrigin =
        verifiedStudioOriginRef.current ||
        (typeof window !== "undefined" ? window.location.origin : "");
      if (!targetOrigin || targetOrigin === "null") return false;
      targetWin.postMessage(
        {
          type: "KARDO_STEP2_CONTEXT_UPDATE",
          channel: studioChannel,
          payload: patch,
        },
        targetOrigin,
      );
      return true;
    },
    [studioBridgeReady, studioChannel],
  );

  const handleOpenStudioCategory = React.useCallback(
    (categoryId?: string | null, openLibrary = false) => {
      const nextCat = categoryId ? String(categoryId).trim() : null;
      const alreadyMounted = visitedModes.has("studio_3d");
      if (!alreadyMounted || !studioBridgeReady) {
        setStudioInitialCategory(nextCat);
        setStudioOpenLibrary(Boolean(openLibrary));
        onStep2UiStateChangeRef.current?.({
          studioInitialCategory: nextCat,
          studioOpenLibrary: Boolean(openLibrary),
        });
      } else {
        postStudioContextPatch({
          openLibrary: Boolean(openLibrary),
          ...(nextCat ? { initialCategory: nextCat } : {}),
        });
      }
      setMode("studio_3d");
    },
    [visitedModes, studioBridgeReady, postStudioContextPatch, setMode],
  );

  const handleOpenStudioLibrary = React.useCallback(() => {
    const sent = postStudioContextPatch({
      openLibrary: true,
      ...(studioInitialCategory ? { initialCategory: studioInitialCategory } : {}),
    });
    if (!sent) {
      setStudioOpenLibrary(true);
      onStep2UiStateChangeRef.current?.({ studioOpenLibrary: true });
    }
  }, [postStudioContextPatch, studioInitialCategory]);

  const studioTransferredSummary = React.useMemo(() => {
    const totalPiecesCount = activeParts.reduce(
      (sum, part) => sum + Math.max(1, Number(part.count || 1)),
      0,
    );
    const stageSet = new Set<string>();
    for (const part of activeParts) {
      const explicitRoute = resolvePieceRoute(undefined, part);
      const effectiveRoute =
        explicitRoute.length > 0
          ? explicitRoute
          : resolvePieceRoute(["SAW", "EDGE", "ASSM", "QC_PACK"], part);
      for (const code of effectiveRoute) {
        const norm = normalizeRoutingStationCode(code);
        if (norm) stageSet.add(norm);
      }
    }
    return {
      rowsCount: activeParts.length,
      totalPiecesCount,
      activeStages: sortStationCodesCanonically(Array.from(stageSet)),
    };
  }, [activeParts]);

  const initialHardwareScopeRef = React.useRef(hardwareScope);
  const studioIframeSrc = React.useMemo(() => {
    const params = new URLSearchParams();
    params.set("embed", "kardo-wizard");
    params.set("channel", studioChannel);
    if (initialHardwareScopeRef.current) {
      params.set("hardwareScope", initialHardwareScopeRef.current);
    }
    if (studioOpenLibrary) {
      params.set("openLibrary", "1");
    }
    if (studioInitialCategory) {
      params.set("category", studioInitialCategory);
    }
    return `/designer/index.html?${params.toString()}`;
  }, [studioChannel, studioOpenLibrary, studioInitialCategory]);

  return (
    <div className="space-y-4 font-sans text-foreground" dir="rtl">
      {/* نوار یکدست و ساده گام دوم */}
      <div className="relative flex flex-wrap items-center justify-between gap-2.5 rounded-[12px] border border-[var(--separator)] bg-card px-3 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">مشخصات ساخت</h2>
          {activeParts.length > 0 && (
            <span className="text-[11px] text-muted-foreground font-mono">
              · {toFa(activeParts.length)} ردیف · {toFa(totalPiecesCount)} قطعه
            </span>
          )}
        </div>

        {/* نوار تب‌های گام دوم (به ترتیب استاندارد استودیو درب و نما تا چیدمان) */}
        <div
          role="tablist"
          aria-label="روش ورود اطلاعات سفارش"
          className="inline-flex flex-wrap items-center gap-0.5 rounded-[10px] border border-[var(--separator)] bg-muted/70 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={effectiveMode === "door_facade_studio"}
            onClick={() => setMode("door_facade_studio")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-xs transition-all",
              effectiveMode === "door_facade_studio"
                ? "bg-card text-foreground font-semibold shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <DoorClosed className="size-3.5" />
            <span>استودیو درب و نما</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={effectiveMode === "studio_3d"}
            onClick={() => setMode("studio_3d")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-xs transition-all",
              effectiveMode === "studio_3d"
                ? "bg-card text-foreground font-semibold shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Box className="size-3.5" />
            <span>کاردو دیزاین ۳D</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-label="ورود سریع کلاسیک (جدول ورود سریع)"
            aria-selected={effectiveMode === "quick_entry"}
            onClick={() => setMode("quick_entry")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-xs transition-all",
              effectiveMode === "quick_entry"
                ? "bg-card text-foreground font-semibold shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Keyboard className="size-3.5" />
            <span>ورود سریع کلاسیک</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={effectiveMode === "file_import"}
            onClick={() => setMode("file_import")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-xs transition-all",
              effectiveMode === "file_import"
                ? "bg-card text-foreground font-semibold shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Upload className="size-3.5" />
            <span>ورود فایل</span>
          </button>

          {(activeParts.length > 0 || studioNestableParts.length > 0) && (
            <button
              type="button"
              role="tab"
              aria-label={`چیدمان و برش · چیدمان ورق (${toFa(
                studioNestableParts.length > 0 ? studioTotalPiecesCount : totalPiecesCount,
              )})`}
              aria-selected={effectiveMode === "nesting"}
              onClick={() => setMode("nesting")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-xs transition-all",
                effectiveMode === "nesting"
                  ? "bg-card text-foreground font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Scissors className="size-3.5" />
              <span>
                چیدمان و برش (
                {toFa(studioNestableParts.length > 0 ? studioTotalPiecesCount : totalPiecesCount)})
              </span>
            </button>
          )}
        </div>

        {/* انتخابگر ساده وضعیت سفارش */}
        <div className="relative flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label="تنظیمات وضعیت سفارش"
            aria-expanded={readinessMenuOpen}
            title="وضعیت سفارش (آماده ساخت، همکار، برآورد تخمینی)"
            onClick={() => setReadinessMenuOpen((prev) => !prev)}
            className="h-8 rounded-[8px] px-2.5 text-[11px] font-medium gap-1.5 border-[var(--separator)]"
          >
            <span className="text-muted-foreground hidden sm:inline">وضعیت:</span>
            <span className="font-semibold text-foreground">
              {technicalReadinessStatus === "COLLABORATOR_DIMENSIONS"
                ? "ابعاد همکار"
                : technicalReadinessStatus === "PRELIMINARY_ESTIMATE"
                  ? "برآورد تخمینی"
                  : "آماده ساخت"}
            </span>
            <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", readinessMenuOpen && "rotate-180")} />
          </Button>

          {readinessMenuOpen && (
            <div
              role="menu"
              data-testid="step2-readiness-menu"
              className="absolute end-0 top-9 z-30 w-72 rounded-[12px] border border-[var(--separator-strong)] bg-popover p-1.5 shadow-md space-y-0.5"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                وضعیت آمادگی فنی سفارش
              </div>
              {READINESS_OPTIONS.map((st) => {
                const Icon = st.icon;
                const isSelected =
                  technicalReadinessStatus === st.id ||
                  (!technicalReadinessStatus && st.id === "READY_DESIGN");
                return (
                  <button
                    key={st.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setTechnicalReadinessStatus(st.id);
                      setReadinessMenuOpen(false);
                    }}
                    className={cn(
                      "w-full rounded-[8px] p-2 text-start transition-colors flex items-start gap-2.5",
                      isSelected ? "bg-muted text-foreground" : "hover:bg-muted/50",
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0 mt-0.5", isSelected ? "text-primary" : "text-muted-foreground")} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="font-semibold text-xs text-foreground flex items-center justify-between gap-2">
                        <span>{st.title}</span>
                        {isSelected && <Check className="size-3.5 text-primary shrink-0" />}
                      </div>
                      <div className="text-[11px] text-muted-foreground leading-snug">{st.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* نوار اختصاصی ابعاد همکار */}
      {technicalReadinessStatus === "COLLABORATOR_DIMENSIONS" && (
        <div
          data-testid="collaborator-dimensions-strip"
          className="rounded-[12px] border border-[var(--separator)] bg-card px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Layers className="size-3.5 text-primary shrink-0" />
            <span>اندازه‌های دریافتی از همکار فعال است (بدون اندازه‌گیری مجدد کارگاه)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={collaboratorRefNote}
              onChange={(e) => {
                const next = e.target.value;
                setCollaboratorRefNote(next);
                onStep2UiStateChangeRef.current?.({ collaboratorRefNote: next });
              }}
              placeholder="نام / کد همکار..."
              aria-label="نام همکار ارائه‌دهنده ابعاد"
              className="h-7.5 w-48 text-[11px] rounded-[8px]"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setTechnicalReadinessStatus("READY_DESIGN")}
              className="h-7.5 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            >
              بازگشت به آماده ساخت
            </Button>
          </div>
        </div>
      )}

      {/* هشدار و فرم برآورد اولیه */}
      {activeParts.length > 0 && technicalReadinessStatus === "PRELIMINARY_ESTIMATE" && (
        <div
          role="alert"
          className="p-3 rounded-[12px] border border-amber-500/30 bg-amber-500/[0.06] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="size-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-semibold text-foreground">
                {toFa(activeParts.length)} ردیف ({toFa(totalPiecesCount)} قطعه) در حالت «برآورد اولیه و تخمینی» است
              </div>
              <p className="text-[11px] text-muted-foreground">
                فقط پیش‌فاکتور تخمینی ثبت می‌شود و دستور برش نهایی صادر نمی‌گردد.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setTechnicalReadinessStatus("READY_DESIGN");
              toast.success("وضعیت سفارش به «طرح و نقشه آماده ساخت» تبدیل شد.");
            }}
            className="h-8 rounded-[8px] text-xs font-semibold shrink-0 gap-1.5"
          >
            <CheckCircle2 className="size-3.5 text-emerald-600" />
            <span>تبدیل به طرح آماده ساخت</span>
          </Button>
        </div>
      )}

      {technicalReadinessStatus === "PRELIMINARY_ESTIMATE" && (() => {
          const activeEstimateType: Exclude<ProductType, ""> = productType || "CABINET";
          const estimateTabs: Array<{ id: Exclude<ProductType, "">; label: string }> = [
            { id: "CABINET", label: "کابینت آشپزخانه" },
            { id: "DOOR", label: "درب اتاق و لابی" },
            { id: "FACADE", label: "نما، ستون و قوس" },
            { id: "CLOSET", label: "کمد و کلوزت" },
            { id: "DESK", label: "میز و کنسول" },
            { id: "CUSTOM", label: "سازه سفارشی" },
          ];
          return (
            <div className="p-4 rounded-[14px] border border-[var(--separator)] bg-card text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Calculator className="size-3.5 text-muted-foreground shrink-0" />
                  <span>برآورد اولیه و تخمینی: متراژ یا ابعاد حدودی را وارد کنید.</span>
                </div>
                <span className="text-[11px] text-muted-foreground">ابعاد تخمینی</span>
              </div>

              <div className="inline-flex flex-wrap items-center gap-0.5 rounded-[10px] border border-[var(--separator)] bg-muted/70 p-0.5">
                {estimateTabs.map((tab) => {
                  const isActive = activeEstimateType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleProductTypeChange(tab.id)}
                      className={cn(
                        "px-2.5 py-1 rounded-[8px] text-[11px] transition-all",
                        isActive
                          ? "bg-card text-foreground font-semibold shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeEstimateType === "CABINET" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="text-[11px] font-bold block mb-1">متراژ حدودی زمینی (متر):</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.5"
                      value={baseLengthM || ""}
                      onChange={(e) => {
                        handleProductTypeChange("CABINET");
                        setBaseLengthM(Math.max(0, Number(e.target.value) || 0));
                      }}
                      placeholder="مثلاً 4"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-1">متراژ حدودی هوایی (متر):</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.5"
                      value={wallLengthM || ""}
                      onChange={(e) => {
                        handleProductTypeChange("CABINET");
                        setWallLengthM(Math.max(0, Number(e.target.value) || 0));
                      }}
                      placeholder="مثلاً 3"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {(activeEstimateType === "DOOR" || activeEstimateType === "FACADE") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="text-[11px] font-bold block mb-1">تعداد لنگه حدودی (عدد):</label>
                    <Input
                      type="number"
                      min={0}
                      step="1"
                      value={doorCount || ""}
                      onChange={(e) => {
                        const count = Math.max(0, Math.round(Number(e.target.value) || 0));
                        handleProductTypeChange("DOOR");
                        setDoorCount(count);
                        if (count > 0) {
                          if (!doorWidthMm) setDoorWidthMm(900);
                          if (!doorHeightMm) setDoorHeightMm(2100);
                        }
                      }}
                      placeholder="مثلاً 4"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold block mb-1">عرض حدودی (mm):</label>
                      <Input
                        type="number"
                        min={0}
                        step="10"
                        value={doorWidthMm || ""}
                        onChange={(e) => {
                          handleProductTypeChange("DOOR");
                          setDoorWidthMm(Math.max(0, Number(e.target.value) || 0));
                        }}
                        placeholder="900"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold block mb-1">ارتفاع حدودی (mm):</label>
                      <Input
                        type="number"
                        min={0}
                        step="10"
                        value={doorHeightMm || ""}
                        onChange={(e) => {
                          handleProductTypeChange("DOOR");
                          setDoorHeightMm(Math.max(0, Number(e.target.value) || 0));
                        }}
                        placeholder="2100"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeEstimateType === "CLOSET" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="text-[11px] font-bold block mb-1">طول حدودی کمد (متر):</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.5"
                      value={closetLengthM || ""}
                      onChange={(e) => {
                        const len = Math.max(0, Number(e.target.value) || 0);
                        handleProductTypeChange("CLOSET");
                        setClosetLengthM(len);
                        if (len > 0 && !closetHeightM) {
                          setClosetHeightM(2.4);
                        }
                      }}
                      placeholder="مثلاً 3"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-1">ارتفاع حدودی کمد (متر):</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.1"
                      value={closetHeightM || ""}
                      onChange={(e) => {
                        handleProductTypeChange("CLOSET");
                        setClosetHeightM(Math.max(0, Number(e.target.value) || 0));
                      }}
                      placeholder="مثلاً 2.4"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {activeEstimateType === "DESK" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="text-[11px] font-bold block mb-1">طول حدودی میز (سانتی‌متر):</label>
                    <Input
                      type="number"
                      min={0}
                      step="5"
                      value={deskLengthCm || ""}
                      onChange={(e) => {
                        const len = Math.max(0, Number(e.target.value) || 0);
                        handleProductTypeChange("DESK");
                        setDeskLengthCm(len);
                        if (len > 0 && !deskWidthCm) {
                          setDeskWidthCm(70);
                        }
                      }}
                      placeholder="مثلاً 160"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-1">عرض حدودی میز (سانتی‌متر):</label>
                    <Input
                      type="number"
                      min={0}
                      step="5"
                      value={deskWidthCm || ""}
                      onChange={(e) => {
                        handleProductTypeChange("DESK");
                        setDeskWidthCm(Math.max(0, Number(e.target.value) || 0));
                      }}
                      placeholder="مثلاً 70"
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {activeEstimateType === "CUSTOM" && (
                <div className="pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMode("quick_entry")}
                    className="justify-start gap-2 rounded-xl text-xs font-bold bg-background"
                  >
                    <Keyboard className="size-3.5 text-primary" />
                    <span>ثبت قطعات تخمینی در جدول ورود سریع</span>
                  </Button>
                </div>
              )}
            </div>
          );
        })()}

      {/* نوار آرام پیشنهاد بازیافت پرتی انبار */}
      {offcutMatchBannerData && (
        <div
          role="status"
          data-testid="step2-offcut-banner"
          className="rounded-[12px] border border-[var(--separator)] bg-card px-3.5 py-2.5 space-y-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <div className="size-8 rounded-[8px] bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Recycle className="size-4" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-foreground flex flex-wrap items-center gap-2">
                  <span>
                    پیشنهاد هوشمند بازیافت پرتی انبار: {toFa(offcutMatchBannerData.reusedPartsCount)} قطعه از{" "}
                    {toFa(offcutMatchBannerData.reusedOffcutsCount)} پرتی موجود قابل برش است
                  </span>
                  {offcutMatchBannerData.savedSheetsCount > 0 && (
                    <span className="rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-semibold">
                      صرفه‌جویی {toFa(offcutMatchBannerData.savedSheetsCount)} ورق نو
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {sawState.useOffcutsFirst
                    ? `اولویت مصرف پرتی فعال است (مساحت بازیافتی: ${toFa(offcutMatchBannerData.reusedAreaM2)} m²).`
                    : "مصرف خودکار پرتی خاموش است."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!sawState.useOffcutsFirst ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleSawStateChange({ ...sawState, useOffcutsFirst: true })}
                  className="h-7.5 rounded-[8px] text-[11px] font-medium gap-1.5"
                >
                  <Recycle className="size-3.5" />
                  <span>فعال‌سازی مصرف پرتی‌ها</span>
                </Button>
              ) : effectiveMode !== "nesting" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setMode("nesting")}
                  className="h-7.5 rounded-[8px] text-[11px] font-medium gap-1.5"
                >
                  <Scissors className="size-3.5" />
                  <span>مشاهده چیدمان روی پرتی‌ها</span>
                </Button>
              ) : (
                <span className="text-[11px] text-muted-foreground font-medium">
                  متصل به نقشه برش
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {offcutMatchBannerData.reusedOffcuts.map((off) => (
              <div
                key={off.id}
                className="inline-flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--separator)] bg-muted/35 px-2.5 py-1 text-[11px]"
              >
                <span className="font-mono font-semibold text-foreground">{off.barcode}</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <MapPin className="size-3" />
                  <span>{off.shelfLocation ? `قفسه ${off.shelfLocation}` : "بدون قفسه"}</span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {toFa(off.width)}×{toFa(off.height)} mm
                </span>
                <span className="text-[10px] text-muted-foreground">
                  · {toFa(off.partsCount)} قطعه
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* نمای ساده انتخاب روش ورود مشخصات */}
      {effectiveMode === "question" && (
        <div className="mx-auto max-w-3xl min-h-[340px] flex flex-col justify-center py-8 space-y-5">
          <div className="text-center space-y-1">
            <h3 className="text-sm font-semibold text-foreground">
              روش ورود مشخصات ساخت
            </h3>
            <p className="text-xs text-muted-foreground">
              یکی از مسیرهای زیر را برای ثبت قطعات انتخاب کنید.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              data-testid="step2-card-door-facade-studio"
              onClick={() => setMode("door_facade_studio")}
              className="group p-4 rounded-[14px] border border-[var(--separator)] bg-card hover:bg-muted/35 hover:border-foreground/20 text-start transition-colors flex flex-col items-start gap-3"
            >
              <div className="size-9 rounded-[10px] bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <DoorClosed className="size-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">استودیو درب و نما</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  طراحی مهندسی درب، نما، ستون و قوس با کنترل ۲D/۳D و BOM دقیق
                </p>
              </div>
            </button>

            <button
              type="button"
              data-testid="step2-card-studio"
              onClick={() => handleOpenStudioCategory(null, false)}
              className="group p-4 rounded-[14px] border border-[var(--separator)] bg-card hover:bg-muted/35 hover:border-foreground/20 text-start transition-colors flex flex-col items-start gap-3"
            >
              <div className="size-9 rounded-[10px] bg-muted/70 text-foreground flex items-center justify-center">
                <Box className="size-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">کاردو دیزاین ۳D</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  طراحی سه‌بعدی و کاتالوگ کابینت، کمد و درب با خروجی برش
                </p>
              </div>
            </button>

            <button
              type="button"
              data-testid="step2-card-quick-entry"
              onClick={() => setMode("quick_entry")}
              className="group p-4 rounded-[14px] border border-[var(--separator)] bg-card hover:bg-muted/35 hover:border-foreground/20 text-start transition-colors flex flex-col items-start gap-3"
            >
              <div className="size-9 rounded-[10px] bg-muted/70 text-foreground flex items-center justify-center">
                <Keyboard className="size-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">جدول ورود سریع</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  تایپ مستقیم ابعاد، کد طرح، گازور و پیش‌نمایش زنده
                </p>
              </div>
            </button>

            <button
              type="button"
              data-testid="step2-card-file-import"
              onClick={() => setMode("file_import")}
              className="group p-4 rounded-[14px] border border-[var(--separator)] bg-card hover:bg-muted/35 hover:border-foreground/20 text-start transition-colors flex flex-col items-start gap-3"
            >
              <div className="size-9 rounded-[10px] bg-muted/70 text-foreground flex items-center justify-center">
                <Upload className="size-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">ورود فایل</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  بارگذاری اکسل (XLSX / CSV) یا فایل نقشه DXF و ArtCAM
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* استودیو درب، نما، ستون و قوس (Phase 2) */}
      {effectiveMode === "door_facade_studio" && (
        <StudioErrorBoundary>
          <DoorFacadeStudio
            orderId={orderId}
            projectTitle={displayProjectTitle || undefined}
            onProjectTitleChange={onProjectTitleChange}
            customerName={displayCustomerName || undefined}
            autosaveStatus={studioAutosaveStatus}
            onEnterNesting={() => setMode("nesting")}
            stage2DSlot={<StudioStage2D />}
            inspectorSlot={<StudioInspector orderId={orderId} />}
            viewer3DSlot={
              <StudioErrorBoundary>
                <StudioViewer3DLazy />
              </StudioErrorBoundary>
            }
            has3DViewer
          />
        </StudioErrorBoundary>
      )}

      {/* حالت استودیو کامل طراحی آشپزخانه و ۳D کاردو دیزاین (iframe) */}
      {visitedModes.has("studio_3d") && (
        <div
          data-testid="studio-3d-container"
          data-fullscreen={isStudioFullscreen ? "true" : "false"}
          className={cn(
            isStudioFullscreen
              ? "fixed inset-0 z-[90] bg-background p-0 flex flex-col gap-0"
              : "space-y-3",
            effectiveMode !== "studio_3d" && "hidden",
          )}
          hidden={effectiveMode !== "studio_3d"}
        >
          <div
            data-testid="studio-3d-status-bar"
            className={cn(
              isStudioFullscreen
                ? "fixed bottom-3 left-3 z-[95] shrink-0"
                : "shrink-0 rounded-[12px] border border-[var(--separator)] bg-card px-3.5 py-2 text-xs space-y-2",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={cn("flex flex-wrap items-center gap-2", isStudioFullscreen && "hidden")}>
                <Box className="size-3.5 text-muted-foreground" />
                <span className="font-semibold text-foreground">استودیوی کاردو دیزاین</span>
                {(displayProjectTitle || displayCustomerName) && (
                  <div
                    data-testid="studio-project-customer-meta"
                    className="flex flex-wrap items-center gap-1.5 rounded-[8px] border border-[var(--separator)] bg-muted/40 px-2 py-0.5 text-xs font-medium text-foreground"
                  >
                    {displayProjectTitle && <span>پروژه: {displayProjectTitle}</span>}
                    {displayProjectTitle && displayCustomerName && (
                      <span className="text-muted-foreground">·</span>
                    )}
                    {displayCustomerName && <span>کارفرما: {displayCustomerName}</span>}
                  </div>
                )}
                <span
                  className={cn(
                    "text-[11px] font-medium",
                    studioBridgeReady
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-amber-700 dark:text-amber-300",
                  )}
                >
                  {studioBridgeReady ? "متصل" : "در حال آماده‌سازی..."}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <Button
                  type="button"
                  variant={isStudioFullscreen ? "default" : "outline"}
                  size="sm"
                  data-testid="studio-fullscreen-toggle"
                  aria-pressed={isStudioFullscreen}
                  onClick={() => setIsStudioFullscreen((prev) => !prev)}
                  className="h-7.5 rounded-[8px] text-[11px] font-medium gap-1.5"
                >
                  {isStudioFullscreen ? (
                    <>
                      <Minimize2 className="size-3.5" />
                      <span>خروج از تمام صفحه</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="size-3.5" />
                      <span>تمام صفحه</span>
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenStudioLibrary}
                  className={cn(
                    "h-7.5 rounded-[8px] text-[11px] font-medium gap-1.5",
                    isStudioFullscreen && "hidden",
                  )}
                >
                  <BookOpen className="size-3.5" />
                  <span>باز کردن کتابخانه یونیت‌ها</span>
                </Button>
                {!isStudioFullscreen && studioValidation && (
                  <Badge
                    variant={studioValidation.blockers > 0 ? "destructive" : "outline"}
                    className="text-[10px] font-mono"
                  >
                    {studioValidation.blockers > 0
                      ? `${toFa(studioValidation.blockers)} خطای طراحی`
                      : studioValidation.warnings > 0
                        ? `${toFa(studioValidation.warnings)} هشدار`
                        : "اعتبارسنجی سالم"}
                  </Badge>
                )}
                {!isStudioFullscreen && studioMetrics && (
                  <span className="text-[11px] font-mono text-muted-foreground">
                    بدنه: {toFa(studioMetrics.bodySheets)} · درب: {toFa(studioMetrics.doorSheets)} · نوار: {toFa(studioMetrics.pvcMeters)}m
                  </span>
                )}
              </div>
            </div>

            {!isStudioFullscreen && studioTransferredSummary.rowsCount > 0 && (
              <div
                data-testid="studio-transferred-summary"
                className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--separator)]"
              >
                <span className="rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-semibold">
                  قطعات منتقل‌شده: {toFa(studioTransferredSummary.totalPiecesCount)} عدد ({toFa(studioTransferredSummary.rowsCount)} ردیف)
                </span>
                <span className="text-[11px] text-muted-foreground mr-1">
                  مراحل کارگاهی:
                </span>
                {studioTransferredSummary.activeStages.map((stageCode) => (
                  <Badge
                    key={stageCode}
                    variant="outline"
                    data-testid={`studio-stage-badge-${stageCode}`}
                    className={cn(
                      "text-[10px] font-medium",
                      getStudioStageBadgeClass(stageCode),
                    )}
                  >
                    {getStationShortLabelFa(stageCode)}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {studioError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 font-semibold"
            >
              {studioError}
            </div>
          )}

          <div
            className={cn(
              "overflow-hidden bg-background",
              isStudioFullscreen
                ? "flex-1 min-h-0 flex flex-col rounded-none border-0 shadow-none"
                : "rounded-2xl border border-border shadow-sm",
            )}
          >
            <iframe
              ref={studioIframeRef}
              title="طراحی کامل آشپزخانه و 3D (کاردو دیزاین)"
              src={studioIframeSrc}
              className={cn(
                "border-0 block",
                isStudioFullscreen ? "flex-1 w-full h-full" : "w-full h-[760px] min-h-[620px]",
              )}
            />
          </div>
        </div>
      )}

      {/* حالت یکپارچه ورود فایل (اکسل یا CAD/DXF) */}
      {visitedModes.has("file_import") && (
        <div
          className={cn("space-y-3", effectiveMode !== "file_import" && "hidden")}
          hidden={effectiveMode !== "file_import"}
        >
          <div className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--separator)] bg-muted/60 p-0.5">
            <button
              type="button"
              onClick={() => {
                setFileImportTab("excel");
                onStep2UiStateChangeRef.current?.({ fileImportTab: "excel" });
                if (mode === "dxf_import") setMode("file_import");
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-bold transition-all",
                activeFileTab === "excel"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <FileSpreadsheet className="size-3.5 text-emerald-600" />
              <span>اکسل (XLSX / CSV / Paste)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFileImportTab("dxf");
                onStep2UiStateChangeRef.current?.({ fileImportTab: "dxf" });
                if (mode === "excel_import") setMode("file_import");
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-bold transition-all",
                activeFileTab === "dxf"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <FileCode className="size-3.5 text-indigo-600" />
              <span>فایل نقشه (DXF / ArtCAM / GC)</span>
            </button>
          </div>

          {activeFileTab === "excel" ? (
            <ExcelImportCard
              existingPartsCount={activeParts.length}
              onPreviewChange={handleExcelPreview}
              onImport={(importedParts) => {
                latestExcelPreviewRef.current = null;
                onExcelPreviewChange?.(null);
                handleNestingReady(importedParts);
              }}
              onAppend={(importedParts) => {
                latestExcelPreviewRef.current = null;
                onExcelPreviewChange?.(null);
                handleAppendParts(importedParts);
              }}
              onCancel={() => setMode("question")}
            />
          ) : (
            <DxfImportCard
              existingPartsCount={activeParts.length}
              onPreviewChange={handleDxfPreview}
              onImport={(importedParts) => {
                latestDxfPreviewRef.current = null;
                onDxfPreviewChange?.(null);
                handleNestingReady(importedParts);
              }}
              onAppend={(importedParts) => {
                latestDxfPreviewRef.current = null;
                onDxfPreviewChange?.(null);
                handleAppendParts(importedParts);
              }}
              onCancel={() => setMode("question")}
            />
          )}
        </div>
      )}

      {/* حالت جدول ورود سریع با کیبورد */}
      {effectiveMode === "quick_entry" && (
        <QuickEntryGrid
          readPartsRef={gridPartsRef}
          readDraftSnapshotRef={readQuickEntrySnapshotRef}
          initialParts={activeParts}
          initialDraftSnapshot={quickEntryDraftSnapshot}
          draftRestoreToken={draftRestoreToken}
          onRowsChange={handleQuickGridLiveChange}
          onDraftSnapshotChange={onQuickEntryDraftSnapshotChange}
          onDirectNesting={handleNestingReady}
          defaultRalColor={step2RalValue}
          onRalColorChange={handleStep2RalChange}
        />
      )}

      {/* حالت چیدمان بهینه روی ورق (Nesting) */}
      {effectiveMode === "nesting" && (
        <NestingPanel
          parts={nestingPanelParts}
          orderName={orderName}
          orderCode={orderCode}
          availableOffcuts={effectiveOffcuts}
          cutPartsStatus={cutPartsStatus}
          onCutPart={handleCutPart}
          onNestingChange={handleNestingPanelChange}
          sawState={sawState}
          onSawStateChange={handleSawStateChange}
        />
      )}

      {/* نوار تطبیق خودکار متریال با انبار */}
      {activeParts.length > 0 && rawMaterialGroups.length > 0 && (
        effectiveMode === "quick_entry" && !showQuickEntryMaterialMapping ? (
          <section
            data-testid="step2-material-mapping-collapsed"
            className="rounded-[12px] border border-[var(--separator)] bg-card px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <Boxes className="size-3.5 text-foreground shrink-0" />
              <span className="font-semibold text-foreground">
                تطبیق جنس با انبار ({toFa(rawMaterialGroups.length)} جنس)
              </span>
              <span className="text-[11px]">
                · {toFa(rawMaterialGroups.filter((g) => Boolean(g.matchedProductId)).length)} از {toFa(rawMaterialGroups.length)} متصل
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowQuickEntryMaterialMapping(true)}
              className="h-7 px-2 text-[11px] font-medium text-primary hover:bg-primary/10 rounded-[8px] gap-1"
            >
              <span>باز کردن تطبیق انبار</span>
              <ChevronDown className="size-3.5" />
            </Button>
          </section>
        ) : (
        <section
          data-testid="step2-material-mapping"
          className="rounded-[14px] border border-[var(--separator)] bg-card p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <Boxes className="size-3.5 text-muted-foreground" />
              <span>تطبیق جنس و ورق‌های سفارش با انبار ({toFa(rawMaterialGroups.length)} جنس)</span>
            </span>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span>
                {toFa(rawMaterialGroups.filter((g) => Boolean(g.matchedProductId)).length)} از {toFa(rawMaterialGroups.length)} متصل
              </span>
              {effectiveMode === "quick_entry" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowQuickEntryMaterialMapping(false)}
                  className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
                >
                  <span>بستن</span>
                  <ChevronUp className="size-3" />
                </Button>
              )}
            </div>
          </div>

          <div className="divide-y divide-[var(--separator)] rounded-[10px] border border-[var(--separator)]">
            {rawMaterialGroups.map((grp) => {
              const mp = grp.matchedProduct;
              const isMatched = Boolean(grp.matchedProductId);
              const isEditing = !isMatched || editingMaterialKey === grp.key;
              const metaDetails = [
                mp?.dimensions ? `ابعاد: ${mp.dimensions}` : null,
                mp?.material ? `جنس: ${mp.material}` : null,
                mp?.color ? `رنگ: ${mp.color}` : null,
                mp?.thicknessMm != null ? `ضخامت: ${toFa(mp.thicknessMm)} mm` : null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <div
                  key={grp.key}
                  data-testid={`material-map-row-${grp.key}`}
                  className="px-3 py-2 text-xs"
                >
                  {!isEditing && isMatched ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-medium text-emerald-700 dark:text-emerald-300">
                          ✅ {grp.rawMaterial} ({toFa(grp.thicknessMm)} میل) ← {grp.matchedProductName || grp.matchedProductId}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          ({toFa(grp.totalPieces)} قطعه)
                        </span>
                        {metaDetails && (
                          <span className="text-[11px] text-muted-foreground">
                            · {metaDetails}
                          </span>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingMaterialKey(grp.key)}
                        className="h-7 px-2 text-[11px] font-medium text-primary hover:bg-primary/10 rounded-[8px] shrink-0"
                      >
                        تغییر
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="flex items-center gap-1.5 shrink-0 font-medium text-foreground">
                        <span>{grp.rawMaterial}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          ({toFa(grp.thicknessMm)} mm · {toFa(grp.totalPieces)} قطعه)
                        </span>
                      </div>

                      <div className="flex-1 min-w-[200px]">
                        <ProductSearchSelect
                          value={grp.matchedProductId}
                          placeholder="انتخاب کالای متناظر در انبار..."
                          initialProduct={grp.initialProduct ?? null}
                          onChange={(p) => handleMapGroupToProduct(grp.rawMaterial, grp.thicknessMm, p)}
                        />
                      </div>

                      {isMatched && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingMaterialKey(null)}
                          className="h-7 px-2 text-[11px] text-muted-foreground shrink-0"
                        >
                          بستن
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        )
      )}
    </div>
  );
}
