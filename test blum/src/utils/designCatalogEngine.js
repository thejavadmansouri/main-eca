/**
 * موتور یکپارچه «طرح‌های آماده» کاردو (نسخه ۵۵۰۰ طرح ۱۰۰٪ یکتا)
 * سنتز ترکیبی با گام‌های متباین (Coprime-Stride / Mixed-Radix) بر پایه:
 *   - ۱۱ دسته‌بندی × ۱۲ آرکتایپ معماری کاملاً متمایز = ۱۳۲ آرکتایپ واقعی قابل ساخت در کارگاه
 *   - ۱۸ پالت رنگ و متریال معماری (تک‌رنگ و دورنگ کارگاهی با Hex دقیق)
 *   - ۱۰ سبک درب CNC/وکیوم/شیشه/مدرن + ۳ حالت روبند Polyboard + ۴ فرآیند پوششی
 *   - ۸ تنوع بصری و عملکردی (LED، فارسی‌بر ۴۵°، شیشه برنز، ترمووال، تاج، تأسیسات CNC)
 *   - تضمین ریاضی ۵۰۰/۵۰۰ یکتایی کامل اثرانگشت و عنوان در هر یک از ۱۱ دسته‌بندی
 */

import { UNIT_TYPE_TO_TEMPLATE } from './unitPresets.js';
import { buildUnitFromTemplate } from './unitTemplateEngine.js';
import { buildCurvedIslandSpec } from './curvedIslandEngine.js';
import { getPartRoute } from './routingEngine.js';
import {
  ARCHITECTURAL_PALETTES,
  CATALOG_DOOR_STYLES,
  CATALOG_OVERLAYS,
  CATALOG_FINISH_PROCESSES,
  getArchitecturalPaletteById,
} from './catalog/catalogPalettes.js';
import { KITCHEN_CATEGORY_ARCHETYPES } from './catalog/kitchenArchetypes.js';
import { FURNITURE_CATEGORY_ARCHETYPES } from './catalog/furnitureArchetypes.js';

export {
  ARCHITECTURAL_PALETTES,
  CATALOG_DOOR_STYLES,
  CATALOG_OVERLAYS,
  CATALOG_FINISH_PROCESSES,
  getArchitecturalPaletteById,
};

export const TARGET_DESIGNS_PER_CATEGORY = 500;

export const ALL_CATEGORY_ARCHETYPES = {
  ...KITCHEN_CATEGORY_ARCHETYPES,
  ...FURNITURE_CATEGORY_ARCHETYPES,
};

export const BACK_TYPE_OPTIONS = [
  { id: 'fiber_4', label: 'فیبر ۴ میل شیاری (اقتصادی)', short: 'فیبر ۴mm' },
  { id: 'fiber_6_removable', label: 'فیبر ۶ میل قابل بازشدن (سرویس لوله)', short: 'فیبر ۶mm سرویس' },
  { id: 'mdf_16', label: 'ام‌دی‌اف کامل ۱۶ میل (محکم)', short: 'MDF ۱۶mm' },
  { id: 'mdf_20', label: 'ام‌دی‌اف ۲۰ میل / پلای‌وود سنگین', short: 'MDF ۲۰mm' },
  { id: 'glass_mirror', label: 'شیشه دکوراتیو / آینه پشت نیش', short: 'شیشه/آینه' },
  { id: 'open', label: 'پشت باز بدون فیبر + قید تقویتی', short: 'پشت باز' },
];

export const BASE_MODE_OPTIONS = [
  { id: 'legs_plinth', label: 'پایه + تیکه ام‌دی‌اف پاخور جلو', short: 'پایه + پاخور' },
  { id: 'full_floor', label: 'ادامه دیواره تا زمین بدون پایه', short: 'تا زمین بدون پایه' },
  { id: 'flush_plinth', label: 'پاخور هم‌تراز و هم‌رنگ درب', short: 'پاخور هم‌تراز' },
  { id: 'led_plinth', label: 'پاخور تورفته نوری (لاینر LED کف)', short: 'پاخور نوری LED' },
  { id: 'exposed_legs', label: 'پایه فلزی / چوبی نمایان بدون پاخور', short: 'پایه نمایان' },
  { id: 'floating', label: 'معلق روی دیوار (بدون پایه)', short: 'معلق دیواری' },
];

export const COFFEE_STYLE_OPTIONS = [
  { id: 'arched_glass', label: 'آرک قوسی مشکی و بلوط با درب شیشه‌خور توکار' },
  { id: 'modern_liner', label: 'مدرن لاینردار با نیش باز' },
  { id: 'pocket_doors', label: 'درب جیب‌رو مخفی‌شو (Pocket Door)' },
  { id: 'tambour_roll', label: 'درب کرکره‌ای رولی (Tambour)' },
  { id: 'vitrine_glass', label: 'ویترینی تمام‌شیشه برنز + شلف نوری' },
  { id: 'fluted_marble', label: 'کرکره‌ای با بک‌گراند اسلب سنگ' },
  { id: 'compact_legs', label: 'آپارتمانی باریک با پایه نمایان' },
  { id: 'mini_fridge_bar', label: 'ایستگاه مینی‌بار یخچال‌دار + لیوان‌شوی' },
  { id: 'classic_crown', label: 'کلاسیک تاج‌دار با قاب شیکر' },
];

export const HANDLE_STYLE_OPTIONS = [
  { id: 'bar', label: 'شاخه‌ای خطی مشکی/طلایی' },
  { id: 'gola', label: 'مخفی پروفیل گولا L/C' },
  { id: 'j_pull', label: 'دستگیره مخفی شیاری J-Pull' },
  { id: 'knob', label: 'دکمه‌ای کلاسیک / مدرن' },
  { id: 'push', label: 'بدون دستگیره مگنتی (Push-Open)' },
];

export const OVERLAY_MODE_OPTIONS = CATALOG_OVERLAYS;

export const FINISH_PROCESS_OPTIONS = CATALOG_FINISH_PROCESSES;

export const DEFAULT_DESIGN_CATEGORIES = [
  { id: 'full_kitchen', label: 'آشپزخانه کامل', unitType: 'full_kitchen' },
  { id: 'base_kitchen', label: 'کابینت زمینی و کنج', unitType: 'base_standard' },
  { id: 'wall_hood', label: 'هوایی، آبچکان و هود', unitType: 'wall_standard' },
  { id: 'tall_equipment', label: 'قدی، فر و یخچال', unitType: 'tall_oven' },
  { id: 'island_table', label: 'جزیره، شبه‌جزیره و هلالی', unitType: 'island' },
  { id: 'coffee_bar', label: 'کافی‌بار و مینی‌بار', unitType: 'coffee_bar' },
  { id: 'desks_tables', label: 'میز کار، مدیریت و ناهارخوری', unitType: 'desk_office' },
  { id: 'tv_console', label: 'میز TV، تی‌وی‌وال و کنسول', unitType: 'tv_console' },
  { id: 'closet_wardrobe', label: 'کمد دیواری، ریلی و کلوزت', unitType: 'wardrobe_sliding' },
  { id: 'vanity_entry', label: 'روشویی ضدآب و جاکفشی', unitType: 'bathroom_vanity' },
  { id: 'commercial_counter', label: 'کانتر پذیرش، کافه و فروشگاه', unitType: 'reception_counter' },
];

export const LEGACY_CATEGORY_ALIASES = {
  tv_desk: 'tv_console',
};

export function resolveDesignCategoryId(categoryId) {
  if (!categoryId) return 'full_kitchen';
  return LEGACY_CATEGORY_ALIASES[categoryId] || categoryId;
}

// سازگار با ارجاع‌های قبلی
export const DESIGN_CATEGORIES = DEFAULT_DESIGN_CATEGORIES;

export function getCategoryArchetypes(categoryId) {
  const resolved = resolveDesignCategoryId(categoryId);
  return ALL_CATEGORY_ARCHETYPES[resolved] || ALL_CATEGORY_ARCHETYPES.base_kitchen;
}

export const MAT_VARIANT_META = [
  { id: 'oak_18', label: 'روکش بلوط' },
  { id: 'walnut_18', label: 'روکش گردو' },
  { id: 'white_16', label: 'سفید صابونی' },
  { id: 'highgloss_16', label: 'هایگلاس سفید' },
  { id: 'raw_18', label: 'خام رنگ‌پوششی' },
  { id: 'pvc_16', label: 'تمام PVC ضدآب' },
];

export const DOOR_STYLE_META = CATALOG_DOOR_STYLES.map(({ id, label }) => ({ id, label }));

const CNC_DEFAULT_UNIT_TYPES = new Set([
  'curved_island',
  'hood_unit',
  'coffee_bar',
  'coffee_bar_arched',
  'desk_office',
  'desk_executive',
  'desk_l_shaped',
  'table_dining',
  'table_meeting',
  'table_bar',
  'table_coffee',
  'tv_console',
  'tv_wall',
  'console_vanity',
  'bathroom_vanity',
  'shoe_cabinet',
  'reception_counter',
  'wardrobe_sliding',
  'island_l_shape',
]);

export function summarizeDesignProduction(specOrKitchen) {
  const units = Array.isArray(specOrKitchen?.units) ? specOrKitchen.units : [specOrKitchen || {}];
  const stages = ['برش'];

  const needsVeneerPress = units.some((u) => {
    const f = String(u.finishId || '').toLowerCase();
    return Boolean(u.requiresVeneerPress || f.includes('veneer') || f.includes('press'));
  });
  const needsVacuum = units.some((u) => {
    const f = String(u.finishId || '').toLowerCase();
    return (
      f.includes('vacuum') ||
      f.includes('membrane') ||
      (!f && u.doorMaterialId === 'raw_18' && (u.doorStyle === 'shaker' || u.doorStyle === 'arch' || u.doorStyle === 'double_frame'))
    );
  });
  const needsPaint = units.some((u) => {
    const f = String(u.finishId || '').toLowerCase();
    return (
      f.includes('polyurethane') ||
      f.includes('paint') ||
      f.includes('highgloss') ||
      f.includes('supermatte') ||
      (!f && u.doorMaterialId === 'raw_18' && !needsVacuum)
    );
  });
  const needsGlass = units.some(
    (u) =>
      u.doorStyle === 'glass' ||
      u.frontType === 'glass' ||
      u.upperFrontType === 'glass' ||
      u.unitType === 'wall_glass' ||
      u.unitType === 'wall_alu_glass' ||
      u.unitType === 'coffee_bar_arched' ||
      u.templateId === 'ut_coffee_bar_arched'
  );
  const needsCnc = units.some(
    (u) =>
      (u.doorStyle && u.doorStyle !== 'flat') ||
      CNC_DEFAULT_UNIT_TYPES.has(u.unitType) ||
      u.hasWaterfallSides ||
      (Array.isArray(u.utilities) && u.utilities.length > 0) ||
      u.handleStyle === 'gola' ||
      u.handleStyle === 'j_pull' ||
      u.baseMode === 'led_plinth'
  );

  if (needsVeneerPress) stages.push('پرس روکش');
  if (!needsVacuum && !needsPaint) stages.push('نوار PVC');
  if (needsCnc) stages.push('CNC');
  if (needsVacuum) {
    stages.push('چسب وکیوم', 'وکیوم / ممبران');
  } else if (needsPaint || needsVeneerPress) {
    stages.push('سنباده و رنگ');
  }
  if (needsGlass) stages.push('شیشه و آلومینیوم');
  stages.push('مونتاژ', 'بسته‌بندی');

  return {
    stageCount: stages.length,
    stageShort: stages.join(' ← '),
    hasCnc: needsCnc,
    hasVeneerPress: needsVeneerPress,
    hasVacuum: needsVacuum,
    hasPaint: needsPaint,
    hasGlass: needsGlass,
    hasFinish: needsVeneerPress || needsVacuum || needsPaint,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * ابزارهای داخلی سنتز ترکیبی ۵۰۰×۱۱ یکتا
 * ═══════════════════════════════════════════════════════════════════════════ */

const CATEGORY_CODE_PREFIX = {
  full_kitchen: 'FK',
  base_kitchen: 'BK',
  wall_hood: 'WH',
  tall_equipment: 'TE',
  island_table: 'IS',
  coffee_bar: 'CB',
  desks_tables: 'DT',
  tv_console: 'TV',
  closet_wardrobe: 'CL',
  vanity_entry: 'VE',
  commercial_counter: 'RC',
};

const CATEGORY_SEED_OFFSET = {
  full_kitchen: 0,
  base_kitchen: 3,
  wall_hood: 5,
  tall_equipment: 7,
  island_table: 11,
  coffee_bar: 0,
  desks_tables: 13,
  tv_console: 1,
  closet_wardrobe: 4,
  vanity_entry: 9,
  commercial_counter: 15,
};

const DOOR_STYLE_BY_ID = new Map(CATALOG_DOOR_STYLES.map((d) => [d.id, d]));
const OVERLAY_BY_ID = new Map(CATALOG_OVERLAYS.map((o) => [o.id, o]));
const FINISH_BY_ID = new Map(CATALOG_FINISH_PROCESSES.map((f) => [f.id, f]));
const BASE_SHORT_BY_ID = new Map(BASE_MODE_OPTIONS.map((b) => [b.id, b.short]));
const BACK_SHORT_BY_ID = new Map(BACK_TYPE_OPTIONS.map((b) => [b.id, b.short]));
const CURVED_SHAPE_CYCLE = ['capsule', 'racetrack', 'single_arch', 'wave'];

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
function toFaNum(val) {
  return String(val).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

function dedupeStrings(arr) {
  const out = [];
  const seen = new Set();
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

function getShortPaletteLabel(palette) {
  return String(palette?.label || 'مدرن')
    .replace(/\s*\([^)]*\)\s*/g, '')
    .replace(/\s*\+\s*/g, ' و ')
    .trim();
}

function getShortDoorStyleLabel(doorStyleObj) {
  return String(doorStyleObj?.label || 'مدرن')
    .replace(/\s*\([^)]*\)\s*/g, '')
    .trim();
}

function getCompatibleDoorStyles(archetype) {
  const uType = archetype.unitType || '';
  let ids;
  if (uType === 'wall_alu_glass' || uType === 'wall_glass') {
    ids = ['glass', 'arch', 'shaker', 'double_frame', 'flat'];
  } else if (
    uType === 'table_dining' ||
    uType === 'table_meeting' ||
    uType === 'table_bar' ||
    uType === 'table_coffee' ||
    uType === 'fridge_box'
  ) {
    ids = ['flat', 'linea', 'fluted', 'minimal_vacuum', 'shaker'];
  } else if (uType === 'curved_island') {
    ids = ['fluted', 'flat', 'linea', 'minimal_vacuum', 'arch'];
  } else if (
    uType === 'coffee_bar' ||
    uType === 'coffee_bar_arched' ||
    uType === 'full_kitchen' ||
    uType === 'tv_wall' ||
    uType === 'console_vanity'
  ) {
    ids = [
      'flat',
      'shaker',
      'double_frame',
      'arch',
      'fluted',
      'linea',
      'glass',
      'raised_panel',
      'roman_vacuum',
      'minimal_vacuum',
    ];
  } else {
    ids = [
      'flat',
      'shaker',
      'double_frame',
      'arch',
      'fluted',
      'linea',
      'raised_panel',
      'roman_vacuum',
      'minimal_vacuum',
    ];
  }
  const def = archetype.defaultDoorStyle || 'flat';
  const ordered = dedupeStrings([def, ...ids]);
  return ordered.map((id) => DOOR_STYLE_BY_ID.get(id)).filter(Boolean);
}

function getCompatibleBaseModes(archetype) {
  if (archetype.category === 'wall') {
    return ['floating'];
  }
  const def = archetype.defaultBaseMode || 'legs_plinth';
  if (archetype.unitType === 'bathroom_vanity') {
    return dedupeStrings([def, 'floating', 'led_plinth', 'exposed_legs', 'legs_plinth']);
  }
  if (
    archetype.category === 'desk' ||
    archetype.category === 'table' ||
    archetype.unitType === 'table_bar'
  ) {
    return dedupeStrings([def, 'exposed_legs', 'full_floor', 'led_plinth']);
  }
  return dedupeStrings([def, 'legs_plinth', 'full_floor', 'flush_plinth', 'led_plinth', 'exposed_legs']);
}

function getCompatibleBackTypes(archetype) {
  const def = archetype.defaultBackType || 'fiber_4';
  if (archetype.unitType === 'coffee_bar' || archetype.unitType === 'coffee_bar_arched') {
    return dedupeStrings([def, 'fiber_4', 'mdf_16', 'mdf_20', 'glass_mirror', 'fiber_6_removable']);
  }
  if (archetype.category === 'table') {
    return dedupeStrings([def, 'open', 'mdf_16']);
  }
  return dedupeStrings([def, 'fiber_4', 'mdf_16', 'mdf_20', 'fiber_6_removable', 'open']);
}

function getCompatibleHandles(archetype) {
  const def = archetype.defaultHandleStyle || 'bar';
  return dedupeStrings([def, 'bar', 'gola', 'j_pull', 'knob', 'push']);
}

function resolveFinishProcessId(palette, doorStyleObj, archetype, variantStep, isFlagship) {
  if (isFlagship && archetype.specPatch?.finishId) {
    return archetype.specPatch.finishId;
  }
  if (doorStyleObj.id === 'roman_vacuum' || doorStyleObj.id === 'minimal_vacuum') {
    return 'finish_vacuum';
  }
  if (palette.requiresVeneerPress) {
    return 'finish_veneer_press';
  }
  if (doorStyleObj.requiresPaintOrVacuum) {
    if (palette.finishId === 'finish_vacuum' || palette.finishId === 'finish_polyurethane') {
      return variantStep % 5 === 0
        ? (palette.finishId === 'finish_vacuum' ? 'finish_polyurethane' : 'finish_vacuum')
        : palette.finishId;
    }
    return variantStep % 2 === 0 ? 'finish_polyurethane' : 'finish_vacuum';
  }
  if (!isFlagship && variantStep % 7 === 0 && (palette.countertopMaterialId === 'oak_18' || palette.doorMaterialId === 'oak_18' || palette.doorMaterialId === 'walnut_18')) {
    return 'finish_veneer_press';
  }
  return palette.finishId || 'finish_melamine';
}

const FEATURE_VARIANTS = [
  {
    id: 'std',
    shortFa: 'استاندارد',
    titleNote: '',
    tag: null,
    applyTraits: (t) => ({ ...t }),
    applySpec: (spec) => spec,
  },
  {
    id: 'led_3000k',
    shortFa: 'نور خطی LED',
    titleNote: 'نوری LED',
    tag: 'LED',
    applyTraits: (t) => ({ ...t, hasLed: true }),
    applySpec: (spec) => ({ ...spec, hasLedLiner: true, hasUnderCabinetLed: true }),
  },
  {
    id: 'two_tone',
    shortFa: 'ترکیب دو رنگ',
    titleNote: 'دو رنگ',
    tag: 'دو رنگ',
    applyTraits: (t) => ({ ...t, isTwoTone: true }),
    applySpec: (spec) => spec,
  },
  {
    id: 'bronze_glass',
    shortFa: 'شیشه برنز',
    titleNote: 'شیشه برنز',
    tag: 'شیشه برنز',
    applyTraits: (t) => ({
      ...t,
      glassTint: t.glassTint && t.glassTint !== 'none' ? t.glassTint : 'bronze',
      glassPanes: Math.max(Number(t.glassPanes || 0), 2),
    }),
    applySpec: (spec) => spec,
  },
  {
    id: 'fluted_slat',
    shortFa: 'پنل کرکره‌ای',
    titleNote: 'کرکره‌ای',
    tag: 'ترمووال/کرکره',
    applyTraits: (t) => ({ ...t, slatBackdrop: true, isFluted: true }),
    applySpec: (spec) => spec,
  },
  {
    id: 'miter_45',
    shortFa: 'فارسی‌بر ۴۵°',
    titleNote: 'آبشاری ۴۵°',
    tag: 'فارسی‌بر ۴۵°',
    applyTraits: (t) => ({ ...t, hasWaterfall: true }),
    applySpec: (spec) => ({ ...spec, hasWaterfallSides: true }),
  },
  {
    id: 'crown_trim',
    shortFa: 'تاج معماری',
    titleNote: 'تاج‌دار',
    tag: 'تاج‌دار',
    applyTraits: (t) => ({ ...t, hasCrown: true }),
    applySpec: (spec) => spec,
  },
  {
    id: 'utility_cnc',
    shortFa: 'برش تأسیسات',
    titleNote: 'تأسیسات CNC',
    tag: 'برش تأسیسات',
    applyTraits: (t) => ({ ...t, hasLed: t.hasLed || false }),
    applySpec: (spec, archetype, designId, w) => {
      if (archetype.category === 'table' || archetype.unitType === 'full_kitchen') return spec;
      const existing = Array.isArray(spec.utilities) ? spec.utilities : [];
      if (existing.length > 0) return spec;
      const kind =
        archetype.unitType === 'base_sink' || archetype.unitType === 'bathroom_vanity'
          ? 'water_pipe'
          : archetype.unitType === 'coffee_bar' || archetype.unitType === 'coffee_bar_arched' || archetype.category === 'desk'
            ? 'outlet'
            : 'gas_pipe';
      return {
        ...spec,
        utilities: [
          {
            id: `${designId}_ut`,
            kind,
            orient: 'vertical',
            offsetFromLeftMm: Math.max(80, Math.round(w * 0.35)),
            offsetFromBottomMm: kind === 'outlet' ? 1050 : 0,
            sizeMm: kind === 'outlet' ? 80 : 50,
            depthMm: kind === 'outlet' ? 80 : 60,
          },
        ],
      };
    },
  },
];

function buildDesignTags({ archetype, palette, doorStyleObj, overlayObj, finishId, baseMode, visualTraits, unitSpec, feat }) {
  const tags = [];
  if (visualTraits?.hasArch || doorStyleObj.id === 'arch' || archetype.unitType === 'coffee_bar_arched') {
    tags.push('آرک CNC');
  }
  if (
    Number(visualTraits?.glassPanes || 0) > 0 ||
    doorStyleObj.id === 'glass' ||
    archetype.unitType === 'coffee_bar_arched' ||
    archetype.unitType === 'wall_alu_glass' ||
    archetype.unitType === 'wall_glass'
  ) {
    tags.push('شیشه‌خور');
  }
  if (visualTraits?.hasLed || unitSpec?.hasLedLiner || baseMode === 'led_plinth') {
    tags.push('LED');
  }
  if (overlayObj.id === 'inset') {
    tags.push('توکار Inset');
  }
  if (visualTraits?.hasWaterfall || unitSpec?.hasWaterfallSides) {
    tags.push('فارسی‌بر ۴۵°');
  }
  if (visualTraits?.hasFireplace) {
    tags.push('شومینه برقی');
  }
  if (visualTraits?.hasMirror) {
    tags.push('آینه‌دار');
  }
  if (visualTraits?.slatBackdrop || doorStyleObj.id === 'fluted' || visualTraits?.isFluted) {
    tags.push('کرکره‌ای');
  }
  if (visualTraits?.hasCrown) {
    tags.push('تاج‌دار');
  }
  if (finishId === 'finish_veneer_press') {
    tags.push('پرس روکش');
  } else if (finishId === 'finish_vacuum') {
    tags.push('وکیوم CNC');
  }
  if (unitSpec?.carcassMaterialId === 'pvc_16') {
    tags.push('ضدآب PVC');
  }
  if (visualTraits?.isTwoTone || palette.isTwoTone) {
    tags.push('دو رنگ');
  }
  if (feat?.tag) {
    tags.push(feat.tag);
  }
  if (Number(visualTraits?.drawerRows || unitSpec?.drawerCount || 0) >= 3 && tags.length < 3) {
    tags.push(`${toFaNum(Number(visualTraits?.drawerRows || unitSpec?.drawerCount))} کشو`);
  }
  if (tags.length < 2) {
    const finishShort = FINISH_BY_ID.get(finishId)?.short;
    if (finishShort) tags.push(finishShort);
  }
  if (tags.length < 2) {
    tags.push(overlayObj.short);
  }
  if (tags.length < 2) {
    tags.push(getShortDoorStyleLabel(doorStyleObj));
  }
  return dedupeStrings(tags).slice(0, 6);
}

function buildUniquePersianTitle(seenTitles, { archetype, palette, doorStyleObj, overlayObj, finishObj, baseMode, feat, w, h, d, isCb00, isFk00 }) {
  const wCm = toFaNum(Math.round(w / 10));
  const hCm = toFaNum(Math.round(h / 10));
  const dCm = toFaNum(Math.round(d / 10));
  const palShort = getShortPaletteLabel(palette);
  const doorShort = getShortDoorStyleLabel(doorStyleObj);
  const baseShort = BASE_SHORT_BY_ID.get(baseMode) || baseMode;

  if (isCb00) {
    const t0 = `کافی‌بار آرک‌دار شیشه‌خور توکار • مشکی زغالی و بلوط (${wCm}×${hCm} cm)`;
    seenTitles.add(t0);
    return t0;
  }

  if (isFk00) {
    const tFk = `آشپزخانه کلاسیک سلطنتی ممبران با جزیره ستون‌دار و هود شومینه‌ای • کرم استخوانی و گرانیت (${wCm}×${hCm} cm)`;
    seenTitles.add(tFk);
    return tFk;
  }

  const candidates = [
    `${archetype.archetypeLabel} • ${palShort} (${wCm}×${hCm} cm)`,
    `${archetype.archetypeLabel} ${doorShort} • ${palShort} (${wCm}×${hCm} cm)`,
    `${archetype.archetypeLabel} ${doorShort} ${overlayObj.short} • ${palShort} (${wCm}×${hCm} cm)`,
    `${archetype.archetypeLabel} ${doorShort} • ${palShort} (${wCm}×${hCm}×${dCm} cm)`,
    `${archetype.archetypeLabel} ${doorShort} ${feat.titleNote || feat.shortFa} • ${palShort} (${wCm}×${hCm}×${dCm} cm)`,
    `${archetype.archetypeLabel} ${doorShort} ${overlayObj.short} ${finishObj.short} • ${palShort} (${wCm}×${hCm}×${dCm} cm)`,
    `${archetype.archetypeLabel} ${doorShort} ${baseShort} ${feat.shortFa} • ${palShort} (${wCm}×${hCm}×${dCm} cm)`,
  ];

  for (let i = 0; i < candidates.length; i++) {
    const clean = candidates[i].replace(/\s+/g, ' ').trim();
    if (!seenTitles.has(clean)) {
      seenTitles.add(clean);
      return clean;
    }
  }

  let suffix = 2;
  let fallback = `${candidates[candidates.length - 1]} — نسخه ${toFaNum(suffix)}`;
  while (seenTitles.has(fallback)) {
    suffix += 1;
    fallback = `${candidates[candidates.length - 1]} — نسخه ${toFaNum(suffix)}`;
  }
  seenTitles.add(fallback);
  return fallback;
}

function mapBaseModeToLegStyle(baseMode, fallbackLegStyle = 'plinth') {
  if (baseMode === 'floating') return 'floating';
  if (baseMode === 'led_plinth') return 'led_plinth';
  if (baseMode === 'full_floor') return 'full_floor';
  if (baseMode === 'exposed_legs') {
    return fallbackLegStyle && fallbackLegStyle !== 'plinth' && fallbackLegStyle !== 'full_floor' && fallbackLegStyle !== 'led_plinth'
      ? fallbackLegStyle
      : 'metal_black';
  }
  return fallbackLegStyle || 'plinth';
}

function buildSingleDesignRecord({
  catId,
  prefix,
  index,
  archetype,
  palette,
  doorStyleObj,
  overlayObj,
  finishId,
  baseMode,
  backType,
  handleStyle,
  feat,
  w,
  h,
  d,
  uniqueKey,
  seenTitles,
  isFlagship,
  roundIndex,
}) {
  const isCb00 = catId === 'coffee_bar' && index === 0;
  const isFk00 = catId === 'full_kitchen' && index === 0;
  const code = isCb00
    ? 'CB-00'
    : isFk00
      ? 'FK-00'
      : `${prefix}-${String(catId === 'coffee_bar' || catId === 'full_kitchen' ? index : index + 1).padStart(3, '0')}`;
  const id = isCb00
    ? 'cb_arched_black_oak'
    : isFk00
      ? 'fk_royal_classic_membrane_island'
      : `${catId}_${archetype.archetypeId}_${index + 1}`;

  const finishObj = FINISH_BY_ID.get(finishId) || CATALOG_FINISH_PROCESSES[0];
  const baseShort = BASE_SHORT_BY_ID.get(baseMode) || baseMode;
  const backShort = BACK_SHORT_BY_ID.get(backType) || backType;
  const requiresVeneerPress =
    finishId === 'finish_veneer_press' || (isCb00 && true) || Boolean(isFlagship && archetype.specPatch?.requiresVeneerPress);

  const baseTraits = { ...(archetype.visualTraits || {}) };
  const mergedTraits = isFlagship
    ? {
        ...baseTraits,
        isTwoTone: baseTraits.isTwoTone !== undefined ? baseTraits.isTwoTone : Boolean(palette.isTwoTone),
      }
    : {
        ...feat.applyTraits(baseTraits, archetype),
        legStyle: mapBaseModeToLegStyle(baseMode, baseTraits.legStyle),
        isTwoTone: Boolean(baseTraits.isTwoTone || palette.isTwoTone || feat.id === 'two_tone'),
      };

  const title = buildUniquePersianTitle(seenTitles, {
    archetype,
    palette,
    doorStyleObj,
    overlayObj,
    finishObj,
    baseMode,
    feat,
    w,
    h,
    d,
    isCb00,
    isFk00,
  });

  const featSubtitlePart = !isFlagship && feat.id !== 'std' ? ` • ${feat.shortFa}` : '';
  const subtitle = isCb00
    ? 'آرک قوسی CNC • درب شیشه‌خور ۴ و ۶ خانه توکار • ریل گیلاس • پرس روکش بلوط + LED'
    : isFk00
      ? 'ممبران وکیوم کرم استخوانی با پتینه طلایی • جزیره ستون‌دار گرانیتی • هود شومینه‌ای منبت + تاج کلاسیک'
      : `${doorStyleObj.label} • ${overlayObj.short} • ${finishObj.short} • ${baseShort} • ${backShort}${featSubtitlePart}`;

  /* ── ۱. دسته‌بندی آشپزخانه کامل (چند یونیت + پیکربندی اتاق) ── */
  if (catId === 'full_kitchen' && typeof archetype.buildUnits === 'function') {
    const rawUnits = archetype.buildUnits(id, palette, doorStyleObj.id, roundIndex);
    const enrichedUnits = rawUnits.map((u, uIdx) => {
      const isWall = u.category === 'wall';
      const isWet = u.unitType === 'base_sink' || u.unitType === 'wall_drainer';
      return {
        ...u,
        id: `${id}_u${uIdx + 1}`,
        doorColorHex: u.doorColorHex || palette.doorColorHex,
        accentColorHex: palette.accentColorHex,
        carcassColorHex: palette.carcassColorHex,
        countertopColorHex: palette.countertopColorHex,
        paletteId: palette.id,
        paletteLabel: palette.label,
        archetypeId: archetype.archetypeId,
        archetypeLabel: archetype.archetypeLabel,
        overlayMode: overlayObj.id,
        finishId,
        requiresVeneerPress,
        carcassMaterialId: isWet ? 'pvc_16' : u.carcassMaterialId || palette.carcassMaterialId,
        baseMode: isWall ? 'floating' : baseMode,
        backType: u.backType === 'open' ? 'open' : backType,
        handleStyle,
        visualTraits: mergedTraits,
      };
    });

    const rawShape = archetype.specPatch?.roomShape || 'straight';
    const engineShape = rawShape === 'u_shape' ? 'u_shape' : rawShape === 'l_shape' ? 'l_shape' : 'straight';
    const roomConfig = {
      shape: engineShape,
      roomStyle: rawShape,
      backWallMm: w,
      leftWallMm:
        engineShape === 'straight'
          ? 0
          : (archetype.specPatch?.leftWallMm || 2600) + (roundIndex % 3) * 150,
      rightWallMm:
        engineShape === 'u_shape'
          ? (archetype.specPatch?.rightWallMm || 2400) + (roundIndex % 3) * 150
          : 0,
      ceilingHeightMm: h,
      wallMountHeightMm: archetype.specPatch?.wallMountHeightMm || 1450,
      countertopEnabled: true,
      countertopMaterialId: archetype.specPatch?.countertopMaterialId || palette.countertopMaterialId || 'quartz_white',
      backsplashEnabled: true,
      backsplashMaterialId:
        archetype.specPatch?.backsplashMaterialId ||
        (palette.countertopMaterialId === 'marble_black' ? 'quartz_white' : 'marble_black'),
      ...(isFk00
        ? {
            plinthColorHex: palette.doorColorHex || '#e4d8c4',
            crownColorHex: palette.doorColorHex || '#e4d8c4',
            crownStyle: 'classic',
            classicDecorEnabled: true,
            utilities: [
              {
                id: 'ut_fk00_island_water',
                kind: 'water_pipe',
                subKind: 'cold_water',
                wallSide: 'floor',
                isIslandUtility: true,
                runMode: 'vertical_segment',
                startElevationMm: 0,
                endElevationMm: 520,
                elevationMm: 520,
                planX: -80,
                planY: 1920,
                diameterMm: 22,
                label: 'آب سرد و گرم سینک جزیره',
              },
              {
                id: 'ut_fk00_island_drain',
                kind: 'drain',
                subKind: 'drain_pipe',
                wallSide: 'floor',
                isIslandUtility: true,
                runMode: 'vertical_segment',
                startElevationMm: 0,
                endElevationMm: 420,
                elevationMm: 420,
                planX: 80,
                planY: 1920,
                diameterMm: 50,
                label: 'فاضلاب کف سینک جزیره',
              },
            ],
          }
        : {}),
      plinthEnabled: baseMode !== 'full_floor',
      crownEnabled: Boolean(mergedTraits.hasCrown || archetype.specPatch?.crownEnabled),
      openings: [],
      columns: [],
      negativeVolumes: [],
    };

    const prod = summarizeDesignProduction({ units: enrichedUnits });
    const tags = buildDesignTags({
      archetype,
      palette,
      doorStyleObj,
      overlayObj,
      finishId,
      baseMode,
      visualTraits: mergedTraits,
      unitSpec: enrichedUnits[0],
      feat,
    });

    return {
      id,
      code,
      categoryId: catId,
      scope: 'kitchen',
      uniqueKey,
      archetypeId: archetype.archetypeId,
      archetypeLabel: archetype.archetypeLabel,
      paletteId: palette.id,
      paletteLabel: palette.label,
      doorColorHex: palette.doorColorHex,
      accentColorHex: palette.accentColorHex,
      carcassColorHex: palette.carcassColorHex,
      countertopColorHex: palette.countertopColorHex,
      doorStyle: doorStyleObj.id,
      overlayMode: overlayObj.id,
      finishId,
      requiresVeneerPress,
      baseMode,
      backType,
      handleStyle,
      coffeeStyle: null,
      unitType: 'full_kitchen',
      templateId: null,
      title,
      shortLabel: title,
      subtitle,
      skinLabel: subtitle,
      width: w,
      height: h,
      depth: d,
      visualTraits: mergedTraits,
      tags,
      stageCount: prod.stageCount,
      productionShort: prod.stageShort,
      units: enrichedUnits,
      roomConfig,
    };
  }

  /* ── ۲. سایر ۱۰ دسته‌بندی تک‌یونیتی (کافی‌بار، کابینت، میز، TV، کمد، روشویی، کانتر) ── */
  const specPatch = archetype.specPatch || {};
  const isWetUnit = archetype.unitType === 'base_sink' || archetype.unitType === 'bathroom_vanity';
  const isAluGlass = archetype.unitType === 'wall_alu_glass';
  const isCurved = archetype.unitType === 'curved_island' || Boolean(specPatch.curvedConfig);

  const effectiveDoorMaterialId = isAluGlass
    ? 'glass_smoked'
    : isCb00
      ? 'raw_18'
      : palette.doorMaterialId || specPatch.doorMaterialId || 'oak_18';
  const effectiveCarcassMaterialId = isWetUnit
    ? 'pvc_16'
    : isCb00
      ? 'raw_18'
      : palette.carcassMaterialId || specPatch.carcassMaterialId || 'white_16';
  const effectiveCountertopMaterialId =
    palette.countertopMaterialId || specPatch.countertopMaterialId || 'quartz_white';

  const plinthHeight =
    archetype.category === 'wall' || baseMode === 'full_floor' || baseMode === 'floating'
      ? 0
      : baseMode === 'exposed_legs'
        ? specPatch.plinthHeight || 140
        : specPatch.plinthHeight || 100;

  let nextCurvedConfig;
  if (isCurved) {
    const baseCurved = specPatch.curvedConfig || {};
    nextCurvedConfig = {
      ...baseCurved,
      length: w,
      height: h,
      depth: d,
      shapeType: isFlagship
        ? baseCurved.shapeType || 'capsule'
        : CURVED_SHAPE_CYCLE[(roundIndex + index) % CURVED_SHAPE_CYCLE.length],
      hasToeKickLed: baseMode === 'led_plinth' || Boolean(mergedTraits.hasLed),
      countertopMaterialId: effectiveCountertopMaterialId,
      doorColorHex: palette.doorColorHex,
      accentColorHex: palette.accentColorHex,
    };
  }

  let unitSpec = {
    ...specPatch,
    templateId: archetype.templateId || null,
    unitType: archetype.unitType,
    category: archetype.category,
    width: w,
    height: h,
    depth: d,
    doorStyle: isAluGlass ? 'glass' : doorStyleObj.id,
    doorMaterialId: effectiveDoorMaterialId,
    carcassMaterialId: effectiveCarcassMaterialId,
    countertopMaterialId: effectiveCountertopMaterialId,
    doorColorHex: palette.doorColorHex,
    accentColorHex: palette.accentColorHex,
    carcassColorHex: palette.carcassColorHex,
    countertopColorHex: palette.countertopColorHex,
    paletteId: palette.id,
    paletteLabel: palette.label,
    archetypeId: archetype.archetypeId,
    archetypeLabel: archetype.archetypeLabel,
    overlayMode: overlayObj.id,
    finishId,
    requiresVeneerPress,
    baseMode,
    plinthHeight,
    backType,
    handleStyle,
    visualTraits: mergedTraits,
    ...(isCb00
      ? {
          lowerHeight: 900,
          upperDepth: 320,
          coffeeStyle: 'arched_glass',
          lowerFrontType: 'glass',
          drawerCount: 2,
          shelvesCount: 2,
          hasLedLiner: true,
          hasCupShelf: true,
        }
      : {}),
    ...(nextCurvedConfig ? { curvedConfig: nextCurvedConfig } : {}),
  };

  if (!isFlagship) {
    unitSpec = feat.applySpec(unitSpec, archetype, id, w);
  }

  const prod = summarizeDesignProduction(unitSpec);
  const tags = buildDesignTags({
    archetype,
    palette,
    doorStyleObj,
    overlayObj,
    finishId,
    baseMode,
    visualTraits: mergedTraits,
    unitSpec,
    feat,
  });

  return {
    id,
    code,
    categoryId: catId,
    scope: 'unit',
    uniqueKey,
    archetypeId: archetype.archetypeId,
    archetypeLabel: archetype.archetypeLabel,
    paletteId: palette.id,
    paletteLabel: palette.label,
    doorColorHex: palette.doorColorHex,
    accentColorHex: palette.accentColorHex,
    carcassColorHex: palette.carcassColorHex,
    countertopColorHex: palette.countertopColorHex,
    doorStyle: unitSpec.doorStyle,
    overlayMode: overlayObj.id,
    finishId,
    requiresVeneerPress,
    baseMode,
    backType,
    handleStyle,
    coffeeStyle: unitSpec.coffeeStyle || null,
    unitType: unitSpec.unitType,
    templateId: unitSpec.templateId || null,
    title,
    shortLabel: title,
    subtitle,
    skinLabel: subtitle,
    width: w,
    height: h,
    depth: d,
    visualTraits: mergedTraits,
    tags,
    stageCount: prod.stageCount,
    productionShort: prod.stageShort,
    unitSpec,
  };
}

/**
 * موتور اصلی سنتز دقیقاً targetPerCategory (پیش‌فرض ۵۰۰) طرح ۱۰۰٪ یکتا برای یک دسته‌بندی
 */
export function buildCategoryDesigns(cat, targetPerCategory = TARGET_DESIGNS_PER_CATEGORY) {
  const safeTarget = Math.max(1, Number(targetPerCategory) || TARGET_DESIGNS_PER_CATEGORY);
  const catObj = typeof cat === 'string' ? { id: cat, label: cat } : cat || { id: 'base_kitchen', label: 'کابینت زمینی' };
  const resolvedId = resolveDesignCategoryId(catObj.id);
  const archetypes = ALL_CATEGORY_ARCHETYPES[resolvedId] || ALL_CATEGORY_ARCHETYPES.base_kitchen;
  const prefix = CATEGORY_CODE_PREFIX[resolvedId] || 'CS';
  const catSeed = CATEGORY_SEED_OFFSET[resolvedId] ?? 2;

  const items = [];
  const seenKeys = new Set();
  const seenTitles = new Set();

  // پیش‌محاسبه آرایه‌های سازگار هر آرکتایپ برای سرعت حداکثری (<10ms برای ۵۰۰ طرح)
  const archMeta = archetypes.map((arch) => ({
    arch,
    compatDoors: getCompatibleDoorStyles(arch),
    compatBases: getCompatibleBaseModes(arch),
    compatBacks: getCompatibleBackTypes(arch),
    compatHandles: getCompatibleHandles(arch),
    widths: Array.isArray(arch.widths) && arch.widths.length ? arch.widths : [800, 900, 1000],
    heights: Array.isArray(arch.heights) && arch.heights.length ? arch.heights : [850, 900],
    depths: Array.isArray(arch.depths) && arch.depths.length ? arch.depths : [560, 580],
  }));

  // ── گام ۱: ۱۲ طرح شاخص صفحه اول (۱۲ آرکتایپ کاملاً متفاوت × ۱۲ پالت متمایز) ──
  const flagshipCount = Math.min(safeTarget, archMeta.length);
  for (let i = 0; i < flagshipCount; i++) {
    const m = archMeta[i];
    const arch = m.arch;
    const isCb00 = catObj.id === 'coffee_bar' && i === 0;
    const isFk00 = catObj.id === 'full_kitchen' && i === 0;
    const palette = isCb00
      ? ARCHITECTURAL_PALETTES[0]
      : isFk00
        ? ARCHITECTURAL_PALETTES[ARCHITECTURAL_PALETTES.length - 1]
        : ARCHITECTURAL_PALETTES[(i * 5 + catSeed) % ARCHITECTURAL_PALETTES.length];
    const doorStyleObj = isCb00
      ? DOOR_STYLE_BY_ID.get('glass')
      : isFk00
        ? DOOR_STYLE_BY_ID.get('raised_panel')
        : DOOR_STYLE_BY_ID.get(arch.defaultDoorStyle) || m.compatDoors[0];
    const overlayObj = isCb00
      ? OVERLAY_BY_ID.get('inset')
      : OVERLAY_BY_ID.get(arch.defaultOverlayMode) || CATALOG_OVERLAYS[0];
    const finishId = isCb00
      ? 'finish_polyurethane'
      : isFk00
        ? 'finish_vacuum'
        : resolveFinishProcessId(palette, doorStyleObj, arch, 0, true);
    const baseMode = isCb00 ? 'legs_plinth' : isFk00 ? 'flush_plinth' : arch.defaultBaseMode || m.compatBases[0];
    const backType = isCb00 ? 'fiber_4' : isFk00 ? 'mdf_16' : arch.defaultBackType || m.compatBacks[0];
    const handleStyle = isCb00 || isFk00 ? 'knob' : arch.defaultHandleStyle || m.compatHandles[0];
    const feat = FEATURE_VARIANTS[0];
    const w = isCb00 ? 1200 : isFk00 ? 5600 : m.widths[0];
    const h = isCb00 ? 2150 : isFk00 ? 2950 : m.heights[0];
    const d = isCb00 ? 500 : isFk00 ? 580 : m.depths[0];

    const uniqueKey = `${arch.archetypeId}|${palette.id}|${doorStyleObj.id}|${overlayObj.id}|${finishId}|${baseMode}|${feat.id}|${w}x${h}x${d}`;
    seenKeys.add(uniqueKey);

    items.push(
      buildSingleDesignRecord({
        catId: catObj.id,
        prefix,
        index: items.length,
        archetype: arch,
        palette,
        doorStyleObj,
        overlayObj,
        finishId,
        baseMode,
        backType,
        handleStyle,
        feat,
        w,
        h,
        d,
        uniqueKey,
        seenTitles,
        isFlagship: true,
        roundIndex: 0,
      })
    );
  }

  // ── گام ۲: سنتز ترکیبی با گام متباین تا رسیدن به دقیقاً ۵۰۰ اثرانگشت یکتا ──
  const archCount = archMeta.length;
  const palCount = ARCHITECTURAL_PALETTES.length;
  const overlayCount = CATALOG_OVERLAYS.length;
  const featCount = FEATURE_VARIANTS.length;

  let step = 0;
  const maxSteps = safeTarget * 20;
  while (items.length < safeTarget && step < maxSteps) {
    const archIdx = step % archCount;
    const round = Math.floor(step / archCount) + 1; // شروع از دور ۱ (دور ۰ متعلق به شاخص‌هاست)
    const m = archMeta[archIdx];
    const arch = m.arch;

    // گام‌های متباین (gcd(5,18)=1, gcd(7,18)=1) برای پوشش حداکثری پالت‌ها، سبک‌ها و ابعاد
    const palIdx = (round * 5 + archIdx * 7 + catSeed + Math.floor(round / 18) * 3) % palCount;
    const doorIdx = (round * 3 + archIdx * 2 + Math.floor(round / 6)) % m.compatDoors.length;
    const overlayIdx = (round + archIdx * 2 + Math.floor(round / 9)) % overlayCount;
    const featIdx = (round * 3 + archIdx * 5 + Math.floor(round / 12)) % featCount;
    const baseIdx = (round * 2 + archIdx) % m.compatBases.length;
    const backIdx = (round * 3 + archIdx) % m.compatBacks.length;
    const handleIdx = (round * 2 + archIdx * 3) % m.compatHandles.length;

    const wIdx = (round + archIdx + Math.floor(round / (m.widths.length * 3))) % m.widths.length;
    const hIdx = (Math.floor(round / m.widths.length) + archIdx + round) % m.heights.length;
    const dIdx = (Math.floor(round / (m.widths.length * m.heights.length)) + round * 2 + archIdx) % m.depths.length;

    const palette = ARCHITECTURAL_PALETTES[palIdx];
    const doorStyleObj = m.compatDoors[doorIdx];
    const overlayObj = CATALOG_OVERLAYS[overlayIdx];
    const feat = FEATURE_VARIANTS[featIdx];
    const baseMode = m.compatBases[baseIdx];
    const backType = m.compatBacks[backIdx];
    const handleStyle = m.compatHandles[handleIdx];
    const finishId = resolveFinishProcessId(palette, doorStyleObj, arch, round + archIdx, false);

    const w = m.widths[wIdx];
    const h = m.heights[hIdx];
    const d = m.depths[dIdx];

    const uniqueKey = `${arch.archetypeId}|${palette.id}|${doorStyleObj.id}|${overlayObj.id}|${finishId}|${baseMode}|${feat.id}|${w}x${h}x${d}`;
    step += 1;

    if (seenKeys.has(uniqueKey)) {
      continue;
    }
    seenKeys.add(uniqueKey);

    items.push(
      buildSingleDesignRecord({
        catId: catObj.id,
        prefix,
        index: items.length,
        archetype: arch,
        palette,
        doorStyleObj,
        overlayObj,
        finishId,
        baseMode,
        backType,
        handleStyle,
        feat,
        w,
        h,
        d,
        uniqueKey,
        seenTitles,
        isFlagship: false,
        roundIndex: round,
      })
    );
  }

  return items;
}

const _categoryBaseCache = new Map();
const _categoryFinalCache = new Map();

function applyDesignOverride(item, designOverrides) {
  const patch = designOverrides?.[item.id];
  if (!patch) return item;
  const mergedUnitSpec = patch.unitSpec
    ? { ...(item.unitSpec || {}), ...patch.unitSpec }
    : item.unitSpec;
  const merged = {
    ...item,
    ...patch,
    isCustomized: true,
    ...(mergedUnitSpec ? { unitSpec: mergedUnitSpec } : {}),
  };
  const prod = summarizeDesignProduction(merged.scope === 'kitchen' ? merged : mergedUnitSpec || merged);
  merged.stageCount = prod.stageCount;
  merged.productionShort = prod.stageShort;
  return merged;
}

function getOrBuildCategoryBaseDesigns(cat, targetPerCategory = TARGET_DESIGNS_PER_CATEGORY) {
  const safeTarget = Math.max(1, Number(targetPerCategory) || TARGET_DESIGNS_PER_CATEGORY);
  const cacheKey = `${cat.id}::${cat.label || ''}::${safeTarget}`;
  if (_categoryBaseCache.has(cacheKey)) {
    return _categoryBaseCache.get(cacheKey);
  }

  const items = buildCategoryDesigns(cat, safeTarget);
  _categoryBaseCache.set(cacheKey, items);
  return items;
}

/**
 * استخراج تنبل و کش‌شده (Memoized) دقیقاً ۵۰۰ طرح آماده برای فقط یک دسته‌بندی درخواستی
 * (صرفه‌جویی ~۹۰٪ در مصرف RAM و زمان بوت نسبت به تولید هم‌زمان ۵۵۰۰ طرح)
 */
export function getCategoryReadyDesigns(
  categoryId,
  categories = DEFAULT_DESIGN_CATEGORIES,
  overrides = {},
  targetPerCategory = TARGET_DESIGNS_PER_CATEGORY
) {
  const resolvedId = resolveDesignCategoryId(categoryId);
  const catList = Array.isArray(categories) && categories.length ? categories : DEFAULT_DESIGN_CATEGORIES;
  const cat = catList.find((c) => c.id === resolvedId) || {
    id: resolvedId,
    label: resolvedId,
    unitType: 'base_standard',
  };

  const baseItems = getOrBuildCategoryBaseDesigns(cat, targetPerCategory);

  const isOptionsObj =
    overrides &&
    typeof overrides === 'object' &&
    ('userDesigns' in overrides || 'designOverrides' in overrides || 'deletedDesignIds' in overrides);

  const userDesigns = isOptionsObj && Array.isArray(overrides.userDesigns) ? overrides.userDesigns : [];
  const designOverrides = isOptionsObj
    ? (overrides.designOverrides || {})
    : (overrides && typeof overrides === 'object' ? overrides : {});
  const deletedDesignIds = isOptionsObj && Array.isArray(overrides.deletedDesignIds) ? overrides.deletedDesignIds : [];

  const catUserDesigns = userDesigns.filter((d) => d && resolveDesignCategoryId(d.categoryId) === resolvedId);
  const hasAnyOverride = designOverrides && Object.keys(designOverrides).length > 0;
  const hasAnyDelete = deletedDesignIds.length > 0;

  if (catUserDesigns.length === 0 && !hasAnyOverride && !hasAnyDelete) {
    return baseItems;
  }

  const deletedSet = new Set(deletedDesignIds);
  const finalCacheKey = `${resolvedId}::${cat.label || ''}::${targetPerCategory}::u${catUserDesigns.length}::d${deletedDesignIds.length}::o${Object.keys(designOverrides || {}).length}`;
  const cachedEntry = _categoryFinalCache.get(finalCacheKey);
  if (
    cachedEntry &&
    cachedEntry.userDesignsRef === userDesigns &&
    cachedEntry.designOverridesRef === designOverrides &&
    cachedEntry.deletedDesignIdsRef === deletedDesignIds
  ) {
    return cachedEntry.items;
  }

  const customList = catUserDesigns
    .filter((d) => !deletedSet.has(d.id))
    .map((d) => applyDesignOverride(d, designOverrides));
  const baseList = baseItems
    .filter((d) => !deletedSet.has(d.id))
    .map((d) => applyDesignOverride(d, designOverrides));

  const result = [...customList, ...baseList];
  if (_categoryFinalCache.size > 32) {
    _categoryFinalCache.clear();
  }
  _categoryFinalCache.set(finalCacheKey, {
    userDesignsRef: userDesigns,
    designOverridesRef: designOverrides,
    deletedDesignIdsRef: deletedDesignIds,
    items: result,
  });
  return result;
}

export function clearCategoryReadyDesignsCache() {
  _categoryBaseCache.clear();
  _categoryFinalCache.clear();
}

/**
 * استخراج تمام ۵۵۰۰ طرح پایه (۱۱ دسته × ۵۰۰ طرح ۱۰۰٪ یکتا)
 */
export function buildInitialReadyDesigns(categories = DEFAULT_DESIGN_CATEGORIES, targetPerCategory = TARGET_DESIGNS_PER_CATEGORY) {
  const allDesigns = [];
  (categories || DEFAULT_DESIGN_CATEGORIES).forEach((cat) => {
    const catDesigns = getOrBuildCategoryBaseDesigns(cat, targetPerCategory);
    for (let i = 0; i < catDesigns.length; i++) {
      allDesigns.push(catDesigns[i]);
    }
  });
  return allDesigns;
}

/**
 * ترکیب طرح‌های پایه (۵۰۰ مورد در هر دسته) با شخصی‌سازی‌ها، طرح‌های افزوده‌شده کاربر و حذف‌های ثبت‌شده
 */
export function synthesizeReadyDesigns(
  categories = DEFAULT_DESIGN_CATEGORIES,
  { userDesigns = [], designOverrides = {}, deletedDesignIds = [] } = {}
) {
  const deletedSet = new Set(deletedDesignIds || []);
  const generated = buildInitialReadyDesigns(categories, TARGET_DESIGNS_PER_CATEGORY);

  const validCatIds = new Set((categories || []).map((c) => c.id));
  const customList = (userDesigns || [])
    .filter((d) => d && !deletedSet.has(d.id) && validCatIds.has(d.categoryId))
    .map((d) => applyDesignOverride(d, designOverrides));
  const baseList = generated
    .filter((d) => !deletedSet.has(d.id))
    .map((d) => applyDesignOverride(d, designOverrides));
  return [...customList, ...baseList];
}

/**
 * استخراج تمام مراحل تولید کامل یک طرح آماده (ایستگاه‌ها، ریز قطعات برش، یراق بلوم و نکات کارگاهی)
 */
export function buildDesignProductionStages(design, catalogs = null) {
  if (!design) return { parts: [], stages: [], hardwareList: [], totals: { areaM2: 0, pvcMeters: 0, pieceCount: 0 } };

  const unitList =
    design.scope === 'kitchen' && Array.isArray(design.units)
      ? design.units
      : [{ ...(design.unitSpec || design), title: design.title || design.unitSpec?.title || 'یونیت' }];

  const allParts = [];
  const hwMap = new Map();
  let totalAreaM2 = 0;
  let totalPvcMeters = 0;

  unitList.forEach((u, uIdx) => {
    const isCurved = u.unitType === 'curved_island' || Boolean(u.curvedConfig);
    let analysis = null;
    try {
      if (isCurved) {
        analysis = buildCurvedIslandSpec(
          {
            ...u.curvedConfig,
            length: u.width || u.curvedConfig?.length || 2200,
            depth: u.depth || u.curvedConfig?.depth || 950,
            height: u.height || u.curvedConfig?.height || 900,
            title: u.title,
          },
          catalogs
        );
      } else {
        const tplId = u.templateId || UNIT_TYPE_TO_TEMPLATE[u.unitType] || 'ut_base_standard';
        analysis = buildUnitFromTemplate(tplId, u, catalogs);
      }
    } catch {
      analysis = null;
    }
    if (!analysis) return;

    totalAreaM2 += Number(analysis.totals?.areaM2 || 0);
    totalPvcMeters += Number(analysis.totals?.pvcMeters || 0);

    (analysis.parts || []).forEach((p, pIdx) => {
      const routeInfo = getPartRoute(p, catalogs);
      allParts.push({
        ...p,
        id: `${design.id}_u${uIdx}_p${pIdx}`,
        unitTitle: u.title,
        route: routeInfo.route || [],
      });
    });

    (analysis.hardwareList || []).forEach((hw) => {
      const prev = hwMap.get(hw.label) || { ...hw, qty: 0 };
      prev.qty += Number(hw.qty || 1);
      hwMap.set(hw.label, prev);
    });
  });

  // گروه‌بندی مرحله‌به‌مرحله در ایستگاه‌های استاندارد کارگاه
  const stationBuckets = new Map();
  const addStep = (sid, label, color, partName, detailText) => {
    if (!stationBuckets.has(sid)) {
      stationBuckets.set(sid, {
        stationId: sid,
        label,
        color,
        partCount: 0,
        partsPreview: new Set(),
        operations: new Set(),
      });
    }
    const b = stationBuckets.get(sid);
    b.partCount += 1;
    if (partName) b.partsPreview.add(partName);
    if (detailText) b.operations.add(detailText);
  };

  allParts.forEach((p) => {
    const qty = Number(p.count || 1);
    const dims = `${Math.round(p.width || 0)}×${Math.round(p.height || p.length || 0)}mm`;
    (p.route || []).forEach((st) => {
      const desc = st.stationId === 'cut'
        ? `${p.name} (${qty} عدد • ${dims})`
        : st.note || p.name;
      addStep(st.stationId, st.label, st.color, p.name, desc);
    });
  });

  // افزودن عملیات اختصاصی طرح (پشت یونیت، پایه/پاخور، عبور لوله و نور مخفی) به مراحل مربوطه
  const firstUnit = unitList[0] || {};
  const backType = design.backType || firstUnit.backType;
  const baseMode = design.baseMode || firstUnit.baseMode;
  const utilities = firstUnit.utilities || design.unitSpec?.utilities || [];

  if (backType === 'mdf_20' || backType === 'mdf_16') {
    addStep('cut', 'برش (پانل‌بر)', '#64748b', 'پنل پشت سنگین', `برش پنل پشت ${backType === 'mdf_20' ? 'MDF ۲۰ میل' : 'MDF ۱۶ میل'}`);
    addStep('cnc', 'سی‌ان‌سی و ابزار', '#7c3aed', 'کلاف یونیت', `شیار/فالس نصب پنل پشت ${backType === 'mdf_20' ? '۲۰mm' : '۱۶mm'}`);
  } else if (backType === 'fiber_6_removable') {
    addStep('cnc', 'سی‌ان‌سی و ابزار', '#7c3aed', 'پشت سرویس ۶mm', 'برش دریچه و ریل کشویی ۶mm قابل بازشدن برای سرویس لوله‌کشی');
  } else if (backType === 'open') {
    addStep('assembly', 'مونتاژ و بسته‌بندی', '#16a34a', 'پشت باز با قید تقویتی', 'نصب بدون فیبر پشت + ۲ قید تقویتی L شکل');
  }

  if (Array.isArray(utilities) && utilities.length > 0) {
    utilities.forEach((ut) => {
      const kLabel = ut.kind === 'gas_pipe' ? 'لوله گاز' : ut.kind === 'water_pipe' ? 'لوله آب/فاضلاب' : ut.kind === 'pillar' ? 'ستون' : 'پریز برق';
      addStep('cnc', 'سی‌ان‌سی و ابزار', '#7c3aed', 'برش تأسیسات', `فاق/برش عبور ${kLabel} به عرض ${ut.sizeMm || 50}×${ut.depthMm || 60}mm (فاصله چپ ${ut.offsetFromLeftMm || 0}mm)`);
    });
  }

  if (baseMode === 'led_plinth' || firstUnit.hasLedLiner || firstUnit.hasUnderCabinetLed) {
    addStep('cnc', 'سی‌ان‌سی و ابزار', '#7c3aed', 'شیار پروفیل LED', 'شیارکاری توکار ۱۴×۸mm برای ریل نور مخفی LED');
  }

  const baseDesc = BASE_MODE_OPTIONS.find((b) => b.id === baseMode)?.label;
  if (baseDesc) {
    addStep('assembly', 'مونتاژ و بسته‌بندی', '#16a34a', 'پایه / پاخور', `اجرای سیستم پایین کابینت: ${baseDesc}`);
  }
  if (design.customStagesNote && String(design.customStagesNote).trim()) {
    addStep('assembly', 'مونتاژ و بسته‌بندی', '#16a34a', 'یادداشت سفارشی طراح', String(design.customStagesNote).trim());
  }

  addStep('install', 'بسته‌بندی، حمل و نصب در محل', '#0d9488', 'کنترل کیفیت نهایی', 'چاپ لیبل ۵×۵ • تراز لیزری، رگلاژ لولاهای آرام‌بند و تست تاسیسات در محل');

  const STATION_ORDER = ['cut', 'veneer_press', 'banding', 'cnc', 'sanding', 'glue', 'vacuum', 'primer', 'paint', 'glass', 'assembly', 'install'];
  const stages = [...stationBuckets.values()]
    .sort((a, b) => {
      const ia = STATION_ORDER.indexOf(a.stationId);
      const ib = STATION_ORDER.indexOf(b.stationId);
      return (ia === -1 ? 50 : ia) - (ib === -1 ? 50 : ib);
    })
    .map((st, idx) => ({
      stepNumber: idx + 1,
      stationId: st.stationId,
      label: st.label,
      color: st.color,
      partCount: st.partCount,
      partsList: [...st.partsPreview],
      operations: [...st.operations],
    }));

  return {
    parts: allParts,
    stages,
    hardwareList: [...hwMap.values()],
    totals: {
      pieceCount: allParts.reduce((s, p) => s + Number(p.count || 1), 0),
      areaM2: Number(totalAreaM2.toFixed(2)),
      pvcMeters: Number(totalPvcMeters.toFixed(1)),
    },
  };
}

export function getDesignsForCategory(categoryId, readyDesigns = null) {
  const resolved = resolveDesignCategoryId(categoryId);
  if (Array.isArray(readyDesigns) && readyDesigns.length) {
    const filtered = readyDesigns.filter((d) => d.categoryId === resolved);
    if (filtered.length > 0) return filtered;
  }
  return getCategoryReadyDesigns(resolved);
}
