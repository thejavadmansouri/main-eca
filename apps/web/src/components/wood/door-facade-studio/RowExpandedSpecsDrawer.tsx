'use client';

import * as React from 'react';
import {
  AlertTriangle,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  validateOptionsAgainstRegistry,
  type CanonicalBomItem,
  type ColumnCapFitMode,
  type ColumnHeightMode,
  type CompiledStudioRow,
  type EdgeBands,
  type FaceCanvas,
  type FaceFeatureOp,
  type FaceProfile,
  type MaterialRole,
  type OptionRowKind,
  type OptionValue,
  type ResolvedOptionEntry,
  type SteelStripElement,
  type StudioColumnRowSpec,
  type StudioCurveArchRowSpec,
  type StudioFlatPanelSpec,
  type StudioProjectDefaults,
  type StudioRow,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';
import { PLUS_CHOOB_DOORS } from '@/lib/plus-choob-catalog';
import { findStandardColor, getSuggestedCabinetColors } from '@/lib/ral-colors';
import { InlineGridOptionCell } from './InlineGridOptionCell';
import {
  addPanelFeature,
  applyColumnCapsPatch,
  COATING_CHOICES,
  COLUMN_CAP_MODE_CHOICES,
  getEffectiveCapMode,
  GRID_INLINE_OPTION_CATALOG,
  isOptionApplicableToRow,
  PANEL_CUTOUT_PRESETS,
  removePanelFeature,
  removeSteelStripsFromFlatPanel,
  STEEL_STRIP_WIDTH_PRESETS,
  updatePanelFeature,
  upsertSteelStripOnFlatPanel,
  type GridInlineOptionMeta,
} from './row-option-helpers';
import { formatMmForUnit, type StudioDisplayUnit } from './shorthand-parser';
import type { StudioStoreState } from './studio-store';
import { StudioNumberInput } from './StudioNumberInput';

const OFFCUT_ROLE_META: Record<
  MaterialRole,
  { labelFa: string; badgeClass: string; offcutPriority: boolean }
> = {
  VISIBLE_FACADE: {
    labelFa: 'نمایان',
    badgeClass: 'border-[#3c3e45] bg-[#28292d] text-[#d9dde4]',
    offcutPriority: false,
  },
  HIDDEN_SUBSTRUCTURE: {
    labelFa: 'زیرسازی مخفی',
    badgeClass: 'border-[#3c3e45] bg-[#212226] text-[#9fa5b0]',
    offcutPriority: true,
  },
  LAMINATION_CORE: {
    labelFa: 'مغزی لمینیت',
    badgeClass: 'border-[#3c3e45] bg-[#212226] text-[#9fa5b0]',
    offcutPriority: true,
  },
};

const FACE_PROFILE_CHOICES: readonly { value: string; labelFa: string }[] = [
  { value: 'FLAT', labelFa: 'تخت ساده' },
  { value: 'FLUTED', labelFa: 'شیار عمودی (فلوتد)' },
  { value: 'HORIZONTAL_GROOVE', labelFa: 'شیار افقی' },
  { value: 'SHAKER', labelFa: 'قاب شیکر' },
  { value: 'DOUBLE_FRAME', labelFa: 'دوقاب کلاسیک' },
  ...PLUS_CHOOB_DOORS.slice(0, 6).map(d => ({
    value: `CATALOG:${d.code}`,
    labelFa: `${d.code} · ${d.titleFa}`,
  })),
];

function computeSpacingForCount(spanMm: number, targetCount: number): number {
  const targetIntervals = Math.max(1, targetCount - 1);
  if (targetIntervals === 1) return Math.round((spanMm + 1) * 100) / 100;
  const low = spanMm / targetIntervals;
  const high = spanMm / (targetIntervals - 1);
  const mid = (low + high) * 0.5;
  const candidate = Math.round(mid * 10) / 10;
  if (candidate > 0 && Math.max(1, Math.ceil(spanMm / candidate)) === targetIntervals) {
    return candidate;
  }
  return Math.round((low + (high - low) * 0.25) * 100) / 100;
}

function deriveFaceIdFromPartKey(row: StudioRow, item: CanonicalBomItem): string | null {
  if (row.kind !== 'COLUMN') return null;
  if (item.faceId) return item.faceId;
  const pk = item.partKey;
  const staveMatch = /^(?:stave|face)-(\d+)$/.exec(pk);
  if (staveMatch) return `face-${staveMatch[1]}`;
  const stripMatch = /^strip-(.+)$/.exec(pk);
  if (stripMatch) return stripMatch[1]!;
  return null;
}

function buildQuickFaceCanvas(faceId: string, profile: FaceProfile): FaceCanvas {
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

export interface RowExpandedSpecsDrawerProps {
  panelOnly?: boolean;
  row: StudioRow;
  rowIdx: number;
  totalColSpan: number;
  compiled: CompiledStudioRow;
  displayUnit: StudioDisplayUnit;
  visibleOptionCols: readonly string[];
  resolvedTree: Record<string, ResolvedOptionEntry>;
  projectDefaults: StudioProjectDefaults;
  workshopStandards: WorkshopStandards | undefined;
  onUpdateRow: StudioStoreState['updateRow'];
  onFocusPartForEditing: StudioStoreState['focusPartForEditing'];
  onSetColumnStaveCount: (rowId: string, count: number) => void;
  onApplyPlusChoobToFace: (rowId: string, doorModelCode: string, faceId: string) => void;
  onChangeRowOption: (rowId: string, optionId: string, nextVal: OptionValue<unknown>) => void;
  onCloseDrawer: () => void;
  onNotify?: (msgFa: string) => void;
}

export function RowExpandedSpecsDrawer({
  panelOnly = false,
  row,
  rowIdx,
  totalColSpan,
  compiled,
  displayUnit,
  visibleOptionCols,
  resolvedTree,
  projectDefaults,
  workshopStandards,
  onUpdateRow,
  onFocusPartForEditing,
  onSetColumnStaveCount,
  onApplyPlusChoobToFace,
  onChangeRowOption,
  onCloseDrawer,
  onNotify,
}: RowExpandedSpecsDrawerProps): React.JSX.Element {
  const inlineSet = React.useMemo(() => new Set(visibleOptionCols), [visibleOptionCols]);

  const secondaryGroups = React.useMemo(() => {
    const map = new Map<string, GridInlineOptionMeta[]>();
    for (const meta of GRID_INLINE_OPTION_CATALOG) {
      if (inlineSet.has(meta.id)) continue;
      if (!isOptionApplicableToRow(row, meta.id)) continue;
      const list = map.get(meta.groupFa) ?? [];
      list.push(meta);
      map.set(meta.groupFa, list);
    }
    return Array.from(map.entries());
  }, [row, inlineSet]);

  const optionIssues = React.useMemo(() => {
    const rowKind: OptionRowKind =
      row.kind === 'COLUMN' || row.kind === 'CURVE_ARCH' || row.kind === 'LINEAR_TRIM'
        ? row.kind
        : 'FLAT_PANEL';
    return validateOptionsAgainstRegistry(row.options, 'ROW', rowKind, {
      resolvedContextValues: resolvedTree,
    });
  }, [row, resolvedTree]);

  const colSpecRaw =
    row.kind === 'COLUMN'
      ? (((row.spec as StudioColumnRowSpec)?.columnSpec ?? {}) as Record<string, unknown>)
      : null;
  const hasStaves = Boolean(colSpecRaw && Array.isArray(colSpecRaw.staves) && colSpecRaw.staves.length > 0);
  const regularSideCount =
    colSpecRaw && !hasStaves
      ? Math.max(3, Math.min(16, Math.round(Number(colSpecRaw.sideCount ?? 8))))
      : 0;
  const suggestedRals = React.useMemo(() => getSuggestedCabinetColors().slice(0, 12), []);

  const currentBands: EdgeBands =
    resolvedTree['edge.bandsMm']?.enabled &&
    typeof resolvedTree['edge.bandsMm']?.effectiveValue === 'object'
      ? (resolvedTree['edge.bandsMm']!.effectiveValue as EdgeBands)
      : {};

  const handleSetRegularSideCount = (nextCount: number) => {
    const clamped = Math.max(3, Math.min(16, Math.round(nextCount)));
    onUpdateRow(row.studioRowId, cur => {
      const sp = cur.spec as StudioColumnRowSpec;
      const cs = { ...((sp.columnSpec ?? {}) as Record<string, unknown>), sideCount: clamped };
      return { ...cur, spec: { ...sp, columnSpec: cs } as unknown as Record<string, unknown> };
    });
    onNotify?.(`تعداد اضلاع ستون روی ${clamped} ضلع تنظیم شد.`);
  };

  const handleUpdateFaceOverride = (
    faceId: string,
    patch: {
      role?: 'VISIBLE_FACADE' | 'HIDDEN_WALL';
      canvas?: FaceCanvas;
      options?: Record<string, OptionValue<unknown>>;
      finish?: string;
    },
  ) => {
    onUpdateRow(row.studioRowId, cur => {
      const sp = cur.spec as StudioColumnRowSpec;
      const prevOverrides = sp.faceOverrides ?? {};
      const prevEntry = prevOverrides[faceId] ?? { faceId };
      const baseCanvas = patch.canvas ?? prevEntry.canvas ?? buildQuickFaceCanvas(faceId, 'FLAT');
      const nextCanvas: FaceCanvas | undefined =
        patch.canvas || patch.options
          ? {
              ...baseCanvas,
              options: {
                ...(baseCanvas.options ?? {}),
                ...(patch.options ?? {}),
              },
            }
          : prevEntry.canvas;
      return {
        ...cur,
        spec: {
          ...sp,
          faceOverrides: {
            ...prevOverrides,
            [faceId]: {
              ...prevEntry,
              faceId,
              ...(patch.role ? { role: patch.role } : {}),
              ...(patch.finish !== undefined ? { finish: patch.finish } : {}),
              ...(nextCanvas ? { canvas: nextCanvas } : {}),
            },
          },
        } as unknown as Record<string, unknown>,
      };
    });
  };

  return (
    <tr
      data-testid={`bom-subrows-${row.studioRowId}`}
      data-ctx-row-id={row.studioRowId}
      className="bg-[#191b1f]"
      onKeyDown={e => {
        if (e.key === 'Escape' && !document.querySelector('[data-slot="popover-content"]')) {
          e.stopPropagation();
          onCloseDrawer();
        }
      }}
    >
      <td colSpan={totalColSpan} className="border-b-2 border-[#2f7fe0]/45 p-0">
        <div
          className={panelOnly ? "flex flex-col gap-2 p-2" : "sticky right-0 space-y-2.5 p-2.5"}
          style={{ maxWidth: 'calc(100vw - 16px)' }}
        >
          {/* Drawer Header */}
          <div className="order-first flex flex-wrap items-center justify-between gap-2 border-b border-[#33363e] pb-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-2 py-0.5 text-[11px] font-semibold text-white">
                تکمیلی ردیف: {row.label ?? row.studioRowId}
              </span>
              {!panelOnly && <span className="text-[10.5px] text-[#9fa5b0]">
                با Tab / Space / Enter تکمیل کنید · راست‌کلیک روی هر ضلع برای کپی/پیست · Esc برای بستن
              </span>}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid={`drawer-reset-options-${row.studioRowId}`}
                onClick={() => {
                  onUpdateRow(row.studioRowId, cur => ({ ...cur, options: {} }));
                  onNotify?.('همه خصایص ردیف به پیش‌فرض پروژه بازنشانی شد.');
                }}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#28292d] px-2 py-0.5 text-[10.5px] text-[#d4d6dc] hover:bg-[#36383e]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>بازنشانی خصایص</span>
              </button>
              <button
                type="button"
                onClick={onCloseDrawer}
                className="rounded-[2px] border border-[#4a4d55] bg-[#28292d] px-2 py-0.5 text-[10.5px] text-[#d4d6dc] hover:bg-[#36383e]"
              >
                بستن ⌃
              </button>
            </div>
          </div>

          {/* Live Option Validation Warnings */}
          {optionIssues.length > 0 && (
            <div
              data-testid={`drawer-validation-banner-${row.studioRowId}`}
              className="space-y-0.5 rounded-[3px] border border-[#dc5b5b]/55 bg-[#dc5b5b]/10 px-2.5 py-1.5 text-[11px] text-[#fca5a5]"
            >
              {optionIssues.map((iss, idx) => (
                <div key={`${iss.code}-${idx}`} className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{iss.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* Section A: Column Caps + Side Count + Cascading Waterfall Faces */}
          {row.kind === 'COLUMN' && colSpecRaw && (
            <div
              data-testid={`drawer-column-faces-${row.studioRowId}`}
              className="space-y-2 rounded-[3px] border border-[#2f7fe0]/45 bg-[#1b2029] p-2.5"
            >
              {/* Column Top & Bottom Caps Control Strip */}
              {(() => {
                const colRowSp = (row.spec ?? {}) as StudioColumnRowSpec;
                const platesCfg = colRowSp.platesConfig ?? {};
                const topCap = platesCfg.topCap;
                const bottomCap = platesCfg.bottomCap;
                const topMode = getEffectiveCapMode(topCap);
                const bottomMode = getEffectiveCapMode(bottomCap);
                const heightMode: ColumnHeightMode = platesCfg.heightMode ?? 'FIXED_TOTAL_HEIGHT';
                const applyCaps = (patch: {
                  topCap?: Partial<NonNullable<typeof topCap>> & { fitMode?: ColumnCapFitMode };
                  bottomCap?: Partial<NonNullable<typeof bottomCap>> & { fitMode?: ColumnCapFitMode };
                  heightMode?: ColumnHeightMode;
                }) => onUpdateRow(row.studioRowId, cur => applyColumnCapsPatch(cur, patch));

                const renderCapCard = (
                  side: 'topCap' | 'bottomCap',
                  titleFa: string,
                  cap: typeof topCap,
                  mode: ColumnCapFitMode,
                ) => (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-[2px] border border-[#333c4d] bg-[#161920] px-2 py-1.5 text-[10.5px]">
                    <span className="font-semibold text-[#d9dde4]">{titleFa}:</span>
                    <select
                      aria-label={`حالت ${titleFa} ستون`}
                      data-testid={
                        side === 'topCap'
                          ? `drawer-col-topcap-mode-${row.studioRowId}`
                          : `drawer-col-bottomcap-mode-${row.studioRowId}`
                      }
                      value={mode}
                      onChange={e =>
                        applyCaps({
                          [side]: { fitMode: e.target.value as ColumnCapFitMode },
                        })
                      }
                      className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1.5 text-[10.5px] text-white focus:border-[#2f7fe0] focus:outline-none"
                    >
                      {COLUMN_CAP_MODE_CHOICES.map(ch => (
                        <option key={ch.value} value={ch.value}>
                          {ch.labelFa}
                        </option>
                      ))}
                    </select>
                    {mode !== 'OPEN' && (
                      <>
                        <label className="flex items-center gap-1 text-[#9fa5b0]">
                          <span>ضخامت</span>
                          <StudioNumberInput
                            variant="raw"
                            minExclusive={0}
                            displayUnit={displayUnit}
                            value={cap?.thicknessMm}
                            placeholder="ارث"
                            onCommit={mm =>
                              applyCaps({
                                [side]: {
                                  fitMode: mode,
                                  thicknessMm: mm > 0 ? mm : undefined,
                                },
                              })
                            }
                            onClear={() =>
                              applyCaps({
                                [side]: {
                                  fitMode: mode,
                                  thicknessMm: undefined,
                                },
                              })
                            }
                            className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-center font-mono text-[10.5px] text-white"
                          />
                        </label>
                        {mode === 'OVERLAY' && (
                          <label className="flex items-center gap-1 text-[#9fa5b0]">
                            <span>لب‌پر</span>
                            <StudioNumberInput
                              variant="raw"
                              min={0}
                              displayUnit={displayUnit}
                              value={cap?.overhangMm ?? 0}
                              onCommit={mm =>
                                applyCaps({
                                  [side]: { fitMode: 'OVERLAY', overhangMm: Math.max(0, mm) },
                                })
                              }
                              className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-center font-mono text-[10.5px] text-white"
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            applyCaps({
                              [side]: {
                                fitMode: mode,
                                materialRole:
                                  cap?.materialRole === 'HIDDEN_SUBSTRUCTURE'
                                    ? 'VISIBLE_FACADE'
                                    : 'HIDDEN_SUBSTRUCTURE',
                              },
                            })
                          }
                          className={cn(
                            'h-6 rounded-[2px] border px-1.5 text-[10px]',
                            cap?.materialRole === 'HIDDEN_SUBSTRUCTURE'
                              ? 'border-[#454a54] bg-[#2a2d34] text-[#9ca3af]'
                              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                          )}
                        >
                          {cap?.materialRole === 'HIDDEN_SUBSTRUCTURE' ? 'زیرسازی' : 'نمایان'}
                        </button>
                      </>
                    )}
                  </div>
                );

                return (
                  <div
                    data-testid={`drawer-column-caps-${row.studioRowId}`}
                    className="space-y-1.5 rounded-[3px] border border-[#334155] bg-[#14171d] p-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold text-[#7dd3fc]">
                        بستن بالا و پایین ستون (سقف و کف)
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            ['باز', 'OPEN', 'OPEN'],
                            ['هر دو توکار', 'INSET', 'INSET'],
                            ['هر دو روکار', 'OVERLAY', 'OVERLAY'],
                            ['فقط سقف روکار', 'OVERLAY', 'OPEN'],
                            ['قید داخلی', 'INTERNAL_BULKHEAD', 'INTERNAL_BULKHEAD'],
                          ] as const
                        ).map(([lbl, tm, bm]) => {
                          const isCur = topMode === tm && bottomMode === bm;
                          return (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => {
                                applyCaps({
                                  topCap: { fitMode: tm },
                                  bottomCap: { fitMode: bm },
                                });
                                onNotify?.(`سقف و کف ستون: ${lbl}`);
                              }}
                              className={cn(
                                'rounded-[2px] border px-1.5 py-0.5 text-[10px] transition',
                                isCur
                                  ? 'border-[#2f7fe0] bg-[#114c86] font-semibold text-white'
                                  : 'border-[#3c3e45] bg-[#212328] text-[#c4c9d4] hover:text-white',
                              )}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                        <div className="mr-1 inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-[10px]">
                          {(
                            [
                              ['FIXED_TOTAL_HEIGHT', 'ارتفاع کل ثابت'],
                              ['FIXED_BODY_HEIGHT', 'اضافه به ارتفاع'],
                            ] as const
                          ).map(([hm, lbl]) => (
                            <button
                              key={hm}
                              type="button"
                              onClick={() => applyCaps({ heightMode: hm })}
                              className={cn(
                                'px-1.5 py-0.5',
                                heightMode === hm
                                  ? 'bg-[#114c86] text-white'
                                  : 'text-[#9fa5b0] hover:text-white',
                              )}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 lg:grid-cols-2">
                      {renderCapCard('topCap', 'سقف (بالا)', topCap, topMode)}
                      {renderCapCard('bottomCap', 'کف (پایین)', bottomCap, bottomMode)}
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#333c4d] pb-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-[#7dd3fc]">
                    تعداد اضلاع و طراحی آبشاری ستون
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#141619] px-1.5 py-0.5 text-[11px]">
                    <span className="text-[#b2b5bd]">تعداد اضلاع:</span>
                    <button
                      type="button"
                      data-testid={`drawer-col-sides-dec-${row.studioRowId}`}
                      aria-label="کاهش تعداد اضلاع ستون"
                      onClick={() =>
                        hasStaves
                          ? onSetColumnStaveCount(
                              row.studioRowId,
                              Math.max(2, (colSpecRaw.staves as unknown[]).length - 1),
                            )
                          : handleSetRegularSideCount(regularSideCount - 1)
                      }
                      className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[#303237] text-white"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span
                      data-testid={`drawer-col-sides-count-${row.studioRowId}`}
                      className="min-w-[24px] text-center font-mono text-[11px] font-semibold text-white"
                    >
                      {hasStaves ? (colSpecRaw.staves as unknown[]).length : regularSideCount}
                    </span>
                    <button
                      type="button"
                      data-testid={`drawer-col-sides-inc-${row.studioRowId}`}
                      aria-label="افزایش تعداد اضلاع ستون"
                      onClick={() =>
                        hasStaves
                          ? onSetColumnStaveCount(
                              row.studioRowId,
                              Math.min(16, (colSpecRaw.staves as unknown[]).length + 1),
                            )
                          : handleSetRegularSideCount(regularSideCount + 1)
                      }
                      className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-[#303237] text-white"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="inline-flex items-center gap-0.5">
                    {(
                      [
                        { count: 4, labelFa: '۴ ضلع' },
                        { count: 6, labelFa: '۶ ضلع' },
                        { count: 8, labelFa: '۸ ضلع' },
                        { count: 12, labelFa: '۱۲ ضلع' },
                      ] as const
                    ).map(p => {
                      const current = hasStaves
                        ? (colSpecRaw.staves as unknown[]).length
                        : regularSideCount;
                      return (
                        <button
                          key={p.count}
                          type="button"
                          onClick={() =>
                            hasStaves
                              ? onSetColumnStaveCount(row.studioRowId, p.count)
                              : handleSetRegularSideCount(p.count)
                          }
                          className={cn(
                            'rounded-[2px] border px-1.5 py-0.5 text-[10px]',
                            current === p.count
                              ? 'border-[#2f7fe0] bg-[#114c86] font-semibold text-white'
                              : 'border-[#3c3e45] bg-[#24262b] text-[#b2b5bd] hover:text-white',
                          )}
                        >
                          {p.labelFa}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {hasStaves && (
                  <span className="text-[10px] text-[#9fa5b0]">
                    جزئیات لت‌ها در درخت لت‌های پایین همین ردیف قابل ویرایش است.
                  </span>
                )}
              </div>

              {/* Cascading Waterfall Faces for REGULAR / non-stave columns */}
              {!hasStaves && regularSideCount > 0 && (
                <div className="space-y-1">
                  <div
                    className="grid items-center gap-1.5 px-2 text-[10px] font-medium text-[#8d939e]"
                    style={{
                      gridTemplateColumns:
                        '72px minmax(140px, 1.3fr) minmax(96px, 0.9fr) minmax(96px, 0.9fr) 92px 68px',
                    }}
                  >
                    <span>ضلع</span>
                    <span>طرح / مدل ضلع</span>
                    <span>پوشش</span>
                    <span>رنگ RAL</span>
                    <span>وضعیت</span>
                    <span className="text-left">۲D</span>
                  </div>
                  {Array.from({ length: regularSideCount }, (_, faceIdx) => {
                    const faceId = `face-${faceIdx}`;
                    const sp = row.spec as StudioColumnRowSpec;
                    const ov = sp.faceOverrides?.[faceId];
                    const isHiddenWall = ov?.role === 'HIDDEN_WALL';
                    const prof = ov?.canvas?.zones?.[0]?.profile ?? 'FLAT';
                    const faceOpts = ov?.canvas?.options;
                    const catOpt = faceOpts?.['facade.doorModelCode'];
                    const selectedDesign =
                      catOpt?.state === 'VALUE' && typeof catOpt.value === 'string' && catOpt.value
                        ? `CATALOG:${catOpt.value}`
                        : prof;
                    const coatOpt = faceOpts?.['finish.coating'];
                    const selectedCoat =
                      coatOpt?.state === 'VALUE' && typeof coatOpt.value === 'string'
                        ? coatOpt.value
                        : (ov?.finish ?? '');
                    const ralOpt = faceOpts?.['finish.ralColor'];
                    const selectedRal =
                      ralOpt?.state === 'VALUE' && typeof ralOpt.value === 'string'
                        ? ralOpt.value
                        : '';
                    const rowRal =
                      resolvedTree['finish.ralColor']?.enabled &&
                      typeof resolvedTree['finish.ralColor']?.effectiveValue === 'string'
                        ? resolvedTree['finish.ralColor']!.effectiveValue
                        : '';
                    const swatch = findStandardColor(selectedRal || rowRal);
                    const isLast = faceIdx === regularSideCount - 1;

                    return (
                      <div
                        key={faceId}
                        data-testid={`drawer-face-row-${row.studioRowId}-${faceId}`}
                        data-ctx-row-id={row.studioRowId}
                        data-ctx-face-id={faceId}
                        className={cn(
                          'relative grid items-center gap-1.5 rounded-[2px] border px-2 py-1 text-[11px] transition',
                          isHiddenWall
                            ? 'border-[#33363e] bg-[#1a1c21] opacity-75'
                            : 'border-[#303540] bg-[#21242b] hover:bg-[#262b35]',
                        )}
                        style={{
                          gridTemplateColumns:
                            '72px minmax(140px, 1.3fr) minmax(96px, 0.9fr) minmax(96px, 0.9fr) 92px 68px',
                        }}
                      >
                        <div className="relative flex items-center pr-3.5">
                          <span
                            aria-hidden
                            className={cn(
                              'absolute right-0.5 w-px bg-[#3d4758]',
                              isLast ? '-top-2 bottom-1/2' : '-top-2 -bottom-2',
                            )}
                          />
                          <span
                            aria-hidden
                            className="absolute right-0.5 top-1/2 h-px w-2.5 bg-[#3d4758]"
                          />
                          <span className="font-semibold text-[#7dd3fc]">ضلع {faceIdx + 1}</span>
                        </div>

                        <select
                          aria-label={`طرح ضلع ${faceIdx + 1}`}
                          value={selectedDesign}
                          onChange={e => {
                            const val = e.target.value;
                            if (val.startsWith('CATALOG:')) {
                              const code = val.slice('CATALOG:'.length);
                              handleUpdateFaceOverride(faceId, {
                                options: {
                                  'facade.doorModelCode': { state: 'VALUE', value: code },
                                },
                              });
                              onApplyPlusChoobToFace(row.studioRowId, code, faceId);
                            } else {
                              handleUpdateFaceOverride(faceId, {
                                canvas: buildQuickFaceCanvas(faceId, val as FaceProfile),
                                options: { 'facade.doorModelCode': { state: 'INHERITED' } },
                              });
                            }
                          }}
                          className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1.5 text-[11px] text-[#e8e9ec] focus:border-[#2f7fe0] focus:outline-none"
                        >
                          {FACE_PROFILE_CHOICES.map(ch => (
                            <option key={ch.value} value={ch.value}>
                              {ch.labelFa}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`پوشش ضلع ${faceIdx + 1}`}
                          value={selectedCoat}
                          onChange={e =>
                            handleUpdateFaceOverride(faceId, {
                              options: {
                                'finish.coating': e.target.value
                                  ? { state: 'VALUE', value: e.target.value }
                                  : { state: 'INHERITED' },
                              },
                            })
                          }
                          className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1 text-[11px] text-[#d4d6dc] focus:border-[#2f7fe0] focus:outline-none"
                        >
                          <option value="">ارث از ستون</option>
                          {COATING_CHOICES.map(c => (
                            <option key={c.value} value={c.value}>
                              {c.shortFa}
                            </option>
                          ))}
                        </select>

                        <div className="flex min-w-0 items-center gap-1">
                          <span
                            className="h-3 w-3 shrink-0 rounded-[1px] border border-black/40"
                            style={{ backgroundColor: swatch?.hex ?? '#e6decb' }}
                          />
                          <select
                            aria-label={`رنگ ضلع ${faceIdx + 1}`}
                            value={selectedRal}
                            onChange={e =>
                              handleUpdateFaceOverride(faceId, {
                                options: {
                                  'finish.ralColor': e.target.value
                                    ? { state: 'VALUE', value: e.target.value }
                                    : { state: 'INHERITED' },
                                },
                              })
                            }
                            className="h-6 min-w-0 flex-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1 text-[11px] text-[#d4d6dc] focus:border-[#2f7fe0] focus:outline-none"
                          >
                            <option value="">ارث</option>
                            {suggestedRals.map(sw => (
                              <option key={sw.ralCode} value={sw.ralCode}>
                                {sw.ralCode.replace(/^RAL\s*/i, '')}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateFaceOverride(faceId, {
                              role: isHiddenWall ? 'VISIBLE_FACADE' : 'HIDDEN_WALL',
                            })
                          }
                          className={cn(
                            'h-6 rounded-[2px] border px-1.5 text-[10px] font-medium',
                            isHiddenWall
                              ? 'border-[#454a54] bg-[#2a2d34] text-[#9ca3af]'
                              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                          )}
                        >
                          {isHiddenWall ? 'مخفی' : 'نمایان'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onFocusPartForEditing({
                              rowId: row.studioRowId,
                              faceId,
                              tab: 'face_canvas',
                              viewMode: 'unrolled',
                              viewport: '2D',
                            })
                          }
                          className="inline-flex h-6 items-center justify-center gap-1 rounded-[2px] border border-[#38bdf8]/45 bg-[#0284c7]/20 px-1.5 text-[10px] text-[#7dd3fc] hover:bg-[#0284c7]/35"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          <span>بوم</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section A2: Flat Panel / Countertop Cutouts, Holes & Steel Strip Precision */}
          {row.kind === 'FLAT_PANEL' &&
            (() => {
              const fp = (row.spec ?? {}) as StudioFlatPanelSpec;
              const feats: FaceFeatureOp[] = fp.surface?.faceFeatures ?? [];
              const steelEl = fp.surface?.surfaceElements?.find(
                el => el.kind === 'STEEL_STRIP',
              ) as SteelStripElement | undefined;
              const steelOptVal =
                resolvedTree['decor.steelStrip']?.enabled &&
                typeof resolvedTree['decor.steelStrip']?.effectiveValue === 'string'
                  ? resolvedTree['decor.steelStrip']!.effectiveValue
                  : 'none';
              const showSteelEditor =
                Boolean(steelEl) ||
                steelOptVal === 'gold' ||
                steelOptVal === 'silver' ||
                steelOptVal === 'black';

              const addPreset = (presetId: string) => {
                const preset = PANEL_CUTOUT_PRESETS.find(p => p.id === presetId);
                if (!preset) return;
                onUpdateRow(row.studioRowId, cur =>
                  addPanelFeature(cur, preset.build(fp.widthMm, fp.heightMm)),
                );
                onNotify?.(`افزوده شد: ${preset.labelFa}`);
              };

              const addCustomCutout = () => {
                const feat: FaceFeatureOp = {
                  id: `cut-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                  kind: 'RECT_CUTOUT',
                  label: 'برش دلخواه',
                  purpose: 'GENERAL',
                  refEdgeX: 'LEFT',
                  refEdgeY: 'BOTTOM',
                  xMm: 100,
                  yMm: 100,
                  centered: false,
                  widthMm: 300,
                  heightMm: 200,
                  cornerRadiusMm: 5,
                  face: 'FRONT',
                  through: true,
                };
                onUpdateRow(row.studioRowId, cur => addPanelFeature(cur, feat));
                onNotify?.('برش مستطیلی دلخواه اضافه شد.');
              };

              return (
                <div
                  data-testid={`drawer-panel-cutouts-${row.studioRowId}`}
                  className="space-y-2 rounded-[3px] border border-[#2f7fe0]/45 bg-[#1b2029] p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#333c4d] pb-1.5">
                    <span className="text-[11px] font-bold text-[#7dd3fc]">
                      برش‌ها، سوراخ‌ها و نوار استیل/لاینر دقیق روی صفحه و درب
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {PANEL_CUTOUT_PRESETS.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          data-testid={`drawer-add-cutout-${p.id}`}
                          onClick={() => addPreset(p.id)}
                          className="rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-1.5 py-0.5 text-[10px] text-[#d9dde4] hover:border-[#2f7fe0] hover:bg-[#114c86]/50 hover:text-white"
                        >
                          + {p.shortFa}
                        </button>
                      ))}
                      <button
                        type="button"
                        data-testid="drawer-add-cutout-custom"
                        onClick={addCustomCutout}
                        className="rounded-[2px] border border-[#2f7fe0]/55 bg-[#114c86]/35 px-1.5 py-0.5 text-[10px] font-medium text-[#7dd3fc] hover:bg-[#114c86]/65"
                      >
                        + برش دلخواه
                      </button>
                    </div>
                  </div>

                  {feats.length > 0 && (
                    <div className="space-y-1">
                      {feats.map(feat => (
                        <div
                          key={feat.id}
                          data-testid={`drawer-cutout-item-${feat.id}`}
                          className="flex flex-wrap items-center gap-1.5 rounded-[2px] border border-[#303540] bg-[#161920] px-2 py-1 text-[10.5px]"
                        >
                          <input
                            type="text"
                            aria-label="عنوان برش"
                            value={feat.label ?? ''}
                            onChange={e => {
                              const nextLbl = e.target.value;
                              onUpdateRow(row.studioRowId, cur =>
                                updatePanelFeature(cur, feat.id, prev => ({
                                  ...prev,
                                  label: nextLbl || undefined,
                                })),
                              );
                            }}
                            placeholder="عنوان"
                            className="h-6 w-28 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1.5 text-[10.5px] text-white focus:border-[#2f7fe0] focus:outline-none"
                          />

                          {(feat.kind === 'RECT_CUTOUT' || feat.kind === 'WINDOW_OPENING') && (
                            <>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>W</span>
                                <StudioNumberInput
                                  variant="raw"
                                  minExclusive={0}
                                  displayUnit={displayUnit}
                                  value={feat.widthMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                          ? { ...prev, widthMm: mm }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-14 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>H</span>
                                <StudioNumberInput
                                  variant="raw"
                                  minExclusive={0}
                                  displayUnit={displayUnit}
                                  value={feat.heightMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                          ? { ...prev, heightMm: mm }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-14 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>R</span>
                                <StudioNumberInput
                                  variant="raw"
                                  min={0}
                                  displayUnit={displayUnit}
                                  value={feat.cornerRadiusMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                          ? { ...prev, cornerRadiusMm: Math.max(0, mm) }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-11 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#212328] px-1.5 py-0.5 text-[10px] text-[#c4c9d4]">
                                <input
                                  type="checkbox"
                                  checked={feat.centered}
                                  onChange={e =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                          ? { ...prev, centered: e.target.checked }
                                          : prev,
                                      ),
                                    )
                                  }
                                />
                                <span>وسط‌چین</span>
                              </label>
                              {!feat.centered && (
                                <>
                                  <select
                                    aria-label="مرجع افقی برش"
                                    value={feat.refEdgeX}
                                    onChange={e =>
                                      onUpdateRow(row.studioRowId, cur =>
                                        updatePanelFeature(cur, feat.id, prev =>
                                          prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                            ? { ...prev, refEdgeX: e.target.value as 'LEFT' | 'RIGHT' }
                                            : prev,
                                        ),
                                      )
                                    }
                                    className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[10px] text-[#d4d6dc]"
                                  >
                                    <option value="LEFT">از چپ</option>
                                    <option value="RIGHT">از راست</option>
                                  </select>
                                  <StudioNumberInput
                                    variant="raw"
                                    min={0}
                                    displayUnit={displayUnit}
                                    value={feat.xMm}
                                    onCommit={mm =>
                                      onUpdateRow(row.studioRowId, cur =>
                                        updatePanelFeature(cur, feat.id, prev =>
                                          prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                            ? { ...prev, xMm: mm }
                                            : prev,
                                        ),
                                      )
                                    }
                                    className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                  />
                                  <select
                                    aria-label="مرجع عمودی برش"
                                    value={feat.refEdgeY}
                                    onChange={e =>
                                      onUpdateRow(row.studioRowId, cur =>
                                        updatePanelFeature(cur, feat.id, prev =>
                                          prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                            ? { ...prev, refEdgeY: e.target.value as 'BOTTOM' | 'TOP' }
                                            : prev,
                                        ),
                                      )
                                    }
                                    className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[10px] text-[#d4d6dc]"
                                  >
                                    <option value="BOTTOM">از جلو/پایین</option>
                                    <option value="TOP">از عقب/بالا</option>
                                  </select>
                                  <StudioNumberInput
                                    variant="raw"
                                    min={0}
                                    displayUnit={displayUnit}
                                    value={feat.yMm}
                                    onCommit={mm =>
                                      onUpdateRow(row.studioRowId, cur =>
                                        updatePanelFeature(cur, feat.id, prev =>
                                          prev.kind === 'RECT_CUTOUT' || prev.kind === 'WINDOW_OPENING'
                                            ? { ...prev, yMm: mm }
                                            : prev,
                                        ),
                                      )
                                    }
                                    className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                  />
                                </>
                              )}
                            </>
                          )}

                          {feat.kind === 'CIRCULAR_HOLE' && (
                            <>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>Ø</span>
                                <StudioNumberInput
                                  variant="raw"
                                  minExclusive={0}
                                  displayUnit={displayUnit}
                                  value={feat.diameterMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'CIRCULAR_HOLE'
                                          ? { ...prev, diameterMm: mm }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>X</span>
                                <StudioNumberInput
                                  variant="raw"
                                  min={0}
                                  displayUnit={displayUnit}
                                  value={feat.xMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'CIRCULAR_HOLE'
                                          ? { ...prev, xMm: mm }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>Y</span>
                                <StudioNumberInput
                                  variant="raw"
                                  min={0}
                                  displayUnit={displayUnit}
                                  value={feat.yMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'CIRCULAR_HOLE'
                                          ? { ...prev, yMm: mm }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                            </>
                          )}

                          {feat.kind === 'CORNER_NOTCH_L' && (
                            <>
                              <select
                                aria-label="گوشه برش L"
                                value={feat.corner}
                                onChange={e =>
                                  onUpdateRow(row.studioRowId, cur =>
                                    updatePanelFeature(cur, feat.id, prev =>
                                      prev.kind === 'CORNER_NOTCH_L'
                                        ? {
                                            ...prev,
                                            corner: e.target.value as 'TL' | 'TR' | 'BL' | 'BR',
                                          }
                                        : prev,
                                    ),
                                  )
                                }
                                className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[10px] text-white"
                              >
                                <option value="TL">بالا-چپ</option>
                                <option value="TR">بالا-راست</option>
                                <option value="BL">پایین-چپ</option>
                                <option value="BR">پایین-راست</option>
                              </select>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>W</span>
                                <StudioNumberInput
                                  variant="raw"
                                  minExclusive={0}
                                  displayUnit={displayUnit}
                                  value={feat.notchWidthMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'CORNER_NOTCH_L'
                                          ? { ...prev, notchWidthMm: mm }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                              <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                                <span>H</span>
                                <StudioNumberInput
                                  variant="raw"
                                  minExclusive={0}
                                  displayUnit={displayUnit}
                                  value={feat.notchHeightMm}
                                  onCommit={mm =>
                                    onUpdateRow(row.studioRowId, cur =>
                                      updatePanelFeature(cur, feat.id, prev =>
                                        prev.kind === 'CORNER_NOTCH_L'
                                          ? { ...prev, notchHeightMm: mm }
                                          : prev,
                                      ),
                                    )
                                  }
                                  className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10.5px] text-white"
                                />
                              </label>
                            </>
                          )}

                          <button
                            type="button"
                            aria-label="حذف برش"
                            onClick={() =>
                              onUpdateRow(row.studioRowId, cur => removePanelFeature(cur, feat.id))
                            }
                            className="mr-auto rounded px-1.5 py-0.5 text-[11px] text-[#fca5a5] hover:bg-[#dc5b5b]/30 hover:text-white"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Precision Steel Strip Sub-strip */}
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[#333c4d] pt-1.5 text-[10.5px]">
                    <span className="font-semibold text-[#d9dde4]">نوار استیل دقیق:</span>
                    {!showSteelEditor ? (
                      <button
                        type="button"
                        data-testid={`drawer-add-steel-strip-${row.studioRowId}`}
                        onClick={() => {
                          onChangeRowOption(row.studioRowId, 'decor.steelStrip', {
                            state: 'VALUE',
                            value: 'gold',
                          });
                          onUpdateRow(row.studioRowId, cur =>
                            upsertSteelStripOnFlatPanel(cur, { variant: 'gold', widthMm: 10 }),
                          );
                        }}
                        className="rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-2 py-0.5 text-[10px] text-[#d9dde4] hover:border-[#2f7fe0]"
                      >
                        + افزودن نوار استیل دقیق
                      </button>
                    ) : (
                      <>
                        <select
                          aria-label="رنگ نوار استیل"
                          value={
                            steelEl?.variant ??
                            (steelOptVal === 'silver' || steelOptVal === 'black'
                              ? steelOptVal
                              : 'gold')
                          }
                          onChange={e => {
                            const v = e.target.value as SteelStripElement['variant'];
                            onChangeRowOption(row.studioRowId, 'decor.steelStrip', {
                              state: 'VALUE',
                              value: v,
                            });
                            onUpdateRow(row.studioRowId, cur =>
                              upsertSteelStripOnFlatPanel(cur, { variant: v }),
                            );
                          }}
                          className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[10px] text-white"
                        >
                          <option value="gold">طلایی</option>
                          <option value="silver">نقره‌ای</option>
                          <option value="black">مشکی</option>
                        </select>
                        <div className="flex items-center gap-0.5">
                          {STEEL_STRIP_WIDTH_PRESETS.map(w => (
                            <button
                              key={w}
                              type="button"
                              onClick={() =>
                                onUpdateRow(row.studioRowId, cur =>
                                  upsertSteelStripOnFlatPanel(cur, { widthMm: w }),
                                )
                              }
                              className={cn(
                                'h-6 min-w-[22px] rounded-[2px] border px-1 font-mono text-[10px]',
                                (steelEl?.widthMm ?? 10) === w
                                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                                  : 'border-[#3c3e45] bg-[#1d1e21] text-[#b2b5bd]',
                              )}
                            >
                              {w}
                            </button>
                          ))}
                          <StudioNumberInput
                            variant="raw"
                            minExclusive={0}
                            value={steelEl?.widthMm ?? 10}
                            onCommit={mm =>
                              onUpdateRow(row.studioRowId, cur =>
                                upsertSteelStripOnFlatPanel(cur, { widthMm: mm }),
                              )
                            }
                            className="h-6 w-11 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10px] text-white"
                          />
                        </div>
                        <select
                          aria-label="نوع نصب نوار استیل"
                          value={steelEl?.mountMode ?? 'recessed'}
                          onChange={e =>
                            onUpdateRow(row.studioRowId, cur =>
                              upsertSteelStripOnFlatPanel(cur, {
                                mountMode: e.target.value as 'recessed' | 'surface',
                              }),
                            )
                          }
                          className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[10px] text-white"
                        >
                          <option value="recessed">توکار</option>
                          <option value="surface">روکار</option>
                        </select>
                        <select
                          aria-label="جهت نوار استیل"
                          value={steelEl?.orientation ?? 'VERTICAL'}
                          onChange={e =>
                            onUpdateRow(row.studioRowId, cur =>
                              upsertSteelStripOnFlatPanel(cur, {
                                orientation: e.target.value as 'VERTICAL' | 'HORIZONTAL',
                              }),
                            )
                          }
                          className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[10px] text-white"
                        >
                          <option value="VERTICAL">عمودی</option>
                          <option value="HORIZONTAL">افقی</option>
                        </select>
                        <select
                          aria-label="مرجع لبه نوار استیل"
                          value={
                            steelEl?.refEdge ??
                            ((steelEl?.orientation ?? 'VERTICAL') === 'VERTICAL' ? 'LEFT' : 'TOP')
                          }
                          onChange={e =>
                            onUpdateRow(row.studioRowId, cur =>
                              upsertSteelStripOnFlatPanel(cur, {
                                refEdge: e.target.value as 'LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM',
                              }),
                            )
                          }
                          className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[10px] text-white"
                        >
                          {(steelEl?.orientation ?? 'VERTICAL') === 'VERTICAL' ? (
                            <>
                              <option value="LEFT">از چپ</option>
                              <option value="RIGHT">از راست</option>
                            </>
                          ) : (
                            <>
                              <option value="TOP">از بالا</option>
                              <option value="BOTTOM">از پایین</option>
                            </>
                          )}
                        </select>
                        <label className="flex items-center gap-0.5 text-[#9fa5b0]">
                          <span>فاصله</span>
                          <StudioNumberInput
                            variant="raw"
                            min={0}
                            displayUnit={displayUnit}
                            value={steelEl?.offsetMm ?? 60}
                            onCommit={mm =>
                              onUpdateRow(row.studioRowId, cur =>
                                upsertSteelStripOnFlatPanel(cur, { offsetMm: mm }),
                              )
                            }
                            className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-center font-mono text-[10px] text-white"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeRowOption(row.studioRowId, 'decor.steelStrip', {
                              state: 'VALUE',
                              value: 'none',
                            });
                            onUpdateRow(row.studioRowId, cur => removeSteelStripsFromFlatPanel(cur));
                          }}
                          className="rounded px-1.5 py-0.5 text-[10px] text-[#fca5a5] hover:bg-[#dc5b5b]/30"
                        >
                          حذف
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })()}

          {/* Section A3: LINEAR_TRIM Quick Editor */}
          {row.kind === 'LINEAR_TRIM' &&
            (() => {
              const tsp = (row.spec ?? {}) as Record<string, unknown>;
              const mainBody = (tsp.mainBody ?? {}) as Record<string, unknown>;
              const topCap = (tsp.topCap ?? {}) as Record<string, unknown>;
              const liner = (tsp.linerChannel ?? {}) as Record<string, unknown>;
              const cat = String(tsp.trimCategory ?? 'CROWN');
              const profile = String(mainBody.profile ?? 'THREE_STEP');
              const prodMethod = String(tsp.productionMethod ?? 'CNC_SHEET');
              const patchTrim = (patch: Record<string, unknown>) =>
                onUpdateRow(row.studioRowId, cur => ({
                  ...cur,
                  spec: { ...(cur.spec as Record<string, unknown>), ...patch },
                }));

              return (
                <div
                  data-testid={`drawer-linear-trim-${row.studioRowId}`}
                  className="space-y-2 rounded-[3px] border border-[#2f7fe0]/45 bg-[#1b2029] p-2.5 text-[11px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#333c4d] pb-1.5">
                    <span className="font-bold text-[#7dd3fc]">
                      تنظیمات تاج، پاخور و زیرچراغی
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          ['CROWN', 'تاج'],
                          ['PLINTH', 'پاخور'],
                          ['UNDER_LIGHT_STRIP', 'زیرچراغی'],
                          ['UNDER_LIGHT_COVER', 'کفی‌پوش لاینر'],
                        ] as const
                      ).map(([id, lbl]) => (
                        <button
                          key={id}
                          type="button"
                          data-testid={`drawer-trim-cat-${id}`}
                          onClick={() => patchTrim({ trimCategory: id })}
                          className={cn(
                            'rounded-[2px] border px-2 py-0.5 text-[10.5px]',
                            cat === id
                              ? 'border-[#2f7fe0] bg-[#114c86] font-semibold text-white'
                              : 'border-[#3c3e45] bg-[#212328] text-[#c4c9d4] hover:text-white',
                          )}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-[#c4c9d4]">
                      <span>پروفیل:</span>
                      <select
                        aria-label="پروفیل تاج یا پاخور"
                        data-testid={`drawer-trim-profile-${row.studioRowId}`}
                        value={profile}
                        onChange={e =>
                          patchTrim({ mainBody: { ...mainBody, profile: e.target.value } })
                        }
                        className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1.5 text-[10.5px] text-white"
                      >
                        <option value="THREE_STEP">سه‌پله</option>
                        <option value="TWO_STEP">دوپله</option>
                        <option value="CLASSIC_OGEE">کلاسیک (Ogee)</option>
                        <option value="FLAT">تخت ساده</option>
                        <option value="FLUTED">شیاردار</option>
                        <option value="ARCHED">قوسی</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1 text-[#c4c9d4]">
                      <span>کد طرح دلخواه:</span>
                      <input
                        type="text"
                        aria-label="کد طرح دلخواه"
                        data-testid={`drawer-trim-stylecode-${row.studioRowId}`}
                        value={typeof tsp.styleCode === 'string' ? tsp.styleCode : ''}
                        onChange={e =>
                          patchTrim({
                            styleCode: e.target.value.trim() ? e.target.value : undefined,
                          })
                        }
                        placeholder="مثلاً CR-102"
                        className="h-6 w-24 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1.5 font-mono text-[10.5px] text-white focus:border-[#2f7fe0] focus:outline-none"
                      />
                    </label>
                    <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-[10px]">
                      {(
                        [
                          ['CNC_SHEET', 'CNC ورق'],
                          ['MOLDER_PLANER', 'ابزارزنی چوب'],
                        ] as const
                      ).map(([m, lbl]) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => patchTrim({ productionMethod: m })}
                          className={cn(
                            'px-2 py-0.5',
                            prodMethod === m
                              ? 'bg-[#114c86] text-white'
                              : 'text-[#9fa5b0] hover:text-white',
                          )}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-1 text-[#c4c9d4]">
                      <span>کنج ۹۰°:</span>
                      <StudioNumberInput
                        variant="raw"
                        integer
                        min={0}
                        value={typeof tsp.cornerCount90 === 'number' ? tsp.cornerCount90 : 0}
                        onCommit={n => patchTrim({ cornerCount90: Math.max(0, Math.round(n)) })}
                        className="h-6 w-12 rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-center font-mono text-[10.5px] text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[#c4c9d4]">
                      <span>روتاجی:</span>
                      <select
                        aria-label="حالت روتاجی"
                        value={String(topCap.mode ?? 'NONE')}
                        onChange={e => patchTrim({ topCap: { ...topCap, mode: e.target.value } })}
                        className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1 text-[10.5px] text-white"
                      >
                        <option value="NONE">ندارد</option>
                        <option value="SEPARATE_GLUED">جدا چسبی</option>
                        <option value="DOUBLED_PROCESSED">دوبل ابزارخورده</option>
                      </select>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#212328] px-1.5 py-0.5 text-[10px] text-[#c4c9d4]">
                      <input
                        type="checkbox"
                        checked={Boolean(liner.enabled)}
                        onChange={e =>
                          patchTrim({
                            linerChannel: { ...liner, enabled: e.target.checked },
                          })
                        }
                      />
                      <span>شیار لاینر نوری</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#212328] px-1.5 py-0.5 text-[10px] text-[#c4c9d4]">
                      <input
                        type="checkbox"
                        checked={Boolean(tsp.plinthWaterproofSeal)}
                        onChange={e => patchTrim({ plinthWaterproofSeal: e.target.checked })}
                      />
                      <span>آب‌بندی پاخور</span>
                    </label>
                  </div>
                </div>
              );
            })()}

          {/* Section B: Secondary Row Options (everything NOT promoted into inline row) */}
          {(secondaryGroups.length > 0 || row.kind === 'FLAT_PANEL') && (
            <div className={panelOnly ? "order-first grid grid-cols-1 gap-2 md:grid-cols-2" : "grid grid-cols-1 gap-2 md:grid-cols-3"}>
              {secondaryGroups.map(([groupFa, metas]) => (
                <div
                  key={groupFa}
                  className="space-y-1.5 rounded-[3px] border border-[#33363e] bg-[#212328] p-2"
                >
                  <div className="border-b border-[#33363e] pb-1 text-[10.5px] font-semibold text-[#7dd3fc]">
                    {groupFa}
                  </div>
                  <div className="space-y-1">
                    {metas.map(meta => (
                      <div
                        key={meta.id}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate text-[#c4c9d4]">{meta.labelFa}</span>
                        <div className="w-[128px] shrink-0">
                          <InlineGridOptionCell
                            row={row}
                            rowIdx={rowIdx}
                            colIdx={-1}
                            optionId={meta.id}
                            resolvedTree={resolvedTree}
                            displayUnit={displayUnit}
                            projectDefaults={projectDefaults}
                            compactCell={false}
                            onChangeOption={(optId, nextVal) =>
                              onChangeRowOption(row.studioRowId, optId, nextVal)
                            }
                            onUpdateRow={onUpdateRow}
                            onNotify={onNotify}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {row.kind === 'FLAT_PANEL' && (
                <div className="space-y-1.5 rounded-[3px] border border-[#33363e] bg-[#212328] p-2">
                  <div className="border-b border-[#33363e] pb-1 text-[10.5px] font-semibold text-[#7dd3fc]">
                    کنترل دقیق ۴ لبه PVC ({displayUnit})
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['W1', 'بالا W1'],
                        ['W2', 'پایین W2'],
                        ['L1', 'چپ L1'],
                        ['L2', 'راست L2'],
                      ] as const
                    ).map(([code, lbl]) => (
                      <label
                        key={code}
                        className="flex items-center justify-between gap-1 text-[10.5px] text-[#c4c9d4]"
                      >
                        <span>{lbl}</span>
                        <StudioNumberInput
                          variant="raw"
                          min={0}
                          displayUnit={displayUnit}
                          value={Number(currentBands[code] ?? 0)}
                          onCommit={mm =>
                            onChangeRowOption(row.studioRowId, 'edge.bandsMm', {
                              state: 'VALUE',
                              value: { ...currentBands, [code]: mm },
                            })
                          }
                          className="h-6 w-14 rounded-[2px] border border-[#3c3e45] bg-[#18191c] text-center font-mono text-[11px] text-white focus:border-[#2f7fe0] focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* A column panel is already a component of the parent BOM. */}
          {!panelOnly && (
          <div className="space-y-2 rounded-[3px] border border-[#33363e] bg-[#1c1e22] p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-300">
                زیرقطعات تولید (BOM مهندسی):
              </span>

              {/* Inline Bracing Controls for COLUMN */}
              {row.kind === 'COLUMN' &&
                (() => {
                  const colSp = (row.spec as StudioColumnRowSpec)?.columnSpec as
                    | Record<string, unknown>
                    | undefined;
                  if (!colSp || colSp.kind === 'COMPOSITE_STRIPS') return null;
                  const heightMm =
                    typeof colSp.heightMm === 'number' && colSp.heightMm > 0
                      ? colSp.heightMm
                      : 2400;
                  const bulkheadsOn = colSp.generateBulkheads !== false;
                  const bhCount = compiled.bomItems.filter(
                    b =>
                      b.plateKind === 'BULKHEAD' ||
                      (!b.plateKind &&
                        (b.partKey.includes('bulkhead') || b.partKey.startsWith('bh-'))),
                  ).length;
                  const hasTopCap = compiled.bomItems.some(
                    b => b.plateKind === 'TOP_CAP' || b.partKey === 'top-cap',
                  );
                  const hasBottomCap = compiled.bomItems.some(
                    b => b.plateKind === 'BOTTOM_CAP' || b.partKey === 'bottom-cap',
                  );

                  const setColumnBulkheadState = (enabled: boolean, spacingMm?: number) => {
                    onUpdateRow(row.studioRowId, cur => {
                      const sp = cur.spec as StudioColumnRowSpec;
                      const cs = { ...((sp.columnSpec ?? {}) as Record<string, unknown>) };
                      cs.generateBulkheads = enabled;
                      if (spacingMm !== undefined && spacingMm > 0) {
                        cs.bulkheadSpacingMm = spacingMm;
                      }
                      return {
                        ...cur,
                        spec: { ...sp, columnSpec: cs } as unknown as Record<string, unknown>,
                      };
                    });
                  };

                  return (
                    <div
                      data-testid={`bom-bulkhead-controls-${row.studioRowId}`}
                      className="flex flex-wrap items-center gap-1.5 rounded border border-[#3d414a] bg-[#16181c] px-2 py-1 text-[10.5px]"
                    >
                      <button
                        type="button"
                        data-testid={`bom-toggle-bulkheads-${row.studioRowId}`}
                        onClick={() => setColumnBulkheadState(!bulkheadsOn)}
                        className={`rounded border px-2 py-0.5 font-medium transition ${
                          bulkheadsOn
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-[#454a54] bg-[#2a2d34] text-[#9ca3af]'
                        }`}
                      >
                        قیدهای استحکام داخلی: {bulkheadsOn ? 'فعال' : 'حذف‌شده'}
                      </button>
                      <button
                        type="button"
                        data-testid={`bom-dec-bulkheads-${row.studioRowId}`}
                        aria-label="کاهش تعداد قیدهای داخلی"
                        disabled={!bulkheadsOn || bhCount <= 0}
                        onClick={() => {
                          if (bhCount <= 2) {
                            setColumnBulkheadState(false);
                          } else {
                            setColumnBulkheadState(
                              true,
                              computeSpacingForCount(heightMm, bhCount - 1),
                            );
                          }
                        }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#454a54] bg-[#2e3138] text-[#e5e7eb] hover:bg-[#383c45] disabled:opacity-35"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span
                        data-testid={`bom-bulkhead-count-${row.studioRowId}`}
                        className="font-mono text-[10.5px] text-[#7dd3fc]"
                      >
                        {bhCount} عدد
                      </span>
                      <button
                        type="button"
                        data-testid={`bom-inc-bulkheads-${row.studioRowId}`}
                        aria-label="افزایش تعداد قیدهای داخلی"
                        onClick={() => {
                          if (!bulkheadsOn || bhCount === 0) {
                            setColumnBulkheadState(true, computeSpacingForCount(heightMm, 2));
                          } else {
                            setColumnBulkheadState(
                              true,
                              computeSpacingForCount(heightMm, bhCount + 1),
                            );
                          }
                        }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#454a54] bg-[#2e3138] text-[#e5e7eb] hover:bg-[#383c45]"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      {(hasTopCap || hasBottomCap) && (
                        <span className="flex items-center gap-1 text-[10px]">
                          {hasTopCap && (
                            <span className="rounded bg-[#0284c7]/20 px-1.5 py-0.5 text-[#7dd3fc]">
                              سقف
                            </span>
                          )}
                          {hasBottomCap && (
                            <span className="rounded bg-[#0284c7]/20 px-1.5 py-0.5 text-[#7dd3fc]">
                              کف
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  );
                })()}

              {/* Inline Substructure Controls for CURVE_ARCH */}
              {row.kind === 'CURVE_ARCH' &&
                (() => {
                  const curSp = ((row.spec as StudioCurveArchRowSpec)?.curveArchSpec ??
                    {}) as Record<string, unknown>;
                  const subOn = curSp.generateSubstructure !== false;
                  const ribSpacing =
                    typeof curSp.ribSpacingMm === 'number' && curSp.ribSpacingMm > 0
                      ? curSp.ribSpacingMm
                      : (workshopStandards?.ribSpacingMm ?? 400);
                  const studSpacing =
                    typeof curSp.studSpacingMm === 'number' && curSp.studSpacingMm > 0
                      ? curSp.studSpacingMm
                      : (workshopStandards?.studSpacingMm ?? 220);

                  const patchCurveSub = (patch: Record<string, unknown>) => {
                    onUpdateRow(row.studioRowId, cur => {
                      const sp = cur.spec as StudioCurveArchRowSpec;
                      return {
                        ...cur,
                        spec: {
                          ...sp,
                          curveArchSpec: {
                            ...((sp.curveArchSpec ?? {}) as Record<string, unknown>),
                            ...patch,
                          },
                        } as unknown as Record<string, unknown>,
                      };
                    });
                  };

                  return (
                    <div
                      data-testid={`bom-curve-substructure-controls-${row.studioRowId}`}
                      className="flex flex-wrap items-center gap-1.5 rounded border border-[#3d414a] bg-[#16181c] px-2 py-1 text-[10.5px]"
                    >
                      <button
                        type="button"
                        data-testid={`bom-toggle-curve-sub-${row.studioRowId}`}
                        onClick={() => patchCurveSub({ generateSubstructure: !subOn })}
                        className={`rounded border px-2 py-0.5 font-medium transition ${
                          subOn
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-[#454a54] bg-[#2a2d34] text-[#9ca3af]'
                        }`}
                      >
                        اسکلت پشت (قید و ستونک): {subOn ? 'فعال' : 'حذف‌شده'}
                      </button>
                      {subOn && (
                        <>
                          <span className="text-[#9ca3af]">گام قید:</span>
                          <button
                            type="button"
                            onClick={() =>
                              patchCurveSub({
                                ribSpacingMm: Math.min(1200, Math.round(ribSpacing + 60)),
                              })
                            }
                            className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                          >
                            -
                          </button>
                          <span className="font-mono text-[#7dd3fc]">
                            {Math.round(ribSpacing)}mm
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              patchCurveSub({
                                ribSpacingMm: Math.max(120, Math.round(ribSpacing - 60)),
                              })
                            }
                            className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                          >
                            +
                          </button>
                          <span className="ms-1 text-[#9ca3af]">گام ستونک:</span>
                          <button
                            type="button"
                            onClick={() =>
                              patchCurveSub({
                                studSpacingMm: Math.min(600, Math.round(studSpacing + 40)),
                              })
                            }
                            className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                          >
                            -
                          </button>
                          <span className="font-mono text-[#7dd3fc]">
                            {Math.round(studSpacing)}mm
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              patchCurveSub({
                                studSpacingMm: Math.max(100, Math.round(studSpacing - 40)),
                              })
                            }
                            className="h-5 rounded border border-[#454a54] bg-[#2e3138] px-1 text-[#e5e7eb]"
                          >
                            +
                          </button>
                        </>
                      )}
                    </div>
                  );
                })()}
            </div>

            <div className="space-y-1">
              {compiled.bomItems.map((item: CanonicalBomItem) => {
                const roleMeta = OFFCUT_ROLE_META[item.materialRole];
                const faceId = deriveFaceIdFromPartKey(row, item);
                return (
                  <div
                    key={item.partId}
                    data-ctx-row-id={row.studioRowId}
                    {...(faceId ? { 'data-ctx-face-id': faceId } : {})}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800/80 bg-slate-950/70 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-200">{item.partName}</span>
                      <span
                        data-material-role={item.materialRole}
                        className={`rounded border px-1.5 py-0.5 text-[10px] ${roleMeta.badgeClass}`}
                      >
                        {roleMeta.labelFa}
                        <span className="hidden" aria-hidden="true">
                          {item.materialRole}
                        </span>
                      </span>
                      {roleMeta.offcutPriority && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          اولویت پرتی انبار
                        </span>
                      )}
                      {item.partKind === 'SUB_ASSEMBLY' && (
                        <span
                          data-part-kind="SUB_ASSEMBLY"
                          className="rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300"
                        >
                          زیرمجموعه
                          <span className="hidden" aria-hidden="true">
                            SUB_ASSEMBLY
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 font-mono text-slate-300">
                      <span>
                        برش: {formatMmForUnit(item.cutDims.widthMm, displayUnit)} ×{' '}
                        {formatMmForUnit(item.cutDims.heightMm, displayUnit)} {displayUnit}
                      </span>
                      <span>×{item.quantity}</span>
                      <span className="text-[10px] text-slate-400">
                        {item.route.stations.join(' → ')}
                      </span>
                      {item.partKind !== 'SUB_ASSEMBLY' && (
                        <button
                          type="button"
                          data-testid={`bom-edit-part-${item.partKey}`}
                          onClick={() => {
                            if (faceId) {
                              onFocusPartForEditing({
                                rowId: row.studioRowId,
                                faceId,
                                tab: 'face_canvas',
                                viewMode: 'unrolled',
                                viewport: '2D',
                              });
                            } else if (row.kind === 'FLAT_PANEL') {
                              onFocusPartForEditing({
                                rowId: row.studioRowId,
                                tab: 'face_canvas',
                                viewMode: 'blueprint',
                                viewport: '2D',
                              });
                            } else {
                              onFocusPartForEditing({
                                rowId: row.studioRowId,
                                tab: 'column_curve',
                              });
                            }
                          }}
                          className="inline-flex h-5 items-center gap-1 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-1.5 font-sans text-[10px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/35"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          <span>ویرایش</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}
        </div>
      </td>
    </tr>
  );
}
