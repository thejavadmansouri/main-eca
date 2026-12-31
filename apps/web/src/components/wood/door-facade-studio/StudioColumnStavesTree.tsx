'use client';

import React, { useMemo, useState } from 'react';
import type {
  CanonicalBomItem,
  CompiledStudioRow,
  FaceCanvas,
  FaceProfile,
  StaveSpec,
  StudioColumnRowSpec,
  StudioRow,
} from '@warehouse-os/wood-engine';
import {
  ArrowDown,
  ArrowUp,
  CopyPlus,
  FlipHorizontal2,
  Layers,
  Link2,
  Lock,
  Plus,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Unlock,
} from 'lucide-react';
import { formatMmForUnit } from './shorthand-parser';
import { useStudioStore, type StudioDisplayUnit } from './studio-store';
import { StudioNumberInput } from './StudioNumberInput';

export interface StudioColumnStavesTreeProps {
  row: StudioRow;
  compiledRow?: CompiledStudioRow;
  displayUnit: StudioDisplayUnit;
  onEditStave?: () => void;
  onOpenColumnTemplateDialog?: (row: StudioRow) => void;
}

type StaveMiterPreset = 'NONE' | '1L' | '1R' | '2L';

function detectStaveMiterPreset(stave: StaveSpec): StaveMiterPreset {
  const leftOn = stave.miterEdges?.left?.kind && stave.miterEdges.left.kind !== 'NONE';
  const rightOn = stave.miterEdges?.right?.kind && stave.miterEdges.right.kind !== 'NONE';
  if (leftOn && rightOn) return '2L';
  if (leftOn) return '1L';
  if (rightOn) return '1R';
  return 'NONE';
}

function detectStaveProfile(
  stave: StaveSpec,
  row: StudioRow,
): { value: string; labelFa: string } {
  const sp = row.spec as StudioColumnRowSpec;
  const canvas =
    stave.canvas ??
    (stave.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas ??
    sp.faceOverrides?.[stave.id]?.canvas;
  const firstZone = canvas?.zones?.[0];
  const snap = (stave.surface as { appliedTemplateSnapshot?: { code?: string } } | undefined)
    ?.appliedTemplateSnapshot;
  if (snap?.code) {
    return { value: `PLUSCHOOB:${snap.code}`, labelFa: `کاتالوگ ${snap.code}` };
  }
  const prof = firstZone?.profile ?? 'FLAT';
  return { value: prof, labelFa: prof };
}

function buildCanvasForProfile(faceId: string, profile: FaceProfile): FaceCanvas {
  return {
    faceId,
    margins:
      profile === 'FLUTED' || profile === 'HORIZONTAL_GROOVE'
        ? { top: 60, bottom: 60, left: 20, right: 20 }
        : { top: 60, bottom: 60, left: 30, right: 30 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [
      {
        id: `${faceId}-${profile.toLowerCase()}`,
        size: { unit: 'FLEX', weight: 1, lockMode: 'UNLOCKED' },
        profile,
        depthMm: profile === 'FLAT' ? 0 : 4,
      },
    ],
  };
}

export function StudioColumnStavesTree({
  row,
  compiledRow,
  displayUnit,
  onEditStave,
  onOpenColumnTemplateDialog,
}: StudioColumnStavesTreeProps): React.JSX.Element | null {
  const activeStaveId = useStudioStore(s => s.activeStaveId);
  const activeFaceId = useStudioStore(s => s.activeFaceId);
  const activeRowId = useStudioStore(s => s.activeRowId);
  const focus = useStudioStore(s => s.focusPartForEditing);
  const setActiveStave = (faceId: string) => focus({ rowId: row.studioRowId, faceId });
  const openInspectorForStave = useStudioStore(s => s.openInspectorForStave);
  const updateColumnStave = useStudioStore(s => s.updateColumnStave);
  const setColumnStaveCount = useStudioStore(s => s.setColumnStaveCount);
  const addColumnStave = useStudioStore(s => s.addColumnStave);
  const removeColumnStave = useStudioStore(s => s.removeColumnStave);
  const applyColumnChainForm = useStudioStore(s => s.applyColumnChainForm);
  const reorderColumnStave = useStudioStore(s => s.reorderColumnStave);
  const duplicateColumnStave = useStudioStore(s => s.duplicateColumnStave);
  const mirrorColumnStave = useStudioStore(s => s.mirrorColumnStave);
  const setStavesBatchGroup = useStudioStore(s => s.setStavesBatchGroup);
  const updateRow = useStudioStore(s => s.updateRow);
  const updateFaceCanvas = useStudioStore(s => s.updateFaceCanvas);
  const applyPlusChoobModelToRowOrStave = useStudioStore(s => s.applyPlusChoobModelToRowOrStave);

  const sp = row.spec as StudioColumnRowSpec;
  const colSpec = (sp.columnSpec ?? {}) as {
    kind?: string;
    form?: string;
    closedLoop?: boolean;
    finish?: string;
    dimensionBasis?: string;
    staves?: StaveSpec[];
  };
  const staves = useMemo(
    () => (Array.isArray(colSpec.staves) ? colSpec.staves : []),
    [colSpec.staves],
  );
  const rowCoatingVal =
    (row.options?.['finish.coating']?.state === 'VALUE'
      ? String(row.options['finish.coating'].value ?? '')
      : '') ||
    colSpec.finish ||
    (sp as { finish?: string }).finish ||
    'VENEER';
  const activeFormKey =
    colSpec.form === 'L_2' ||
    colSpec.form === 'U_3' ||
    colSpec.form === 'BOX_4' ||
    colSpec.form === 'STEPPED_N'
      ? colSpec.form
      : colSpec.form === 'CUSTOM' && !colSpec.closedLoop
        ? 'LINEAR'
        : null;

  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  if (row.kind !== 'COLUMN' || staves.length === 0) {
    return null;
  }

  const effectiveActiveId = activeRowId === row.studioRowId ? activeStaveId ?? activeFaceId ?? staves[0]?.id ?? null : null;

  const bomByStaveId = new Map<string, CanonicalBomItem>();
  if (compiledRow) {
    for (const item of compiledRow.bomItems) {
      if (item.partKind !== 'COMPONENT') continue;
      if (item.faceId) bomByStaveId.set(item.faceId, item);
      if (item.partKey.startsWith('stave-')) {
        bomByStaveId.set(item.partKey.replace(/^stave-/, ''), item);
      }
    }
  }

  const activeBom =
    (effectiveActiveId ? bomByStaveId.get(effectiveActiveId) : undefined) ??
    compiledRow?.bomItems.find(b => b.partKind === 'COMPONENT');

  const selectedForBatch = checkedIds.filter(id => staves.some(s => s.id === id));
  const batchTargetIds =
    selectedForBatch.length > 0
      ? selectedForBatch
      : effectiveActiveId
        ? [effectiveActiveId]
        : [];

  const toggleCheck = (id: string, checked: boolean) => {
    setCheckedIds(prev => (checked ? Array.from(new Set([...prev, id])) : prev.filter(x => x !== id)));
  };

  const applyMiterPreset = (staveId: string, preset: StaveMiterPreset) => {
    updateColumnStave(row.studioRowId, staveId, st => {
      if (preset === 'NONE') {
        return {
          ...st,
          miterEdges: {
            ...st.miterEdges,
            left: { kind: 'NONE', angleDeg: 0 },
            right: { kind: 'NONE', angleDeg: 0 },
          },
        };
      }
      if (preset === '1L') {
        return {
          ...st,
          miterEdges: {
            ...st.miterEdges,
            left: { kind: 'MITER_45', angleDeg: 45 },
            right: { kind: 'NONE', angleDeg: 0 },
          },
        };
      }
      if (preset === '1R') {
        return {
          ...st,
          miterEdges: {
            ...st.miterEdges,
            left: { kind: 'NONE', angleDeg: 0 },
            right: { kind: 'MITER_45', angleDeg: 45 },
          },
        };
      }
      return {
        ...st,
        miterEdges: {
          ...st.miterEdges,
          left: { kind: 'MITER_45', angleDeg: 45 },
          right: { kind: 'MITER_45', angleDeg: 45 },
        },
      };
    });
  };

  const handleProfileChange = (stave: StaveSpec, nextVal: string) => {
    if (nextVal.startsWith('PLUSCHOOB:')) {
      const code = nextVal.slice('PLUSCHOOB:'.length);
      applyPlusChoobModelToRowOrStave(row.studioRowId, code, stave.id);
      return;
    }
    const profile = nextVal as FaceProfile;
    if (profile === 'FLAT') {
      updateColumnStave(row.studioRowId, stave.id, st => {
        const nextSt = { ...st };
        delete nextSt.canvas;
        if (nextSt.surface) {
          const nextSurf = { ...nextSt.surface };
          delete nextSurf.faceCanvas;
          delete nextSurf.appliedTemplateSnapshot;
          nextSt.surface = nextSurf;
        }
        return nextSt;
      });
      return;
    }
    const existingCanvas =
      stave.canvas ??
      (stave.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas;
    const nextCanvas: FaceCanvas = existingCanvas
      ? {
          ...existingCanvas,
          zones: existingCanvas.zones.map((z, idx) =>
            idx === 0 ? { ...z, profile, depthMm: z.depthMm && z.depthMm > 0 ? z.depthMm : 4 } : z,
          ),
        }
      : buildCanvasForProfile(stave.id, profile);
    updateFaceCanvas(row.studioRowId, nextCanvas, stave.id);
  };

  return (
    <div
      data-testid={`column-staves-tree-${row.studioRowId}`}
      className="border-t border-[#3a3d45] bg-[#181a1f] px-3 py-2 text-[11px]"
    >
      {/* Tree Header & Batch Grouping Bar */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-[#0284c7]/20 px-2 py-0.5 text-[10.5px] font-bold text-[#7dd3fc]">
            درخت طراحی لت‌ها ({staves.length} لت)
          </span>
          <span className="text-[10px] text-[#9ca3af]">
            مبنای ابعاد: {colSpec.dimensionBasis ?? 'FINISHED_FACE'} · پیمایش سریع با Tab / Shift+Tab
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="btn-group-connected"
            onClick={() => setStavesBatchGroup(row.studioRowId, batchTargetIds, 'CONNECTED_TO_END')}
            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-300 hover:bg-emerald-500/20"
          >
            <Link2 className="h-3 w-3" />
            <span>متصل تا مرحله آخر</span>
          </button>
          <button
            type="button"
            data-testid="btn-group-miter-veneer"
            onClick={() => setStavesBatchGroup(row.studioRowId, batchTargetIds, 'MITER_AFTER_VENEER')}
            className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-medium text-amber-300 hover:bg-amber-500/20"
          >
            <Layers className="h-3 w-3" />
            <span>فارسی بعد از روکش</span>
          </button>
          <button
            type="button"
            data-testid="btn-group-separate"
            onClick={() => setStavesBatchGroup(row.studioRowId, batchTargetIds, 'SEPARATE')}
            className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#2a2d34] px-2 py-0.5 text-[10.5px] font-medium text-[#d1d5db] hover:text-white"
          >
            <Scissors className="h-3 w-3" />
            <span>منفک</span>
          </button>
          {onOpenColumnTemplateDialog && (
            <button
              type="button"
              data-testid="column-template-picker-btn"
              onClick={() => onOpenColumnTemplateDialog(row)}
              className="inline-flex items-center gap-1 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-2 py-0.5 text-[10.5px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/35"
            >
              <span>الگوی ستون کارگاه</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Stave Count, Column Form & Coating Bar */}
      <div
        data-testid={`staves-quick-controls-${row.studioRowId}`}
        className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded border border-[#2f333d] bg-[#14161b] px-2.5 py-1.5"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] text-[#9ca3af]">تعداد لت:</span>
          <div className="inline-flex overflow-hidden rounded border border-[#3a3d4a] bg-[#1b1e24]">
            {[2, 3, 4, 6, 7].map(cnt => (
              <button
                key={cnt}
                type="button"
                data-testid={`stave-count-btn-${cnt}`}
                aria-pressed={staves.length === cnt}
                onClick={() => setColumnStaveCount(row.studioRowId, cnt)}
                className={`px-2 py-0.5 text-[10.5px] font-semibold transition ${
                  staves.length === cnt
                    ? 'bg-[#0284c7] text-white'
                    : 'text-[#c4c9d4] hover:bg-[#2a2d34] hover:text-white'
                }`}
              >
                {cnt.toLocaleString('fa-IR')}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="btn-add-stave"
            onClick={() => addColumnStave(row.studioRowId)}
            className="inline-flex items-center gap-0.5 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-2 py-0.5 text-[10.5px] font-semibold text-[#7dd3fc] hover:bg-[#0284c7]/35"
          >
            <Plus className="h-3 w-3" />
            <span>لت</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] text-[#9ca3af]">فرم:</span>
          <div className="inline-flex overflow-hidden rounded border border-[#3a3d4a] bg-[#1b1e24]">
            {(
              [
                ['L_2', 'L'],
                ['U_3', 'U'],
                ['BOX_4', 'باکس ۴'],
                ['LINEAR', 'خطی'],
                ['STEPPED_N', 'پله‌ای ۶'],
              ] as const
            ).map(([fKey, fLabel]) => (
              <button
                key={fKey}
                type="button"
                data-testid={`stave-form-btn-${fKey}`}
                aria-pressed={activeFormKey === fKey}
                onClick={() => applyColumnChainForm(row.studioRowId, fKey)}
                className={`px-2 py-0.5 text-[10.5px] font-medium transition ${
                  activeFormKey === fKey
                    ? 'bg-violet-600 text-white'
                    : 'text-[#c4c9d4] hover:bg-[#2a2d34] hover:text-white'
                }`}
              >
                {fLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <label
            htmlFor={`stave-coating-${row.studioRowId}`}
            className="text-[10px] text-[#9ca3af]"
          >
            پوشش:
          </label>
          <select
            id={`stave-coating-${row.studioRowId}`}
            data-testid="stave-tree-coating-select"
            value={rowCoatingVal}
            onChange={e => {
              const nextFinish = e.target.value;
              updateRow(row.studioRowId, current => {
                const curSp = { ...(current.spec as Record<string, unknown>) };
                const curCs = { ...((curSp.columnSpec as Record<string, unknown> | undefined) ?? {}) };
                curSp.finish = nextFinish;
                curCs.finish = nextFinish;
                curSp.columnSpec = curCs;
                return {
                  ...current,
                  spec: curSp,
                  options: {
                    ...(current.options ?? {}),
                    'finish.coating': { state: 'VALUE', value: nextFinish },
                  },
                };
              });
            }}
            className="rounded border border-[#3f4450] bg-[#1b1e24] px-2 py-0.5 text-[10.5px] text-[#f3f4f6] focus:border-[#38bdf8] focus:outline-none"
          >
            <option value="VENEER">روکش چوب</option>
            <option value="POLYURETHANE">رنگ پلی‌اورتان</option>
            <option value="MEMBRANE">ممبران</option>
            <option value="RAW">خام</option>
          </select>
        </div>
      </div>

      {/* Hierarchical Child Stave Rows */}
      <div className="overflow-x-auto rounded border border-[#2f333d] bg-[#1e2026]">
        <table className="w-full border-collapse text-right text-[11px]">
          <thead>
            <tr className="border-b border-[#2f333d] bg-[#252830] text-[10px] text-[#9ca3af]">
              <th className="w-8 p-1.5 text-center">گروه</th>
              <th className="p-1.5">لت / اتصال</th>
              <th className="w-24 p-1.5">عرض ({displayUnit})</th>
              <th className="w-24 p-1.5">ارتفاع ({displayUnit})</th>
              <th className="p-1.5">فارسی‌بر ۱-کلیکی</th>
              <th className="p-1.5">طرح / کاتالوگ</th>
              <th className="p-1.5">گروه تولید / مسیر</th>
              <th className="p-1.5 text-center">ابزار</th>
              <th className="p-1.5 text-center">تکمیل خصایص</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2a2d36]">
            {staves.map((stave, idx) => {
              const isActive =
                effectiveActiveId === stave.id ||
                effectiveActiveId === `face-${idx}` ||
                effectiveActiveId === `F${idx + 1}`;
              const isChecked = checkedIds.includes(stave.id);
              const miterPreset = detectStaveMiterPreset(stave);
              const profileInfo = detectStaveProfile(stave, row);
              const staveBom = bomByStaveId.get(stave.id);
              const isAfterVeneer = stave.miterTiming === 'AFTER_COATING';
              const isConnected =
                stave.assemblyGroupId && stave.integrityMode !== 'SEPARATE';

              return (
                <tr
                  key={stave.id}
                  data-testid={`stave-row-${stave.id}`}
                  data-active-stave={isActive ? 'true' : 'false'}
                  data-ctx-row-id={row.studioRowId}
                  data-ctx-stave-id={stave.id}
                  data-ctx-face-id={stave.id}
                  onClick={() => setActiveStave(stave.id)}
                  className={
                    isActive
                      ? 'bg-[#0284c7]/20 ring-1 ring-inset ring-[#38bdf8]/50'
                      : 'hover:bg-[#262932]'
                  }
                >
                  <td className="p-1.5 text-center" onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`انتخاب ${stave.label ?? stave.id} برای گروه تولید`}
                      data-testid={`stave-checkbox-${stave.id}`}
                      checked={isChecked}
                      onChange={e => toggleCheck(stave.id, e.target.checked)}
                      className="accent-[#38bdf8]"
                    />
                  </td>

                  <td className="p-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-[#2b2f3a] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#7dd3fc]">
                        F{idx + 1}
                      </span>
                      <span className="font-medium text-[#f3f4f6]">
                        {stave.label ?? `لت ${idx + 1}`}
                      </span>
                      {idx > 0 && stave.jointToPrev && (
                        <span
                          data-testid={`stave-joint-badge-${stave.id}`}
                          className="rounded border border-[#454a54] bg-[#16181d] px-1 py-0.2 font-mono text-[9.5px] text-[#fbbf24]"
                        >
                          {stave.jointToPrev.kind === 'BUTT'
                            ? 'بات '
                            : stave.jointToPrev.kind === 'NONE'
                              ? 'آزاد '
                              : 'میتر '}
                          {stave.jointToPrev.angleDeg > 0
                            ? `+${stave.jointToPrev.angleDeg}°`
                            : `${stave.jointToPrev.angleDeg}°`}
                          {stave.jointToPrev.kind === 'BUTT' && stave.jointToPrev.deductFrom !== 'NEITHER'
                            ? stave.jointToPrev.deductFrom === 'CURR'
                              ? ' (کسر این لت)'
                              : ' (کسر قبلی)'
                            : ''}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="p-1.5" onClick={e => e.stopPropagation()}>
                    <div className="inline-flex items-center gap-1">
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        commitOnChange={false}
                        aria-label={`عرض ${stave.label ?? `لت ${idx + 1}`}`}
                        data-testid={`stave-width-${stave.id}`}
                        value={stave.widthMm}
                        onFocus={() => setActiveStave(stave.id)}
                        onCommit={mm =>
                          updateColumnStave(row.studioRowId, stave.id, st => ({
                            ...st,
                            widthMm: mm,
                          }))
                        }
                        className="w-16 rounded border border-[#3f4450] bg-[#14161b] px-1.5 py-0.5 font-mono text-[11px] text-[#f3f4f6] focus:border-[#38bdf8] focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid={`stave-lock-${stave.id}`}
                        aria-pressed={Boolean(stave.lockedWidth)}
                        title={stave.lockedWidth ? 'قفل عرض فعال (کلیک برای آزادسازی)' : 'قفل کردن عرض لت هنگام تقسیم خودکار'}
                        onClick={() =>
                          updateColumnStave(row.studioRowId, stave.id, st => ({
                            ...st,
                            lockedWidth: !st.lockedWidth,
                          }))
                        }
                        className={`rounded border p-0.5 transition ${
                          stave.lockedWidth
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                            : 'border-[#3f4450] bg-[#14161b] text-[#6b7280] hover:text-[#d1d5db]'
                        }`}
                      >
                        {stave.lockedWidth ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      </button>
                    </div>
                  </td>

                  <td className="p-1.5" onClick={e => e.stopPropagation()}>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      commitOnChange={false}
                      aria-label={`ارتفاع ${stave.label ?? `لت ${idx + 1}`}`}
                      data-testid={`stave-height-${stave.id}`}
                      value={stave.heightMm}
                      onFocus={() => setActiveStave(stave.id)}
                      onCommit={mm =>
                        updateColumnStave(row.studioRowId, stave.id, st => ({
                          ...st,
                          heightMm: mm,
                        }))
                      }
                      className="w-20 rounded border border-[#3f4450] bg-[#14161b] px-1.5 py-0.5 font-mono text-[11px] text-[#f3f4f6] focus:border-[#38bdf8] focus:outline-none"
                    />
                  </td>

                  <td className="p-1.5" onClick={e => e.stopPropagation()}>
                    <div className="inline-flex rounded border border-[#3a3f4a] bg-[#15171c] p-0.5">
                      {(
                        [
                          ['NONE', '۹۰°'],
                          ['1L', '۱ طول چپ'],
                          ['1R', '۱ طول راست'],
                          ['2L', '۲ طول'],
                        ] as const
                      ).map(([code, label]) => {
                        const activeBtn = miterPreset === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            data-testid={`stave-miter-${code}-${stave.id}`}
                            aria-pressed={activeBtn}
                            onClick={() => applyMiterPreset(stave.id, code)}
                            className={`rounded px-1.5 py-0.5 text-[10px] transition ${
                              activeBtn
                                ? 'bg-amber-500 font-semibold text-slate-950'
                                : 'text-[#c4c9d4] hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </td>

                  <td className="p-1.5" onClick={e => e.stopPropagation()}>
                    <select
                      aria-label={`طرح ${stave.label ?? `لت ${idx + 1}`}`}
                      data-testid={`stave-profile-${stave.id}`}
                      value={profileInfo.value}
                      onFocus={() => setActiveStave(stave.id)}
                      onChange={e => handleProfileChange(stave, e.target.value)}
                      className="rounded border border-[#3f4450] bg-[#14161b] px-1.5 py-0.5 text-[10.5px] text-[#f3f4f6] focus:border-[#38bdf8] focus:outline-none"
                    >
                      <option value="FLAT">ساده (FLAT)</option>
                      <option value="SHAKER">قاب درب شیکر</option>
                      <option value="DOUBLE_FRAME">دوقاب کلاسیک</option>
                      <option value="FLUTED">راه‌راه (FLUTED)</option>
                      <option value="HORIZONTAL_GROOVE">شیار افقی</option>
                      <option value="STEEL_STRIP">نوار استیل</option>
                      <option value="LIGHT_LINER">لاینر نوری</option>
                      <option value="PLUSCHOOB:DN 2030">پلاس‌چوب DN 2030</option>
                      <option value="PLUSCHOOB:DL 2090">پلاس‌چوب DL 2090</option>
                    </select>
                  </td>

                  <td className="p-1.5">
                    {isConnected ? (
                      <span
                        data-testid={`stave-group-badge-${stave.id}`}
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          isAfterVeneer
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                            : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {stave.assemblyGroupId} ·{' '}
                        {isAfterVeneer ? 'فارسی بعد از روکش' : 'متصل تا آخر'}
                      </span>
                    ) : (
                      <span
                        data-testid={`stave-group-badge-${stave.id}`}
                        className="inline-flex items-center rounded border border-[#454a54] bg-[#2a2d34] px-1.5 py-0.5 text-[10px] text-[#9ca3af]"
                      >
                        منفک
                      </span>
                    )}
                  </td>

                  <td className="p-1.5 text-center" onClick={e => e.stopPropagation()}>
                    <div className="inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        title="بالا"
                        disabled={idx === 0}
                        onClick={() => reorderColumnStave(row.studioRowId, stave.id, 'up')}
                        className="rounded p-0.5 text-[#9ca3af] hover:bg-[#2f333d] hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="پایین"
                        disabled={idx === staves.length - 1}
                        onClick={() => reorderColumnStave(row.studioRowId, stave.id, 'down')}
                        className="rounded p-0.5 text-[#9ca3af] hover:bg-[#2f333d] hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="تکرار لت"
                        onClick={() => duplicateColumnStave(row.studioRowId, stave.id)}
                        className="rounded p-0.5 text-[#9ca3af] hover:bg-[#2f333d] hover:text-emerald-300"
                      >
                        <CopyPlus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="قرینه"
                        onClick={() => mirrorColumnStave(row.studioRowId, stave.id)}
                        className="rounded p-0.5 text-[#9ca3af] hover:bg-[#2f333d] hover:text-sky-300"
                      >
                        <FlipHorizontal2 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="حذف لت"
                        data-testid={`stave-delete-${stave.id}`}
                        disabled={staves.length <= 1}
                        onClick={() => removeColumnStave(row.studioRowId, stave.id)}
                        className="rounded p-0.5 text-[#9ca3af] hover:bg-[#2f333d] hover:text-rose-400 disabled:opacity-30"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </td>

                  <td className="p-1.5 text-center" onClick={e => e.stopPropagation()}>
                    <button
                      type="button"
                      data-testid={`stave-inspect-btn-${stave.id}`}
                      onClick={() => {
                        if (onEditStave) {
                          setActiveStave(stave.id);
                          onEditStave();
                        } else {
                          openInspectorForStave(row.studioRowId, stave.id, 'face_canvas');
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-2 py-0.5 text-[10.5px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/35"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      <span>ویرایش لت</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Live Production Route Strip */}
      {activeBom && (
        <div
          data-testid={`stave-route-strip-${row.studioRowId}`}
          className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-[#2f333d] bg-[#14161b] px-2.5 py-1.5 text-[10.5px]"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[#9ca3af]">مسیر تولید لت فعال:</span>
            <span className="font-mono text-[#7dd3fc]">
              {activeBom.route.stations.join(' → ')}
            </span>
          </div>
          <div className="font-mono text-[#c4c9d4]">
            برش کارگاه: {formatMmForUnit(activeBom.cutDims.widthMm, displayUnit)} ×{' '}
            {formatMmForUnit(activeBom.cutDims.heightMm, displayUnit)} {displayUnit}
          </div>
        </div>
      )}
    </div>
  );
}
