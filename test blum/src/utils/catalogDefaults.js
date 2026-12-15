/**
 * کاتالوگ‌های پیش‌فرض کارگاه (Default Workshop Catalogs)
 *
 * چهار کاتالوگ اصلی که همه از رابط کاربری قابل ویرایش‌اند و در store ذخیره می‌شوند:
 *   ۱. متریال‌ها (ورق‌ها)  ۲. نوار PVC (کیل)  ۳. یراق‌آلات  ۴. پرداخت/رنگ
 * به‌علاوه قالب‌های ایستگاه تولید (Station Templates) برای موتور روند تولید.
 *
 * ساختار داده‌ها عمداً فلت و دیتابیس‌آماده است تا بعداً پل کاردو (Postgres) مستقیم
 * بتواند همین شکل‌ها را بگیرد.
 */

import { MATERIALS_CATALOG } from './materialsConfig.js';

/* ────────────────────────────── متریال‌ها ────────────────────────────── */

/**
 * از MATERIALS_CATALOG فعلی شروع می‌کنیم و فیلدهای قیمت و استوک اضافه می‌شود.
 * pricePerSqm به تومان؛ stockCount = تعداد ورق سالم موجود در انبار (null = بدون محدودیت)
 */
export function buildDefaultMaterials() {
  return Object.values(MATERIALS_CATALOG).map((m) => ({
    id: m.id,
    label: m.label,
    thickness: m.thickness,
    sheetWidth: m.sheetWidth,
    sheetHeight: m.sheetHeight,
    kerf: m.kerf,
    trim: m.trim,
    defaultAllowRotation: m.defaultAllowRotation,
    color: m.color,
    badgeColor: m.badgeColor,
    pricePerSqm: m.thickness >= 18 ? 3900000 : m.thickness <= 4 ? 900000 : 3500000,
    stockCount: null,
    active: true,
  }));
}

/* ────────────────────────────── نوار PVC ────────────────────────────── */

/**
 * نوارهای PVC و ملامین و سه‌میل کارگاه.
 * کدها هم‌سبک نرم‌افزارهای کارگاهی: W = سفید، SH = شیشه‌ای، F = فیروزه‌ای ...
 * thickness بر حسب میلی‌متر، pricePerMeter تومان
 */
export const DEFAULT_BANDS = [
  { id: 'pvc_w1', code: 'W1', label: 'PVC سفید ۱ میل', thickness: 1, pricePerMeter: 16000, color: '#f8fafc', active: true },
  { id: 'pvc_w2', code: 'W2', label: 'PVC سفید ۲ میل', thickness: 2, pricePerMeter: 28000, color: '#f1f5f9', active: true },
  { id: 'pvc_sh1', code: 'SH1', label: 'PVC شیشه‌ای ۱ میل', thickness: 1, pricePerMeter: 17500, color: '#7dd3fc', active: true },
  { id: 'pvc_f1', code: 'F1', label: 'PVC فیروزه‌ای ۱ میل', thickness: 1, pricePerMeter: 17500, color: '#2dd4bf', active: true },
  { id: 'pvc_oak', code: 'OK1', label: 'PVC بلوط ۱ میل', thickness: 1, pricePerMeter: 21000, color: '#b45309', active: true },
  { id: 'mel_w', code: 'MEL', label: 'سه‌میل ملامین سفید', thickness: 3, pricePerMeter: 9000, color: '#e2e8f0', active: true },
];

/* ────────────────────────────── یراق‌آلات ────────────────────────────── */

/**
 * یراق‌های پرکاربرد با قیمت واحد تومان.
 * autoRule: قاعده محاسبه خودکار تعداد در هر قطعه/یونیت:
 *   { type: 'per_hinge_height', step: 900 }  → هر ۹۰۰mm ارتفاع یک لولا (تا سقف ۵)
 *   { type: 'per_part' } | { type: 'manual' } | { type: 'per_drawer' } ...
 */
export const DEFAULT_HARDWARE = [
  { id: 'hw_hinge', code: '71B3550', label: 'لولای ساده بلوم آرام‌بند (روبند کامل / 0mm)', unit: 'عدد', price: 48000, autoRule: { type: 'per_hinge_height', step: 900 }, active: true },
  { id: 'hw_hinge_half', code: '71B3650', label: 'لولای نیم‌خم بلوم آرام‌بند (نیم‌روبند / 9.5mm)', unit: 'عدد', price: 52000, autoRule: { type: 'per_hinge_height', step: 900 }, active: true },
  { id: 'hw_hinge_inset', code: '71B3750', label: 'لولای تمام‌خم بلوم آرام‌بند (توکار / 18mm)', unit: 'عدد', price: 56000, autoRule: { type: 'per_hinge_height', step: 900 }, active: true },
  { id: 'hw_hinge_165', code: 'HL-165', label: 'لولا زاویه ۱۶۵° بلوم (مخصوص کنج)', unit: 'عدد', price: 145000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_slide', code: 'SL-BL', label: 'ریل مخفی/تاندم کشو بلوم (Soft Close)', unit: 'جفت', price: 270000, autoRule: { type: 'per_drawer' }, active: true },
  { id: 'hw_handle', code: 'HD', label: 'دستگیره شاخه‌ای / مخفی', unit: 'عدد', price: 65000, autoRule: { type: 'per_front' }, active: true },
  { id: 'hw_leg', code: 'LG', label: 'پایه رگلاژی کابینت ۱۰ سانتی + بست پاخور', unit: 'عدد', price: 20000, autoRule: { type: 'per_legs_width' }, active: true },
  { id: 'hw_jack', code: 'AV-HF', label: 'جک بالابر دو لنگه اونتوس HF بلوم', unit: 'جفت', price: 1750000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_jack_hks', code: 'AV-HKS', label: 'جک اونتوس HK-S / HK-top (بالای یخچال و هود)', unit: 'جفت', price: 980000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_shelfpin', code: 'SP', label: 'پین نگهدارنده طبقه فلزی', unit: 'عدد', price: 3000, autoRule: { type: 'per_shelf' }, active: true },
  { id: 'hw_push', code: 'PT', label: 'مگنت پوش‌اپن بلوم (TIP-ON)', unit: 'عدد', price: 65000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_led_liner', code: 'LED-P', label: 'پروفیل آلومینیوم لاینر نوری LED توکار + ریسه', unit: 'متر', price: 185000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_led_driver', code: 'LED-DR', label: 'ترانس ۱۲ ولت و کلید تاچ سنسور لاینر', unit: 'عدد', price: 320000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_supermarket_basket', code: 'BKT-SM', label: 'سبد سوپرمارکت قدی ۵ طبقه آرام‌بند', unit: 'ست', price: 4800000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_drainer_rack', code: 'DRN-ST', label: 'سبد آبچکان استیل دوطبقه با سینی استیل', unit: 'ست', price: 1350000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_corner_magic', code: 'CRN-MG', label: 'سبد مجیک‌کرنر چرخان کنج کابینت', unit: 'ست', price: 5200000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_hanging_bracket', code: 'HNG-BR', label: 'یراق آویز مخفی کابینت دیواری + ریل گالوانیزه', unit: 'جفت', price: 75000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_minifix', code: 'MNF', label: 'بست الیت (مینی‌فیکس) و دوبل چوبی مونتاژ', unit: 'عدد', price: 8500, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_hood_duct', code: 'DCT-150', label: 'لوله خرطومی و تبدیل دودکش هود ۱۵۰mm', unit: 'ست', price: 240000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_countertop_join', code: 'GL-SIL', label: 'چسب سیلیکون ضدآب و پیچ مونتاژ صفحه تاپس', unit: 'ست', price: 95000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_gola_profile', code: 'GL-ALU', label: 'پروفیل آلومینیومی گولا L/C', unit: 'متر', price: 295000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_alu_frame', code: 'AL-FRM', label: 'فریم آلومینیومی ویترین', unit: 'متر', price: 420000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_glass_hinge', code: 'HL-GLS', label: 'لولای فریم آلومینیوم/شیشه بلوم', unit: 'عدد', price: 185000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_under_led', code: 'LED-UC', label: 'لاینر LED زیرکابینتی / پاخور + سنسور', unit: 'متر', price: 240000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_exposed_leg', code: 'LG-DEC', label: 'پایه دکوراتیو فلزی / چوبی نمایان', unit: 'عدد', price: 145000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_pocket_slide', code: 'PKT-SL', label: 'مکانیزم ریل درب جیب‌رو مخفی (کافی‌بار)', unit: 'جفت', price: 3200000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_tambour_track', code: 'TMB-TR', label: 'ریل و مجموعه کرکره رولی (Tambour)', unit: 'ست', price: 2400000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_cable_grommet', code: 'CBL-60', label: 'داکت و درپوش عبور کابل ۶۰ میل آلومینیومی', unit: 'عدد', price: 95000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_power_box', code: 'PWR-CNC', label: 'پریز رومیزی توکار CNC (پاپ‌آپ برق و شبکه)', unit: 'عدد', price: 1850000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_table_bracket', code: 'TBL-BR', label: 'صفحه اتصال و گونیا فلزی پایه میز', unit: 'عدد', price: 78000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_footrest_rail', code: 'FTR-ST', label: 'لوله و بست زیرپایی استیل میز بار', unit: 'ست', price: 680000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_sliding_track', code: 'SLD-TR', label: 'ست ریل آلومینیومی بالا و پایین و غلطک آرام‌بند کمد ریلی', unit: 'ست', price: 2650000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_hanging_rail', code: 'HNG-RL', label: 'لوله رگال آلومینیومی لباس + پایه بغل', unit: 'عدد', price: 210000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_coat_hook', code: 'CHT-HK', label: 'رخت‌آویز و قلاب لباس فلزی جاکفشی', unit: 'عدد', price: 55000, autoRule: { type: 'manual' }, active: true },
  { id: 'hw_carved_capital', code: 'CP-CL', label: 'سرستون منبت کلاسیک CNC (پتینه طلایی)', unit: 'عدد', price: 320000, autoRule: { type: 'manual' }, active: true },
];

/* ────────────────────────────── پرداخت/رنگ ────────────────────────────── */

/**
 * انواع پرداخت سطح قطعه. هر پرداخت مشخص می‌کند مسیر پیش‌فرض تولید چه است
 * (routeStations = کلیدهای ایستگاه به ترتیب).
 */
export const DEFAULT_FINISHES = [
  {
    id: 'finish_melamine',
    label: 'ملامین/رویه دکوری (بدون رنگ)',
    pricePerSqm: 0,
    routeStations: ['cut', 'banding', 'cnc', 'assembly'],
    color: '#e2e8f0',
    active: true,
  },
  {
    id: 'finish_highgloss',
    label: 'هایگلاس (پرایمر + رنگ براق)',
    pricePerSqm: 950000,
    routeStations: ['cut', 'banding', 'sanding', 'primer', 'paint', 'assembly'],
    color: '#f5d0fe',
    active: true,
  },
  {
    id: 'finish_supermatte',
    label: 'سوپرمات (پرایمر + رنگ مات)',
    pricePerSqm: 850000,
    routeStations: ['cut', 'banding', 'sanding', 'primer', 'paint', 'assembly'],
    color: '#a5b4fc',
    active: true,
  },
  {
    id: 'finish_veneer_press',
    label: 'روکش طبیعی چوب + پرس روکش (بلوط/گردو/راش)',
    pricePerSqm: 1150000,
    routeStations: ['cut', 'veneer_press', 'banding', 'cnc', 'sanding', 'primer', 'paint', 'assembly'],
    color: '#b45309',
    active: true,
  },
  {
    id: 'finish_vacuum',
    label: 'وکیوم / ممبران (چسب + پرس وکیوم)',
    pricePerSqm: 780000,
    routeStations: ['cut', 'cnc', 'sanding', 'glue', 'vacuum', 'assembly'],
    color: '#6366f1',
    active: true,
  },
  {
    id: 'finish_polyurethane',
    label: 'رنگ پلی‌اورتان (سنباده + آستر + رنگ نهایی)',
    pricePerSqm: 1050000,
    routeStations: ['cut', 'cnc', 'sanding', 'primer', 'paint', 'assembly'],
    color: '#d97706',
    active: true,
  },
  {
    id: 'finish_veneer',
    label: 'روکش وکیوم چوب (بلوط/گردو/راش)',
    pricePerSqm: 780000,
    routeStations: ['cut', 'veneer_press', 'sanding', 'glue', 'vacuum', 'cnc', 'assembly'],
    color: '#d97706',
    active: true,
  },
  {
    id: 'finish_raw',
    label: 'خام (بدون پرداخت)',
    pricePerSqm: 0,
    routeStations: ['cut', 'banding', 'cnc', 'assembly'],
    color: '#94a3b8',
    active: true,
  },
];

/* ────────────────────── قالب ایستگاه‌های تولید (Routing) ────────────────────── */

/**
 * ایستگاه‌های استاندارد کارگاه — کلیدها باید با workflowGenerator موجود هم‌خوان باشند
 * (STATION_COLORS را بازاستفاده می‌کنیم).
 */
export const DEFAULT_STATIONS = [
  { id: 'cut', label: 'برش (پانل‌بر)', color: '#64748b', note: 'برش طبق نقشه نستینگ + لیبل‌گذاری قطعات', active: true },
  { id: 'veneer_press', label: 'پرس روکش', color: '#b45309', note: 'چسب‌زنی و پرس روکش چوب طبیعی تحت حرارت و فشار', active: true },
  { id: 'banding', label: 'نوار PVC / کیل', color: '#0284c7', note: 'چسباندن نوار طبق ضلع‌های مشخص‌شده کارت قطعه', active: true },
  { id: 'cnc', label: 'سی‌ان‌سی (روتاری/دریل/شیار)', color: '#7c3aed', note: 'سوراخ‌ها و شیارها طبق کارت قطعه — عمق و ابزار در برگه CNC', active: true },
  { id: 'sanding', label: 'سندینگ', color: '#db2777', note: 'سنباده زبر سپس نرم، آماده‌سازی سطح برای پرایمر', active: true },
  { id: 'glue', label: 'چسب وکیوم', color: '#818cf8', note: 'پاشش چسب وکیوم پایه آب پیش از پرس ممبران', active: true },
  { id: 'primer', label: 'پرایمر / سیلر و کیلر', color: '#6366f1', note: 'سیلر + کیلر، بین هر پوشش سنباده نرم', active: true },
  { id: 'paint', label: 'رنگ نهایی', color: '#d97706', note: 'رنگ پایه در کابین رنگ یا اسپری — کنترل ضخامت پوشش', active: true },
  { id: 'vacuum', label: 'پرس وکیوم / ممبران', color: '#4f46e5', note: 'پرس ممبران تحت حرارت و فشار منفی', active: true },
  { id: 'glass', label: 'شیشه و آلومینیوم', color: '#0ea5e9', note: 'برش شیشه سکوریت و جاگذاری داخل فریم آلومینیوم یا فاق شیشه‌خور', active: true },
  { id: 'assembly', label: 'مونتاژ / بسته‌بندی', color: '#16a34a', note: 'مونتاژ یونیت و نصب یراق طبق لیست یراق', active: true },
];

/* ────────────────────── قالب‌های یونیت فرمول‌محور ────────────────────── */

/**
 * قالب‌های یونیت آماده (مثل کمد دوبل/جالباسی/باکس). هر قالب یک تابع قطعه‌ساز دارد
 * که (config) → لیست قطعات برمی‌گرداند. config شامل W/H/D/t و فرانت است.
 * اینجا فقط متادیتا؛ پیاده‌سازی توابع در unitTemplateEngine.js.
 */
export const DEFAULT_UNIT_TEMPLATES = [
  // ۱. کافی‌بارها و یونیت‌های چندزونه (Multi-Zone)
  { id: 'ut_coffee_bar_arched', label: 'کافی‌بار آرک‌دار شیشه‌خور مشکی و بلوط (Inset)', category: 'special', unitType: 'coffee_bar_arched', defaultW: 1200, defaultH: 2150, defaultD: 500, frontType: 'glass', active: true },
  { id: 'ut_coffee_bar_modern', label: 'کافی‌بار مدرن لاینردار', category: 'special', unitType: 'coffee_bar', defaultW: 1200, defaultH: 2150, defaultD: 560, frontType: 'coffee_bar', active: true },
  { id: 'ut_coffee_bar_classic', label: 'کافی‌بار کلاسیک ویترین‌دار', category: 'special', unitType: 'coffee_bar', defaultW: 1000, defaultH: 2150, defaultD: 560, frontType: 'coffee_bar', active: true },

  // ۲. تجهیزات آشپزخانه: یخچال و هود
  { id: 'ut_fridge_side', label: 'باکس یخچال ساید‌بای‌ساید', category: 'special', unitType: 'fridge_box', defaultW: 1000, defaultH: 2150, defaultD: 650, frontType: 'door_double', active: true },
  { id: 'ut_fridge_single', label: 'باکس یخچال تک / دوقلو', category: 'special', unitType: 'fridge_box', defaultW: 750, defaultH: 2150, defaultD: 620, frontType: 'door_double', active: true },
  { id: 'ut_hood_hidden', label: 'یونیت هود مخفی توکار', category: 'wall', unitType: 'hood_unit', defaultW: 900, defaultH: 720, defaultD: 340, frontType: 'door_double', active: true },
  { id: 'ut_hood_chimney', label: 'کاور دودکش هود شومینه‌ای', category: 'wall', unitType: 'hood_unit', defaultW: 600, defaultH: 720, defaultD: 340, frontType: 'door_single', active: true },

  // ۳. جزیره و کانتر بار
  { id: 'ut_island_waterfall', label: 'جزیره آبشاری + پیشخوان صندلی', category: 'island', unitType: 'island', defaultW: 1800, defaultH: 900, defaultD: 950, frontType: 'drawers', active: true },
  { id: 'ut_island_standard', label: 'جزیره دوطرفه کارگاهی', category: 'island', unitType: 'island', defaultW: 1600, defaultH: 900, defaultD: 900, frontType: 'door_double', active: true },
  { id: 'ut_peninsula_bar', label: 'شبه‌جزیره / کانتر بار', category: 'island', unitType: 'island', defaultW: 1400, defaultH: 900, defaultD: 750, frontType: 'door_double', active: true },

  // ۴. یونیت‌های قدی (Tall)
  { id: 'ut_tall_oven', label: 'کمد قدی فر و مایکروویو', category: 'tall', unitType: 'tall_oven', defaultW: 600, defaultH: 2150, defaultD: 580, frontType: 'door_double', active: true },
  { id: 'ut_tall_pantry', label: 'کمد سوپرمارکت / پنتری قدی', category: 'tall', unitType: 'tall_pantry', defaultW: 600, defaultH: 2150, defaultD: 580, frontType: 'door_single', active: true },
  { id: 'ut_tall_wardrobe', label: 'کمد قدی (جالباسی)', category: 'tall', unitType: 'tall_wardrobe', defaultW: 1000, defaultH: 2150, defaultD: 580, frontType: 'door_double', active: true },
  { id: 'ut_patrin', label: 'پاترین لباس باریک', category: 'tall', unitType: 'patrin', defaultW: 600, defaultH: 2150, defaultD: 580, frontType: 'patrin', active: true },

  // ۵. یونیت‌های زمینی (Base)
  { id: 'ut_base_standard', label: 'یونیت زمینی دو درب', category: 'base', unitType: 'base_standard', defaultW: 800, defaultH: 850, defaultD: 560, frontType: 'door_double', active: true },
  { id: 'ut_base_drawers', label: 'یونیت زمینی کشودار (۳ کشو)', category: 'base', unitType: 'base_drawers', defaultW: 600, defaultH: 850, defaultD: 560, frontType: 'drawers', active: true },
  { id: 'ut_base_combo', label: 'زمینی ترکیبی کشو و درب', category: 'base', unitType: 'base_combo', defaultW: 600, defaultH: 850, defaultD: 560, frontType: 'combo', active: true },
  { id: 'ut_base_sink', label: 'یونیت زیرسینک ضدآب PVC', category: 'base', unitType: 'base_sink', defaultW: 900, defaultH: 850, defaultD: 560, frontType: 'sink', active: true },
  { id: 'ut_corner_base', label: 'یونیت کنج زمینی L شکل', category: 'base', unitType: 'corner_base', defaultW: 950, defaultH: 850, defaultD: 560, frontType: 'door_single', active: true },
  { id: 'ut_basket', label: 'باکس سبدی ادویه / سوپری', category: 'base', unitType: 'basket', defaultW: 450, defaultH: 850, defaultD: 560, frontType: 'basket', active: true },
  { id: 'ut_base_gola', label: 'زمینی بدون دستگیره گولا L/C', category: 'base', unitType: 'base_gola', defaultW: 800, defaultH: 850, defaultD: 560, frontType: 'door_double', active: true },

  // ۶. یونیت‌های دیواری (Wall)
  { id: 'ut_wall_standard', label: 'هوایی دو درب استاندارد', category: 'wall', unitType: 'wall_standard', defaultW: 800, defaultH: 720, defaultD: 340, frontType: 'door_double', active: true },
  { id: 'ut_wall_lift', label: 'هوایی جک اونتوس HF', category: 'wall', unitType: 'wall_lift', defaultW: 900, defaultH: 720, defaultD: 340, frontType: 'door_single', active: true },
  { id: 'ut_wall_drainer', label: 'هوایی آبچکان استیل', category: 'wall', unitType: 'wall_drainer', defaultW: 800, defaultH: 720, defaultD: 340, frontType: 'door_double', active: true },
  { id: 'ut_wall_glass', label: 'هوایی ویترین شیشه‌خور', category: 'wall', unitType: 'wall_glass', defaultW: 800, defaultH: 720, defaultD: 340, frontType: 'door_double', active: true },
  { id: 'ut_wall_twotier', label: 'هوایی دوطبقه پله‌ای + LED', category: 'wall', unitType: 'wall_twotier', defaultW: 900, defaultH: 950, defaultD: 560, frontType: 'door_double', active: true },
  { id: 'ut_wall_curved_corner', label: 'هوایی کنج قوس‌دار + شلف نوری', category: 'wall', unitType: 'wall_curved_corner', defaultW: 650, defaultH: 1350, defaultD: 360, frontType: 'door_single', active: true },
  { id: 'ut_wall_alu_glass', label: 'ویترین فریم آلومینیوم شیشه دودی', category: 'wall', unitType: 'wall_alu_glass', defaultW: 800, defaultH: 720, defaultD: 340, frontType: 'glass', active: true },

  // ۷. میز کار، تحریر و مدیریت (Desks)
  { id: 'ut_desk_office', label: 'میز کار و تحریر کشودار (عبور کابل ۶۰ میل)', category: 'desk', unitType: 'desk_office', defaultW: 1400, defaultH: 750, defaultD: 650, frontType: 'drawers', active: true },
  { id: 'ut_desk_executive', label: 'میز مدیریت لاکچری با ال جانبی و پریز رومیزی CNC', category: 'desk', unitType: 'desk_executive', defaultW: 2000, defaultH: 760, defaultD: 850, frontType: 'combo', active: true },
  { id: 'ut_desk_l_shaped', label: 'میز کار کنج ال-شکل (L-Desk) + فایل کشو', category: 'desk', unitType: 'desk_l_shaped', defaultW: 1600, defaultH: 750, defaultD: 1400, frontType: 'drawers', active: true },

  // ۸. میز ناهارخوری، جلسه، بار و جلو مبلی (Tables)
  { id: 'ut_table_dining', label: 'میز ناهارخوری صفحه دوبل ۳۶ میل', category: 'table', unitType: 'table_dining', defaultW: 1800, defaultH: 750, defaultD: 950, frontType: 'none', active: true },
  { id: 'ut_table_meeting', label: 'میز کنفرانس و جلسه با باکس برق مرکزی CNC', category: 'table', unitType: 'table_meeting', defaultW: 2800, defaultH: 750, defaultD: 1150, frontType: 'none', active: true },
  { id: 'ut_table_bar', label: 'میز بار و کافه پایه آبشاری + زیرپایی', category: 'table', unitType: 'table_bar', defaultW: 1500, defaultH: 1050, defaultD: 650, frontType: 'none', active: true },
  { id: 'ut_table_coffee', label: 'میز جلو مبلی مدرن با کشو مخفی پوش‌اپن', category: 'table', unitType: 'table_coffee', defaultW: 1100, defaultH: 420, defaultD: 650, frontType: 'drawers', active: true },

  // ۹. میز TV، تی‌وی‌وال، کنسول، روشویی، جاکفشی و کانتر تجاری
  { id: 'ut_tv_console', label: 'میز تلویزیون (TV Console) مدرن با برش کابل', category: 'tv_console', unitType: 'tv_console', defaultW: 1800, defaultH: 440, defaultD: 420, frontType: 'drawers', active: true },
  { id: 'ut_tv_wall', label: 'تی‌وی‌وال کامل (کنسول + ترمووال + نور LED + باکس بالا)', category: 'tv_console', unitType: 'tv_wall', defaultW: 2800, defaultH: 2400, defaultD: 420, frontType: 'drawers', active: true },
  { id: 'ut_console_vanity', label: 'کنسول و میز آرایش با جداکننده کشو + آینه نوری', category: 'tv_console', unitType: 'console_vanity', defaultW: 1200, defaultH: 820, defaultD: 450, frontType: 'drawers', active: true },
  { id: 'ut_bathroom_vanity', label: 'کابینت روشویی ضدآب PVC (برش لگن + کشو U سیفون)', category: 'vanity_entry', unitType: 'bathroom_vanity', defaultW: 900, defaultH: 600, defaultD: 500, frontType: 'drawers', active: true },
  { id: 'ut_shoe_cabinet', label: 'جاکفشی و رخت‌کن ورودی با طبقات شیب‌دار و شیار تهویه', category: 'vanity_entry', unitType: 'shoe_cabinet', defaultW: 1100, defaultH: 1850, defaultD: 380, frontType: 'door_double', active: true },
  { id: 'ut_reception_counter', label: 'کانتر پذیرش و کافه دوطبقه با نمای کرکره‌ای و نور پاخور', category: 'commercial', unitType: 'reception_counter', defaultW: 2000, defaultH: 1150, defaultD: 800, frontType: 'drawers', active: true },

  // ۱۰. کمد ریلی و جزیره ال-شکل
  { id: 'ut_wardrobe_sliding', label: 'کمد دیواری درب ریلی + برج ۴ کشو و طبقه چمدان', category: 'tall', unitType: 'wardrobe_sliding', defaultW: 2000, defaultH: 2400, defaultD: 640, frontType: 'sliding', active: true },
  { id: 'ut_island_l_shape', label: 'جزیره آشپزخانه ال-شکل (L-Island) + پیشخوان صندلی', category: 'island', unitType: 'island_l_shape', defaultW: 2400, defaultH: 900, defaultD: 1350, frontType: 'drawers', active: true },
];

/** مقدار کاتالوگ پیش‌فرض کامل — برای seed اولیه store */
export function buildDefaultCatalogs() {
  return {
    materials: buildDefaultMaterials(),
    bands: DEFAULT_BANDS,
    hardware: DEFAULT_HARDWARE,
    finishes: DEFAULT_FINISHES,
    stations: DEFAULT_STATIONS,
    unitTemplates: DEFAULT_UNIT_TEMPLATES,
  };
}
