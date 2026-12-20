'use client';

import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  computeLinearTrimCostSummary,
  MOLDER_CUTTERHEAD_CATALOG,
  TRIM_BODY_PROFILES,
  TRIM_TOP_CAP_PROFILES,
  linearTrimSpecSchema,
  type LinearTrimSpec,
  type TrimBodyProfile,
  type TrimTopCapProfile,
} from '@warehouse-os/wood-engine';
import { StudioNumberInput } from './StudioNumberInput';
import { useStudioStore } from './studio-store';

function normalizeTrimSpec(rawSpec: unknown): LinearTrimSpec {
  const parsed = linearTrimSpecSchema.safeParse(rawSpec);
  if (parsed.success) return parsed.data;
  return linearTrimSpecSchema.parse({
    schemaVersion: 1,
    trimCategory: 'CROWN',
    lengthInputMode: 'TOTAL_METERS',
    totalLengthMm: 2400,
  });
}

export function InspectorLinearTrimTab(): React.JSX.Element {
  const { draft, activeRowId, compiledPlan, updateRow } = useStudioStore();
  const activeRow =
    draft.rows.find(r => r.studioRowId === activeRowId) ??
    draft.rows.find(r => r.kind === 'LINEAR_TRIM') ??
    null;

  if (!activeRow || activeRow.kind !== 'LINEAR_TRIM') {
    return (
      <div className="p-2 text-[11px] text-[#9ca3af]">
        یک ردیف «تاج، پاخور یا زیرچراغی» را انتخاب کنید.
      </div>
    );
  }

  const spec = normalizeTrimSpec(activeRow.spec);
  const compiledRow = compiledPlan.rows.find(r => r.studioRowId === activeRow.studioRowId);
  const solvedTrim = compiledRow?.linearTrim;

  const patchSpec = (updater: (cur: LinearTrimSpec) => LinearTrimSpec) => {
    updateRow(activeRow.studioRowId, curRow => {
      const curSpec = normalizeTrimSpec(curRow.spec);
      const next = updater(curSpec);
      return {
        ...curRow,
        spec: next as unknown as Record<string, unknown>,
      };
    });
  };

  const cov = spec.coverPanel ?? {
    depthMm: 320,
    thicknessMm: 18,
    frontFlushMode: 'FLUSH_CARCASS' as const,
    frontOffsetMm: 0,
    backClearanceMm: 0,
    frontReturnLipMm: 0,
    frontReturnJoin: 'NONE' as const,
  };

  const liner = spec.linerChannel ?? {
    enabled: false,
    mountMode: 'RECESSED' as const,
    sectionKind: 'STRAIGHT' as const,
    widthMm: 17,
    depthMm: 10,
    anchorRef: 'FROM_FRONT' as const,
    offsetMm: 75,
    endMarginMm: 40,
    seamContinuous: true,
    wireExitHole: { enabled: true, diameterMm: 10, side: 'RIGHT' as const },
  };

  return (
    <div dir="rtl" data-testid="inspector-linear-trim-tab" className="space-y-3 text-[11px]">
      {/* 1. Category Selector */}
      <div className="space-y-1">
        <div className="font-semibold text-[#c4c9d4]">۱. نوع قطعه خطی</div>
        <select
          data-testid="trim-category-select"
          value={spec.trimCategory}
          onChange={e =>
            patchSpec(cur => {
              const cat = e.target.value as LinearTrimSpec['trimCategory'];
              return {
                ...cur,
                trimCategory: cat,
                coverPanel:
                  cat === 'UNDER_LIGHT_COVER'
                    ? cur.coverPanel ?? {
                        depthMm: 320,
                        thicknessMm: 18,
                        frontFlushMode: 'FLUSH_CARCASS',
                        frontOffsetMm: 0,
                        backClearanceMm: 0,
                        frontReturnLipMm: 0,
                        frontReturnJoin: 'NONE',
                      }
                    : cur.coverPanel,
              };
            })
          }
          className="h-7 w-full rounded border border-[#3a3d45] bg-[#1c1e22] px-2 text-white"
        >
          <option value="CROWN">تاج کابینت (Crown)</option>
          <option value="PLINTH">پاخور (Plinth / Toe-Kick)</option>
          <option value="UNDER_LIGHT_STRIP">زیرچراغی تریشه‌ای (۱۶–۶۰mm)</option>
          <option value="UNDER_LIGHT_COVER">زیرچراغی کفی‌پوش لاینردار (پوشش کامل)</option>
        </select>
      </div>

      {/* 2. Length & Stick Partitioning */}
      <div className="space-y-2 rounded border border-[#323640] bg-[#1b1d22] p-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-amber-300">۲. متراژ و شاخه‌بندی</span>
          <div className="flex gap-1">
            {(['TOTAL_METERS', 'EXPLICIT_SEGMENTS'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                data-testid={`trim-length-mode-${mode}`}
                onClick={() =>
                  patchSpec(cur => ({
                    ...cur,
                    lengthInputMode: mode,
                    totalLengthMm: cur.totalLengthMm ?? 6000,
                    segments:
                      mode === 'EXPLICIT_SEGMENTS' && (!cur.segments || cur.segments.length === 0)
                        ? [{ id: 'seg-1', label: 'دیوار ۱', lengthMm: 2400, leftEnd: 'SQUARE_90', rightEnd: 'SQUARE_90', quantity: 1 }]
                        : cur.segments,
                  }))
                }
                className={`rounded border px-1.5 py-0.5 text-[10px] ${
                  spec.lengthInputMode === mode
                    ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                    : 'border-[#3a3d45] bg-[#22252c] text-[#9ca3af]'
                }`}
              >
                {mode === 'TOTAL_METERS' ? 'متراژ کل' : 'لیست تکه/دیوار'}
              </button>
            ))}
          </div>
        </div>

        {spec.lengthInputMode === 'TOTAL_METERS' ? (
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">طول کل (mm):</span>
              <StudioNumberInput
                data-testid="trim-total-length-input"
                variant="raw"
                min={100}
                max={100000}
                clampOnBlur
                value={spec.totalLengthMm ?? 2400}
                onCommit={v => patchSpec(cur => ({ ...cur, totalLengthMm: v }))}
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1.5 font-mono text-white"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">سیاست شاخه‌بندی:</span>
              <select
                data-testid="trim-stick-policy-select"
                value={spec.stickPolicy}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    stickPolicy: e.target.value as LinearTrimSpec['stickPolicy'],
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="MIN_STICKS_EXACT_REMAINDER">حداقل شاخه + تک‌باقیمانده</option>
                <option value="EQUAL_STICKS">شاخه‌های هم‌طول</option>
                <option value="ROUND_UP_FULL_STICKS">رند به شاخه کامل</option>
              </select>
            </label>
          </div>
        ) : (
          <div className="space-y-1.5">
            {(spec.segments ?? []).map((seg, idx) => (
              <div key={seg.id} className="flex items-center gap-1">
                <input
                  type="text"
                  value={seg.label ?? `تکه ${idx + 1}`}
                  onChange={e =>
                    patchSpec(cur => ({
                      ...cur,
                      segments: (cur.segments ?? []).map((s, i) =>
                        i === idx ? { ...s, label: e.target.value } : s,
                      ),
                    }))
                  }
                  className="h-6 w-20 rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
                />
                <StudioNumberInput
                  data-testid={`trim-segment-length-${idx}`}
                  variant="raw"
                  min={50}
                  max={20000}
                  clampOnBlur
                  value={seg.lengthMm}
                  onCommit={v =>
                    patchSpec(cur => ({
                      ...cur,
                      segments: (cur.segments ?? []).map((s, i) =>
                        i === idx ? { ...s, lengthMm: v } : s,
                      ),
                    }))
                  }
                  className="h-6 w-20 rounded border border-[#3a3d45] bg-[#14161a] px-1 font-mono text-white"
                />
                <button
                  type="button"
                  aria-label="حذف تکه"
                  onClick={() =>
                    patchSpec(cur => ({
                      ...cur,
                      segments: (cur.segments ?? []).filter((_, i) => i !== idx),
                    }))
                  }
                  className="rounded border border-[#3a3d45] p-1 text-rose-300 hover:bg-rose-500/15"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
            ))}
            <button
              type="button"
              data-testid="trim-add-segment-btn"
              onClick={() =>
                patchSpec(cur => {
                  const arr = cur.segments ?? [];
                  return {
                    ...cur,
                    segments: [
                      ...arr,
                      {
                        id: `seg-${arr.length + 1}`,
                        label: `تکه ${arr.length + 1}`,
                        lengthMm: 1200,
                        leftEnd: 'SQUARE_90',
                        rightEnd: 'SQUARE_90',
                        quantity: 1,
                      },
                    ],
                  };
                })
              }
              className="inline-flex items-center gap-1 rounded border border-[#3a3d45] bg-[#22252c] px-2 py-0.5 text-[10px] text-sky-300 hover:border-sky-400"
            >
              <Plus className="size-3" />
              افزودن دیوار / تکه
            </button>
          </div>
        )}
      </div>

      {/* 3. Main Body OR Cover Panel */}
      {spec.trimCategory === 'UNDER_LIGHT_COVER' ? (
        <div className="space-y-2 rounded border border-[#323640] bg-[#1b1d22] p-2">
          <div className="font-semibold text-[#38bdf8]">۳. پنل کفی‌پوش زیرکابینت</div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">عمق پوشش (mm):</span>
              <StudioNumberInput
                data-testid="trim-cover-depth-input"
                variant="raw"
                min={60}
                max={900}
                clampOnBlur
                value={cov.depthMm}
                onCommit={v => patchSpec(cur => ({ ...cur, coverPanel: { ...cov, depthMm: v } }))}
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1.5 font-mono text-white"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">ضخامت ورق (mm):</span>
              <div className="flex gap-1">
                {[16, 18, 25].map(t => (
                  <button
                    key={t}
                    type="button"
                    data-testid={`trim-cover-thickness-${t}`}
                    onClick={() => patchSpec(cur => ({ ...cur, coverPanel: { ...cov, thicknessMm: t } }))}
                    className={`flex-1 rounded border py-0.5 font-mono text-[10px] ${
                      cov.thicknessMm === t
                        ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                        : 'border-[#3a3d45] bg-[#14161a] text-[#9ca3af]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">تراز لبه جلو:</span>
              <select
                value={cov.frontFlushMode}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    coverPanel: {
                      ...cov,
                      frontFlushMode: e.target.value as 'FLUSH_CARCASS' | 'FLUSH_DOOR' | 'OFFSET',
                    },
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="FLUSH_CARCASS">هم‌تراز یونیت (0)</option>
                <option value="FLUSH_DOOR">هم‌تراز درب (+18)</option>
                <option value="OFFSET">آفست دستی</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">پیشانی برگشت جلو (mm):</span>
              <StudioNumberInput
                variant="raw"
                min={0}
                max={120}
                clampOnBlur
                value={cov.frontReturnLipMm}
                onCommit={v =>
                  patchSpec(cur => ({
                    ...cur,
                    coverPanel: {
                      ...cov,
                      frontReturnLipMm: v,
                      frontReturnJoin: v > 0 && cov.frontReturnJoin === 'NONE' ? 'MITER_45' : cov.frontReturnJoin,
                    },
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1.5 font-mono text-white"
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="space-y-2 rounded border border-[#323640] bg-[#1b1d22] p-2">
          <div className="font-semibold text-[#38bdf8]">۳. بدنه اصلی و طرح پروفیل</div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">ارتفاع / عرض (mm):</span>
              <StudioNumberInput
                data-testid="trim-body-height-input"
                variant="raw"
                min={16}
                max={500}
                clampOnBlur
                value={spec.mainBody.heightMm}
                onCommit={v =>
                  patchSpec(cur => ({ ...cur, mainBody: { ...cur.mainBody, heightMm: v } }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1.5 font-mono text-white"
              />
            </label>

            {spec.trimCategory === 'CROWN' && (
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">مبنای اندازه:</span>
                <select
                  data-testid="trim-height-basis-select"
                  value={spec.mainBody.heightBasis}
                  onChange={e =>
                    patchSpec(cur => ({
                      ...cur,
                      mainBody: {
                        ...cur.mainBody,
                        heightBasis: e.target.value as 'MAIN_BODY' | 'OVERALL_FACE',
                      },
                    }))
                  }
                  className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
                >
                  <option value="MAIN_BODY">بدنه اصلی (روتاجی اضافه)</option>
                  <option value="OVERALL_FACE">ارتفاع کل نما</option>
                </select>
              </label>
            )}

            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">طرح روی بدنه:</span>
              <select
                data-testid="trim-body-profile-select"
                value={spec.mainBody.profile}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    mainBody: {
                      ...cur.mainBody,
                      profile: e.target.value as TrimBodyProfile,
                    },
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                {Object.values(TRIM_BODY_PROFILES).map(p => (
                  <option key={p.profile} value={p.profile}>
                    {p.labelFa}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">دوبل‌کاری بدنه:</span>
              <select
                data-testid="trim-body-doubling-select"
                value={spec.mainBody.doubling?.mode ?? 'NONE'}
                onChange={e => {
                  const m = e.target.value as 'NONE' | 'FULL_LAMINATION' | 'EDGE_STRIP' | 'MITER_FOLD';
                  patchSpec(cur => ({
                    ...cur,
                    mainBody: {
                      ...cur.mainBody,
                      doubling: m === 'NONE' ? undefined : { mode: m, layerCount: 2 },
                    },
                  }));
                }}
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="NONE">تک‌لایه (بدون دوبل)</option>
                <option value="FULL_LAMINATION">دوبل سرتاسری (پرس)</option>
                <option value="EDGE_STRIP">دوبل لبه‌ای (تریشه)</option>
                <option value="MITER_FOLD">دوبل فارسی جعبه‌ای</option>
              </select>
            </label>
          </div>

          {spec.trimCategory === 'CROWN' && (
            <div className="space-y-1 border-t border-[#2a2d34] pt-1.5">
              <div className="flex items-center justify-between text-[10px] text-[#9ca3af]">
                <span>آفست نصب از لبه یونیت (mm):</span>
                <div className="flex gap-1">
                  {[-20, 0, 20].map(off => (
                    <button
                      key={off}
                      type="button"
                      data-testid={`trim-setback-quick-${off}`}
                      onClick={() => patchSpec(cur => ({ ...cur, setbackFromUnitFrontMm: off }))}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                        spec.setbackFromUnitFrontMm === off
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-[#3a3d45] bg-[#14161a] text-[#9ca3af]'
                      }`}
                    >
                      {off > 0 ? `+${off}` : off}
                    </button>
                  ))}
                </div>
              </div>
              <StudioNumberInput
                data-testid="trim-setback-input"
                variant="raw"
                min={-150}
                max={150}
                clampOnBlur
                value={spec.setbackFromUnitFrontMm}
                onCommit={v => patchSpec(cur => ({ ...cur, setbackFromUnitFrontMm: v }))}
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1.5 font-mono text-white"
              />
            </div>
          )}
        </div>
      )}

      {/* 4. TopCap, Backer & UnderCrown (CROWN / STRIP / PLINTH) */}
      {spec.trimCategory === 'CROWN' && (
        <div className="space-y-2 rounded border border-[#323640] bg-[#1b1d22] p-2">
          <div className="font-semibold text-emerald-300">۴. روتاجی، پشت‌تاجی و زیرتاجی</div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">وضعیت روتاجی:</span>
              <select
                data-testid="trim-topcap-mode-select"
                value={spec.topCap.mode}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    topCap: {
                      ...cur.topCap,
                      mode: e.target.value as LinearTrimSpec['topCap']['mode'],
                    },
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="NONE">بدون روتاجی</option>
                <option value="SEPARATE_GLUED">روتاجی چسبی جدا</option>
                <option value="DOUBLED_PROCESSED">روتاجی دوبل فرآوری‌شده</option>
              </select>
            </label>

            {spec.topCap.mode !== 'NONE' && (
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">تیغه روتاجی:</span>
                <select
                  data-testid="trim-topcap-profile-select"
                  value={spec.topCap.profile}
                  onChange={e =>
                    patchSpec(cur => ({
                      ...cur,
                      topCap: { ...cur.topCap, profile: e.target.value as TrimTopCapProfile },
                    }))
                  }
                  className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
                >
                  {Object.values(TRIM_TOP_CAP_PROFILES).map(p => (
                    <option key={p.profile} value={p.profile}>
                      {p.labelFa}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">پشت‌تاجی:</span>
              <select
                data-testid="trim-backer-mode-select"
                value={spec.backer.mode}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    backer: { ...cur.backer, mode: e.target.value as LinearTrimSpec['backer']['mode'] },
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="NONE">ندارد</option>
                <option value="GLUED_BACK">چسب پشت تاج</option>
                <option value="GLUED_UNDER">چسب زیر تاج</option>
                <option value="MITER_45">فارسی ۴۵ درجه</option>
              </select>
            </label>

            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">زیرتاجی:</span>
              <select
                data-testid="trim-undercrown-mode-select"
                value={spec.underCrown.mode}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    underCrown: {
                      ...cur.underCrown,
                      mode: e.target.value as LinearTrimSpec['underCrown']['mode'],
                    },
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="NONE">ندارد</option>
                <option value="SEPARATE_STRIP">نوار زیرین مجزا</option>
                <option value="COMBINED_L_BACKER">ترکیبی L با پشت‌تاجی</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {/* 5. Liner Channel & Waterproof Seal */}
      <div className="space-y-2 rounded border border-[#323640] bg-[#1b1d22] p-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sky-300">۵. کانال لاینر نوری و آب‌بند</span>
          <label className="flex items-center gap-1 text-[10px]">
            <input
              type="checkbox"
              data-testid="trim-liner-enabled-checkbox"
              checked={liner.enabled}
              onChange={e =>
                patchSpec(cur => ({
                  ...cur,
                  linerChannel: { ...liner, enabled: e.target.checked },
                }))
              }
              className="accent-[#38bdf8]"
            />
            <span>لاینر LED</span>
          </label>
        </div>

        {liner.enabled && (
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">نوع مقطع شیار:</span>
              <select
                data-testid="trim-liner-section-select"
                value={liner.sectionKind}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    linerChannel: {
                      ...liner,
                      sectionKind: e.target.value as 'STRAIGHT' | 'FLANGED_FLUSH' | 'ANGLED_45',
                    },
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="STRAIGHT">ساده مستقیم</option>
                <option value="FLANGED_FLUSH">دوپله فلت هم‌سطح</option>
                <option value="ANGLED_45">زاویه‌دار ۴۵°</option>
              </select>
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">عمق شیار (mm):</span>
              <StudioNumberInput
                data-testid="trim-liner-depth-input"
                variant="raw"
                min={0}
                max={30}
                clampOnBlur
                value={liner.depthMm}
                onCommit={v => patchSpec(cur => ({ ...cur, linerChannel: { ...liner, depthMm: v } }))}
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1.5 font-mono text-white"
              />
            </label>
            <label className="flex items-center gap-1 text-[10px]">
              <input
                type="checkbox"
                data-testid="trim-liner-seam-continuous"
                checked={liner.seamContinuous}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    linerChannel: { ...liner, seamContinuous: e.target.checked },
                  }))
                }
                className="accent-[#38bdf8]"
              />
              <span>شیار عبوری در درز</span>
            </label>
            {spec.trimCategory === 'UNDER_LIGHT_COVER' && (
              <label className="space-y-0.5">
                <span className="text-[10px] text-[#9ca3af]">سوراخ خروج سیم:</span>
                <select
                  data-testid="trim-wire-hole-side-select"
                  value={liner.wireExitHole?.enabled ? liner.wireExitHole.side : 'OFF'}
                  onChange={e => {
                    const val = e.target.value;
                    patchSpec(cur => ({
                      ...cur,
                      linerChannel: {
                        ...liner,
                        wireExitHole:
                          val === 'OFF'
                            ? { enabled: false, diameterMm: 10, side: 'RIGHT' }
                            : { enabled: true, diameterMm: 10, side: val as 'LEFT' | 'RIGHT' | 'BOTH' },
                      },
                    }));
                  }}
                  className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
                >
                  <option value="OFF">ندارد</option>
                  <option value="RIGHT">سمت راست</option>
                  <option value="LEFT">سمت چپ</option>
                  <option value="BOTH">هر دو سر</option>
                </select>
              </label>
            )}
          </div>
        )}

        {spec.trimCategory === 'PLINTH' && (
          <label className="flex items-center gap-1.5 text-[10.5px]">
            <input
              type="checkbox"
              data-testid="trim-plinth-waterproof-seal"
              checked={spec.plinthWaterproofSeal}
              onChange={e =>
                patchSpec(cur => ({ ...cur, plinthWaterproofSeal: e.target.checked }))
              }
              className="accent-[#38bdf8]"
            />
            <span>افزودن نوار ژله‌ای آب‌بندی کف پاخور</span>
          </label>
        )}
      </div>

      {/* 6. Coating Mode, Production Method (CNC vs Molder/Planer) & Live Engineering Readout */}
      <div className="space-y-2 rounded border border-[#323640] bg-[#1b1d22] p-2">
        <div className="font-semibold text-[#c4c9d4]">۶. پوشش، خط تولید و هزینه</div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#9ca3af]">روش تولید کارگاه:</span>
            <select
              data-testid="trim-production-method-select"
              value={spec.productionMethod}
              onChange={e =>
                patchSpec(cur => ({
                  ...cur,
                  productionMethod: e.target.value as LinearTrimSpec['productionMethod'],
                  molderCutterCode:
                    e.target.value === 'MOLDER_PLANER' && !cur.molderCutterCode
                      ? 'MLD_CROWN_3STEP'
                      : cur.molderCutterCode,
                }))
              }
              className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
            >
              <option value="CNC_SHEET">تولید از ورق + CNC</option>
              <option value="MOLDER_PLANER">خط مولدر و گندگی</option>
            </select>
          </label>

          {spec.productionMethod === 'MOLDER_PLANER' && (
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">جنس شاخه خام:</span>
              <select
                data-testid="trim-molder-stock-select"
                value={spec.molderStockKind}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    molderStockKind: e.target.value as 'SOLID_WOOD' | 'SHEET_STRIP',
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                <option value="SOLID_WOOD">چوب طبیعی / الوار (گندگی)</option>
                <option value="SHEET_STRIP">نوار برش‌خورده از ورق MDF</option>
              </select>
            </label>
          )}

          {spec.productionMethod === 'MOLDER_PLANER' && (
            <label className="col-span-2 space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">کله‌فرز / تیغه مولدر:</span>
              <select
                data-testid="trim-molder-cutter-select"
                value={spec.molderCutterCode ?? 'MLD_CROWN_3STEP'}
                onChange={e =>
                  patchSpec(cur => ({
                    ...cur,
                    molderCutterCode: e.target.value,
                  }))
                }
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
              >
                {Object.values(MOLDER_CUTTERHEAD_CATALOG).map(bit => (
                  <option key={bit.code} value={bit.code}>
                    {bit.labelFa} ({bit.code})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="space-y-0.5">
            <span className="text-[10px] text-[#9ca3af]">نوع پوشش:</span>
            <select
              data-testid="trim-coating-mode-select"
              value={spec.coatingMode}
              onChange={e =>
                patchSpec(cur => ({
                  ...cur,
                  coatingMode: e.target.value as LinearTrimSpec['coatingMode'],
                }))
              }
              className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1 text-[10px] text-white"
            >
              <option value="POLYURETHANE">رنگ پلی‌اورتان / انزو</option>
              <option value="PVC_MEMBRANE">وکیوم ممبران (PVC)</option>
              <option value="RAW">روکش کارخانه‌ای / خام</option>
              <option value="NATURAL_VENEER">روکش چوب طبیعی</option>
            </select>
          </label>

          {(spec.coatingMode === 'RAW' || spec.coatingMode === 'NATURAL_VENEER') && (
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">نوار لبه (mm):</span>
              <StudioNumberInput
                data-testid="trim-edgeband-input"
                variant="raw"
                min={0}
                max={3}
                clampOnBlur
                value={spec.edgeBandThicknessMm}
                onCommit={v => patchSpec(cur => ({ ...cur, edgeBandThicknessMm: v }))}
                className="h-6 w-full rounded border border-[#3a3d45] bg-[#14161a] px-1.5 font-mono text-white"
              />
            </label>
          )}
        </div>

        {solvedTrim && (() => {
          const costSummary = computeLinearTrimCostSummary(solvedTrim);
          return (
            <div data-testid="trim-inspector-summary-card" className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1 rounded border border-[#2a2d34] bg-[#14161a] p-1.5 text-center font-mono text-[10px]">
                <div>
                  <div className="text-[#9ca3af]">شاخه</div>
                  <div className="text-white">{solvedTrim.summary.stickCount}</div>
                </div>
                <div>
                  <div className="text-[#9ca3af]">مساحت</div>
                  <div className="text-emerald-300">{solvedTrim.summary.totalRawSheetAreaSqM} m²</div>
                </div>
                <div>
                  <div className="text-[#9ca3af]">گوشت باقیمانده</div>
                  <div className="text-sky-300">{solvedTrim.summary.remainingWebMm} mm</div>
                </div>
              </div>
              <div
                data-testid="trim-inspector-cost-card"
                className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-emerald-500/30 bg-emerald-950/15 px-2 py-1 text-[10px]"
              >
                <span className="text-[#d1d5db]">
                  قیمت هر متر طول:{' '}
                  <strong className="font-mono text-emerald-300">
                    {costSummary.suggestedSalePricePerLinearMeter.toLocaleString('fa-IR')}
                  </strong>{' '}
                  ریال
                </span>
                <span className="font-mono text-amber-300">
                  جمع کل: {costSummary.suggestedTotalSalePrice.toLocaleString('fa-IR')} ریال
                </span>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
