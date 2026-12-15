/**
 * تحلیل‌گر هوشمند عکس به یونیت سه‌بعدی و لیست برش کارگاهی (Photo-to-Unit Analyzer)
 * - استخراج ویژگی‌های بصری تصویر با Canvas (با Fallback ایمن در Node/SSR)
 * - تلاش برای اتصال به API کاردو (`POST /wood-industry/ai/analyze-design-photo`) با تایم‌اوت ۱۴ ثانیه
 * - موتور تحلیلی آفلاین فوری بر پایه ویژگی‌های بصری + راهنمای فارسی کاربر + تگ‌های ویژگی تعاملی
 */

import { loadSettings, loadToken } from '../io/kardoApi.js';

export const PHOTO_FEATURE_CHIPS = [
  { id: 'arched_cnc', labelFa: 'آرک قوسی CNC', stationCodes: ['CNC'] },
  { id: 'glass_doors', labelFa: 'درب شیشه‌خور', stationCodes: ['CNC', 'GLASS'] },
  { id: 'stemware_rack', labelFa: 'آویز گیلاس', stationCodes: ['CNC'] },
  { id: 'oak_veneer_press', labelFa: 'روکش بلوط (پرس روکش)', stationCodes: ['VENEER_PRESS', 'SANDING', 'PAINT'] },
  { id: 'led_lighting', labelFa: 'نور LED', stationCodes: ['CNC'] },
  { id: 'miter_45', labelFa: 'فارسی‌بر ۴۵°', stationCodes: ['CNC'] },
  { id: 'polyurethane_paint', labelFa: 'رنگ پلی‌اورتان', stationCodes: ['SANDING', 'PAINT'] },
  { id: 'vacuum_membrane', labelFa: 'وکیوم/ممبران', stationCodes: ['CNC', 'SANDING', 'GLUE', 'VACUUM'] },
  { id: 'drawers', labelFa: 'کشو', stationCodes: ['EDGE'] },
  { id: 'inset_overlay', labelFa: 'اورلی توکار Inset', stationCodes: [] },
];

export const STATION_FA_LABELS = {
  SAW: 'برش',
  VENEER_PRESS: 'پرس روکش',
  EDGE: 'نوار PVC',
  CNC: 'CNC',
  SANDING: 'سنباده',
  GLUE: 'چسب وکیوم',
  VACUUM: 'وکیوم/ممبران',
  PAINT: 'رنگ',
  GLASS: 'شیشه',
  ASSM: 'مونتاژ',
  QC_PACK: 'بسته‌بندی',
};

const CANONICAL_ORDER = [
  'SAW',
  'VENEER_PRESS',
  'EDGE',
  'CNC',
  'SANDING',
  'GLUE',
  'VACUUM',
  'PAINT',
  'GLASS',
  'ASSM',
  'QC_PACK',
];

const TEMPLATE_META = {
  ut_coffee_bar_arched: {
    unitType: 'coffee_bar_arched',
    category: 'tall',
    titleFa: 'کافی‌بار آرک‌دار شیشه‌خور مشکی و بلوط',
    defaultW: 1200,
    defaultH: 2150,
    defaultD: 500,
    defaultOverlay: 'inset',
  },
  ut_coffee_bar_modern: {
    unitType: 'coffee_bar',
    category: 'tall',
    titleFa: 'کافی‌بار مدرن لاینردار',
    defaultW: 1200,
    defaultH: 2150,
    defaultD: 560,
    defaultOverlay: 'full_overlay',
  },
  ut_coffee_bar_classic: {
    unitType: 'coffee_bar',
    category: 'tall',
    titleFa: 'کافی‌بار کلاسیک ویترین‌دار',
    defaultW: 1000,
    defaultH: 2150,
    defaultD: 560,
    defaultOverlay: 'full_overlay',
  },
  ut_desk_office: {
    unitType: 'desk_office',
    category: 'desk',
    titleFa: 'میز کار و تحریر کشودار',
    defaultW: 1400,
    defaultH: 750,
    defaultD: 650,
    defaultOverlay: 'full_overlay',
  },
  ut_desk_executive: {
    unitType: 'desk_executive',
    category: 'desk',
    titleFa: 'میز مدیریت لاکچری با ال جانبی',
    defaultW: 2000,
    defaultH: 760,
    defaultD: 850,
    defaultOverlay: 'full_overlay',
  },
  ut_desk_l_shaped: {
    unitType: 'desk_l_shaped',
    category: 'desk',
    titleFa: 'میز کار کنج ال-شکل (L-Desk)',
    defaultW: 1600,
    defaultH: 750,
    defaultD: 1400,
    defaultOverlay: 'full_overlay',
  },
  ut_table_dining: {
    unitType: 'table_dining',
    category: 'table',
    titleFa: 'میز ناهارخوری صفحه دوبل ۳۶ میل',
    defaultW: 1800,
    defaultH: 750,
    defaultD: 950,
    defaultOverlay: 'full_overlay',
  },
  ut_table_meeting: {
    unitType: 'table_meeting',
    category: 'table',
    titleFa: 'میز جلسه و کنفرانس با باکس برق',
    defaultW: 2800,
    defaultH: 750,
    defaultD: 1150,
    defaultOverlay: 'full_overlay',
  },
  ut_table_bar: {
    unitType: 'table_bar',
    category: 'table',
    titleFa: 'میز بار و کافه پایه آبشاری',
    defaultW: 1500,
    defaultH: 1050,
    defaultD: 650,
    defaultOverlay: 'full_overlay',
  },
  ut_table_coffee: {
    unitType: 'table_coffee',
    category: 'table',
    titleFa: 'میز جلو مبلی مدرن کشودار',
    defaultW: 1100,
    defaultH: 420,
    defaultD: 650,
    defaultOverlay: 'full_overlay',
  },
  ut_bathroom_vanity: {
    unitType: 'bathroom_vanity',
    category: 'vanity_entry',
    titleFa: 'کابینت روشویی ضدآب PVC',
    defaultW: 900,
    defaultH: 600,
    defaultD: 500,
    defaultOverlay: 'full_overlay',
  },
  ut_console_vanity: {
    unitType: 'console_vanity',
    category: 'tv_console',
    titleFa: 'کنسول و میز آرایش آینه‌دار',
    defaultW: 1200,
    defaultH: 820,
    defaultD: 450,
    defaultOverlay: 'full_overlay',
  },
  ut_tv_console: {
    unitType: 'tv_console',
    category: 'tv_console',
    titleFa: 'میز تلویزیون (TV Console)',
    defaultW: 1800,
    defaultH: 440,
    defaultD: 420,
    defaultOverlay: 'full_overlay',
  },
  ut_tv_wall: {
    unitType: 'tv_wall',
    category: 'tv_console',
    titleFa: 'تی‌وی‌وال کامل با ترمووال و LED',
    defaultW: 2800,
    defaultH: 2400,
    defaultD: 420,
    defaultOverlay: 'full_overlay',
  },
  ut_wardrobe_sliding: {
    unitType: 'wardrobe_sliding',
    category: 'tall',
    titleFa: 'کمد دیواری درب ریلی + برج کشو',
    defaultW: 2000,
    defaultH: 2400,
    defaultD: 640,
    defaultOverlay: 'full_overlay',
  },
  ut_shoe_cabinet: {
    unitType: 'shoe_cabinet',
    category: 'vanity_entry',
    titleFa: 'جاکفشی و رخت‌کن ورودی',
    defaultW: 1100,
    defaultH: 1850,
    defaultD: 380,
    defaultOverlay: 'full_overlay',
  },
  ut_reception_counter: {
    unitType: 'reception_counter',
    category: 'commercial',
    titleFa: 'کانتر پذیرش و کافه کرکره‌ای',
    defaultW: 2000,
    defaultH: 1150,
    defaultD: 800,
    defaultOverlay: 'full_overlay',
  },
  ut_island_waterfall: {
    unitType: 'island',
    category: 'island',
    titleFa: 'جزیره آبشاری فارسی‌بر ۴۵°',
    defaultW: 1800,
    defaultH: 900,
    defaultD: 950,
    defaultOverlay: 'full_overlay',
  },
  ut_island_l_shape: {
    unitType: 'island_l_shape',
    category: 'island',
    titleFa: 'جزیره L شکل با کانتر صبحانه‌خوری',
    defaultW: 2400,
    defaultH: 900,
    defaultD: 1200,
    defaultOverlay: 'full_overlay',
  },
  ut_tall_wardrobe: {
    unitType: 'tall_wardrobe',
    category: 'tall',
    titleFa: 'کمد لباس لولایی قدی نئوکلاسیک',
    defaultW: 1200,
    defaultH: 2400,
    defaultD: 600,
    defaultOverlay: 'full_overlay',
  },
  ut_base_standard: {
    unitType: 'base_standard',
    category: 'base',
    titleFa: 'کابینت زمینی دو درب',
    defaultW: 800,
    defaultH: 850,
    defaultD: 560,
    defaultOverlay: 'full_overlay',
  },
  ut_wall_standard: {
    unitType: 'wall_standard',
    category: 'wall',
    titleFa: 'کابینت هوایی استاندارد دیواری',
    defaultW: 800,
    defaultH: 720,
    defaultD: 340,
    defaultOverlay: 'full_overlay',
  },
  ut_tall_oven: {
    unitType: 'tall_oven',
    category: 'tall',
    titleFa: 'کمد قدی فر و مایکروویو توکار',
    defaultW: 600,
    defaultH: 2150,
    defaultD: 600,
    defaultOverlay: 'full_overlay',
  },
  ut_fridge_side: {
    unitType: 'fridge_box',
    category: 'tall',
    titleFa: 'باکس یخچال ساید با یونیت هوایی بالا',
    defaultW: 1000,
    defaultH: 2150,
    defaultD: 650,
    defaultOverlay: 'full_overlay',
  },
};

const BACKEND_CATEGORY_TO_STUDIO = {
  coffee_bar: 'tall',
  island_table: 'island',
  desks_tables: 'desk',
  tv_console: 'tv_console',
  vanity_entry: 'vanity_entry',
  commercial_counter: 'commercial',
  closet_wardrobe: 'tall',
  base_kitchen: 'base',
  wall_hood: 'wall',
  tall_equipment: 'tall',
};

function normalizeFinishId(finishId) {
  if (!finishId) return null;
  const s = String(finishId).trim();
  if (s.startsWith('fin_')) return `finish_${s.slice(4)}`;
  return s;
}

/**
 * تبدیل پاسخ استاندارد بک‌اند (`DesignPhotoAnalysisResult`) به ساختار فرانت‌اند استودیو
 */
export function adaptBackendPhotoAnalysis(apiData, { visualHints = {}, hint = '' } = {}) {
  const templateId = String(apiData.templateId || 'ut_base_standard');
  const meta = TEMPLATE_META[templateId] || TEMPLATE_META.ut_base_standard;
  const rawDims = apiData.dimensions && typeof apiData.dimensions === 'object' ? apiData.dimensions : {};
  const rawFeatures = apiData.features && typeof apiData.features === 'object' ? apiData.features : {};

  const normalizedFinishId = normalizeFinishId(apiData.finishId);
  const finishLower = String(normalizedFinishId || '').toLowerCase();
  const overlayMode = apiData.overlayMode || meta.defaultOverlay || 'full_overlay';

  const drawerCountRaw = rawFeatures.drawerCount ?? apiData.drawerCount;
  const drawerCount = Number.isFinite(Number(drawerCountRaw)) ? Math.max(0, Math.round(Number(drawerCountRaw))) : undefined;

  const features = {
    arched_cnc: Boolean(rawFeatures.arched_cnc ?? (rawFeatures.hasArch || rawFeatures.hasScallopedPlinth)),
    glass_doors: Boolean(rawFeatures.glass_doors ?? rawFeatures.hasGlassDoors),
    stemware_rack: Boolean(rawFeatures.stemware_rack ?? rawFeatures.hasStemwareRack),
    oak_veneer_press: Boolean(rawFeatures.oak_veneer_press ?? (rawFeatures.hasVeneerWood || finishLower.includes('veneer'))),
    led_lighting: Boolean(rawFeatures.led_lighting ?? rawFeatures.hasLedLiner),
    miter_45: Boolean(rawFeatures.miter_45 ?? rawFeatures.hasMiter45),
    polyurethane_paint: Boolean(
      rawFeatures.polyurethane_paint ?? (finishLower.includes('polyurethane') || finishLower.includes('paint')),
    ),
    vacuum_membrane: Boolean(
      rawFeatures.vacuum_membrane ?? (finishLower.includes('vacuum') || finishLower.includes('membrane')),
    ),
    drawers: Boolean(rawFeatures.drawers ?? (rawFeatures.hasDrawers || (drawerCount !== undefined && drawerCount > 0))),
    inset_overlay: Boolean(rawFeatures.inset_overlay ?? overlayMode === 'inset'),
  };

  const width = Number(rawDims.width ?? apiData.width) || meta.defaultW;
  const height = Number(rawDims.height ?? apiData.height) || meta.defaultH;
  const depth = Number(rawDims.depth ?? apiData.depth) || meta.defaultD;
  const upperDepthNum = Number(rawDims.upperDepth ?? apiData.upperDepth);
  const upperDepth = Number.isFinite(upperDepthNum) && upperDepthNum > 0 ? Math.round(upperDepthNum) : undefined;

  const productionNotesFa = Array.isArray(apiData.productionNotesFa)
    ? apiData.productionNotesFa.map((n) => String(n || '').trim()).filter(Boolean)
    : [];
  const detectedFeaturesFa = Array.isArray(apiData.detectedFeaturesFa)
    ? apiData.detectedFeaturesFa.map((n) => String(n || '').trim()).filter(Boolean)
    : [];

  const rationaleFa =
    String(apiData.rationaleFa || '').trim() ||
    (productionNotesFa.length > 0 ? productionNotesFa.join(' • ') : '') ||
    (detectedFeaturesFa.length > 0 ? `ویژگی‌های شناسایی‌شده: ${detectedFeaturesFa.join('، ')}` : '') ||
    'تحلیل هوش مصنوعی بینایی کاردو با موفقیت انجام شد.';

  const suggestedStations = Array.isArray(apiData.suggestedStations)
    ? apiData.suggestedStations.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)
    : undefined;

  const studioCategory =
    TEMPLATE_META[templateId]?.category ||
    BACKEND_CATEGORY_TO_STUDIO[apiData.categoryId] ||
    apiData.category ||
    'base';

  return {
    source: 'kardo_api',
    mode: apiData.mode || 'api',
    confidence: Number.isFinite(Number(apiData.confidence)) ? Number(apiData.confidence) : 0.88,
    templateId,
    unitType: apiData.unitType || meta.unitType,
    category: studioCategory,
    categoryId: apiData.categoryId || studioCategory,
    titleFa: String(apiData.titleFa || apiData.title || meta.titleFa),
    rationaleFa,
    width,
    height,
    depth,
    ...(upperDepth ? { upperDepth } : {}),
    ...(drawerCount !== undefined ? { drawerCount } : {}),
    overlayMode,
    doorStyle: apiData.doorStyle || undefined,
    carcassMaterialId: apiData.carcassMaterialId || undefined,
    doorMaterialId: apiData.doorMaterialId || undefined,
    finishId: normalizedFinishId,
    features,
    detectedFeaturesFa,
    productionNotesFa,
    ...(suggestedStations ? { suggestedStations } : {}),
    visualHints: visualHints || {},
    hint,
  };
}

function toEnglishDigits(text = '') {
  return String(text || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function normalizeDimMm(rawNum) {
  const n = Number(rawNum);
  if (!Number.isFinite(n) || n <= 0) return null;
  // اگر کاربر بر حسب سانتی‌متر نوشت (مثلاً ۱۲۰ یا ۲۱۵ یا ۵۰) به میلی‌متر تبدیل کن
  if (n >= 25 && n <= 360) return Math.round(n * 10);
  if (n > 360 && n <= 6000) return Math.round(n);
  return null;
}

function parseHintDimensions(hint = '') {
  const norm = toEnglishDigits(hint).toLowerCase();
  const out = {};

  const wMatch = norm.match(/(?:عرض|پهنا|طول|width|w)\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
  if (wMatch) out.width = normalizeDimMm(wMatch[1]);

  const hMatch = norm.match(/(?:ارتفاع|قد|بلندی|height|h)\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
  if (hMatch) out.height = normalizeDimMm(hMatch[1]);

  const dMatch = norm.match(/(?:عمق|depth|d)\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
  if (dMatch) out.depth = normalizeDimMm(dMatch[1]);

  // الگوی سه عددی مثل 120x215x50 یا 1800×750×950
  const triMatch = norm.match(/(\d{2,4})\s*[×x*]\s*(\d{2,4})(?:\s*[×x*]\s*(\d{2,4}))?/);
  if (triMatch) {
    if (!out.width) out.width = normalizeDimMm(triMatch[1]);
    if (!out.height && triMatch[3]) out.height = normalizeDimMm(triMatch[2]);
    if (!out.depth && triMatch[3]) out.depth = normalizeDimMm(triMatch[3]);
    else if (!out.depth && !triMatch[3]) out.depth = normalizeDimMm(triMatch[2]);
  }

  return out;
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * استخراج ویژگی‌های بصری تصویر (نسبت ابعاد، رنگ غالب، تیره/سفید/چوب گرم) با Canvas
 * در محیط Node/SSR بدون DOM، مقدار Fallback ایمن برمی‌گرداند.
 */
export async function extractImageVisualHints(fileOrDataUrl) {
  const fallback = {
    widthPx: 800,
    heightPx: 1000,
    aspectRatio: 0.8,
    dominantHex: '#2b2520',
    isDarkDominant: false,
    hasWarmWood: false,
    isWhiteDominant: false,
  };

  if (!fileOrDataUrl) return fallback;

  // اگر ورودی از قبل شیء visualHints باشد
  if (typeof fileOrDataUrl === 'object' && typeof fileOrDataUrl.aspectRatio === 'number') {
    return { ...fallback, ...fileOrDataUrl };
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return fallback;
  }

  try {
    let dataUrl = '';
    if (typeof fileOrDataUrl === 'string') {
      dataUrl = fileOrDataUrl;
    } else if (typeof FileReader !== 'undefined' && (fileOrDataUrl instanceof Blob)) {
      dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(fileOrDataUrl);
      });
    }
    if (!dataUrl) return fallback;

    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });

    const widthPx = img.naturalWidth || img.width || 800;
    const heightPx = img.naturalHeight || img.height || 800;
    const aspectRatio = Number((widthPx / Math.max(1, heightPx)).toFixed(3));

    const sampleW = 48;
    const sampleH = 48;
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { ...fallback, widthPx, heightPx, aspectRatio };

    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let darkCount = 0;
    let whiteCount = 0;
    let warmWoodCount = 0;
    let total = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      sumR += r;
      sumG += g;
      sumB += b;
      total++;

      if (luma < 82) darkCount++;
      if (luma > 208 && Math.max(r, g, b) - Math.min(r, g, b) < 28) whiteCount++;
      // طیف چوب گرم بلوط / گردو / راش: R > G > B با اختلاف رنگی مشهود
      if (r > 95 && r < 235 && g > 55 && g < 195 && b > 20 && b < 140 && r - g >= 12 && g - b >= 14) {
        warmWoodCount++;
      }
    }

    if (total === 0) return { ...fallback, widthPx, heightPx, aspectRatio };

    const avgR = sumR / total;
    const avgG = sumG / total;
    const avgB = sumB / total;
    const darkRatio = darkCount / total;
    const whiteRatio = whiteCount / total;
    const woodRatio = warmWoodCount / total;

    return {
      widthPx,
      heightPx,
      aspectRatio,
      dominantHex: rgbToHex(avgR, avgG, avgB),
      isDarkDominant: darkRatio >= 0.28 || (0.299 * avgR + 0.587 * avgG + 0.114 * avgB) < 115,
      hasWarmWood: woodRatio >= 0.11,
      isWhiteDominant: whiteRatio >= 0.42 && darkRatio < 0.2,
    };
  } catch {
    return fallback;
  }
}

/**
 * محاسبه ایستگاه‌های کارگاهی فارسی و کدهای استاندارد بر اساس قالب و تگ‌های ویژگی
 */
export function computeWorkshopStationsFromFeatures(templateId, features = {}) {
  const f = features || {};
  const set = new Set(['SAW', 'ASSM', 'QC_PACK']);

  if (templateId === 'ut_coffee_bar_arched') {
    set.add('CNC');
    set.add('EDGE');
  }
  if (f.oak_veneer_press) {
    set.add('VENEER_PRESS');
    set.add('EDGE');
    set.add('SANDING');
    set.add('PAINT');
  }
  if (f.arched_cnc || f.glass_doors || f.stemware_rack || f.led_lighting || f.miter_45) {
    set.add('CNC');
  }
  if (f.vacuum_membrane) {
    set.add('CNC');
    set.add('SANDING');
    set.add('GLUE');
    set.add('VACUUM');
  } else if (f.polyurethane_paint) {
    set.add('SANDING');
    set.add('PAINT');
  } else {
    set.add('EDGE');
  }
  if (f.drawers) {
    set.add('EDGE');
  }
  if (f.glass_doors) {
    set.add('GLASS');
  }

  const canonicalCodes = CANONICAL_ORDER.filter((c) => set.has(c));
  const labelsFa = canonicalCodes.map((c) => STATION_FA_LABELS[c] || c);
  return {
    canonicalCodes,
    labelsFa,
    routeShortFa: labelsFa.join(' ← '),
  };
}

/**
 * بازمحاسبه زنده نتیجه تحلیل هنگام تغییر تگ‌های ویژگی، قالب یا ابعاد توسط کاربر
 */
export function recomputePhotoAnalysisWithFeatures(baseAnalysis, featureOverrides = null, dimPatch = {}) {
  const hasFeatureOverrides = Boolean(featureOverrides && typeof featureOverrides === 'object' && Object.keys(featureOverrides).length > 0);
  const templateChanged = Boolean(dimPatch.templateId && dimPatch.templateId !== baseAnalysis?.templateId);

  const mergedFeatures = {
    ...(baseAnalysis?.features || {}),
    ...(featureOverrides || {}),
  };
  if (dimPatch.overlayMode) {
    mergedFeatures.inset_overlay = dimPatch.overlayMode === 'inset';
  }

  let templateId = dimPatch.templateId || baseAnalysis?.templateId || 'ut_coffee_bar_arched';
  // اگر کاربر تگ آرک + کافی‌بار را فعال کرد، قالب به ut_coffee_bar_arched ارتقا یابد
  if (
    !dimPatch.templateId &&
    (templateId === 'ut_coffee_bar_modern' || templateId === 'ut_coffee_bar_classic') &&
    (mergedFeatures.arched_cnc || (mergedFeatures.stemware_rack && mergedFeatures.glass_doors))
  ) {
    templateId = 'ut_coffee_bar_arched';
  }

  const meta = TEMPLATE_META[templateId] || TEMPLATE_META.ut_base_standard;
  const width = Math.max(300, Math.round(Number(dimPatch.width ?? baseAnalysis?.width ?? meta.defaultW)));
  const height = Math.max(300, Math.round(Number(dimPatch.height ?? baseAnalysis?.height ?? meta.defaultH)));
  const depth = Math.max(250, Math.round(Number(dimPatch.depth ?? baseAnalysis?.depth ?? meta.defaultD)));
  const upperDepthRaw = dimPatch.upperDepth ?? baseAnalysis?.upperDepth ?? (templateId === 'ut_coffee_bar_arched' ? 320 : undefined);
  const upperDepth = Number.isFinite(Number(upperDepthRaw)) && Number(upperDepthRaw) > 0 ? Math.round(Number(upperDepthRaw)) : undefined;

  let overlayMode;
  if (dimPatch.overlayMode) {
    overlayMode = dimPatch.overlayMode;
  } else if (hasFeatureOverrides && 'inset_overlay' in featureOverrides) {
    overlayMode = mergedFeatures.inset_overlay
      ? 'inset'
      : (baseAnalysis?.overlayMode === 'inset' ? 'full_overlay' : (baseAnalysis?.overlayMode || 'full_overlay'));
  } else {
    overlayMode = mergedFeatures.inset_overlay ? 'inset' : (baseAnalysis?.overlayMode || meta.defaultOverlay);
  }

  const finishId = mergedFeatures.vacuum_membrane
    ? 'finish_vacuum'
    : mergedFeatures.polyurethane_paint
      ? 'finish_polyurethane'
      : mergedFeatures.oak_veneer_press
        ? 'finish_veneer_press'
        : 'finish_melamine';

  const preserveBackendSpecs = !hasFeatureOverrides && !templateChanged && baseAnalysis?.source === 'kardo_api';

  const doorMaterialId = preserveBackendSpecs && baseAnalysis?.doorMaterialId
    ? baseAnalysis.doorMaterialId
    : mergedFeatures.polyurethane_paint || mergedFeatures.vacuum_membrane
      ? 'raw_18'
      : mergedFeatures.oak_veneer_press
        ? 'oak_18'
        : (baseAnalysis?.doorMaterialId || 'oak_18');

  const carcassMaterialId = preserveBackendSpecs && baseAnalysis?.carcassMaterialId
    ? baseAnalysis.carcassMaterialId
    : templateId === 'ut_bathroom_vanity'
      ? 'pvc_16'
      : templateId === 'ut_coffee_bar_arched'
        ? 'raw_18'
        : (baseAnalysis?.carcassMaterialId || 'white_16');

  const doorStyle = preserveBackendSpecs && baseAnalysis?.doorStyle
    ? baseAnalysis.doorStyle
    : mergedFeatures.glass_doors
      ? 'glass'
      : mergedFeatures.arched_cnc
        ? 'arch'
        : mergedFeatures.vacuum_membrane
          ? 'shaker'
          : (baseAnalysis?.doorStyle || 'flat');

  const drawerCount = mergedFeatures.drawers
    ? (Number(dimPatch.drawerCount ?? baseAnalysis?.drawerCount) || (templateId === 'ut_coffee_bar_arched' ? 2 : 3))
    : 0;

  let workshop = computeWorkshopStationsFromFeatures(templateId, mergedFeatures);
  if (preserveBackendSpecs && Array.isArray(baseAnalysis?.suggestedStations) && baseAnalysis.suggestedStations.length > 0) {
    const mergedCodes = new Set([
      ...workshop.canonicalCodes,
      ...baseAnalysis.suggestedStations.filter((c) => CANONICAL_ORDER.includes(c)),
    ]);
    const canonicalCodes = CANONICAL_ORDER.filter((c) => mergedCodes.has(c));
    const labelsFa = canonicalCodes.map((c) => STATION_FA_LABELS[c] || c);
    workshop = {
      canonicalCodes,
      labelsFa,
      routeShortFa: labelsFa.join(' ← '),
    };
  }

  return {
    ...baseAnalysis,
    templateId,
    unitType: baseAnalysis?.unitType && preserveBackendSpecs ? baseAnalysis.unitType : meta.unitType,
    category: meta.category,
    titleFa: dimPatch.titleFa || baseAnalysis?.titleFa || meta.titleFa,
    width,
    height,
    depth,
    ...(upperDepth ? { upperDepth } : {}),
    drawerCount,
    overlayMode,
    finishId,
    requiresVeneerPress: Boolean(mergedFeatures.oak_veneer_press),
    doorMaterialId,
    carcassMaterialId,
    doorStyle,
    features: mergedFeatures,
    canonicalStationCodes: workshop.canonicalCodes,
    workshopStationsFa: workshop.labelsFa,
    workshopRouteShortFa: workshop.routeShortFa,
    unitConfig: {
      templateId,
      unitType: baseAnalysis?.unitType && preserveBackendSpecs ? baseAnalysis.unitType : meta.unitType,
      category: meta.category,
      title: dimPatch.titleFa || baseAnalysis?.titleFa || meta.titleFa,
      width,
      height,
      depth,
      ...(upperDepth ? { upperDepth } : {}),
      overlayMode,
      finishId,
      requiresVeneerPress: Boolean(mergedFeatures.oak_veneer_press),
      doorMaterialId,
      carcassMaterialId,
      doorStyle,
      hasLedLiner: Boolean(mergedFeatures.led_lighting),
      hasWaterfallSides: Boolean(mergedFeatures.miter_45),
      drawerCount,
      ...(templateId === 'ut_coffee_bar_arched' ? { lowerHeight: 900, upperDepth: upperDepth || 320, coffeeStyle: 'arched_glass' } : {}),
    },
  };
}

/**
 * موتور تحلیل آفلاین بر اساس راهنمای فارسی و ویژگی‌های بصری تصویر
 */
export function runHeuristicPhotoAnalysis({ hint = '', visualHints = {}, featureOverrides = null } = {}) {
  const h = toEnglishDigits(hint).toLowerCase();
  const v = visualHints || {};
  const parsedDims = parseHintDimensions(hint);

  let templateId = 'ut_coffee_bar_arched';
  let confidence = 0.78;
  let rationaleFa = 'تشخیص هوشمند بر اساس تناسبات بصری و پالت رنگ تصویر';

  const hasCoffeeKw = /کافی[\s‌]*بار|کافه|قهوه|اسپرسو|coffee|bar|hutch|گیلاس|آرک/.test(h);
  const hasArchKw = /آرک|قوس|طاق|arch|scallop|شیشه[\s‌]*خور|گیلاس/.test(h);
  const hasDeskKw = /میز[\s‌]*کار|میز[\s‌]*تحریر|میز[\s‌]*مدیریت|اداری|لپ[\s‌]*تاپ|desk|office/.test(h);
  const hasDiningKw = /ناهار[\s‌]*خوری|غذا[\s‌]*خوری|میز[\s‌]*غذا|dining/.test(h);
  const hasMeetingKw = /کنفرانس|جلسه|meeting/.test(h);
  const hasBarTableKw = /میز[\s‌]*بار|کانتر[\s‌]*بار|bar\s*table/.test(h);
  const hasCoffeeTableKw = /جلو[\s‌]*مبلی|عسلی|coffee\s*table/.test(h);
  const hasVanityKw = /روشویی|سرویس|حمام|دستشویی|لگن|vanity|bathroom/.test(h);
  const hasConsoleKw = /کنسول|آرایش|دراور|آینه|console/.test(h);
  const hasTvKw = /تلویزیون|تی[\s‌]*وی|tv/.test(h);
  const hasWardrobeKw = /کمد|کلوزت|ریلی|جالباسی|wardrobe|closet/.test(h);
  const hasShoeKw = /جاکفشی|کفش|رخت[\s‌]*کن|ورودی|shoe/.test(h);
  const hasReceptionKw = /پذیرش|رسپشن|فروشگاه|صندوق|reception/.test(h);
  const hasIslandKw = /جزیره|کانتر|island/.test(h);

  const features = {
    arched_cnc: hasArchKw,
    glass_doors: /شیشه|ویترین|glass|mullion/.test(h),
    stemware_rack: /گیلاس|لیوان|آویز|stemware/.test(h),
    oak_veneer_press: /بلوط|گردو|روکش|چوب|oak|walnut|veneer/.test(h) || Boolean(v.hasWarmWood),
    led_lighting: /نور|لاینر|ال[\s‌]*ای[\s‌]*دی|led|مخفی/.test(h),
    miter_45: /فارسی|45|۴۵|آبشاری|miter|waterfall/.test(h),
    polyurethane_paint: /مشکی|پلی[\s‌]*اورتان|رنگ|مات|black|matte|paint/.test(h) || Boolean(v.isDarkDominant),
    vacuum_membrane: /وکیوم|ممبران|کلاسیک|نئوکلاسیک|vacuum|membrane/.test(h),
    drawers: /کشو|فایل|drawer/.test(h),
    inset_overlay: /توکار|inset/.test(h),
  };

  if (hasCoffeeKw || hasArchKw) {
    if (hasArchKw || (v.isDarkDominant && v.hasWarmWood) || /مشکی.*بلوط|بلوط.*مشکی/.test(h)) {
      templateId = 'ut_coffee_bar_arched';
      confidence = 0.94;
      rationaleFa = 'کافی‌بار آرک‌دار مشکی و بلوط با درب شیشه‌خور توکار، ریل آویز گیلاس و نور LED شناسایی شد.';
      features.arched_cnc = true;
      features.glass_doors = true;
      features.stemware_rack = true;
      features.oak_veneer_press = true;
      features.led_lighting = true;
      features.polyurethane_paint = true;
      features.drawers = true;
      features.inset_overlay = true;
    } else if (/کلاسیک|ویترین|شیشه/.test(h)) {
      templateId = 'ut_coffee_bar_classic';
      confidence = 0.88;
      features.glass_doors = true;
      features.led_lighting = true;
      rationaleFa = 'کافی‌بار کلاسیک ویترین‌دار بر اساس توضیحات شناسایی شد.';
    } else {
      templateId = 'ut_coffee_bar_modern';
      confidence = 0.86;
      features.led_lighting = true;
      features.drawers = true;
      rationaleFa = 'کافی‌بار مدرن لاینردار شناسایی شد.';
    }
  } else if (hasVanityKw) {
    templateId = 'ut_bathroom_vanity';
    confidence = 0.92;
    features.drawers = true;
    features.polyurethane_paint = false;
    rationaleFa = 'کابینت روشویی ضدآب PVC با برش لگن و سیفون شناسایی شد.';
  } else if (hasDeskKw) {
    if (/مدیریت|لاکچری|executive/.test(h)) {
      templateId = 'ut_desk_executive';
      confidence = 0.9;
    } else if (/ال|کنج|l-desk|l\s*shape/.test(h)) {
      templateId = 'ut_desk_l_shaped';
      confidence = 0.9;
    } else {
      templateId = 'ut_desk_office';
      confidence = 0.91;
    }
    features.drawers = true;
    rationaleFa = 'میز کار/تحریر با فضای پا، فایل کشودار و عبور کابل CNC شناسایی شد.';
  } else if (hasDiningKw) {
    templateId = 'ut_table_dining';
    confidence = 0.92;
    features.oak_veneer_press = true;
    rationaleFa = 'میز ناهارخوری صفحه دوبل ۳۶ میل شناسایی شد.';
  } else if (hasMeetingKw) {
    templateId = 'ut_table_meeting';
    confidence = 0.9;
    rationaleFa = 'میز جلسه و کنفرانس با باکس برق مرکزی CNC شناسایی شد.';
  } else if (hasBarTableKw) {
    templateId = 'ut_table_bar';
    confidence = 0.89;
    features.miter_45 = true;
    rationaleFa = 'میز بار پایه آبشاری ۴۵° شناسایی شد.';
  } else if (hasCoffeeTableKw) {
    templateId = 'ut_table_coffee';
    confidence = 0.88;
    features.drawers = true;
    rationaleFa = 'میز جلو مبلی مدرن با کشوی مخفی شناسایی شد.';
  } else if (hasTvKw) {
    templateId = /وال|دیوار|ترمووال|wall/.test(h) ? 'ut_tv_wall' : 'ut_tv_console';
    confidence = 0.9;
    features.drawers = true;
    if (templateId === 'ut_tv_wall') features.led_lighting = true;
    rationaleFa = templateId === 'ut_tv_wall' ? 'تی‌وی‌وال کامل با ترمووال و نور LED شناسایی شد.' : 'میز تلویزیون مدرن با برش کابل CNC شناسایی شد.';
  } else if (hasConsoleKw) {
    templateId = 'ut_console_vanity';
    confidence = 0.88;
    features.drawers = true;
    features.led_lighting = true;
    rationaleFa = 'کنسول و میز آرایش آینه‌دار شناسایی شد.';
  } else if (hasWardrobeKw) {
    templateId = 'ut_wardrobe_sliding';
    confidence = 0.9;
    features.drawers = true;
    rationaleFa = 'کمد دیواری درب ریلی با ریل آلومینیومی و کشو شناسایی شد.';
  } else if (hasShoeKw) {
    templateId = 'ut_shoe_cabinet';
    confidence = 0.88;
    rationaleFa = 'جاکفشی و رخت‌کن ورودی با طبقات شیب‌دار شناسایی شد.';
  } else if (hasReceptionKw) {
    templateId = 'ut_reception_counter';
    confidence = 0.89;
    features.led_lighting = true;
    rationaleFa = 'کانتر پذیرش و کافه دوطبقه کرکره‌ای شناسایی شد.';
  } else if (hasIslandKw) {
    templateId = 'ut_island_waterfall';
    confidence = 0.89;
    features.miter_45 = true;
    features.drawers = true;
    rationaleFa = 'جزیره آبشاری فارسی‌بر ۴۵° شناسایی شد.';
  } else {
    // تشخیص صرفاً از روی ویژگی‌های بصری تصویر (وقتی کاربر توضیح ننوشته است)
    const ar = Number(v.aspectRatio) || 1;
    if (ar < 0.85 && v.isDarkDominant && v.hasWarmWood) {
      templateId = 'ut_coffee_bar_arched';
      confidence = 0.86;
      features.arched_cnc = true;
      features.glass_doors = true;
      features.stemware_rack = true;
      features.oak_veneer_press = true;
      features.led_lighting = true;
      features.polyurethane_paint = true;
      features.drawers = true;
      features.inset_overlay = true;
      rationaleFa = 'نسبت قدی بلند + کنتراست مشکی مات و چوب بلوط گرم → کافی‌بار آرک‌دار شیشه‌خور تشخیص داده شد.';
    } else if (ar < 0.82) {
      templateId = 'ut_coffee_bar_modern';
      confidence = 0.76;
      features.led_lighting = true;
      features.drawers = true;
      rationaleFa = 'تناسب قدی تصویر به عنوان یونیت ایستاده کافی‌بار/کمد قدی تشخیص داده شد.';
    } else if (ar >= 1.55) {
      templateId = v.hasWarmWood ? 'ut_table_dining' : 'ut_tv_console';
      confidence = 0.75;
      rationaleFa = v.hasWarmWood
        ? 'تناسب عریض با بافت چوب گرم به عنوان میز ناهارخوری تشخیص داده شد.'
        : 'تناسب عریض افقی به عنوان میز تلویزیون / کنسول تشخیص داده شد.';
    } else if (ar >= 1.2) {
      templateId = 'ut_desk_office';
      confidence = 0.74;
      features.drawers = true;
      rationaleFa = 'تناسب افقی تصویر به عنوان میز کار کشودار تشخیص داده شد.';
    } else if (v.isWhiteDominant) {
      templateId = 'ut_bathroom_vanity';
      confidence = 0.73;
      features.drawers = true;
      features.polyurethane_paint = false;
      rationaleFa = 'رنگ سفید غالب و تناسب مربعی به عنوان روشویی ضدآب PVC تشخیص داده شد.';
    } else {
      templateId = 'ut_base_standard';
      confidence = 0.7;
      rationaleFa = 'کابینت زمینی استاندارد (می‌توانید قالب دقیق را از لیست انتخاب کنید).';
    }
  }

  const meta = TEMPLATE_META[templateId] || TEMPLATE_META.ut_base_standard;
  const base = {
    source: 'client_heuristic',
    confidence,
    rationaleFa,
    templateId,
    unitType: meta.unitType,
    category: meta.category,
    titleFa: meta.titleFa,
    width: parsedDims.width || meta.defaultW,
    height: parsedDims.height || meta.defaultH,
    depth: parsedDims.depth || meta.defaultD,
    overlayMode: features.inset_overlay ? 'inset' : meta.defaultOverlay,
    visualHints: v,
    features,
  };

  return recomputePhotoAnalysisWithFeatures(base, featureOverrides);
}

/**
 * تحلیل عکس طراحی:
 *   ۱. تلاش برای فراخوانی API کاردو (`POST /wood-industry/ai/analyze-design-photo`) با تایم‌اوت کوتاه
 *   ۲. در صورت آفلاین/عدم دسترسی/خطای احراز هویت، اجرای فوری تحلیل‌گر هوشمند سمت کلاینت با همان ساختار دقیق
 */
export async function analyzeDesignPhotoClient({
  imageBase64 = '',
  mimeType = 'image/jpeg',
  hint = '',
  visualHints = {},
  featureOverrides = null,
  skipApi = false,
} = {}) {
  const localFallback = () => runHeuristicPhotoAnalysis({ hint, visualHints, featureOverrides });

  if (skipApi || typeof fetch !== 'function') {
    return localFallback();
  }

  try {
    const settings = loadSettings();
    const baseUrl = String(settings?.baseUrl || '').trim().replace(/\/+$/, '');
    if (!baseUrl || !imageBase64) {
      return localFallback();
    }

    const token = loadToken() || '';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${baseUrl}/wood-industry/ai/analyze-design-photo`, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          imageBase64,
          mimeType,
          hint,
          visualHints,
        }),
      });

      if (!res.ok) {
        return localFallback();
      }
      const apiData = await res.json().catch(() => null);
      if (!apiData || !apiData.templateId) {
        return localFallback();
      }

      const adapted = adaptBackendPhotoAnalysis(apiData, { visualHints, hint });
      return recomputePhotoAnalysisWithFeatures(adapted, featureOverrides);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return localFallback();
  }
}

export const ANALYZER_TEMPLATE_OPTIONS = Object.entries(TEMPLATE_META).map(([id, m]) => ({
  id,
  labelFa: m.titleFa,
  unitType: m.unitType,
  defaultW: m.defaultW,
  defaultH: m.defaultH,
  defaultD: m.defaultD,
}));
