"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  Filter,
  Layers,
  Loader2,
  Package,
  Printer,
  RotateCcw,
  Save,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { faToEn, toFa } from "@/lib/format";
import { getDesignTemplates, saveDesignTemplate } from "@/lib/api";
import type { DesignTemplateRow } from "@/lib/types";

import { DesignPreview, STANDARD_CABINET_DOOR_REF } from "./design-preview";
import { PlusChoobDoorGallery } from "./door-catalog-photo";
import { RalColorSection, type ColorAssignmentMode } from "./ral-color-section";
import { filterPlusChoobDoors, type PlusChoobDoorEntry } from "@/lib/plus-choob-catalog";
import { ARSHAM_CATALOG } from "@/lib/arsham-catalog";
import {
  applyTechnicalProfile,
  buildTemplate,
  DEFAULT_COLOR_PALETTE,
  downloadDesignDxf,
  downloadOperationsSheet,
  evaluateReadiness,
  familyLabel,
  getTemplate,
  listTemplates,
  parseGrooveLines,
  printOperationsSheet,
  resolveColorSlot,
  styleLabel,
  toAppliedParts,
} from "@/lib/design-library";
import type { AppliedDesignPart } from "@/lib/design-library/apply";
import type {
  CadBitType,
  ColorSlotId,
  DesignBuild,
  DesignParamSpec,
  FacadeStyle,
  GrooveLineSpec,
  ParamValue,
  ProductFamily,
  ReadinessIssue,
  TechnicalApproval,
  TemplateSource,
  UnitLeafConfig,
} from "@/lib/design-library/types";

export type DesignLibraryPart = AppliedDesignPart & {
  doorModelCode?: string;
  ralCode?: string;
  ralNameFa?: string;
  colorAssignMode?: ColorAssignmentMode;
  isCnc?: boolean;
  notes?: string;
};

interface GalleryItem {
  key: string;
  code: string;
  baseCode: string | null;
  nameFa: string;
  family: ProductFamily;
  style: DesignBuild["style"];
  version: string;
  description: string;
  productTypes: ProductFamily[];
  tags: string[];
  params: Record<string, ParamValue>;
  leafConfigs?: Record<string, UnitLeafConfig>;
  source: TemplateSource;
  isServer: boolean;
  serverId?: string;
  staticBuild?: DesignBuild;
  /** تصویر تک‌قطعهٔ کارت (مسیر عمومی یا URL) */
  image?: string;
  /** عکس‌های آشپزخانهٔ مرجع */
  referenceImages?: string[];
  /** وضعیت تصویر */
  imageStatus?: "OBSERVED_SINGLE_DOOR" | "RECONSTRUCTED_DISPLAY" | "REVIEW_PENDING";
  reviewNote?: string;
}

function builtInItems(): GalleryItem[] {
  const base = listTemplates().map((t) => ({
    key: `builtin:${t.code}`,
    code: t.code,
    baseCode: t.code,
    nameFa: t.nameFa,
    family: t.family,
    style: t.style,
    version: t.version,
    description: t.description,
    productTypes: t.productTypes,
    tags: t.tags,
    params: { ...t.defaults },
    source: t.source,
    isServer: false,
  }));
  const arsham = ARSHAM_CATALOG.map((e) => {
    const tmpl = getTemplate(e.baseCode);
    return {
      key: `arsham:${e.code}`,
      code: e.code,
      baseCode: e.baseCode,
      nameFa: e.nameFa,
      family: e.family,
      style: e.style,
      version: "1.0.0",
      description: e.description,
      productTypes: [e.family],
      tags: e.tags,
      params: { ...(tmpl?.defaults ?? {}), ...(e.params ?? {}) },
      source: {
        kind: "REFERENCE_IMAGE" as const,
        label: "آرشام دکور (کاتالوگ تصویری)",
        author: "آرشام دکور",
        license: "مرجع تصویری (بازتوزیع نشده)",
        url: e.sourceUrl,
        attributionRequired: true,
        redistributable: false,
        note: e.reviewNote,
      },
      isServer: false,
      image: e.image,
      referenceImages: e.referenceImages,
      imageStatus: e.imageStatus,
      reviewNote: e.reviewNote,
    };
  });
  return [...base, ...arsham];
}

function serverItem(row: DesignTemplateRow): GalleryItem {
  const base = getTemplate(row.baseCode || row.code);
  const specObj = (row.spec as Record<string, unknown> | null) ?? null;
  return {
    key: `server:${row.id}`,
    code: row.code,
    baseCode: base?.code ?? row.baseCode ?? null,
    nameFa: row.nameFa,
    family: (row.family as ProductFamily) || "DOOR",
    style: (row.style as DesignBuild["style"]) || "FLAT",
    version: row.version || "1.0.0",
    description: row.description || "الگوی ذخیره‌شدهٔ کارگاه",
    productTypes: (row.productTypes as ProductFamily[]) || [],
    tags: row.tags || [],
    params: { ...(row.defaults as Record<string, ParamValue>) },
    leafConfigs: (specObj?.leafConfigs as Record<string, UnitLeafConfig> | undefined) ?? undefined,
    source: {
      kind: (row.sourceKind as TemplateSource["kind"]) || "KARDO_ORIGINAL",
      label: row.sourceLabel || "الگوی کارگاه",
      author: row.createdByName || "کارگاه",
      license: row.license || "الگوی کارگاه",
      url: row.sourceUrl || undefined,
      attributionRequired: false,
      redistributable: true,
    },
    isServer: true,
    serverId: row.id,
    staticBuild: row.baseCode ? undefined : ((row.spec as unknown as DesignBuild) ?? undefined),
  };
}

function readinessBadge(build: DesignBuild | null) {
  if (!build) return null;
  if (build.readiness.production === "PRODUCTION_READY") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
        <ShieldCheck className="size-3" /> آمادهٔ تولید
      </span>
    );
  }
  if (build.readiness.design === "BLOCKED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
        <ShieldAlert className="size-3" /> دارای خطای هندسی/تداخل
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
      <ShieldAlert className="size-3" /> آمادهٔ طراحی (نیازمند تأیید CNC)
    </span>
  );
}

function paramsWithDefaultDims(
  item: GalleryItem | null,
  width: number,
  height: number,
  thickness: number,
): Record<string, ParamValue> {
  if (!item) return {};
  const next = { ...item.params };
  if (item.family === "DOOR" && width > 0) {
    next.width = width;
    if (height > 0) next.height = height;
    if (thickness > 0) next.thickness = thickness;
  }
  return next;
}

/** فیلتر هوشمند پارامترها بر اساس سبک مدل تا فقط گزینه‌های مرتبط در فرم اصلی نمایش داده شوند */
function isParamRelevant(
  spec: DesignParamSpec,
  style: FacadeStyle,
  params: Record<string, ParamValue>,
  showAdvanced: boolean,
): boolean {
  const isFramed =
    style === "SHAKER" ||
    style === "SHAKER_CNC" ||
    style === "DOUBLE_FRAME" ||
    style === "GLASS" ||
    style === "LOUVER_SLAT";
  const isGrooved =
    style === "GROOVE_V" ||
    style === "GROOVE_H" ||
    style === "FLUTED" ||
    style === "DECOR_COLUMN" ||
    style === "SHAKER" ||
    style === "SHAKER_CNC" ||
    Number(params.grooveCount ?? 0) > 0;
  const isGlass = style === "GLASS" || params.glass === true;
  const isCrown = style === "ARCH_CROWN" || Number(params.crownRise ?? 0) > 0;
  const isSlat = style === "LOUVER_SLAT";

  if (spec.group === "قاب" && !isFramed) return false;
  if (spec.group === "میله‌ها" && !isSlat) return false;
  if (spec.group === "تاج" && !isCrown && style !== "SHAKER") return false;
  if (spec.key.startsWith("glass") && spec.key !== "glass" && !isGlass) return false;
  if ((spec.key === "rows" || spec.key === "cols") && !isGlass && !isFramed) return false;
  if (
    (spec.key === "grooveDirection" ||
      spec.key === "groovePitch" ||
      spec.key === "grooveMargin" ||
      spec.key === "grooveWidth" ||
      spec.key === "grooveStartMm" ||
      spec.key === "grooveEndMm") &&
    !isGrooved
  ) {
    return false;
  }
  if (!showAdvanced && (spec.group === "لبه و یراق" || spec.group === "جزئیات و نصب" || spec.group === "ترکیب و اکسسوری")) {
    return false;
  }
  return true;
}

export function DesignGallery({
  productType = "",
  defaultWidth,
  defaultHeight,
  defaultThickness,
  previewTarget,
  canManageLibrary,
  initialTemplateCode,
  initialParams,
  initialLeafConfigs,
  initialUnitRun = 1,
  initialUnitName = "",
  editingInstanceId,
  onApply,
  onClose,
}: {
  productType?: ProductFamily | "";
  defaultWidth: number;
  defaultHeight: number;
  defaultThickness: number;
  previewTarget?: HTMLElement | null;
  canManageLibrary: boolean;
  initialTemplateCode?: string;
  initialParams?: Record<string, ParamValue>;
  initialLeafConfigs?: Record<string, UnitLeafConfig>;
  initialUnitRun?: number;
  initialUnitName?: string;
  editingInstanceId?: string;
  onApply: (
    parts: DesignLibraryPart[],
    build: DesignBuild,
    meta?: { instanceId?: string; unitRun: number; unitName: string },
  ) => void;
  onClose: () => void;
}) {
  const items = React.useMemo(() => builtInItems(), []);
  const [serverItems, setServerItems] = React.useState<GalleryItem[]>([]);
  const [loadingServer, setLoadingServer] = React.useState(false);

  const startItem = React.useMemo(() => {
    if (initialTemplateCode) {
      const found = items.find((i) => i.code === initialTemplateCode);
      if (found) return found;
    }
    if (productType) {
      const byFamily = items.find((i) => i.family === productType);
      if (byFamily) return byFamily;
    }
    return items[0] ?? null;
  }, [items, initialTemplateCode, productType]);

  const [selectedKey, setSelectedKey] = React.useState<string | null>(startItem?.key ?? null);
  const [params, setParams] = React.useState<Record<string, ParamValue>>(() =>
    initialParams
      ? { ...(startItem?.params ?? {}), ...initialParams }
      : paramsWithDefaultDims(startItem, defaultWidth, defaultHeight, defaultThickness),
  );
  const [leafConfigs, setLeafConfigs] = React.useState<Record<string, UnitLeafConfig>>(
    () => initialLeafConfigs ?? {},
  );
  const [selectedSlotKey, setSelectedSlotKey] = React.useState<string | null>(null);
  const [selectedLineIndex, setSelectedLineIndex] = React.useState<number | null>(null);
  const [unitRun, setUnitRun] = React.useState<number>(Math.max(1, initialUnitRun));
  const [customUnitName, setCustomUnitName] = React.useState<string>(
    initialUnitName || startItem?.nameFa || "",
  );
  const [showAdvancedParams, setShowAdvancedParams] = React.useState<boolean>(false);
  const [mobilePane, setMobilePane] = React.useState<"DESIGN" | "PREVIEW">("DESIGN");

  const [familyFilter, setFamilyFilter] = React.useState<string>(productType || "ALL");
  const [styleFilter, setStyleFilter] = React.useState<string>("ALL");
  const [readyFilter, setReadyFilter] = React.useState<"ALL" | "DESIGN" | "PRODUCTION">("ALL");
  const [q, setQ] = React.useState("");

  const [approvals, setApprovals] = React.useState<Record<string, TechnicalApproval>>({});
  const [machineProfileConfirmed, setMachineProfileConfirmed] = React.useState(false);
  const [approverName, setApproverName] = React.useState("");
  const [profileDraft, setProfileDraft] = React.useState<
    Record<string, { depth: string; tool: string; machine: string }>
  >({});
  const [workshopName, setWorkshopName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [showFilters, setShowFilters] = React.useState(true);
  const [showPlusChoobSection, setShowPlusChoobSection] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoadingServer(true);
    getDesignTemplates()
      .then((rows) => {
        if (!cancelled) setServerItems(rows.map(serverItem));
      })
      .catch(() => {
        /* کتابخانهٔ داخلی همیشه کار می‌کند؛ خطای سرور نباید گالری را ببندد. */
      })
      .finally(() => {
        if (!cancelled) setLoadingServer(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const allItems = React.useMemo(() => {
    const codes = new Set(items.map((i) => i.code));
    const dedupedServer = serverItems.filter((s) => !codes.has(s.code));
    return [...items, ...dedupedServer];
  }, [items, serverItems]);

  const cards = React.useMemo(() => {
    return allItems
      .filter((item) => {
        if (
          familyFilter !== "ALL" &&
          item.family !== familyFilter &&
          !item.productTypes.includes(familyFilter as ProductFamily)
        ) {
          return false;
        }
        if (styleFilter !== "ALL" && item.style !== styleFilter) return false;
        if (q.trim() && !`${item.nameFa} ${item.code} ${item.tags.join(" ")}`.includes(q.trim())) return false;
        return true;
      })
      .map((item) => {
        const build = item.baseCode
          ? buildTemplate(item.baseCode, item.params, item.leafConfigs)
          : item.staticBuild ?? null;
        return { item, build };
      })
      .filter(({ build }) => {
        if (readyFilter === "PRODUCTION") return build?.readiness.production === "PRODUCTION_READY";
        if (readyFilter === "DESIGN") return build?.readiness.design === "DESIGN_READY";
        return true;
      });
  }, [allItems, familyFilter, styleFilter, q, readyFilter]);

  const showPlusChoobSectionEligible =
    (familyFilter === "ALL" || familyFilter === "DOOR") &&
    styleFilter === "ALL" &&
    readyFilter === "ALL" &&
    (!q.trim() || filterPlusChoobDoors({ query: faToEn(q).trim() }).length > 0);

  const activeItem =
    allItems.find((i) => i.key === selectedKey) ?? cards[0]?.item ?? allItems[0] ?? null;
  const activeParams = React.useMemo(() => {
    if (!activeItem) return {};
    if (selectedKey !== activeItem.key) return activeItem.params;
    return { ...activeItem.params, ...params };
  }, [activeItem, params, selectedKey]);

  const baseBuild = React.useMemo(() => {
    if (!activeItem) return null;
    if (activeItem.baseCode) return buildTemplate(activeItem.baseCode, activeParams, leafConfigs);
    return activeItem.staticBuild ?? null;
  }, [activeItem, activeParams, leafConfigs]);

  const approvedBuild = React.useMemo(() => {
    if (!baseBuild) return null;
    if (Object.keys(approvals).length === 0 && !machineProfileConfirmed) {
      return baseBuild;
    }
    const applied = applyTechnicalProfile(baseBuild, { approvals, machineProfileConfirmed });
    const geometricIssues =
      (baseBuild as DesignBuild & { validationIssues?: ReadinessIssue[] }).validationIssues ??
      baseBuild.readiness.issues.filter((issue) =>
        [
          "FRAME_EXCEEDS_OPENING",
          "GROOVE_OUT_OF_BOUNDS",
          "HINGE_DEPTH_EXCEEDS_THICKNESS",
          "HARDWARE_COLLISION",
          "CORNER_RADIUS_INVALID",
          "SURFACE_CURVATURE_REVIEW",
        ].includes(issue.code),
      );
    if (!geometricIssues.length) return applied;
    return {
      ...applied,
      readiness: evaluateReadiness(applied, { approvals, machineProfileConfirmed }, geometricIssues),
    };
  }, [baseBuild, approvals, machineProfileConfirmed]);

  const build = approvedBuild ?? baseBuild;

  // اگر یونیت دارای دهانه‌های نما باشد و هنوز دهانه‌ای انتخاب نشده، اولین لنگه را فعال کن
  React.useEffect(() => {
    if (!build?.unitOpenings?.length) {
      setSelectedSlotKey(null);
      return;
    }
    if (!selectedSlotKey || !build.unitOpenings.some((o) => o.slotKey === selectedSlotKey)) {
      setSelectedSlotKey(build.unitOpenings[0].slotKey);
    }
  }, [build?.templateCode, build?.unitOpenings, selectedSlotKey]);

  // تغییر ضخامت، ابعاد یا شیارها، تأییدهای فنی قبلی را باطل و نیازمند بازبینی می‌کند
  const invalidationKey = React.useMemo(
    () =>
      JSON.stringify({
        width: activeParams.width,
        height: activeParams.height,
        thickness: activeParams.thickness,
        panelThickness: activeParams.panelThickness,
        frontThickness: activeParams.frontThickness,
        grooveCount: activeParams.grooveCount,
        grooveWidth: activeParams.grooveWidth,
        leafConfigs,
      }),
    [activeParams, leafConfigs],
  );
  React.useEffect(() => {
    setApprovals({});
    setMachineProfileConfirmed(false);
  }, [activeItem?.key, invalidationKey]);

  function selectItem(item: GalleryItem) {
    setSelectedKey(item.key);
    setParams(paramsWithDefaultDims(item, defaultWidth, defaultHeight, defaultThickness));
    setLeafConfigs(item.leafConfigs ? { ...item.leafConfigs } : {});
    setSelectedSlotKey(null);
    setCustomUnitName(item.nameFa);
    setApprovals({});
    setMachineProfileConfirmed(false);
    setProfileDraft({});
    setWorkshopName(`${item.nameFa} — کارگاه`);
  }

  function selectPlusChoobDoor(door: PlusChoobDoorEntry) {
    const mappedItem =
      allItems.find((i) => i.code === door.kardoTemplateCode) ??
      allItems.find((i) => i.baseCode === door.kardoTemplateCode);
    if (!mappedItem) return;

    const currentRalCode = typeof activeParams.ralCode === "string" ? activeParams.ralCode.trim() : "";
    const currentRalNameFa = typeof activeParams.ralNameFa === "string" ? activeParams.ralNameFa.trim() : "";
    const currentMode = typeof activeParams.colorAssignMode === "string" ? activeParams.colorAssignMode : "UNASSIGNED";
    const currentHex = typeof activeParams.displayColor === "string" ? activeParams.displayColor : "";
    const hasAssignedRal = currentMode !== "UNASSIGNED" && Boolean(currentRalCode);

    setSelectedKey(mappedItem.key);
    setParams({
      ...mappedItem.params,
      width: defaultWidth > 0 ? defaultWidth : 400,
      height: defaultHeight > 0 ? defaultHeight : 716,
      ...door.kardoTemplateParams,
      doorModelCode: door.code,
      thickness: door.thicknessesMm[0] ?? 18,
      displayColor: hasAssignedRal && currentHex ? currentHex : door.defaultColorHex,
      ...(hasAssignedRal
        ? {
            ralCode: currentRalCode,
            ralNameFa: currentRalNameFa,
            colorAssignMode: currentMode,
          }
        : currentMode === "UNASSIGNED" && activeParams.colorAssignMode === "UNASSIGNED"
          ? { colorAssignMode: "UNASSIGNED" }
          : {}),
      leaves: 1,
    });
    setLeafConfigs({});
    setSelectedSlotKey(null);
    setCustomUnitName(`درب پلاس چوب ${door.code}`);
    setApprovals({});
    setMachineProfileConfirmed(false);
    setProfileDraft({});
    setWorkshopName(`درب پلاس چوب ${door.code} — کارگاه`);
  }

  function updateParam(key: string, value: ParamValue) {
    setParams((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "colorSlot") {
        const slot = value === "BODY" ? "BODY" : (Number(value) as ColorSlotId);
        next.displayColor = resolveColorSlot(slot).color;
      }
      return next;
    });
  }

  function updateGrooveLine(lineIndex: number, patch: Partial<GrooveLineSpec>, slotKey?: string | null) {
    if (slotKey && build?.leafConfigs?.[slotKey]) {
      const currentList = build.leafConfigs[slotKey].grooveLines ?? leafConfigs[slotKey]?.grooveLines ?? [];
      const existing = currentList.find((g) => g.lineIndex === lineIndex) ?? { lineIndex };
      const updated = { ...existing, ...patch, lineIndex };
      const nextList = [
        ...currentList.filter((g) => g.lineIndex !== lineIndex),
        updated,
      ].sort((a, b) => a.lineIndex - b.lineIndex);
      updateLeafConfig(slotKey, { grooveLines: nextList });
      return;
    }
    const currentList = parseGrooveLines(activeParams.grooveLines);
    const existing = currentList.find((g) => g.lineIndex === lineIndex) ?? { lineIndex };
    const updated = { ...existing, ...patch, lineIndex };
    const nextList = [
      ...currentList.filter((g) => g.lineIndex !== lineIndex),
      updated,
    ].sort((a, b) => a.lineIndex - b.lineIndex);
    updateParam("grooveLines", nextList);
  }

  function updateLeafConfig(slotKey: string, patch: Partial<UnitLeafConfig>) {
    if (!build) return;
    const current = build.leafConfigs?.[slotKey] ?? leafConfigs[slotKey];
    const baseCfg: UnitLeafConfig = current ?? {
      slotKey,
      label: slotKey,
      kind: slotKey.startsWith("drawer") ? "DRAWER" : "DOOR",
      leafSide: "SINGLE",
      style: "FLAT",
      colorSlot: 1,
    };
    const updated: UnitLeafConfig = { ...baseCfg, ...patch };
    if (patch.colorSlot !== undefined && patch.displayColor === undefined) {
      updated.displayColor = resolveColorSlot(patch.colorSlot).color;
    }
    if (patch.style === "GLASS") {
      updated.glass = true;
    }
    setLeafConfigs((prev) => ({ ...prev, [slotKey]: updated }));
  }

  function approveProfile() {
    if (!build) return;
    if (!approverName.trim()) {
      toast.error("نام مسئول فنی تأییدکننده را وارد کنید.");
      return;
    }
    const nextApprovals: Record<string, TechnicalApproval> = {};
    for (const op of build.cncOps) {
      const draft = profileDraft[op.id];
      const depth = Number(faToEn(draft?.depth ?? ""));
      const tool = (draft?.tool ?? "").trim();
      const machine = (draft?.machine ?? "").trim();
      if (!(depth > 0) || !tool || !machine) {
        toast.error(`برای «${op.label}» عمق، خانوادهٔ ابزار و پروفایل دستگاه را کامل کنید.`);
        return;
      }
      nextApprovals[op.id] = {
        opId: op.id,
        depthMm: depth,
        toolFamily: tool,
        machineProfileId: machine,
        approvedBy: approverName.trim(),
        approvedAt: new Date().toISOString(),
        approvedVersion: build.templateVersion,
        paramsSignature: build.paramsSignature,
      };
    }
    setApprovals(nextApprovals);
    setMachineProfileConfirmed(true);
    toast.success("پروفایل فنی تأیید شد؛ آزادسازی CNC بر اساس همین نسخه محاسبه می‌شود.");
  }

  function applyToOrder() {
    if (!build) return;
    if (build.readiness.design === "BLOCKED") {
      const blockerMsg = build.readiness.issues.find((i) => i.severity === "blocker")?.label;
      toast.error(
        blockerMsg
          ? `طراحی این مدل مسدود است: ${blockerMsg}`
          : "طراحی این مدل دارای خطای هندسی یا تداخل است و تا رفع خطا قابل ثبت در سفارش نیست.",
      );
      return;
    }
    const finalUnitName = customUnitName.trim() || build.nameFa;
    const rawParts = toAppliedParts(build, {
      instanceId: editingInstanceId,
      unitRun,
      unitName: finalUnitName,
    });
    if (!rawParts.length) {
      toast.error("این مدل قطعهٔ قابل برش ندارد.");
      return;
    }
    const doorModelCode = typeof activeParams.doorModelCode === "string" ? activeParams.doorModelCode.trim() : "";
    const ralCode = typeof activeParams.ralCode === "string" ? activeParams.ralCode.trim() : "";
    const ralNameFa = typeof activeParams.ralNameFa === "string" ? activeParams.ralNameFa.trim() : "";
    const explicitColorAssignMode =
      typeof activeParams.colorAssignMode === "string"
        ? (activeParams.colorAssignMode as ColorAssignmentMode)
        : ralCode
          ? "RAL"
          : undefined;
    const notesBits = [
      doorModelCode ? `مدل پلاس چوب: ${doorModelCode}` : "",
      ralCode ? `رنگ: ${ralCode}${ralNameFa ? ` (${ralNameFa})` : ""}` : "",
    ].filter(Boolean);

    const parts: DesignLibraryPart[] = rawParts.map((p) => {
      const isFrontNonGlass = p.partCategory === "FRONT" && p.partType !== "GLASS";
      return {
        ...p,
        ...(isFrontNonGlass && doorModelCode ? { doorModelCode, isCnc: true } : {}),
        ...(isFrontNonGlass && ralCode
          ? { ralCode, ralNameFa: ralNameFa || undefined, colorAssignMode: explicitColorAssignMode }
          : isFrontNonGlass && explicitColorAssignMode === "UNASSIGNED"
            ? { colorAssignMode: "UNASSIGNED" as ColorAssignmentMode }
            : {}),
        ...(isFrontNonGlass && notesBits.length > 0 ? { notes: notesBits.join(" · ") } : {}),
      };
    });

    onApply(parts, build, {
      instanceId: parts[0]?.designInstanceId,
      unitRun,
      unitName: finalUnitName,
    });
    toast.success(
      `${toFa(parts.length)} ردیف قطعه از «${finalUnitName}» (تیراژ ${toFa(unitRun)} واحد) در سفارش ثبت شد.`,
    );
  }

  async function saveAsWorkshop() {
    if (!activeItem || !build) return;
    if (!canManageLibrary) {
      toast.error("برای ذخیرهٔ الگوی کارگاه، مجوز مدیریت طراحی لازم است.");
      return;
    }
    if (!workshopName.trim()) {
      toast.error("نام الگوی کارگاه را وارد کنید.");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveDesignTemplate({
        code: `WS-${Date.now().toString(36).toUpperCase()}`,
        baseCode: activeItem.baseCode ?? undefined,
        nameFa: workshopName.trim(),
        family: activeItem.family,
        style: activeItem.style,
        version: "1.0.0",
        category: "الگوی کارگاه",
        description: `${activeItem.nameFa} — ذخیره‌شده از مرحلهٔ دوم سفارش`,
        productTypes: activeItem.productTypes,
        tags: [...activeItem.tags, "کارگاه"],
        params: activeParams as Record<string, unknown>,
        defaults: activeParams as Record<string, unknown>,
        spec: { ...(build as unknown as Record<string, unknown>), leafConfigs },
        sourceKind: "WORKSHOP_ORIGINAL",
        sourceLabel: "الگوی کارگاه",
        license: "الگوی کارگاه",
      });
      setServerItems((prev) => [serverItem(saved), ...prev]);
      toast.success("الگوی کارگاه روی سرور ذخیره شد و برای سایر دستگاه‌ها در دسترس است.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ذخیرهٔ الگو در سرور ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  async function exportDxf(partKey?: string) {
    if (!build) return;
    try {
      const ok = await downloadDesignDxf(build, partKey ?? undefined);
      if (ok) toast.success("نقشهٔ هندسی DXF دوبعدی ساخته شد (این فایل G-Code دستگاه نیست).");
      else toast.error("این قطعه هندسهٔ قابل خروجی ندارد.");
    } catch {
      toast.error("ساخت DXF ناموفق بود.");
    }
  }

  const activeSlotConfig =
    selectedSlotKey && build?.leafConfigs ? build.leafConfigs[selectedSlotKey] : null;
  const activeSlotOpening =
    selectedSlotKey && build?.unitOpenings
      ? build.unitOpenings.find((o) => o.slotKey === selectedSlotKey)
      : null;

  const preview = build ? (
    <div className="space-y-3">
      <div className="rounded-xl border bg-background p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-foreground">{customUnitName || build.nameFa}</p>
            <p className="text-[11px] text-muted-foreground">
              {build.templateCode} · نسخهٔ {build.templateVersion} · تیراژ {toFa(unitRun)} واحد
            </p>
          </div>
          {readinessBadge(build)}
        </div>
        {build.unitOpenings?.length ? (
          <p className="mb-1.5 text-[11px] font-semibold text-violet-700">
            برای طراحی هر لنگه یا کشو، مستقیم روی همان بخش در شکل زیر کلیک کنید:
          </p>
        ) : null}
        <DesignPreview
          geometry={build.geometry}
          ariaLabel={`پیش‌نمایش ${build.nameFa}`}
          className="max-h-[360px]"
          fill={build.materials[0]?.displayColor}
          showCrossSection
          selectedSlotKey={selectedSlotKey}
          onSelectSlot={(slot) => setSelectedSlotKey(slot)}
          selectedLineIndex={selectedLineIndex}
          onSelectLine={(idx) => setSelectedLineIndex(idx)}
          referenceSize={STANDARD_CABINET_DOOR_REF}
        />
        <p className="mt-2 text-center text-[11px] text-muted-foreground" dir="ltr">
          {Math.round(build.geometry.widthMm)} × {Math.round(build.geometry.heightMm)} mm ·{" "}
          {toFa(build.parts.filter((p) => p.category !== "HARDWARE").length)} ردیف قطعه در هر واحد
        </p>
      </div>

      {/* تفکیک روشن DXF دوبعدی از برنامهٔ آمادهٔ اجرای دستگاه */}
      <div className="rounded-xl border bg-muted/20 p-3 text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-bold">خروجی‌های فنی و مهندسی:</span>
          <Badge
            variant="outline"
            className={cn(
              "text-[10px]",
              build.readiness.production === "PRODUCTION_READY"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
                : "border-amber-500/40 bg-amber-500/10 text-amber-700",
            )}
          >
            برنامهٔ آمادهٔ اجرای دستگاه (CAM/G-Code):{" "}
            {build.readiness.production === "PRODUCTION_READY"
              ? "پروفایل فنی تأییدشده"
              : "قفل تا تأیید مسئول فنی"}
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground">
          فایل DXF فقط نقشهٔ هندسی دوبعدی به میلی‌متر است و برنامهٔ G-Code آمادهٔ دستگاه محسوب نمی‌شود.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => exportDxf()}>
            <Download className="size-3" /> نقشهٔ هندسی DXF دوبعدی
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => printOperationsSheet(build, { unitName: customUnitName || build.nameFa })}
          >
            <Printer className="size-3" /> برگهٔ عملیات ساخت
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => {
              const ok = downloadOperationsSheet(build, { unitName: customUnitName || build.nameFa });
              if (ok) toast.success("برگهٔ عملیات به‌صورت HTML دریافت شد.");
              else toast.error("دریافت برگهٔ عملیات ناموفق بود.");
            }}
          >
            <Download className="size-3" /> دریافت HTML برگه
          </Button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div dir="rtl" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="size-4" />
          </span>
          <div>
            <h3 className="text-sm font-black">
              {editingInstanceId ? "ویرایش طراحی یونیت / نما در سفارش" : "کتابخانهٔ طراحی یونیت، درب و نمای کابینت"}
            </h3>
            <p className="text-[11px] text-muted-foreground">
              یونیت یا نما را انتخاب کنید، روی هر لنگه یا کشو کلیک کنید و طرح، قاب، شیشه و رنگ آن را همان لحظه ببینید.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowFilters((v) => !v)}>
            <Filter className="size-3.5" /> فیلتر کاتالوگ
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            <X className="size-3.5" /> بستن طراحی
          </Button>
        </div>
      </div>

      {/* سوئیچر موبایل بین «طراحی» و «پیش‌نمایش» با حفظ قطعهٔ انتخابی */}
      <div className="flex items-center gap-1 rounded-xl border bg-muted/40 p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane("DESIGN")}
          className={cn(
            "flex-1 rounded-lg py-1.5 text-xs font-bold transition-all",
            mobilePane === "DESIGN" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
          )}
        >
          طراحی و تنظیمات {activeSlotConfig ? `(${activeSlotConfig.label})` : ""}
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("PREVIEW")}
          className={cn(
            "flex-1 rounded-lg py-1.5 text-xs font-bold transition-all",
            mobilePane === "PREVIEW" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
          )}
        >
          <Eye className="me-1 inline size-3.5" />
          پیش‌نمایش زنده
        </button>
      </div>

      {showFilters ? (
        <div className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/20 p-3 md:grid-cols-4">
          <label className="text-xs font-bold">
            نوع محصول
            <select
              className="mt-1 w-full rounded-lg border bg-background p-2 text-xs"
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
            >
              <option value="ALL">همه خانواده‌ها</option>
              {(["CABINET", "DOOR", "CLOSET", "DESK", "CUSTOM"] as ProductFamily[]).map((f) => (
                <option key={f} value={f}>
                  {familyLabel(f)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold">
            سبک نما / نوع یونیت
            <select
              className="mt-1 w-full rounded-lg border bg-background p-2 text-xs"
              value={styleFilter}
              onChange={(e) => setStyleFilter(e.target.value)}
            >
              <option value="ALL">همه سبک‌ها</option>
              {Array.from(new Set(allItems.map((i) => i.style))).map((s) => (
                <option key={s} value={s}>
                  {styleLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold">
            وضعیت آمادگی ساخت
            <select
              className="mt-1 w-full rounded-lg border bg-background p-2 text-xs"
              value={readyFilter}
              onChange={(e) => setReadyFilter(e.target.value as typeof readyFilter)}
            >
              <option value="ALL">همه</option>
              <option value="DESIGN">آمادهٔ طراحی</option>
              <option value="PRODUCTION">آمادهٔ تولید</option>
            </select>
          </label>
          <label className="text-xs font-bold">
            جست‌وجو در مدل‌ها
            <Input
              className="mt-1 h-8 text-xs"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="نام، کد یا برچسب (مثلاً شیکر، ستون، زمینی)..."
            />
          </label>
        </div>
      ) : null}

      {showPlusChoobSectionEligible ? (
        <div className="rounded-2xl border-2 border-violet-500/30 bg-violet-500/5 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-black text-foreground">
                کاتالوگ درب‌های CNC پلاس چوب (۳۴ مدل)
              </h4>
              <p className="text-[11px] text-muted-foreground">
                با انتخاب هر طرح پلاس چوب، الگوی یک‌تکهٔ CNC متناظر همراه با ضخامت و پرداخت استاندارد بارگذاری می‌شود.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px] font-bold bg-background"
              onClick={() => setShowPlusChoobSection((v) => !v)}
            >
              {showPlusChoobSection ? "بستن کاتالوگ پلاس چوب" : "نمایش ۳۴ مدل پلاس چوب"}
            </Button>
          </div>
          {showPlusChoobSection && (
            <PlusChoobDoorGallery
              selectedCode={typeof activeParams.doorModelCode === "string" ? activeParams.doorModelCode : null}
              onSelectDoor={selectPlusChoobDoor}
              onClearSelection={() => {
                setParams((prev) => {
                  const next = { ...prev };
                  delete next.doorModelCode;
                  return next;
                });
              }}
            />
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map(({ item, build: cardBuild }) => (
          <button
            type="button"
            key={item.key}
            onClick={() => selectItem(item)}
            className={cn(
              "group flex flex-col overflow-hidden rounded-xl border bg-card text-start transition-all hover:-translate-y-0.5 hover:shadow-md",
              activeItem?.key === item.key && "border-primary ring-2 ring-primary/20",
            )}
            aria-pressed={activeItem?.key === item.key}
          >
            <div className="relative aspect-[4/5] w-full bg-[#f6efe2]">
              {item.image ? (
                <img
                  src={item.image}
                  alt={item.nameFa}
                  className="h-full w-full object-contain"
                  loading="lazy"
                />
              ) : cardBuild ? (
                <DesignPreview
                  geometry={cardBuild.geometry}
                  ariaLabel={item.nameFa}
                  showDimensions={false}
                  className="h-full w-full max-h-none"
                  fill={cardBuild.materials[0]?.displayColor}
                  referenceSize={STANDARD_CABINET_DOOR_REF}
                />
              ) : (
                <span className="flex h-full items-center justify-center text-xs text-muted-foreground">بدون پیش‌نمایش</span>
              )}
              {item.imageStatus === "RECONSTRUCTED_DISPLAY" ? (
                <span className="absolute bottom-1.5 start-1.5 rounded bg-amber-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  بازسازی نمایشی
                </span>
              ) : null}
              {item.imageStatus === "REVIEW_PENDING" ? (
                <span className="absolute bottom-1.5 start-1.5 rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  نیازمند بازبینی
                </span>
              ) : null}
              {cardBuild && !item.image ? (
                <span className="absolute bottom-1 start-1 rounded bg-background/85 px-1 py-0.5 font-mono text-[9px] text-muted-foreground" dir="ltr">
                  {Math.round(cardBuild.geometry.widthMm)}×{Math.round(cardBuild.geometry.heightMm)} mm
                </span>
              ) : null}
              {item.isServer ? (
                <span className="absolute end-1.5 top-1.5 rounded bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  سرور
                </span>
              ) : null}
            </div>
            <div className="space-y-1 p-2">
              <p className="line-clamp-2 text-xs font-bold leading-5">{item.nameFa}</p>
              <p className="text-[10px] text-muted-foreground">
                {styleLabel(item.style)} · v{item.version}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                {readinessBadge(cardBuild)}
                <span className="rounded border px-1.5 py-0.5 text-[9px] text-muted-foreground">{item.code}</span>
              </div>
            </div>
          </button>
        ))}
        {!cards.length && !showPlusChoobSectionEligible ? (
          <p className="col-span-full rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            مدلی با این فیلترها پیدا نشد.
          </p>
        ) : null}
      </div>

      {loadingServer ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" /> در حال خواندن الگوهای کارگاه از سرور…
        </p>
      ) : null}

      {activeItem && build ? (
        <div className={previewTarget ? "space-y-4" : "grid grid-cols-1 gap-4 lg:grid-cols-12"}>
          <div className={cn(previewTarget ? "space-y-4" : "lg:col-span-7 space-y-4", mobilePane === "PREVIEW" && "hidden lg:block")}>
            {/* هشدارها یا خطاهای هندسی/تداخل روی همین قطعه */}
            {build.readiness.issues.filter((i) => i.code !== "MATERIAL_NOT_BOUND").length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1">
                <p className="font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <ShieldAlert className="size-4 shrink-0" />
                  بررسی فنی، هندسی و تداخل‌های مدل:
                </p>
                <ul className="list-disc ps-4 space-y-0.5 text-[11px]">
                  {build.readiness.issues
                    .filter((i) => i.code !== "MATERIAL_NOT_BOUND")
                    .map((issue, idx) => (
                      <li
                        key={`${issue.code}-${idx}`}
                        className={issue.severity === "blocker" ? "font-bold text-rose-700 dark:text-rose-300" : "text-amber-800"}
                      >
                        {issue.label}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {/* پنل تعاملی طراحی هر لنگه یا پیشانی کشو در یونیت کابینت */}
            {build.unitOpenings && build.unitOpenings.length > 0 && (
              <div className="rounded-xl border-2 border-violet-500/40 bg-violet-500/5 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-500/20 pb-2">
                  <div className="flex items-center gap-1.5">
                    <Layers className="size-4 text-violet-700" />
                    <h4 className="text-xs font-black text-foreground">
                      طراحی مستقل هر لنگه درب یا پیشانی کشوی این یونیت
                    </h4>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    روی دکمهٔ هر جزء یا روی تصویر پیش‌نمایش کلیک کنید
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {build.unitOpenings.map((opening) => {
                    const cfg = build.leafConfigs?.[opening.slotKey];
                    const isSel = selectedSlotKey === opening.slotKey;
                    return (
                      <button
                        type="button"
                        key={opening.slotKey}
                        onClick={() => setSelectedSlotKey(opening.slotKey)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5",
                          isSel
                            ? "border-violet-600 bg-violet-600 text-white shadow-xs"
                            : "bg-background hover:bg-muted",
                        )}
                      >
                        <span
                          className="size-3 rounded-full border"
                          style={{ backgroundColor: cfg?.displayColor ?? "#efe2cc" }}
                        />
                        <span>{opening.label}</span>
                        <Badge variant="secondary" className="text-[10px] h-4 px-1">
                          {styleLabel(cfg?.style ?? "FLAT")}
                        </Badge>
                      </button>
                    );
                  })}
                </div>

                {activeSlotConfig && selectedSlotKey && (
                  <div className="rounded-lg border bg-background p-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                      <div>
                        <p className="text-xs font-black text-violet-800 dark:text-violet-300">
                          تنظیمات جزء انتخابی: {activeSlotConfig.label}
                        </p>
                        {activeSlotOpening && (
                          <p className="text-[11px] text-muted-foreground">
                            دهانهٔ خودکار یونیت: {toFa(Math.round(activeSlotOpening.widthMm))} ×{" "}
                            {toFa(Math.round(activeSlotOpening.heightMm))} mm · اندازهٔ فعلی این نما:{" "}
                            <strong>
                              {toFa(Math.round(activeSlotOpening.leafWidthMm))} ×{" "}
                              {toFa(Math.round(activeSlotOpening.leafHeightMm))} mm
                            </strong>
                          </p>
                        )}
                      </div>
                      {(activeSlotConfig.manualWidthMm || activeSlotConfig.manualHeightMm) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px] gap-1"
                          onClick={() =>
                            updateLeafConfig(selectedSlotKey, {
                              manualWidthMm: null,
                              manualHeightMm: null,
                            })
                          }
                        >
                          <RotateCcw className="size-3" />
                          بازگشت به اندازهٔ خودکار دهانه
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <label className="text-xs font-semibold">
                        <span className="mb-1 block">طرح و روش ساخت این نما</span>
                        <select
                          aria-label={`سبک ${activeSlotConfig.label}`}
                          className="w-full rounded-lg border bg-background p-2 text-xs"
                          value={activeSlotConfig.style}
                          onChange={(e) =>
                            updateLeafConfig(selectedSlotKey, {
                              style: e.target.value as FacadeStyle,
                              glass: e.target.value === "GLASS" ? true : activeSlotConfig.glass,
                            })
                          }
                        >
                          <option value="FLAT">ساده تخت (بدون CNC)</option>
                          <option value="SHAKER">شیکر مونتاژی (۵ تکه)</option>
                          <option value="SHAKER_CNC">قاب‌دار یک‌تکه CNC</option>
                          <option value="GLASS">قاب‌دار شیشه‌خور</option>
                          <option value="GROOVE_V">شیاردار عمودی</option>
                          <option value="GROOVE_H">شیاردار افقی</option>
                          <option value="LOUVER_SLAT">میله‌ای / لوور</option>
                          <option value="DOUBLE_FRAME">قاب دوبل کلاسیک</option>
                        </select>
                      </label>

                      <label className="text-xs font-semibold">
                        <span className="mb-1 block">رنگ این جزء (پالت ۵ رنگی)</span>
                        <select
                          aria-label={`رنگ ${activeSlotConfig.label}`}
                          className="w-full rounded-lg border bg-background p-2 text-xs"
                          value={String(activeSlotConfig.colorSlot)}
                          onChange={(e) => {
                            const val = e.target.value;
                            const slot: ColorSlotId = val === "BODY" ? "BODY" : (Number(val) as ColorSlotId);
                            updateLeafConfig(selectedSlotKey, {
                              colorSlot: slot,
                              displayColor: resolveColorSlot(slot).color,
                            });
                          }}
                        >
                          {Object.entries(DEFAULT_COLOR_PALETTE).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center justify-between gap-2 rounded-lg border bg-muted/20 p-2 text-xs font-semibold cursor-pointer">
                        <span>بازشوی شیشه‌خور</span>
                        <Checkbox
                          aria-label={`شیشه‌خور ${activeSlotConfig.label}`}
                          checked={Boolean(activeSlotConfig.glass || activeSlotConfig.style === "GLASS")}
                          onCheckedChange={(checked) => {
                            const isGlass = checked === true;
                            updateLeafConfig(selectedSlotKey, {
                              glass: isGlass,
                              style:
                                isGlass && activeSlotConfig.style === "FLAT"
                                  ? "GLASS"
                                  : activeSlotConfig.style,
                            });
                          }}
                        />
                      </label>
                    </div>

                    {/* عرض مستقل چهار طرف قاب برای همین لنگه */}
                    {(activeSlotConfig.style === "SHAKER" ||
                      activeSlotConfig.style === "SHAKER_CNC" ||
                      activeSlotConfig.style === "GLASS" ||
                      activeSlotConfig.style === "DOUBLE_FRAME" ||
                      activeSlotConfig.style === "LOUVER_SLAT" ||
                      activeSlotConfig.glass) && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1 border-t">
                        <label className="text-xs font-semibold">
                          <span className="mb-1 block">پهنای قاب چپ (mm)</span>
                          <Input
                            type="number"
                            aria-label={`قاب چپ ${activeSlotConfig.label}`}
                            className="h-8 text-xs font-mono"
                            value={activeSlotConfig.borderLeft ?? 60}
                            onChange={(e) =>
                              updateLeafConfig(selectedSlotKey, { borderLeft: Number(e.target.value) })
                            }
                          />
                        </label>
                        <label className="text-xs font-semibold">
                          <span className="mb-1 block">پهنای قاب راست (mm)</span>
                          <Input
                            type="number"
                            aria-label={`قاب راست ${activeSlotConfig.label}`}
                            className="h-8 text-xs font-mono"
                            value={activeSlotConfig.borderRight ?? 60}
                            onChange={(e) =>
                              updateLeafConfig(selectedSlotKey, { borderRight: Number(e.target.value) })
                            }
                          />
                        </label>
                        <label className="text-xs font-semibold">
                          <span className="mb-1 block">پهنای قاب بالا (mm)</span>
                          <Input
                            type="number"
                            aria-label={`قاب بالا ${activeSlotConfig.label}`}
                            className="h-8 text-xs font-mono"
                            value={activeSlotConfig.borderTop ?? 60}
                            onChange={(e) =>
                              updateLeafConfig(selectedSlotKey, { borderTop: Number(e.target.value) })
                            }
                          />
                        </label>
                        <label className="text-xs font-semibold">
                          <span className="mb-1 block">پهنای قاب پایین (mm)</span>
                          <Input
                            type="number"
                            aria-label={`قاب پایین ${activeSlotConfig.label}`}
                            className="h-8 text-xs font-mono"
                            value={activeSlotConfig.borderBottom ?? 60}
                            onChange={(e) =>
                              updateLeafConfig(selectedSlotKey, { borderBottom: Number(e.target.value) })
                            }
                          />
                        </label>
                      </div>
                    )}

                    {/* شیار، شیشه و اندازهٔ دستی روی همین لنگه */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1 border-t">
                      <label className="text-xs font-semibold">
                        <span className="mb-1 block">تعداد شیار روی این نما</span>
                        <Input
                          type="number"
                          min={0}
                          max={24}
                          className="h-8 text-xs font-mono"
                          value={activeSlotConfig.grooveCount ?? 0}
                          onChange={(e) =>
                            updateLeafConfig(selectedSlotKey, { grooveCount: Number(e.target.value) })
                          }
                        />
                      </label>
                      {(activeSlotConfig.glass || activeSlotConfig.style === "GLASS") && (
                        <>
                          <label className="text-xs font-semibold">
                            <span className="mb-1 block">ضخامت شیشه (mm)</span>
                            <Input
                              type="number"
                              min={4}
                              max={16}
                              className="h-8 text-xs font-mono"
                              value={activeSlotConfig.glassThickness ?? 6}
                              onChange={(e) =>
                                updateLeafConfig(selectedSlotKey, { glassThickness: Number(e.target.value) })
                              }
                            />
                          </label>
                          <label className="text-xs font-semibold">
                            <span className="mb-1 block">نشیمن پاکت شیشه (mm)</span>
                            <Input
                              type="number"
                              min={0}
                              max={30}
                              className="h-8 text-xs font-mono"
                              value={activeSlotConfig.glassRebate ?? 12}
                              onChange={(e) =>
                                updateLeafConfig(selectedSlotKey, { glassRebate: Number(e.target.value) })
                              }
                            />
                          </label>
                        </>
                      )}
                      <label className="text-xs font-semibold">
                        <span className="mb-1 block">عرض دستی ثابت (اختیاری mm)</span>
                        <Input
                          type="number"
                          placeholder="خودکار از عرض یونیت"
                          className="h-8 text-xs font-mono"
                          value={activeSlotConfig.manualWidthMm ?? ""}
                          onChange={(e) =>
                            updateLeafConfig(selectedSlotKey, {
                              manualWidthMm: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border bg-card p-3 space-y-3">
              <div className="flex items-start justify-between gap-2 border-b pb-2">
                <div>
                  <h4 className="text-sm font-black">{activeItem.nameFa}</h4>
                  <p className="text-[11px] text-muted-foreground">{activeItem.description}</p>
                  {activeItem.referenceImages?.length ? (
                    <div className="mt-2">
                      <p className="text-[10px] font-bold text-muted-foreground mb-1">عکس مدل (مرجع آشپزخانه)</p>
                      <img
                        src={activeItem.referenceImages[0]}
                        alt={activeItem.nameFa}
                        className="h-24 w-full rounded border object-cover"
                      />
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-col items-end gap-1">
                  {readinessBadge(build)}
                  <span className="text-[10px] text-muted-foreground">کد {activeItem.code} · v{activeItem.version}</span>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">پارامترهای اصلی مدل</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() => setShowAdvancedParams((v) => !v)}
                >
                  <Sliders className="size-3.5" />
                  {showAdvancedParams ? "بستن تنظیمات پیشرفته (یراق/فارسی‌بر/لاینر)" : "تنظیمات پیشرفته (یراق، فارسی‌بر، لاینر، ترکیب)"}
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {activeItem.baseCode
                  ? (getTemplate(activeItem.baseCode)?.params ?? [])
                      .filter((spec) =>
                        isParamRelevant(spec, activeItem.style, activeParams, showAdvancedParams),
                      )
                      .map((spec) => {
                        const value = activeParams[spec.key];
                        if (spec.type === "boolean") {
                          return (
                            <label
                              key={spec.key}
                              className="flex items-center justify-between gap-2 rounded-lg border bg-background p-2 text-xs font-semibold cursor-pointer"
                            >
                              <span>{spec.label}</span>
                              <Checkbox
                                aria-label={spec.label}
                                checked={value === true}
                                onCheckedChange={(checked) => updateParam(spec.key, checked === true)}
                              />
                            </label>
                          );
                        }
                        if (spec.type === "select") {
                          return (
                            <label key={spec.key} className="text-xs font-semibold">
                              <span className="mb-1 block">{spec.label}</span>
                              <select
                                className="w-full rounded-lg border bg-background p-2 text-xs"
                                value={String(value ?? "")}
                                onChange={(e) => updateParam(spec.key, e.target.value)}
                              >
                                {(spec.options ?? []).map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                              {spec.help ? (
                                <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">
                                  {spec.help}
                                </span>
                              ) : null}
                            </label>
                          );
                        }
                        return (
                          <label key={spec.key} className="text-xs font-semibold">
                            <span className="mb-1 block">
                              {spec.label}
                              {spec.unit ? ` (${spec.unit})` : ""}
                            </span>
                            <Input
                              type="number"
                              className="h-8 text-xs"
                              min={spec.min}
                              max={spec.max}
                              step={spec.step}
                              value={Number(value ?? 0)}
                              onChange={(e) => updateParam(spec.key, Number(e.target.value))}
                            />
                            {spec.help ? (
                              <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">
                                {spec.help}
                              </span>
                            ) : null}
                          </label>
                        );
                      })
                  : (
                    <p className="col-span-full rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800">
                      این الگوی سرور snapshot ثابت است و پارامترهای آن از الگوی پایه قابل بازسازی نیست.
                    </p>
                  )}
              </div>
            </div>

            <RalColorSection
              compact
              defaultOpen={false}
              value={{
                mode:
                  (typeof activeParams.colorAssignMode === "string"
                    ? (activeParams.colorAssignMode as ColorAssignmentMode)
                    : undefined) ??
                  (typeof activeParams.ralCode === "string" && activeParams.ralCode.trim()
                    ? "RAL"
                    : "UNASSIGNED"),
                ralCode: typeof activeParams.ralCode === "string" ? activeParams.ralCode : "",
                ralNameFa: typeof activeParams.ralNameFa === "string" ? activeParams.ralNameFa : "",
                hex: typeof activeParams.displayColor === "string" ? activeParams.displayColor : "",
              }}
              onSelectRal={(entry) =>
                setParams((prev) => ({
                  ...prev,
                  ralCode: entry.ralCode,
                  ralNameFa: entry.nameFa,
                  colorAssignMode: entry.system ?? "RAL",
                  displayColor: entry.hex,
                }))
              }
              onSelectCustom={(code, hex, nameFa) =>
                setParams((prev) => ({
                  ...prev,
                  ralCode: code,
                  ralNameFa: nameFa || code,
                  colorAssignMode: "CUSTOM",
                  displayColor: hex,
                }))
              }
              onDeferColor={() =>
                setParams((prev) => ({
                  ...prev,
                  ralCode: "",
                  ralNameFa: "",
                  colorAssignMode: "UNASSIGNED",
                }))
              }
            />

            {(() => {
              const isLeafTarget = Boolean(activeSlotConfig && selectedSlotKey && (activeSlotConfig.grooveCount ?? 0) > 0);
              const targetGrooveCount = isLeafTarget
                ? Math.max(0, Math.round(activeSlotConfig?.grooveCount ?? 0))
                : Math.max(0, Math.round(Number(activeParams.grooveCount ?? 0)));
              if (targetGrooveCount < 1) return null;
              const currentSpecs = isLeafTarget
                ? (activeSlotConfig?.grooveLines ?? [])
                : parseGrooveLines(activeParams.grooveLines);
              const activeIdx =
                selectedLineIndex && selectedLineIndex >= 1 && selectedLineIndex <= targetGrooveCount
                  ? selectedLineIndex
                  : 1;
              const activeSpec = currentSpecs.find((g) => g.lineIndex === activeIdx) ?? { lineIndex: activeIdx };
              const targetSlot = isLeafTarget ? selectedSlotKey : null;
              return (
                <div className="rounded-xl border border-sky-500/35 bg-sky-500/5 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/20 pb-2">
                    <div>
                      <h5 className="text-xs font-black text-foreground flex items-center gap-1.5">
                        <Sliders className="size-3.5 text-sky-600" />
                        ویرایش خط‌به‌خط پارامترهای CAD و CNC شیارها
                      </h5>
                      <p className="text-[11px] text-muted-foreground">
                        روی هر خط در شکل یا دکمه‌های زیر کلیک کنید تا نوع تیغ، قطر، عمق برش، فاصله و تعداد پاس همان خط را تنظیم کنید.
                      </p>
                    </div>
                    {currentSpecs.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-[11px] gap-1"
                        onClick={() => {
                          if (targetSlot) updateLeafConfig(targetSlot, { grooveLines: [] });
                          else updateParam("grooveLines", []);
                        }}
                      >
                        <RotateCcw className="size-3" /> بازنشانی خطوط
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: targetGrooveCount }, (_, idx) => idx + 1).map((lineNum) => {
                      const hasSpec = currentSpecs.some((s) => s.lineIndex === lineNum);
                      const isSel = activeIdx === lineNum;
                      return (
                        <button
                          key={lineNum}
                          type="button"
                          onClick={() => setSelectedLineIndex(lineNum)}
                          className={cn(
                            "rounded-lg border px-2.5 py-1 text-xs font-mono font-bold transition-all",
                            isSel
                              ? "border-sky-600 bg-sky-600 text-white"
                              : hasSpec
                                ? "border-sky-500/40 bg-sky-500/10 text-sky-800"
                                : "bg-background text-muted-foreground hover:bg-muted",
                          )}
                        >
                          خط #{toFa(lineNum)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <label className="text-[11px] font-semibold">
                      <span className="mb-1 block">نوع تیغ</span>
                      <select
                        aria-label={`نوع تیغ خط ${activeIdx}`}
                        className="h-8 w-full rounded-lg border bg-background px-2 text-xs"
                        value={activeSpec.bitType ?? ""}
                        onChange={(e) =>
                          updateGrooveLine(
                            activeIdx,
                            { bitType: (e.target.value || undefined) as CadBitType | undefined },
                            targetSlot,
                          )
                        }
                      >
                        <option value="">پیش‌فرض خط</option>
                        <option value="V_BIT">فرز V-Bit</option>
                        <option value="BALL_NOSE">فرز سرگرد (Ball Nose)</option>
                        <option value="END_MILL">فرز انگشتی (End Mill)</option>
                        <option value="FORM_CUTTER">تیغ فرم‌زن</option>
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold">
                      <span className="mb-1 block">قطر تیغ (mm)</span>
                      <Input
                        type="number"
                        min={1}
                        max={60}
                        step={0.5}
                        aria-label={`قطر تیغ خط ${activeIdx}`}
                        className="h-8 text-xs font-mono"
                        placeholder="مثلاً 6"
                        value={activeSpec.bitDiameterMm ?? ""}
                        onChange={(e) =>
                          updateGrooveLine(
                            activeIdx,
                            { bitDiameterMm: e.target.value ? Number(e.target.value) : undefined },
                            targetSlot,
                          )
                        }
                      />
                    </label>
                    <label className="text-[11px] font-semibold">
                      <span className="mb-1 block">عمق برش (mm)</span>
                      <Input
                        type="number"
                        min={0.5}
                        max={40}
                        step={0.5}
                        aria-label={`عمق برش خط ${activeIdx}`}
                        className="h-8 text-xs font-mono"
                        placeholder="مثلاً 4"
                        value={activeSpec.cutDepthMm ?? ""}
                        onChange={(e) =>
                          updateGrooveLine(
                            activeIdx,
                            { cutDepthMm: e.target.value ? Number(e.target.value) : null },
                            targetSlot,
                          )
                        }
                      />
                    </label>
                    <label className="text-[11px] font-semibold">
                      <span className="mb-1 block">گام/فاصله (mm)</span>
                      <Input
                        type="number"
                        min={1}
                        max={500}
                        step={1}
                        aria-label={`گام خط ${activeIdx}`}
                        className="h-8 text-xs font-mono"
                        placeholder="خودکار"
                        value={activeSpec.spacingMm ?? ""}
                        onChange={(e) =>
                          updateGrooveLine(
                            activeIdx,
                            { spacingMm: e.target.value ? Number(e.target.value) : null },
                            targetSlot,
                          )
                        }
                      />
                    </label>
                    <label className="text-[11px] font-semibold">
                      <span className="mb-1 block">تعداد پاس</span>
                      <Input
                        type="number"
                        min={1}
                        max={12}
                        step={1}
                        aria-label={`تعداد پاس خط ${activeIdx}`}
                        className="h-8 text-xs font-mono"
                        placeholder="1"
                        value={activeSpec.passCount ?? ""}
                        onChange={(e) =>
                          updateGrooveLine(
                            activeIdx,
                            { passCount: e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null },
                            targetSlot,
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              );
            })()}

            <details className="rounded-xl border bg-card p-3" open>
              <summary className="cursor-pointer text-sm font-black">
                شناسنامهٔ ساخت، تفکیک قطعات (برای ۱ واحد و جمع تیراژ)، شیشه و عملیات CNC
              </summary>
              <div className="mt-3 space-y-4">
                <div>
                  <h5 className="mb-1 flex items-center gap-1 text-xs font-bold">
                    <Package className="size-3.5" /> قطعات ({toFa(build.parts.filter((p) => p.category !== "HARDWARE").length)} ردیف)
                  </h5>
                  <div className="max-h-64 overflow-auto rounded-lg border">
                    <table className="w-full text-[11px]">
                      <thead className="sticky top-0 bg-muted/70">
                        <tr>
                          <th className="p-1.5 text-start">قطعه / محل نصب</th>
                          <th className="p-1.5">دسته / جنس</th>
                          <th className="p-1.5">نهایی / خام mm</th>
                          <th className="p-1.5">در ۱ واحد</th>
                          <th className="p-1.5">جمع ({toFa(unitRun)}×)</th>
                          <th className="p-1.5">نوار لبه</th>
                          <th className="p-1.5">DXF دوبعدی</th>
                        </tr>
                      </thead>
                      <tbody>
                        {build.parts
                          .filter((p) => p.category !== "HARDWARE")
                          .map((part) => (
                            <tr key={part.key} className="border-t">
                              <td className="p-1.5 font-semibold">
                                {part.name}
                                <span className="block font-mono text-[9px] text-muted-foreground">
                                  {part.key}
                                  {part.installMeta?.leafSide ? ` · ${part.installMeta.leafSide}` : ""}
                                </span>
                                {part.glassSpec && (
                                  <span className="block text-[10px] text-sky-700">
                                    نمایان: {toFa(part.glassSpec.visibleWidthMm)}×{toFa(part.glassSpec.visibleHeightMm)} · سفارش شیشه:{" "}
                                    {toFa(part.glassSpec.orderWidthMm)}×{toFa(part.glassSpec.orderHeightMm)} mm
                                  </span>
                                )}
                              </td>
                              <td className="p-1.5 text-center">
                                <Badge variant="outline" className="text-[10px]">
                                  {part.category} · {part.material.core}
                                </Badge>
                                <span className="block font-mono text-[9px] text-muted-foreground">
                                  {part.material.code}
                                </span>
                              </td>
                              <td className="p-1.5 text-center font-mono">
                                {toFa(part.final.widthMm)}×{toFa(part.final.lengthMm)}×{toFa(part.final.thicknessMm)}
                                <span className="block text-[9px] text-muted-foreground">
                                  خام {toFa(part.raw.widthMm)}×{toFa(part.raw.lengthMm)}
                                </span>
                              </td>
                              <td className="p-1.5 text-center font-mono">{toFa(part.quantityPerUnit)}</td>
                              <td className="p-1.5 text-center font-mono font-black text-primary">
                                {toFa(
                                  part.installMeta?.sharedGroupKey
                                    ? part.quantityPerUnit
                                    : part.quantityPerUnit * unitRun,
                                )}
                              </td>
                              <td className="p-1.5 text-center font-mono text-[10px]">
                                {[part.edge.L1, part.edge.L2, part.edge.W1, part.edge.W2]
                                  .map((edge) => edge || "—")
                                  .join("/")}
                              </td>
                              <td className="p-1.5 text-center">
                                {part.geometry.length ? (
                                  <button
                                    type="button"
                                    className="underline text-primary font-semibold"
                                    onClick={() => exportDxf(part.key)}
                                  >
                                    دریافت DXF
                                  </button>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h5 className="mb-1 flex items-center gap-1 text-xs font-bold">
                    <Cpu className="size-3.5" /> عملیات CNC و منبع عمق
                  </h5>
                  {build.cncOps.length ? (
                    <div className="max-h-56 overflow-auto rounded-lg border">
                      <table className="w-full text-[11px]">
                        <thead className="sticky top-0 bg-muted/70">
                          <tr>
                            <th className="p-1.5">#</th>
                            <th className="p-1.5 text-start">قطعه</th>
                            <th className="p-1.5">عملیات</th>
                            <th className="p-1.5">وجه</th>
                            <th className="p-1.5">عرض</th>
                            <th className="p-1.5">عمق</th>
                            <th className="p-1.5">مرجع عمق</th>
                            <th className="p-1.5">ابزار</th>
                            <th className="p-1.5">پیش‌نیاز</th>
                          </tr>
                        </thead>
                        <tbody>
                          {build.cncOps.map((op) => (
                            <tr key={op.id} className="border-t">
                              <td className="p-1.5 text-center font-mono">{toFa(op.order)}</td>
                              <td className="p-1.5">{build.parts.find((p) => p.key === op.partKey)?.name ?? op.partKey}</td>
                              <td className="p-1.5">{op.label}</td>
                              <td className="p-1.5 text-center">{op.face === "FRONT" ? "رو" : op.face === "BACK" ? "پشت" : "لبه"}</td>
                              <td className="p-1.5 text-center">{op.widthMm != null ? toFa(op.widthMm) : "—"}</td>
                              <td className="p-1.5 text-center font-bold">
                                {op.depthMm != null ? `${toFa(op.depthMm)} mm` : "تأیید نشده"}
                              </td>
                              <td className="p-1.5 text-center text-[10px]">
                                {op.depthReference}
                                <span className="block text-[9px] text-muted-foreground">{op.depthSource}</span>
                              </td>
                              <td className="p-1.5 text-center">{op.toolFamily ?? "تعیین نشده"}</td>
                              <td className="p-1.5 text-center text-[10px]">{op.prerequisite.join("، ") || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-xs text-emerald-800">
                      این مدل عملیات CNC ندارد؛ مسیر برش، نوار، سنباده، رنگ و بسته‌بندی کافی است.
                    </p>
                  )}
                </div>

                <div>
                  <h5 className="mb-1 flex items-center gap-1 text-xs font-bold">
                    <Scissors className="size-3.5" /> مسیر تولید هر خانواده
                  </h5>
                  <div className="space-y-1">
                    {build.routes.map((route) => (
                      <div key={route.partFamily} className="rounded-lg border bg-background p-2 text-[11px]">
                        <p className="font-bold">{route.partFamily}</p>
                        <p className="text-muted-foreground">
                          {route.partKeys.map((k) => build.parts.find((p) => p.key === k)?.name ?? k).join("، ")}
                        </p>
                        <p className="mt-1">{route.steps.map((s) => s.title).join(" ← ")}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border bg-muted/20 p-2 text-[11px]">
                  <p className="font-bold">منبع و مجوز</p>
                  <p>
                    {build.source.label} — {build.source.author} — {build.source.license}
                    {build.source.attributionRequired ? " (انتساب الزامی)" : ""}
                  </p>
                  <p className="text-muted-foreground">
                    {build.source.kind === "KARDO_ORIGINAL"
                      ? "طراحی مستقل کاردو؛ هیچ فایل تجاری بازتوزیع نشده است."
                      : build.source.note ?? "منبع مرجع؛ پیش از بازتوزیع، مجوز را بررسی کنید."}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    واحد: mm · مبدأ: TOP_LEFT · محورها: X_RIGHT_Y_DOWN
                  </p>
                </div>
              </div>
            </details>

            <details className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
              <summary className="cursor-pointer text-sm font-black text-amber-900">
                پروفایل فنی و تأیید مسئول فنی (آزادسازی CNC)
              </summary>
              <div className="mt-3 space-y-3">
                <p className="text-[11px] text-amber-900/80">
                  عمق شیار، خانوادهٔ ابزار و پروفایل دستگاه را وارد کنید. این مقادیر حدس زده نمی‌شوند و
                  فقط با تأیید مسئول فنی، وضعیت «آمادهٔ تولید» می‌شود. با تغییر ابعاد، ضخامت یا تعداد شیار،
                  تأییدها باطل و دوباره اعتبارسنجی می‌شوند.
                </p>
                {build.readiness.issues.filter((i) => i.severity === "blocker").length ? (
                  <ul className="list-disc space-y-1 ps-4 text-[11px] text-rose-800">
                    {build.readiness.issues
                      .filter((i) => i.severity === "blocker")
                      .slice(0, 8)
                      .map((issue, index) => (
                        <li key={`${issue.code}-${index}`}>{issue.label}</li>
                      ))}
                  </ul>
                ) : null}
                {build.cncOps.length ? (
                  <>
                    <label className="block text-xs font-bold">
                      نام مسئول فنی
                      <Input
                        className="mt-1 h-8 text-xs"
                        value={approverName}
                        onChange={(e) => setApproverName(e.target.value)}
                        placeholder="نام و نقش تأییدکننده"
                      />
                    </label>
                    <div className="space-y-2">
                      {build.cncOps.map((op) => (
                        <div key={op.id} className="grid grid-cols-1 gap-1.5 rounded-lg border bg-background p-2 sm:grid-cols-4">
                          <p className="text-[11px] font-bold sm:col-span-4">
                            {build.parts.find((p) => p.key === op.partKey)?.name ?? op.partKey} · {op.label} ·{" "}
                            {op.face === "FRONT" ? "وجه رو" : op.face === "BACK" ? "وجه پشت" : "لبه"}
                          </p>
                          <Input
                            className="h-7 text-[11px]"
                            placeholder="عمق (mm)"
                            inputMode="decimal"
                            value={profileDraft[op.id]?.depth ?? ""}
                            onChange={(e) =>
                              setProfileDraft((prev) => ({
                                ...prev,
                                [op.id]: {
                                  ...prev[op.id],
                                  depth: e.target.value,
                                  tool: prev[op.id]?.tool ?? "",
                                  machine: prev[op.id]?.machine ?? "",
                                },
                              }))
                            }
                          />
                          <Input
                            className="h-7 text-[11px]"
                            placeholder="خانوادهٔ ابزار"
                            value={profileDraft[op.id]?.tool ?? ""}
                            onChange={(e) =>
                              setProfileDraft((prev) => ({
                                ...prev,
                                [op.id]: {
                                  ...prev[op.id],
                                  tool: e.target.value,
                                  depth: prev[op.id]?.depth ?? "",
                                  machine: prev[op.id]?.machine ?? "",
                                },
                              }))
                            }
                          />
                          <Input
                            className="h-7 text-[11px] sm:col-span-2"
                            placeholder="شناسهٔ پروفایل دستگاه"
                            value={profileDraft[op.id]?.machine ?? ""}
                            onChange={(e) =>
                              setProfileDraft((prev) => ({
                                ...prev,
                                [op.id]: {
                                  ...prev[op.id],
                                  machine: e.target.value,
                                  depth: prev[op.id]?.depth ?? "",
                                  tool: prev[op.id]?.tool ?? "",
                                },
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                    <Button type="button" size="sm" onClick={approveProfile} className="w-full">
                      <ShieldCheck className="size-3.5" /> تأیید پروفایل فنی و آزادسازی CNC
                    </Button>
                  </>
                ) : (
                  <p className="text-xs text-emerald-800">این مدل CNC ندارد و تأیید پروفایل ابزار لازم نیست.</p>
                )}
              </div>
            </details>
          </div>

          {(() => {
            const applyActionPanel = (
              <div className="rounded-xl border bg-card p-3 space-y-3">
                <p className="text-xs font-black">
                  {editingInstanceId ? "به‌روزرسانی این ردیف در سفارش" : "ثبت این یونیت / نما در سفارش"}
                </p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="text-[11px] font-bold sm:col-span-2">
                    نام یونیت / موقعیت در سفارش
                    <Input
                      className="mt-1 h-8 text-xs"
                      value={customUnitName}
                      onChange={(e) => setCustomUnitName(e.target.value)}
                      placeholder="مثلاً یونیت زمینی ۱ — سمت سینک"
                    />
                  </label>
                  <label className="text-[11px] font-bold">
                    تیراژ مستقل این ردیف
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      className="mt-1 h-8 text-xs font-mono text-center font-bold"
                      value={unitRun}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isSafeInteger(n) && n > 0) setUnitRun(n);
                      }}
                    />
                  </label>
                </div>

                <p className="text-[11px] text-muted-foreground">
                  تیراژ این ردیف ({toFa(unitRun)} واحد) فقط قطعات همین محصول را ضرب می‌کند و تعداد سایر یونیت‌ها یا ستون‌ها را تغییر نمی‌دهد.
                </p>

                {build.readiness.design === "BLOCKED" && (
                  <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                    این طراحی به دلیل خطای هندسی یا تداخل مسدود است؛ ابتدا پارامترها را اصلاح کنید.
                  </p>
                )}

                <Button type="button" className="w-full" onClick={applyToOrder}>
                  <CheckCircle2 className="size-4" />{" "}
                  {editingInstanceId
                    ? `ذخیره تغییرات «${customUnitName || build.nameFa}» (تیراژ ${toFa(unitRun)})`
                    : `افزودن «${customUnitName || build.nameFa}» با تیراژ ${toFa(unitRun)} به سفارش`}
                </Button>

                <div className="border-t pt-2">
                  <label className="text-[11px] font-bold">
                    ذخیره به‌عنوان الگوی جدید کارگاه
                    <Input
                      className="mt-1 h-8 text-xs"
                      value={workshopName}
                      onChange={(e) => setWorkshopName(e.target.value)}
                      placeholder="نام الگوی کارگاه"
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2 w-full"
                    disabled={!canManageLibrary || saving}
                    onClick={saveAsWorkshop}
                  >
                    {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                    ذخیره روی سرور (مشترک بین دستگاه‌ها)
                  </Button>
                  {!canManageLibrary ? (
                    <p className="mt-1 text-[10px] text-amber-700">برای ذخیرهٔ الگو، مجوز مدیریت طراحی لازم است.</p>
                  ) : null}
                </div>
              </div>
            );

            if (previewTarget) {
              return createPortal(
                <div className={cn("space-y-4", mobilePane === "DESIGN" && "hidden lg:block")}>
                  {preview}
                  {applyActionPanel}
                </div>,
                previewTarget,
              );
            }

            return (
              <div className={cn("lg:col-span-5 space-y-4", mobilePane === "DESIGN" && "hidden lg:block")}>
                {preview}
                {applyActionPanel}
              </div>
            );
          })()}
        </div>
      ) : null}
    </div>
  );
}
