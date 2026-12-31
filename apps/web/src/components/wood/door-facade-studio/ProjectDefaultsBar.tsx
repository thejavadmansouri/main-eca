'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Undo2,
  Redo2,
  Ruler,
  ShieldCheck,
  Palette,
  Paintbrush,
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
import { CadTip } from './StudioTooltip';
import { MaterialPicker } from './MaterialPicker';
import { WorkshopSettingsDrawer } from './WorkshopSettingsDrawer';

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface ProjectDefaultsBarProps {
  autosaveStatus?: AutosaveStatus;
  storeHook?: typeof useStudioStore;
  onOpenSettings?: (tab: 'workshop' | 'project') => void;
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
  onOpenSettings,
}: ProjectDefaultsBarProps) {
  const [internalSettingsOpen, setInternalSettingsOpen] = useState(false);
  const [internalSettingsTab, setInternalSettingsTab] = useState<'workshop' | 'project'>('workshop');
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
  const [highlightedColorIdx, setHighlightedColorIdx] = useState(0);
  const colorGridNavActiveRef = useRef(false);
  const colorTriggerRef = useRef<HTMLButtonElement | null>(null);
  const colorDropdownRef = useRef<HTMLDivElement | null>(null);
  const [colorMenuCoords, setColorMenuCoords] = useState<{ top: number; right: number }>({
    top: 64,
    right: 16,
  });

  const updateColorMenuCoords = useCallback(() => {
    const el = colorTriggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = el.getBoundingClientRect();
    const w = 240;
    const h = 230;
    let top = rect.bottom > 0 ? rect.bottom + 4 : 64;
    if (rect.bottom + h + 8 > vh && rect.top > h + 8) {
      top = Math.max(8, rect.top - h - 4);
    }
    const rawRight = rect.right > 0 ? vw - rect.right : 16;
    const right = Math.max(8, Math.min(vw - w - 8, rawRight));
    setColorMenuCoords({ top: Math.round(top), right: Math.round(right) });
  }, []);

  useEffect(() => {
    if (!showColorMenu) return;
    updateColorMenuCoords();
    const onPointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (colorTriggerRef.current?.contains(target) || colorDropdownRef.current?.contains(target)) {
        return;
      }
      setShowColorMenu(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setShowColorMenu(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateColorMenuCoords);
    window.addEventListener('scroll', updateColorMenuCoords, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateColorMenuCoords);
      window.removeEventListener('scroll', updateColorMenuCoords, true);
    };
  }, [showColorMenu, updateColorMenuCoords]);

  const projectDefaults = draft.projectDefaults ?? {};
  const defaultsOptions = projectDefaults.options ?? {};

  const currentModelCode = String(
    resolveOptionScalar(defaultsOptions['facade.doorModelCode']) ?? '',
  );
  const currentFinish = String(
    resolveOptionScalar(defaultsOptions['finish.coating']) ?? 'POLYURETHANE',
  );
  const currentGrain = String(
    resolveOptionScalar(defaultsOptions['grain.direction']) ?? 'LENGTHWISE',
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

  const handleOpenCalibrationSettings = () => {
    if (onOpenSettings) {
      onOpenSettings('workshop');
    } else {
      setInternalSettingsTab('workshop');
      setInternalSettingsOpen(true);
    }
  };

  const colorMenuNode = showColorMenu ? (
    <div
      ref={colorDropdownRef}
      dir="rtl"
      data-testid="ral-color-dropdown"
      style={{ top: `${colorMenuCoords.top}px`, right: `${colorMenuCoords.right}px` }}
      onKeyDown={e => {
        const len = colorSuggestions.length;
        if (len === 0) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          colorGridNavActiveRef.current = true;
          setHighlightedColorIdx(prev => (prev + 3) % len);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          colorGridNavActiveRef.current = true;
          setHighlightedColorIdx(prev => (prev - 3 + len) % len);
        } else if (
          (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
          (!(e.target instanceof HTMLInputElement) ||
            colorQuery.trim() === '' ||
            colorGridNavActiveRef.current)
        ) {
          e.preventDefault();
          colorGridNavActiveRef.current = true;
          setHighlightedColorIdx(prev => (prev + (e.key === 'ArrowLeft' ? 1 : -1) + len) % len);
        } else if (e.key === 'Enter') {
          const picked = colorSuggestions[highlightedColorIdx];
          if (picked) {
            e.preventDefault();
            setDefaultOption('finish.ralColor', picked.ralCode);
            setShowColorMenu(false);
          }
        }
      }}
      className="fixed z-[140] w-64 rounded-[2px] border border-[#4a4d55] bg-[#25262a] p-1.5 shadow-2xl"
    >
      <input
        type="text"
        autoFocus
        value={colorQuery}
        onChange={e => {
          colorGridNavActiveRef.current = false;
          setColorQuery(e.target.value);
          setHighlightedColorIdx(0);
        }}
        placeholder="جستجو RAL 9010 یا سفید..."
        className="mb-1.5 h-6 w-full rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-2 text-[9.5px] text-[#e8e9ec] focus:border-[#2f7fe0] focus:outline-none"
      />
      <div className="grid max-h-52 grid-cols-3 gap-1 overflow-y-auto">
        {colorSuggestions.map((color, idx) => (
          <button
            key={color.ralCode}
            type="button"
            title={`${color.ralCode} — ${color.nameFa}`}
            onMouseEnter={() => setHighlightedColorIdx(idx)}
            onClick={() => {
              setDefaultOption('finish.ralColor', color.ralCode);
              setShowColorMenu(false);
            }}
            className={`flex flex-col items-center gap-0.5 rounded-[2px] border p-1 text-center text-[9px] transition-colors ${
              idx === highlightedColorIdx
                ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                : currentRalColor === color.ralCode
                  ? 'border-[#5bb872] bg-[#28292d] text-white'
                  : 'border-[#33363e] bg-[#1d1e21] text-[#e8e9ec] hover:border-[#4a4d55]'
            }`}
          >
            <span
              className="h-3.5 w-full rounded-[1px] border border-white/25"
              style={{ backgroundColor: color.hex }}
            />
            <span className="w-full truncate font-mono text-[8.5px]">
              {color.ralCode.replace(/^RAL\s*/i, '')}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-1 flex items-center justify-between border-t border-[#33363e] pt-1 text-[8.5px] text-[#8d939e]">
        <span>↑↓←→ حرکت</span>
        <span>Enter انتخاب</span>
      </div>
    </div>
  ) : null;

  return (
    <header
      dir="rtl"
      data-testid="project-defaults-bar"
      role="group"
      aria-label="متریال و تنظیمات ساخت"
      className={`relative z-[45] flex min-h-[28px] flex-wrap items-center justify-between gap-1 border-b px-2 py-0.5 text-[9.5px] ${CAD_THEME.optionBarBg}`}
    >
      {/* Right-to-Left Compact CAD Project Defaults Option Bar */}
      <div className="flex flex-wrap items-center gap-1">
        {/* Catalog Model Picker */}
        <CadTip label="مدل کاتالوگ (طرح پیش‌فرض درب/قاب)">
          <label className="flex h-[22px] items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5">
            <Sparkles className="h-3 w-3 shrink-0 text-[#8a8e99]" />
            <select
              aria-label="مدل کاتالوگ"
              value={currentModelCode}
              onChange={e => handleSelectCatalogModel(e.target.value)}
              className="h-[20px] max-w-[138px] bg-transparent text-[9.5px] font-medium text-[#e8e9ec] focus:outline-none"
            >
              <option value="" className="bg-[#242529] text-[#e8e9ec]">
                طرح آزاد
              </option>
              {PLUS_CHOOB_SERIES_META.map(series => (
                <optgroup
                  key={series.id}
                  label={`پلاس‌چوب — ${series.labelFa}`}
                  className="bg-[#242529] text-[#e8e9ec]"
                >
                  {PLUS_CHOOB_DOORS.filter(d => d.series === series.id).map(door => (
                    <option key={door.code} value={door.code} className="bg-[#242529] text-[#e8e9ec]">
                      {door.code} — {door.titleFa}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </CadTip>

        {/* Sheet / MaterialPicker & Thickness */}
        <div className="flex h-[22px] items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5">
          <CadTip label="جنس و متریال ورق">
            <Layers className="h-3 w-3 shrink-0 text-[#8a8e99]" />
          </CadTip>
          <div className="min-w-[136px]">
            <MaterialPicker
              compact
              data-testid="project-defaults-material-picker"
              label=""
              valueMaterialId={projectDefaults.materialId}
              valueMaterialType={projectDefaults.materialType}
              requiredThicknessMm={projectDefaults.thicknessMm}
              onChange={mat => {
                updateProjectDefaults({
                  materialId: mat.id,
                  materialType: mat.nameFa,
                  thicknessMm: mat.nominalThicknessMm,
                });
              }}
            />
          </div>
          <span className="h-3 w-px bg-[#3c3e45]" aria-hidden />
          <CadTip label="ضخامت پیش‌فرض ورق (mm)">
            <select
              aria-label="ضخامت پیش‌فرض"
              value={projectDefaults.thicknessMm ?? 16}
              onChange={e => updateProjectDefaults({ thicknessMm: Number(e.target.value) })}
              className="h-[20px] bg-transparent font-mono text-[9.5px] text-[#e8e9ec] focus:outline-none"
            >
              {SHEET_THICKNESS_OPTIONS.map(t => (
                <option key={t} value={t} className="bg-[#242529] text-[#e8e9ec]">
                  {t}mm
                </option>
              ))}
            </select>
          </CadTip>
        </div>

        {/* Finish Selector (Icon-first + Tooltip) */}
        <CadTip label="نوع پوشش پیش‌فرض">
          <label className="flex h-[22px] items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5">
            <Paintbrush className="h-3 w-3 shrink-0 text-[#8a8e99]" />
            <select
              aria-label="نوع پوشش پیش‌فرض"
              value={currentFinish}
              onChange={e => setDefaultOption('finish.coating', e.target.value)}
              className="h-[20px] bg-transparent text-[9.5px] text-[#e8e9ec] focus:outline-none"
            >
              {FINISH_OPTIONS.map(f => (
                <option key={f.value} value={f.value} className="bg-[#242529] text-[#e8e9ec]">
                  {f.labelFa}
                </option>
              ))}
            </select>
          </label>
        </CadTip>

        {/* RAL Single / Double-Sided Color Selector */}
        <div className="relative flex h-[22px] items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5">
          <CadTip label="کد رنگ RAL / NCS / NOVA">
            <button
              ref={colorTriggerRef}
              type="button"
              onClick={() => setShowColorMenu(v => !v)}
              aria-label="انتخاب کد رنگ RAL"
              className="flex h-[20px] items-center gap-1 text-[9.5px] text-[#e8e9ec]"
            >
              <Palette className="h-3 w-3 text-[#8a8e99]" />
              <span
                className="inline-block h-2.5 w-2.5 rounded-[1px] border border-white/35"
                style={{ backgroundColor: frontColorEntry?.hex ?? '#64748b' }}
              />
              <span className="font-mono text-[9.5px]">{currentRalColor || 'RAL'}</span>
            </button>
          </CadTip>

          <CadTip label="پوشش رنگ دو طرف (پشت و رو)">
            <label className="flex cursor-pointer items-center gap-1 border-r border-[#3c3e45] pr-1.5 text-[9.5px] text-[#b2b5bd]">
              <input
                type="checkbox"
                aria-label="رنگ دورو"
                checked={isDoubleSided}
                onChange={e => {
                  const checked = e.target.checked;
                  updateProjectDefaults({
                    options: {
                      ...defaultsOptions,
                      'finish.doubleSided': { state: 'VALUE', value: checked ? 'same_color' : 'none' },
                      ...(checked ? {} : { 'finish.backRalColor': { state: 'INHERITED' } }),
                    },
                  });
                }}
                className="h-3 w-3 accent-[#2f7fe0]"
              />
              <span>دورو</span>
            </label>
          </CadTip>

          {isDoubleSided && (
            <select
              aria-label="رنگ پشت درب"
              value={currentBackRalColor}
              onChange={e => setDefaultOption('finish.backRalColor', e.target.value)}
              className="h-[18px] max-w-[90px] rounded-[2px] border border-[#4a4d55] bg-[#28292d] px-1 py-0 font-mono text-[9px] text-[#e8e9ec]"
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
              className="inline-block h-2.5 w-2.5 rounded-[1px] border border-white/35"
              title={`پشت: ${backColorEntry.ralCode}`}
              style={{ backgroundColor: backColorEntry.hex }}
            />
          )}

          {colorMenuNode &&
            (typeof document !== 'undefined' ? createPortal(colorMenuNode, document.body) : colorMenuNode)}
        </div>

        {/* Grain Direction 3-State Monochrome Segmented Switch */}
        <div
          role="group"
          aria-label="جهت رگه پیش‌فرض"
          className="inline-flex h-[22px] items-center overflow-hidden rounded-[2px] border border-[#4a4d55] bg-[#1d1e21]"
        >
          {(
            [
              ['LENGTHWISE', 'طولی', 'رگه عمودی (طولی)'],
              ['WIDTHWISE', 'عرضی', 'رگه افقی (عرضی)'],
              ['NONE', 'آزاد', 'جهت رگه آزاد'],
            ] as const
          ).map(([val, shortLbl, titleFa]) => (
            <CadTip key={val} label={titleFa}>
              <button
                type="button"
                data-testid={`grain-direction-${val.toLowerCase()}`}
                aria-pressed={currentGrain === val}
                onClick={() => setDefaultOption('grain.direction', val)}
                className={`h-[22px] border-l border-[#2e3036] px-1.5 text-[9px] last:border-l-0 ${
                  currentGrain === val
                    ? 'bg-[#114c86] font-semibold text-white'
                    : 'text-[#b2b5bd] hover:bg-[#36383e] hover:text-white'
                }`}
              >
                {shortLbl}
              </button>
            </CadTip>
          ))}
        </div>

        {/* Separated Press Oversize & CNC Trim Oversize */}
        <div className="flex h-[22px] items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5">
          <CadTip label="اضافه‌گیری پرس هر طرف (mm)">
            <label className="flex items-center gap-1">
              <span className="text-[9px] text-[#9a9da6]">پرس:</span>
              <StudioNumberInput
                variant="raw"
                min={0}
                clearResetsToValue
                aria-label="اورسایز پرس هر طرف"
                value={Number(currentPressOversize ?? 10)}
                onCommit={num => handleAllowanceCommit('pressOversizePerSideMm', num)}
                onClear={() => handleAllowanceClear('pressOversizePerSideMm')}
                className="h-4 w-8 rounded-[2px] border border-[#4a4d55] bg-[#28292d] px-0.5 text-center font-mono text-[9.5px] text-[#e8e9ec] focus:border-[#2f7fe0] focus:outline-none"
              />
            </label>
          </CadTip>
          <span className="text-[9px] text-[#4a4d55]">+</span>
          <CadTip label="اضافه‌گیری دوربری CNC هر طرف (mm)">
            <label className="flex items-center gap-1">
              <span className="text-[9px] text-[#9a9da6]">CNC:</span>
              <StudioNumberInput
                variant="raw"
                min={0}
                clearResetsToValue
                aria-label="اورسایز دوربری CNC هر طرف"
                value={Number(currentCncTrimOversize ?? 0)}
                onCommit={num => handleAllowanceCommit('cncTrimOversizePerSideMm', num)}
                onClear={() => handleAllowanceClear('cncTrimOversizePerSideMm')}
                className="h-4 w-8 rounded-[2px] border border-[#4a4d55] bg-[#28292d] px-0.5 text-center font-mono text-[9.5px] text-[#e8e9ec] focus:border-[#2f7fe0] focus:outline-none"
              />
            </label>
          </CadTip>
          <span className="text-[8.5px] text-[#7d818b]">mm</span>
        </div>
      </div>

      {/* Left Utility Controls: Workshop Verification, mm/cm Toggle, Undo/Redo, Autosave */}
      <div className="flex flex-wrap items-center gap-1">
        <CadTip label={`${verificationMeta.labelFa} — کلیک برای تنظیمات کارگاه`}>
          <button
            type="button"
            onClick={handleOpenCalibrationSettings}
            data-testid="workshop-verification-badge"
            className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] px-1.5 text-[9px] font-medium text-[#b2b5bd] transition hover:bg-[#36383e] hover:text-white"
          >
            <ShieldCheck className="h-3 w-3 text-[#5ca7f8]" />
            <span className="sr-only">{verificationMeta.labelFa}</span>
            <span aria-hidden>کارگاه</span>
          </button>
        </CadTip>

        {/* Always-visible mm / cm toggle */}
        <div
          role="group"
          aria-label="واحد اندازه‌گیری"
          className="inline-flex h-[22px] items-center overflow-hidden rounded-[2px] border border-[#4a4d55] bg-[#1d1e21]"
        >
          <Ruler className="mx-1 h-3 w-3 text-[#7d818b]" />
          {(['mm', 'cm'] as const satisfies readonly StudioDisplayUnit[]).map(u => (
            <CadTip key={u} label={`واحد اندازه‌گیری ${u}`}>
              <button
                type="button"
                aria-pressed={displayUnit === u}
                onClick={() => setDisplayUnit(u)}
                className={`h-[22px] px-1.5 font-mono text-[9.5px] font-semibold transition ${
                  displayUnit === u
                    ? 'bg-[#114c86] text-white'
                    : 'text-[#b2b5bd] hover:bg-[#36383e] hover:text-white'
                }`}
              >
                {u}
              </button>
            </CadTip>
          ))}
        </div>

        <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

        {/* 50-step Undo / Redo */}
        {!state.isShapeStudioOpen && <div className="inline-flex items-center gap-0.5">
          <CadTip label={`بازگشت (${undoStack.length}/50)`} shortcut="Ctrl+Z">
            <button
              type="button"
              aria-label="بازگشت (Undo)"
              disabled={!canUndo()}
              onClick={() => undo()}
              className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] text-[#e8e9ec] hover:bg-[#36383e] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 className="h-3 w-3" />
            </button>
          </CadTip>
          <CadTip label="تکرار مرحله بعدی" shortcut="Ctrl+Y">
            <button
              type="button"
              aria-label="تکرار (Redo)"
              disabled={!canRedo()}
              onClick={() => redo()}
              className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border border-[#4a4d55] bg-[#1d1e21] text-[#e8e9ec] hover:bg-[#36383e] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Redo2 className="h-3 w-3" />
            </button>
          </CadTip>
        </div>}

        {/* Autosave status */}
        <CadTip
          label={
            autosaveStatus === 'saving'
              ? 'در حال ذخیره خودکار...'
              : autosaveStatus === 'saved'
                ? 'پروژه ذخیره شد'
                : autosaveStatus === 'error'
                  ? 'خطا در ذخیره خودکار'
                  : 'آماده ذخیره خودکار'
          }
        >
          <div
            data-testid="autosave-indicator"
            className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1.5 text-[9px]"
          >
            {autosaveStatus === 'saving' && (
              <span className="inline-flex items-center gap-1 text-[#5ca7f8]">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>ذخیره...</span>
              </span>
            )}
            {autosaveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1 text-[#5bb872]">
                <CheckCircle2 className="h-3 w-3" />
                <span>ذخیره شد</span>
              </span>
            )}
            {autosaveStatus === 'error' && (
              <span className="inline-flex items-center gap-1 text-[#dc5b5b]">
                <AlertTriangle className="h-3 w-3" />
                <span>خطا</span>
              </span>
            )}
            {autosaveStatus === 'idle' && (
              <span className="inline-flex items-center gap-1 text-[#7d818b]">
                <CheckCircle2 className="h-2.5 w-2.5 text-[#5bb872]/70" />
                <span>آماده</span>
              </span>
            )}
          </div>
        </CadTip>
      </div>
      {!onOpenSettings && internalSettingsOpen && (
        <WorkshopSettingsDrawer
          open={internalSettingsOpen}
          onOpenChange={setInternalSettingsOpen}
          initialTab={internalSettingsTab}
        />
      )}
    </header>
  );
}
