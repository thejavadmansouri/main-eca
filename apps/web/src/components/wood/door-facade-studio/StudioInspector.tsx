"use client";

import * as React from "react";
import {
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Columns3,
  GitBranch,
  History,
  Layers,
  LayoutTemplate,
  Lock,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  ParametricAssemblySpec,
} from "@warehouse-os/wood-engine";
import { CAD_CSS_VARS, CAD_THEME } from "./cad-theme";
import { filterActionableDfmIssues } from "./dfm-messages-fa";
import { InspectorColumnCurveTab } from "./InspectorColumnCurveTab";
import { InspectorCompositeProjectTab } from "./InspectorCompositeProjectTab";
import { InspectorDfmRevisionsTab } from "./InspectorDfmRevisionsTab";
import { InspectorFaceCanvasTab } from "./InspectorFaceCanvasTab";
import { InspectorJointsTab } from "./InspectorJointsTab";
import { InspectorLinearTrimTab } from "./InspectorLinearTrimTab";
import { InspectorOptionsTab } from "./InspectorOptionsTab";
import { InspectorParametricAssemblyTab } from "./InspectorParametricAssemblyTab";
import { InspectorParametricPartCard } from "./InspectorParametricPartCard";
import { InspectorVolumeStackPanel } from "./InspectorVolumeStackPanel";
import {
  parseSubPartFaceAddress,
  useStudioStore,
  type StudioInspectorTabId,
} from "./studio-store";
import { StudioNumberInput } from "./StudioNumberInput";
import { CadTip } from "./StudioTooltip";

export interface StudioInspectorProps {
  orderId?: string;
  className?: string;
}

export type { StudioInspectorTabId };

export type InspectorSectionId =
  | "selected_part"
  | "volumes"
  | "options"
  | "face_canvas"
  | "column_curve"
  | "joints_constraints"
  | "parametric_builder"
  | "linear_trim"
  | "composite_project";

export const sectionLabels: Record<InspectorSectionId, string> = {
  selected_part: "قطعه", volumes: "حجم", options: "متریال", face_canvas: "بوم",
  column_curve: "هندسه", joints_constraints: "اتصالات", parametric_builder: "ساختار",
  linear_trim: "پروفیل", composite_project: "اجزا",
};

interface SectionMeta {
  id: InspectorSectionId;
  titleFa: string;
  icon: React.ReactNode;
  defaultOpen?: boolean;
}

const ROW_KIND_LABELS: Record<string, string> = {
  FLAT_PANEL: "درب / پنل تخت",
  COLUMN: "ستون چندوجهی / ترکیبی",
  CURVE_ARCH: "قوس / طاق منحنی",
  COMPOSITE_PROJECT: "پروژه ترکیبی (کافی‌بار)",
  PARAMETRIC_ASSEMBLY: "ساختار پارامتریک کاردو",
  LINEAR_TRIM: "تاج، پاخور و زیرچراغی",
  ACCESSORY: "اکسسوری / یراق",
};

export function getContextSections(rowKind: string | undefined): SectionMeta[] {
  if (rowKind === "FLAT_PANEL") {
    return [
      {
        id: "volumes",
        titleFa: "حجم مثبت (+) و منفی (−)",
        icon: <Box className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
      {
        id: "options",
        titleFa: "گزینه‌ها و متریال",
        icon: <SlidersHorizontal className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
      {
        id: "face_canvas",
        titleFa: "قاب، بوم و ابزار سطح",
        icon: <LayoutTemplate className="size-3 text-[#9fa5b0]" />,
      },
    ];
  }
  if (rowKind === "COLUMN") {
    return [
      {
        id: "column_curve",
        titleFa: "هندسه ستون و اضلاع",
        icon: <Columns3 className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
      {
        id: "volumes",
        titleFa: "حجم مثبت (+) و منفی (−) ضلع",
        icon: <Box className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "face_canvas",
        titleFa: "قاب، بوم و ابزار سطح",
        icon: <LayoutTemplate className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "options",
        titleFa: "گزینه‌ها و متریال",
        icon: <SlidersHorizontal className="size-3 text-[#9fa5b0]" />,
      },
    ];
  }
  if (rowKind === "CURVE_ARCH") {
    return [
      {
        id: "column_curve",
        titleFa: "هندسه قوس و پوسته",
        icon: <Columns3 className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
      {
        id: "face_canvas",
        titleFa: "قاب، بوم و ابزار سطح",
        icon: <LayoutTemplate className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "options",
        titleFa: "گزینه‌ها و متریال",
        icon: <SlidersHorizontal className="size-3 text-[#9fa5b0]" />,
      },
    ];
  }
  if (rowKind === "PARAMETRIC_ASSEMBLY") {
    return [
      {
        id: "selected_part",
        titleFa: "ویرایش تک‌قطعه",
        icon: <Box className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "parametric_builder",
        titleFa: "ساختار و پیکربندی زنده",
        icon: <Sparkles className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
      {
        id: "joints_constraints",
        titleFa: "اتصالات و قیود قطعات",
        icon: <GitBranch className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "volumes",
        titleFa: "حجم مثبت (+) و منفی (−) قطعه",
        icon: <Box className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "face_canvas",
        titleFa: "قاب، بوم و ابزار روی وجه",
        icon: <LayoutTemplate className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "options",
        titleFa: "گزینه‌ها و متریال عمومی",
        icon: <SlidersHorizontal className="size-3 text-[#9fa5b0]" />,
      },
    ];
  }
  if (rowKind === "COMPOSITE_PROJECT") {
    return [
      {
        id: "composite_project",
        titleFa: "اجزای پروژه ترکیبی و چیدمان ۳بعدی",
        icon: <Layers className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
      {
        id: "volumes",
        titleFa: "حجم مثبت (+) و منفی (−)",
        icon: <Box className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "column_curve",
        titleFa: "هندسه ستون / قوس زیرمجموعه",
        icon: <Columns3 className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "face_canvas",
        titleFa: "قاب، بوم و ابزار سطح",
        icon: <LayoutTemplate className="size-3 text-[#9fa5b0]" />,
      },
      {
        id: "options",
        titleFa: "گزینه‌ها و متریال",
        icon: <SlidersHorizontal className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
    ];
  }
  if (rowKind === "LINEAR_TRIM") {
    return [
      {
        id: "linear_trim",
        titleFa: "پیکربندی تاج، پاخور و زیرچراغی",
        icon: <Sparkles className="size-3 text-[#9fa5b0]" />,
        defaultOpen: true,
      },
      {
        id: "options",
        titleFa: "گزینه‌ها و متریال عمومی",
        icon: <SlidersHorizontal className="size-3 text-[#9fa5b0]" />,
      },
    ];
  }
  return [
    {
      id: "options",
      titleFa: "گزینه‌ها و پیش‌فرض‌های پروژه",
      icon: <SlidersHorizontal className="size-3 text-[#9fa5b0]" />,
      defaultOpen: true,
    },
  ];
}

function buildDefaultOpenMap(sections: SectionMeta[]): Partial<Record<InspectorSectionId, boolean>> {
  const map: Partial<Record<InspectorSectionId, boolean>> = {};
  for (const s of sections) {
    if (s.defaultOpen) map[s.id] = true;
  }
  return map;
}

export const renderSectionBody = (secId: InspectorSectionId): React.ReactNode => {
    switch (secId) {
      case "selected_part":
        return <InspectorParametricPartCard />;
      case "volumes":
        return <InspectorVolumeStackPanel />;
      case "options":
        return <InspectorOptionsTab />;
      case "face_canvas":
        return <InspectorFaceCanvasTab />;
      case "column_curve":
        return <InspectorColumnCurveTab />;
      case "joints_constraints":
        return <InspectorJointsTab />;
      case "parametric_builder":
        return <InspectorParametricAssemblyTab />;
      case "linear_trim":
        return <InspectorLinearTrimTab />;
      case "composite_project":
        return <InspectorCompositeProjectTab />;
    }
  };

export function StudioInspector({
  orderId,
  className,
}: StudioInspectorProps): React.JSX.Element {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const activeFaceId = useStudioStore((s) => s.activeFaceId);
  const selectedRowIds = useStudioStore((s) => s.selectedRowIds);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const activeTab = useStudioStore((s) => s.activeInspectorTab);
  const setActiveTab = useStudioStore((s) => s.setActiveInspectorTab);
  const setInspectorOpen = useStudioStore((s) => s.setInspectorOpen);
  const setRowLocked = useStudioStore((s) => s.setRowLocked);
  const updateRow = useStudioStore((s) => s.updateRow);
  const mergeRowsIntoCompositeProject = useStudioStore(
    (s) => s.mergeRowsIntoCompositeProject,
  );
  const explicitFocusNonce = useStudioStore((s) => s.explicitFocusNonce);
  const undoStack = useStudioStore((s) => s.undoStack);
  const redoStack = useStudioStore((s) => s.redoStack);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);

  const [dockMode, setDockMode] = React.useState<"PROPERTIES" | "HISTORY">("PROPERTIES");

  const jumpToHistoryIndex = (targetUndoLen: number) => {
    const cur = undoStack.length;
    if (targetUndoLen < cur) {
      for (let i = 0; i < cur - targetUndoLen; i++) undo();
    } else if (targetUndoLen > cur) {
      for (let i = 0; i < targetUndoLen - cur; i++) redo();
    }
  };

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const visibleSections = React.useMemo(
    () => getContextSections(activeRow?.kind),
    [activeRow?.kind],
  );

  const activeParametricPart = React.useMemo(() => {
    if (!activeFaceId || activeRow?.kind !== "PARAMETRIC_ASSEMBLY") return null;
    const addr = parseSubPartFaceAddress(activeFaceId);
    if (!addr.partId) return null;
    const asm = activeRow.spec as unknown as ParametricAssemblySpec;
    return asm?.parts?.find((p) => p.partId === addr.partId) ?? null;
  }, [activeFaceId, activeRow]);

  const activePartLabel = React.useMemo(() => {
    if (!activeFaceId) return null;
    if (activeParametricPart) {
      const addr = parseSubPartFaceAddress(activeFaceId);
      return addr.faceKey && addr.faceKey !== "FRONT"
        ? `${activeParametricPart.label || activeParametricPart.partId} (${addr.faceKey})`
        : activeParametricPart.label || activeParametricPart.partId;
    }
    return activeFaceId;
  }, [activeFaceId, activeParametricPart]);

  // Honest live-apply indicator: every inspector edit is applied to the draft immediately.
  const [appliedNotice, setAppliedNotice] = React.useState(false);
  const firstRenderRef = React.useRef(true);
  const appliedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    setAppliedNotice(true);
    if (appliedTimerRef.current) clearTimeout(appliedTimerRef.current);
    appliedTimerRef.current = setTimeout(() => setAppliedNotice(false), 1800);
    return () => {
      if (appliedTimerRef.current) clearTimeout(appliedTimerRef.current);
    };
  }, [draft]);

  const [openSections, setOpenSections] = React.useState<
    Partial<Record<InspectorSectionId, boolean>>
  >(() => {
    const initial = buildDefaultOpenMap(visibleSections);
    if (
      activeTab !== "dfm_revisions" &&
      visibleSections.some((s) => s.id === activeTab) &&
      (explicitFocusNonce > 0 || activeTab !== "options")
    ) {
      initial[activeTab] = true;
    }
    if (activeParametricPart) {
      initial.selected_part = true;
    }
    return initial;
  });

  const [dfmDrawerOpen, setDfmDrawerOpen] = React.useState<boolean>(
    () => activeTab === "dfm_revisions",
  );

  const sectionRefs = React.useRef<
    Partial<Record<InspectorSectionId, HTMLElement | null>>
  >({});

  // Sync context defaults on row kind switch + open target section/DFM/part on store jumps.
  const prevRowKindRef = React.useRef<string | undefined>(activeRow?.kind);
  const prevTabRef = React.useRef<StudioInspectorTabId>(activeTab);
  const prevFocusNonceRef = React.useRef<number>(explicitFocusNonce);
  const prevActivePartIdRef = React.useRef<string | null>(activeParametricPart?.partId ?? null);

  React.useEffect(() => {
    const nextKind = activeRow?.kind;
    const nextPartId = activeParametricPart?.partId ?? null;
    const kindChanged = nextKind !== prevRowKindRef.current;
    const tabChanged = activeTab !== prevTabRef.current;
    const explicitJump = explicitFocusNonce !== prevFocusNonceRef.current;
    const partSelectedChanged = nextPartId !== null && nextPartId !== prevActivePartIdRef.current;

    prevRowKindRef.current = nextKind;
    prevTabRef.current = activeTab;
    prevFocusNonceRef.current = explicitFocusNonce;
    prevActivePartIdRef.current = nextPartId;

    if (!kindChanged && !tabChanged && !explicitJump && !partSelectedChanged) return;

    if (explicitJump) {
      setDockMode("PROPERTIES");
      setDfmDrawerOpen(activeTab === "dfm_revisions");
      if (activeTab !== "dfm_revisions") {
        // Wait for a hidden inspector to reopen and the requested section to expand.
        window.requestAnimationFrame?.(() => {
          if (useStudioStore.getState().explicitFocusNonce === explicitFocusNonce) {
            sectionRefs.current[activeTab]?.scrollIntoView?.({ block: "start", inline: "nearest" });
          }
        });
      }
    }

    if (kindChanged) {
      const defaults = buildDefaultOpenMap(visibleSections);
      if (
        (explicitJump || tabChanged) &&
        activeTab !== "dfm_revisions" &&
        visibleSections.some((s) => s.id === activeTab)
      ) {
        defaults[activeTab] = true;
      }
      if (nextPartId) {
        defaults.selected_part = true;
      }
      setOpenSections(defaults);
      if ((explicitJump || tabChanged) && activeTab === "dfm_revisions") {
        setDfmDrawerOpen(true);
      }
      return;
    }

    if (partSelectedChanged) {
      setOpenSections((prev) => ({ ...prev, selected_part: true }));
    }

    if (tabChanged || explicitJump) {
      if (activeTab === "dfm_revisions") {
        setDfmDrawerOpen(true);
      } else if (visibleSections.some((s) => s.id === activeTab)) {
        setOpenSections((prev) => ({ ...prev, [activeTab]: true }));
        if (!explicitJump) sectionRefs.current[activeTab]?.scrollIntoView?.({ block: "nearest" });
      }
    }
  }, [activeRow?.kind, activeTab, explicitFocusNonce, visibleSections, activeParametricPart?.partId]);

  const actionableIssues = React.useMemo(
    () => filterActionableDfmIssues(compiledPlan.dfm.issues, draft.rows.length),
    [compiledPlan.dfm.issues, draft.rows.length],
  );

  const blockedCount = React.useMemo(
    () => actionableIssues.filter((i) => i.severity === "BLOCKED").length,
    [actionableIssues],
  );
  const warningCount = React.useMemo(
    () => actionableIssues.filter((i) => i.severity === "WARNING").length,
    [actionableIssues],
  );

  const toggleSection = (secId: InspectorSectionId) => {
    const willOpen = !openSections[secId];
    setOpenSections((prev) => ({ ...prev, [secId]: willOpen }));
    if (willOpen && secId !== "composite_project" && secId !== "selected_part") {
      setActiveTab(secId);
    }
  };


  return (
    <aside
      dir="rtl"
      data-testid="studio-inspector"
      style={CAD_CSS_VARS}
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden border",
        CAD_THEME.sidePanel,
        className,
      )}
    >
      {/* Compact Monochrome Properties Palette Header */}
      <div className="shrink-0 space-y-1 border-b border-[#141517] bg-[#212226] px-2 py-1">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="min-w-0 flex items-center gap-1.5">
            <div className="truncate text-[10px] font-semibold text-[#e1e3e8]">
              {selectedRowIds.length > 1
                ? `${selectedRowIds.length} ردیف انتخاب‌شده`
                : activeRow
                  ? activeRow.label || activeRow.studioRowId
                  : "تنظیمات پروژه"}
            </div>
            {selectedRowIds.length >= 2 && (
              <button
                type="button"
                data-testid="inspector-merge-composite-btn"
                onClick={() => mergeRowsIntoCompositeProject(selectedRowIds)}
                className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[2px] border border-[#2dd4bf]/50 bg-[#0f766e]/30 px-1.5 text-[9px] font-medium text-[#5eead4] hover:bg-[#0f766e]/50"
              >
                <Layers className="size-2.5" />
                <span>ادغام در پروژه ترکیبی</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <CadTip label="تغییرات قطعه بلافاصله روی طرح اعمال می‌شود">
              <span
                data-testid="inspector-live-apply-indicator"
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex h-[20px] items-center gap-1 rounded-[2px] border px-1.5 text-[9px] font-medium transition",
                  appliedNotice
                    ? "border-[#5bb872]/50 bg-[#5bb872]/15 text-[#5bb872]"
                    : "border-[#3c3e45] bg-[#1d1e21] text-[#9fa5b0]",
                )}
              >
                <Check className="size-2.5" />
                <span>{appliedNotice ? "اعمال شد" : "اعمال زنده"}</span>
              </span>
            </CadTip>

            <Badge
              variant="outline"
              className="h-[20px] rounded-[2px] border-[#3c3e45] bg-[#1d1e21] px-1.5 py-0 font-mono text-[9px] text-[#9fa5b0]"
            >
              {displayUnit}
            </Badge>

            <CadTip label="بستن پنل تکمیل خصایص" side="bottom">
              <button
                type="button"
                data-testid="inspector-close-btn"
                aria-label="بستن پنل تکمیل خصایص"
                onClick={() => setInspectorOpen(false)}
                className="inline-flex h-[20px] w-[20px] items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]"
              >
                <X className="size-3" />
              </button>
            </CadTip>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1 text-[9px] text-[#8d939e]">
            <span>
              {activeRow
                ? ROW_KIND_LABELS[activeRow.kind] ?? activeRow.kind
                : "بدون ردیف فعال"}
            </span>
            {activePartLabel && (
              <span
                data-testid="inspector-active-part-badge"
                className="max-w-[150px] truncate rounded-[2px] border border-[#2f7fe0]/50 bg-[#114c86]/50 px-1.5 py-px text-[9px] text-[#e1e3e8]"
                title={activePartLabel}
              >
                {activePartLabel}
              </span>
            )}
          </div>

          {activeRow?.locked && (
            <button
              type="button"
              data-testid="inspector-unlock-row-btn"
              onClick={() => setRowLocked(activeRow.studioRowId, false)}
              className="inline-flex items-center gap-1 rounded-[2px] border border-[#d89b38]/50 bg-[#d89b38]/10 px-1.5 py-0.5 text-[9px] font-medium text-[#d89b38] hover:bg-[#d89b38]/20"
            >
              <Lock className="size-2.5" />
              <span>قفل‌شده · باز کردن</span>
            </button>
          )}
        </div>
      </div>

      {/* Photoshop-style Compact Quick Dock Panel Switcher Bar */}
      <div
        data-testid="inspector-dock-switcher"
        className="flex max-h-24 shrink-0 flex-wrap items-center gap-1 overflow-y-auto border-b border-[#141517] bg-background p-1.5 text-[11px]"
      >
        <CadTip label="مشخصات و تنظیمات کامل قطعه" side="bottom">
          <button
            type="button"
            data-testid="inspector-dock-tab-properties"
            aria-label="مشخصات"
            onClick={() => setDockMode("PROPERTIES")}
            className={cn(
              "inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] font-medium transition-colors",
              dockMode === "PROPERTIES"
                ? "border-[#2f7fe0] bg-[#114c86] text-white"
                : "border-transparent text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]",
            )}
          >
            <SlidersHorizontal className="size-3" />
            <span>مشخصات</span>
          </button>
        </CadTip>

        {visibleSections.map((sec) => (
          <CadTip key={`jump-${sec.id}`} label={sec.titleFa} side="bottom">
            <button
              type="button"
              data-testid={`inspector-quick-jump-${sec.id}`}
              aria-label={sec.titleFa}
              onClick={() => {
                setDockMode("PROPERTIES");
                setOpenSections((prev) => ({ ...prev, [sec.id]: true }));
                if (sec.id !== "composite_project" && sec.id !== "selected_part") {
                  setActiveTab(sec.id);
                }
                requestAnimationFrame(() => {
                  sectionRefs.current[sec.id]?.scrollIntoView?.({ block: "start" });
                });
              }}
              className={cn(
                "inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded border px-1.5 transition-colors",
                dockMode === "PROPERTIES" && openSections[sec.id]
                  ? "border-[#4a4d55] bg-[#28292d] text-[#e1e3e8]"
                  : "border-transparent text-[#8d939e] hover:bg-[#36383e] hover:text-[#e1e3e8]",
              )}
            >
              {sec.id === "volumes" ? (
                <span className="font-mono text-[9.5px] font-bold">±</span>
              ) : (
                sec.icon
              )}
              <span>{sectionLabels[sec.id]}</span>
            </button>
          </CadTip>
        ))}

        <CadTip label="تاریخچه مراحل ویرایش (Undo/Redo)" side="bottom">
          <button
            type="button"
            data-testid="inspector-dock-tab-history"
            aria-label="تاریخچه مراحل ویرایش"
            onClick={() => setDockMode("HISTORY")}
            className={cn(
              "mr-auto inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[2px] border px-1.5 text-[9.5px] font-medium transition-colors",
              dockMode === "HISTORY"
                ? "border-[#2f7fe0] bg-[#114c86] text-white"
                : "border-transparent text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]",
            )}
          >
            <History className="size-3" />
            <span>تاریخچه</span>
            {undoStack.length > 0 && (
              <span className="rounded-[2px] bg-[#1d1e21] px-1 font-mono text-[8.5px] text-[#9fa5b0]">
                {undoStack.length}
              </span>
            )}
          </button>
        </CadTip>
      </div>

      {/* Main Body: Properties Palette OR Photoshop History Panel */}
      {dockMode === "HISTORY" ? (
        <div
          data-testid="inspector-history-panel"
          className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-background p-2 text-[11px] text-[#e1e3e8]"
        >
          <div className="flex items-center justify-between border-b border-[#3c3e45] pb-1.5">
            <span className="flex items-center gap-1 text-[10.5px] font-semibold text-[#e1e3e8]">
              <History className="size-3.5 text-[#9fa5b0]" />
              <span>تاریخچه عملیات (History)</span>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={undo}
                title="بازگشت یک مرحله (Ctrl+Z)"
                className="inline-flex items-center gap-0.5 rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 py-0.5 text-[10px] text-[#d9dde4] hover:bg-[#36383e] disabled:opacity-35"
              >
                <RotateCcw className="size-3" />
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={redo}
                title="تکرار یک مرحله (Ctrl+Y)"
                className="inline-flex items-center gap-0.5 rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 py-0.5 text-[10px] text-[#d9dde4] hover:bg-[#36383e] disabled:opacity-35"
              >
                <RotateCw className="size-3" />
              </button>
            </div>
          </div>

          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => jumpToHistoryIndex(0)}
              className={cn(
                "flex w-full items-center justify-between rounded-[2px] border px-2 py-1 text-right text-[10.5px]",
                undoStack.length === 0
                  ? "border-[#2f7fe0] bg-[#114c86] text-white"
                  : "border-transparent bg-[#212226] text-[#9fa5b0] hover:bg-[#303237] hover:text-[#e1e3e8]",
              )}
            >
              <span>وضعیت اولیه پروژه</span>
              <span className="font-mono text-[9.5px] opacity-75">#0</span>
            </button>

            {undoStack.map((cmd, idx) => {
              const isCurrent = idx === undoStack.length - 1;
              return (
                <button
                  key={`hist-undo-${idx}-${cmd.label}`}
                  type="button"
                  onClick={() => jumpToHistoryIndex(idx + 1)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-[2px] border px-2 py-1 text-right text-[10.5px]",
                    isCurrent
                      ? "border-[#2f7fe0] bg-[#114c86] text-white"
                      : "border-transparent bg-[#212226] text-[#d9dde4] hover:bg-[#303237]",
                  )}
                >
                  <span className="truncate">{cmd.label || `تغییر #${idx + 1}`}</span>
                  <span className="font-mono text-[9.5px] opacity-75">#{idx + 1}</span>
                </button>
              );
            })}

            {redoStack
              .slice()
              .reverse()
              .map((cmd, revIdx) => {
                const targetLen = undoStack.length + revIdx + 1;
                return (
                  <button
                    key={`hist-redo-${revIdx}-${cmd.label}`}
                    type="button"
                    onClick={() => jumpToHistoryIndex(targetLen)}
                    className="flex w-full items-center justify-between rounded-[2px] border border-transparent bg-[#1d1e21] px-2 py-1 text-right text-[10.5px] text-[#737882] hover:bg-[#303237] hover:text-[#d9dde4]"
                  >
                    <span className="truncate">{cmd.label || `مرحله بعدی #${targetLen}`}</span>
                    <span className="font-mono text-[9.5px]">بازنشانی‌شده</span>
                  </button>
                );
              })}
          </div>

          {undoStack.length === 0 && redoStack.length === 0 && (
            <div className="rounded-[2px] border border-dashed border-[#3c3e45] bg-[#212226] p-3 text-center text-[10.5px] text-[#8d939e]">
              هنوز تغییری ثبت نشده است. با هر ویرایش در بوم یا جدول، مراحل اینجا ثبت می‌شوند.
            </div>
          )}
        </div>
      ) : (
        /* Context-Aware Accordion Body */
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-background p-1.5 text-[#e1e3e8]">
          {visibleSections.map((sec) => {
            const isOpen = Boolean(openSections[sec.id]);
            return (
              <section
                key={sec.id}
                ref={(el) => {
                  sectionRefs.current[sec.id] = el;
                }}
                data-testid={`inspector-section-${sec.id}`}
                className="overflow-hidden rounded-[2px] border border-[#141517] bg-[#212226]"
              >
                <button
                  type="button"
                  data-testid={`inspector-section-toggle-${sec.id}`}
                  aria-expanded={isOpen}
                  aria-controls={`inspector-section-body-${sec.id}`}
                  onClick={() => toggleSection(sec.id)}
                  className="flex w-full items-center justify-between gap-2 bg-[#303237] px-2 py-1 text-right text-[10.5px] font-semibold text-[#e1e3e8] transition-colors hover:bg-[#36383e]"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {sec.icon}
                    <span className="truncate">
                      {sec.id === "selected_part" && activeParametricPart
                        ? `${sec.titleFa} · ${activeParametricPart.label || activeParametricPart.partId}`
                        : sec.titleFa}
                    </span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="size-3 shrink-0 text-[#8d939e]" />
                  ) : (
                    <ChevronLeft className="size-3 shrink-0 text-[#8d939e]" />
                  )}
                </button>

                {isOpen && (
                  <div
                    id={`inspector-section-body-${sec.id}`}
                    data-testid={`inspector-section-body-${sec.id}`}
                    className="border-t border-[#141517] p-2"
                  >
                    {renderSectionBody(sec.id)}
                  </div>
                )}
              </section>
            );
          })}

          {/* Progressive Disclosure Accordion for Secondary Structural Settings */}
          {activeRow && (
            <details
              data-testid="inspector-secondary-accordion"
              className="rounded-[2px] border border-[#141517] bg-[#212226] p-1.5 text-[10.5px]"
            >
              <summary className="cursor-pointer font-semibold text-[#9fa5b0] hover:text-[#e1e3e8]">
                تنظیمات سازه‌ای ثانویه (قید استحکام، پشت‌کار، جزئیات DFM)
              </summary>
              <div className="mt-1.5 space-y-1.5 border-t border-[#3c3e45] pt-1.5">
                {activeRow.kind === "COLUMN" &&
                  (() => {
                    const sp = activeRow.spec as {
                      columnSpec?: Record<string, unknown>;
                    };
                    const cs = sp.columnSpec ?? {};
                    const bulkheadsOn = cs.generateBulkheads !== false;
                    const spacingMm =
                      typeof cs.bulkheadSpacingMm === "number"
                        ? cs.bulkheadSpacingMm
                        : 500;
                    return (
                      <>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-[#d9dde4]">
                            قید استحکام داخلی (Bulkhead):
                          </span>
                          <input
                            type="checkbox"
                            checked={bulkheadsOn}
                            onChange={(e) =>
                              updateRow(activeRow.studioRowId, (cur) => {
                                const curSp = cur.spec as {
                                  columnSpec?: Record<string, unknown>;
                                };
                                return {
                                  ...cur,
                                  spec: {
                                    ...curSp,
                                    columnSpec: {
                                      ...(curSp.columnSpec ?? {}),
                                      generateBulkheads: e.target.checked,
                                    },
                                  },
                                };
                              })
                            }
                            className="accent-[#2f7fe0]"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-[#d9dde4]">فاصله قیدها (mm):</span>
                          <StudioNumberInput
                            variant="raw"
                            min={150}
                            max={2000}
                            clampOnBlur
                            value={spacingMm}
                            onCommit={(v) =>
                              updateRow(activeRow.studioRowId, (cur) => {
                                const curSp = cur.spec as {
                                  columnSpec?: Record<string, unknown>;
                                };
                                return {
                                  ...cur,
                                  spec: {
                                    ...curSp,
                                    columnSpec: {
                                      ...(curSp.columnSpec ?? {}),
                                      bulkheadSpacingMm: v,
                                    },
                                  },
                                };
                              })
                            }
                            className="w-20 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1.5 py-0.5 font-mono text-[10.5px] text-[#e1e3e8]"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-[#d9dde4]">
                            حلقه بسته ستون (پشت‌بسته):
                          </span>
                          <input
                            type="checkbox"
                            checked={cs.closedLoop === true}
                            onChange={(e) =>
                              updateRow(activeRow.studioRowId, (cur) => {
                                const curSp = cur.spec as {
                                  columnSpec?: Record<string, unknown>;
                                };
                                return {
                                  ...cur,
                                  spec: {
                                    ...curSp,
                                    columnSpec: {
                                      ...(curSp.columnSpec ?? {}),
                                      closedLoop: e.target.checked,
                                    },
                                  },
                                };
                              })
                            }
                            className="accent-[#2f7fe0]"
                          />
                        </label>
                      </>
                    );
                  })()}
                <div className="flex items-center justify-between text-[10px] text-[#8d939e]">
                  <span>خلاصه کنترل ساخت (DFM):</span>
                  <span className="font-mono text-[#d9dde4]">
                    {blockedCount} خطا · {warningCount} هشدار
                  </span>
                </div>
              </div>
            </details>
          )}
        </div>
      )}

      {/* Fixed Bottom DFM Status Bar + Expandable DFM / Revisions Drawer */}
      <div className="shrink-0 border-t border-[#141517] bg-[#212226]">
        {dfmDrawerOpen && (
          <div
            data-testid="inspector-dfm-drawer"
            className="max-h-72 overflow-y-auto border-b border-[#141517] bg-[#28292d] p-2 text-[#e1e3e8]"
          >
            <div className="mb-1.5 flex items-center justify-between border-b border-[#3c3e45] pb-1 text-[10.5px]">
              <span className="flex items-center gap-1.5 font-semibold text-[#e1e3e8]">
                <ShieldAlert className="size-3 text-[#9fa5b0]" />
                <span>کنترل قابلیت ساخت (DFM) و نسخه‌ها</span>
              </span>
              <button
                type="button"
                data-testid="inspector-dfm-drawer-close"
                onClick={() => setDfmDrawerOpen(false)}
                className="inline-flex items-center gap-0.5 rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 py-0.5 text-[9.5px] text-[#9fa5b0] hover:text-[#e1e3e8]"
              >
                <X className="size-2.5" />
                <span>بستن</span>
              </button>
            </div>
            <InspectorDfmRevisionsTab orderId={orderId} />
          </div>
        )}

        <button
          type="button"
          data-testid="inspector-dfm-bar-toggle"
          aria-expanded={dfmDrawerOpen}
          onClick={() => setDfmDrawerOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-[10.5px] transition-colors hover:bg-[#303237]"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <ShieldAlert className="size-3 shrink-0 text-[#8d939e]" />
            <span className="font-semibold text-[#d9dde4]">
              وضعیت ساخت (DFM):
            </span>
            {blockedCount > 0 && (
              <span
                data-testid="inspector-dfm-error-pill"
                className="rounded-[2px] border border-[#dc5b5b]/40 bg-[#dc5b5b]/10 px-1.5 py-px text-[9.5px] font-medium text-[#dc5b5b]"
              >
                {blockedCount} خطا
              </span>
            )}
            {warningCount > 0 && (
              <span
                data-testid="inspector-dfm-warn-pill"
                className="rounded-[2px] border border-[#d89b38]/40 bg-[#d89b38]/10 px-1.5 py-px text-[9.5px] font-medium text-[#d89b38]"
              >
                {warningCount} هشدار
              </span>
            )}
            {blockedCount === 0 && warningCount === 0 && (
              <span
                data-testid="inspector-dfm-ok-pill"
                className="rounded-[2px] border border-[#5bb872]/40 bg-[#5bb872]/10 px-1.5 py-px text-[9.5px] font-medium text-[#5bb872]"
              >
                سالم
              </span>
            )}
          </div>

          <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-[#8d939e]">
            {dfmDrawerOpen ? (
              <>
                <ChevronDown className="size-3" />
                <span>بستن</span>
              </>
            ) : (
              <>
                <ChevronUp className="size-3" />
                <span>نمایش</span>
              </>
            )}
          </span>
        </button>
      </div>
    </aside>
  );
}
