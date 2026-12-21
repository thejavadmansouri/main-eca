import type { OptionScope, StudioRowKind } from '@warehouse-os/wood-engine';
import { formatDoublingSummary } from './DoublingPicker';
import { formatMiterSummary } from './MiterDualSidePicker';

export type OptionUiControlType =
  | 'ENUM_CHIPS'
  | 'SELECT'
  | 'NUMBER_MM'
  | 'BOOLEAN'
  | 'COMPOUND_GROUP'
  | 'COLOR_RAL'
  | 'CATALOG_PICKER'
  | 'EDGE_4SIDE_PICKER'
  | 'MITER_4SIDE_PICKER'
  | 'DOUBLING_PICKER';

export type OptionUiCategory =
  | 'FINISH'
  | 'FACADE'
  | 'HARDWARE'
  | 'EDGE'
  | 'ALLOWANCE'
  | 'DECOR'
  | 'COLUMN'
  | 'CURVE'
  | 'PACKING';

export interface OptionUiVisibilityContext {
  rowKind: StudioRowKind;
  scope: OptionScope;
  resolvedValues: Record<string, unknown>;
}

export interface OptionUiChoice {
  value: string | number;
  labelFa: string;
  chipLabelFa?: string;
}

export interface OptionUiMeta {
  id: string;
  labelFa: string;
  icon: string;
  controlType: OptionUiControlType;
  category: OptionUiCategory;
  order: number;
  shortcut?: string;
  choices?: readonly OptionUiChoice[];
  visibleWhen?: (ctx: OptionUiVisibilityContext) => boolean;
  hintFa?: string;
  badgeFormatter?: (val: unknown) => string | null;
}

const isFlatPanel = (ctx: OptionUiVisibilityContext) => ctx.rowKind === 'FLAT_PANEL';
const isColumn = (ctx: OptionUiVisibilityContext) => ctx.rowKind === 'COLUMN';
const isCurve = (ctx: OptionUiVisibilityContext) => ctx.rowKind === 'CURVE_ARCH';

const OPTION_UI_LIST: readonly OptionUiMeta[] = [
  {
    id: 'facade.doorModelCode',
    labelFa: 'کد طرح / مدل درب',
    icon: 'LayoutGrid',
    controlType: 'CATALOG_PICKER',
    category: 'FACADE',
    order: 5,
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    hintFa: 'انتخاب از کاتالوگ پلاس‌چوب یا الگوهای پایه کاردو',
    badgeFormatter: val => (typeof val === 'string' && val.trim() ? val.trim() : null),
  },
  {
    id: 'finish.coating',
    labelFa: 'نوع پوشش / رنگ',
    icon: 'Paintbrush',
    controlType: 'ENUM_CHIPS',
    category: 'FINISH',
    order: 10,
    shortcut: '1',
    choices: [
      { value: 'POLYURETHANE', labelFa: 'پلی‌اورتان', chipLabelFa: 'پلی‌اورتان' },
      { value: 'MEMBRANE', labelFa: 'ممبران / وکیوم', chipLabelFa: 'ممبران' },
      { value: 'VENEER', labelFa: 'روکش چوب', chipLabelFa: 'روکش چوب' },
      { value: 'HIGHGLOSS', labelFa: 'هایگلاس', chipLabelFa: 'هایگلاس' },
      { value: 'RAW', labelFa: 'خام', chipLabelFa: 'خام' },
    ],
    badgeFormatter: val => {
      if (val === 'POLYURETHANE') return 'پلی‌اورتان';
      if (val === 'MEMBRANE') return 'ممبران';
      if (val === 'VENEER') return 'روکش چوب';
      if (val === 'HIGHGLOSS') return 'هایگلاس';
      if (val === 'RAW') return 'خام';
      return null;
    },
  },
  {
    id: 'finish.ralColor',
    labelFa: 'کد رنگ RAL',
    icon: 'Palette',
    controlType: 'COLOR_RAL',
    category: 'FINISH',
    order: 15,
    hintFa: 'انتخاب رنگ استاندارد RAL برای نمای کار',
    badgeFormatter: val => (typeof val === 'string' && val.trim() ? val.trim() : null),
  },
  {
    id: 'finish.doubleSided',
    labelFa: 'رنگ / روکش دورو',
    icon: 'FlipHorizontal',
    controlType: 'ENUM_CHIPS',
    category: 'FINISH',
    order: 20,
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'یک‌رو (پشت خام/سفید)' },
      { value: 'same_color', labelFa: 'دورو رنگ هم‌کد', chipLabelFa: 'دورو رنگ' },
      { value: 'veneer_both', labelFa: 'دورو روکش چوب', chipLabelFa: 'دورو روکش' },
    ],
    badgeFormatter: val =>
      val === 'same_color' ? 'دورو رنگ' : val === 'veneer_both' ? 'دورو روکش' : null,
  },
  {
    id: 'grain.direction',
    labelFa: 'جهت رگه چوب',
    icon: 'ArrowUpDown',
    controlType: 'ENUM_CHIPS',
    category: 'FINISH',
    order: 25,
    choices: [
      { value: 'NONE', labelFa: 'آزاد (چرخشی)', chipLabelFa: 'بدون رگه' },
      { value: 'LENGTHWISE', labelFa: 'عمودی (طول)', chipLabelFa: 'رگه طولی' },
      { value: 'WIDTHWISE', labelFa: 'افقی (عرض)', chipLabelFa: 'رگه عرضی' },
    ],
    badgeFormatter: val =>
      val === 'LENGTHWISE' ? 'رگه عمودی' : val === 'WIDTHWISE' ? 'رگه افقی' : null,
  },
  {
    id: 'facade.glass',
    labelFa: 'طرح شیشه‌خور',
    icon: 'Grid2x2',
    controlType: 'ENUM_CHIPS',
    category: 'FACADE',
    order: 30,
    shortcut: '2',
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: '1x1', labelFa: 'شیشه 1x1', chipLabelFa: 'شیشه 1x1' },
      { value: '2x2', labelFa: 'شیشه 2x2', chipLabelFa: 'شیشه 2x2' },
      { value: '3x2', labelFa: 'شیشه 3x2', chipLabelFa: 'شیشه 3x2' },
      { value: '4x2', labelFa: 'شیشه 4x2', chipLabelFa: 'شیشه 4x2' },
    ],
    badgeFormatter: val => (typeof val === 'string' && val !== 'none' ? `شیشه ${val}` : null),
  },
  {
    id: 'facade.slat',
    labelFa: 'طرح میله‌ای',
    icon: 'Columns3',
    controlType: 'ENUM_CHIPS',
    category: 'FACADE',
    order: 40,
    shortcut: '3',
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'vertical', labelFa: 'میله عمودی', chipLabelFa: 'میله عمودی' },
      { value: 'horizontal', labelFa: 'میله افقی', chipLabelFa: 'میله افقی' },
    ],
    badgeFormatter: val =>
      val === 'vertical' ? 'میله عمودی' : val === 'horizontal' ? 'میله افقی' : null,
  },
  {
    id: 'facade.striped',
    labelFa: 'طرح راه‌راه',
    icon: 'AlignJustify',
    controlType: 'ENUM_CHIPS',
    category: 'FACADE',
    order: 50,
    shortcut: '6',
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'vertical', labelFa: 'راه‌راه عمودی', chipLabelFa: 'راه‌راه عمودی' },
      { value: 'horizontal', labelFa: 'راه‌راه افقی', chipLabelFa: 'راه‌راه افقی' },
    ],
    badgeFormatter: val =>
      val === 'vertical' ? 'راه‌راه عمودی' : val === 'horizontal' ? 'راه‌راه افقی' : null,
  },
  {
    id: 'facade.cornerRadiusMm',
    labelFa: 'شعاع گوشه‌گرد',
    icon: 'RoundedCorner',
    controlType: 'NUMBER_MM',
    category: 'FACADE',
    order: 55,
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    hintFa: 'شعاع گردکردن گوشه‌ها به میلی‌متر (۰ = تیز)',
    badgeFormatter: val =>
      typeof val === 'number' && val > 0 ? `گوشه‌گرد R${Math.round(val)}` : null,
  },
  {
    id: 'lighting.liner',
    labelFa: 'لاینر نوری',
    icon: 'Lightbulb',
    controlType: 'ENUM_CHIPS',
    category: 'FACADE',
    order: 60,
    shortcut: '8',
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'vertical', labelFa: 'لاینر عمودی', chipLabelFa: 'لاینر عمودی' },
      { value: 'horizontal', labelFa: 'لاینر افقی', chipLabelFa: 'لاینر افقی' },
      { value: 'recessed', labelFa: 'لاینر توکار', chipLabelFa: 'لاینر توکار' },
      { value: 'surface', labelFa: 'لاینر روکار', chipLabelFa: 'لاینر روکار' },
    ],
    badgeFormatter: val => (typeof val === 'string' && val !== 'none' ? `لاینر ${val}` : null),
  },
  {
    id: 'hardware.hingeSide',
    labelFa: 'سمت لولای گازور',
    icon: 'DoorOpen',
    controlType: 'ENUM_CHIPS',
    category: 'HARDWARE',
    order: 70,
    visibleWhen: isFlatPanel,
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'left', labelFa: 'گازور چپ', chipLabelFa: 'گازور چپ' },
      { value: 'right', labelFa: 'گازور راست', chipLabelFa: 'گازور راست' },
      { value: 'top', labelFa: 'گازور بالا', chipLabelFa: 'گازور بالا' },
    ],
    badgeFormatter: val =>
      val === 'left'
        ? 'گازور چپ'
        : val === 'right'
          ? 'گازور راست'
          : val === 'top'
            ? 'گازور بالا'
            : null,
  },
  {
    id: 'hardware.hingeCount',
    labelFa: 'تعداد گازور',
    icon: 'Hash',
    controlType: 'NUMBER_MM',
    category: 'HARDWARE',
    order: 75,
    visibleWhen: ctx =>
      isFlatPanel(ctx) &&
      typeof ctx.resolvedValues['hardware.hingeSide'] === 'string' &&
      ctx.resolvedValues['hardware.hingeSide'] !== 'none',
    badgeFormatter: val => (typeof val === 'number' && val > 0 ? `${val} عدد گازور` : null),
  },
  {
    id: 'hardware.handleType',
    labelFa: 'نوع دستگیره',
    icon: 'GripHorizontal',
    controlType: 'SELECT',
    category: 'HARDWARE',
    order: 80,
    visibleWhen: isFlatPanel,
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'two_hole_96', labelFa: 'دوپیچ ۹۶mm' },
      { value: 'two_hole_128', labelFa: 'دوپیچ ۱۲۸mm' },
      { value: 'two_hole_160', labelFa: 'دوپیچ ۱۶۰mm' },
      { value: 'two_hole_192', labelFa: 'دوپیچ ۱۹۲mm' },
      { value: 'two_hole_320', labelFa: 'دوپیچ ۳۲۰mm' },
      { value: 'knob', labelFa: 'دکمه‌ای (تک‌پیچ)' },
      { value: 'gola_top', labelFa: 'مخفی بالا (J-Pull)' },
      { value: 'gola_bottom', labelFa: 'مخفی پایین (J-Pull)' },
      { value: 'tip_on', labelFa: 'تیپ‌آن (مگنتی)' },
    ],
    badgeFormatter: val => (typeof val === 'string' && val !== 'none' ? val : null),
  },
  {
    id: 'hardware.handlePosition',
    labelFa: 'موقعیت دستگیره',
    icon: 'Move',
    controlType: 'ENUM_CHIPS',
    category: 'HARDWARE',
    order: 85,
    visibleWhen: ctx =>
      isFlatPanel(ctx) &&
      typeof ctx.resolvedValues['hardware.handleType'] === 'string' &&
      ctx.resolvedValues['hardware.handleType'] !== 'none',
    choices: [
      { value: 'auto', labelFa: 'خودکار' },
      { value: 'top', labelFa: 'بالا' },
      { value: 'bottom', labelFa: 'پایین' },
      { value: 'center', labelFa: 'وسط' },
      { value: 'left', labelFa: 'چپ' },
      { value: 'right', labelFa: 'راست' },
    ],
  },
  {
    id: 'hardware.shelfPins',
    labelFa: 'سوراخ پین طبقه',
    icon: 'MoreVertical',
    controlType: 'ENUM_CHIPS',
    category: 'HARDWARE',
    order: 90,
    visibleWhen: isFlatPanel,
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'system32_full', labelFa: 'سیستم ۳۲ کامل', chipLabelFa: 'پین ۳۲ کامل' },
      { value: 'system32_mid', labelFa: 'میانی (۳ تایی)', chipLabelFa: 'پین میانی' },
    ],
    badgeFormatter: val =>
      val === 'system32_full' ? 'پین ۳۲ کامل' : val === 'system32_mid' ? 'پین میانی' : null,
  },
  {
    id: 'edge.bandsMm',
    labelFa: 'نوار PVC چهار لبه (mm)',
    icon: 'Square',
    controlType: 'EDGE_4SIDE_PICKER',
    category: 'EDGE',
    order: 100,
    visibleWhen: isFlatPanel,
    hintFa: 'ضخامت نوار هر لبه به میلی‌متر (کسر دقیق از ابعاد برش)',
  },
  {
    id: 'edge.thicknessMm',
    labelFa: 'ضخامت پیش‌فرض نوار',
    icon: 'Ruler',
    controlType: 'ENUM_CHIPS',
    category: 'EDGE',
    order: 105,
    visibleWhen: isFlatPanel,
    choices: [
      { value: 1, labelFa: '۱ میل' },
      { value: 2, labelFa: '۲ میل' },
    ],
    badgeFormatter: val => (typeof val === 'number' && val > 0 ? `نوار ${val}mm` : null),
  },
  {
    id: 'edge.backGroove',
    labelFa: 'شیار فیبر پشت',
    icon: 'PanelRightDashed',
    controlType: 'SELECT',
    category: 'EDGE',
    order: 110,
    visibleWhen: isFlatPanel,
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'back_left', labelFa: 'شیار لبه چپ' },
      { value: 'back_right', labelFa: 'شیار لبه راست' },
      { value: 'back_top', labelFa: 'شیار لبه بالا' },
      { value: 'back_bottom', labelFa: 'شیار لبه پایین' },
    ],
  },
  {
    id: 'edge.miter',
    labelFa: 'فارسی‌بر ۴۵° لبه‌ها (پشت و رو)',
    icon: 'Scissors',
    controlType: 'MITER_4SIDE_PICKER',
    category: 'EDGE',
    order: 115,
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    hintFa: 'انتخاب گرافیکی فارسی‌بر ۴۵° برای هر ۴ لبه پشت و هر ۴ لبه رو',
    badgeFormatter: val => {
      const s = formatMiterSummary(val);
      return s.active ? s.shortText : null;
    },
  },
  {
    id: 'edge.doubling',
    labelFa: 'دوبل‌کاری / تریپل و ضخامت لایه‌ها',
    icon: 'Layers',
    controlType: 'DOUBLING_PICKER',
    category: 'EDGE',
    order: 116,
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    hintFa: 'انتخاب گرافیکی دوبل/تریپل لبه‌ای (۴ جهت) یا سرتاسری با ضخامت مستقل هر لایه ورق',
    badgeFormatter: val => {
      const s = formatDoublingSummary(val);
      return s.active ? s.shortText : null;
    },
  },
  {
    id: 'allowance.pressOversizePerSideMm',
    labelFa: 'اضافه پرس هر طرف (mm)',
    icon: 'Maximize2',
    controlType: 'NUMBER_MM',
    category: 'ALLOWANCE',
    order: 120,
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    hintFa: 'اضافه خالص پرس وکیوم/روکش برای هر لبه (مثلاً ۱۰ یا ۱۵ میلی‌متر)',
    badgeFormatter: val => (typeof val === 'number' ? `+${val}mm پرس` : null),
  },
  {
    id: 'allowance.cncTrimOversizePerSideMm',
    labelFa: 'اضافه دوربُر CNC هر طرف (mm)',
    icon: 'Crop',
    controlType: 'NUMBER_MM',
    category: 'ALLOWANCE',
    order: 125,
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    hintFa: 'اضافه دوربری CNC جدا از اضافه پرس',
    badgeFormatter: val => (typeof val === 'number' && val > 0 ? `+${val}mm دوربر` : null),
  },
  {
    id: 'allowance.ignoreUnderMm',
    labelFa: 'حد نادیده‌گرفتن نوار (mm)',
    icon: 'Filter',
    controlType: 'NUMBER_MM',
    category: 'ALLOWANCE',
    order: 128,
    visibleWhen: isFlatPanel,
  },
  {
    id: 'decor.steelStrip',
    labelFa: 'نوار استیل دکوراتیو',
    icon: 'Sparkles',
    controlType: 'ENUM_CHIPS',
    category: 'DECOR',
    order: 130,
    shortcut: '7',
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'gold', labelFa: 'استیل طلایی', chipLabelFa: 'استیل طلایی' },
      { value: 'silver', labelFa: 'استیل نقره‌ای', chipLabelFa: 'استیل نقره‌ای' },
      { value: 'black', labelFa: 'استیل مشکی', chipLabelFa: 'استیل مشکی' },
    ],
    badgeFormatter: val => (typeof val === 'string' && val !== 'none' ? `استیل ${val}` : null),
  },
  {
    id: 'decor.columnFlower',
    labelFa: 'گل و سرستون',
    icon: 'Flower2',
    controlType: 'ENUM_CHIPS',
    category: 'DECOR',
    order: 140,
    shortcut: '4',
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'classic', labelFa: 'سرستون کلاسیک', chipLabelFa: 'سرستون کلاسیک' },
      { value: 'neoclassic', labelFa: 'سرستون نئوکلاسیک', chipLabelFa: 'نئوکلاسیک' },
      { value: 'fluted', labelFa: 'ستون شیاردار', chipLabelFa: 'ستون شیاردار' },
    ],
  },
  {
    id: 'decor.crownPlinth',
    labelFa: 'تاج و پاخور',
    icon: 'Crown',
    controlType: 'ENUM_CHIPS',
    category: 'DECOR',
    order: 150,
    shortcut: '5',
    visibleWhen: ctx => ctx.rowKind !== 'CURVE_ARCH',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'classic', labelFa: 'تاج کلاسیک', chipLabelFa: 'تاج کلاسیک' },
      { value: 'neoclassic', labelFa: 'تاج نئوکلاسیک', chipLabelFa: 'تاج نئوکلاسیک' },
      { value: 'modern', labelFa: 'پاخور مدرن', chipLabelFa: 'پاخور مدرن' },
    ],
  },
  {
    id: 'column.capital',
    labelFa: 'سرستون سازه‌ای',
    icon: 'Landmark',
    controlType: 'ENUM_CHIPS',
    category: 'COLUMN',
    order: 160,
    visibleWhen: isColumn,
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'classic', labelFa: 'کلاسیک' },
      { value: 'neoclassic', labelFa: 'نئوکلاسیک' },
      { value: 'modern', labelFa: 'مدرن' },
    ],
  },
  {
    id: 'curve.skin',
    labelFa: 'فرمول پوسته قوس',
    icon: 'Waves',
    controlType: 'ENUM_CHIPS',
    category: 'CURVE',
    order: 170,
    visibleWhen: isCurve,
    choices: [
      { value: 'SOLID_MACHINED', labelFa: 'تراش یکپارچه CNC' },
      { value: 'SOLID_LAMINATED', labelFa: 'لمینت لایه‌ای' },
      { value: '5+3', labelFa: '۵+۳ (دو لایه)' },
      { value: '3+3+3', labelFa: '۳+۳+۳ (سه لایه)' },
      { value: 'Kerf 16+3', labelFa: 'کرف ۱۶+۳' },
      { value: 'SEGMENTED_FACETED', labelFa: 'لت‌دار چندوجهی' },
    ],
  },
  {
    id: 'packing.level',
    labelFa: 'سطح بسته‌بندی',
    icon: 'Package',
    controlType: 'ENUM_CHIPS',
    category: 'PACKING',
    order: 180,
    shortcut: '9',
    choices: [
      { value: 'none', labelFa: 'ندارد' },
      { value: 'standard', labelFa: 'بسته استاندارد', chipLabelFa: 'بسته استاندارد' },
      { value: 'premium', labelFa: 'بسته ویژه', chipLabelFa: 'بسته ویژه' },
    ],
    badgeFormatter: val =>
      val === 'standard' ? 'بسته استاندارد' : val === 'premium' ? 'بسته ویژه' : null,
  },
];

export const OPTION_UI_REGISTRY: Record<string, OptionUiMeta> = Object.fromEntries(
  OPTION_UI_LIST.map(item => [item.id, item]),
);

export function getOptionUiMeta(optionId: string): OptionUiMeta | undefined {
  return OPTION_UI_REGISTRY[optionId];
}

export function listOptionUiMeta(): OptionUiMeta[] {
  return [...OPTION_UI_LIST].sort((a, b) => a.order - b.order);
}

export function getVisibleOptionUiList(ctx: OptionUiVisibilityContext): OptionUiMeta[] {
  return listOptionUiMeta().filter(meta => (meta.visibleWhen ? meta.visibleWhen(ctx) : true));
}
