'use client';

import React, { useMemo, useState } from 'react';
import {
  Undo2,
  Redo2,
  Ruler,
  ShieldCheck,
  Palette,
  Layers,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import type {
  FaceCanvas,
  OptionValue,
  StudioFlatPanelSpec,
  VerificationStatus,
  WorkshopStandards,
} from '@warehouse-os/wood-engine';
import {
  PLUS_CHOOB_DOORS,
  PLUS_CHOOB_SERIES_META,
  type PlusChoobDoorEntry,
} from '@/lib/plus-choob-catalog';
import { ALL_STANDARD_COLORS, findStandardColor } from '@/lib/ral-colors';
import { faToEn, type StudioDisplayUnit } from './shorthand-parser';
import { CAD_THEME } from './cad-theme';
import { buildFaceCanvasForPlusChoobModel } from './catalog-model-canvas';
import { useStudioStore, type StudioStoreState } from './studio-store';
import { StudioNumberInput } from './StudioNumberInput';

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface ProjectDefaultsBarProps {
  autosaveStatus?: AutosaveStatus;
  storeHook?: typeof useStudioStore;
}

const SHEET_THICKNESS_OPTIONS = [8, 16, 18, 22, 25, 32] as const;

const MATERIAL_PRESETS = [
  { id: 'MAT-MDF-16-RAW', type: 'MDF_RAW', labelFa: 'ام‌دی‌اف خام استاندارد' },
  { id: 'MAT-MDF-16-AG', type: 'MDF_MELAMINE', labelFa: 'ام‌دی‌اف ملامینه' },
  { id: 'MAT-MDF-18-HG', type: 'MDF_HIGHGLOSS', labelFa: 'هایگلاس ۱۸ میل' },
  { id: 'MAT-BEND-8', type: 'BENDABLE_MDF', labelFa: 'ام‌دی‌اف انعطاف‌پذیر ۸ میل' },
] as const;

const FINISH_OPTIONS = [
  { value: 'POLYURETHANE', labelFa: 'پلی‌اورتان' },
  { value: 'MEMBRANE', labelFa: 'ممبران / وکیوم' },
  { value: 'VENEER', labelFa: 'روکش چوب' },
  { value: 'HIGHGLOSS', labelFa: 'هایگلاس' },
  { value: 'RAW', labelFa: 'خام' },
] as const;

const POPULAR_COLORS = ALL_STANDARD_COLORS.filter(c => c.isPopularCabinet).slice(0, 24);

function resolveOptionScalar(opt: OptionValue<unknown> | undefined): unknown {
  if (!opt) return undefined;
  if (opt.state === 'VALUE') return opt.value;
  if (opt.state === 'EXPLICIT_ZERO') return 0;
  return undefined;
}

export function deriveWorkshopVerificationStatus(
  standards: WorkshopStandards | undefined,
): VerificationStatus {
  const entries = Object.values(standards?.calibration?.standards ?? {});
  if (entries.length === 0) return 'DEFAULT';
  if (entries.every(e => e?.status === 'MATERIAL_VERIFIED')) return 'MATERIAL_VERIFIED';
  if (entries.some(e => e?.status === 'WORKSHOP_VERIFIED' || e?.status === 'MATERIAL_VERIFIED')) {
    return 'WORKSHOP_VERIFIED';
  }
  return 'DEFAULT';
}

const VERIFICATION_BADGE_META: Record<
  VerificationStatus,
  { labelFa: string; className: string; next: VerificationStatus }
> = {
  DEFAULT: {
    labelFa: 'پیش‌فرض کارخانه (DEFAULT)',
    className: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    next: 'WORKSHOP_VERIFIED',
  },
  WORKSHOP_VERIFIED: {
    labelFa: 'تأیید کارگاهی (WORKSHOP_VERIFIED)',
    className: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
    next: 'MATERIAL_VERIFIED',
  },
  MATERIAL_VERIFIED: {
    labelFa: 'تأیید متریال با کولیس (MATERIAL_VERIFIED)',
    className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    next: 'DEFAULT',
  },
};

function mapCatalogFinishToOption(finish: string | undefined): string {
  if (!finish) return 'POLYURETHANE';
  const upper = finish.toUpperCase();
  if (upper.includes('MEMBRANE') || upper.includes('PVC')) return 'MEMBRANE';
  if (upper.includes('VENEER')) return 'VENEER';
  if (upper.includes('HIGHGLOSS')) return 'HIGHGLOSS';
  if (upper.includes('RAW')) return 'RAW';
  return 'POLYURETHANE';
}

export function ProjectDefaultsBar({
  autosaveStatus = 'idle',
  storeHook = useStudioStore,
}: ProjectDefaultsBarProps) {
  const state = storeHook();
  const {
    draft,
    compiledPlan,
    displayUnit,
    setDisplayUnit,
    updateProjectDefaults,
    updateWorkshopStandards,
    runBatchCommand,
    activeRowId,
    undo,
    redo,
    canUndo,
    canRedo,
    undoStack,
  } = state;

  const [colorQuery, setColorQuery] = useState('');
  const [showColorMenu, setShowColorMenu] = useState(false);

  const projectDefaults = draft.projectDefaults ?? {};
  const defaultsOptions = projectDefaults.options ?? {};

  const currentModelCode = String(
    resolveOptionScalar(defaultsOptions['facade.doorModelCode']) ?? '',
  );
  const currentFinish = String(
    resolveOptionScalar(defaultsOptions['finish.coating']) ?? 'POLYURETHANE',
  );
  const currentRalColor = String(resolveOptionScalar(defaultsOptions['finish.ralColor']) ?? '');
  const doubleSidedVal = resolveOptionScalar(defaultsOptions['finish.doubleSided']);
  const isDoubleSided =
    doubleSidedVal === true || doubleSidedVal === 'same_color' || doubleSidedVal === 'veneer_both';
  const currentBackRalColor = String(
    resolveOptionScalar(defaultsOptions['finish.backRalColor']) ?? '',
  );

  const pickAllowanceOpt = (
    optKey: 'allowance.pressOversizePerSideMm' | 'allowance.cncTrimOversizePerSideMm',
    topLevelOpt: OptionValue<number> | undefined,
  ): OptionValue<unknown> | undefined => {
    const fromMap = defaultsOptions[optKey];
    if (fromMap && fromMap.state !== 'INHERITED') return fromMap;
    return topLevelOpt;
  };

  const currentPressOversize =
    resolveOptionScalar(
      pickAllowanceOpt('allowance.pressOversizePerSideMm', projectDefaults.pressOversizePerSideMm),
    ) ?? compiledPlan.workshopStandards.pressOversizePerSideMm;
  const currentCncTrimOversize =
    resolveOptionScalar(
      pickAllowanceOpt(
        'allowance.cncTrimOversizePerSideMm',
        projectDefaults.cncTrimOversizePerSideMm,
      ),
    ) ?? compiledPlan.workshopStandards.cncTrimOversizePerSideMm;

  const verificationStatus = deriveWorkshopVerificationStatus(compiledPlan.workshopStandards);
  const verificationMeta = VERIFICATION_BADGE_META[verificationStatus];

  const colorSuggestions = useMemo(() => {
    const q = faToEn(colorQuery).trim().toLowerCase();
    if (!q) return POPULAR_COLORS;
    return ALL_STANDARD_COLORS.filter(
      c =>
        c.ralCode.toLowerCase().includes(q) ||
        c.number.toLowerCase().includes(q) ||
        c.nameFa.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q),
    ).slice(0, 20);
  }, [colorQuery]);

  const frontColorEntry = findStandardColor(currentRalColor);
  const backColorEntry = findStandardColor(currentBackRalColor);

  const setDefaultOption = (key: string, value: unknown) => {
    updateProjectDefaults({
      options: {
        ...defaultsOptions,
        [key]: { state: 'VALUE', value },
      },
    });
  };

  const handleSelectCatalogModel = (code: string) => {
    if (!code) {
      updateProjectDefaults({
        options: {
          ...defaultsOptions,
          'facade.doorModelCode': { state: 'INHERITED' },
        },
      });
      return;
    }
    const plusMatch: PlusChoobDoorEntry | undefined = PLUS_CHOOB_DOORS.find(d => d.code === code);
    const nextOptions: Record<string, OptionValue<unknown>> = {
      ...defaultsOptions,
      'facade.doorModelCode': { state: 'VALUE', value: code },
    };
    let nextThickness = projectDefaults.thicknessMm;
    if (plusMatch) {
      nextOptions['finish.coating'] = {
        state: 'VALUE',
        value: mapCatalogFinishToOption(plusMatch.defaultFinish),
      };
      if (plusMatch.thicknessesMm.length > 0 && !projectDefaults.thicknessMm) {
        nextThickness = plusMatch.thicknessesMm[0];
      }
    }

    runBatchCommand(`انتخاب مدل کاتالوگ ${code}`, prevDraft => {
      const nextDefaults = {
        ...prevDraft.projectDefaults,
        ...(nextThickness ? { thicknessMm: nextThickness } : {}),
        options: {
          ...(prevDraft.projectDefaults?.options ?? {}),
          ...nextOptions,
        },
      };

      const nextRows = plusMatch
        ? prevDraft.rows.map(r => {
            if (r.kind !== 'FLAT_PANEL') return r;
            const sp = r.spec as StudioFlatPanelSpec;
            const existingCanvas = sp.canvas as FaceCanvas | undefined;
            const isCatalogGenerated = Boolean(
              existingCanvas?.zones?.[0]?.id?.startsWith('catalog-'),
            );
            const isActiveTarget = r.studioRowId === activeRowId;
            if (!existingCanvas || isActiveTarget || isCatalogGenerated) {
              const rowThick =
                typeof sp.thicknessMm === 'number' && sp.thicknessMm > 0
                  ? sp.thicknessMm
                  : (nextThickness ?? 18);
              const nextCanvas = buildFaceCanvasForPlusChoobModel(plusMatch, {
                faceId: existingCanvas?.faceId ?? 'face-0',
                thicknessMm: rowThick,
                panelWidthMm: sp.widthMm,
                panelHeightMm: sp.heightMm,
              });
              return {
                ...r,
                spec: {
                  ...r.spec,
                  canvas: nextCanvas,
                },
              };
            }
            return r;
          })
        : prevDraft.rows;

      return {
        ...prevDraft,
        projectDefaults: nextDefaults,
        rows: nextRows,
      };
    });
  };

  const handleAllowanceCommit = (
    field: 'pressOversizePerSideMm' | 'cncTrimOversizePerSideMm',
    num: number,
  ) => {
    const optionKey =
      field === 'pressOversizePerSideMm'
        ? 'allowance.pressOversizePerSideMm'
        : 'allowance.cncTrimOversizePerSideMm';
    const nextVal: OptionValue<number> =
      num === 0
        ? { state: 'EXPLICIT_ZERO' }
        : { state: 'VALUE', value: Math.round(num * 100) / 100 };
    updateProjectDefaults({
      [field]: nextVal,
      options: {
        ...defaultsOptions,
        [optionKey]: nextVal,
      },
    });
  };

  const handleAllowanceClear = (
    field: 'pressOversizePerSideMm' | 'cncTrimOversizePerSideMm',
  ) => {
    const optionKey =
      field === 'pressOversizePerSideMm'
        ? 'allowance.pressOversizePerSideMm'
        : 'allowance.cncTrimOversizePerSideMm';
    const nextVal: OptionValue<number> = { state: 'INHERITED' };
    updateProjectDefaults({
      [field]: nextVal,
      options: {
        ...defaultsOptions,
        [optionKey]: nextVal,
      },
    });
  };

  const handleCycleVerificationStatus = () => {
    const nextStatus = verificationMeta.next;
    const prevStandards = compiledPlan.workshopStandards;
    const keys = Object.keys(prevStandards.calibration?.standards ?? {});
    const targetKeys =
      keys.length > 0
        ? keys
        : ['cncBedLimits', 'sheetLimits', 'materialLimits', 'slotClearanceMm', 'kerfRemainingSkinMm'];
    const nextMap: Record<string, { status: VerificationStatus }> = {};
    for (const k of targetKeys) {
      nextMap[k] = { status: nextStatus };
    }
    updateWorkshopStandards({
      calibration: {
        standards: nextMap as NonNullable<WorkshopStandards['calibration']>['standards'],
      },
    });
  };

  return (
    <header
      dir="rtl"
      data-testid="project-defaults-bar"
      className={`flex flex-wrap items-center justify-between gap-1.5 border-b px-2.5 py-1.5 text-[11px] ${CAD_THEME.optionBarBg}`}
    >
      {/* Left-to-Right RTL Primary Project Defaults (Photoshop-style Option Bar) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Catalog Model Picker */}
        <label className="flex h-7 items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2">
          <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          <span className="text-[10.5px] text-[#c4c9d4]">مدل:</span>
          <select
            aria-label="مدل کاتالوگ"
            value={currentModelCode}
            onChange={e => handleSelectCatalogModel(e.target.value)}
            className="max-w-[165px] bg-transparent text-[11px] font-medium text-[#f3f4f6] focus:outline-none"
          >
            <option value="" className="bg-[#24262b] text-[#f3f4f6]">
              طرح آزاد (سفارشی)
            </option>
            {PLUS_CHOOB_SERIES_META.map(series => (
              <optgroup
                key={series.id}
                label={`پلاس‌چوب — ${series.labelFa}`}
                className="bg-[#24262b] text-[#f3f4f6]"
              >
                {PLUS_CHOOB_DOORS.filter(d => d.series === series.id).map(door => (
                  <option key={door.code} value={door.code} className="bg-[#24262b] text-[#f3f4f6]">
                    {door.code} — {door.titleFa}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        {/* Sheet / Material & Thickness */}
        <div className="flex h-7 items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2">
          <Layers className="h-3.5 w-3.5 text-[#38bdf8]" />
          <select
            aria-label="متریال ورق"
            value={projectDefaults.materialId ?? 'MAT-MDF-16-RAW'}
            onChange={e => {
              const preset = MATERIAL_PRESETS.find(m => m.id === e.target.value);
              updateProjectDefaults({
                materialId: e.target.value,
                ...(preset ? { materialType: preset.type } : {}),
              });
            }}
            className="bg-transparent text-[11px] text-[#f3f4f6] focus:outline-none"
          >
            {MATERIAL_PRESETS.map(mat => (
              <option key={mat.id} value={mat.id} className="bg-[#24262b] text-[#f3f4f6]">
                {mat.labelFa}
              </option>
            ))}
          </select>
          <span className="text-[#454a54]">|</span>
          <select
            aria-label="ضخامت پیش‌فرض"
            value={projectDefaults.thicknessMm ?? 16}
            onChange={e => updateProjectDefaults({ thicknessMm: Number(e.target.value) })}
            className="bg-transparent font-mono text-[11px] text-[#7dd3fc] focus:outline-none"
          >
            {SHEET_THICKNESS_OPTIONS.map(t => (
              <option key={t} value={t} className="bg-[#24262b] text-[#f3f4f6]">
                {t}mm
              </option>
            ))}
          </select>
        </div>

        {/* Finish Selector */}
        <label className="flex h-7 items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2">
          <span className="text-[10.5px] text-[#c4c9d4]">پوشش:</span>
          <select
            aria-label="نوع پوشش پیش‌فرض"
            value={currentFinish}
            onChange={e => setDefaultOption('finish.coating', e.target.value)}
            className="bg-transparent text-[11px] text-[#f3f4f6] focus:outline-none"
          >
            {FINISH_OPTIONS.map(f => (
              <option key={f.value} value={f.value} className="bg-[#24262b] text-[#f3f4f6]">
                {f.labelFa}
              </option>
            ))}
          </select>
        </label>

        {/* RAL Single / Double-Sided Color Selector */}
        <div className="relative flex h-7 items-center gap-1.5 rounded border border-[#454a54] bg-[#1c1e22] px-2">
          <Palette className="h-3.5 w-3.5 text-rose-300" />
          <button
            type="button"
            onClick={() => setShowColorMenu(v => !v)}
            aria-label="انتخاب کد رنگ RAL"
            className="flex items-center gap-1.5 text-[11px] text-[#f3f4f6]"
          >
            <span
              className="inline-block h-3 w-3 rounded-full border border-white/40"
              style={{ backgroundColor: frontColorEntry?.hex ?? '#64748b' }}
            />
            <span className="font-mono">{currentRalColor || 'RAL رنگ'}</span>
          </button>

          <label className="flex cursor-pointer items-center gap-1 border-r border-[#3d414a] pr-1.5 text-[10.5px] text-[#d1d5db]">
            <input
              type="checkbox"
              aria-label="رنگ دورو"
              checked={isDoubleSided}
              onChange={e =>
                setDefaultOption('finish.doubleSided', e.target.checked ? 'same_color' : 'none')
              }
              className="accent-[#38bdf8]"
            />
            <span>دورو</span>
          </label>

          {isDoubleSided && (
            <select
              aria-label="رنگ پشت درب"
              value={currentBackRalColor}
              onChange={e => setDefaultOption('finish.backRalColor', e.target.value)}
              className="max-w-[105px] rounded border border-[#454a54] bg-[#24262b] px-1 py-0.5 font-mono text-[10.5px] text-[#f3f4f6]"
            >
              <option value="">پشت هم‌رنگ</option>
              {POPULAR_COLORS.map(c => (
                <option key={`back-${c.ralCode}`} value={c.ralCode}>
                  {c.ralCode} ({c.nameFa})
                </option>
              ))}
            </select>
          )}
          {isDoubleSided && backColorEntry && (
            <span
              className="inline-block h-3 w-3 rounded-full border border-white/40"
              title={`پشت: ${backColorEntry.ralCode}`}
              style={{ backgroundColor: backColorEntry.hex }}
            />
          )}

          {showColorMenu && (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-64 rounded-lg border border-[#454a54] bg-[#24262b] p-2 shadow-2xl">
              <input
                type="text"
                value={colorQuery}
                onChange={e => setColorQuery(e.target.value)}
                placeholder="جستجو RAL 9010 یا سفید..."
                className="mb-2 w-full rounded border border-[#454a54] bg-[#1c1e22] px-2 py-1 text-xs text-[#f3f4f6] focus:border-[#38bdf8] focus:outline-none"
              />
              <div className="max-h-48 space-y-0.5 overflow-y-auto">
                {colorSuggestions.map(color => (
                  <button
                    key={color.ralCode}
                    type="button"
                    onClick={() => {
                      setDefaultOption('finish.ralColor', color.ralCode);
                      setShowColorMenu(false);
                    }}
                    className="flex w-full items-center justify-between rounded px-2 py-1 text-right text-xs text-[#f3f4f6] hover:bg-[#343841]"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="inline-block h-3.5 w-3.5 rounded-full border border-white/30"
                        style={{ backgroundColor: color.hex }}
                      />
                      <span>{color.nameFa}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#9ca3af]">{color.ralCode}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Separated Press Oversize & CNC Trim Oversize */}
        <div className="flex h-7 items-center gap-1.5 rounded border border-[#454a54] bg-[#1c1e22] px-2">
          <label className="flex items-center gap-1" title="اضافه‌گیری پرس هر طرف (mm)">
            <span className="text-[10.5px] text-[#c4c9d4]">اورسایز پرس:</span>
            <StudioNumberInput
              variant="raw"
              min={0}
              clearResetsToValue
              aria-label="اورسایز پرس هر طرف"
              value={Number(currentPressOversize ?? 10)}
              onCommit={num => handleAllowanceCommit('pressOversizePerSideMm', num)}
              onClear={() => handleAllowanceClear('pressOversizePerSideMm')}
              className="w-10 rounded border border-[#454a54] bg-[#2a2d34] px-1 py-0.5 text-center font-mono text-[11px] text-amber-300 focus:border-[#38bdf8] focus:outline-none"
            />
          </label>
          <span className="text-[#454a54]">+</span>
          <label className="flex items-center gap-1" title="اضافه‌گیری پرس/دوربری CNC هر طرف (mm)">
            <span className="text-[10.5px] text-[#c4c9d4]">دوربری CNC:</span>
            <StudioNumberInput
              variant="raw"
              min={0}
              clearResetsToValue
              aria-label="اورسایز دوربری CNC هر طرف"
              value={Number(currentCncTrimOversize ?? 0)}
              onCommit={num => handleAllowanceCommit('cncTrimOversizePerSideMm', num)}
              onClear={() => handleAllowanceClear('cncTrimOversizePerSideMm')}
              className="w-10 rounded border border-[#454a54] bg-[#2a2d34] px-1 py-0.5 text-center font-mono text-[11px] text-emerald-300 focus:border-[#38bdf8] focus:outline-none"
            />
          </label>
          <span className="text-[10px] text-[#9ca3af]">mm/طرف</span>
        </div>
      </div>

      {/* Right Utility Controls: Workshop Verification, mm/cm Toggle, Undo/Redo, Autosave */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleCycleVerificationStatus}
          data-testid="workshop-verification-badge"
          title="وضعیت کالیبراسیون و تأیید استاندارد کارگاه (برای تغییر وضعیت کلیک کنید)"
          className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[10.5px] font-medium transition hover:brightness-110 ${verificationMeta.className}`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{verificationMeta.labelFa}</span>
        </button>

        {/* Always-visible mm / cm toggle */}
        <div
          role="group"
          aria-label="واحد اندازه‌گیری"
          className="inline-flex h-7 overflow-hidden rounded border border-[#454a54] bg-[#1c1e22]"
        >
          <Ruler className="my-auto mr-1.5 h-3.5 w-3.5 text-[#9ca3af]" />
          {(['mm', 'cm'] as const satisfies readonly StudioDisplayUnit[]).map(u => (
            <button
              key={u}
              type="button"
              aria-pressed={displayUnit === u}
              onClick={() => setDisplayUnit(u)}
              className={`px-2 font-mono text-[11px] font-semibold transition ${
                displayUnit === u
                  ? 'bg-[#0284c7] text-white'
                  : 'text-[#c4c9d4] hover:bg-[#343841] hover:text-white'
              }`}
            >
              {u}
            </button>
          ))}
        </div>

        {/* 50-step Undo / Redo */}
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            aria-label="بازگشت (Undo)"
            title={`بازگشت (${undoStack.length}/50)`}
            disabled={!canUndo()}
            onClick={() => undo()}
            className="inline-flex h-7 items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2 text-[#f3f4f6] hover:bg-[#343841] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">بازگشت</span>
          </button>
          <button
            type="button"
            aria-label="تکرار (Redo)"
            disabled={!canRedo()}
            onClick={() => redo()}
            className="inline-flex h-7 items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2 text-[#f3f4f6] hover:bg-[#343841] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Autosave status */}
        <div
          data-testid="autosave-indicator"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px]"
        >
          {autosaveStatus === 'saving' && (
            <span className="inline-flex items-center gap-1 text-[#7dd3fc]">
              <Loader2 className="h-3 w-3 animate-spin" />
              در حال ذخیره...
            </span>
          )}
          {autosaveStatus === 'saved' && (
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <CheckCircle2 className="h-3 w-3" />
              ذخیره شد
            </span>
          )}
          {autosaveStatus === 'error' && (
            <span className="inline-flex items-center gap-1 text-rose-400">
              <AlertTriangle className="h-3 w-3" />
              خطای ذخیره
            </span>
          )}
          {autosaveStatus === 'idle' && (
            <span className="text-[#9ca3af]">آماده</span>
          )}
        </div>
      </div>
    </header>
  );
}
