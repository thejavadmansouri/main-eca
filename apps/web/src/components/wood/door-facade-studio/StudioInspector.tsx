"use client";

import * as React from "react";
import {
  Check,
  Columns3,
  LayoutTemplate,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { StudioCompositeProjectSpec } from "@warehouse-os/wood-engine";
import { CAD_CSS_VARS, CAD_THEME } from "./cad-theme";
import { filterActionableDfmIssues } from "./dfm-messages-fa";
import { InspectorColumnCurveTab } from "./InspectorColumnCurveTab";
import { InspectorDfmRevisionsTab } from "./InspectorDfmRevisionsTab";
import { InspectorFaceCanvasTab } from "./InspectorFaceCanvasTab";
import { InspectorOptionsTab } from "./InspectorOptionsTab";
import { useStudioStore, type StudioInspectorTabId } from "./studio-store";
import { StudioNumberInput } from "./StudioNumberInput";

export interface StudioInspectorProps {
  orderId?: string;
  className?: string;
}

export type { StudioInspectorTabId };

const ROW_KIND_LABELS: Record<string, string> = {
  FLAT_PANEL: "درب / پنل تخت",
  COLUMN: "ستون چندوجهی / ترکیبی",
  CURVE_ARCH: "قوس / طاق منحنی",
  COMPOSITE_PROJECT: "پروژه ترکیبی (کافی‌بار)",
};

export function StudioInspector({
  orderId,
  className,
}: StudioInspectorProps): React.JSX.Element {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const selectedRowIds = useStudioStore((s) => s.selectedRowIds);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const activeTab = useStudioStore((s) => s.activeInspectorTab);
  const setActiveTab = useStudioStore((s) => s.setActiveInspectorTab);
  const setInspectorOpen = useStudioStore((s) => s.setInspectorOpen);
  const updateRow = useStudioStore((s) => s.updateRow);
  const updateCompositeSubItemTransform3D = useStudioStore(
    (s) => s.updateCompositeSubItemTransform3D,
  );
  const explicitFocusNonce = useStudioStore((s) => s.explicitFocusNonce);

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const [savedNotice, setSavedNotice] = React.useState(false);
  const firstRenderRef = React.useRef(true);
  const saveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    setSavedNotice(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSavedNotice(false), 1800);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [draft]);

  const handleExplicitSavePiece = () => {
    try {
      window.localStorage.setItem(
        "kardo-studio-inspector-last-saved",
        JSON.stringify({
          savedAt: new Date().toISOString(),
          rowId: activeRow?.studioRowId ?? null,
          draft,
        }),
      );
    } catch {
      // Ignore storage write errors
    }
    setSavedNotice(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSavedNotice(false), 2200);
  };

  // Smart context switching: open curve/column geometry automatically when a curve or column is selected,
  // unless an explicit part/face edit action selected a specific tab (like face_canvas).
  const prevRowKindRef = React.useRef<string | undefined>(activeRow?.kind);
  const prevFocusNonceRef = React.useRef<number>(explicitFocusNonce);
  React.useEffect(() => {
    const nextKind = activeRow?.kind;
    const explicitJump = explicitFocusNonce !== prevFocusNonceRef.current;
    prevFocusNonceRef.current = explicitFocusNonce;
    if (!explicitJump && nextKind && nextKind !== prevRowKindRef.current) {
      if (nextKind === "CURVE_ARCH" || nextKind === "COLUMN") {
        setActiveTab("column_curve");
      } else if (nextKind === "FLAT_PANEL" && activeTab === "column_curve") {
        setActiveTab("options");
      }
    }
    prevRowKindRef.current = nextKind;
  }, [activeRow?.kind, activeTab, explicitFocusNonce, setActiveTab]);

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

  const tabs: readonly {
    id: StudioInspectorTabId;
    labelFa: string;
    icon: React.ReactNode;
    badge?: React.ReactNode;
  }[] = [
    {
      id: "options",
      labelFa: "گزینه‌ها",
      icon: <SlidersHorizontal className="size-3.5" />,
    },
    {
      id: "face_canvas",
      labelFa: "قاب و بوم",
      icon: <LayoutTemplate className="size-3.5" />,
    },
    {
      id: "column_curve",
      labelFa: "ستون / قوس",
      icon: <Columns3 className="size-3.5" />,
    },
    {
      id: "dfm_revisions",
      labelFa: "DFM و نسخه‌ها",
      icon: <ShieldAlert className="size-3.5" />,
      badge:
        blockedCount > 0 ? (
          <span className="rounded-full bg-destructive px-1.5 py-0.2 text-[10px] text-white">
            {blockedCount}
          </span>
        ) : warningCount > 0 ? (
          <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] text-white">
            {warningCount}
          </span>
        ) : undefined,
    },
  ];

  return (
    <aside
      dir="rtl"
      data-testid="studio-inspector"
      style={CAD_CSS_VARS}
      className={cn(
        "flex h-full flex-col overflow-hidden rounded-lg border",
        CAD_THEME.panelBg,
        className,
      )}
    >
      {/* Inspector Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3d45] bg-[#2a2d34] px-2.5 py-2">
        <div className="min-w-0 space-y-0.5">
          <div className="truncate text-xs font-semibold text-[#f3f4f6]">
            {selectedRowIds.length > 1
              ? `${selectedRowIds.length} ردیف انتخاب‌شده`
              : activeRow
                ? activeRow.label || activeRow.studioRowId
                : "تنظیمات پروژه"}
          </div>
          <div className="text-[10.5px] text-[#b4bac5]">
            {activeRow
              ? ROW_KIND_LABELS[activeRow.kind] ?? activeRow.kind
              : "بدون ردیف فعال"}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="inspector-save-piece-btn"
            onClick={handleExplicitSavePiece}
            title="ثبت فوری تغییرات قطعه و ذخیره پشتیبان"
            className={cn(
              "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] font-medium transition",
              savedNotice
                ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-300"
                : "border-[#454a54] bg-[#1c1e22] text-[#e5e7eb] hover:border-[#38bdf8]/60 hover:text-white",
            )}
          >
            {savedNotice ? (
              <>
                <Check className="size-3" />
                <span>ثبت شد</span>
              </>
            ) : (
              <>
                <Save className="size-3 text-[#38bdf8]" />
                <span>ثبت قطعه</span>
              </>
            )}
          </button>

          <Badge variant="outline" className="border-[#454a54] bg-[#1c1e22] font-mono text-[10px] text-[#7dd3fc]">
            {displayUnit}
          </Badge>

          <button
            type="button"
            data-testid="inspector-close-btn"
            aria-label="بستن پنل تکمیل خصایص"
            title="بستن پنل تکمیل خصایص"
            onClick={() => setInspectorOpen(false)}
            className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10.5px] text-[#d1d5db] hover:border-rose-500/60 hover:text-white"
          >
            <X className="size-3" />
            <span>بستن</span>
          </button>
        </div>
      </div>

      {/* Compact CAD 4-Tab Bar */}
      <div className="border-b border-[#3a3d45] bg-[#25272d] px-2 py-1.5">
        <div
          role="tablist"
          aria-label="بخش‌های بازرس مهندسی استودیو"
          className="grid grid-cols-4 gap-1 rounded bg-[#1b1c20] p-0.5"
        >
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`inspector-tab-${tab.id}`}
                data-testid={`inspector-tab-${tab.id}`}
                aria-selected={isSelected}
                aria-controls={`inspector-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center justify-center gap-1 rounded px-1 py-1 text-[10.5px] font-medium transition-colors",
                  isSelected
                    ? "bg-[#343841] text-white font-semibold shadow-xs"
                    : "text-[#b4bac5] hover:bg-[#2a2d34] hover:text-white",
                )}
              >
                {tab.icon}
                <span className="truncate">{tab.labelFa}</span>
                {tab.badge}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Body */}
      <div
        role="tabpanel"
        id={`inspector-panel-${activeTab}`}
        aria-labelledby={`inspector-tab-${activeTab}`}
        className="flex-1 overflow-y-auto p-2.5 text-[#f3f4f6]"
      >
        {activeTab === "options" && <InspectorOptionsTab />}
        {activeTab === "face_canvas" && <InspectorFaceCanvasTab />}
        {activeTab === "column_curve" && <InspectorColumnCurveTab />}
        {activeTab === "dfm_revisions" && <InspectorDfmRevisionsTab orderId={orderId} />}

        {/* Phase 8: COMPOSITE_PROJECT sub-items & Transform3D editor */}
        {activeRow?.kind === "COMPOSITE_PROJECT" && (
          <div
            data-testid="composite-project-inspector"
            className="mt-3 space-y-2 rounded-lg border border-amber-500/35 bg-[#1c1e22] p-2.5 text-[11px]"
          >
            <div className="font-semibold text-amber-300">
              اجزای پروژه ترکیبی و چیدمان سه‌بعدی (Transform3D)
            </div>
            {((activeRow.spec as StudioCompositeProjectSpec)?.subItems ?? []).map((sub) => (
              <div
                key={sub.subItemId}
                data-testid={`composite-subitem-editor-${sub.subItemId}`}
                className="space-y-1.5 rounded border border-[#3a3d45] bg-[#14161a] p-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#f3f4f6]">
                    {sub.label ?? sub.subItemId}
                  </span>
                  <Badge variant="outline" className="font-mono text-[9.5px]">
                    {sub.kind}
                  </Badge>
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px]">
                  {(
                    [
                      ["xMm", "X (mm)"],
                      ["yMm", "Y (mm)"],
                      ["zMm", "Z (mm)"],
                      ["rotYDeg", "RotY°"],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="space-y-0.5">
                      <span className="text-[#9ca3af]">{label}</span>
                      <StudioNumberInput
                        variant="raw"
                        allowNegative
                        aria-label={`${sub.subItemId} ${field}`}
                        data-testid={`composite-transform-${sub.subItemId}-${field}`}
                        value={sub.transform3D?.[field] ?? 0}
                        onCommit={(v) =>
                          updateCompositeSubItemTransform3D(
                            activeRow.studioRowId,
                            sub.subItemId,
                            { [field]: v },
                          )
                        }
                        className="h-6 w-full rounded border border-[#3a3d45] bg-[#1f2229] px-1 font-mono text-[10.5px] text-white"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Progressive Disclosure Accordion for Secondary Structural Settings */}
        {activeRow && (
          <details
            data-testid="inspector-secondary-accordion"
            className="mt-3 rounded-lg border border-[#3a3d45] bg-[#1c1e22] p-2 text-[11px]"
          >
            <summary className="cursor-pointer font-semibold text-[#c4c9d4] hover:text-white">
              تنظیمات سازه‌ای ثانویه (قید استحکام، پشت‌کار، جزئیات DFM)
            </summary>
            <div className="mt-2 space-y-2 border-t border-[#3a3d45] pt-2">
              {activeRow.kind === "COLUMN" && (() => {
                const sp = activeRow.spec as { columnSpec?: Record<string, unknown> };
                const cs = sp.columnSpec ?? {};
                const bulkheadsOn = cs.generateBulkheads !== false;
                const spacingMm =
                  typeof cs.bulkheadSpacingMm === "number" ? cs.bulkheadSpacingMm : 500;
                return (
                  <>
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-[#d1d5db]">قید استحکام داخلی (Bulkhead):</span>
                      <input
                        type="checkbox"
                        checked={bulkheadsOn}
                        onChange={(e) =>
                          updateRow(activeRow.studioRowId, (cur) => {
                            const curSp = cur.spec as { columnSpec?: Record<string, unknown> };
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
                        className="accent-[#38bdf8]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-[#d1d5db]">فاصله قیدها (mm):</span>
                      <StudioNumberInput
                        variant="raw"
                        min={150}
                        max={2000}
                        clampOnBlur
                        value={spacingMm}
                        onCommit={(v) =>
                          updateRow(activeRow.studioRowId, (cur) => {
                            const curSp = cur.spec as { columnSpec?: Record<string, unknown> };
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
                        className="w-20 rounded border border-[#454a54] bg-[#24262b] px-2 py-0.5 font-mono text-[11px] text-[#f3f4f6]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-[#d1d5db]">حلقه بسته ستون (Back Panel):</span>
                      <input
                        type="checkbox"
                        checked={cs.closedLoop === true}
                        onChange={(e) =>
                          updateRow(activeRow.studioRowId, (cur) => {
                            const curSp = cur.spec as { columnSpec?: Record<string, unknown> };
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
                        className="accent-[#38bdf8]"
                      />
                    </label>
                  </>
                );
              })()}
              <div className="flex items-center justify-between text-[10.5px] text-[#9ca3af]">
                <span>خلاصه کنترل ساخت (DFM):</span>
                <span className="font-mono text-[#7dd3fc]">
                  {blockedCount} خطا · {warningCount} هشدار
                </span>
              </div>
            </div>
          </details>
        )}
      </div>
    </aside>
  );
}
