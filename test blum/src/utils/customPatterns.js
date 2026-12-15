/**
 * طرح سفارشی درب (Custom Door Pattern Builder)
 *
 * کاربر در رابط، المان‌ها را ترکیب می‌کند و طرح ذخیره می‌شود.
 * المان‌ها با **مختصات نسبی (0..1)** ذخیره می‌شوند تا با هر ابعاد دری مقیاس بخورند
 * و هنگام ساخت، به میلی‌متر واقعی کامپایل شوند.
 *
 * خروجی کامپایلر با قرارداد ریجستری doorPatterns یکسان است:
 *   { ops: [line|poly|arc|circle], groove: {width, depth} }
 * یعنی طرح سفارشی خودکار در ۳D، DXF، کارت قطعه، نستینگ، نقشه تولید و قیمت می‌آید.
 */

/* ────────── انواع المان قابل افزودن ────────── */

export const ELEMENT_TYPES = {
  hline: {
    key: 'hline',
    label: 'خط افقی',
    icon: '═',
    defaults: { pos: 0.5, inset: 0.05 },
    fields: [
      { key: 'pos', label: 'موقعیت عمودی (۰=پایین، ۱=بالا)', min: 0, max: 1, step: 0.05 },
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
    ],
  },
  vline: {
    key: 'vline',
    label: 'خط عمودی',
    icon: '║',
    defaults: { pos: 0.5, inset: 0.05 },
    fields: [
      { key: 'pos', label: 'موقعیت افقی (۰=چپ، ۱=راست)', min: 0, max: 1, step: 0.05 },
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
    ],
  },
  hlines: {
    key: 'hlines',
    label: 'ردیف خطوط افقی',
    icon: '≣',
    defaults: { count: 5, inset: 0.06 },
    fields: [
      { key: 'count', label: 'تعداد خط', min: 2, max: 12, step: 1 },
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
    ],
  },
  rect: {
    key: 'rect',
    label: 'کادر مستطیل',
    icon: '▭',
    defaults: { inset: 0.1, doubleGap: 0.0 },
    fields: [
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
      { key: 'doubleGap', label: 'کادر دوبل (۰=تک)', min: 0, max: 0.1, step: 0.01 },
    ],
  },
  grid: {
    key: 'grid',
    label: 'شبکه شطرنجی',
    icon: '⊞',
    defaults: { cols: 3, rows: 4, inset: 0.08 },
    fields: [
      { key: 'cols', label: 'تعداد ستون', min: 1, max: 8, step: 1 },
      { key: 'rows', label: 'تعداد ردیف', min: 1, max: 10, step: 1 },
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
    ],
  },
  wave: {
    key: 'wave',
    label: 'ردیف موج سینوسی',
    icon: '∿',
    defaults: { rows: 4, amplitude: 0.03, waves: 3, inset: 0.06 },
    fields: [
      { key: 'rows', label: 'تعداد ردیف', min: 1, max: 10, step: 1 },
      { key: 'amplitude', label: 'دامنه (نسبت عرض)', min: 0.005, max: 0.08, step: 0.005 },
      { key: 'waves', label: 'تعداد موج', min: 1, max: 8, step: 1 },
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
    ],
  },
  drills: {
    key: 'drills',
    label: 'شبکه سوراخ (دریل)',
    icon: '⣿',
    defaults: { cols: 5, rows: 7, diameter: 8, inset: 0.08 },
    fields: [
      { key: 'cols', label: 'تعداد ستون', min: 1, max: 12, step: 1 },
      { key: 'rows', label: 'تعداد ردیف', min: 1, max: 16, step: 1 },
      { key: 'diameter', label: 'قطر سوراخ (mm)', min: 3, max: 20, step: 1 },
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
    ],
  },
  arch: {
    key: 'arch',
    label: 'قوس (نیم‌دایره)',
    icon: '⌒',
    defaults: { inset: 0.1, rise: 0.18 },
    fields: [
      { key: 'inset', label: 'فاصله از لبه', min: 0, max: 0.3, step: 0.01 },
      { key: 'rise', label: 'ارتفاع قوس', min: 0.05, max: 0.4, step: 0.01 },
    ],
  },
};

export const ELEMENT_LIST = Object.values(ELEMENT_TYPES);

/** یک المان جدید با پیش‌فرض‌های نوعش */
export function createElement(type) {
  const def = ELEMENT_TYPES[type];
  if (!def) throw new Error(`نوع المان «${type}» ناشناخته است`);
  return {
    id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    ...def.defaults,
  };
}

/** پیش‌فرض‌های پارامترهای گلوبال طرح سفارشی */
export const DEFAULT_CUSTOM_GLOBALS = {
  grooveWidth: 6,
  grooveDepth: 4,
};

/**
 * کامپایل المان‌های نسبی به عملیات میلی‌متری
 *
 * @param {object} pattern  { id, name, elements[], grooveWidth, grooveDepth }
 * @param {number} W        عرض درب (mm)
 * @param {number} H        ارتفاع درب (mm)
 * @returns {{ops: Array, groove: {width:number, depth:number}}}
 */
export function compileCustomPattern(pattern, W, H) {
  const ops = [];
  const els = pattern?.elements || [];
  const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

  els.forEach((el) => {
    const insetX = clamp01(el.inset ?? 0.05) * W;
    const insetY = clamp01(el.inset ?? 0.05) * H;
    const left = insetX;
    const right = W - insetX;
    const bottom = insetY;
    const top = H - insetY;

    switch (el.type) {
      case 'hline': {
        const y = clamp01(el.pos) * H;
        ops.push({ type: 'line', x1: left, y1: y, x2: right, y2: y });
        break;
      }
      case 'vline': {
        const x = clamp01(el.pos) * W;
        ops.push({ type: 'line', x1: x, y1: bottom, x2: x, y2: top });
        break;
      }
      case 'hlines': {
        const count = Math.max(2, Math.round(el.count || 5));
        for (let i = 0; i < count; i++) {
          const y = bottom + ((top - bottom) * i) / (count - 1);
          ops.push({ type: 'line', x1: left, y1: y, x2: right, y2: y });
        }
        break;
      }
      case 'rect': {
        const ring = (ix, iy) => {
          const x = ix, y = iy, w = W - 2 * ix, h = H - 2 * iy;
          if (w <= 5 || h <= 5) return;
          ops.push(
            { type: 'line', x1: x, y1: y, x2: x + w, y2: y },
            { type: 'line', x1: x + w, y1: y, x2: x + w, y2: y + h },
            { type: 'line', x1: x + w, y1: y + h, x2: x, y2: y + h },
            { type: 'line', x1: x, y1: y + h, x2: x, y2: y }
          );
        };
        ring(insetX, insetY);
        const gap = clamp01(el.doubleGap ?? 0);
        if (gap > 0.001) {
          ring(insetX + gap * W, insetY + gap * H);
        }
        break;
      }
      case 'grid': {
        const cols = Math.max(1, Math.round(el.cols || 3));
        const rows = Math.max(1, Math.round(el.rows || 4));
        for (let c = 1; c < cols; c++) {
          const x = left + ((right - left) * c) / cols;
          ops.push({ type: 'line', x1: x, y1: bottom, x2: x, y2: top });
        }
        for (let r = 1; r < rows; r++) {
          const y = bottom + ((top - bottom) * r) / rows;
          ops.push({ type: 'line', x1: left, y1: y, x2: right, y2: y });
        }
        break;
      }
      case 'wave': {
        const rows = Math.max(1, Math.round(el.rows || 4));
        const amp = (el.amplitude ?? 0.03) * H;
        const waves = Math.max(1, el.waves || 3);
        const usable = top - bottom;
        const stepX = Math.max(4, W / 120);
        for (let r = 0; r < rows; r++) {
          const baseY = rows === 1 ? (bottom + top) / 2 : bottom + (usable * r) / (rows - 1);
          const pts = [];
          for (let x = left; x <= right; x += stepX) {
            pts.push({ x, y: baseY + amp * Math.sin((2 * Math.PI * waves * (x - left)) / (right - left)) });
          }
          ops.push({ type: 'poly', points: pts });
        }
        break;
      }
      case 'drills': {
        const cols = Math.max(1, Math.round(el.cols || 5));
        const rows = Math.max(1, Math.round(el.rows || 7));
        const d = Math.max(3, el.diameter || 8);
        const spanX = right - left;
        const spanY = top - bottom;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            ops.push({
              type: 'circle',
              drill: true,
              cx: left + (cols === 1 ? spanX / 2 : (spanX * c) / (cols - 1)),
              cy: bottom + (rows === 1 ? spanY / 2 : (spanY * r) / (rows - 1)),
              r: d / 2,
            });
          }
        }
        break;
      }
      case 'arch': {
        const rise = (el.rise ?? 0.18) * H;
        const x1 = insetX, x2 = W - insetX;
        const y = bottom;
        // قوس نیم‌دایره‌ای با شعاع = نصف عرض مفید، ارتفاع محدود به rise
        const r = Math.min((x2 - x1) / 2, rise);
        const cx = W / 2;
        ops.push(
          { type: 'line', x1: x1, y1: y, x2: cx - r, y2: y },
          { type: 'line', x1: cx + r, y1: y, x2: x2, y2: y },
          { type: 'arc', cx, cy: y, r, start: 0, end: 180 }
        );
        break;
      }
      default:
        break;
    }
  });

  return {
    ops,
    groove: {
      width: pattern?.grooveWidth ?? DEFAULT_CUSTOM_GLOBALS.grooveWidth,
      depth: pattern?.grooveDepth ?? DEFAULT_CUSTOM_GLOBALS.grooveDepth,
    },
  };
}

/** شناسه طرح سفارشی همیشه با این پیشوند — تشخیص از طرح‌های داخلی */
export const CUSTOM_PREFIX = 'custom_';

/**
 * تبدیل طرح سفارشی به entry کامل ریجستری doorPatterns
 * (پس از این، همه مصرف‌کننده‌ها بدون تغییر جواب می‌دهند)
 */
export function toRegistryPattern(custom) {
  const depth = custom.grooveDepth ?? DEFAULT_CUSTOM_GLOBALS.grooveDepth;
  return {
    id: `${CUSTOM_PREFIX}${custom.id}`,
    label: `سفارشی: ${custom.name}`,
    category: 'custom',
    phase: 4,
    priceMultiplier: 1 + (custom.elements?.length || 0) * 0.02,
    isCustom: true,
    render3d: { kind: 'grooves' },
    params: [],
    build2d: (W, H) => compileCustomPattern(custom, W, H),
    grooveDepthHint: depth,
  };
}

/** اعتبارسنجی طرح قبل از ذخیره */
export function validateCustomPattern(custom) {
  const errors = [];
  if (!custom?.name || !String(custom.name).trim()) errors.push('نام طرح لازم است');
  if (!Array.isArray(custom?.elements) || custom.elements.length === 0) {
    errors.push('حداقل یک المان اضافه کنید');
  }
  (custom?.elements || []).forEach((el, i) => {
    if (!ELEMENT_TYPES[el.type]) errors.push(`المان ${i + 1}: نوع نامعتبر`);
  });
  return { ok: errors.length === 0, errors };
}

/** ساخت یک طرح آماده نمونه (برای شروع سریع) */
export function buildStarterCustom() {
  return {
    id: `p${Date.now().toString(36)}`,
    name: 'طرح ترکیبی نمونه',
    grooveWidth: 6,
    grooveDepth: 4,
    elements: [
      { ...createElement('rect'), inset: 0.08, doubleGap: 0.02 },
      { ...createElement('hlines'), count: 4, inset: 0.2 },
    ],
  };
}
