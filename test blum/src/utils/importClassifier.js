/**
 * موتور مشترک هوش مصنوعی/هندسی تشخیص یونیت‌ها و ریزقطعات برای ورودی‌های اتوکد (DXF) و 3ds Max
 *
 * چهار لایه تشخیص ترکیبی:
 *   ۱. معنایی دوزبانه (متون فارسی/انگلیسی، نام لایه، نام بلاک، نام مش/متریال)
 *   ۲. هندسی و موقعیت مکانی (تراز ارتفاعی از کف، نسبت ابعاد، دهانه نیش کافی‌بار، کوتاهی هود، فضای خالی یخچال، ردیف کشوها)
 *   ۳. جهت‌گیری فضایی سه‌بعدی (تشخیص دیواره، کف/سقف، طبقه، فیبر پشت، درب، نمای کشو و صفحه سنگ بدون هیچ متنی)
 *   ۴. بازسازی BOM مهندسی از روی موتور قالب یونیت (برای نقشه‌های نما/پلان که فقط کادر یونیت‌ها ترسیم شده‌اند)
 */

import { UNIT_TYPE_TO_TEMPLATE } from './unitPresets.js';
import { buildUnitFromTemplate } from './unitTemplateEngine.js';
import { buildCurvedIslandSpec } from './curvedIslandEngine.js';

export const IMPORT_UNIT_TYPES = [
  { id: 'coffee_bar', label: 'کافی‌بار / بار قهوه', category: 'tall', defaultW: 1100, defaultH: 2150, defaultD: 560, color: '#d97706' },
  { id: 'hood_unit', label: 'یونیت هود (مخفی/کاور)', category: 'wall', defaultW: 900, defaultH: 600, defaultD: 340, color: '#7c3aed' },
  { id: 'fridge_box', label: 'باکس یخچال / ساید', category: 'tall', defaultW: 1000, defaultH: 2150, defaultD: 650, color: '#0284c7' },
  { id: 'tall_oven', label: 'کمد فر و مایکروویو', category: 'tall', defaultW: 600, defaultH: 2150, defaultD: 580, color: '#ea580c' },
  { id: 'tall_pantry', label: 'کمد سوپرمارکت قدی', category: 'tall', defaultW: 450, defaultH: 2150, defaultD: 580, color: '#0d9488' },
  { id: 'base_sink', label: 'یونیت زیرسینک ضدآب', category: 'base', defaultW: 900, defaultH: 850, defaultD: 560, color: '#06b6d4' },
  { id: 'base_drawers', label: 'یونیت زمینی کشودار', category: 'base', defaultW: 700, defaultH: 850, defaultD: 560, color: '#2563eb' },
  { id: 'base_standard', label: 'کابینت زمینی استاندارد', category: 'base', defaultW: 600, defaultH: 850, defaultD: 560, color: '#3b82f6' },
  { id: 'corner_base', label: 'یونیت کنج زمینی (L)', category: 'base', defaultW: 950, defaultH: 850, defaultD: 560, color: '#4f46e5' },
  { id: 'wall_standard', label: 'کابینت هوایی (دیواری)', category: 'wall', defaultW: 800, defaultH: 720, defaultD: 340, color: '#10b981' },
  { id: 'wall_drainer', label: 'یونیت آبچکان هوایی', category: 'wall', defaultW: 900, defaultH: 720, defaultD: 340, color: '#14b8a6' },
  { id: 'wall_lift', label: 'هوایی جک‌دار اتوبوسی', category: 'wall', defaultW: 900, defaultH: 720, defaultD: 340, color: '#059669' },
  { id: 'wall_alu_glass', label: 'ویترین شیشه‌ای فریم آلومینیوم', category: 'wall', defaultW: 800, defaultH: 720, defaultD: 340, color: '#8b5cf6' },
  { id: 'island', label: 'جزیره / کانتر میانی', category: 'island', defaultW: 1800, defaultH: 900, defaultD: 900, color: '#ca8a04' },
  { id: 'island_l_shape', label: 'جزیره آشپزخانه ال-شکل', category: 'island', defaultW: 2400, defaultH: 900, defaultD: 1350, color: '#b45309' },
  { id: 'curved_island', label: 'جزیره هلالی / قوس‌دار', category: 'island', defaultW: 2200, defaultH: 900, defaultD: 1000, color: '#db2777' },
  { id: 'desk_office', label: 'میز کار و تحریر کشودار', category: 'desk', defaultW: 1400, defaultH: 750, defaultD: 650, color: '#0284c7' },
  { id: 'desk_executive', label: 'میز مدیریت با ال جانبی', category: 'desk', defaultW: 2000, defaultH: 760, defaultD: 850, color: '#1d4ed8' },
  { id: 'desk_l_shaped', label: 'میز کار کنج ال-شکل', category: 'desk', defaultW: 1600, defaultH: 750, defaultD: 1400, color: '#0369a1' },
  { id: 'table_dining', label: 'میز ناهارخوری', category: 'table', defaultW: 1800, defaultH: 750, defaultD: 950, color: '#a16207' },
  { id: 'table_meeting', label: 'میز کنفرانس و جلسه', category: 'table', defaultW: 2800, defaultH: 750, defaultD: 1150, color: '#92400e' },
  { id: 'table_bar', label: 'میز بار و کافه', category: 'table', defaultW: 1500, defaultH: 1050, defaultD: 650, color: '#c2410c' },
  { id: 'table_coffee', label: 'میز جلو مبلی', category: 'table', defaultW: 1100, defaultH: 420, defaultD: 650, color: '#d97706' },
  { id: 'tv_console', label: 'میز تلویزیون (TV Console)', category: 'tv_console', defaultW: 1800, defaultH: 440, defaultD: 420, color: '#475569' },
  { id: 'tv_wall', label: 'تی‌وی‌وال کامل', category: 'tv_console', defaultW: 2800, defaultH: 2400, defaultD: 420, color: '#334155' },
  { id: 'console_vanity', label: 'کنسول و میز آرایش', category: 'tv_console', defaultW: 1200, defaultH: 820, defaultD: 450, color: '#ec4899' },
  { id: 'bathroom_vanity', label: 'کابینت روشویی ضدآب PVC', category: 'vanity_entry', defaultW: 900, defaultH: 600, defaultD: 500, color: '#06b6d4' },
  { id: 'shoe_cabinet', label: 'جاکفشی و رخت‌کن ورودی', category: 'vanity_entry', defaultW: 1100, defaultH: 1850, defaultD: 380, color: '#65a30d' },
  { id: 'reception_counter', label: 'کانتر پذیرش و کافه', category: 'commercial', defaultW: 2000, defaultH: 1150, defaultD: 800, color: '#7c3aed' },
  { id: 'wardrobe_sliding', label: 'کمد دیواری درب ریلی', category: 'tall', defaultW: 2000, defaultH: 2400, defaultD: 640, color: '#0f766e' },
  { id: 'misc', label: 'قطعات متفرقه / تک', category: 'misc', defaultW: 600, defaultH: 720, defaultD: 560, color: '#64748b' },
];

export const UNIT_TYPE_META_MAP = Object.fromEntries(IMPORT_UNIT_TYPES.map((u) => [u.id, u]));

export const IMPORT_PART_ROLES = [
  { id: 'door', label: 'درب کابینت', color: '#8b5cf6', bg: 'rgba(139,92,246,0.14)' },
  { id: 'drawer_front', label: 'نمای کشو', color: '#0ea5e9', bg: 'rgba(14,165,233,0.14)' },
  { id: 'carcass', label: 'بدنه / دیواره و کف', color: '#3b82f6', bg: 'rgba(59,130,246,0.14)' },
  { id: 'shelf', label: 'طبقه متحرک', color: '#10b981', bg: 'rgba(16,185,129,0.14)' },
  { id: 'back_panel', label: 'فیبر پشت', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)' },
  { id: 'countertop', label: 'صفحه کابینت / سینک', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)' },
  { id: 'filler', label: 'پاخور / فیلر / تاج', color: '#f97316', bg: 'rgba(249,115,22,0.14)' },
  { id: 'wood_blocking', label: 'کلاف چوبی زیرسازی', color: '#d97706', bg: 'rgba(217,119,6,0.15)' },
];

export const PART_ROLE_META_MAP = Object.fromEntries(IMPORT_PART_ROLES.map((r) => [r.id, r]));

const UNIT_KEYWORD_RULES = [
  { id: 'coffee_bar', re: /COFFEE[\s_-]*BAR|\bCOFFEE\b|ESPRESSO|BAR[\s_-]*CAB|کافی[\s‌_-]*بار|بار\s*قهوه|نیش\s*نوری/i },
  { id: 'hood_unit', re: /\bHOOD\b|EXHAUST|CHIMNEY|VENT[\s_-]*UNIT|RANGE[\s_-]*HOOD|هود|دودکش|کاور\s*هود|مکش/i },
  { id: 'fridge_box', re: /FRIDGE|REFRIGERATOR|FREEZER|SIDE[\s_-]*BY[\s_-]*SIDE|یخچال|فریزر|ساید/i },
  { id: 'tall_oven', re: /\bOVEN\b|MICROWAVE|BUILT[\s_-]*IN\s*OVEN|APPLIANCE\s*TALL|کمد\s*فر|مایکروویو|ماکروفر|فر\s*توکار/i },
  { id: 'tall_pantry', re: /PANTRY|LARDER|SUPER[\s_-]*MARKET|TALL\s*STORAGE|سوپر[\s‌]*مارکت|پنتری|کمد\s*قدی\s*آذوقه/i },
  { id: 'curved_island', re: /(?:CURVED|CAPSULE|ARC|ROUND|OVAL)[\s_-]*ISLAND|ISLAND[\s_-]*(?:CURVED|CAPSULE|ARC)|جزیره.*(?:هلالی|قوس|کپسول|گرد|منحنی)/i },
  { id: 'island', re: /\bISLAND\b|PENINSULA|جزیره|شبه[\s‌]*جزیره/i },
  { id: 'wall_drainer', re: /DRAINER|DISH[\s_-]*RACK|PLATE[\s_-]*RACK|آبچکان|چکاننده/i },
  { id: 'reception_counter', re: /RECEPTION|FRONT[\s_-]*DESK|CAFE[\s_-]*COUNTER|کانتر\s*پذیرش|میز\s*پذیرش|کانتر\s*کافه/i },
  { id: 'desk_executive', re: /EXECUTIVE[\s_-]*DESK|MANAGER[\s_-]*DESK|میز\s*مدیریت|میز\s*مدیر/i },
  { id: 'desk_l_shaped', re: /L[\s_-]*DESK|CORNER[\s_-]*DESK|میز\s*ال|میز\s*کنج/i },
  { id: 'desk_office', re: /OFFICE[\s_-]*DESK|STUDY[\s_-]*DESK|WORK[\s_-]*DESK|میز\s*کار|میز\s*تحریر|میز\s*اداری/i },
  { id: 'table_meeting', re: /MEETING[\s_-]*TABLE|CONFERENCE[\s_-]*TABLE|میز\s*جلسه|میز\s*کنفرانس/i },
  { id: 'table_dining', re: /DINING[\s_-]*TABLE|میز\s*ناهارخوری|میز\s*غذاخوری/i },
  { id: 'table_bar', re: /BAR[\s_-]*TABLE|HIGH[\s_-]*TABLE|میز\s*بار/i },
  { id: 'table_coffee', re: /COFFEE[\s_-]*TABLE|CENTER[\s_-]*TABLE|میز\s*جلو\s*مبلی|میز\s*عسلی/i },
  { id: 'tv_wall', re: /TV[\s_-]*WALL|MEDIA[\s_-]*WALL|تی[\s‌_-]*وی[\s‌_-]*وال/i },
  { id: 'tv_console', re: /TV[\s_-]*(?:CONSOLE|UNIT|STAND|CAB)|میز\s*(?:TV|تلویزیون)/i },
  { id: 'console_vanity', re: /DRESSING[\s_-]*TABLE|MAKEUP[\s_-]*VANITY|میز\s*آرایش|کنسول/i },
  { id: 'bathroom_vanity', re: /BATH(?:ROOM)?[\s_-]*VANITY|WASH[\s_-]*BASIN|کابینت\s*روشویی|روشویی\s*ضدآب/i },
  { id: 'shoe_cabinet', re: /SHOE[\s_-]*(?:CAB|RACK)|HALL[\s_-]*TREE|جاکفشی|کمد\s*کفش/i },
  { id: 'wardrobe_sliding', re: /SLIDING[\s_-]*WARDROBE|کمد\s*ریلی|کمد\s*درب\s*ریلی/i },
  { id: 'island_l_shape', re: /L[\s_-]*ISLAND|جزیره\s*ال/i },
  { id: 'base_sink', re: /\bSINK\b|UNDER[\s_-]*SINK|BASIN[\s_-]*UNIT|سینک|زیر[\s‌]*سینک|روشویی/i },
  { id: 'wall_alu_glass', re: /VITRINE|ALU.*GLASS|GLASS[\s_-]*(?:CAB|UNIT|WALL)|DISPLAY[\s_-]*CAB|ویترین|شیشه[\s‌]*خور|فریم\s*آلومینیوم/i },
  { id: 'wall_lift', re: /AVENTOS|LIFT[\s_-]*(?:DOOR|WALL|CAB)|BI[\s_-]*FOLD|اتوبوسی|جک[\s‌]*دار|اونتوس/i },
  { id: 'corner_base', re: /CORNER[\s_-]*(?:CAB|BASE|UNIT)|LAZY[\s_-]*SUSAN|BLIND[\s_-]*CORNER|یونیت\s*کنج|کابینت\s*کنج|\bکنج\b/i },
  { id: 'base_drawers', re: /DRAWER[\s_-]*(?:UNIT|BASE|CAB|BANK)|\d\s*DRAWERS?|یونیت\s*کشو|کشو[\s‌]*دار|فایل\s*کشو/i },
  { id: 'wall_standard', re: /OVERHEAD|UPPER[\s_-]*CAB|WALL[\s_-]*CAB|HANGING[\s_-]*CAB|کابینت\s*هوایی|یونیت\s*هوایی|کابینت\s*دیواری|\bهوایی\b/i },
  { id: 'base_standard', re: /BASE[\s_-]*CAB|LOWER[\s_-]*CAB|FLOOR[\s_-]*CAB|کابینت\s*زمینی|یونیت\s*زمینی|\bزمینی\b/i },
];

/**
 * تشخیص نوع یونیت از روی متن، لایه/بلاک و در صورت نبود متن، از روی هندسه و جایگاه فضایی
 */
export function classifyUnitSemanticsAndGeometry({
  textCorpus = '',
  widthMm = 600,
  heightMm = 720,
  depthMm = 560,
  bottomFromFloorMm = 0,
  hasDuctCircle = false,
  hasSinkCutout = false,
  hasMiddleNiche = false,
  hasLargeBottomVoid = false,
  horizontalSplitCount = 0,
  isCurved = false,
  isFreestanding = false,
  neighborUpperAvgHeight = 0,
}) {
  const cleanCorpus = String(textCorpus || '').trim();

  // لایه ۱: تطبیق مستقیم واژگان فارسی و انگلیسی
  for (const rule of UNIT_KEYWORD_RULES) {
    if (rule.re.test(cleanCorpus)) {
      const meta = UNIT_TYPE_META_MAP[rule.id];
      return {
        unitType: rule.id,
        labelFa: meta.label,
        confidence: 'high',
        reason: 'تشخیص از نوشته/لایه نقشه',
      };
    }
  }

  // لایه ۲: استنتاج هندسی و جایگاه مکانی (برای نقشه‌های بدون متن و لایه استاندارد)
  const w = Number(widthMm) || 600;
  const h = Number(heightMm) || 720;
  const d = Number(depthMm) || 560;
  const zFloor = Number(bottomFromFloorMm) || 0;

  // ۲.۱ جزیره هلالی یا جزیره آزاد
  if (isCurved && w >= 1100 && h >= 700 && h <= 1150) {
    return {
      unitType: 'curved_island',
      labelFa: UNIT_TYPE_META_MAP.curved_island.label,
      confidence: 'medium',
      reason: 'تشخیص هندسی از انحنای کانتور و ابعاد جزیره',
    };
  }
  if ((isFreestanding || d >= 760) && w >= 1100 && h >= 720 && h <= 1100 && zFloor < 250) {
    return {
      unitType: 'island',
      labelFa: UNIT_TYPE_META_MAP.island.label,
      confidence: 'medium',
      reason: 'تشخیص هندسی از عمق زیاد / استقرار آزاد وسط آشپزخانه',
    };
  }

  // ۲.۲ یونیت‌های قدی (کافی‌بار، باکس یخچال، کمد فر، سوپرمارکت)
  if (h >= 1720 && zFloor < 350) {
    if (hasLargeBottomVoid || (w >= 860 && w <= 1150 && horizontalSplitCount === 1)) {
      return {
        unitType: 'fridge_box',
        labelFa: UNIT_TYPE_META_MAP.fridge_box.label,
        confidence: 'medium',
        reason: 'تشخیص هندسی: باکس قدی عریض با فضای خالی یخچال در پایین',
      };
    }
    if (hasMiddleNiche || w >= 920) {
      return {
        unitType: 'coffee_bar',
        labelFa: UNIT_TYPE_META_MAP.coffee_bar.label,
        confidence: 'medium',
        reason: hasMiddleNiche
          ? 'تشخیص هندسی: یونیت قدی دارای نیش میانی (کافی‌بار)'
          : 'تشخیص هندسی: یونیت قدی عریض چندبخشی (کافی‌بار)',
      };
    }
    if (w <= 500) {
      return {
        unitType: 'tall_pantry',
        labelFa: UNIT_TYPE_META_MAP.tall_pantry.label,
        confidence: 'medium',
        reason: 'تشخیص هندسی: ستون قدی باریک (سوپرمارکت)',
      };
    }
    return {
      unitType: 'tall_oven',
      labelFa: UNIT_TYPE_META_MAP.tall_oven.label,
      confidence: 'medium',
      reason: 'تشخیص هندسی: ستون قدی استاندارد ۶۰ سانتی‌متری (کمد فر)',
    };
  }

  // ۲.۳ ردیف هوایی (بالاتر از تراز صفحه کابینت یا کم‌عمق)
  if (zFloor >= 1150 || (d > 0 && d <= 410 && h <= 1250)) {
    const shorterThanNeighbors = neighborUpperAvgHeight > 0 && h <= neighborUpperAvgHeight - 100;
    if (hasDuctCircle || shorterThanNeighbors || (h >= 360 && h <= 580 && w >= 580 && w <= 1050 && zFloor >= 1350)) {
      return {
        unitType: 'hood_unit',
        labelFa: UNIT_TYPE_META_MAP.hood_unit.label,
        confidence: hasDuctCircle ? 'high' : 'medium',
        reason: hasDuctCircle
          ? 'تشخیص هندسی: وجود دهانه گرد دودکش هود'
          : 'تشخیص هندسی: ارتفاع کوتاه‌تر/تراز بالاتر در ردیف هوایی (باکس هود)',
      };
    }
    if (horizontalSplitCount === 2 && w >= 700) {
      return {
        unitType: 'wall_lift',
        labelFa: UNIT_TYPE_META_MAP.wall_lift.label,
        confidence: 'medium',
        reason: 'تشخیص هندسی: تقسیم افقی دو لنگه اتوبوسی در ردیف هوایی',
      };
    }
    return {
      unitType: 'wall_standard',
      labelFa: UNIT_TYPE_META_MAP.wall_standard.label,
      confidence: 'medium',
      reason: 'تشخیص هندسی: قرارگیری در تراز/عمق ردیف کابینت هوایی',
    };
  }

  // ۲.۴ ردیف زمینی (سینک، کشودار، کنج، زمینی ساده)
  if (hasSinkCutout) {
    return {
      unitType: 'base_sink',
      labelFa: UNIT_TYPE_META_MAP.base_sink.label,
      confidence: 'high',
      reason: 'تشخیص هندسی: برش لگن سینک یا لوله‌کشی',
    };
  }
  if (horizontalSplitCount >= 2 && horizontalSplitCount <= 5) {
    return {
      unitType: 'base_drawers',
      labelFa: UNIT_TYPE_META_MAP.base_drawers.label,
      confidence: 'medium',
      reason: `تشخیص هندسی: ${horizontalSplitCount} ردیف نمای کشوی افقی روی هم`,
    };
  }
  if (w >= 880 && w <= 1150 && Math.abs(w - d) <= 180) {
    return {
      unitType: 'corner_base',
      labelFa: UNIT_TYPE_META_MAP.corner_base.label,
      confidence: 'medium',
      reason: 'تشخیص هندسی: تناسب مربعی یونیت کنج',
    };
  }

  return {
    unitType: 'base_standard',
    labelFa: UNIT_TYPE_META_MAP.base_standard.label,
    confidence: 'low',
    reason: 'تشخیص پیش‌فرض از ابعاد یونیت زمینی',
  };
}

/**
 * بازسازی لیست ریزقطعات، یراق بلوم و خلاصه ایستگاه‌ها برای یک یونیت تشخیص‌داده‌شده
 * (وقتی فایل ورودی نقشه نما/پلان بوده و ریزقطعات جداگانه ترسیم نشده‌اند)
 */
export function generateBomForDetectedUnit(unitSpec = {}) {
  const unitType = unitSpec.unitType || 'base_standard';
  const meta = UNIT_TYPE_META_MAP[unitType] || UNIT_TYPE_META_MAP.base_standard;
  const width = Math.max(250, Math.round(Number(unitSpec.width) || meta.defaultW));
  const height = Math.max(250, Math.round(Number(unitSpec.height) || meta.defaultH));
  const depth = Math.max(200, Math.round(Number(unitSpec.depth) || meta.defaultD));
  const unitTitle = unitSpec.title || meta.label;
  const unitId = unitSpec.id || `imp_unit_${Date.now()}`;

  if (unitType === 'curved_island') {
    const spec = buildCurvedIslandSpec({
      shapeType: 'capsule',
      length: width,
      depth,
      height,
      skinMethod: 'kerf_bend',
      countertopType: 'mdf_double',
    });
    const parts = (spec.parts || []).map((p, idx) => ({
      ...p,
      id: `${unitId}_p_${idx + 1}`,
      parentUnitId: unitId,
      parentUnitTitle: unitTitle,
      parentUnitType: unitType,
      source: unitSpec.source || 'dxf',
    }));
    return {
      parts,
      hardwareList: spec.hardwareList || [],
      accessoriesList: spec.accessoriesList || [],
      productionSummary: spec.productionSummary || [],
      blumReport: spec.blumReport || [],
    };
  }

  const templateId = UNIT_TYPE_TO_TEMPLATE[unitType] || 'ut_base_standard';
  const built = buildUnitFromTemplate(templateId, {
    width,
    height,
    depth,
    carcassThickness: unitSpec.thickness || 18,
    doorMaterialId: unitSpec.doorMaterialId || 'oak_18',
    carcassMaterialId: unitType === 'base_sink' ? 'pvc_16' : unitSpec.carcassMaterialId || 'white_16',
    hasLedLiner: unitType === 'coffee_bar',
    hasDuctCutout: unitType === 'hood_unit',
    drawerCount: unitSpec.drawerCount || 3,
  });

  const parts = (built.parts || []).map((p, idx) => ({
    ...p,
    id: `${unitId}_p_${idx + 1}`,
    name: `${unitTitle} — ${p.name}`,
    parentUnitId: unitId,
    parentUnitTitle: unitTitle,
    parentUnitType: unitType,
    isDoor: Boolean(p.isDoor),
    role: p.role || (p.isDoor ? 'door' : 'carcass'),
    features: p.features || {
      hasCNC: Boolean(p.isCnc || (p.holes && p.holes.length > 0) || (p.grooves && p.grooves.length > 0)),
      cncType: unitType === 'hood_unit' && p.hasDuctCutout
        ? 'duct_cutout'
        : unitType === 'coffee_bar' && p.hasLightLiner
          ? 'led_groove'
          : p.isCnc
            ? 'door_design'
            : 'nesting_drill',
      pvcEdgesCount: Array.isArray(p.edges) ? p.edges.length : 1,
      hasHingeDrill: Boolean(p.isDoor),
    },
    source: unitSpec.source || 'dxf',
  }));

  return {
    parts,
    hardwareList: built.hardwareList || [],
    accessoriesList: built.accessoriesList || [],
    productionSummary: built.productionSummary || [],
    blumReport: built.blumReport || [],
  };
}
