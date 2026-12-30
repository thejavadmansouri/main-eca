'use client';

import * as React from 'react';
import {
  boardPanelRole,
  boardPanelRoles,
  getOptionDefinition,
  resolveOptionTree,
  type ColumnCapFitMode,
  type ColumnCapSpec,
  type ColumnHeightMode,
  type ColumnPlatesConfig,
  type CompiledStudioRow,
  type EdgeBands,
  type FaceCanvas,
  type FaceFeatureOp,
  type FaceProfile,
  type MaterialRole,
  type OptionRowKind,
  type OptionValue,
  type ResolvedOptionEntry,
  type RouteProfile,
  type StaveSpec,
  type StaveSurfaceSpec,
  type SteelStripElement,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioCurveArchRowSpec,
  type StudioDraft,
  type StudioFlatPanelSpec,
  type StudioProjectDefaults,
  type StudioRow,
  type ParametricAssemblySpec,
} from '@warehouse-os/wood-engine';
import { getPlusChoobDoorByCode } from '@/lib/plus-choob-catalog';
import { findStandardColor } from '@/lib/ral-colors';
import { buildFaceCanvasForPlusChoobModel } from './catalog-model-canvas';
import { formatDoublingSummary } from './DoublingPicker';
import { formatMiterSummary } from './MiterDualSidePicker';
import type { StudioDisplayUnit } from './shorthand-parser';

export { formatDoublingSummary } from './DoublingPicker';
export { formatMiterSummary } from './MiterDualSidePicker';

export type GridOptionControlKind =
  | 'enum'
  | 'ral'
  | 'catalog'
  | 'pvc'
  | 'miter'
  | 'doubling'
  | 'hinge'
  | 'number'
  | 'spec_enum'
  | 'column_caps'
  | 'panel_cutouts';

export interface GridOptionChoice {
  value: string;
  labelFa: string;
  shortFa: string;
}

export interface GridInlineOptionMeta {
  id: string;
  labelFa: string;
  shortLabelFa: string;
  groupFa: string;
  kind: GridOptionControlKind;
  idealWidth: number;
  minWidth: number;
  maxWidth: number;
  growWeight: number;
  appliesTo: readonly OptionRowKind[];
  choices?: readonly GridOptionChoice[];
}

export interface FixedGridColSpec {
  key: string;
  labelFa: string;
  idealWidth: number;
  baseMinWidth: number;
  maxWidth: number;
  growWeight: number;
  resizable: boolean;
  numeric?: boolean;
}

export const COATING_CHOICES: readonly GridOptionChoice[] = [
  { value: 'POLYURETHANE', labelFa: 'پلی‌اورتان', shortFa: 'پلی‌اورتان' },
  { value: 'MEMBRANE', labelFa: 'ممبران / وکیوم', shortFa: 'ممبران' },
  { value: 'VENEER', labelFa: 'روکش چوب', shortFa: 'روکش' },
  { value: 'HIGHGLOSS', labelFa: 'هایگلاس', shortFa: 'هایگلاس' },
  { value: 'RAW', labelFa: 'خام', shortFa: 'خام' },
];

export const GRID_INLINE_OPTION_CATALOG: readonly GridInlineOptionMeta[] = [
  {
    id: 'finish.coating',
    labelFa: 'پوشش / روکش',
    shortLabelFa: 'پوشش',
    groupFa: 'پوشش و نما',
    kind: 'enum',
    idealWidth: 78,
    minWidth: 64,
    maxWidth: 165,
    growWeight: 0.9,
    appliesTo: ['FLAT_PANEL', 'COLUMN', 'CURVE_ARCH', 'LINEAR_TRIM'],
    choices: COATING_CHOICES,
  },
  {
    id: 'finish.ralColor',
    labelFa: 'رنگ (RAL)',
    shortLabelFa: 'رنگ',
    groupFa: 'پوشش و نما',
    kind: 'ral',
    idealWidth: 72,
    minWidth: 62,
    maxWidth: 155,
    growWeight: 0.7,
    appliesTo: ['FLAT_PANEL', 'COLUMN', 'CURVE_ARCH', 'LINEAR_TRIM'],
  },
  {
    id: 'facade.doorModelCode',
    labelFa: 'مدل / طرح درب',
    shortLabelFa: 'مدل',
    groupFa: 'پوشش و نما',
    kind: 'catalog',
    idealWidth: 74,
    minWidth: 62,
    maxWidth: 160,
    growWeight: 0.8,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
  },
  {
    id: 'edge.bandsMm',
    labelFa: 'نوار PVC چهارلبه',
    shortLabelFa: 'PVC',
    groupFa: 'لبه و برش',
    kind: 'pvc',
    idealWidth: 74,
    minWidth: 60,
    maxWidth: 155,
    growWeight: 0.8,
    appliesTo: ['FLAT_PANEL'],
  },
  {
    id: 'edge.miter',
    labelFa: 'فارسی‌بر ۴۵° (پشت و رو)',
    shortLabelFa: 'فارسی‌بر',
    groupFa: 'لبه و برش',
    kind: 'miter',
    idealWidth: 92,
    minWidth: 72,
    maxWidth: 185,
    growWeight: 1.0,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
  },
  {
    id: 'edge.doubling',
    labelFa: 'دوبل‌کاری / تریپل',
    shortLabelFa: 'دوبل‌کاری',
    groupFa: 'لبه و برش',
    kind: 'doubling',
    idealWidth: 96,
    minWidth: 74,
    maxWidth: 195,
    growWeight: 1.0,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
  },
  {
    id: 'hardware.hingeSide',
    labelFa: 'گازور / لولا',
    shortLabelFa: 'گازور',
    groupFa: 'یراق و دستگیره',
    kind: 'hinge',
    idealWidth: 70,
    minWidth: 58,
    maxWidth: 150,
    growWeight: 0.7,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'left', labelFa: 'گازور چپ', shortFa: 'چپ' },
      { value: 'right', labelFa: 'گازور راست', shortFa: 'راست' },
      { value: 'top', labelFa: 'گازور بالا', shortFa: 'بالا' },
    ],
  },
  {
    id: 'hardware.handleType',
    labelFa: 'نوع دستگیره',
    shortLabelFa: 'دستگیره',
    groupFa: 'یراق و دستگیره',
    kind: 'enum',
    idealWidth: 86,
    minWidth: 70,
    maxWidth: 180,
    growWeight: 1.0,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'two_hole_96', labelFa: 'دوپیچ ۹۶mm', shortFa: 'دوپیچ ۹۶' },
      { value: 'two_hole_128', labelFa: 'دوپیچ ۱۲۸mm', shortFa: 'دوپیچ ۱۲۸' },
      { value: 'two_hole_160', labelFa: 'دوپیچ ۱۶۰mm', shortFa: 'دوپیچ ۱۶۰' },
      { value: 'two_hole_192', labelFa: 'دوپیچ ۱۹۲mm', shortFa: 'دوپیچ ۱۹۲' },
      { value: 'two_hole_320', labelFa: 'دوپیچ ۳۲۰mm', shortFa: 'دوپیچ ۳۲۰' },
      { value: 'knob', labelFa: 'دکمه‌ای (تک‌پیچ)', shortFa: 'دکمه‌ای' },
      { value: 'gola_top', labelFa: 'مخفی بالا (J-Pull)', shortFa: 'مخفی بالا' },
      { value: 'gola_bottom', labelFa: 'مخفی پایین (J-Pull)', shortFa: 'مخفی پایین' },
      { value: 'tip_on', labelFa: 'تیپ‌آن (مگنتی)', shortFa: 'تیپ‌آن' },
    ],
  },
  {
    id: 'grain.direction',
    labelFa: 'جهت رگه چوب',
    shortLabelFa: 'رگه',
    groupFa: 'پوشش و نما',
    kind: 'enum',
    idealWidth: 66,
    minWidth: 56,
    maxWidth: 145,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL', 'COLUMN', 'CURVE_ARCH', 'LINEAR_TRIM'],
    choices: [
      { value: 'NONE', labelFa: 'آزاد (چرخشی)', shortFa: 'آزاد' },
      { value: 'LENGTHWISE', labelFa: 'عمودی (طول)', shortFa: 'عمودی' },
      { value: 'WIDTHWISE', labelFa: 'افقی (عرض)', shortFa: 'افقی' },
    ],
  },
  // Secondary promotable options (shown inside expandable drawer by default)
  {
    id: 'finish.doubleSided',
    labelFa: 'رنگ / روکش دورو',
    shortLabelFa: 'دورو',
    groupFa: 'پوشش و نما',
    kind: 'enum',
    idealWidth: 78,
    minWidth: 64,
    maxWidth: 160,
    growWeight: 0.7,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'یک‌رو', shortFa: 'یک‌رو' },
      { value: 'same_color', labelFa: 'دورو رنگ هم‌کد', shortFa: 'دورو رنگ' },
      { value: 'veneer_both', labelFa: 'دورو روکش چوب', shortFa: 'دورو روکش' },
    ],
  },
  {
    id: 'edge.backGroove',
    labelFa: 'شیار فیبر پشت',
    shortLabelFa: 'شیارپشت',
    groupFa: 'لبه و برش',
    kind: 'enum',
    idealWidth: 76,
    minWidth: 64,
    maxWidth: 155,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'back_left', labelFa: 'شیار چپ', shortFa: 'چپ' },
      { value: 'back_right', labelFa: 'شیار راست', shortFa: 'راست' },
      { value: 'back_top', labelFa: 'شیار بالا', shortFa: 'بالا' },
      { value: 'back_bottom', labelFa: 'شیار پایین', shortFa: 'پایین' },
    ],
  },
  {
    id: 'facade.glass',
    labelFa: 'طرح شیشه‌خور',
    shortLabelFa: 'شیشه',
    groupFa: 'نما و CNC',
    kind: 'enum',
    idealWidth: 72,
    minWidth: 60,
    maxWidth: 145,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: '1x1', labelFa: 'شیشه 1x1', shortFa: '1×1' },
      { value: '2x2', labelFa: 'شیشه 2x2', shortFa: '2×2' },
      { value: '3x2', labelFa: 'شیشه 3x2', shortFa: '3×2' },
      { value: '4x2', labelFa: 'شیشه 4x2', shortFa: '4×2' },
    ],
  },
  {
    id: 'lighting.liner',
    labelFa: 'لاینر نوری',
    shortLabelFa: 'لاینر',
    groupFa: 'نما و CNC',
    kind: 'enum',
    idealWidth: 74,
    minWidth: 62,
    maxWidth: 150,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'vertical', labelFa: 'لاینر عمودی', shortFa: 'عمودی' },
      { value: 'horizontal', labelFa: 'لاینر افقی', shortFa: 'افقی' },
      { value: 'recessed', labelFa: 'لاینر توکار', shortFa: 'توکار' },
      { value: 'surface', labelFa: 'لاینر روکار', shortFa: 'روکار' },
    ],
  },
  {
    id: 'facade.slat',
    labelFa: 'طرح میله‌ای',
    shortLabelFa: 'میله‌ای',
    groupFa: 'نما و CNC',
    kind: 'enum',
    idealWidth: 72,
    minWidth: 60,
    maxWidth: 145,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'vertical', labelFa: 'میله عمودی', shortFa: 'عمودی' },
      { value: 'horizontal', labelFa: 'میله افقی', shortFa: 'افقی' },
    ],
  },
  {
    id: 'facade.striped',
    labelFa: 'طرح راه‌راه',
    shortLabelFa: 'راه‌راه',
    groupFa: 'نما و CNC',
    kind: 'enum',
    idealWidth: 72,
    minWidth: 60,
    maxWidth: 145,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'vertical', labelFa: 'راه‌راه عمودی', shortFa: 'عمودی' },
      { value: 'horizontal', labelFa: 'راه‌راه افقی', shortFa: 'افقی' },
    ],
  },
  {
    id: 'facade.cornerRadiusMm',
    labelFa: 'شعاع گوشه‌گرد',
    shortLabelFa: 'گوشه‌گرد',
    groupFa: 'نما و CNC',
    kind: 'number',
    idealWidth: 52,
    minWidth: 46,
    maxWidth: 100,
    growWeight: 0,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
  },
  {
    id: 'hardware.handlePosition',
    labelFa: 'موقعیت دستگیره',
    shortLabelFa: 'جای‌دستگیره',
    groupFa: 'یراق و دستگیره',
    kind: 'enum',
    idealWidth: 78,
    minWidth: 64,
    maxWidth: 145,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'auto', labelFa: 'خودکار', shortFa: 'خودکار' },
      { value: 'top', labelFa: 'بالا', shortFa: 'بالا' },
      { value: 'bottom', labelFa: 'پایین', shortFa: 'پایین' },
      { value: 'center', labelFa: 'وسط', shortFa: 'وسط' },
      { value: 'left', labelFa: 'چپ', shortFa: 'چپ' },
      { value: 'right', labelFa: 'راست', shortFa: 'راست' },
    ],
  },
  {
    id: 'hardware.shelfPins',
    labelFa: 'سوراخ پین طبقه',
    shortLabelFa: 'پین‌طبقه',
    groupFa: 'یراق و دستگیره',
    kind: 'enum',
    idealWidth: 78,
    minWidth: 64,
    maxWidth: 150,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'system32_full', labelFa: 'سیستم ۳۲ کامل', shortFa: 'S32 کامل' },
      { value: 'system32_mid', labelFa: 'میانی (۳ تایی)', shortFa: 'میانی' },
    ],
  },
  {
    id: 'allowance.pressOversizePerSideMm',
    labelFa: 'اضافه پرس هر طرف',
    shortLabelFa: 'پرس+',
    groupFa: 'اضافات و دکوراتیو',
    kind: 'number',
    idealWidth: 48,
    minWidth: 42,
    maxWidth: 96,
    growWeight: 0,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
  },
  {
    id: 'allowance.cncTrimOversizePerSideMm',
    labelFa: 'اضافه دوربُر CNC',
    shortLabelFa: 'دوربر+',
    groupFa: 'اضافات و دکوراتیو',
    kind: 'number',
    idealWidth: 48,
    minWidth: 42,
    maxWidth: 96,
    growWeight: 0,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
  },
  {
    id: 'allowance.ignoreUnderMm',
    labelFa: 'حد نادیده‌گرفتن نوار',
    shortLabelFa: 'حدنوار',
    groupFa: 'اضافات و دکوراتیو',
    kind: 'number',
    idealWidth: 48,
    minWidth: 42,
    maxWidth: 96,
    growWeight: 0,
    appliesTo: ['FLAT_PANEL'],
  },
  {
    id: 'decor.steelStrip',
    labelFa: 'نوار استیل دکوراتیو',
    shortLabelFa: 'استیل',
    groupFa: 'اضافات و دکوراتیو',
    kind: 'enum',
    idealWidth: 70,
    minWidth: 58,
    maxWidth: 140,
    growWeight: 0.5,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'gold', labelFa: 'استیل طلایی', shortFa: 'طلایی' },
      { value: 'silver', labelFa: 'استیل نقره‌ای', shortFa: 'نقره‌ای' },
      { value: 'black', labelFa: 'استیل مشکی', shortFa: 'مشکی' },
    ],
  },
  {
    id: 'decor.columnFlower',
    labelFa: 'گل و سرستون',
    shortLabelFa: 'گل‌ستون',
    groupFa: 'اضافات و دکوراتیو',
    kind: 'enum',
    idealWidth: 74,
    minWidth: 62,
    maxWidth: 145,
    growWeight: 0.5,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'classic', labelFa: 'سرستون کلاسیک', shortFa: 'کلاسیک' },
      { value: 'neoclassic', labelFa: 'سرستون نئوکلاسیک', shortFa: 'نئوکلاسیک' },
      { value: 'fluted', labelFa: 'ستون شیاردار', shortFa: 'شیاردار' },
    ],
  },
  {
    id: 'decor.crownPlinth',
    labelFa: 'تاج و پاخور',
    shortLabelFa: 'تاج',
    groupFa: 'اضافات و دکوراتیو',
    kind: 'enum',
    idealWidth: 74,
    minWidth: 62,
    maxWidth: 145,
    growWeight: 0.5,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'classic', labelFa: 'تاج کلاسیک', shortFa: 'کلاسیک' },
      { value: 'neoclassic', labelFa: 'تاج نئوکلاسیک', shortFa: 'نئوکلاسیک' },
      { value: 'modern', labelFa: 'پاخور مدرن', shortFa: 'مدرن' },
    ],
  },
  {
    id: 'column.capital',
    labelFa: 'سرستون سازه‌ای',
    shortLabelFa: 'سرستون',
    groupFa: 'تخصصی ستون و قوس',
    kind: 'enum',
    idealWidth: 76,
    minWidth: 64,
    maxWidth: 145,
    growWeight: 0.6,
    appliesTo: ['COLUMN'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'classic', labelFa: 'کلاسیک', shortFa: 'کلاسیک' },
      { value: 'neoclassic', labelFa: 'نئوکلاسیک', shortFa: 'نئوکلاسیک' },
      { value: 'modern', labelFa: 'مدرن', shortFa: 'مدرن' },
    ],
  },
  {
    id: 'column.constructionMethod',
    labelFa: 'روش ساخت ستون/قوس',
    shortLabelFa: 'روش‌ساخت',
    groupFa: 'تخصصی ستون و قوس',
    kind: 'enum',
    idealWidth: 88,
    minWidth: 70,
    maxWidth: 165,
    growWeight: 0.7,
    appliesTo: ['COLUMN', 'CURVE_ARCH'],
    choices: [
      { value: 'AUTO', labelFa: 'خودکار', shortFa: 'خودکار' },
      { value: 'SOLID_MACHINED', labelFa: 'تراش یکپارچه CNC', shortFa: 'یکپارچه' },
      { value: 'SOLID_LAMINATED', labelFa: 'لمینت لایه‌ای', shortFa: 'لمینت' },
      { value: '5+3', labelFa: '۵+۳ (دولایه)', shortFa: '۵+۳' },
      { value: '3+3+3', labelFa: '۳+۳+۳ (سه‌لایه)', shortFa: '۳+۳+۳' },
      { value: 'Kerf 16+3', labelFa: 'کرف ۱۶+۳', shortFa: 'کرف' },
      { value: 'SEGMENTED_FACETED', labelFa: 'لت‌دار چندوجهی', shortFa: 'لت‌دار' },
    ],
  },
  {
    id: 'column.dimensionBasis',
    labelFa: 'مبنای ابعاد ستون',
    shortLabelFa: 'مبنای‌بعد',
    groupFa: 'تخصصی ستون و قوس',
    kind: 'enum',
    idealWidth: 82,
    minWidth: 68,
    maxWidth: 155,
    growWeight: 0.6,
    appliesTo: ['COLUMN'],
    choices: [
      { value: 'FINISHED_FACE', labelFa: 'نمای نهایی', shortFa: 'نهایی' },
      { value: 'RAW_CUT', labelFa: 'برش خام', shortFa: 'خام' },
      { value: 'ASSEMBLY_OUTER', labelFa: 'بیرونی مونتاژ', shortFa: 'مونتاژ' },
    ],
  },
  {
    id: 'column.widthDistribution',
    labelFa: 'توزیع عرض لته‌ها',
    shortLabelFa: 'توزیع‌عرض',
    groupFa: 'تخصصی ستون و قوس',
    kind: 'enum',
    idealWidth: 82,
    minWidth: 68,
    maxWidth: 155,
    growWeight: 0.6,
    appliesTo: ['COLUMN'],
    choices: [
      { value: 'AUTO_FROM_FORM', labelFa: 'خودکار از فرم', shortFa: 'خودکار' },
      { value: 'EQUAL_SPLIT', labelFa: 'تقسیم مساوی', shortFa: 'مساوی' },
      { value: 'MANUAL_WITH_LOCKS', labelFa: 'دستی با قفل', shortFa: 'دستی' },
    ],
  },
  {
    id: 'curve.skin',
    labelFa: 'فرمول پوسته قوس',
    shortLabelFa: 'پوسته',
    groupFa: 'تخصصی ستون و قوس',
    kind: 'enum',
    idealWidth: 82,
    minWidth: 68,
    maxWidth: 165,
    growWeight: 0.7,
    appliesTo: ['CURVE_ARCH'],
    choices: [
      { value: '5+3', labelFa: '۵+۳ (دو لایه)', shortFa: '۵+۳' },
      { value: '3+3+3', labelFa: '۳+۳+۳ (سه لایه)', shortFa: '۳+۳+۳' },
      { value: 'Kerf 16+3', labelFa: 'کرف ۱۶+۳', shortFa: 'کرف' },
      { value: 'SOLID_MACHINED', labelFa: 'تراش یکپارچه CNC', shortFa: 'یکپارچه' },
      { value: 'SOLID_LAMINATED', labelFa: 'لمینت لایه‌ای', shortFa: 'لمینت' },
      { value: 'SEGMENTED_FACETED', labelFa: 'لت‌دار چندوجهی', shortFa: 'لت‌دار' },
    ],
  },
  {
    id: 'packing.level',
    labelFa: 'سطح بسته‌بندی',
    shortLabelFa: 'بسته',
    groupFa: 'اضافات و دکوراتیو',
    kind: 'enum',
    idealWidth: 74,
    minWidth: 62,
    maxWidth: 145,
    growWeight: 0.5,
    appliesTo: ['FLAT_PANEL', 'COLUMN', 'CURVE_ARCH', 'LINEAR_TRIM'],
    choices: [
      { value: 'none', labelFa: 'ندارد', shortFa: 'ندارد' },
      { value: 'standard', labelFa: 'بسته استاندارد', shortFa: 'استاندارد' },
      { value: 'premium', labelFa: 'بسته ویژه', shortFa: 'ویژه' },
    ],
  },
  // Missing registry options promoted to Quick Entry catalog
  {
    id: 'hardware.hingeCount',
    labelFa: 'تعداد گازور',
    shortLabelFa: 'تعدادگازور',
    groupFa: 'یراق و دستگیره',
    kind: 'number',
    idealWidth: 46,
    minWidth: 40,
    maxWidth: 86,
    growWeight: 0,
    appliesTo: ['FLAT_PANEL'],
  },
  {
    id: 'finish.backRalColor',
    labelFa: 'رنگ پشت کار',
    shortLabelFa: 'رنگ‌پشت',
    groupFa: 'پوشش و نما',
    kind: 'ral',
    idealWidth: 72,
    minWidth: 62,
    maxWidth: 155,
    growWeight: 0.7,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
  },
  {
    id: 'surface.miterTiming',
    labelFa: 'زمان فارسی‌بر',
    shortLabelFa: 'زمان‌فارسی',
    groupFa: 'لبه و برش',
    kind: 'enum',
    idealWidth: 82,
    minWidth: 68,
    maxWidth: 160,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL', 'COLUMN'],
    choices: [
      { value: 'AFTER_COATING', labelFa: 'بعد از روکش / رنگ', shortFa: 'بعد روکش' },
      { value: 'BEFORE_COATING', labelFa: 'قبل از روکش / رنگ', shortFa: 'قبل روکش' },
    ],
  },
  {
    id: 'edge.thicknessMm',
    labelFa: 'ضخامت نوار PVC',
    shortLabelFa: 'ضخامتPVC',
    groupFa: 'لبه و برش',
    kind: 'number',
    idealWidth: 48,
    minWidth: 42,
    maxWidth: 92,
    growWeight: 0,
    appliesTo: ['FLAT_PANEL'],
  },
  // Virtual / spec-backed columns (NEVER written to row.options!)
  {
    id: 'column.caps',
    labelFa: 'سقف و کف ستون',
    shortLabelFa: 'سقف/کف',
    groupFa: 'تخصصی ستون و قوس',
    kind: 'column_caps',
    idealWidth: 92,
    minWidth: 74,
    maxWidth: 185,
    growWeight: 0.9,
    appliesTo: ['COLUMN'],
  },
  {
    id: 'panel.cutouts',
    labelFa: 'برش صفحه (سینک/گاز)',
    shortLabelFa: 'برش‌صفحه',
    groupFa: 'نما و CNC',
    kind: 'panel_cutouts',
    idealWidth: 96,
    minWidth: 76,
    maxWidth: 195,
    growWeight: 1.0,
    appliesTo: ['FLAT_PANEL'],
  },
  {
    id: 'spec.productCategory',
    labelFa: 'نوع قطعه',
    shortLabelFa: 'نوع‌قطعه',
    groupFa: 'ساختار و ورق',
    kind: 'spec_enum',
    idealWidth: 74,
    minWidth: 62,
    maxWidth: 145,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'DOOR', labelFa: 'درب', shortFa: 'درب' },
      { value: 'DRAWER', labelFa: 'جلوکشو', shortFa: 'کشو' },
      { value: 'PANEL', labelFa: 'صفحه / پنل', shortFa: 'صفحه' },
      { value: 'GENERAL', labelFa: 'عمومی', shortFa: 'عمومی' },
    ],
  },
  {
    id: 'spec.materialType',
    labelFa: 'جنس ورق / مغزی',
    shortLabelFa: 'جنس‌ورق',
    groupFa: 'ساختار و ورق',
    kind: 'spec_enum',
    idealWidth: 84,
    minWidth: 68,
    maxWidth: 165,
    growWeight: 0.7,
    appliesTo: ['FLAT_PANEL', 'COLUMN', 'CURVE_ARCH', 'LINEAR_TRIM'],
    choices: [
      { value: 'MDF', labelFa: 'MDF خام', shortFa: 'MDF' },
      { value: 'MELAMINE', labelFa: 'ملامینه', shortFa: 'ملامینه' },
      { value: 'PVC_WATERPROOF', labelFa: 'PVC ضدآب', shortFa: 'PVC' },
      { value: 'HIGHGLOSS', labelFa: 'هایگلاس', shortFa: 'هایگلاس' },
      { value: 'PLYWOOD', labelFa: 'پلی‌وود', shortFa: 'پلی‌وود' },
      { value: 'SOLID_WOOD', labelFa: 'چوب طبیعی', shortFa: 'چوب' },
    ],
  },
  {
    id: 'spec.role',
    labelFa: 'نقش قطعه',
    shortLabelFa: 'نقش',
    groupFa: 'ساختار و ورق',
    kind: 'spec_enum',
    idealWidth: 78,
    minWidth: 64,
    maxWidth: 155,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'VISIBLE_FACADE', labelFa: 'نمایان', shortFa: 'نمایان' },
      { value: 'HIDDEN_SUBSTRUCTURE', labelFa: 'زیرسازی (آفکات)', shortFa: 'زیرسازی' },
    ],
  },
  {
    id: 'spec.routeProfile',
    labelFa: 'مسیر کارگاهی',
    shortLabelFa: 'مسیر',
    groupFa: 'ساختار و ورق',
    kind: 'spec_enum',
    idealWidth: 86,
    minWidth: 68,
    maxWidth: 165,
    growWeight: 0.6,
    appliesTo: ['FLAT_PANEL'],
    choices: [
      { value: 'auto', labelFa: 'خودکار', shortFa: 'خودکار' },
      { value: 'POLYURETHANE_PAINT', labelFa: 'رنگ پلی‌اورتان', shortFa: 'پلی‌اورتان' },
      { value: 'PVC_MEMBRANE', labelFa: 'وکیوم / ممبران', shortFa: 'وکیوم' },
      { value: 'NATURAL_VENEER_FLAT', labelFa: 'روکش چوب تخت', shortFa: 'روکش تخت' },
      { value: 'NATURAL_VENEER_CURVED', labelFa: 'روکش چوب منحنی', shortFa: 'روکش منحنی' },
    ],
  },
];

export const GRID_INLINE_OPTION_BY_ID: Record<string, GridInlineOptionMeta> = Object.fromEntries(
  GRID_INLINE_OPTION_CATALOG.map(m => [m.id, m]),
);

const boardCategories: GridInlineOptionMeta = {
  ...GRID_INLINE_OPTION_BY_ID['spec.productCategory'],
  choices: [
    ...(GRID_INLINE_OPTION_BY_ID['spec.productCategory'].choices ?? []),
    ...Object.entries(boardPanelRoles).map(([value, { labelFa }]) => ({ value, labelFa, shortFa: labelFa })),
  ],
};

export function optionMetaForRow(row: StudioRow, optionId: string) {
  return optionId === 'spec.productCategory' && row.kind === 'FLAT_PANEL' && row.spec.boardOriginMm
    ? boardCategories : GRID_INLINE_OPTION_BY_ID[optionId];
}

export const COLUMN_PRESETS = {
  compact: ['finish.coating', 'edge.bandsMm', 'edge.miter', 'hardware.hingeSide'],
  default: [
    'finish.coating',
    'finish.ralColor',
    'facade.doorModelCode',
    'edge.bandsMm',
    'edge.miter',
    'hardware.hingeSide',
    'hardware.handleType',
    'grain.direction',
    'edge.doubling',
  ],
  decor: [
    'finish.coating',
    'finish.ralColor',
    'facade.doorModelCode',
    'column.caps',
    'decor.crownPlinth',
    'decor.steelStrip',
    'column.capital',
    'packing.level',
  ],
  countertop: [
    'spec.materialType',
    'finish.coating',
    'finish.ralColor',
    'edge.bandsMm',
    'edge.miter',
    'edge.doubling',
    'facade.cornerRadiusMm',
    'panel.cutouts',
    'grain.direction',
  ],
  full: [
    'finish.coating',
    'finish.ralColor',
    'finish.doubleSided',
    'facade.doorModelCode',
    'edge.bandsMm',
    'edge.miter',
    'edge.doubling',
    'edge.backGroove',
    'hardware.hingeSide',
    'hardware.handleType',
    'grain.direction',
    'facade.glass',
    'lighting.liner',
  ],
} as const;

export type ColumnPresetId = keyof typeof COLUMN_PRESETS;

// ============================================================================
// VIRTUAL / SPEC-BACKED COLUMN HELPERS (NEVER written to row.options!)
// ============================================================================

export function isRowSpecOrVirtualColId(id: string): boolean {
  return id === 'column.caps' || id === 'panel.cutouts' || id.startsWith('spec.');
}

export const COLUMN_CAP_MODE_CHOICES: readonly {
  value: ColumnCapFitMode;
  labelFa: string;
  shortFa: string;
}[] = [
  { value: 'OPEN', labelFa: 'باز (بدون صفحه)', shortFa: 'باز' },
  { value: 'INSET', labelFa: 'درپوش توکار', shortFa: 'توکار' },
  { value: 'OVERLAY', labelFa: 'درپوش روکار', shortFa: 'روکار' },
  { value: 'INTERNAL_BULKHEAD', labelFa: 'قید داخلی انتهایی', shortFa: 'داخلی' },
];

export const STEEL_STRIP_WIDTH_PRESETS = [5, 8, 10, 15, 20] as const;

export function getEffectiveCapMode(cap?: ColumnCapSpec): ColumnCapFitMode {
  if (!cap || cap.enabled === false) return 'OPEN';
  return cap.fitMode ?? 'OPEN';
}

export function formatColumnCapsSummary(platesConfig?: ColumnPlatesConfig): {
  text: string;
  shortText: string;
  isActive: boolean;
  topMode: ColumnCapFitMode;
  bottomMode: ColumnCapFitMode;
} {
  const topMode = getEffectiveCapMode(platesConfig?.topCap);
  const bottomMode = getEffectiveCapMode(platesConfig?.bottomCap);
  const modeShort = (m: ColumnCapFitMode) =>
    COLUMN_CAP_MODE_CHOICES.find(c => c.value === m)?.shortFa ?? m;
  if (topMode === 'OPEN' && bottomMode === 'OPEN') {
    return { text: 'باز (بدون سقف و کف)', shortText: 'باز', isActive: false, topMode, bottomMode };
  }
  if (topMode === bottomMode) {
    const lbl = modeShort(topMode);
    return {
      text: `سقف و کف ${lbl}`,
      shortText: `هر دو ${lbl}`,
      isActive: true,
      topMode,
      bottomMode,
    };
  }
  if (topMode !== 'OPEN' && bottomMode === 'OPEN') {
    const lbl = modeShort(topMode);
    return { text: `فقط سقف ${lbl}`, shortText: `سقف ${lbl}`, isActive: true, topMode, bottomMode };
  }
  if (topMode === 'OPEN' && bottomMode !== 'OPEN') {
    const lbl = modeShort(bottomMode);
    return { text: `فقط کف ${lbl}`, shortText: `کف ${lbl}`, isActive: true, topMode, bottomMode };
  }
  return {
    text: `سقف ${modeShort(topMode)} · کف ${modeShort(bottomMode)}`,
    shortText: `${modeShort(topMode)}/${modeShort(bottomMode)}`,
    isActive: true,
    topMode,
    bottomMode,
  };
}

export function applyColumnCapsPatch(
  row: StudioRow,
  patch: {
    topCap?: Partial<ColumnCapSpec> & { fitMode?: ColumnCapFitMode };
    bottomCap?: Partial<ColumnCapSpec> & { fitMode?: ColumnCapFitMode };
    heightMode?: ColumnHeightMode;
  },
): StudioRow {
  if (row.kind !== 'COLUMN') return row;
  const sp = (row.spec ?? {}) as StudioColumnRowSpec;
  const prevPlates: ColumnPlatesConfig = sp.platesConfig ?? {};
  const nextPlates: ColumnPlatesConfig = { ...prevPlates };

  if (patch.topCap !== undefined) {
    const merged: ColumnCapSpec = { ...(prevPlates.topCap ?? {}), ...patch.topCap };
    const mode: ColumnCapFitMode = merged.fitMode ?? 'OPEN';
    merged.fitMode = mode;
    merged.enabled = mode !== 'OPEN';
    if (mode !== 'OVERLAY') {
      delete merged.overhangMm;
    }
    nextPlates.topCap = merged;
  }

  if (patch.bottomCap !== undefined) {
    const merged: ColumnCapSpec = { ...(prevPlates.bottomCap ?? {}), ...patch.bottomCap };
    const mode: ColumnCapFitMode = merged.fitMode ?? 'OPEN';
    merged.fitMode = mode;
    merged.enabled = mode !== 'OPEN';
    if (mode !== 'OVERLAY') {
      delete merged.overhangMm;
    }
    nextPlates.bottomCap = merged;
  }

  if (patch.heightMode !== undefined) {
    nextPlates.heightMode = patch.heightMode;
  }

  return {
    ...row,
    spec: {
      ...sp,
      platesConfig: nextPlates,
    } as unknown as Record<string, unknown>,
  };
}

export interface PanelCutoutPreset {
  id: string;
  labelFa: string;
  shortFa: string;
  build: (panelW?: number, panelH?: number) => FaceFeatureOp;
}

function makeFeatureId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const PANEL_CUTOUT_PRESETS: readonly PanelCutoutPreset[] = [
  {
    id: 'sink_std',
    labelFa: 'سینک استاندارد (۷۸۰×۴۸۰)',
    shortFa: 'سینک',
    build: () => ({
      id: makeFeatureId('sink'),
      kind: 'RECT_CUTOUT',
      label: 'برش سینک',
      purpose: 'GENERAL',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: 0,
      yMm: 0,
      centered: true,
      widthMm: 780,
      heightMm: 480,
      cornerRadiusMm: 20,
      face: 'FRONT',
      through: true,
    }),
  },
  {
    id: 'hob_5',
    labelFa: 'گاز ۵ شعله (۸۴۰×۴۸۰)',
    shortFa: 'گاز ۵شعله',
    build: () => ({
      id: makeFeatureId('hob5'),
      kind: 'RECT_CUTOUT',
      label: 'برش گاز ۵شعله',
      purpose: 'GENERAL',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: 0,
      yMm: 0,
      centered: true,
      widthMm: 840,
      heightMm: 480,
      cornerRadiusMm: 10,
      face: 'FRONT',
      through: true,
    }),
  },
  {
    id: 'hob_4',
    labelFa: 'گاز ۴ شعله (۵۶۰×۴۸۰)',
    shortFa: 'گاز ۴شعله',
    build: () => ({
      id: makeFeatureId('hob4'),
      kind: 'RECT_CUTOUT',
      label: 'برش گاز ۴شعله',
      purpose: 'GENERAL',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: 0,
      yMm: 0,
      centered: true,
      widthMm: 560,
      heightMm: 480,
      cornerRadiusMm: 10,
      face: 'FRONT',
      through: true,
    }),
  },
  {
    id: 'outlet',
    labelFa: 'پریز توکار (۲۰۰×۷۰)',
    shortFa: 'پریز',
    build: () => ({
      id: makeFeatureId('outlet'),
      kind: 'RECT_CUTOUT',
      label: 'پریز توکار',
      purpose: 'OUTLET',
      refEdgeX: 'RIGHT',
      refEdgeY: 'TOP',
      xMm: 120,
      yMm: 80,
      centered: false,
      widthMm: 200,
      heightMm: 70,
      cornerRadiusMm: 5,
      face: 'FRONT',
      through: true,
    }),
  },
  {
    id: 'faucet_35',
    labelFa: 'سوراخ شیر آب (Ø35)',
    shortFa: 'شیر Ø35',
    build: (w, h) => ({
      id: makeFeatureId('faucet'),
      kind: 'CIRCULAR_HOLE',
      label: 'سوراخ شیر آب',
      purpose: 'PIPE',
      refEdgeX: 'LEFT',
      refEdgeY: 'TOP',
      xMm: Math.round((w ?? 1200) / 2),
      yMm: Math.min(80, Math.round((h ?? 600) * 0.15)),
      diameterMm: 35,
      face: 'FRONT',
      through: true,
    }),
  },
  {
    id: 'cable_60',
    labelFa: 'عبور کابل (Ø60)',
    shortFa: 'کابل Ø60',
    build: () => ({
      id: makeFeatureId('cable'),
      kind: 'CIRCULAR_HOLE',
      label: 'عبور کابل',
      purpose: 'CABLE',
      refEdgeX: 'RIGHT',
      refEdgeY: 'TOP',
      xMm: 100,
      yMm: 100,
      diameterMm: 60,
      face: 'FRONT',
      through: true,
    }),
  },
  {
    id: 'spot_70',
    labelFa: 'هالوژن / اسپات (Ø70)',
    shortFa: 'هالوژن Ø70',
    build: (w, h) => ({
      id: makeFeatureId('spot'),
      kind: 'CIRCULAR_HOLE',
      label: 'هالوژن',
      purpose: 'SPOT_LIGHT',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: Math.round((w ?? 600) / 2),
      yMm: Math.round((h ?? 600) / 2),
      diameterMm: 70,
      face: 'FRONT',
      through: true,
    }),
  },
  {
    id: 'notch_l',
    labelFa: 'برش کنج L (۱۲۰×۱۲۰)',
    shortFa: 'کنج L',
    build: () => ({
      id: makeFeatureId('notch'),
      kind: 'CORNER_NOTCH_L',
      label: 'برش کنج ستون',
      corner: 'TR',
      notchWidthMm: 120,
      notchHeightMm: 120,
      cornerRadiusMm: 0,
    }),
  },
];

export function formatPanelCutoutsSummary(surface?: StaveSurfaceSpec): {
  text: string;
  shortText: string;
  count: number;
  isActive: boolean;
} {
  const feats = surface?.faceFeatures ?? [];
  if (feats.length === 0) {
    return { text: 'بدون برش', shortText: 'ندارد', count: 0, isActive: false };
  }
  const first = feats[0]!;
  let firstShort = 'برش';
  let firstText = first.label ?? 'برش';
  if (first.kind === 'RECT_CUTOUT' || first.kind === 'WINDOW_OPENING') {
    const dim = `${Math.round(first.widthMm)}×${Math.round(first.heightMm)}`;
    firstShort = first.label ? `${first.label.replace(/^برش\s+/, '')} ${dim}` : dim;
    firstText = `${first.label ?? 'برش مستطیلی'} (${dim}mm)`;
  } else if (first.kind === 'CIRCULAR_HOLE') {
    const dim = `Ø${Math.round(first.diameterMm)}`;
    firstShort = `${first.label ?? 'سوراخ'} ${dim}`;
    firstText = `${first.label ?? 'سوراخ گرد'} (${dim})`;
  } else if (first.kind === 'CORNER_NOTCH_L') {
    const dim = `${Math.round(first.notchWidthMm)}×${Math.round(first.notchHeightMm)}`;
    firstShort = `کنج L ${dim}`;
    firstText = `برش کنج L (${dim})`;
  }
  if (feats.length === 1) {
    return { text: firstText, shortText: firstShort, count: 1, isActive: true };
  }
  return {
    text: `${feats.length} برش (اولی: ${firstText})`,
    shortText: `${feats.length} برش`,
    count: feats.length,
    isActive: true,
  };
}

export function addPanelFeature(row: StudioRow, feature: FaceFeatureOp): StudioRow {
  if (row.kind !== 'FLAT_PANEL') return row;
  const sp = (row.spec ?? {}) as StudioFlatPanelSpec;
  const prevSurface: StaveSurfaceSpec = sp.surface ?? {};
  const nextFeatures = [...(prevSurface.faceFeatures ?? []), feature];
  return {
    ...row,
    spec: {
      ...sp,
      surface: {
        ...prevSurface,
        faceFeatures: nextFeatures,
      },
    } as unknown as Record<string, unknown>,
  };
}

export function updatePanelFeature(
  row: StudioRow,
  featureId: string,
  updater: (prev: FaceFeatureOp) => FaceFeatureOp,
): StudioRow {
  if (row.kind !== 'FLAT_PANEL') return row;
  const sp = (row.spec ?? {}) as StudioFlatPanelSpec;
  const prevSurface: StaveSurfaceSpec = sp.surface ?? {};
  const nextFeatures = (prevSurface.faceFeatures ?? []).map(f =>
    f.id === featureId ? updater(f) : f,
  );
  return {
    ...row,
    spec: {
      ...sp,
      surface: {
        ...prevSurface,
        faceFeatures: nextFeatures,
      },
    } as unknown as Record<string, unknown>,
  };
}

export function removePanelFeature(row: StudioRow, featureId: string): StudioRow {
  if (row.kind !== 'FLAT_PANEL') return row;
  const sp = (row.spec ?? {}) as StudioFlatPanelSpec;
  const prevSurface: StaveSurfaceSpec = sp.surface ?? {};
  const nextFeatures = (prevSurface.faceFeatures ?? []).filter(f => f.id !== featureId);
  return {
    ...row,
    spec: {
      ...sp,
      surface: {
        ...prevSurface,
        faceFeatures: nextFeatures,
      },
    } as unknown as Record<string, unknown>,
  };
}

export function upsertSteelStripOnFlatPanel(
  row: StudioRow,
  patch: {
    variant?: SteelStripElement['variant'];
    widthMm?: number;
    depthMm?: number;
    mountMode?: 'recessed' | 'surface';
    orientation?: 'VERTICAL' | 'HORIZONTAL';
    refEdge?: 'LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM';
    offsetMm?: number;
  },
): StudioRow {
  if (row.kind !== 'FLAT_PANEL') return row;
  const sp = (row.spec ?? {}) as StudioFlatPanelSpec;
  const prevSurface: StaveSurfaceSpec = sp.surface ?? {};
  const prevEls = [...(prevSurface.surfaceElements ?? [])];
  const existingIdx = prevEls.findIndex(el => el.kind === 'STEEL_STRIP');
  const existing: SteelStripElement | undefined =
    existingIdx >= 0 ? (prevEls[existingIdx] as SteelStripElement) : undefined;

  const orientation: 'VERTICAL' | 'HORIZONTAL' =
    patch.orientation ??
    (patch.refEdge
      ? patch.refEdge === 'LEFT' || patch.refEdge === 'RIGHT'
        ? 'VERTICAL'
        : 'HORIZONTAL'
      : existing?.orientation ?? 'VERTICAL');

  let refEdge: 'LEFT' | 'RIGHT' | 'TOP' | 'BOTTOM' =
    patch.refEdge ?? existing?.refEdge ?? (orientation === 'VERTICAL' ? 'LEFT' : 'TOP');
  if (orientation === 'VERTICAL' && refEdge !== 'LEFT' && refEdge !== 'RIGHT') {
    refEdge = 'LEFT';
  }
  if (orientation === 'HORIZONTAL' && refEdge !== 'TOP' && refEdge !== 'BOTTOM') {
    refEdge = 'TOP';
  }

  const nextMountMode = patch.mountMode ?? existing?.mountMode ?? 'recessed';
  const nextEl: SteelStripElement = {
    id: existing?.id ?? makeFeatureId('steel'),
    kind: 'STEEL_STRIP',
    label: existing?.label ?? 'نوار استیل دکوراتیو',
    orientation,
    refEdge,
    offsetMm: Math.max(0, patch.offsetMm ?? existing?.offsetMm ?? 60),
    widthMm: Math.max(1, patch.widthMm ?? existing?.widthMm ?? 10),
    depthMm: patch.depthMm ?? (nextMountMode === 'surface' ? 0 : 2),
    spanMode: existing?.spanMode ?? 'FULL',
    startMarginMm: existing?.startMarginMm ?? 0,
    endMarginMm: existing?.endMarginMm ?? 0,
    variant: patch.variant ?? existing?.variant ?? 'gold',
    mountMode: nextMountMode,
  };

  if (existingIdx >= 0) {
    prevEls[existingIdx] = nextEl;
  } else {
    prevEls.push(nextEl);
  }

  return {
    ...row,
    spec: {
      ...sp,
      surface: {
        ...prevSurface,
        surfaceElements: prevEls,
      },
    } as unknown as Record<string, unknown>,
  };
}

export function removeSteelStripsFromFlatPanel(row: StudioRow): StudioRow {
  if (row.kind !== 'FLAT_PANEL') return row;
  const sp = (row.spec ?? {}) as StudioFlatPanelSpec;
  if (!sp.surface?.surfaceElements?.length) return row;
  const nextEls = sp.surface.surfaceElements.filter(el => el.kind !== 'STEEL_STRIP');
  return {
    ...row,
    spec: {
      ...sp,
      surface: {
        ...sp.surface,
        surfaceElements: nextEls,
      },
    } as unknown as Record<string, unknown>,
  };
}

export function createQuickCountertopRow(
  rowId: string,
  projectDefaults?: StudioProjectDefaults,
): StudioRow {
  const defaultBands: EdgeBands = { L1: 2, L2: 2, W1: 2, W2: 2 };
  const spec: StudioFlatPanelSpec = {
    productCategory: 'PANEL',
    partName: 'صفحه کابینت',
    widthMm: 2400,
    heightMm: 600,
    thicknessMm: 36,
    materialType: projectDefaults?.materialType ?? 'MDF',
    edgeBandsMm: { state: 'VALUE', value: defaultBands },
  };
  return {
    studioRowId: rowId,
    label: 'صفحه کابینت',
    quantity: 1,
    kind: 'FLAT_PANEL',
    spec: spec as unknown as Record<string, unknown>,
    options: {
      'edge.bandsMm': { state: 'VALUE', value: defaultBands },
      'grain.direction': { state: 'VALUE', value: 'LENGTHWISE' },
    },
  };
}

export const FIXED_GRID_COL_SPECS: Record<string, FixedGridColSpec> = {
  select: {
    key: 'select',
    labelFa: 'انتخاب',
    idealWidth: 26,
    baseMinWidth: 26,
    maxWidth: 26,
    growWeight: 0,
    resizable: false,
  },
  expand: {
    key: 'expand',
    labelFa: 'تکمیلی',
    idealWidth: 44,
    baseMinWidth: 44,
    maxWidth: 44,
    growWeight: 0,
    resizable: false,
  },
  title: {
    key: 'title',
    labelFa: 'نوع / عنوان',
    idealWidth: 162,
    baseMinWidth: 138,
    maxWidth: 320,
    growWeight: 2.0,
    resizable: true,
  },
  dim1: {
    key: 'dim1',
    labelFa: 'عرض',
    idealWidth: 54,
    baseMinWidth: 48,
    maxWidth: 130,
    growWeight: 0,
    resizable: true,
    numeric: true,
  },
  dim2: {
    key: 'dim2',
    labelFa: 'ارتفاع',
    idealWidth: 56,
    baseMinWidth: 50,
    maxWidth: 130,
    growWeight: 0,
    resizable: true,
    numeric: true,
  },
  dim3: {
    key: 'dim3',
    labelFa: 'ضخامت',
    idealWidth: 46,
    baseMinWidth: 42,
    maxWidth: 100,
    growWeight: 0,
    resizable: true,
    numeric: true,
  },
  qty: {
    key: 'qty',
    labelFa: 'تعداد',
    idealWidth: 42,
    baseMinWidth: 38,
    maxWidth: 86,
    growWeight: 0,
    resizable: true,
    numeric: true,
  },
  cutDims: {
    key: 'cutDims',
    labelFa: 'برش',
    idealWidth: 82,
    baseMinWidth: 74,
    maxWidth: 160,
    growWeight: 0,
    resizable: true,
    numeric: true,
  },
  dfm: {
    key: 'dfm',
    labelFa: 'DFM',
    idealWidth: 40,
    baseMinWidth: 36,
    maxWidth: 92,
    growWeight: 0,
    resizable: true,
  },
  actions: {
    key: 'actions',
    labelFa: 'ابزار',
    idealWidth: 132,
    baseMinWidth: 124,
    maxWidth: 180,
    growWeight: 0,
    resizable: true,
  },
};

export function getGridColSpec(colKey: string): FixedGridColSpec & {
  optMeta?: GridInlineOptionMeta;
} {
  const fixed = FIXED_GRID_COL_SPECS[colKey];
  if (fixed) return fixed;
  const opt = GRID_INLINE_OPTION_BY_ID[colKey];
  if (opt) {
    return {
      key: opt.id,
      labelFa: opt.shortLabelFa,
      idealWidth: opt.idealWidth,
      baseMinWidth: opt.minWidth,
      maxWidth: opt.maxWidth,
      growWeight: opt.growWeight,
      resizable: true,
      numeric: opt.kind === 'number',
      optMeta: opt,
    };
  }
  return {
    key: colKey,
    labelFa: colKey,
    idealWidth: 80,
    baseMinWidth: 64,
    maxWidth: 160,
    growWeight: 0.5,
    resizable: true,
  };
}

export function isOptionApplicableToRow(row: StudioRow, optionId: string): boolean {
  if (row.kind === 'COMPOSITE_PROJECT' || row.kind === 'PARAMETRIC_ASSEMBLY') {
    return optionId === 'finish.coating' || optionId === 'finish.ralColor' || optionId === 'grain.direction' || optionId === 'packing.level';
  }
  const meta = GRID_INLINE_OPTION_BY_ID[optionId];
  if (!meta) return false;
  return meta.appliesTo.includes(row.kind as OptionRowKind);
}

export function resolveRowOptionTree(
  row: StudioRow,
  draft: StudioDraft,
): Record<string, ResolvedOptionEntry> {
  const rowKind: OptionRowKind =
    row.kind === 'COLUMN' || row.kind === 'CURVE_ARCH' || row.kind === 'LINEAR_TRIM'
      ? row.kind
      : 'FLAT_PANEL';
  return resolveOptionTree({
    rowKind,
    workshopStandards: draft.workshopStandards,
    projectDefaults: draft.projectDefaults,
    rowOptions: row.options,
  });
}

export interface FormattedInlineOptionDisplay {
  text: string;
  shortText: string;
  swatchHex: string | null;
  isActive: boolean;
  isInherited: boolean;
  effectiveValue: unknown;
}

export function formatPvcBandsSummary(bands: unknown): { text: string; shortText: string; active: boolean } {
  if (!bands || typeof bands !== 'object') return { text: 'ندارد', shortText: 'ندارد', active: false };
  const b = bands as Partial<Record<'L1' | 'L2' | 'W1' | 'W2', number>>;
  const L1 = Number(b.L1 ?? 0);
  const L2 = Number(b.L2 ?? 0);
  const W1 = Number(b.W1 ?? 0);
  const W2 = Number(b.W2 ?? 0);
  const vals = [L1, L2, W1, W2].filter(v => Number.isFinite(v) && v > 0);
  if (vals.length === 0) return { text: 'ندارد', shortText: 'ندارد', active: false };
  const m = Math.max(...vals);
  if (L1 > 0 && L2 > 0 && W1 > 0 && W2 > 0) {
    return { text: `۴ لبه ${m}mm`, shortText: `۴لبه ${m}`, active: true };
  }
  if (L1 > 0 && L2 > 0 && W1 === 0 && W2 === 0) {
    return { text: `۲ طول ${m}mm`, shortText: `۲طول ${m}`, active: true };
  }
  if (W1 > 0 && W2 > 0 && L1 === 0 && L2 === 0) {
    return { text: `۲ عرض ${m}mm`, shortText: `۲عرض ${m}`, active: true };
  }
  if ((L1 > 0 || L2 > 0) && W1 === 0 && W2 === 0) {
    return { text: `۱ طول ${m}mm`, shortText: `۱طول ${m}`, active: true };
  }
  return { text: `${vals.length} لبه ${m}mm`, shortText: `${vals.length}لبه ${m}`, active: true };
}

export function formatInlineOptionDisplay(
  row: StudioRow,
  optionId: string,
  resolvedTree: Record<string, ResolvedOptionEntry>,
  projectDefaults?: StudioProjectDefaults,
): FormattedInlineOptionDisplay {
  const meta = optionMetaForRow(row, optionId);
  const entry = resolvedTree[optionId];
  const rawRowOpt = row.options?.[optionId];
  const isInherited = !rawRowOpt || rawRowOpt.state === 'INHERITED';
  const effectiveValue =
    entry && entry.enabled ? entry.effectiveValue : rawRowOpt?.state === 'VALUE' ? rawRowOpt.value : undefined;

  if (!meta) {
    const s = effectiveValue === undefined || effectiveValue === null ? '—' : String(effectiveValue);
    return { text: s, shortText: s, swatchHex: null, isActive: Boolean(effectiveValue), isInherited, effectiveValue };
  }

  if (meta.kind === 'column_caps') {
    const platesConfig =
      row.kind === 'COLUMN' ? (row.spec as StudioColumnRowSpec)?.platesConfig : undefined;
    const sum = formatColumnCapsSummary(platesConfig);
    return {
      text: sum.text,
      shortText: sum.shortText,
      swatchHex: null,
      isActive: sum.isActive,
      isInherited: !sum.isActive,
      effectiveValue: platesConfig,
    };
  }

  if (meta.kind === 'panel_cutouts') {
    const surface =
      row.kind === 'FLAT_PANEL' ? (row.spec as StudioFlatPanelSpec)?.surface : undefined;
    const sum = formatPanelCutoutsSummary(surface);
    return {
      text: sum.text,
      shortText: sum.shortText,
      swatchHex: null,
      isActive: sum.isActive,
      isInherited: !sum.isActive,
      effectiveValue: surface?.faceFeatures ?? [],
    };
  }

  if (meta.kind === 'spec_enum') {
    const sp = (row.spec ?? {}) as Record<string, unknown>;
    let rowVal = '';
    let defaultVal = '';
    if (optionId === 'spec.productCategory') {
      rowVal = boardPanelRole(sp) ?? (typeof sp.productCategory === 'string' ? sp.productCategory : '');
      defaultVal = typeof projectDefaults?.productCategory === 'string' ? projectDefaults.productCategory : '';
    } else if (optionId === 'spec.materialType') {
      rowVal = typeof sp.materialType === 'string' ? sp.materialType : '';
      defaultVal = typeof projectDefaults?.materialType === 'string' ? projectDefaults.materialType : '';
    } else if (optionId === 'spec.role') {
      rowVal = typeof sp.role === 'string' ? sp.role : '';
      defaultVal = typeof projectDefaults?.role === 'string' ? projectDefaults.role : 'VISIBLE_FACADE';
    } else if (optionId === 'spec.routeProfile') {
      rowVal = typeof sp.routeProfile === 'string' ? sp.routeProfile : '';
      defaultVal = typeof projectDefaults?.routeProfile === 'string' ? projectDefaults.routeProfile : 'auto';
    }
    const rawStr = rowVal || defaultVal;
    const ch = meta.choices?.find(c => c.value === rawStr);
    const isActive = Boolean(rawStr && rawStr !== 'auto' && rawStr !== 'VISIBLE_FACADE');
    return {
      text: ch?.labelFa ?? (rawStr || 'پیش‌فرض'),
      shortText: ch?.shortFa ?? (rawStr || '—'),
      swatchHex: null,
      isActive,
      isInherited: !rowVal || rowVal === 'auto',
      effectiveValue: rawStr || (meta.choices?.[0]?.value ?? ''),
    };
  }

  if (meta.kind === 'miter') {
    const sum = formatMiterSummary(effectiveValue);
    return {
      text: sum.text,
      shortText: sum.shortText,
      swatchHex: null,
      isActive: sum.active,
      isInherited,
      effectiveValue: effectiveValue ?? 'none',
    };
  }

  if (meta.kind === 'doubling') {
    const sp = (row.spec ?? {}) as Record<string, unknown>;
    const rowThick =
      typeof sp.thicknessMm === 'number' && sp.thicknessMm > 0
        ? sp.thicknessMm
        : (projectDefaults?.thicknessMm ?? 16);
    const sum = formatDoublingSummary(effectiveValue, rowThick);
    return {
      text: sum.text,
      shortText: sum.shortText,
      swatchHex: null,
      isActive: sum.active,
      isInherited,
      effectiveValue: effectiveValue ?? 'none',
    };
  }

  if (meta.kind === 'ral') {
    const code = typeof effectiveValue === 'string' ? effectiveValue.trim() : '';
    const matched = code ? findStandardColor(code) : undefined;
    const short = code ? code.replace(/^RAL\s*/i, '') : '—';
    return {
      text: code || '—',
      shortText: short,
      swatchHex: matched?.hex ?? null,
      isActive: Boolean(code),
      isInherited,
      effectiveValue: code,
    };
  }

  if (meta.kind === 'catalog') {
    const code = typeof effectiveValue === 'string' ? effectiveValue.trim() : '';
    return {
      text: code || 'ساده',
      shortText: code || 'ساده',
      swatchHex: null,
      isActive: Boolean(code),
      isInherited,
      effectiveValue: code,
    };
  }

  if (meta.kind === 'pvc') {
    const pv = formatPvcBandsSummary(effectiveValue);
    return {
      text: pv.text,
      shortText: pv.shortText,
      swatchHex: null,
      isActive: pv.active,
      isInherited,
      effectiveValue,
    };
  }

  if (meta.kind === 'hinge') {
    const side = typeof effectiveValue === 'string' ? effectiveValue : 'none';
    const ch = meta.choices?.find(c => c.value === side);
    const cntEntry = resolvedTree['hardware.hingeCount'];
    const cnt =
      cntEntry?.enabled && typeof cntEntry.effectiveValue === 'number' && cntEntry.effectiveValue > 0
        ? cntEntry.effectiveValue
        : 0;
    const isActive = side !== 'none' && side !== '';
    const shortText = !isActive ? 'ندارد' : `${ch?.shortFa ?? side}${cnt > 0 ? `(${cnt})` : ''}`;
    const text = !isActive ? 'ندارد' : `${ch?.labelFa ?? side}${cnt > 0 ? ` (${cnt})` : ''}`;
    return { text, shortText, swatchHex: null, isActive, isInherited, effectiveValue: side };
  }

  if (meta.kind === 'number') {
    const n = typeof effectiveValue === 'number' && Number.isFinite(effectiveValue) ? effectiveValue : 0;
    return {
      text: n > 0 ? String(n) : '0',
      shortText: n > 0 ? String(n) : '0',
      swatchHex: null,
      isActive: n > 0,
      isInherited,
      effectiveValue: n,
    };
  }

  const strVal = typeof effectiveValue === 'string' ? effectiveValue : 'none';
  const ch = meta.choices?.find(c => c.value === strVal);
  const isActive = Boolean(strVal && strVal !== 'none' && strVal !== 'NONE' && strVal !== 'auto' && strVal !== 'AUTO');
  return {
    text: ch?.labelFa ?? strVal,
    shortText: ch?.shortFa ?? strVal,
    swatchHex: null,
    isActive,
    isInherited,
    effectiveValue: strVal,
  };
}

/**
 * Single source of truth for writing an option onto a StudioRow:
 * updates `row.options[optionId]`, mirrors top-level spec fields (`edgeBandsMm`, allowances),
 * and regenerates PlusChoob `canvas` when selecting a catalog door model.
 */
export function applyRowOptionPatch(
  row: StudioRow,
  optionId: string,
  nextVal: OptionValue<unknown>,
  projectDefaults?: StudioProjectDefaults,
): StudioRow {
  // NEVER write virtual or spec-backed columns into row.options!
  if (isRowSpecOrVirtualColId(optionId)) {
    const nextSpec: Record<string, unknown> = { ...(row.spec as Record<string, unknown>) };
    if (optionId === 'column.caps') {
      if (nextVal.state === 'INHERITED' || nextVal.state === 'EXPLICIT_ZERO' || nextVal.state === 'DISABLED') {
        return applyColumnCapsPatch(row, {
          topCap: { fitMode: 'OPEN', enabled: false },
          bottomCap: { fitMode: 'OPEN', enabled: false },
        });
      }
      if (nextVal.value && typeof nextVal.value === 'object') {
        const pc = nextVal.value as ColumnPlatesConfig;
        return applyColumnCapsPatch(row, {
          ...(pc.topCap ? { topCap: pc.topCap } : {}),
          ...(pc.bottomCap ? { bottomCap: pc.bottomCap } : {}),
          ...(pc.heightMode ? { heightMode: pc.heightMode } : {}),
        });
      }
      return row;
    }
    if (optionId === 'panel.cutouts') {
      if (row.kind !== 'FLAT_PANEL') return row;
      const prevSurface = ((nextSpec.surface ?? {}) as StaveSurfaceSpec);
      if (nextVal.state === 'INHERITED' || nextVal.state === 'EXPLICIT_ZERO' || nextVal.state === 'DISABLED') {
        nextSpec.surface = { ...prevSurface, faceFeatures: [] };
      } else if (Array.isArray(nextVal.value)) {
        nextSpec.surface = { ...prevSurface, faceFeatures: nextVal.value as FaceFeatureOp[] };
      }
      return { ...row, spec: nextSpec };
    }
    if (optionId === 'spec.productCategory') {
      delete nextSpec.panelRole;
      if (nextVal.state === 'VALUE' && typeof nextVal.value === 'string') {
        if (!optionMetaForRow(row, optionId).choices?.some(c => c.value === nextVal.value)) return row;
        const role = boardPanelRole({ productCategory: 'PANEL', panelRole: nextVal.value });
        nextSpec.productCategory = role ? 'PANEL' : nextVal.value;
        if (role) nextSpec.panelRole = role;
      } else {
        delete nextSpec.productCategory;
      }
      return { ...row, spec: nextSpec };
    }
    if (optionId === 'spec.materialType') {
      if (nextVal.state === 'VALUE' && typeof nextVal.value === 'string' && nextVal.value) {
        nextSpec.materialType = nextVal.value;
      } else {
        delete nextSpec.materialType;
      }
      return { ...row, spec: nextSpec };
    }
    if (optionId === 'spec.role') {
      if (nextVal.state === 'VALUE' && typeof nextVal.value === 'string') {
        nextSpec.role = nextVal.value as MaterialRole;
      } else {
        delete nextSpec.role;
      }
      return { ...row, spec: nextSpec };
    }
    if (optionId === 'spec.routeProfile') {
      if (nextVal.state === 'VALUE' && typeof nextVal.value === 'string' && nextVal.value !== 'auto') {
        nextSpec.routeProfile = nextVal.value as RouteProfile;
      } else {
        delete nextSpec.routeProfile;
      }
      return { ...row, spec: nextSpec };
    }
    return row;
  }

  const nextOpts: Record<string, OptionValue<unknown>> = {
    ...(row.options ?? {}),
    [optionId]: nextVal,
  };
  const nextSpec: Record<string, unknown> = { ...(row.spec as Record<string, unknown>) };

  if (optionId === 'allowance.pressOversizePerSideMm') {
    nextSpec.pressOversizePerSideMm = nextVal;
  } else if (optionId === 'allowance.cncTrimOversizePerSideMm') {
    nextSpec.cncTrimOversizePerSideMm = nextVal;
  } else if (optionId === 'allowance.ignoreUnderMm') {
    nextSpec.ignoreUnderMm = nextVal;
  } else if (optionId === 'edge.bandsMm') {
    nextSpec.edgeBandsMm = nextVal;
  } else if (optionId === 'decor.steelStrip' && row.kind === 'FLAT_PANEL') {
    const isCleared =
      nextVal.state === 'INHERITED' ||
      nextVal.state === 'EXPLICIT_ZERO' ||
      nextVal.state === 'DISABLED' ||
      (nextVal.state === 'VALUE' && nextVal.value === 'none');
    if (isCleared) {
      const prevSurface = nextSpec.surface as StaveSurfaceSpec | undefined;
      if (prevSurface?.surfaceElements?.length) {
        nextSpec.surface = {
          ...prevSurface,
          surfaceElements: prevSurface.surfaceElements.filter(el => el.kind !== 'STEEL_STRIP'),
        };
      }
    }
  } else if (
    optionId === 'facade.doorModelCode' &&
    nextVal.state === 'VALUE' &&
    typeof nextVal.value === 'string' &&
    row.kind === 'FLAT_PANEL'
  ) {
    const matchedDoor = getPlusChoobDoorByCode(nextVal.value);
    if (matchedDoor) {
      const spFlat = row.spec as StudioFlatPanelSpec;
      const existingCanvas = spFlat.canvas as FaceCanvas | undefined;
      const thick =
        typeof spFlat.thicknessMm === 'number' && spFlat.thicknessMm > 0
          ? spFlat.thicknessMm
          : (projectDefaults?.thicknessMm ?? 18);
      nextSpec.canvas = buildFaceCanvasForPlusChoobModel(matchedDoor, {
        faceId: existingCanvas?.faceId ?? 'face-0',
        thicknessMm: thick,
        panelWidthMm: spFlat.widthMm,
        panelHeightMm: spFlat.heightMm,
      });
    }
  }

  return {
    ...row,
    spec: nextSpec,
    options: nextOpts,
  };
}

export function getDefaultRowOptionValue(optionId: string): OptionValue<unknown> {
  const def = getOptionDefinition(optionId);
  if (optionId === 'edge.bandsMm') {
    return { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } as EdgeBands };
  }
  const val = def?.workshopDefault ?? def?.zeroValue;
  if (val === undefined) return { state: 'INHERITED' };
  return { state: 'VALUE', value: val };
}

// ============================================================================
// CANVAS 2D TEXT MEASUREMENT + FIT-TO-VIEWPORT FLOOR-PROTECTED SIZING ENGINE
// ============================================================================
const UI_FONT = '12px Vazirmatn, IRANSansX, "Segoe UI", Tahoma, sans-serif';
const UI_FONT_BOLD = '600 12px Vazirmatn, IRANSansX, "Segoe UI", Tahoma, sans-serif';
const MONO_FONT = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

let _measureCtx: CanvasRenderingContext2D | null | undefined;
const _measureCache = new Map<string, number>();

export function measureGridTextPx(text: string, font: string = MONO_FONT): number {
  const s = String(text ?? '');
  const key = `${font}|${s}`;
  const cached = _measureCache.get(key);
  if (cached !== undefined) return cached;

  if (_measureCtx === undefined) {
    try {
      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        // jsdom throws or returns null without canvas package; catch cleanly.
        _measureCtx = canvas.getContext ? canvas.getContext('2d') : null;
      } else {
        _measureCtx = null;
      }
    } catch {
      _measureCtx = null;
    }
  }

  let width: number;
  if (_measureCtx) {
    _measureCtx.font = font;
    width = Math.ceil(_measureCtx.measureText(s).width);
  } else {
    width = Math.ceil(s.length * 7.2);
  }
  if (_measureCache.size > 2500) _measureCache.clear();
  _measureCache.set(key, width);
  return width;
}

function readRowDimsSimple(row: StudioRow): { wMm?: number; hMm?: number; dMm?: number } {
  if (row.kind === 'FLAT_PANEL') {
    const sp = row.spec as StudioFlatPanelSpec;
    return { wMm: sp.widthMm, hMm: sp.heightMm, dMm: sp.thicknessMm };
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const cs = (sp.columnSpec ?? {}) as Record<string, unknown>;
    const colKind = typeof cs.kind === 'string' ? cs.kind : 'REGULAR';
    const hMm = typeof cs.heightMm === 'number' ? cs.heightMm : undefined;
    if (colKind === 'REGULAR') {
      return {
        wMm: typeof cs.diameterMm === 'number' ? cs.diameterMm : undefined,
        hMm,
        dMm: typeof cs.thicknessMm === 'number' ? cs.thicknessMm : undefined,
      };
    }
    if (colKind === 'RECT_CHAMFERED' || colKind === 'RECT_FILLETED') {
      return {
        wMm: typeof cs.widthMm === 'number' ? cs.widthMm : undefined,
        hMm,
        dMm: typeof cs.depthMm === 'number' ? cs.depthMm : undefined,
      };
    }
    const staves = Array.isArray(cs.staves) ? (cs.staves as Array<Record<string, unknown>>) : [];
    const totalW = staves.reduce((sum, st) => sum + Number(st.widthMm ?? 0), 0);
    return {
      wMm: totalW > 0 ? totalW : undefined,
      hMm: hMm ?? (typeof staves[0]?.heightMm === 'number' ? (staves[0].heightMm as number) : undefined),
      dMm: typeof staves[0]?.thicknessMm === 'number' ? (staves[0].thicknessMm as number) : undefined,
    };
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    return {
      wMm: asm?.overallDimsMm?.lengthMm,
      hMm: asm?.overallDimsMm?.heightMm,
      dMm: asm?.overallDimsMm?.depthMm,
    };
  }
  if (row.kind === 'LINEAR_TRIM') {
    const sp = row.spec as Record<string, unknown>;
    const body = (sp.mainBody ?? {}) as Record<string, unknown>;
    return {
      wMm: typeof sp.totalLengthMm === 'number' ? sp.totalLengthMm : undefined,
      hMm: typeof body.heightMm === 'number' ? body.heightMm : undefined,
      dMm: typeof body.thicknessMm === 'number' ? body.thicknessMm : undefined,
    };
  }
  if (row.kind === 'COMPOSITE_PROJECT') {
    const sp = row.spec as StudioCompositeProjectSpec;
    return { wMm: sp.subItems?.length ? 1200 : undefined, hMm: 2400, dMm: 450 };
  }
  const cur = (row.spec as StudioCurveArchRowSpec)?.curveArchSpec as Record<string, unknown> | undefined;
  const arc = (cur?.arc ?? {}) as Record<string, unknown>;
  return {
    wMm: typeof arc.finishedRadiusMm === 'number' ? arc.finishedRadiusMm : undefined,
    hMm: typeof cur?.heightMm === 'number' ? cur.heightMm : undefined,
    dMm: typeof cur?.depthMm === 'number' ? cur.depthMm : undefined,
  };
}

function fmtMmCompact(mm: number | undefined, unit: StudioDisplayUnit): string {
  if (typeof mm !== 'number' || !Number.isFinite(mm)) return '';
  if (unit === 'cm') return String(Math.round((mm / 10 + Number.EPSILON) * 100) / 100);
  return String(Math.round((mm + Number.EPSILON) * 10) / 10);
}

/**
 * Dynamic content-aware minimum width floor (px).
 * Guarantees a column can NEVER be shrunk narrower than the widest number or key label inside it.
 */
export function computeGridColumnFloorPx(
  colKey: string,
  rows: readonly StudioRow[],
  draft: StudioDraft,
  displayUnit: StudioDisplayUnit,
  compiledByRowId?: ReadonlyMap<string, CompiledStudioRow>,
): number {
  const spec = getGridColSpec(colKey);
  if (!spec.resizable) return spec.idealWidth;

  let floor = spec.baseMinWidth;

  if (colKey === 'dim1' || colKey === 'dim2' || colKey === 'dim3' || colKey === 'qty') {
    for (const r of rows) {
      if (colKey === 'dim3' && r.kind === 'CURVE_ARCH') continue;
      let txt = '';
      if (colKey === 'qty') {
        txt = String(r.quantity ?? 1);
      } else {
        const d = readRowDimsSimple(r);
        txt = fmtMmCompact(colKey === 'dim1' ? d.wMm : colKey === 'dim2' ? d.hMm : d.dMm, displayUnit);
      }
      const px = measureGridTextPx(txt, MONO_FONT) + 18;
      if (px > floor) floor = px;
    }
    return Math.min(spec.maxWidth, Math.ceil(floor));
  }

  if (colKey === 'cutDims') {
    if (compiledByRowId) {
      for (const r of rows) {
        const fc = compiledByRowId.get(r.studioRowId)?.bomItems?.[0]?.cutDims;
        if (!fc) continue;
        const txt = `${fmtMmCompact(fc.widthMm, displayUnit)}×${fmtMmCompact(fc.heightMm, displayUnit)}`;
        const px = measureGridTextPx(txt, MONO_FONT) + 16;
        if (px > floor) floor = px;
      }
    }
    return Math.min(spec.maxWidth, Math.ceil(floor));
  }

  if (colKey === 'title') {
    let maxLabelPx = 0;
    for (const r of rows) {
      const px = measureGridTextPx(r.label ?? '', UI_FONT);
      if (px > maxLabelPx) maxLabelPx = px;
    }
    const contentFloor = Math.min(250, Math.ceil(maxLabelPx + 74));
    return Math.min(spec.maxWidth, Math.max(spec.baseMinWidth, contentFloor));
  }

  if (spec.optMeta) {
    const meta = spec.optMeta;
    if (meta.kind === 'number') {
      for (const r of rows) {
        if (!isOptionApplicableToRow(r, meta.id)) continue;
        const tree = resolveRowOptionTree(r, draft);
        const disp = formatInlineOptionDisplay(r, meta.id, tree);
        const px = measureGridTextPx(disp.shortText, MONO_FONT) + 18;
        if (px > floor) floor = px;
      }
      return Math.min(spec.maxWidth, Math.ceil(floor));
    }
    for (const r of rows) {
      if (!isOptionApplicableToRow(r, meta.id)) continue;
      const tree = resolveRowOptionTree(r, draft);
      const disp = formatInlineOptionDisplay(r, meta.id, tree, draft.projectDefaults);
      const swatch = disp.swatchHex ? 14 : 0;
      const dot = !disp.isInherited && disp.isActive ? 7 : 0;
      const px = measureGridTextPx(disp.shortText, UI_FONT) + swatch + dot + 26;
      if (px > floor) floor = px;
    }
    return Math.min(spec.maxWidth - 8, Math.ceil(floor));
  }

  return floor;
}

export function computeGridColumnAutoFitPx(
  colKey: string,
  rows: readonly StudioRow[],
  draft: StudioDraft,
  displayUnit: StudioDisplayUnit,
  compiledByRowId?: ReadonlyMap<string, CompiledStudioRow>,
): number {
  const spec = getGridColSpec(colKey);
  if (!spec.resizable) return spec.idealWidth;
  const floor = computeGridColumnFloorPx(colKey, rows, draft, displayUnit, compiledByRowId);
  const headerPx = measureGridTextPx(spec.labelFa, UI_FONT_BOLD) + 18;
  return Math.max(floor, Math.min(spec.maxWidth, Math.ceil(headerPx)));
}

export interface FitLayoutResult {
  widths: Record<string, number>;
  floors: Record<string, number>;
  totalWidth: number;
  containerWidth: number;
  hasHorizontalScroll: boolean;
}

export function computeFitToViewportColumnWidths(params: {
  colKeys: readonly string[];
  containerWidth: number;
  userWidths: Readonly<Record<string, number>>;
  userHasOverflowed?: boolean;
  rows: readonly StudioRow[];
  draft: StudioDraft;
  displayUnit: StudioDisplayUnit;
  compiledByRowId?: ReadonlyMap<string, CompiledStudioRow>;
}): FitLayoutResult {
  const {
    colKeys,
    containerWidth,
    userWidths,
    userHasOverflowed = false,
    rows,
    draft,
    displayUnit,
    compiledByRowId,
  } = params;
  const safeContainerW = containerWidth > 320 ? Math.floor(containerWidth - 2) : 1120;

  const floors: Record<string, number> = {};
  const items = colKeys.map(key => {
    const spec = getGridColSpec(key);
    const floor = computeGridColumnFloorPx(key, rows, draft, displayUnit, compiledByRowId);
    floors[key] = floor;
    const stored = userWidths[key];
    const desired =
      spec.resizable && typeof stored === 'number' && Number.isFinite(stored) && stored > 0
        ? Math.max(floor, Math.min(spec.maxWidth, stored))
        : Math.max(floor, spec.idealWidth);
    return { key, spec, floor, width: desired };
  });

  let sum = items.reduce((acc, x) => acc + x.width, 0);

  if (sum < safeContainerW) {
    let extra = safeContainerW - sum;
    const growables = items.filter(x => x.spec.growWeight > 0 && x.width < x.spec.maxWidth);
    const totalWeight = growables.reduce((acc, x) => acc + x.spec.growWeight, 0);
    if (totalWeight > 0) {
      for (const item of growables) {
        const share = Math.floor(extra * (item.spec.growWeight / totalWeight));
        const next = Math.min(item.spec.maxWidth, item.width + share);
        extra -= next - item.width;
        item.width = next;
      }
      const titleItem = items.find(x => x.key === 'title');
      if (extra > 0 && titleItem && titleItem.width < titleItem.spec.maxWidth) {
        titleItem.width = Math.min(titleItem.spec.maxWidth, titleItem.width + extra);
      }
    }
  } else if (sum > safeContainerW && !userHasOverflowed) {
    let need = sum - safeContainerW;
    const shrinkables = items.filter(x => x.spec.resizable && x.width > x.floor);
    const totalSlack = shrinkables.reduce((acc, x) => acc + (x.width - x.floor), 0);
    if (totalSlack > 0) {
      for (const item of shrinkables) {
        const slack = item.width - item.floor;
        const cut = Math.min(slack, Math.ceil(need * (slack / totalSlack)));
        item.width -= cut;
        need -= cut;
        if (need <= 0) break;
      }
    }
  }

  const widths: Record<string, number> = {};
  let totalWidth = 0;
  for (const item of items) {
    widths[item.key] = Math.round(item.width);
    totalWidth += widths[item.key]!;
  }

  return {
    widths,
    floors,
    totalWidth,
    containerWidth: safeContainerW,
    hasHorizontalScroll: totalWidth > safeContainerW + 2,
  };
}

// ============================================================================
// REACTIVE IN-MEMORY CLIPBOARD (Option / Row / Column Face / Stave)
// ============================================================================
export interface StudioStaveClipboardPatch {
  profile?: FaceProfile;
  doorModelCode?: string;
  canvas?: FaceCanvas;
  miterEdges?: StaveSpec['miterEdges'];
  coating?: string;
  ralColor?: string;
  role?: 'VISIBLE_FACADE' | 'HIDDEN_WALL';
}

export type StudioGridClipboard =
  | {
      kind: 'option';
      optionId: string;
      value: OptionValue<unknown>;
      labelFa: string;
    }
  | {
      kind: 'row';
      options: Record<string, OptionValue<unknown>>;
      labelFa: string;
    }
  | {
      kind: 'stave';
      patch: StudioStaveClipboardPatch;
      labelFa: string;
    }
  | {
      kind: 'column_caps';
      platesConfig: Pick<ColumnPlatesConfig, 'topCap' | 'bottomCap' | 'heightMode'>;
      labelFa: string;
    };

let _clipboardState: StudioGridClipboard | null = null;
const _clipboardListeners = new Set<() => void>();

export function getStudioGridClipboard(): StudioGridClipboard | null {
  return _clipboardState;
}

export function setStudioGridClipboard(next: StudioGridClipboard | null): void {
  _clipboardState = next ? (JSON.parse(JSON.stringify(next)) as StudioGridClipboard) : null;
  for (const listener of _clipboardListeners) {
    listener();
  }
}

export function subscribeStudioGridClipboard(listener: () => void): () => void {
  _clipboardListeners.add(listener);
  return () => {
    _clipboardListeners.delete(listener);
  };
}

export function useStudioGridClipboard(): StudioGridClipboard | null {
  return React.useSyncExternalStore(
    subscribeStudioGridClipboard,
    getStudioGridClipboard,
    () => null,
  );
}

// ============================================================================
// CROSS-COMPONENT GRID ACTION EVENT BRIDGE (ContextMenu -> CommandGrid)
// ============================================================================
export type StudioGridActionDetail =
  | { type: 'openOptionCell'; rowId: string; optionId: string }
  | { type: 'pasteColumnAll'; optionId: string }
  | { type: 'resetColumnAll'; optionId: string }
  | { type: 'moveColumn'; colKey: string; delta: -1 | 1 }
  | { type: 'hideColumn'; colKey: string }
  | { type: 'autoFitColumn'; colKey: string }
  | { type: 'fitAllColumns' }
  | { type: 'openColumnManager' }
  | { type: 'openSettings' }
  | { type: 'openSelectiveCopy'; rowId: string }
  | { type: 'openRowDetails'; rowId: string }
  | { type: 'toggleExpandedDrawer'; rowId: string };

export function dispatchGridAction(detail: StudioGridActionDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<StudioGridActionDetail>('kardo:grid-action', { detail }));
}
