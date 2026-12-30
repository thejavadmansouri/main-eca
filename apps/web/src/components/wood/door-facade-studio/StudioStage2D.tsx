'use client';

import { panelBox } from './panel-layout';
import { panelRegion, regionPath } from './panel-boolean';
import { boardOps, outline } from './panel-operations';
import { KitchenDesigner } from './KitchenDesigner';
import { GuidedDesign } from './GuidedDesign';
import { ZoomContext } from './workspace/Menus';
import * as React from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Columns3,
  DoorClosed,
  EyeOff,
  Hexagon,
  Layers,
  LayoutGrid,
  RotateCcw,
  Ruler,
  Scissors,
  ShieldAlert,
  Sparkles,
  Spline,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CompiledStudioRow, DfmIssue, StudioRow } from '@warehouse-os/wood-engine';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CAD_THEME } from './cad-theme';
import { CadTip } from './StudioTooltip';
import { filterActionableDfmIssues, formatDfmIssueFa } from './dfm-messages-fa';
import { Stage2DBlueprintSvg } from './Stage2DBlueprintSvg';
import { Stage2DCncSectionSvg } from './Stage2DCncSectionSvg';
import { Stage2DLiveZSectionBar } from './Stage2DLiveZSectionBar';
import { Stage2DTrimSectionSvg } from './Stage2DTrimSectionSvg';
import { Stage2DQuickFixDiff } from './Stage2DQuickFixDiff';
import { Stage2DSeamPlanSvg } from './Stage2DSeamPlanSvg';
import { Stage2DTopPlanSvg } from './Stage2DTopPlanSvg';
import { ColumnFaceEditor } from './ColumnFaceEditor';
import { Stage2DUnrolledColumnSvg } from './Stage2DUnrolledColumnSvg';
import { StudioViewer3DLazy } from './StudioViewer3DLazy';
import { createPresetRow } from './studio-presets';
import { isRowHiddenInScene } from './scene-visibility';
import { useStudioStore, type StudioStage2DViewMode } from './studio-store';

export interface StudioStage2DProps {
  className?: string;
}

export type Stage2DViewMode = StudioStage2DViewMode;

function rowKindLabelFa(kind: StudioRow['kind']): string {
  if (kind === 'FLAT_PANEL') return 'درب / پنل';
  if (kind === 'COLUMN') return 'ستون';
  if (kind === 'COMPOSITE_PROJECT') return 'پروژه ترکیبی';
  if (kind === 'PARAMETRIC_ASSEMBLY') return 'سازنده پارامتریک';
  return 'قوس / منحنی';
}

export function StudioStage2D({ className }: StudioStage2DProps): React.JSX.Element {
  const draft = useStudioStore(s => s.draft);
  const compiledPlan = useStudioStore(s => s.compiledPlan);
  const activeRowId = useStudioStore(s => s.activeRowId);
  const activeFaceId = useStudioStore(s => s.activeFaceId);
  const activeZoneId = useStudioStore(s => s.activeZoneId);
  const displayUnit = useStudioStore(s => s.displayUnit);
  const stage2DViewMode = useStudioStore(s => s.stage2DViewMode);
  const setStage2DViewMode = useStudioStore(s => s.setStage2DViewMode);
  const setActiveFace = useStudioStore(s => s.setActiveFace);
  const setActiveZone = useStudioStore(s => s.setActiveZone);
  const focusPartForEditing = useStudioStore(s => s.focusPartForEditing);
  const addRow = useStudioStore(s => s.addRow);
  const setRowHiddenInScene = useStudioStore(s => s.setRowHiddenInScene);
  const selectedPartPair = useStudioStore(s => s.selectedPartPair);
  const selectedParts = useStudioStore(s => s.selectedParts);
  const pairAnchorPart = useStudioStore(s => s.pairAnchorPart);
  const activeTool = useStudioStore(s => s.activeTool);
  const selectPartForPairing = useStudioStore(s => s.selectPartForPairing);

  const [diffIssue, setDiffIssue] = React.useState<DfmIssue | null>(null);
  const [localZoom, setLocalZoom] = React.useState<number>(100);
  const sharedZoom = React.useContext(ZoomContext);
  const zoomPct = sharedZoom?.zoom ?? localZoom;
  const setZoomPct = sharedZoom?.setZoom ?? setLocalZoom;
  const [show3DInCombined, setShow3DInCombined] = React.useState<boolean>(true);
  const viewMode = stage2DViewMode;
  const setViewMode = setStage2DViewMode;

  const activeRow: StudioRow | null = React.useMemo(() => {
    if (draft.rows.length === 0) return null;
    return draft.rows.find(r => r.studioRowId === activeRowId) ?? draft.rows[0] ?? null;
  }, [draft.rows, activeRowId]);

  const compiledRow: CompiledStudioRow | null = React.useMemo(() => {
    if (!activeRow) return null;
    return (
      compiledPlan.rows.find(r => r.studioRowId === activeRow.studioRowId) ??
      compiledPlan.rows[0] ??
      null
    );
  }, [compiledPlan.rows, activeRow]);

  const pairedFaceIds = React.useMemo(() => {
    if (!activeRow) return { a: null, b: null, others: [] as string[] };
    const refA = selectedParts[0] ?? selectedPartPair?.[0] ?? pairAnchorPart;
    const refB = selectedParts[1] ?? selectedPartPair?.[1] ?? null;
    const others = selectedParts
      .slice(2)
      .filter(p => p.rowId === activeRow.studioRowId)
      .map(p => p.faceId ?? p.partId)
      .filter((id): id is string => Boolean(id));
    return {
      a: refA && refA.rowId === activeRow.studioRowId ? (refA.faceId ?? refA.partId) : null,
      b: refB && refB.rowId === activeRow.studioRowId ? (refB.faceId ?? refB.partId) : null,
      others,
    };
  }, [activeRow, selectedParts, selectedPartPair, pairAnchorPart]);

  const [editingColumnId, setEditingColumnId] = React.useState<string | null>(null);
  const editColumnFace = (faceId: string) => {
    if (activeRow?.kind !== 'COLUMN' || activeTool === 'pair_connect') return;
    focusPartForEditing({ rowId: activeRow.studioRowId, faceId });
    setEditingColumnId(activeRow.studioRowId);
  };

  const handleSelectColumnFace = React.useCallback(
    (faceId: string, opts?: { ctrlKey?: boolean }) => {
      if (activeRow && (opts?.ctrlKey || activeTool === 'pair_connect')) {
        const colStaves =
          ((activeRow.spec as { columnSpec?: { staves?: Array<{ id: string; label?: string }> } })
            ?.columnSpec?.staves ?? []);
        const matched = colStaves.find(s => s.id === faceId);
        selectPartForPairing({
          rowId: activeRow.studioRowId,
          partKey: `stave-${faceId}`,
          partId: faceId,
          faceId,
          labelFa: matched?.label || faceId,
          kind: 'COLUMN_STAVE',
        });
        return;
      }
      setActiveFace(faceId);
    },
    [activeRow, activeTool, selectPartForPairing, setActiveFace],
  );

  // Clear diff overlay & keep incompatible views synced cleanly when row switches
  React.useEffect(() => {
    setDiffIssue(null);
    const nextKind = activeRow?.kind;
    if (
      nextKind === 'CURVE_ARCH' &&
      (viewMode === 'blueprint' || viewMode === 'unrolled' || viewMode === 'combined_3view')
    ) {
      setStage2DViewMode('seam_plan');
    } else if (
      nextKind === 'FLAT_PANEL' &&
      (viewMode === 'seam_plan' || viewMode === 'unrolled' || viewMode === 'combined_3view')
    ) {
      setStage2DViewMode('blueprint');
    } else if (nextKind === 'COLUMN' && viewMode === 'blueprint') {
      setStage2DViewMode('combined_3view');
    }
  }, [activeRow?.studioRowId, activeRow?.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!activeRow || !compiledRow) {
    return (
      <div
        data-testid="studio-stage-2d"
        dir="rtl"
        className={cn(
          'flex h-full min-h-0 overflow-auto flex-col items-center justify-center rounded-lg border border-dashed border-[#3d414a] bg-[#1c1e22] p-6 text-center text-[#f3f4f6]',
          className,
        )}
      >
        <div
          data-testid="studio-stage-2d-empty"
          className="flex flex-col items-center justify-center"
        >
        <Ruler className="mb-2 h-8 w-8 text-[#38bdf8]" />
        <div className="mt-3 flex flex-wrap justify-center gap-2"><GuidedDesign /><KitchenDesigner /></div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            data-testid="empty-start-6stave-btn"
            onClick={() => {
              addRow(createPresetRow('col_customer_6stave'));
              setStage2DViewMode('combined_3view');
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[#38bdf8]/50 bg-[#0284c7]/25 px-3 py-1.5 text-xs font-semibold text-[#7dd3fc] hover:bg-[#0284c7]/40"
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>+ ستون لته‌ای (۶ لت)</span>
          </button>
          <button
            type="button"
            data-testid="empty-start-fillet-btn"
            onClick={() => {
              addRow(createPresetRow('col_rect_filleted_r100'));
              setStage2DViewMode('combined_3view');
            }}
            className="inline-flex items-center gap-1.5 rounded border border-violet-400/50 bg-violet-500/20 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/35"
          >
            <Hexagon className="h-3.5 w-3.5 text-violet-300" />
            <span>+ ستون گوشه‌گرد (R100)</span>
          </button>
          <button
            type="button"
            data-testid="empty-start-coffeebar-btn"
            onClick={() => {
              addRow(createPresetRow('coffee_bar_project_classic'));
            }}
            className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
          >
            <Layers className="h-3.5 w-3.5 text-amber-300" />
            <span>+ کافی‌بار ترکیبی</span>
          </button>
          <button
            type="button"
            onClick={() => {
              addRow(createPresetRow('door_shaker'));
              setStage2DViewMode('blueprint');
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[#454a54] bg-[#2a2d34] px-3 py-1.5 text-xs font-medium text-[#f3f4f6] hover:bg-[#343841]"
          >
            <DoorClosed className="h-3.5 w-3.5 text-amber-300" />
            <span>+ درب شیکر</span>
          </button>
          <button
            type="button"
            onClick={() => {
              addRow(createPresetRow('hood_canopy_convex'));
              setStage2DViewMode('seam_plan');
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[#454a54] bg-[#2a2d34] px-3 py-1.5 text-xs font-medium text-[#f3f4f6] hover:bg-[#343841]"
          >
            <Spline className="h-3.5 w-3.5 text-[#38bdf8]" />
            <span>+ هلال هود</span>
          </button>
        </div>
        </div>
      </div>
    );
  }

  const dfmStatus = compiledRow.dfmStatus;
  const rowIssues = filterActionableDfmIssues(compiledRow.dfmIssues, draft.rows.length);
  // Row eye / row layer eye: hide the drawing in every 2D view (display only).
  const activeRowHidden = isRowHiddenInScene(draft, activeRow);

  const tabs: Array<{ id: Stage2DViewMode; label: string; icon: React.ReactNode }> = [
    ...(activeRow.kind === 'COLUMN'
      ? [{ id: 'combined_3view' as const, label: 'نمای ترکیبی ۳نما', icon: <LayoutGrid className="h-3.5 w-3.5" /> }]
      : []),
    { id: 'blueprint', label: 'نقشه ۲بعدی', icon: <Ruler className="h-3.5 w-3.5" /> },
    { id: 'unrolled', label: 'گسترده ستون (F1..FN)', icon: <Columns3 className="h-3.5 w-3.5" /> },
    { id: 'seam_plan', label: 'مقطع و قوس/درز', icon: <Scissors className="h-3.5 w-3.5" /> },
    { id: 'cnc_section', label: 'مقطع ضخامت CNC', icon: <Layers className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      data-testid="studio-stage-2d"
      dir="rtl"
      className={cn(
        'flex h-full flex-col gap-1.5 border p-2',
        CAD_THEME.panelBg,
        className,
      )}
    >
      {activeRow?.kind === 'COLUMN' && editingColumnId === activeRow.studioRowId && (
        <ColumnFaceEditor row={activeRow} compiled={compiledRow ?? undefined} displayUnit={displayUnit}
          showTrigger={false} open setOpen={next => { if (!next) setEditingColumnId(null); }} />
      )}
      {/* Top Stage Header + View Mode Switcher + CAD Zoom HUD */}
      <div className="flex min-h-[26px] flex-wrap items-center justify-between gap-1.5 border-b border-[#141517] pb-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold text-[#e1e3e8]">
            {activeRow.label ?? activeRow.studioRowId}
          </span>
          <Badge variant="outline" className="rounded-[2px] border-[#3c3e45] bg-[#1d1e21] px-1.5 py-0 text-[9px] text-[#9fa5b0]">
            {rowKindLabelFa(activeRow.kind)}
          </Badge>
          {activeFaceId && (
            <Badge
              variant="secondary"
              className="rounded-[2px] border-[#2f7fe0]/50 bg-[#114c86]/50 px-1.5 py-0 font-mono text-[9px] text-[#e1e3e8]"
              data-testid="stage2d-active-face-badge"
            >
              وجه: {activeFaceId}
            </Badge>
          )}
          <Badge
            data-testid="stage2d-dfm-badge"
            data-dfm-status={dfmStatus}
            className={cn(
              'gap-1 rounded-[2px] border px-1.5 py-0 text-[9px]',
              dfmStatus === 'OK'
                ? 'border-[#5bb872]/40 bg-[#5bb872]/10 text-[#5bb872]'
                : dfmStatus === 'WARNING'
                  ? 'border-[#d89b38]/40 bg-[#d89b38]/10 text-[#d89b38]'
                  : 'border-[#dc5b5b]/40 bg-[#dc5b5b]/10 text-[#dc5b5b]',
            )}
          >
            {dfmStatus === 'OK' ? (
              <CheckCircle2 className="h-2.5 w-2.5" />
            ) : dfmStatus === 'WARNING' ? (
              <AlertTriangle className="h-2.5 w-2.5" />
            ) : (
              <ShieldAlert className="h-2.5 w-2.5" />
            )}
            <span>
              {dfmStatus === 'OK'
                ? 'سالم'
                : dfmStatus === 'WARNING'
                  ? 'نیازمند بررسی'
                  : 'خطای مهندسی'}
            </span>
            <span className="hidden" aria-hidden="true">
              {dfmStatus}
            </span>
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Standalone viewers keep their own zoom controls. */}
          {(!sharedZoom || sharedZoom.inline) && <>
          <div className="inline-flex h-[22px] items-center gap-0.5 rounded-[2px] border border-[#454a54] bg-[#1c1e22] px-1 font-mono text-[9.5px] text-[#d1d5db]">
            <CadTip label="بزرگ‌نمایی" side="bottom">
              <button
                type="button"
                aria-label="بزرگ‌نمایی"
                onClick={() => setZoomPct(z => Math.min(200, z + 15))}
                className="rounded-[2px] p-0.5 hover:bg-[#343841] hover:text-white"
              >
                <ZoomIn className="h-3 w-3" />
              </button>
            </CadTip>
            <CadTip label="بازنشانی زوم ۱۰۰٪" side="bottom">
              <button
                type="button"
                onClick={() => setZoomPct(100)}
                className="px-1 text-[9.5px] text-[#7dd3fc] hover:text-white"
              >
                {zoomPct}%
              </button>
            </CadTip>
            <CadTip label="کوچک‌نمایی" side="bottom">
              <button
                type="button"
                aria-label="کوچک‌نمایی"
                onClick={() => setZoomPct(z => Math.max(60, z - 15))}
                className="rounded-[2px] p-0.5 hover:bg-[#343841] hover:text-white"
              >
                <ZoomOut className="h-3 w-3" />
              </button>
            </CadTip>
            {zoomPct !== 100 && (
              <CadTip label="تنظیم اندازه استاندارد" side="bottom">
                <button
                  type="button"
                  aria-label="بازنشانی اندازه زوم"
                  onClick={() => setZoomPct(100)}
                  className="rounded-[2px] p-0.5 hover:bg-[#343841] hover:text-white"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                </button>
              </CadTip>
            )}
          </div>

          <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

          </>}
          {/* Interactive SVG View Tabs (Icon-first + Hover Tooltip) */}
          <div className="flex flex-wrap items-center gap-0.5" role="tablist" aria-label="نماهای ۲بعدی">
            {tabs.map(t => {
              const active = viewMode === t.id;
              return (
                <CadTip key={t.id} label={t.label} side="bottom">
                  <button
                    type="button"
                    role="tab"
                    aria-label={t.label}
                    aria-selected={active}
                    data-testid={`stage2d-tab-${t.id}`}
                    onClick={() => setViewMode(t.id)}
                    className={cn(
                      'inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border text-[9.5px] font-medium transition-colors',
                      active ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
                    )}
                  >
                    {t.icon}
                  </button>
                </CadTip>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active 2D View with interactive zoom wrapper */}
      <div
        data-ctx-surface="canvas-2d"
        data-ctx-row-id={activeRow.studioRowId}
        data-ctx-face-id={activeFaceId ?? undefined}
        className="relative min-h-0 flex-1 overflow-auto rounded bg-[#1a1c20] p-1"
      >
        <div
          className={viewMode === 'blueprint' ? 'h-full' : undefined}
          style={
            zoomPct === 100
              ? undefined
              : { transform: `scale(${zoomPct / 100})`, transformOrigin: 'top center' }
          }
        >
          {activeRowHidden ? (
            <div
              data-testid="stage2d-active-row-hidden"
              className="flex min-h-[260px] flex-col items-center justify-center gap-2 p-6 text-center"
            >
              <EyeOff className="h-7 w-7 text-amber-300" />
              <p className="text-sm font-semibold text-[#f3f4f6]">این ردیف در نمایش مخفی است</p>
              <p className="text-xs text-[#9ca3af]">
                مخفی‌سازی فقط روی نماهای ۲D و ۳D اثر دارد؛ لیست برش و قیمت تغییری نکرده است.
              </p>
              <button
                type="button"
                data-testid="stage2d-unhide-active-row"
                onClick={() => setRowHiddenInScene(activeRow.studioRowId, false)}
                className="mt-1 rounded border border-[#38bdf8] bg-[#0284c7] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0ea5e9]"
              >
                نمایش این ردیف
              </button>
            </div>
          ) : !!activeRow.spec.panelOutlineMm && panelBox(activeRow) ? (
            <BoardProfile row={activeRow}/>
          ) : activeRow.kind === 'COMPOSITE_PROJECT' ? (
            <div data-testid="stage2d-composite-overview" className="space-y-2 p-2">
              <div className="rounded border border-amber-500/35 bg-amber-950/20 p-2 text-xs text-amber-200">
                <div className="font-semibold">
                  نمای ترکیبی پروژه چندبخشی: {activeRow.label || activeRow.studioRowId}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(((activeRow.spec as { subItems?: Array<{ subItemId: string; label?: string; kind: string }> })?.subItems) ?? []).map(sub => (
                    <span
                      key={sub.subItemId}
                      className="rounded border border-amber-500/40 bg-[#1e2025] px-2 py-0.5 text-[10.5px] text-[#f3f4f6]"
                    >
                      {sub.label ?? sub.subItemId} ({sub.kind})
                    </span>
                  ))}
                </div>
              </div>
              <StudioViewer3DLazy className="min-h-[300px]" />
            </div>
          ) : activeRow.kind === 'LINEAR_TRIM' ? (
            <Stage2DTrimSectionSvg
              row={activeRow}
              compiledRow={compiledRow}
              displayUnit={displayUnit}
            />
          ) : (
            <>
          {viewMode === 'combined_3view' && (
            <div
              data-testid="stage2d-combined-3view"
              className="grid grid-cols-1 gap-2 lg:grid-cols-12"
            >
              {/* View 1: Unrolled Front Elevation + Active Stave Margin Blueprint */}
              <div className="space-y-2 lg:col-span-8">
                <Stage2DUnrolledColumnSvg
                  compiledRow={compiledRow}
                  row={activeRow}
                  projectDefaults={draft.projectDefaults}
                  activeFaceId={activeFaceId}
                  onSelectFace={handleSelectColumnFace}
                  pairedFaceIds={pairedFaceIds}
                  onEditFace={activeTool === 'pair_connect' ? undefined : editColumnFace}
                  displayUnit={displayUnit}
                />
                {(() => {
                  const colStaves = (
                    (activeRow.spec as { columnSpec?: { staves?: Array<{ id: string }> } })?.columnSpec
                      ?.staves ?? []
                  );
                  const previewFaceId =
                    activeFaceId ??
                    colStaves[0]?.id ??
                    compiledRow.columnGeometries[0]?.edges[0]?.faceId ??
                    (activeRow.kind === 'COLUMN' ? 'face-0' : null);
                  if (!previewFaceId) return null;
                  return (
                    <Stage2DBlueprintSvg
                      row={activeRow}
                      compiledRow={compiledRow}
                      activeFaceId={previewFaceId}
                      activeZoneId={activeZoneId}
                      onSelectZone={setActiveZone}
                      displayUnit={displayUnit}
                    />
                  );
                })()}
              </div>

              {/* View 2 & 3: Synchronized Top-Down Cross-Section Plan + Lazy Toggleable 3D Viewer */}
              <div className="flex flex-col gap-2 lg:col-span-4">
                <Stage2DTopPlanSvg
                  row={activeRow}
                  compiledRow={compiledRow}
                  activeFaceId={activeFaceId}
                  onSelectFace={handleSelectColumnFace}
                  pairedFaceIds={pairedFaceIds}
                  displayUnit={displayUnit}
                />

                <div className="rounded border border-[#3a3d45] bg-[#1c1e22] p-1.5">
                  <div className="mb-1 flex items-center justify-between text-[10.5px]">
                    <span className="inline-flex items-center gap-1 font-bold text-[#7dd3fc]">
                      <Box className="h-3 w-3" />
                      نمای سه‌بعدی همزمان
                    </span>
                    <button
                      type="button"
                      data-testid="toggle-3view-3d"
                      onClick={() => setShow3DInCombined(v => !v)}
                      className="rounded border border-[#454a54] bg-[#2a2d34] px-2 py-0.5 text-[10px] text-[#e5e7eb] hover:border-[#38bdf8]"
                    >
                      {show3DInCombined ? 'مخفی‌کردن 3D' : 'نمایش 3D'}
                    </button>
                  </div>
                  {show3DInCombined && (
                    <div data-testid="combined-3view-3d-slot">
                      <StudioViewer3DLazy className="min-h-[210px]" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          {viewMode === 'blueprint' && (
            <Stage2DBlueprintSvg
              fitViewport
              row={activeRow}
              compiledRow={compiledRow}
              activeFaceId={activeFaceId}
              activeZoneId={activeZoneId}
              onSelectZone={setActiveZone}
              displayUnit={displayUnit}
            />
          )}
          {viewMode === 'unrolled' && (
            <Stage2DUnrolledColumnSvg
              compiledRow={compiledRow}
              row={activeRow}
              projectDefaults={draft.projectDefaults}
              activeFaceId={activeFaceId}
              onSelectFace={handleSelectColumnFace}
              pairedFaceIds={pairedFaceIds}
              onEditFace={activeTool === 'pair_connect' ? undefined : editColumnFace}
              displayUnit={displayUnit}
            />
          )}
          {viewMode === 'seam_plan' && (
            <Stage2DSeamPlanSvg
              row={activeRow}
              compiledRow={compiledRow}
              activeFaceId={activeFaceId}
              onSelectFace={faceId => setActiveFace(faceId)}
              displayUnit={displayUnit}
            />
          )}
          {viewMode === 'cnc_section' && (
            <Stage2DCncSectionSvg
              compiledRow={compiledRow}
              row={activeRow}
              projectDefaults={draft.projectDefaults}
              activeFaceId={activeFaceId}
              displayUnit={displayUnit}
            />
          )}
            </>
          )}
        </div>
      </div>

      {/* Always-visible compact Live Z-Section Bar */}
      <Stage2DLiveZSectionBar row={activeRow} activeFaceId={activeFaceId} />

      {/* DFM Issues & Quick Fix Preview Triggers (Actionable Only) */}
      {rowIssues.length > 0 && (
        <div data-testid="stage2d-dfm-issues-strip" className="space-y-1.5">
          <div className="flex flex-col gap-1">
            {rowIssues.map((iss, idx) => {
              const fa = formatDfmIssueFa(iss);
              return (
                <div
                  key={`${iss.code}-${idx}`}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1 text-[11px]',
                    iss.severity === 'BLOCKED'
                      ? 'border-rose-500/45 bg-rose-950/35 text-rose-100'
                      : 'border-amber-500/45 bg-amber-950/30 text-amber-100',
                  )}
                >
                  <div className="flex items-center gap-2">
                    {iss.severity === 'BLOCKED' ? (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    )}
                    <span className="font-semibold text-[#f9fafb]">{fa.titleFa}</span>
                    <span className="text-[#d1d5db]">{fa.detailFa}</span>
                  </div>
                  {iss.suggestedFix && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid={`stage2d-quickfix-trigger-${iss.code}`}
                      onClick={() => setDiffIssue(iss)}
                      className="h-6 gap-1 border-emerald-500/50 bg-emerald-950/40 px-2 text-[11px] text-emerald-300 hover:bg-emerald-900/50"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>پیش‌نمایش اصلاح</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Before / After Quick Fix Diff Overlay */}
      {diffIssue && (
        <Stage2DQuickFixDiff issue={diffIssue} onClose={() => setDiffIssue(null)} />
      )}
    </div>
  );
}

function BoardProfile({row}:{row:import('@warehouse-os/wood-engine').StudioRow}) {
  const b = panelBox(row)!;
  return <svg data-testid="advanced-panel-outline" className="h-full min-h-48 w-full"
    viewBox={[-20,-20,b.widthMm+40,b.heightMm+40].join(' ')}>
    <path d={regionPath(panelRegion(row,{...b,x:0,y:0}))} stroke="#65dfcd" fill="#155252"
      fillRule="evenodd" strokeWidth={2} vectorEffect="non-scaling-stroke"/>
    {boardOps(row)?.filter(o=>!o.through).map(o=><polygon key={o.id}
      points={outline(o).map(p=>p.xMm+','+(b.heightMm-p.yMm)).join(' ')}
      fill={o.kind==='pad'?'#278867':'#9a5726'} stroke="#ffbc70"/>)}
  </svg>;
}
