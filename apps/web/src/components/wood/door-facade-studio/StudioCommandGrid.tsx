'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyRowOptionPatch,
  COATING_CHOICES,
  COLUMN_PRESETS,
  computeFitToViewportColumnWidths,
  computeGridColumnAutoFitPx,
  computeGridColumnFloorPx,
  createQuickCountertopRow,
  getGridColSpec,
  getStudioGridClipboard,
  GRID_INLINE_OPTION_BY_ID,
  GRID_INLINE_OPTION_CATALOG,
  isOptionApplicableToRow,
  measureGridTextPx,
  resolveRowOptionTree,
  setStudioGridClipboard,
  useStudioGridClipboard,
  type ColumnPresetId,
  type StudioGridActionDetail,
} from './row-option-helpers';
import { InlineGridOptionCell } from './InlineGridOptionCell';
import { RowExpandedSpecsDrawer } from './RowExpandedSpecsDrawer';
import {
  StudioGridSettingsPopover,
  type GridSettingsTabId,
} from './StudioGridSettingsPopover';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Box,
  ChevronDown,
  ChevronLeft,
  CircleDot,
  ClipboardPaste,
  Coffee,
  Copy,
  CopyPlus,
  CornerDownLeft,
  DoorClosed,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Hexagon,
  Layers,
  LayoutPanelTop,
  Link2,
  Lock,
  Minus,
  Palette,
  Pencil,
  Plus,
  Rows3,
  Ruler,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Square,
  Trash2,
  Unlock,
  Wand2,
  Wrench,
} from 'lucide-react';
import { getSuggestedCabinetColors } from '@/lib/ral-colors';
import {
  buildParametricFurnitureAssembly,
  type CanonicalBomItem,
  type CompiledStudioRow,
  type DfmIssue,
  type DfmStatus,
  type MaterialRole,
  type OptionValue,
  type ParametricAssemblySpec,
  type ParametricFurnitureConfig,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioCurveArchRowSpec,
  type StudioFlatPanelSpec,
  type StudioProjectDefaults,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import {
  convertStudioRowType,
  createRowId,
  detectRowQuickEntryType,
  faToEn,
  formatMmForUnit,
  parseInputToMm,
  parseShorthandRowInput,
  QUICK_ENTRY_TYPE_OPTIONS,
  type QuickEntryPartType,
  type ShorthandEntryMode,
  type StudioDisplayUnit,
} from './shorthand-parser';
import { addBlankAssembly } from './add-blank-assembly';
import {
  applyCopyFaceToAllFacesMacro,
  applyDrawerStackSplitterMacro,
  applyMirrorSplitMacro,
} from './studio-macros';
import { CAD_THEME } from './cad-theme';
import { formatDfmIssueFa } from './dfm-messages-fa';
import { createPresetRow } from './studio-presets';
import { SelectiveCopyPopover } from './selective-copy-popover';
import { SmartPasteDialog } from './smart-paste-dialog';
import { StudioBomTableTab } from './StudioBomTableTab';
import { ColumnDoorRows } from './ColumnDoorRows';
import { ColumnFaceEditor } from './ColumnFaceEditor';
import { StudioColumnStavesTree } from './StudioColumnStavesTree';
import { StudioTemplatePickerDialog } from './StudioTemplatePickerDialog';
import { buildParametricColumnTemplatePayload } from '@/lib/studio-templates-api';
import type {
  WorkshopStandards,
} from '@warehouse-os/wood-engine';
import {
  useStudioStore,
  type SelectiveCopyScope,
  type StudioInspectorTabId,
  type StudioPartRef,
  type StudioStoreState,
} from './studio-store';
import { StudioNumberInput } from './StudioNumberInput';
import { CadTip } from './StudioTooltip';
import { isRowHiddenInScene } from './scene-visibility';

export interface StudioCommandGridProps {
  storeHook?: typeof useStudioStore;
  onInspectDfm?: (rowId: string, issues: DfmIssue[]) => void;
}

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

const DFM_DOT_STYLE: Record<DfmStatus, { dot: string; labelFa: string }> = {
  OK: { dot: 'bg-[#5bb872]', labelFa: 'تأیید مهندسی' },
  WARNING: { dot: 'bg-[#d89b38]', labelFa: 'هشدار مهندسی' },
  BLOCKED: { dot: 'bg-[#dc5b5b]', labelFa: 'خطای ساخت' },
};

const COMPOSITE_SUBKIND_FA: Record<string, string> = {
  FLAT_PANEL: 'پنل تخت',
  COLUMN: 'ستون',
  CURVE_ARCH: 'قوس',
  ACCESSORY: 'اکسسوری',
};

const ROW_KIND_BADGE: Record<StudioRow['kind'], { labelFa: string; cls: string }> = {
  FLAT_PANEL: { labelFa: 'درب / پنل', cls: 'bg-[#28292d] text-[#d9dde4] border-[#3c3e45]' },
  COLUMN: { labelFa: 'ستون چندوجهی', cls: 'bg-[#28292d] text-[#d9dde4] border-[#3c3e45]' },
  CURVE_ARCH: { labelFa: 'قوس / انحنا', cls: 'bg-[#28292d] text-[#d9dde4] border-[#3c3e45]' },
  COMPOSITE_PROJECT: { labelFa: 'پروژه ترکیبی', cls: 'bg-[#28292d] text-[#d9dde4] border-[#3c3e45]' },
  PARAMETRIC_ASSEMBLY: { labelFa: 'ساختار پارامتریک', cls: 'bg-[#28292d] text-[#d9dde4] border-[#3c3e45]' },
  LINEAR_TRIM: { labelFa: 'تاج / پاخور / زیرچراغی', cls: 'bg-[#28292d] text-[#d9dde4] border-[#3c3e45]' },
};

const FINISH_CHOICES = [
  { value: 'POLYURETHANE', labelFa: 'پلی‌اورتان' },
  { value: 'MEMBRANE', labelFa: 'ممبران' },
  { value: 'VENEER', labelFa: 'روکش چوب' },
  { value: 'HIGHGLOSS', labelFa: 'هایگلاس' },
  { value: 'RAW', labelFa: 'خام' },
] as const;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable || target.closest('[contenteditable="true"]')) return true;
  if (
    target.closest(
      '[role="combobox"], [role="listbox"], [role="dialog"], [role="menu"], [data-slot="popover-content"]',
    )
  ) {
    return true;
  }
  return false;
}

function getRowOptionVal(row: StudioRow, key: string): unknown {
  const opt = row.options?.[key];
  if (!opt) return undefined;
  if (opt.state === 'VALUE') return opt.value;
  if (opt.state === 'EXPLICIT_ZERO') return 0;
  return undefined;
}

function formatUniformOptionValue(opt: unknown, inheritedLabel: string): string {
  if (opt === null || opt === undefined) return inheritedLabel;
  if (typeof opt === 'object' && 'state' in opt) {
    const ov = opt as OptionValue<unknown>;
    if (ov.state === 'INHERITED') return inheritedLabel;
    if (ov.state === 'EXPLICIT_ZERO') return '0';
    if (ov.state === 'DISABLED') return 'غیرفعال';
    if (ov.state === 'VALUE') {
      return ov.value === null || ov.value === undefined ? inheritedLabel : String(ov.value);
    }
  }
  return String(opt);
}

function hasRowOverridesVsDefaults(row: StudioRow, defaults: StudioProjectDefaults): boolean {
  const opts = row.options ?? {};
  for (const [k, v] of Object.entries(opts)) {
    if (!v || v.state === 'INHERITED') continue;
    const defVal = defaults.options?.[k];
    if (JSON.stringify(v) !== JSON.stringify(defVal)) return true;
  }
  const sp = row.spec as Record<string, unknown>;
  if (
    typeof sp.thicknessMm === 'number' &&
    typeof defaults.thicknessMm === 'number' &&
    sp.thicknessMm !== defaults.thicknessMm
  ) {
    return true;
  }
  if (
    typeof sp.materialId === 'string' &&
    typeof defaults.materialId === 'string' &&
    sp.materialId !== defaults.materialId
  ) {
    return true;
  }
  if (sp.pressOversizePerSideMm && (sp.pressOversizePerSideMm as OptionValue<unknown>).state !== 'INHERITED') {
    return true;
  }
  if (
    sp.cncTrimOversizePerSideMm &&
    (sp.cncTrimOversizePerSideMm as OptionValue<unknown>).state !== 'INHERITED'
  ) {
    return true;
  }
  return false;
}

function measureCompositeBoundsMm(sp: StudioCompositeProjectSpec): {
  wMm: number;
  hMm: number;
  dMm: number;
} {
  const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
  const subItems = Array.isArray(sp?.subItems) ? sp.subItems : [];
  let maxX = 0;
  let maxY = 0;
  let maxZ = 0;
  for (const sub of subItems) {
    const xMm = Number(sub.transform3D?.xMm ?? 0);
    const yMm = Number(sub.transform3D?.yMm ?? 0);
    const zMm = Number(sub.transform3D?.zMm ?? 0);
    const s = (sub.spec ?? {}) as Record<string, unknown>;
    let subW = 400;
    let subH = 800;
    let subD = 300;
    if (sub.kind === 'PARAMETRIC_ASSEMBLY') {
      const spec = sub.spec as unknown as ParametricAssemblySpec;
      const cfg = spec.furnitureConfig as Partial<ParametricFurnitureConfig> | undefined;
      subW = cfg?.totalLengthMm ?? spec.overallDimsMm?.lengthMm ?? subW;
      subH = cfg?.totalHeightMm ?? spec.overallDimsMm?.heightMm ?? subH;
      subD = cfg?.totalDepthMm ?? spec.overallDimsMm?.depthMm ?? subD;
    } else if (sub.kind === 'FLAT_PANEL') {
      subW = Number(s.widthMm ?? 400);
      subH = Number(s.heightMm ?? 800);
      subD = Number(s.thicknessMm ?? 18);
    } else if (sub.kind === 'ACCESSORY') {
      subW = Number(s.widthMm ?? 400);
      subH = Number(s.heightMm ?? 18);
      subD = Number(s.depthMm ?? 300);
    } else if (sub.kind === 'COLUMN') {
      const cs = (s.columnSpec ?? {}) as Record<string, unknown>;
      const ck = typeof cs.kind === 'string' ? cs.kind : 'REGULAR';
      subH = Number(cs.heightMm ?? 2400);
      if (ck === 'REGULAR') {
        subW = Number(cs.diameterMm ?? 200);
        subD = subW;
      } else if (ck === 'RECT_CHAMFERED' || ck === 'RECT_FILLETED') {
        subW = Number(cs.widthMm ?? 200);
        subD = Number(cs.depthMm ?? 200);
      } else if (Array.isArray(cs.staves) && cs.staves.length > 0) {
        const staves = cs.staves as Array<Record<string, unknown>>;
        subW = staves.reduce((sum, st) => sum + Number(st.widthMm ?? 0), 0) || 200;
        subH = Number(cs.heightMm ?? staves[0]?.heightMm ?? 2400);
        subD = Number(staves[0]?.thicknessMm ?? 18);
      } else {
        subW = 200;
        subD = 200;
      }
    } else if (sub.kind === 'CURVE_ARCH') {
      const ca = (s.curveArchSpec ?? {}) as Record<string, unknown>;
      const arc = (ca.arc ?? {}) as Record<string, unknown>;
      subW = Number(arc.totalPanelLengthMm ?? Number(arc.finishedRadiusMm ?? 300) * 2);
      subH = Number(ca.heightMm ?? 350);
      subD = Number(ca.depthMm ?? 200);
    }
    maxX = Math.max(maxX, Math.abs(xMm) + subW / 2);
    maxY = Math.max(maxY, yMm + subH);
    maxZ = Math.max(maxZ, Math.abs(zMm) + subD / 2);
  }
  const round1 = (v: number) => Math.round((v + Number.EPSILON) * 10) / 10;
  return {
    wMm: maxX > 0 ? round1(Math.max(100, maxX * 2)) : 1200,
    hMm: maxY > 0 ? round1(Math.max(100, maxY)) : 2400,
    dMm: maxZ > 0 ? round1(Math.max(50, maxZ * 2)) : 450,
  };
}

export function readRowDims(row: StudioRow): {
  wMm?: number;
  hMm?: number;
  dMm?: number;
  dim1Label: string;
  dim2Label: string;
  dim3Label: string;
  isDim3Editable: boolean;
  isDependentDim?: boolean;
  dependentFormulaFa?: string;
} {
  if (row.kind === 'FLAT_PANEL') {
    const sp = row.spec as StudioFlatPanelSpec;
    return {
      wMm: sp.widthMm,
      hMm: sp.heightMm,
      dMm: sp.thicknessMm,
      dim1Label: 'عرض',
      dim2Label: 'ارتفاع',
      dim3Label: 'ضخامت',
      isDim3Editable: true,
      isDependentDim: sp.thicknessMm === undefined,
      dependentFormulaFa: sp.thicknessMm === undefined ? 'ضخامت از تنظیمات پروژه به ارث برده می‌شود' : undefined,
    };
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const cs = (sp.columnSpec ?? {}) as Record<string, unknown>;
    const colKind = typeof cs.kind === 'string' ? cs.kind : 'REGULAR';
    let wMm: number | undefined;
    let hMm: number | undefined = typeof cs.heightMm === 'number' ? cs.heightMm : undefined;
    let dMm: number | undefined = typeof cs.depthMm === 'number' ? cs.depthMm : undefined;
    if (colKind === 'REGULAR') {
      wMm = typeof cs.diameterMm === 'number' ? cs.diameterMm : undefined;
      dMm = typeof cs.thicknessMm === 'number' ? cs.thicknessMm : undefined;
    } else if (colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED') {
      wMm = typeof cs.widthMm === 'number' ? cs.widthMm : undefined;
    } else if (colKind === 'COMPOSITE_STRIPS' || colKind === 'STAVE_CHAIN') {
      const strips = Array.isArray(cs.strips) ? (cs.strips as Array<Record<string, unknown>>) : [];
      const staves = Array.isArray(cs.staves) ? (cs.staves as Array<Record<string, unknown>>) : [];
      if (staves.length > 0) {
        const total = staves.reduce((sum, st) => sum + Number(st.widthMm ?? 0), 0);
        wMm = total > 0 ? Math.round((total + Number.EPSILON) * 100) / 100 : undefined;
        if (hMm === undefined) {
          hMm = Math.max(...staves.map(st => Number(st.heightMm ?? 0))) || undefined;
        }
        dMm = typeof staves[0]?.thicknessMm === 'number' ? (staves[0].thicknessMm as number) : dMm;
      } else if (strips.length > 0) {
        const total = strips.reduce(
          (sum, st) => sum + Number(st.widthMm ?? 0) * Math.max(1, Number(st.quantity ?? 1)),
          0,
        );
        wMm = total > 0 ? Math.round((total + Number.EPSILON) * 100) / 100 : undefined;
        if (hMm === undefined && typeof strips[0]?.heightMm === 'number') {
          hMm = strips[0].heightMm as number;
        }
      }
    } else if (colKind === 'CUSTOM_POLYGON') {
      const verts = Array.isArray(cs.vertices) ? (cs.vertices as Array<{ xMm: number; yMm: number }>) : [];
      if (verts.length > 0) {
        const xs = verts.map(v => v.xMm);
        const ys = verts.map(v => v.yMm);
        const span = Math.max(...xs) - Math.min(...xs);
        const spanY = Math.max(...ys) - Math.min(...ys);
        wMm = span > 0 ? Math.round((span + Number.EPSILON) * 100) / 100 : undefined;
        dMm = spanY > 0 ? Math.round((spanY + Number.EPSILON) * 100) / 100 : dMm;
      }
    }
    const isHorizontal = cs.axisOrientation === 'HORIZONTAL';
    const isAutoWidth = cs.widthDistribution === 'AUTO_FROM_FORM';
    return {
      wMm,
      hMm,
      dMm,
      dim1Label: colKind === 'REGULAR' ? 'قطر' : 'عرض',
      dim2Label: isHorizontal ? 'طول محوری' : 'ارتفاع',
      dim3Label: colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED' ? 'عمق مقطع' : 'ضخامت',
      isDim3Editable: colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED' || colKind === 'REGULAR',
      isDependentDim: isAutoWidth,
      dependentFormulaFa: isAutoWidth ? 'عرض لته‌ها خودکار از ابعاد کلی و ضخامت محاسبه می‌شود' : undefined,
    };
  }
  if (row.kind === 'COMPOSITE_PROJECT') {
    const sp = row.spec as StudioCompositeProjectSpec;
    const bounds = measureCompositeBoundsMm(sp);
    return {
      wMm: bounds.wMm,
      hMm: bounds.hMm,
      dMm: bounds.dMm,
      dim1Label: 'طول',
      dim2Label: 'ارتفاع',
      dim3Label: 'عمق',
      isDim3Editable: true,
    };
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const hasConstrained = Array.isArray(asm?.constraints) && asm.constraints.length > 0;
    const furniture = asm?.furnitureConfig as Partial<ParametricFurnitureConfig> | undefined;
    return {
      wMm: furniture?.totalLengthMm ?? asm?.overallDimsMm?.lengthMm,
      hMm: furniture?.totalHeightMm ?? asm?.overallDimsMm?.heightMm,
      dMm: furniture?.totalDepthMm ?? asm?.overallDimsMm?.depthMm,
      dim1Label: 'طول',
      dim2Label: 'ارتفاع',
      dim3Label: 'عمق',
      isDim3Editable: true,
      isDependentDim: hasConstrained,
      dependentFormulaFa: hasConstrained
        ? 'اجزای داخلی بر اساس قیود اتصال و ضخامت دیواره‌ها محاسبه می‌شوند'
        : undefined,
    };
  }
  if (row.kind === 'LINEAR_TRIM') {
    const sp = row.spec as Record<string, unknown>;
    const body = (sp.mainBody ?? {}) as Record<string, unknown>;
    const totalLen = typeof sp.totalLengthMm === 'number' ? sp.totalLengthMm : undefined;
    const hVal = typeof body.heightMm === 'number' ? body.heightMm : undefined;
    const tVal = typeof body.thicknessMm === 'number' ? body.thicknessMm : undefined;
    return {
      wMm: totalLen,
      hMm: hVal,
      dMm: tVal,
      dim1Label: 'متراژ',
      dim2Label: 'ارتفاع',
      dim3Label: 'ضخامت',
      isDim3Editable: true,
    };
  }
  const sp = row.spec as StudioCurveArchRowSpec;
  const cs = (sp.curveArchSpec ?? {}) as Record<string, unknown>;
  const arc = (cs.arc ?? {}) as Record<string, unknown>;
  return {
    wMm: typeof arc.finishedRadiusMm === 'number' ? arc.finishedRadiusMm : undefined,
    hMm: typeof cs.heightMm === 'number' ? cs.heightMm : undefined,
    dMm: typeof cs.depthMm === 'number' ? cs.depthMm : undefined,
    dim1Label: 'شعاع',
    dim2Label: 'ارتفاع',
    dim3Label: 'عمق',
    isDim3Editable: false,
  };
}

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

function makeDefaultColumnRow(thicknessMm = 18): StudioRow {
  return createPresetRow('col_customer_6stave', {
    rowId: createRowId('col'),
    thicknessMm,
  });
}

function makeDefaultCurveRow(): StudioRow {
  return createPresetRow('coffee_bar_concave', {
    rowId: createRowId('curve'),
  });
}

const STORAGE_KEY_GRID_COLS = 'kardo-studio-qe-visible-cols-v1';
const STORAGE_KEY_GRID_WIDTHS = 'kardo-studio-qe-col-widths-v1';
const STORAGE_KEY_GRID_PREFS = 'kardo-studio-qe-prefs-v1';

interface CommandGridRowProps {
  row: StudioRow;
  prevRow: StudioRow | null;
  rowIdx: number;
  draft: StudioStoreState['draft'];
  compiled: CompiledStudioRow | undefined;
  isActive: boolean;
  isSelected: boolean;
  isExpanded: boolean;
  isDfmOpen: boolean;
  isHiddenInScene: boolean;
  displayUnit: StudioDisplayUnit;
  visibleOptionCols: readonly string[];
  totalColSpan: number;
  density: 'ultra' | 'standard';
  openCellRequest: { rowId: string; optionId: string; nonce: number } | null;
  projectDefaults: StudioProjectDefaults;
  workshopStandards: WorkshopStandards | undefined;
  onSetActiveRow: (rowId: string) => void;
  onToggleSelectRow: (rowId: string, checked: boolean, shiftKey?: boolean) => void;
  onToggleExpandBom: (rowId: string) => void;
  onToggleDfmRow: (rowId: string, issues: DfmIssue[]) => void;
  onOpenInspector: (rowId: string, staveId: string | null, tab: StudioInspectorTabId) => void;
  onFocusPartForEditing: StudioStoreState['focusPartForEditing'];
  onUpdateRow: StudioStoreState['updateRow'];
  onChangeRowOption: (rowId: string, optionId: string, nextVal: OptionValue<unknown>) => void;
  onSetColumnStaveCount: (rowId: string, count: number) => void;
  onApplyPlusChoobToFace: (rowId: string, doorModelCode: string, faceId: string) => void;
  onDuplicateRow: (rowId: string) => void;
  onDeleteRow: (rowId: string) => void;
  onSetRowHidden: (rowId: string, hidden: boolean) => void;
  onSetRowLocked: (rowId: string, locked: boolean) => void;
  onSetCopyPopoverRow: (row: StudioRow) => void;
  onSetColumnTemplateRow: (row: StudioRow) => void;
  onDimensionUpdate: (row: StudioRow, which: 'dim1' | 'dim2' | 'dim3', mm: number) => void;
  onCellEnterAdvance: (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => void;
  onMoveCell: (
    rowIdx: number,
    colIdx: number,
    dir: 'next' | 'prev' | 'up' | 'down' | 'left' | 'right',
  ) => void;
  onNextPiece: (fromRowIdx: number) => void;
  onLiveNumberText: (colKey: string, text: string) => void;
  onNotify: (msgFa: string) => void;
  onQtyKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number) => void;
}

const CommandGridRow = React.memo(
  function CommandGridRow({
    row,
    prevRow,
    rowIdx,
    draft,
    compiled,
    isActive,
    isSelected,
    isExpanded,
    isDfmOpen,
    isHiddenInScene,
    displayUnit,
    visibleOptionCols,
    totalColSpan,
    density,
    openCellRequest,
    projectDefaults,
    workshopStandards,
    onSetActiveRow,
    onToggleSelectRow,
    onToggleExpandBom,
    onToggleDfmRow,
    onOpenInspector,
    onFocusPartForEditing,
    onUpdateRow,
    onChangeRowOption,
    onSetColumnStaveCount,
    onApplyPlusChoobToFace,
    onDuplicateRow,
    onDeleteRow,
    onSetRowHidden,
    onSetRowLocked,
    onSetCopyPopoverRow,
    onSetColumnTemplateRow,
    onDimensionUpdate,
    onCellEnterAdvance,
    onMoveCell,
    onNextPiece,
    onLiveNumberText,
    onNotify,
    onQtyKeyDown,
  }: CommandGridRowProps) {
    const [editingFaces, setEditingFaces] = React.useState(false);
    const dims = readRowDims(row);
    const kindMeta = ROW_KIND_BADGE[row.kind];
    const dfmStatus: DfmStatus = compiled?.dfmStatus ?? 'OK';
    const dfmMeta = DFM_DOT_STYLE[dfmStatus];
    const firstCut = compiled?.bomItems[0]?.cutDims;
    const hasOverride = hasRowOverridesVsDefaults(row, projectDefaults ?? {});
    const ralBadge = getRowOptionVal(row, 'finish.ralColor');
    const shiftHeldRef = React.useRef(false);
    const resolvedTree = React.useMemo(() => resolveRowOptionTree(row, draft), [row, draft]);
    const prevRowResolvedTree = React.useMemo(
      () => (prevRow ? resolveRowOptionTree(prevRow, draft) : null),
      [prevRow, draft],
    );
    const cellPadY = density === 'ultra' ? 'py-1' : 'py-1.5';
    const rowStickyBg = isActive
      ? 'bg-[#1a293d]'
      : isSelected
        ? 'bg-[#252831]'
        : 'bg-[#212328]';
    const colSideCount =
      row.kind === 'COLUMN'
        ? (() => {
            const cs = ((row.spec as StudioColumnRowSpec)?.columnSpec ?? {}) as Record<string, unknown>;
            if (Array.isArray(cs.staves) && cs.staves.length > 0) return cs.staves.length;
            if (typeof cs.sideCount === 'number') return cs.sideCount;
            return null;
          })()
        : null;

    return (
      <React.Fragment>
        <tr
          data-row-id={row.studioRowId}
          data-ctx-row-id={row.studioRowId}
          data-row-hidden={isHiddenInScene ? 'true' : undefined}
          onClick={() => onSetActiveRow(row.studioRowId)}
          className={`transition ${isHiddenInScene ? 'opacity-55 ' : ''}${
            isActive
              ? 'bg-[#1a293d]'
              : isSelected
                ? 'bg-[#252831]'
                : 'hover:bg-[#272a31]'
          }`}
        >
          <td
            className={`sticky right-0 z-[15] border-l border-[#33363e] px-0.5 text-center ${cellPadY} ${rowStickyBg}`}
            onClick={e => e.stopPropagation()}
          >
            <input
              type="checkbox"
              aria-label={`انتخاب ردیف ${row.label ?? row.studioRowId}`}
              checked={isSelected}
              onClick={e => {
                shiftHeldRef.current = e.shiftKey;
              }}
              onChange={e => {
                const isShift =
                  shiftHeldRef.current || Boolean((e.nativeEvent as MouseEvent)?.shiftKey);
                shiftHeldRef.current = false;
                onToggleSelectRow(row.studioRowId, e.target.checked, isShift);
              }}
              className="accent-sky-500"
            />
          </td>

          <td
            className={`sticky right-[26px] z-[15] border-l border-[#33363e] px-0.5 text-center ${cellPadY} ${rowStickyBg}`}
            onClick={e => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label={`نمایش اقلام BOM ${row.label ?? row.studioRowId}`}
              aria-expanded={isExpanded}
              onClick={() => onToggleExpandBom(row.studioRowId)}
              title={
                row.kind === 'COLUMN'
                  ? 'تعداد اضلاع، طراحی آبشاری و BOM (Alt+↓)'
                  : 'خصایص تکمیلی و BOM (Alt+↓)'
              }
              className={`inline-flex h-6 items-center gap-0.5 rounded-[2px] border px-1 text-[10px] transition ${
                isExpanded
                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                  : 'border-[#3c3e45] bg-[#28292d] text-[#b2b5bd] hover:bg-[#36383e] hover:text-white'
              }`}
            >
              {isExpanded ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronLeft className="h-3 w-3" />
              )}
              {colSideCount !== null ? (
                <span className="font-mono text-[9.5px] text-[#7dd3fc]">{colSideCount}ض</span>
              ) : (
                <span className="font-mono text-[9.5px] text-[#9fa5b0]">
                  {compiled?.bomItems.length ?? 0}
                </span>
              )}
            </button>
          </td>

          <td
            className={`sticky right-[72px] z-[15] border-l border-[#33363e] px-1 ${cellPadY} ${rowStickyBg}`}
          >
            <div className={`flex min-w-0 items-center gap-1 ${row.kind === 'COLUMN' ? 'flex-wrap' : ''}`}>
              {row.kind === 'COMPOSITE_PROJECT' ? (
                <span
                  data-testid={`row-composite-badge-${row.studioRowId}`}
                  className={`shrink-0 rounded border px-1 py-0.5 text-[9.5px] font-medium ${kindMeta.cls}`}
                >
                  ترکیبی ({((row.spec as StudioCompositeProjectSpec)?.subItems ?? []).length})
                </span>
              ) : row.kind === 'PARAMETRIC_ASSEMBLY' ? (
                <span
                  data-testid={`row-parametric-badge-${row.studioRowId}`}
                  className={`shrink-0 rounded border px-1 py-0.5 text-[9.5px] font-medium ${kindMeta.cls}`}
                >
                  پارامتریک ({((row.spec as unknown as ParametricAssemblySpec)?.parts ?? []).length})
                </span>
              ) : row.kind === 'LINEAR_TRIM' ? (
                <span
                  data-testid={`row-linear-trim-badge-${row.studioRowId}`}
                  className={`shrink-0 rounded border px-1 py-0.5 text-[9.5px] font-medium ${kindMeta.cls}`}
                >
                  تاج / پاخور / زیرچراغی ({compiled?.linearTrim?.summary.stickCount ?? 1})
                </span>
              ) : (
                <select
                  aria-label={`نوع ردیف ${rowIdx + 1}`}
                  data-testid={`row-type-select-${row.studioRowId}`}
                  data-grid-cell="true"
                  data-grid-row={rowIdx}
                  data-grid-col={-1}
                  value={detectRowQuickEntryType(row)}
                  onClick={e => e.stopPropagation()}
                  onFocus={() => onSetActiveRow(row.studioRowId)}
                  onChange={e => {
                    const targetType = e.target.value as QuickEntryPartType;
                    onUpdateRow(row.studioRowId, current =>
                      convertStudioRowType(
                        current,
                        targetType,
                        projectDefaults?.thicknessMm ?? 18,
                      ),
                    );
                  }}
                  className={`h-6 shrink-0 rounded-[2px] border px-0.5 text-[10px] font-medium focus:border-[#2f7fe0] focus:outline-none ${kindMeta.cls}`}
                >
                  {QUICK_ENTRY_TYPE_OPTIONS.map(opt => (
                    <option
                      key={opt.type}
                      value={opt.type}
                      className="bg-[#24262b] text-[#f3f4f6]"
                    >
                      {opt.type === 'DOOR'
                        ? 'درب'
                        : opt.type === 'COLUMN'
                          ? 'ستون'
                          : opt.type === 'CURVE_ARCH'
                            ? 'قوس'
                            : opt.labelFa}
                    </option>
                  ))}
                </select>
              )}
              {row.kind === 'COLUMN' && (
                <ColumnFaceEditor open={editingFaces} setOpen={setEditingFaces}
                  row={row} compiled={compiled} displayUnit={displayUnit} />
              )}
              <input
                type="text"
                aria-label={`عنوان ردیف ${rowIdx + 1}`}
                data-grid-cell="true"
                data-grid-row={rowIdx}
                data-grid-col={0}
                value={row.label ?? ''}
                onFocus={() => onSetActiveRow(row.studioRowId)}
                onChange={e => {
                  onLiveNumberText('title', e.target.value + '         ');
                  onUpdateRow(row.studioRowId, r => ({ ...r, label: e.target.value || undefined }));
                }}
                onKeyDown={e => {
                  if (e.altKey && e.key === 'ArrowDown') {
                    e.preventDefault();
                    onToggleExpandBom(row.studioRowId);
                    return;
                  }
                  onCellEnterAdvance(e, rowIdx, 0);
                }}
                placeholder="عنوان..."
                className={`h-6 min-w-0 flex-1 rounded-[2px] border border-transparent bg-transparent px-1 text-[11px] text-slate-100 hover:border-slate-700 focus:border-[#2f7fe0] focus:bg-[#142235] focus:outline-none ${row.kind === 'COLUMN' ? 'basis-full' : ''}`}
              />
              {hasOverride && (
                <span
                  data-testid={`override-badge-${row.studioRowId}`}
                  title={ralBadge ? `سفارشی (${String(ralBadge)})` : 'دارای تغییر اختصاصی'}
                  className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                />
              )}
            </div>
          </td>

          <td className={`px-0.5 ${cellPadY}`}>
            <StudioNumberInput
              variant="raw"
              displayUnit={displayUnit}
              minExclusive={0}
              commitOnChange={false}
              aria-label={`${dims.dim1Label} ردیف ${rowIdx + 1}`}
              data-grid-cell="true"
              data-grid-row={rowIdx}
              data-grid-col={1}
              data-row-dim1={row.studioRowId}
              value={dims.wMm}
              onFocus={() => onSetActiveRow(row.studioRowId)}
              onCommit={mm => onDimensionUpdate(row, 'dim1', mm)}
              onKeyDown={e => {
                if (e.altKey && e.key === 'ArrowDown') {
                  e.preventDefault();
                  onToggleExpandBom(row.studioRowId);
                  return;
                }
                if (e.key.length === 1) {
                  onLiveNumberText('dim1', (e.currentTarget.value ?? '') + e.key);
                }
                onCellEnterAdvance(e, rowIdx, 1);
              }}
              className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-0.5 text-center font-mono text-[11px] text-slate-100 focus:border-[#2f7fe0] focus:bg-[#142235] focus:outline-none"
            />
          </td>

          <td className={`px-0.5 ${cellPadY}`}>
            <StudioNumberInput
              variant="raw"
              displayUnit={displayUnit}
              minExclusive={0}
              commitOnChange={false}
              aria-label={`${dims.dim2Label} ردیف ${rowIdx + 1}`}
              data-grid-cell="true"
              data-grid-row={rowIdx}
              data-grid-col={2}
              value={dims.hMm}
              onFocus={() => onSetActiveRow(row.studioRowId)}
              onCommit={mm => onDimensionUpdate(row, 'dim2', mm)}
              onKeyDown={e => {
                if (e.altKey && e.key === 'ArrowDown') {
                  e.preventDefault();
                  onToggleExpandBom(row.studioRowId);
                  return;
                }
                if (e.key.length === 1) {
                  onLiveNumberText('dim2', (e.currentTarget.value ?? '') + e.key);
                }
                onCellEnterAdvance(e, rowIdx, 2);
              }}
              className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-0.5 text-center font-mono text-[11px] text-slate-100 focus:border-[#2f7fe0] focus:bg-[#142235] focus:outline-none"
            />
          </td>

          <td className={`px-0.5 ${cellPadY}`}>
            <div className="flex items-center justify-center gap-0.5">
              {dims.isDim3Editable ? (
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  minExclusive={0}
                  commitOnChange={false}
                  aria-label={`${dims.dim3Label} ردیف ${rowIdx + 1}`}
                  data-grid-cell="true"
                  data-grid-row={rowIdx}
                  data-grid-col={4}
                  value={dims.dMm}
                  onFocus={() => onSetActiveRow(row.studioRowId)}
                  onCommit={mm => onDimensionUpdate(row, 'dim3', mm)}
                  onKeyDown={e => {
                    if (e.altKey && e.key === 'ArrowDown') {
                      e.preventDefault();
                      onToggleExpandBom(row.studioRowId);
                      return;
                    }
                    if (e.key.length === 1) {
                      onLiveNumberText('dim3', (e.currentTarget.value ?? '') + e.key);
                    }
                    onCellEnterAdvance(e, rowIdx, 4);
                  }}
                  className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-0.5 text-center font-mono text-[11px] text-slate-100 focus:border-[#2f7fe0] focus:bg-[#142235] focus:outline-none"
                />
              ) : (
                <span className="text-[11px] text-slate-500">—</span>
              )}
              {dims.isDependentDim && (
                <span
                  data-testid={`dependent-dim-badge-${row.studioRowId}`}
                  title={dims.dependentFormulaFa ?? 'محاسبه خودکار از فرمول مهندسی'}
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal-400"
                />
              )}
            </div>
          </td>

          <td className={`border-l border-[#33363e] px-0.5 ${cellPadY}`}>
            <StudioNumberInput
              variant="raw"
              min={1}
              integer
              clampOnBlur
              aria-label={`تعداد ردیف ${rowIdx + 1}`}
              data-grid-cell="true"
              data-grid-row={rowIdx}
              data-grid-col={3}
              data-row-qty={row.studioRowId}
              value={row.quantity}
              onFocus={() => onSetActiveRow(row.studioRowId)}
              onCommit={n => onUpdateRow(row.studioRowId, r => ({ ...r, quantity: n }))}
              onKeyDown={e => {
                if (e.altKey && e.key === 'ArrowDown') {
                  e.preventDefault();
                  onToggleExpandBom(row.studioRowId);
                  return;
                }
                if (e.key.length === 1) {
                  onLiveNumberText('qty', (e.currentTarget.value ?? '') + e.key);
                }
                onQtyKeyDown(e, rowIdx);
              }}
              className="h-6 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-0.5 text-center font-mono text-[11px] text-slate-100 focus:border-[#2f7fe0] focus:bg-[#142235] focus:outline-none"
            />
          </td>

          {/* Dynamic Inline Option Columns (Zero inline copy/paste clutter — all in Right-Click!) */}
          {visibleOptionCols.map((optId, optIdx) => {
            const cellOpenNonce =
              openCellRequest &&
              openCellRequest.rowId === row.studioRowId &&
              openCellRequest.optionId === optId
                ? openCellRequest.nonce
                : 0;
            return (
              <td
                key={optId}
                className={`border-l border-[#33363e]/60 px-0.5 ${cellPadY}`}
                onClick={e => e.stopPropagation()}
              >
                <InlineGridOptionCell
                  row={row}
                  rowIdx={rowIdx}
                  colIdx={10 + optIdx}
                  optionId={optId}
                  resolvedTree={resolvedTree}
                  displayUnit={displayUnit}
                  projectDefaults={projectDefaults}
                  prevRow={prevRow}
                  prevRowResolvedTree={prevRowResolvedTree}
                  openNonce={cellOpenNonce}
                  onActivateRow={() => onSetActiveRow(row.studioRowId)}
                  onChangeOption={(id, nextVal) => onChangeRowOption(row.studioRowId, id, nextVal)}
                  onUpdateRow={onUpdateRow}
                  onMoveCell={onMoveCell}
                  onNextPiece={() => onNextPiece(rowIdx)}
                  onToggleExpandDrawer={() => onToggleExpandBom(row.studioRowId)}
                  onLiveNumberText={onLiveNumberText}
                  onNotify={onNotify}
                />
              </td>
            );
          })}

          {/* Engine-computed Cut Dimensions */}
          <td
            className={`whitespace-nowrap border-l border-[#33363e] px-1 text-center font-mono text-[11px] text-emerald-300 ${cellPadY}`}
          >
            {firstCut ? (
              <span
                dir="ltr"
                style={{ unicodeBidi: 'isolate' }}
                title={`نهایی: ${formatMmForUnit(dims.wMm, displayUnit)}×${formatMmForUnit(dims.hMm, displayUnit)} | برش: ${formatMmForUnit(firstCut.widthMm, displayUnit)}×${formatMmForUnit(firstCut.heightMm, displayUnit)} (${displayUnit})`}
              >
                {formatMmForUnit(firstCut.widthMm, displayUnit)}×
                {formatMmForUnit(firstCut.heightMm, displayUnit)}
              </span>
            ) : (
              <span className="text-slate-500">—</span>
            )}
          </td>

          {/* Compact 3-state DFM Indicator Dot */}
          <td className={`px-0.5 text-center ${cellPadY}`} onClick={e => e.stopPropagation()}>
            <button
              type="button"
              data-testid={`dfm-dot-${row.studioRowId}`}
              data-dfm-status={dfmStatus}
              aria-label={`وضعیت مهندسی ${dfmMeta.labelFa}`}
              title={dfmMeta.labelFa}
              onClick={() => onToggleDfmRow(row.studioRowId, compiled?.dfmIssues ?? [])}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-800 bg-slate-900 hover:border-slate-600"
            >
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${dfmMeta.dot}`} />
            </button>
          </td>

          <td className={`px-1 ${cellPadY}`} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-end gap-0.5">
              <button
                type="button"
                data-testid={`row-eye-btn-${row.studioRowId}`}
                aria-pressed={isHiddenInScene}
                aria-label={`${isHiddenInScene ? 'نمایش' : 'مخفی کردن'} ${row.label ?? row.studioRowId} در نما`}
                title={
                  isHiddenInScene
                    ? 'نمایش دوباره در ۲D و ۳D'
                    : 'مخفی کردن در ۲D و ۳D (لیست برش و قیمت تغییری نمی‌کند)'
                }
                onClick={() => onSetRowHidden(row.studioRowId, !isHiddenInScene)}
                className={`rounded p-0.5 hover:bg-slate-800 ${
                  isHiddenInScene ? 'text-amber-300' : 'text-slate-400 hover:text-sky-300'
                }`}
              >
                {isHiddenInScene ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              </button>
              <button
                type="button"
                data-testid={`row-lock-btn-${row.studioRowId}`}
                aria-pressed={Boolean(row.locked)}
                aria-label={`${row.locked ? 'باز کردن قفل' : 'قفل کردن'} ${row.label ?? row.studioRowId}`}
                title={row.locked ? 'باز کردن قفل ویرایش' : 'قفل ویرایش این ردیف'}
                onClick={() => onSetRowLocked(row.studioRowId, !row.locked)}
                className={`rounded p-0.5 hover:bg-slate-800 ${
                  row.locked ? 'text-amber-300' : 'text-slate-400 hover:text-sky-300'
                }`}
              >
                {row.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              </button>
              <button
                type="button"
                title="تکمیل خصایص مهندسی"
                data-testid={`row-inspect-btn-${row.studioRowId}`}
                onClick={() =>
                  onOpenInspector(
                    row.studioRowId,
                    null,
                    row.kind === 'FLAT_PANEL'
                      ? 'face_canvas'
                      : row.kind === 'PARAMETRIC_ASSEMBLY'
                        ? 'parametric_builder'
                        : 'column_curve',
                  )
                }
                className="whitespace-nowrap rounded border border-[#38bdf8]/40 bg-[#0284c7]/15 px-1 py-0.5 text-[9.5px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/30"
              >
                تکمیل خصایص
              </button>
              <button
                type="button"
                title="تکرار ردیف"
                aria-label={`تکرار ردیف ${row.label ?? row.studioRowId}`}
                onClick={() => onDuplicateRow(row.studioRowId)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-emerald-300"
              >
                <CopyPlus className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="حذف ردیف"
                aria-label={`حذف ردیف ${row.label ?? row.studioRowId}`}
                onClick={() => onDeleteRow(row.studioRowId)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </td>
        </tr>

        {row.kind === 'COLUMN' && compiled && (isActive || isExpanded) && (
          <ColumnDoorRows row={row} compiled={compiled} displayUnit={displayUnit}
            visibleOptionCols={visibleOptionCols} onDesign={() => setEditingFaces(true)} />
        )}

        {/* Hierarchical Stave Design Tree for STAVE_CHAIN / Staves Columns */}
        {row.kind === 'COLUMN' &&
          Array.isArray(((row.spec as StudioColumnRowSpec)?.columnSpec as { staves?: unknown[] } | undefined)?.staves) && (
            <tr data-testid={`staves-tree-row-${row.studioRowId}`}>
              <td colSpan={totalColSpan} className="p-0">
                <StudioColumnStavesTree
                  row={row}
                  compiledRow={compiled}
                  displayUnit={displayUnit}
                  onEditStave={() => setEditingFaces(true)}
                  onOpenColumnTemplateDialog={onSetColumnTemplateRow}
                />
              </td>
            </tr>
          )}

        {/* Hierarchical Sub-Items Tree for COMPOSITE_PROJECT */}
        {row.kind === 'COMPOSITE_PROJECT' && (
          <tr data-testid={`composite-subitems-row-${row.studioRowId}`} className="bg-[#1b1e24]">
            <td colSpan={totalColSpan} className="px-6 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-amber-300">
                  اجزای پروژه ترکیبی:
                </span>
                {((row.spec as StudioCompositeProjectSpec)?.subItems ?? []).map(sub => (
                  <button
                    key={sub.subItemId}
                    type="button"
                    data-testid={`composite-subitem-chip-${sub.subItemId}`}
                    onClick={() =>
                      onFocusPartForEditing({
                        rowId: row.studioRowId,
                        faceId: sub.subItemId,
                        tab: 'face_canvas',
                        viewMode: 'blueprint',
                        viewport: '2D',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/25"
                  >
                    <span>{sub.label ?? sub.subItemId}</span>
                    <span className="text-[9.5px] text-amber-300/80">
                      ({COMPOSITE_SUBKIND_FA[sub.kind] ?? 'زیربخش'}){' '}
                      <span dir="ltr" style={{ unicodeBidi: 'isolate' }} className="font-mono">
                        @{sub.transform3D?.xMm ?? 0},{sub.transform3D?.yMm ?? 0},
                        {sub.transform3D?.zMm ?? 0}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </td>
          </tr>
        )}

        {/* Inline DFM Issues Panel when Dot Clicked */}
        {isDfmOpen && (
          <tr data-testid={`dfm-details-${row.studioRowId}`} className="bg-[#25272d]">
            <td colSpan={totalColSpan} className="px-6 py-2">
              <div className="space-y-1 rounded border border-[#40444e] bg-[#1c1e22] p-2.5 text-xs">
                <div className="font-semibold text-[#f3f4f6]">
                  گزارش کنترل مهندسی (DFM) — {dfmMeta.labelFa}
                </div>
                {(compiled?.dfmIssues ?? []).length === 0 ? (
                  <div className="text-emerald-400">
                    هیچ خطا یا هشداری برای این ردیف ثبت نشده است.
                  </div>
                ) : (
                  <ul className="space-y-1">
                    {compiled!.dfmIssues.map((issue, i) => {
                      const fa = formatDfmIssueFa(issue);
                      return (
                        <li
                          key={`${issue.code}-${i}`}
                          data-issue-code={issue.code}
                          className={
                            issue.severity === 'BLOCKED'
                              ? 'text-rose-300'
                              : 'text-amber-300'
                          }
                        >
                          {fa.severityFa}: {fa.titleFa} — {fa.detailFa}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </td>
          </tr>
        )}

        {/* Expandable Row Drawer: Column Side Count + Cascading Faces + Secondary Options + BOM */}
        {isExpanded && compiled && (
          <RowExpandedSpecsDrawer
            row={row}
            rowIdx={rowIdx}
            totalColSpan={totalColSpan}
            compiled={compiled}
            displayUnit={displayUnit}
            visibleOptionCols={visibleOptionCols}
            resolvedTree={resolvedTree}
            projectDefaults={projectDefaults}
            workshopStandards={workshopStandards}
            onUpdateRow={onUpdateRow}
            onFocusPartForEditing={onFocusPartForEditing}
            onSetColumnStaveCount={onSetColumnStaveCount}
            onApplyPlusChoobToFace={onApplyPlusChoobToFace}
            onChangeRowOption={onChangeRowOption}
            onCloseDrawer={() => onToggleExpandBom(row.studioRowId)}
            onNotify={onNotify}
          />
        )}
      </React.Fragment>
    );
  },
  (prev, next) => {
    const prevOpenMatch = prev.openCellRequest?.rowId === prev.row.studioRowId ? prev.openCellRequest.nonce : 0;
    const nextOpenMatch = next.openCellRequest?.rowId === next.row.studioRowId ? next.openCellRequest.nonce : 0;
    if (
      prev.row !== next.row ||
      prev.prevRow !== next.prevRow ||
      prev.rowIdx !== next.rowIdx ||
      prev.isActive !== next.isActive ||
      prev.isSelected !== next.isSelected ||
      prev.isExpanded !== next.isExpanded ||
      prev.isDfmOpen !== next.isDfmOpen ||
      prev.isHiddenInScene !== next.isHiddenInScene ||
      prev.displayUnit !== next.displayUnit ||
      prev.density !== next.density ||
      prev.visibleOptionCols !== next.visibleOptionCols ||
      prev.totalColSpan !== next.totalColSpan ||
      prevOpenMatch !== nextOpenMatch ||
      prev.projectDefaults !== next.projectDefaults ||
      prev.workshopStandards !== next.workshopStandards ||
      prev.compiled?.dfmStatus !== next.compiled?.dfmStatus ||
      prev.compiled?.bomItems !== next.compiled?.bomItems
    ) {
      return false;
    }
    const prevIssues = prev.compiled?.dfmIssues;
    const nextIssues = next.compiled?.dfmIssues;
    if (prevIssues === nextIssues) return true;
    const pLen = prevIssues?.length ?? 0;
    const nLen = nextIssues?.length ?? 0;
    if (pLen === 0 && nLen === 0) return true;
    if (pLen !== nLen) return false;
    if (!next.isDfmOpen) return true;
    return prevIssues!.every(
      (iss, idx) =>
        iss.code === nextIssues![idx]?.code &&
        iss.severity === nextIssues![idx]?.severity &&
        iss.message === nextIssues![idx]?.message,
    );
  },
);

export function useRowDimensionUpdate(storeHook = useStudioStore) {
  const updateRow = storeHook(s => s.updateRow);
  const cabinetCalc = storeHook(s => s.draft.workshopStandards?.cabinetCalc);
  return React.useCallback(
    (row: StudioRow, which: 'dim1' | 'dim2' | 'dim3', mm: number) => {
      if (!Number.isFinite(mm) || mm <= 0) return;
      const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

      updateRow(row.studioRowId, current => {
      if (current.kind === 'FLAT_PANEL') {
        const sp = { ...(current.spec as StudioFlatPanelSpec) };
        if (which === 'dim1') sp.widthMm = mm;
        else if (which === 'dim2') sp.heightMm = mm;
        else sp.thicknessMm = mm;
        return { ...current, spec: sp as unknown as Record<string, unknown> };
      }
      if (current.kind === 'COLUMN') {
        const sp = { ...(current.spec as StudioColumnRowSpec) };
        const cs = { ...((sp.columnSpec ?? {}) as Record<string, unknown>) };
        const colKind = typeof cs.kind === 'string' ? cs.kind : 'REGULAR';
        if (which === 'dim3') {
          if (colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED') {
            cs.depthMm = mm;
          } else {
            cs.thicknessMm = mm;
          }
          sp.columnSpec = cs;
          return { ...current, spec: sp as unknown as Record<string, unknown> };
        }
        if (which === 'dim1') {
          if (colKind === 'REGULAR') {
            cs.diameterMm = mm;
          } else if (colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED') {
            cs.widthMm = mm;
          } else if (colKind === 'COMPOSITE_STRIPS' || colKind === 'STAVE_CHAIN') {
            if (Array.isArray(cs.staves) && cs.staves.length > 0) {
              const staves = cs.staves as Array<Record<string, unknown>>;
              const total = staves.reduce((sum, st) => sum + Number(st.widthMm ?? 0), 0);
              if (total > 0) {
                const scale = mm / total;
                cs.staves = staves.map(st => ({
                  ...st,
                  widthMm: Math.max(1, round2(Number(st.widthMm ?? 0) * scale)),
                }));
              }
            }
            if (Array.isArray(cs.strips) && cs.strips.length > 0) {
              const strips = cs.strips as Array<Record<string, unknown>>;
              const total = strips.reduce(
                (sum, st) => sum + Number(st.widthMm ?? 0) * Math.max(1, Number(st.quantity ?? 1)),
                0,
              );
              if (total > 0) {
                const scale = mm / total;
                cs.strips = strips.map(st => ({
                  ...st,
                  widthMm: Math.max(1, round2(Number(st.widthMm ?? 0) * scale)),
                }));
              }
            }
            if (Array.isArray(cs.faces) && cs.faces.length > 0) {
              const faces = cs.faces as Array<Record<string, unknown>>;
              const total = faces.reduce((sum, f) => sum + Number(f.widthMm ?? 0), 0);
              if (total > 0) {
                const scale = mm / total;
                cs.faces = faces.map(f =>
                  typeof f.widthMm === 'number'
                    ? { ...f, widthMm: Math.max(1, round2(f.widthMm * scale)) }
                    : f,
                );
              }
            }
          } else if (colKind === 'CUSTOM_POLYGON') {
            if (Array.isArray(cs.vertices) && cs.vertices.length > 0) {
              const verts = cs.vertices as Array<{ xMm: number; yMm: number }>;
              const minX = Math.min(...verts.map(v => v.xMm));
              const maxX = Math.max(...verts.map(v => v.xMm));
              const curSpan = maxX - minX;
              if (curSpan > 0) {
                const scaleX = mm / curSpan;
                cs.vertices = verts.map(v => ({
                  ...v,
                  xMm: round2(minX + (v.xMm - minX) * scaleX),
                }));
              }
            }
          }
        } else {
          if (colKind === 'COMPOSITE_STRIPS' || colKind === 'STAVE_CHAIN') {
            if (Array.isArray(cs.staves) && cs.staves.length > 0) {
              cs.staves = (cs.staves as Array<Record<string, unknown>>).map(st => ({
                ...st,
                heightMm: mm,
              }));
            }
            if (Array.isArray(cs.strips) && cs.strips.length > 0) {
              cs.strips = (cs.strips as Array<Record<string, unknown>>).map(st => ({
                ...st,
                heightMm: mm,
              }));
            }
            if (cs.mode === 'PARAMETRIC_ASSEMBLY' || 'heightMm' in cs) {
              cs.heightMm = mm;
            }
          } else {
            cs.heightMm = mm;
          }
        }
        sp.columnSpec = cs;
        return { ...current, spec: sp as unknown as Record<string, unknown> };
      }
      if (current.kind === 'COMPOSITE_PROJECT') {
        const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;
        const sp = JSON.parse(JSON.stringify(current.spec)) as StudioCompositeProjectSpec;
        const curBounds = measureCompositeBoundsMm(sp);
        const scaleX = which === 'dim1' && curBounds.wMm > 0 ? mm / curBounds.wMm : 1;
        const scaleY = which === 'dim2' && curBounds.hMm > 0 ? mm / curBounds.hMm : 1;
        const scaleZ = which === 'dim3' && curBounds.dMm > 0 ? mm / curBounds.dMm : 1;
        sp.subItems = (sp.subItems ?? []).map(sub => {
          const nextT = sub.transform3D
            ? {
                ...sub.transform3D,
                xMm: which === 'dim1' ? round3((sub.transform3D.xMm ?? 0) * scaleX) : sub.transform3D.xMm,
                yMm: which === 'dim2' ? round3((sub.transform3D.yMm ?? 0) * scaleY) : sub.transform3D.yMm,
                zMm: which === 'dim3' ? round3((sub.transform3D.zMm ?? 0) * scaleZ) : sub.transform3D.zMm,
              }
            : sub.transform3D;
          const s = { ...(sub.spec as Record<string, unknown>) };
          if (sub.kind === 'PARAMETRIC_ASSEMBLY' && s.furnitureConfig) {
            const cfg = s.furnitureConfig as ParametricFurnitureConfig;
            const rebuilt = buildParametricFurnitureAssembly({
              ...cfg,
              totalLengthMm: round3(cfg.totalLengthMm * scaleX),
              totalHeightMm: round3(cfg.totalHeightMm * scaleY),
              totalDepthMm: round3(cfg.totalDepthMm * scaleZ),
            }, sub.spec as unknown as ParametricAssemblySpec, cabinetCalc);
            return { ...sub, transform3D: nextT, spec: rebuilt.spec as unknown as Record<string, unknown> };
          }
          if (sub.kind === 'FLAT_PANEL') {
            if (which === 'dim1' && typeof s.widthMm === 'number') s.widthMm = Math.max(20, round3(s.widthMm * scaleX));
            if (which === 'dim2' && typeof s.heightMm === 'number') s.heightMm = Math.max(20, round3(s.heightMm * scaleY));
          } else if (sub.kind === 'ACCESSORY') {
            if (which === 'dim1' && typeof s.widthMm === 'number') s.widthMm = Math.max(20, round3(s.widthMm * scaleX));
            if (which === 'dim3' && typeof s.depthMm === 'number') s.depthMm = Math.max(20, round3(s.depthMm * scaleZ));
          } else if (sub.kind === 'COLUMN') {
            const cs = { ...((s.columnSpec ?? {}) as Record<string, unknown>) };
            if (which === 'dim1') {
              if (typeof cs.diameterMm === 'number') cs.diameterMm = Math.max(40, round3(cs.diameterMm * scaleX));
              if (typeof cs.widthMm === 'number') cs.widthMm = Math.max(40, round3(cs.widthMm * scaleX));
              if (Array.isArray(cs.staves)) {
                cs.staves = (cs.staves as Array<Record<string, unknown>>).map(st => ({
                  ...st,
                  ...(typeof st.widthMm === 'number' ? { widthMm: Math.max(20, round3(st.widthMm * scaleX)) } : {}),
                }));
              }
            }
            if (which === 'dim2') {
              if (typeof cs.heightMm === 'number') cs.heightMm = Math.max(40, round3(cs.heightMm * scaleY));
              if (Array.isArray(cs.staves)) {
                cs.staves = (cs.staves as Array<Record<string, unknown>>).map(st => ({
                  ...st,
                  ...(typeof st.heightMm === 'number' ? { heightMm: Math.max(40, round3(st.heightMm * scaleY)) } : {}),
                }));
              }
            }
            if (which === 'dim3' && typeof cs.depthMm === 'number') {
              cs.depthMm = Math.max(40, round3(cs.depthMm * scaleZ));
            }
            s.columnSpec = cs;
          } else if (sub.kind === 'CURVE_ARCH') {
            const ca = { ...((s.curveArchSpec ?? {}) as Record<string, unknown>) };
            if (which === 'dim2' && typeof ca.heightMm === 'number') {
              ca.heightMm = Math.max(40, round3(ca.heightMm * scaleY));
            }
            if (which === 'dim1' && ca.arc && typeof ca.arc === 'object') {
              const arc = { ...(ca.arc as Record<string, unknown>) };
              if (typeof arc.finishedRadiusMm === 'number') {
                arc.finishedRadiusMm = Math.max(80, round3(arc.finishedRadiusMm * scaleX));
              }
              if (typeof arc.totalPanelLengthMm === 'number') {
                arc.totalPanelLengthMm = Math.max(100, round2(arc.totalPanelLengthMm * scaleX));
              }
              ca.arc = arc;
            }
            s.curveArchSpec = ca;
          }
          return {
            ...sub,
            ...(nextT ? { transform3D: nextT } : {}),
            spec: s,
          };
        });
        return { ...current, spec: sp as unknown as Record<string, unknown> };
      }
      if (current.kind === 'PARAMETRIC_ASSEMBLY') {
        const asm = JSON.parse(JSON.stringify(current.spec)) as ParametricAssemblySpec;
        const prevOverall = { ...asm.overallDimsMm };
        const nextOverall = {
          lengthMm: which === 'dim1' ? mm : prevOverall.lengthMm,
          heightMm: which === 'dim2' ? mm : prevOverall.heightMm,
          depthMm: which === 'dim3' ? mm : prevOverall.depthMm,
        };
        const fMeta = asm.furnitureConfig as ParametricFurnitureConfig | undefined;
        if (fMeta && typeof fMeta === 'object') {
          const nextCfg: ParametricFurnitureConfig = {
            ...fMeta,
            totalLengthMm: which === 'dim1' ? mm : fMeta.totalLengthMm,
            totalDepthMm: which === 'dim3' ? mm : fMeta.totalDepthMm,
            totalHeightMm: which === 'dim2' ? mm : fMeta.totalHeightMm,
          };
          const rebuilt = buildParametricFurnitureAssembly(nextCfg, asm, cabinetCalc);
          const nextSpec = {
            ...rebuilt.spec,
            furnitureConfig: nextCfg as unknown as Record<string, unknown>,
          };
          return { ...current, spec: nextSpec as unknown as Record<string, unknown> };
        }
        asm.overallDimsMm = nextOverall;
        return { ...current, spec: asm as unknown as Record<string, unknown> };
      }
      if (current.kind === 'LINEAR_TRIM') {
        const sp = { ...current.spec } as Record<string, unknown>;
        const mainBody = { ...((sp.mainBody ?? {}) as Record<string, unknown>) };
        if (which === 'dim1') {
          sp.lengthInputMode = 'TOTAL_METERS';
          sp.totalLengthMm = mm;
        } else if (which === 'dim2') {
          mainBody.heightMm = mm;
          sp.mainBody = mainBody;
        } else {
          mainBody.thicknessMm = mm;
          sp.mainBody = mainBody;
        }
        return { ...current, spec: sp };
      }
      const sp = { ...(current.spec as StudioCurveArchRowSpec) };
      const cs = { ...((sp.curveArchSpec ?? {}) as Record<string, unknown>) };
      if (which === 'dim1') {
        cs.arc = { ...((cs.arc ?? {}) as Record<string, unknown>), finishedRadiusMm: mm };
      } else if (which === 'dim2') {
        cs.heightMm = mm;
      } else {
        cs.depthMm = mm;
      }
      sp.curveArchSpec = cs;
      return { ...current, spec: sp as unknown as Record<string, unknown> };
    });
  },
    [updateRow, cabinetCalc],
  );
}

export function StudioCommandGrid({
  storeHook = useStudioStore,
  onInspectDfm,
}: StudioCommandGridProps) {
  const store = storeHook();
  const {
    draft,
    compiledPlan,
    activeRowId,
    selectedRowIds,
    displayUnit,
    activeBottomTab,
    lockBlockedMessage,
    clearLockBlockedMessage,
    setActiveRow,
    setSelectedRows,
    setActiveBottomTab,
    setDisplayUnit,
    updateProjectDefaults,
    setColumnStaveCount,
    applyPlusChoobModelToRowOrStave,
    openInspectorForStave,
    applyTemplateSnapshot,
    addRow,
    updateRow,
    updateRowsBulk,
    deleteRows,
    duplicateRow,
    selectiveCopyRow,
    runBatchCommand,
    getMixedSelectionState,
    focusPartForEditing,
  } = store;
  const setRowHiddenInScene = store.setRowHiddenInScene ?? (() => undefined);
  const setRowLocked = store.setRowLocked ?? (() => undefined);
  const setSelectedParts = store.setSelectedParts ?? (() => undefined);
  const clipboard = useStudioGridClipboard();

  const [shorthandInput, setShorthandInput] = useState('');
  const [quickEntryType, setQuickEntryType] = useState<QuickEntryPartType>('DOOR');
  const [shorthandMode, setShorthandMode] = useState<ShorthandEntryMode>('FLAT');
  const [pendingAmbiguousInput, setPendingAmbiguousInput] = useState<string | null>(null);
  const [shorthandError, setShorthandError] = useState<string | null>(null);
  const [expandedBomIds, setExpandedBomIds] = useState<Record<string, boolean>>({});
  const [openDfmRowId, setOpenDfmRowId] = useState<string | null>(null);
  const [smartPasteOpen, setSmartPasteOpen] = useState(false);
  const [copyPopoverRow, setCopyPopoverRow] = useState<StudioRow | null>(null);
  const [columnTemplateRow, setColumnTemplateRow] = useState<StudioRow | null>(null);
  const [macroNotice, setMacroNotice] = useState<string | null>(null);
  const [activeBulkStrip, setActiveBulkStrip] = useState<
    null | 'finish' | 'dims' | 'pvc' | 'miter' | 'grain' | 'hardware'
  >(null);
  const [bulkWidthInput, setBulkWidthInput] = useState('');
  const [bulkHeightInput, setBulkHeightInput] = useState('');
  const [bulkThicknessInput, setBulkThicknessInput] = useState('');

  // Customizable Inline Columns, Widths, Settings & Right-Click Triggers
  const [visibleOptionCols, setVisibleOptionCols] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [...COLUMN_PRESETS.default];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_GRID_COLS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((id): id is string => typeof id === 'string' && Boolean(GRID_INLINE_OPTION_BY_ID[id]));
          if (valid.length > 0) return valid;
        }
      }
    } catch { /* ignore storage errors */ }
    return [...COLUMN_PRESETS.default];
  });
  const [activePreset, setActivePreset] = useState<ColumnPresetId | 'custom'>('default');
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_GRID_WIDTHS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, number>;
      }
    } catch { /* ignore storage errors */ }
    return {};
  });
  const [userHasOverflowed, setUserHasOverflowed] = useState(false);
  const [showUnitInHeaders, setShowUnitInHeaders] = useState(false);
  const [density, setDensity] = useState<'ultra' | 'standard'>('ultra');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<GridSettingsTabId>('fields');
  const [openCellRequest, setOpenCellRequest] = useState<{
    rowId: string;
    optionId: string;
    nonce: number;
  } | null>(null);
  const [containerWidth, setContainerWidth] = useState(1120);
  const [resizingColKey, setResizingColKey] = useState<string | null>(null);
  const [atFloorColKey, setAtFloorColKey] = useState<string | null>(null);

  const shorthandRef = useRef<HTMLInputElement | null>(null);
  const gridBodyRef = useRef<HTMLTableSectionElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const pendingFocusQtyRowIdRef = useRef<string | null>(null);
  const pendingFocusDim1RowIdRef = useRef<string | null>(null);
  const lastSelectedRowIdxRef = useRef<number | null>(null);
  const liveWidthsRef = useRef<Record<string, number>>({});

  // Persist user column preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_GRID_COLS, JSON.stringify(visibleOptionCols));
    } catch { /* ignore */ }
  }, [visibleOptionCols]);
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_GRID_WIDTHS, JSON.stringify(colWidths));
    } catch { /* ignore */ }
  }, [colWidths]);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_GRID_PREFS);
      if (raw) {
        const parsed = JSON.parse(raw) as { showUnitInHeaders?: boolean; density?: 'ultra' | 'standard' };
        if (typeof parsed.showUnitInHeaders === 'boolean') setShowUnitInHeaders(parsed.showUnitInHeaders);
        if (parsed.density === 'ultra' || parsed.density === 'standard') setDensity(parsed.density);
      }
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY_GRID_PREFS,
        JSON.stringify({ showUnitInHeaders, density }),
      );
    } catch { /* ignore */ }
  }, [showUnitInHeaders, density]);

  // Measure scroll container width responsively (ResizeObserver + window resize fallback)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const syncWidth = () => {
      if (el.clientWidth > 200) setContainerWidth(el.clientWidth);
    };
    syncWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncWidth);
    return () => window.removeEventListener('resize', syncWidth);
  }, []);

  const compiledByRowId = useMemo(() => {
    const map = new Map<string, CompiledStudioRow>();
    for (const r of compiledPlan.rows) {
      map.set(r.studioRowId, r);
    }
    return map;
  }, [compiledPlan.rows]);

  const buildDefaultFlatDoorRow = React.useCallback(
    (
      index: number,
      defaults: StudioProjectDefaults | undefined,
      categoryOverride?: StudioFlatPanelSpec['productCategory'],
    ): StudioRow => {
      const cat = categoryOverride ?? defaults?.productCategory ?? 'DOOR';
      const labelBase =
        cat === 'DRAWER'
          ? 'کشو'
          : cat === 'PANEL'
            ? 'صفحه'
            : cat === 'GENERAL'
              ? 'قطعه'
              : 'درب';
      return {
        studioRowId: createRowId('row'),
        label: `${labelBase} ${index + 1}`,
        quantity: 1,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: cat,
          partName: `${labelBase} ${index + 1}`,
          widthMm: 450,
          heightMm: 720,
          ...(defaults?.thicknessMm ? { thicknessMm: defaults.thicknessMm } : {}),
          ...(defaults?.materialType ? { materialType: defaults.materialType } : {}),
          ...(defaults?.routeProfile ? { routeProfile: defaults.routeProfile } : {}),
          ...(defaults?.role ? { role: defaults.role } : {}),
        },
      };
    },
    [],
  );

  const handleAddFlatDoor = () => {
    addRow(buildDefaultFlatDoorRow(draft.rows.length, draft.projectDefaults));
  };

  const handleAddColumn = () => addRow(makeDefaultColumnRow(draft.projectDefaults?.thicknessMm ?? 18));
  const handleAddFilletedColumn = () =>
    addRow(
      createPresetRow('col_rect_filleted_r100', {
        rowId: createRowId('col-fillet'),
        thicknessMm: draft.projectDefaults?.thicknessMm ?? 18,
      }),
    );
  const handleAddCountertop = () => {
    const next = createQuickCountertopRow(createRowId('row'), draft.projectDefaults);
    pendingFocusQtyRowIdRef.current = next.studioRowId;
    addRow(next);
    setActiveRow(next.studioRowId);
    setMacroNotice('صفحه / کانتر ۳۶mm اضافه شد — برای برش سینک/گاز زیرمنوی تکمیلی را باز کنید.');
  };
  const handleAddLinearTrim = () => {
    const next = createPresetRow('trim_crown_three_step', { rowId: createRowId('trim') });
    addRow(next);
    setActiveRow(next.studioRowId);
    setMacroNotice('تاج / پاخور اضافه شد — برای تغییر نوع و طرح زیرمنوی تکمیلی را باز کنید.');
  };
  const handleAddCoffeeBarProject = () =>
    addRow(
      createPresetRow('coffee_bar_project_classic', {
        rowId: createRowId('coffeebar'),
        thicknessMm: draft.projectDefaults?.thicknessMm ?? 18,
      }),
    );
  const handleAddCurve = () => addRow(makeDefaultCurveRow());
  const handleAddHoodArch = () => addRow(createPresetRow('hood_canopy_convex', { rowId: createRowId('hood') }));

  const handleSubmitShorthand = (confirmAmbiguous = false, modeOverride?: ShorthandEntryMode) => {
    const activeMode = modeOverride ?? shorthandMode;
    const res = parseShorthandRowInput(shorthandInput, displayUnit, {
      rowOrder: draft.rows.length,
      defaultThicknessMm: draft.projectDefaults?.thicknessMm,
      partType: quickEntryType,
      entryMode: activeMode,
      confirmAmbiguous,
    });
    if (!res.ok) {
      setShorthandError(res.errorFa);
      setPendingAmbiguousInput(res.requiresConfirmation ? shorthandInput : null);
      return;
    }
    setShorthandError(null);
    setPendingAmbiguousInput(null);
    pendingFocusQtyRowIdRef.current = res.row.studioRowId;
    addRow(res.row);
    setShorthandInput('');
  };

  // Focus newly inserted row's quantity or dim1 cell cleanly
  useEffect(() => {
    if (!gridBodyRef.current) return;
    const targetDim1Id = pendingFocusDim1RowIdRef.current;
    if (targetDim1Id) {
      const dim1El = gridBodyRef.current.querySelector<HTMLInputElement>(
        `input[data-row-dim1="${targetDim1Id}"]`,
      );
      if (dim1El) {
        pendingFocusDim1RowIdRef.current = null;
        dim1El.focus();
        dim1El.select();
        dim1El.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        return;
      }
    }
    const targetId = pendingFocusQtyRowIdRef.current;
    if (!targetId) return;
    const qtyEl = gridBodyRef.current.querySelector<HTMLInputElement>(
      `input[data-row-qty="${targetId}"]`,
    );
    if (qtyEl) {
      pendingFocusQtyRowIdRef.current = null;
      qtyEl.focus();
      qtyEl.select();
    }
  }, [draft.rows]);

  useEffect(() => {
    const onFocusQtyEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ rowId?: string }>).detail;
      if (!detail?.rowId) return;
      pendingFocusQtyRowIdRef.current = detail.rowId;
      window.requestAnimationFrame(() => {
        const qtyEl = gridBodyRef.current?.querySelector<HTMLInputElement>(
          `input[data-row-qty="${detail.rowId}"]`,
        );
        if (qtyEl) {
          pendingFocusQtyRowIdRef.current = null;
          qtyEl.focus();
          qtyEl.select();
        }
      });
    };
    const onToggleBomEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ rowId?: string }>).detail;
      if (!detail?.rowId) return;
      setExpandedBomIds(prev => ({
        ...prev,
        [detail.rowId!]: !prev[detail.rowId!],
      }));
    };
    window.addEventListener('kardo:focus-row-qty', onFocusQtyEvent);
    window.addEventListener('kardo:toggle-bom', onToggleBomEvent);
    return () => {
      window.removeEventListener('kardo:focus-row-qty', onFocusQtyEvent);
      window.removeEventListener('kardo:toggle-bom', onToggleBomEvent);
    };
  }, []);

  // Global & non-conflicting shortcuts (reads freshest store state to prevent stale closures)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const liveStore = storeHook.getState();

      // Alt+Q -> Focus shorthand quick entry input
      if (e.altKey && (e.key === 'q' || e.key === 'Q' || e.code === 'KeyQ')) {
        e.preventDefault();
        shorthandRef.current?.focus();
        shorthandRef.current?.select();
        return;
      }

      // Alt+M -> Mirror / split macro with 3mm reveal
      if (e.altKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM')) {
        e.preventDefault();
        const result = applyMirrorSplitMacro(liveStore);
        setMacroNotice(result.messageFa);
        return;
      }

      // Alt+1..4 -> Global row creation / Smart Paste shortcuts (safe inside inputs)
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          const defs = liveStore.draft.projectDefaults;
          const cat = defs?.productCategory ?? 'DOOR';
          const lblBase =
            cat === 'DRAWER'
              ? 'کشو'
              : cat === 'PANEL'
                ? 'صفحه'
                : cat === 'GENERAL'
                  ? 'قطعه'
                  : 'درب';
          const nextRow: StudioRow = {
            studioRowId: createRowId('row'),
            label: `${lblBase} ${liveStore.draft.rows.length + 1}`,
            quantity: 1,
            kind: 'FLAT_PANEL',
            spec: {
              productCategory: cat,
              partName: `${lblBase} ${liveStore.draft.rows.length + 1}`,
              widthMm: 450,
              heightMm: 720,
              ...(defs?.thicknessMm ? { thicknessMm: defs.thicknessMm } : {}),
              ...(defs?.materialType ? { materialType: defs.materialType } : {}),
              ...(defs?.routeProfile ? { routeProfile: defs.routeProfile } : {}),
              ...(defs?.role ? { role: defs.role } : {}),
            },
          };
          liveStore.addRow(nextRow);
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          liveStore.addRow(makeDefaultColumnRow(liveStore.draft.projectDefaults?.thicknessMm ?? 18));
          return;
        }
        if (e.key === '3') {
          e.preventDefault();
          liveStore.addRow(makeDefaultCurveRow());
          return;
        }
        if (e.key === '4') {
          e.preventDefault();
          setSmartPasteOpen(true);
          return;
        }
      }

      // Single-key 1..4 MUST be strictly ignored inside form inputs/textareas/selects/contenteditable
      if (isEditableTarget(e.target)) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        const targetId = liveStore.activeRowId ?? liveStore.draft.rows[0]?.studioRowId;
        if (!targetId) return;
        const finishMap: Record<string, string> = {
          '1': 'POLYURETHANE',
          '2': 'MEMBRANE',
          '3': 'VENEER',
          '4': 'HIGHGLOSS',
        };
        const chosenFinish = finishMap[e.key];
        if (!chosenFinish) return;
        e.preventDefault();
        liveStore.updateRow(targetId, row => ({
          ...row,
          options: {
            ...(row.options ?? {}),
            'finish.coating': { state: 'VALUE', value: chosenFinish },
          },
        }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [storeHook]);

  const moveFocusGridCell = React.useCallback(
    (
      rowIdx: number,
      colIdx: number,
      dir: 'next' | 'prev' | 'up' | 'down' | 'left' | 'right',
    ) => {
      const tbody = gridBodyRef.current;
      if (!tbody) return;
      const getRowCells = (r: number) =>
        Array.from(
          tbody.querySelectorAll<HTMLElement>(`[data-grid-cell="true"][data-grid-row="${r}"]`),
        ).filter(el => !(el as HTMLInputElement).disabled);

      const rowCells = getRowCells(rowIdx);
      const curPos = rowCells.findIndex(el => Number(el.getAttribute('data-grid-col')) === colIdx);

      const focusEl = (el: HTMLElement | undefined) => {
        if (!el) return;
        el.focus();
        el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        if (el instanceof HTMLInputElement) el.select();
      };

      if (dir === 'next' || dir === 'left') {
        if (curPos >= 0 && rowCells[curPos + 1]) {
          focusEl(rowCells[curPos + 1]);
          return;
        }
        const nextRowCells = getRowCells(rowIdx + 1);
        if (nextRowCells.length > 0) {
          focusEl(nextRowCells[1] ?? nextRowCells[0]);
        }
        return;
      }

      if (dir === 'prev' || dir === 'right') {
        if (curPos > 0 && rowCells[curPos - 1]) {
          focusEl(rowCells[curPos - 1]);
          return;
        }
        const prevRowCells = getRowCells(rowIdx - 1);
        if (prevRowCells.length > 0) {
          focusEl(prevRowCells[prevRowCells.length - 1]);
        }
        return;
      }

      const targetRowIdx = dir === 'down' ? rowIdx + 1 : rowIdx - 1;
      const exactTarget = tbody.querySelector<HTMLElement>(
        `[data-grid-cell="true"][data-grid-row="${targetRowIdx}"][data-grid-col="${colIdx}"]`,
      );
      if (exactTarget) {
        focusEl(exactTarget);
      } else {
        const fallback = getRowCells(targetRowIdx)[0];
        focusEl(fallback);
      }
    },
    [],
  );

  const handleGoToNextPiece = React.useCallback(
    (fromRowIdx?: number) => {
      const liveStore = storeHook.getState();
      const rows = liveStore.draft.rows;
      const resolvedIdx =
        typeof fromRowIdx === 'number' && fromRowIdx >= 0
          ? fromRowIdx
          : rows.findIndex(r => r.studioRowId === liveStore.activeRowId);

      if (resolvedIdx >= 0 && resolvedIdx + 1 < rows.length) {
        const nextRow = rows[resolvedIdx + 1]!;
        liveStore.setActiveRow(nextRow.studioRowId);
        window.requestAnimationFrame(() => {
          const targetEl = gridBodyRef.current?.querySelector<HTMLInputElement>(
            `input[data-row-dim1="${nextRow.studioRowId}"]`,
          );
          if (targetEl) {
            targetEl.focus();
            targetEl.select();
            targetEl.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
          }
        });
        return;
      }

      const sourceRow = resolvedIdx >= 0 ? rows[resolvedIdx] : rows[rows.length - 1];
      let nextRow: StudioRow;
      if (sourceRow?.kind === 'COLUMN') {
        nextRow = makeDefaultColumnRow(liveStore.draft.projectDefaults?.thicknessMm ?? 18);
      } else if (sourceRow?.kind === 'CURVE_ARCH') {
        nextRow = makeDefaultCurveRow();
      } else {
        const srcCat =
          sourceRow?.kind === 'FLAT_PANEL'
            ? (sourceRow.spec as StudioFlatPanelSpec).productCategory
            : undefined;
        nextRow = buildDefaultFlatDoorRow(
          rows.length,
          liveStore.draft.projectDefaults,
          srcCat ?? liveStore.draft.projectDefaults?.productCategory,
        );
      }
      pendingFocusDim1RowIdRef.current = nextRow.studioRowId;
      liveStore.addRow(nextRow);
      liveStore.setActiveRow(nextRow.studioRowId);
    },
    [storeHook, buildDefaultFlatDoorRow],
  );

  const handleCellEnterAdvance = React.useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIdx: number,
      colIdx: number,
    ) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        moveFocusGridCell(rowIdx, colIdx, e.shiftKey ? 'prev' : 'next');
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocusGridCell(rowIdx, colIdx, e.key === 'ArrowDown' ? 'down' : 'up');
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      handleGoToNextPiece(rowIdx);
    },
    [moveFocusGridCell, handleGoToNextPiece],
  );

  const handleQtyKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        moveFocusGridCell(rowIdx, 3, e.shiftKey ? 'prev' : 'next');
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleGoToNextPiece(rowIdx);
        return;
      }
      handleCellEnterAdvance(e, rowIdx, 3);
    },
    [handleCellEnterAdvance, moveFocusGridCell, handleGoToNextPiece],
  );

  const handleChangeFieldDefault = React.useCallback(
    (optionId: string, nextVal: OptionValue<unknown>) => {
      const prevDefaults = storeHook.getState().draft.projectDefaults ?? {};
      if (optionId === 'spec.productCategory') {
        updateProjectDefaults({
          productCategory:
            nextVal.state === 'VALUE' && typeof nextVal.value === 'string'
              ? (nextVal.value as StudioProjectDefaults['productCategory'])
              : undefined,
        });
        return;
      }
      if (optionId === 'spec.materialType') {
        updateProjectDefaults({
          materialType:
            nextVal.state === 'VALUE' && typeof nextVal.value === 'string' && nextVal.value
              ? nextVal.value
              : undefined,
        });
        return;
      }
      if (optionId === 'spec.role') {
        updateProjectDefaults({
          role:
            nextVal.state === 'VALUE' && typeof nextVal.value === 'string'
              ? (nextVal.value as MaterialRole)
              : undefined,
        });
        return;
      }
      if (optionId === 'spec.routeProfile') {
        updateProjectDefaults({
          routeProfile:
            nextVal.state === 'VALUE' && typeof nextVal.value === 'string' && nextVal.value !== 'auto'
              ? (nextVal.value as StudioProjectDefaults['routeProfile'])
              : undefined,
        });
        return;
      }

      const patch: Partial<StudioProjectDefaults> = {
        options: {
          ...(prevDefaults.options ?? {}),
          [optionId]: nextVal,
        },
      };
      if (optionId === 'edge.bandsMm') {
        patch.edgeBandsMm = nextVal as StudioProjectDefaults['edgeBandsMm'];
      } else if (optionId === 'allowance.pressOversizePerSideMm') {
        patch.pressOversizePerSideMm = nextVal as OptionValue<number>;
      } else if (optionId === 'allowance.cncTrimOversizePerSideMm') {
        patch.cncTrimOversizePerSideMm = nextVal as OptionValue<number>;
      } else if (optionId === 'allowance.ignoreUnderMm') {
        patch.ignoreUnderMm = nextVal as OptionValue<number>;
      }
      updateProjectDefaults(patch);
    },
    [storeHook, updateProjectDefaults],
  );

  const handleChangeRowOption = React.useCallback(
    (rowId: string, optionId: string, nextVal: OptionValue<unknown>) => {
      const defaults = storeHook.getState().draft.projectDefaults;
      updateRow(rowId, cur => applyRowOptionPatch(cur, optionId, nextVal, defaults));
    },
    [storeHook, updateRow],
  );

  const handleLiveNumberText = React.useCallback(
    (colKey: string, text: string) => {
      const spec = getGridColSpec(colKey);
      if (!spec.resizable) return;
      const needed = Math.min(
        spec.maxWidth,
        Math.max(spec.baseMinWidth, measureGridTextPx(text) + 18),
      );
      const cur = liveWidthsRef.current[colKey] ?? spec.idealWidth;
      if (needed > cur) {
        setColWidths(prev => (prev[colKey] && prev[colKey]! >= needed ? prev : { ...prev, [colKey]: needed }));
      }
    },
    [],
  );

  const activeColKeys = useMemo(
    () => [
      'select',
      'expand',
      'title',
      'dim1',
      'dim2',
      'dim3',
      'qty',
      ...visibleOptionCols.filter(id => Boolean(GRID_INLINE_OPTION_BY_ID[id])),
      'cutDims',
      'dfm',
      'actions',
    ],
    [visibleOptionCols],
  );

  const fitLayout = useMemo(
    () =>
      computeFitToViewportColumnWidths({
        colKeys: activeColKeys,
        containerWidth,
        userWidths: colWidths,
        userHasOverflowed,
        rows: draft.rows,
        draft,
        displayUnit,
        compiledByRowId,
      }),
    [activeColKeys, containerWidth, colWidths, userHasOverflowed, draft, displayUnit, compiledByRowId],
  );
  liveWidthsRef.current = fitLayout.widths;

  const totalColSpan = activeColKeys.length;

  const applyColumnPreset = React.useCallback((preset: ColumnPresetId) => {
    setVisibleOptionCols([...COLUMN_PRESETS[preset]]);
    setActivePreset(preset);
    setUserHasOverflowed(false);
  }, []);

  const fitAllColumnsToViewport = React.useCallback(() => {
    setColWidths({});
    setUserHasOverflowed(false);
    setMacroNotice('عرض همه ستون‌ها بدون اسکرول افقی متناسب‌سازی شد.');
  }, []);

  const autoFitSingleColumn = React.useCallback(
    (colKey: string) => {
      const fit = computeGridColumnAutoFitPx(colKey, draft.rows, draft, displayUnit, compiledByRowId);
      setColWidths(prev => ({ ...prev, [colKey]: fit }));
      setMacroNotice(`عرض ستون «${getGridColSpec(colKey).labelFa}» روی ${fit}px تنظیم شد.`);
    },
    [draft, displayUnit, compiledByRowId],
  );

  const startColumnResize = React.useCallback(
    (e: React.MouseEvent<HTMLDivElement>, colKey: string) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const spec = getGridColSpec(colKey);
      if (!spec.resizable) return;
      const startX = e.clientX;
      const startWidth = fitLayout.widths[colKey] ?? spec.idealWidth;
      const floorPx =
        fitLayout.floors[colKey] ??
        computeGridColumnFloorPx(colKey, draft.rows, draft, displayUnit, compiledByRowId);
      const tableEl = tableRef.current;
      const colEl = tableEl?.querySelector<HTMLTableColElement>(`col[data-col-key="${colKey}"]`);
      const otherSum = activeColKeys
        .filter(k => k !== colKey)
        .reduce((acc, k) => acc + (fitLayout.widths[k] ?? 60), 0);
      let lastWidth = startWidth;

      setResizingColKey(colKey);
      const onMove = (ev: MouseEvent) => {
        const delta = startX - ev.clientX; // RTL: dragging left widens
        const rawNext = Math.round(startWidth + delta);
        const clamped = Math.max(floorPx, Math.min(spec.maxWidth, rawNext));
        lastWidth = clamped;
        if (rawNext < floorPx) {
          setAtFloorColKey(colKey);
        } else {
          setAtFloorColKey(null);
        }
        if (colEl) colEl.style.width = `${clamped}px`;
        if (tableEl) tableEl.style.width = `${otherSum + clamped}px`;
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        setResizingColKey(null);
        setAtFloorColKey(null);
        setUserHasOverflowed(true);
        setColWidths(prev => ({ ...prev, [colKey]: lastWidth }));
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [fitLayout, draft, displayUnit, compiledByRowId, activeColKeys],
  );

  // Listen for actions dispatched from StudioContextMenu (Right-Click)
  useEffect(() => {
    const onGridAction = (ev: Event) => {
      const detail = (ev as CustomEvent<StudioGridActionDetail>).detail;
      if (!detail) return;
      const liveStore = storeHook.getState();

      switch (detail.type) {
        case 'openOptionCell':
          setOpenCellRequest({
            rowId: detail.rowId,
            optionId: detail.optionId,
            nonce: Date.now(),
          });
          return;
        case 'pasteColumnAll': {
          const c = getStudioGridClipboard();
          if (detail.optionId === 'column.caps' && c?.kind === 'column_caps') {
            const targetIds = liveStore.draft.rows
              .filter(r => r.kind === 'COLUMN')
              .map(r => r.studioRowId);
            if (targetIds.length === 0) return;
            liveStore.updateRowsBulk(targetIds, cur =>
              applyRowOptionPatch(
                cur,
                'column.caps',
                { state: 'VALUE', value: c.platesConfig },
                liveStore.draft.projectDefaults,
              ),
            );
            setMacroNotice(`تنظیمات سقف/کف روی ${targetIds.length} ستون اعمال شد.`);
            return;
          }
          if (!c || c.kind !== 'option' || c.optionId !== detail.optionId) {
            setMacroNotice('ابتدا یک مقدار هم‌نوع از همین ستون کپی کنید.');
            return;
          }
          const targetIds = liveStore.draft.rows
            .filter(r => isOptionApplicableToRow(r, detail.optionId))
            .map(r => r.studioRowId);
          if (targetIds.length === 0) return;
          liveStore.updateRowsBulk(targetIds, cur =>
            applyRowOptionPatch(cur, detail.optionId, c.value, liveStore.draft.projectDefaults),
          );
          setMacroNotice(`مقدار کپی‌شده روی ${targetIds.length} ردیف اعمال شد.`);
          return;
        }
        case 'resetColumnAll': {
          const targetIds = liveStore.draft.rows
            .filter(r => isOptionApplicableToRow(r, detail.optionId))
            .map(r => r.studioRowId);
          if (targetIds.length === 0) return;
          liveStore.updateRowsBulk(targetIds, cur =>
            applyRowOptionPatch(cur, detail.optionId, { state: 'INHERITED' }, liveStore.draft.projectDefaults),
          );
          setMacroNotice(`کل ستون به پیش‌فرض پروژه بازنشانی شد.`);
          return;
        }
        case 'moveColumn':
          setVisibleOptionCols(prev => {
            const idx = prev.indexOf(detail.colKey);
            const next = idx + detail.delta;
            if (idx < 0 || next < 0 || next >= prev.length) return prev;
            const copy = [...prev];
            [copy[idx], copy[next]] = [copy[next]!, copy[idx]!];
            setActivePreset('custom');
            return copy;
          });
          return;
        case 'hideColumn':
          setVisibleOptionCols(prev => prev.filter(x => x !== detail.colKey));
          setActivePreset('custom');
          setUserHasOverflowed(false);
          setMacroNotice(`ستون «${getGridColSpec(detail.colKey).labelFa}» به زیرمنوی تکمیلی منتقل شد.`);
          return;
        case 'autoFitColumn':
          autoFitSingleColumn(detail.colKey);
          return;
        case 'fitAllColumns':
          fitAllColumnsToViewport();
          return;
        case 'openColumnManager':
          setSettingsTab('fields');
          setSettingsOpen(true);
          return;
        case 'openSettings':
          setSettingsOpen(true);
          return;
        case 'openSelectiveCopy': {
          const targetRow = liveStore.draft.rows.find(r => r.studioRowId === detail.rowId);
          if (targetRow) setCopyPopoverRow(targetRow);
          return;
        }
        case 'openRowDetails':
          setExpandedBomIds(prev => ({ ...prev, [detail.rowId]: true }));
          window.requestAnimationFrame?.(() => {
            const rows = gridBodyRef.current?.querySelectorAll<HTMLElement>('[data-row-id]');
            Array.from(rows ?? []).find(el => el.dataset.rowId === detail.rowId)
              ?.scrollIntoView?.({ block: 'start', inline: 'nearest' });
          });
          return;
        case 'toggleExpandedDrawer':
          setExpandedBomIds(prev => ({ ...prev, [detail.rowId]: !prev[detail.rowId] }));
          return;
      }
    };
    window.addEventListener('kardo:grid-action', onGridAction);
    return () => window.removeEventListener('kardo:grid-action', onGridAction);
  }, [storeHook, autoFitSingleColumn, fitAllColumnsToViewport]);

  const toggleSelectRow = React.useCallback(
    (rowId: string, checked: boolean, shiftKey = false) => {
      const state = storeHook.getState();
      const rows = state.draft.rows;
      const currentSelected = state.selectedRowIds;
      const clickedIdx = rows.findIndex(r => r.studioRowId === rowId);

      if (shiftKey && lastSelectedRowIdxRef.current !== null && clickedIdx >= 0) {
        const start = Math.min(lastSelectedRowIdxRef.current, clickedIdx);
        const end = Math.max(lastSelectedRowIdxRef.current, clickedIdx);
        const rangeIds = rows.slice(start, end + 1).map(r => r.studioRowId);
        if (checked) {
          setSelectedRows(Array.from(new Set([...currentSelected, ...rangeIds])));
        } else {
          const rangeSet = new Set(rangeIds);
          setSelectedRows(currentSelected.filter(id => !rangeSet.has(id)));
        }
        lastSelectedRowIdxRef.current = clickedIdx;
        return;
      }

      if (checked) {
        setSelectedRows(Array.from(new Set([...currentSelected, rowId])));
      } else {
        setSelectedRows(currentSelected.filter(id => id !== rowId));
      }
      if (clickedIdx >= 0) {
        lastSelectedRowIdxRef.current = clickedIdx;
      }
    },
    [storeHook, setSelectedRows],
  );

  const handleToggleExpandBom = React.useCallback((rowId: string) => {
    setExpandedBomIds(prev => ({
      ...prev,
      [rowId]: !prev[rowId],
    }));
  }, []);

  const handleToggleDfmRow = React.useCallback(
    (rowId: string, issues: DfmIssue[]) => {
      setActiveRow(rowId);
      setOpenDfmRowId(prev => (prev === rowId ? null : rowId));
      onInspectDfm?.(rowId, issues);
    },
    [setActiveRow, onInspectDfm],
  );

  const handleDuplicateGridRow = React.useCallback(
    (rowId: string) => {
      duplicateRow(rowId, createRowId('row'));
    },
    [duplicateRow],
  );

  const handleDeleteGridRow = React.useCallback(
    (rowId: string) => {
      deleteRows([rowId]);
    },
    [deleteRows],
  );

  const toggleSelectAll = (checked: boolean) => {
    setSelectedRows(checked ? draft.rows.map(r => r.studioRowId) : []);
  };

  const allSelected = draft.rows.length > 0 && selectedRowIds.length === draft.rows.length;
  const multiSelected = selectedRowIds.length > 1;

  useEffect(() => {
    if (!multiSelected) {
      setActiveBulkStrip(null);
    }
  }, [multiSelected]);

  const mixedFinish = multiSelected
    ? getMixedSelectionState('finish.coating', selectedRowIds)
    : null;
  const mixedRal = multiSelected ? getMixedSelectionState('finish.ralColor', selectedRowIds) : null;
  const mixedHinge = multiSelected
    ? getMixedSelectionState('hardware.hingeSide', selectedRowIds)
    : null;

  const activeRow = draft.rows.find(r => r.studioRowId === activeRowId) ?? null;

  const handleDimensionMmUpdate = useRowDimensionUpdate(storeHook);

  return (
    <section
      dir="rtl"
      data-testid="studio-command-grid"
      className={`flex h-full flex-col ${CAD_THEME.panelBg}`}
    >
      {/* Bottom Split Tabs: Tab 1 "درخت طراحی لت‌ها" | Tab 2 "BOM تولیدی" */}
      <div className="flex min-h-[26px] shrink-0 items-center justify-between gap-2 border-b border-[#141517] bg-[#212226] px-2 py-0.5 text-[9.5px]">
        <div role="tablist" aria-label="تب‌های جدول استودیو" className="inline-flex h-[22px] items-center gap-0.5">
          <button
            type="button"
            role="tab"
            aria-selected={activeBottomTab === 'staves_tree'}
            data-testid="bottom-tab-staves_tree"
            onClick={() => setActiveBottomTab('staves_tree')}
            className={`h-[22px] rounded-[2px] border px-2 text-[9.5px] font-medium transition ${
              activeBottomTab === 'staves_tree' ? CAD_THEME.pillActive : CAD_THEME.pillIdle
            }`}
          >
            درخت طراحی لت‌ها
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeBottomTab === 'bom_table'}
            data-testid="bottom-tab-bom_table"
            onClick={() => setActiveBottomTab('bom_table')}
            className={`h-[22px] rounded-[2px] border px-2 text-[9.5px] font-medium transition ${
              activeBottomTab === 'bom_table' ? CAD_THEME.pillActive : CAD_THEME.pillIdle
            }`}
          >
            BOM تولیدی ({compiledPlan.bomItems.length})
          </button>
        </div>

        <span className="text-[9px] text-[#8d939e]">
          {activeBottomTab === 'bom_table'
            ? 'خروجی تجمیع‌شده قطعات، مسیر تولید و برش‌لیست'
            : 'ورود سریع، درخت لت‌ها و کنترل گروهی'}
        </span>
      </div>

      {activeBottomTab === 'bom_table' ? (
        <StudioBomTableTab />
      ) : (
        <>
      {/* Top Command Toolbar: Shorthand Entry + Icon-First Quick Add & Macros + Hover Tooltips */}
      <div className="flex min-h-[28px] shrink-0 flex-nowrap items-center justify-between gap-1.5 overflow-x-auto whitespace-nowrap border-b border-[#141517] bg-[#303237] px-2 py-0.5 text-[9.5px]">
        <div className="flex shrink-0 flex-nowrap items-center gap-1">
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSubmitShorthand();
            }}
            className="flex shrink-0 items-center gap-1"
          >
            <div className="inline-flex h-[22px] items-center rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] p-0.5 text-[9px]">
              <CadTip label="ورود قطعه تخت یا درب">
                <button
                  type="button"
                  data-testid="shorthand-mode-flat"
                  aria-pressed={shorthandMode === 'FLAT'}
                  onClick={() => {
                    setShorthandMode('FLAT');
                    setPendingAmbiguousInput(null);
                    setShorthandError(null);
                  }}
                  className={`rounded-[2px] px-1.5 py-px transition ${
                    shorthandMode === 'FLAT'
                      ? 'bg-[#114c86] font-semibold text-white'
                      : 'text-[#9fa5b0] hover:text-[#e1e3e8]'
                  }`}
                >
                  تخت
                </button>
              </CadTip>
              <CadTip label="ورود حجم کامل سه‌بعدی (L×D×H)">
                <button
                  type="button"
                  data-testid="shorthand-mode-volume"
                  aria-pressed={shorthandMode === 'VOLUME'}
                  onClick={() => {
                    setShorthandMode('VOLUME');
                    setPendingAmbiguousInput(null);
                    setShorthandError(null);
                  }}
                  className={`rounded-[2px] px-1.5 py-px transition ${
                    shorthandMode === 'VOLUME'
                      ? 'bg-[#114c86] font-semibold text-white'
                      : 'text-[#9fa5b0] hover:text-[#e1e3e8]'
                  }`}
                >
                  حجمی
                </button>
              </CadTip>
            </div>
            <select
              aria-label="نوع قطعه ورود سریع"
              data-testid="quick-entry-type-select"
              value={quickEntryType}
              onChange={e => setQuickEntryType(e.target.value as QuickEntryPartType)}
              className="h-[22px] rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1.5 text-[9.5px] font-medium text-[#e1e3e8] focus:border-[#2f7fe0] focus:outline-none"
            >
              {QUICK_ENTRY_TYPE_OPTIONS.map(opt => (
                <option key={opt.type} value={opt.type} className="bg-[#212226] text-[#e1e3e8]">
                  {opt.labelFa}
                </option>
              ))}
            </select>
            <input
              ref={shorthandRef}
              type="text"
              data-testid="quick-entry-shorthand-input"
              aria-label="ورود سریع شورت‌هند"
              value={shorthandInput}
              onChange={e => {
                setShorthandInput(e.target.value);
                if (shorthandError) setShorthandError(null);
                if (pendingAmbiguousInput) setPendingAmbiguousInput(null);
              }}
              placeholder={
                shorthandMode === 'VOLUME'
                  ? displayUnit === 'cm'
                    ? 'باکس: 80*55*72*1 (L×D×H)'
                    : 'باکس: 800*550*720*1 (L×D×H)'
                  : quickEntryType === 'COLUMN'
                    ? displayUnit === 'cm'
                      ? 'ستون: 30 240 1 8ضلع'
                      : 'ستون: 300*2400*1'
                    : quickEntryType === 'CURVE_ARCH'
                      ? displayUnit === 'cm'
                        ? 'قوس: 36 35 1'
                        : 'قوس: 360*350*1'
                      : displayUnit === 'cm'
                        ? 'ورود سریع: 40 72 2 چ (سانتی‌متر)'
                        : 'ورود سریع: 400*716*2 چ (میلی‌متر)'
              }
              className="h-[22px] w-40 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-2 text-[9.5px] text-[#e1e3e8] placeholder:text-[#6d737f] focus:border-[#2f7fe0] focus:outline-none"
            />
            <CadTip label="درج ردیف شورت‌هند" shortcut="Enter" side="top">
              <button
                type="submit"
                aria-label="درج"
                className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#2f7fe0] bg-[#1f6fd0] text-white hover:bg-[#2f7fe0]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </CadTip>
          </form>

          <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

          <CadTip label="افزودن درب/پنل" shortcut="Alt+1" side="top">
            <button
              type="button"
              aria-label="درب"
              onClick={handleAddFlatDoor}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <DoorClosed className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="ثبت و رفتن به اندازه بعدی (با Tab به فیلد بعدی بروید)" shortcut="Enter" side="top">
            <button
              type="button"
              data-testid="grid-next-piece-btn"
              aria-label="اندازه بعدی"
              onClick={() => handleGoToNextPiece()}
              className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[2px] border border-[#2f7fe0]/70 bg-[#114c86]/75 px-1.5 text-[9.5px] font-semibold text-white hover:bg-[#114c86]"
            >
              <CornerDownLeft className="h-3 w-3" />
              <span>اندازه بعدی</span>
            </button>
          </CadTip>
          <CadTip label="افزودن ستون لته‌ای" shortcut="Alt+2" side="top">
            <button
              type="button"
              data-testid="grid-add-column-btn"
              aria-label="ستون لته‌ای"
              onClick={handleAddColumn}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <Hexagon className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="افزودن ستون مستطیلی گوشه‌گرد / فیلت‌دار R100" side="top">
            <button
              type="button"
              data-testid="grid-add-filleted-col-btn"
              aria-label="ستون فیلت"
              onClick={handleAddFilletedColumn}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <Box className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="افزودن صفحه / کانتر (۳۶mm)" side="top">
            <button
              type="button"
              data-testid="grid-add-countertop-btn"
              aria-label="صفحه / کانتر"
              onClick={handleAddCountertop}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#2f7fe0]/70 hover:bg-[#36383e] hover:text-white"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="افزودن تاج / پاخور / زیرچراغی" side="top">
            <button
              type="button"
              data-testid="grid-add-linear-trim-btn"
              aria-label="تاج / پاخور"
              onClick={handleAddLinearTrim}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#2f7fe0]/70 hover:bg-[#36383e] hover:text-white"
            >
              <LayoutPanelTop className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="افزودن مونتاژ خالی" side="top">
            <button type="button" data-testid="grid-add-blank-assembly-btn" aria-label="افزودن مونتاژ خالی"
              onClick={addBlankAssembly}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#2f7fe0]">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="افزودن پروژه ترکیبی کافی‌بار" side="top">
            <button
              type="button"
              data-testid="grid-add-coffeebar-btn"
              aria-label="کافی‌بار"
              onClick={handleAddCoffeeBarProject}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <Coffee className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="افزودن هلال هود" side="top">
            <button
              type="button"
              aria-label="هلال هود"
              onClick={handleAddHoodArch}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <Spline className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="افزودن قوس" shortcut="Alt+3" side="top">
            <button
              type="button"
              aria-label="قوس"
              onClick={handleAddCurve}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <CircleDot className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="درج هوشمند از اکسل (Smart Paste)" shortcut="Alt+4" side="top">
            <button
              type="button"
              aria-label="اکسل / Smart Paste"
              onClick={() => setSmartPasteOpen(true)}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
            </button>
          </CadTip>
        </div>

        {/* Macros Toolbar + Unit + Clipboard Pill + Presets + Fit + Column Manager + Settings */}
        <div className="flex shrink-0 flex-nowrap items-center gap-1">
          {/* Inline Unit Switcher directly beside + درج */}
          <div
            className="inline-flex h-[22px] items-center rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] p-0.5 text-[9px]"
            role="group"
            aria-label="واحد جدول ورود سریع"
          >
            <button
              type="button"
              data-testid="grid-unit-mm"
              aria-pressed={displayUnit === 'mm'}
              onClick={() => setDisplayUnit('mm')}
              className={`rounded-[2px] px-1.5 py-px transition ${
                displayUnit === 'mm'
                  ? 'bg-[#114c86] font-semibold text-white'
                  : 'text-[#9fa5b0] hover:text-[#e1e3e8]'
              }`}
            >
              mm
            </button>
            <button
              type="button"
              data-testid="grid-unit-cm"
              aria-pressed={displayUnit === 'cm'}
              onClick={() => setDisplayUnit('cm')}
              className={`rounded-[2px] px-1.5 py-px transition ${
                displayUnit === 'cm'
                  ? 'bg-[#114c86] font-semibold text-white'
                  : 'text-[#9fa5b0] hover:text-[#e1e3e8]'
              }`}
            >
              cm
            </button>
          </div>

          {/* Project-level Packing Default (inherited by all rows unless overridden) */}
          <select
            aria-label="بسته‌بندی کل سفارش"
            data-testid="grid-project-packing-select"
            value={
              draft.projectDefaults?.options?.['packing.level']?.state === 'VALUE' &&
              typeof draft.projectDefaults.options['packing.level'].value === 'string'
                ? draft.projectDefaults.options['packing.level'].value
                : 'none'
            }
            onChange={e => {
              const nextVal = e.target.value;
              updateProjectDefaults({
                options: {
                  'packing.level': { state: 'VALUE', value: nextVal },
                },
              });
              setMacroNotice(
                nextVal === 'none'
                  ? 'بسته‌بندی پیش‌فرض کل سفارش: ندارد'
                  : nextVal === 'standard'
                    ? 'بسته‌بندی پیش‌فرض کل سفارش: استاندارد'
                    : 'بسته‌بندی پیش‌فرض کل سفارش: ویژه',
              );
            }}
            className="h-[22px] rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[9px] text-[#d9dde4] focus:border-[#2f7fe0] focus:outline-none"
          >
            <option value="none" className="bg-[#212226] text-[#e1e3e8]">
              بسته: ندارد
            </option>
            <option value="standard" className="bg-[#212226] text-[#e1e3e8]">
              بسته: استاندارد
            </option>
            <option value="premium" className="bg-[#212226] text-[#e1e3e8]">
              بسته: ویژه
            </option>
          </select>

          {clipboard && (
            <div
              data-testid="grid-clipboard-pill"
              className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#5bb872]/60 bg-[#5bb872]/15 px-1.5 text-[9.5px] text-[#86efac]"
            >
              <span className="max-w-[110px] truncate">{clipboard.labelFa}</span>
              <button
                type="button"
                aria-label="پاک کردن حافظه کپی"
                onClick={() => setStudioGridClipboard(null)}
                className="text-[#fca5a5] hover:text-white"
              >
                ×
              </button>
            </div>
          )}

          <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

          <div className="inline-flex h-[22px] items-center rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] p-0.5 text-[9px]">
            {(
              [
                ['compact', 'فشرده'],
                ['default', 'پیش‌فرض'],
                ['decor', 'دکور'],
                ['countertop', 'صفحه'],
                ['full', 'کامل'],
              ] as const
            ).map(([presetId, labelFa]) => (
              <button
                key={presetId}
                type="button"
                data-testid={`grid-preset-${presetId}`}
                onClick={() => applyColumnPreset(presetId)}
                className={`rounded-[2px] px-1.5 py-px transition ${
                  activePreset === presetId
                    ? 'bg-[#114c86] font-semibold text-white'
                    : 'text-[#9fa5b0] hover:text-[#e1e3e8]'
                }`}
              >
                {labelFa}
              </button>
            ))}
          </div>

          <CadTip label="فیت هوشمند همه ستون‌ها بدون اسکرول افقی" side="top">
            <button
              type="button"
              data-testid="grid-fit-all-btn"
              aria-label="فیت ستون‌ها"
              onClick={fitAllColumnsToViewport}
              className="inline-flex h-[22px] shrink-0 items-center gap-0.5 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 text-[9.5px] text-[#d9dde4] hover:border-[#2f7fe0]/70 hover:bg-[#36383e]"
            >
              <span className="font-mono text-[#7dd3fc]">↔</span>
              <span>فیت</span>
            </button>
          </CadTip>

          {/* Unified Table, Fields & Per-Field Defaults Settings Popover */}
          <StudioGridSettingsPopover
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            activeTab={settingsTab}
            onTabChange={setSettingsTab}
            visibleOptionCols={visibleOptionCols}
            onChangeVisibleOptionCols={setVisibleOptionCols}
            activePreset={activePreset}
            onApplyPreset={applyColumnPreset}
            onMarkCustomPreset={() => setActivePreset('custom')}
            onClearOverflow={() => setUserHasOverflowed(false)}
            onChangeColWidth={(colId, nextW) =>
              setColWidths(prev => ({ ...prev, [colId]: nextW }))
            }
            fitWidths={fitLayout.widths}
            fitFloors={fitLayout.floors}
            onFitAllColumns={fitAllColumnsToViewport}
            showUnitInHeaders={showUnitInHeaders}
            onChangeShowUnitInHeaders={setShowUnitInHeaders}
            density={density}
            onChangeDensity={setDensity}
            displayUnit={displayUnit}
            projectDefaults={draft.projectDefaults ?? {}}
            onChangeThicknessDefault={t => updateProjectDefaults({ thicknessMm: t })}
            onChangeFieldDefault={handleChangeFieldDefault}
          />

          <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

          <CadTip label="تقسیم درب به دو لنگه قرینه با درز ۳mm" shortcut="Alt+M" side="top">
            <button
              type="button"
              aria-label="زوج‌لنگه (Alt+M)"
              onClick={() => setMacroNotice(applyMirrorSplitMacro(store).messageFa)}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          <CadTip label="تقسیم ارتفاع پنل به ۳ پیشانی کشو" side="top">
            <button
              type="button"
              aria-label="تقسیم ۳ کشو"
              onClick={() => setMacroNotice(applyDrawerStackSplitterMacro(store, 3).messageFa)}
              className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white"
            >
              <Rows3 className="h-3.5 w-3.5" />
            </button>
          </CadTip>
          {activeRow?.kind === 'COLUMN' && (
            <CadTip label="کپی طرح وجه فعال روی همه وجوه ستون" side="top">
              <button
                type="button"
                aria-label="کپی به همه وجوه"
                onClick={() => setMacroNotice(applyCopyFaceToAllFacesMacro(store).messageFa)}
                className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 text-[9.5px] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e]"
              >
                <Wand2 className="h-3 w-3 text-[#9fa5b0]" />
                <span>کپی به همه وجوه</span>
              </button>
            </CadTip>
          )}
        </div>
      </div>

      {shorthandError && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-300">
          <span>{shorthandError}</span>
          {pendingAmbiguousInput !== null && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="shorthand-confirm-btn"
                onClick={() => handleSubmitShorthand(true, 'VOLUME')}
                className="rounded border border-teal-400/50 bg-teal-600/30 px-2 py-0.5 text-[11px] font-semibold text-teal-100 hover:bg-teal-600/50"
              >
                تأیید و ثبت باکس حجمی (L×D×H)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingAmbiguousInput(null);
                  setShorthandError(null);
                }}
                className="rounded border border-slate-600 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
              >
                لغو
              </button>
            </div>
          )}
        </div>
      )}

      {lockBlockedMessage && (
        <div
          data-testid="grid-lock-blocked-banner"
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-950/40 px-3 py-1 text-xs text-amber-200"
        >
          <span>{lockBlockedMessage}</span>
          <button
            type="button"
            onClick={() => clearLockBlockedMessage()}
            className="text-[11px] text-amber-300 hover:text-white"
          >
            بستن
          </button>
        </div>
      )}

      {macroNotice && (
        <div
          data-testid="macro-notice"
          className="flex items-center justify-between border-b border-sky-500/30 bg-sky-950/40 px-3 py-1 text-xs text-sky-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            {macroNotice}
          </span>
          <button
            type="button"
            onClick={() => setMacroNotice(null)}
            className="text-[11px] text-slate-400 hover:text-white"
          >
            بستن
          </button>
        </div>
      )}

      {/* Multi-Select Monochrome Icon-First Bulk Edit Bar + Inline Sub-Strip */}
      {multiSelected && (
        <div className="shrink-0 border-b border-[#141517] bg-[#24262b] text-[9.5px]">
          <div
            data-testid="bulk-edit-bar"
            className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-1.5 py-0.5 font-semibold text-white">
                <SlidersHorizontal className="h-3 w-3" />
                ویرایش گروهی ({selectedRowIds.length} ردیف)
              </span>

              {/* Coating Mixed Badge + Bulk Picker */}
              <div className="flex items-center gap-1">
                <span className="text-[#9fa5b0]">پوشش:</span>
                {mixedFinish?.kind === 'MIXED' ? (
                  <span
                    data-testid="bulk-mixed-finish-badge"
                    className="rounded-[2px] border border-[#d89b38]/40 bg-[#d89b38]/15 px-1.5 py-0.5 text-[10px] text-[#f3c677]"
                  >
                    چندمقداره ({mixedFinish.distinctCount})
                  </span>
                ) : (
                  <span
                    data-testid="bulk-uniform-finish-badge"
                    className="rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1.5 py-0.5 text-[10px] text-[#e1e3e8]"
                  >
                    {formatUniformOptionValue(mixedFinish?.value, 'ارث‌بری')}
                  </span>
                )}
                <select
                  aria-label="تغییر گروهی پوشش"
                  defaultValue=""
                  onChange={e => {
                    if (!e.target.value) return;
                    updateRowsBulk(selectedRowIds, r => ({
                      ...r,
                      options: {
                        ...(r.options ?? {}),
                        'finish.coating': { state: 'VALUE', value: e.target.value },
                      },
                    }));
                  }}
                  className="h-6 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1.5 py-0.5 text-[10.5px] text-[#e1e3e8]"
                >
                  <option value="">اعمال پوشش...</option>
                  {FINISH_CHOICES.map(f => (
                    <option key={f.value} value={f.value}>
                      {f.labelFa}
                    </option>
                  ))}
                </select>
              </div>

              {/* RAL Mixed Indicator */}
              <div className="flex items-center gap-1">
                <span className="text-[#9fa5b0]">RAL:</span>
                <span
                  className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] ${
                    mixedRal?.kind === 'MIXED'
                      ? 'border-[#d89b38]/40 bg-[#d89b38]/15 text-[#f3c677]'
                      : 'border-[#3c3e45] bg-[#1d1e21] text-[#e1e3e8]'
                  }`}
                >
                  {mixedRal?.kind === 'MIXED'
                    ? `چندمقداره (${mixedRal.distinctCount})`
                    : formatUniformOptionValue(mixedRal?.value, 'پیش‌فرض')}
                </span>
              </div>

              {/* Hinge Mixed Indicator */}
              <div className="flex items-center gap-1">
                <span className="text-[#9fa5b0]">لولا:</span>
                <span
                  className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] ${
                    mixedHinge?.kind === 'MIXED'
                      ? 'border-[#d89b38]/40 bg-[#d89b38]/15 text-[#f3c677]'
                      : 'border-[#3c3e45] bg-[#1d1e21] text-[#e1e3e8]'
                  }`}
                >
                  {mixedHinge?.kind === 'MIXED'
                    ? `چندمقداره (${mixedHinge.distinctCount})`
                    : formatUniformOptionValue(mixedHinge?.value, 'تعیین‌نشده')}
                </span>
              </div>
            </div>

            {/* Icon-First Action Toolbar */}
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'finish', label: 'روکش و رنگ RAL', Icon: Palette },
                  { id: 'dims', label: 'ضخامت و ابعاد یکجا', Icon: Ruler },
                  { id: 'pvc', label: 'نوار PVC چهارطرف', Icon: Layers },
                  { id: 'miter', label: 'فارسی ۴۵° و لبه', Icon: Scissors },
                  { id: 'grain', label: 'جهت راه چوب', Icon: ArrowUpDown },
                  { id: 'hardware', label: 'یراق و جهت لولا', Icon: Wrench },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isOpen = activeBulkStrip === id;
                return (
                  <CadTip key={id} label={label} side="top">
                    <button
                      type="button"
                      data-testid={`bulk-icon-${id}`}
                      aria-label={label}
                      aria-pressed={isOpen}
                      onClick={() => setActiveBulkStrip(prev => (prev === id ? null : id))}
                      className={`inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border text-[9.5px] transition-colors ${
                        isOpen
                          ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                          : 'border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  </CadTip>
                );
              })}

              <span className="mx-0.5 h-4 w-px bg-[#3c3e45]" aria-hidden />

              <CadTip label="ارسال به پنجره شناور کنترل چندقطعه بالای صفحه" side="top">
                <button
                  type="button"
                  data-testid="bulk-icon-open-pair-panel"
                  aria-label="بازکردن کنترل چندقطعه در نمای اصلی"
                  onClick={() => {
                    const rowMap = new Map(draft.rows.map(r => [r.studioRowId, r]));
                    const refs: StudioPartRef[] = selectedRowIds
                      .map(id => rowMap.get(id))
                      .filter((r): r is StudioRow => Boolean(r))
                      .map(r => ({
                        rowId: r.studioRowId,
                        partKey: r.studioRowId,
                        partId: r.studioRowId,
                        faceId: null,
                        labelFa: r.label || r.studioRowId,
                        kind: 'STANDALONE_ROW' as const,
                      }));
                    setSelectedParts(refs);
                  }}
                  className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#2f7fe0]/70 bg-[#114c86]/75 px-1.5 text-[9.5px] text-white hover:bg-[#114c86]"
                >
                  <Link2 className="h-3 w-3" />
                  <span>اتصال / کنترل</span>
                </button>
              </CadTip>

              <CadTip label="کپی روکش، رنگ و ابزار از اولین ردیف انتخاب‌شده به بقیه" side="top">
                <button
                  type="button"
                  data-testid="bulk-icon-copy-from-first"
                  aria-label="کپی خصایص از اولین ردیف"
                  onClick={() => {
                    const firstId = selectedRowIds[0];
                    const targets = selectedRowIds.slice(1);
                    if (firstId && targets.length > 0) {
                      selectiveCopyRow(firstId, targets, 'ALL_EXCEPT_DIMS');
                    }
                  }}
                  className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </CadTip>

              {(() => {
                const selectedRows = draft.rows.filter(r => selectedRowIds.includes(r.studioRowId));
                const allHidden =
                  selectedRows.length > 0 && selectedRows.every(r => isRowHiddenInScene(draft, r));
                const allLocked =
                  selectedRows.length > 0 && selectedRows.every(r => Boolean(r.locked));
                return (
                  <>
                    <CadTip label={allHidden ? 'نمایش همه انتخاب‌شده‌ها' : 'مخفی‌کردن همه انتخاب‌شده‌ها'} side="top">
                      <button
                        type="button"
                        data-testid="bulk-icon-toggle-hide"
                        aria-label={allHidden ? 'نمایش ردیف‌های انتخاب‌شده' : 'مخفی‌کردن ردیف‌های انتخاب‌شده'}
                        onClick={() => {
                          for (const id of selectedRowIds) {
                            setRowHiddenInScene(id, !allHidden);
                          }
                        }}
                        className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]"
                      >
                        {allHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                    </CadTip>

                    <CadTip label={allLocked ? 'بازکردن قفل همه' : 'قفل‌کردن همه'} side="top">
                      <button
                        type="button"
                        data-testid="bulk-icon-toggle-lock"
                        aria-label={allLocked ? 'بازکردن قفل انتخاب‌شده‌ها' : 'قفل‌کردن انتخاب‌شده‌ها'}
                        onClick={() => {
                          for (const id of selectedRowIds) {
                            setRowLocked(id, !allLocked);
                          }
                        }}
                        className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]"
                      >
                        {allLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      </button>
                    </CadTip>
                  </>
                );
              })()}

              <CadTip label="تکثیر ردیف‌های انتخاب‌شده" side="top">
                <button
                  type="button"
                  data-testid="bulk-icon-duplicate"
                  aria-label="تکثیر ردیف‌های انتخاب‌شده"
                  onClick={() => {
                    for (const id of selectedRowIds) {
                      duplicateRow(id, createRowId('row'));
                    }
                  }}
                  className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]"
                >
                  <CopyPlus className="h-3.5 w-3.5" />
                </button>
              </CadTip>

              <CadTip label="حذف ردیف‌های انتخاب‌شده" side="top">
                <button
                  type="button"
                  data-testid="bulk-icon-delete"
                  aria-label="حذف انتخاب‌شده‌ها"
                  onClick={() => deleteRows(selectedRowIds)}
                  className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#dc5b5b]/50 bg-[#dc5b5b]/15 px-1.5 text-[9.5px] text-[#fca5a5] hover:bg-[#dc5b5b]/30"
                >
                  <Trash2 className="h-3 w-3" />
                  <span className="sr-only">حذف انتخاب‌شده‌ها</span>
                </button>
              </CadTip>
            </div>
          </div>

          {/* Inline Collapsible Sub-Strip (never clipped by table overflow) */}
          {activeBulkStrip && (
            <div
              data-testid={`bulk-substrip-${activeBulkStrip}`}
              className="flex flex-wrap items-center gap-2 border-t border-[#3c3e45] bg-[#1b1c20] px-2.5 py-1.5 text-[10.5px]"
            >
              {activeBulkStrip === 'finish' && (
                <>
                  <span className="text-[#9fa5b0]">روکش سریع:</span>
                  {FINISH_CHOICES.map(f => (
                    <button
                      key={f.value}
                      type="button"
                      data-testid={`bulk-sub-coating-${f.value}`}
                      onClick={() =>
                        updateRowsBulk(selectedRowIds, r => ({
                          ...r,
                          options: {
                            ...(r.options ?? {}),
                            'finish.coating': { state: 'VALUE', value: f.value },
                          },
                        }))
                      }
                      className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
                    >
                      {f.labelFa}
                    </button>
                  ))}
                  <span className="mx-1 h-4 w-px bg-[#3c3e45]" aria-hidden />
                  <span className="text-[#9fa5b0]">رنگ RAL:</span>
                  <div className="flex items-center gap-1">
                    {getSuggestedCabinetColors()
                      .slice(0, 8)
                      .map(sw => (
                        <button
                          key={sw.ralCode}
                          type="button"
                          data-testid={`bulk-sub-ral-${sw.number}`}
                          title={`${sw.ralCode} — ${sw.nameFa}`}
                          onClick={() =>
                            updateRowsBulk(selectedRowIds, r => ({
                              ...r,
                              options: {
                                ...(r.options ?? {}),
                                'finish.ralColor': { state: 'VALUE', value: sw.ralCode },
                              },
                            }))
                          }
                          style={{ backgroundColor: sw.hex }}
                          className="h-4 w-4 rounded-[2px] border border-[#4a4d55] hover:scale-110"
                        />
                      ))}
                  </div>
                </>
              )}

              {activeBulkStrip === 'dims' && (
                <>
                  <span className="text-[#9fa5b0]">ضخامت سریع:</span>
                  {([16, 18, 25, 36] as const).map(t => (
                    <button
                      key={t}
                      type="button"
                      data-testid={`bulk-sub-thickness-${t}`}
                      onClick={() =>
                        updateRowsBulk(selectedRowIds, r => {
                          if (r.kind !== 'FLAT_PANEL') return r;
                          const sp = { ...(r.spec as StudioFlatPanelSpec), thicknessMm: t };
                          return { ...r, spec: sp as unknown as Record<string, unknown> };
                        })
                      }
                      className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 font-mono text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
                    >
                      {t}mm
                    </button>
                  ))}
                  <span className="mx-1 h-4 w-px bg-[#3c3e45]" aria-hidden />
                  <input
                    type="text"
                    aria-label="عرض گروهی (mm)"
                    placeholder="عرض"
                    value={bulkWidthInput}
                    onChange={e => setBulkWidthInput(e.target.value)}
                    className="h-6 w-16 rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-1.5 text-center font-mono text-[10px] text-[#e1e3e8]"
                  />
                  <input
                    type="text"
                    aria-label="ارتفاع گروهی (mm)"
                    placeholder="ارتفاع"
                    value={bulkHeightInput}
                    onChange={e => setBulkHeightInput(e.target.value)}
                    className="h-6 w-16 rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-1.5 text-center font-mono text-[10px] text-[#e1e3e8]"
                  />
                  <input
                    type="text"
                    aria-label="ضخامت گروهی (mm)"
                    placeholder="ضخامت"
                    value={bulkThicknessInput}
                    onChange={e => setBulkThicknessInput(e.target.value)}
                    className="h-6 w-16 rounded-[2px] border border-[#3c3e45] bg-[#24262b] px-1.5 text-center font-mono text-[10px] text-[#e1e3e8]"
                  />
                  <button
                    type="button"
                    data-testid="bulk-sub-apply-dims"
                    onClick={() => {
                      const w = Number(faToEn(bulkWidthInput));
                      const h = Number(faToEn(bulkHeightInput));
                      const th = Number(faToEn(bulkThicknessInput));
                      updateRowsBulk(selectedRowIds, r => {
                        if (r.kind !== 'FLAT_PANEL') return r;
                        const sp = { ...(r.spec as StudioFlatPanelSpec) };
                        if (Number.isFinite(w) && w > 0) sp.widthMm = w;
                        if (Number.isFinite(h) && h > 0) sp.heightMm = h;
                        if (Number.isFinite(th) && th > 0) sp.thicknessMm = th;
                        return { ...r, spec: sp as unknown as Record<string, unknown> };
                      });
                    }}
                    className="h-6 rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-2 text-[10px] text-white hover:bg-[#195da3]"
                  >
                    اعمال ابعاد
                  </button>
                </>
              )}

              {activeBulkStrip === 'pvc' && (
                <>
                  <span className="text-[#9fa5b0]">نوار لبه PVC (چهارطرف):</span>
                  {(
                    [
                      { mm: 0, label: 'بدون نوار (0mm)' },
                      { mm: 1, label: 'نوار 1mm چهارطرف' },
                      { mm: 2, label: 'نوار 2mm چهارطرف' },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.mm}
                      type="button"
                      data-testid={`bulk-sub-pvc-${opt.mm}`}
                      onClick={() =>
                        updateRowsBulk(selectedRowIds, r => ({
                          ...r,
                          options: {
                            ...(r.options ?? {}),
                            'edge.bandsMm': {
                              state: 'VALUE',
                              value: {
                                L1: opt.mm,
                                L2: opt.mm,
                                W1: opt.mm,
                                W2: opt.mm,
                              },
                            },
                            'edge.thicknessMm': { state: 'VALUE', value: opt.mm },
                          },
                        }))
                      }
                      className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
                    >
                      {opt.label}
                    </button>
                  ))}
                </>
              )}

              {activeBulkStrip === 'miter' && (
                <>
                  <span className="text-[#9fa5b0]">فارسی ۴۵° لبه:</span>
                  {(
                    [
                      { id: '45_all', label: '۴ طرف رو ۴۵°', val: '45_all' },
                      {
                        id: 'back_all',
                        label: '۴ طرف پشت ۴۵°',
                        val: { back: { L1: true, L2: true, W1: true, W2: true } },
                      },
                      {
                        id: 'both_all',
                        label: 'پشت و رو (۸ لبه)',
                        val: {
                          front: { L1: true, L2: true, W1: true, W2: true },
                          back: { L1: true, L2: true, W1: true, W2: true },
                        },
                      },
                      { id: '2', label: '۲ لبه رو ۴۵°', val: '2' },
                      { id: 'none', label: 'ساده ۹۰°', val: 'none' },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`bulk-sub-miter-${opt.id}`}
                      onClick={() =>
                        updateRowsBulk(selectedRowIds, r => ({
                          ...r,
                          options: {
                            ...(r.options ?? {}),
                            'edge.miter': { state: 'VALUE', value: opt.val },
                          },
                        }))
                      }
                      className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
                    >
                      {opt.label}
                    </button>
                  ))}
                </>
              )}

              {activeBulkStrip === 'grain' && (
                <>
                  <span className="text-[#9fa5b0]">جهت راه چوب:</span>
                  {(
                    [
                      { val: 'LENGTHWISE', label: 'طولی' },
                      { val: 'WIDTHWISE', label: 'عرضی' },
                      { val: 'NONE', label: 'بدون راه' },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.val}
                      type="button"
                      data-testid={`bulk-sub-grain-${opt.val}`}
                      onClick={() =>
                        updateRowsBulk(selectedRowIds, r => ({
                          ...r,
                          options: {
                            ...(r.options ?? {}),
                            'grain.direction': { state: 'VALUE', value: opt.val },
                          },
                        }))
                      }
                      className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
                    >
                      {opt.label}
                    </button>
                  ))}
                </>
              )}

              {activeBulkStrip === 'hardware' && (
                <>
                  <span className="text-[#9fa5b0]">سمت لولا:</span>
                  {(
                    [
                      { val: 'left', label: 'لولا چپ' },
                      { val: 'right', label: 'لولا راست' },
                      { val: 'none', label: 'بدون لولا' },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.val}
                      type="button"
                      data-testid={`bulk-sub-hinge-${opt.val}`}
                      onClick={() =>
                        updateRowsBulk(selectedRowIds, r => ({
                          ...r,
                          options: {
                            ...(r.options ?? {}),
                            'hardware.hingeSide': { state: 'VALUE', value: opt.val },
                          },
                        }))
                      }
                      className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
                    >
                      {opt.label}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Unified Fit-to-Viewport Command Grid Table (colgroup + table-layout: fixed) */}
      <div
        ref={scrollContainerRef}
        className="min-h-0 flex-1 overflow-auto bg-[#212328]"
      >
        <table
          ref={tableRef}
          className="border-collapse text-right text-[10.5px]"
          style={{ tableLayout: 'fixed', width: `${fitLayout.totalWidth}px` }}
        >
          <colgroup>
            {activeColKeys.map(key => (
              <col
                key={key}
                data-col-key={key}
                style={{ width: `${fitLayout.widths[key] ?? getGridColSpec(key).idealWidth}px` }}
              />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20 border-b border-[#3a3d45] bg-[#2a2d34] text-[10px] text-[#c4c9d4]">
            <tr>
              <th className="sticky right-0 z-[25] border-l border-[#3a3d45] bg-[#2a2d34] px-0.5 py-1.5 text-center">
                <input
                  type="checkbox"
                  aria-label="انتخاب همه ردیف‌ها"
                  checked={allSelected}
                  onChange={e => toggleSelectAll(e.target.checked)}
                  className="accent-sky-500"
                />
              </th>
              <th
                className="sticky right-[26px] z-[25] border-l border-[#3a3d45] bg-[#2a2d34] px-0.5 py-1.5 text-center"
                title="خصایص تکمیلی، اضلاع ستون و BOM (Alt+↓)"
              >
                ▼
              </th>
              {(
                [
                  {
                    key: 'title',
                    label: 'نوع / عنوان',
                    cls: 'sticky right-[72px] z-[25] border-l border-[#3a3d45] bg-[#2a2d34] px-1.5 text-right',
                  },
                  {
                    key: 'dim1',
                    label: showUnitInHeaders ? `عرض (${displayUnit})` : 'عرض',
                    cls: 'px-0.5 text-center',
                  },
                  {
                    key: 'dim2',
                    label: showUnitInHeaders ? `ارتفاع (${displayUnit})` : 'ارتفاع',
                    cls: 'px-0.5 text-center',
                  },
                  {
                    key: 'dim3',
                    label: showUnitInHeaders ? `ضخامت (${displayUnit})` : 'ضخامت',
                    cls: 'px-0.5 text-center',
                  },
                  {
                    key: 'qty',
                    label: 'تعداد',
                    cls: 'border-l border-[#3a3d45] px-0.5 text-center',
                  },
                ] as const
              ).map(h => (
                <th
                  key={h.key}
                  data-ctx-col-key={h.key}
                  className={`group relative whitespace-nowrap py-1.5 ${h.cls}`}
                >
                  <span>{h.label}</span>
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`تغییر عرض ستون ${h.label}`}
                    onMouseDown={e => startColumnResize(e, h.key)}
                    onDoubleClick={() => autoFitSingleColumn(h.key)}
                    className={`absolute left-0 top-0 bottom-0 z-30 w-1.5 cursor-col-resize ${
                      atFloorColKey === h.key
                        ? 'bg-[#d89b38]'
                        : resizingColKey === h.key
                          ? 'bg-[#2f7fe0]'
                          : 'hover:bg-[#2f7fe0]/70'
                    }`}
                  />
                </th>
              ))}

              {visibleOptionCols.map(optId => {
                const meta = GRID_INLINE_OPTION_BY_ID[optId];
                if (!meta) return null;
                return (
                  <th
                    key={optId}
                    data-ctx-col-key={optId}
                    title={`${meta.labelFa} — راست‌کلیک برای کپی/پیست/جابه‌جایی · دابل‌کلیک مرز برای Auto-Fit`}
                    className="group relative overflow-hidden whitespace-nowrap border-l border-[#3a3d45]/70 bg-[#252a34] px-1 py-1.5 text-center text-[#dbeafe]"
                  >
                    <span className="block truncate">{meta.shortLabelFa}</span>
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`تغییر عرض ستون ${meta.shortLabelFa}`}
                      onMouseDown={e => startColumnResize(e, optId)}
                      onDoubleClick={() => autoFitSingleColumn(optId)}
                      className={`absolute left-0 top-0 bottom-0 z-30 w-1.5 cursor-col-resize ${
                        atFloorColKey === optId
                          ? 'bg-[#d89b38]'
                          : resizingColKey === optId
                            ? 'bg-[#2f7fe0]'
                            : 'hover:bg-[#2f7fe0]/70'
                      }`}
                    />
                  </th>
                );
              })}

              {(
                [
                  { key: 'cutDims', label: 'برش', cls: 'border-l border-[#3a3d45] px-1 text-center' },
                  { key: 'dfm', label: 'DFM', cls: 'px-0.5 text-center' },
                  { key: 'actions', label: 'ابزار', cls: 'px-1 text-left' },
                ] as const
              ).map(h => (
                <th
                  key={h.key}
                  data-ctx-col-key={h.key}
                  className={`group relative whitespace-nowrap py-1.5 ${h.cls}`}
                >
                  <span>{h.label}</span>
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`تغییر عرض ستون ${h.label}`}
                    onMouseDown={e => startColumnResize(e, h.key)}
                    onDoubleClick={() => autoFitSingleColumn(h.key)}
                    className={`absolute left-0 top-0 bottom-0 z-30 w-1.5 cursor-col-resize ${
                      atFloorColKey === h.key
                        ? 'bg-[#d89b38]'
                        : resizingColKey === h.key
                          ? 'bg-[#2f7fe0]'
                          : 'hover:bg-[#2f7fe0]/70'
                    }`}
                  />
                </th>
              ))}
            </tr>
          </thead>

          <tbody ref={gridBodyRef} className="divide-y divide-[#33363e]">
            {draft.rows.length === 0 && (
              <tr>
                <td colSpan={totalColSpan} className="py-6 text-center text-[#9ca3af]">
                  ردیفی ثبت نشده است. از ابزارهای سمت راست (هلال هود، کافی‌بار، ستون، درب) یا ورود
                  سریع (<span dir="ltr" style={{ unicodeBidi: 'isolate' }} className="font-mono text-[#7dd3fc]">400*716*2</span>) استفاده کنید.
                </td>
              </tr>
            )}

            {draft.rows.map((row, rowIdx) => (
              <CommandGridRow
                key={row.studioRowId}
                row={row}
                prevRow={rowIdx > 0 ? (draft.rows[rowIdx - 1] ?? null) : null}
                rowIdx={rowIdx}
                draft={draft}
                compiled={compiledByRowId.get(row.studioRowId)}
                isActive={row.studioRowId === activeRowId}
                isSelected={selectedRowIds.includes(row.studioRowId)}
                isExpanded={Boolean(expandedBomIds[row.studioRowId])}
                isDfmOpen={openDfmRowId === row.studioRowId}
                isHiddenInScene={isRowHiddenInScene(draft, row)}
                displayUnit={displayUnit}
                visibleOptionCols={visibleOptionCols}
                totalColSpan={totalColSpan}
                density={density}
                openCellRequest={openCellRequest}
                projectDefaults={draft.projectDefaults ?? {}}
                workshopStandards={draft.workshopStandards}
                onSetActiveRow={setActiveRow}
                onToggleSelectRow={toggleSelectRow}
                onToggleExpandBom={handleToggleExpandBom}
                onToggleDfmRow={handleToggleDfmRow}
                onOpenInspector={openInspectorForStave}
                onFocusPartForEditing={focusPartForEditing}
                onUpdateRow={updateRow}
                onChangeRowOption={handleChangeRowOption}
                onSetColumnStaveCount={setColumnStaveCount}
                onApplyPlusChoobToFace={applyPlusChoobModelToRowOrStave}
                onDuplicateRow={handleDuplicateGridRow}
                onDeleteRow={handleDeleteGridRow}
                onSetCopyPopoverRow={setCopyPopoverRow}
                onSetColumnTemplateRow={setColumnTemplateRow}
                onDimensionUpdate={handleDimensionMmUpdate}
                onCellEnterAdvance={handleCellEnterAdvance}
                onMoveCell={moveFocusGridCell}
                onNextPiece={handleGoToNextPiece}
                onLiveNumberText={handleLiveNumberText}
                onNotify={setMacroNotice}
                onQtyKeyDown={handleQtyKeyDown}
                onSetRowHidden={setRowHiddenInScene}
                onSetRowLocked={setRowLocked}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* Smart Paste Modal */}
      <SmartPasteDialog
        open={smartPasteOpen}
        displayUnit={displayUnit}
        defaultThicknessMm={draft.projectDefaults?.thicknessMm}
        onClose={() => setSmartPasteOpen(false)}
        onInsertRows={rows => {
          runBatchCommand(`درج گروهی ${rows.length} ردیف`, nextDraft => ({
            ...nextDraft,
            rows: [...nextDraft.rows, ...rows],
          }));
        }}
      />

      {/* Selective Copy Popover */}
      <SelectiveCopyPopover
        open={Boolean(copyPopoverRow)}
        sourceRow={copyPopoverRow}
        allRows={draft.rows}
        selectedRowIds={selectedRowIds}
        onClose={() => setCopyPopoverRow(null)}
        onApply={(srcId: string, targetIds: string[], scope: SelectiveCopyScope) => {
          selectiveCopyRow(srcId, targetIds, scope);
        }}
      />
        </>
      )}

      {/* Parametric Column Template Save/Apply Dialog */}
      <StudioTemplatePickerDialog
        open={Boolean(columnTemplateRow)}
        onOpenChange={open => {
          if (!open) setColumnTemplateRow(null);
        }}
        category="COLUMN_PRESET"
        currentPayload={
          columnTemplateRow ? buildParametricColumnTemplatePayload(columnTemplateRow) : null
        }
        targetDimensionsMm={
          columnTemplateRow ? (() => {
            const d = readRowDims(columnTemplateRow);
            return {
              ...(d.wMm ? { widthMm: d.wMm } : {}),
              ...(d.hMm ? { heightMm: d.hMm } : {}),
            };
          })() : null
        }
        onApply={(snapshot, _record, applyDims) => {
          if (!columnTemplateRow) return;
          applyTemplateSnapshot(
            { rowId: columnTemplateRow.studioRowId },
            snapshot,
            applyDims,
          );
        }}
      />
    </section>
  );
}
