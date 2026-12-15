/**
 * ریجستری طرح‌ساز پارامتریک درب CNC (Door Pattern Registry)
 *
 * هر طرح یک آبجکت مستقل است؛ افزودن طرح جدید = افزودن یک آبجکت به این فایل.
 * خروجی build2d در «مختصات محلی درب» است: مبدأ گوشه پایین-چپ، واحد میلی‌متر.
 *
 * انواع عملیات (ops):
 *   { type:'line',  x1,y1,x2,y2 }                     — خط شیار
 *   { type:'arc',   cx,cy,r,start,end }               — قوس (زاویه بر حسب درجه)
 *   { type:'circle',cx,cy,r, drill?:true }            — دایره (drill → سوراخ CNC)
 *   { type:'poly',  points:[{x,y}...] }               — منحنی نمونه‌گیری‌شده (موج/کاتدرال)
 *
 * مصرف‌کننده‌ها به‌طور خودکار: DXF (لایه CNC_MILLING)، پیش‌نمایش ۳D،
 * کارت قطعه (grooves/holes)، پارامتر CNC (عمق/ابزار)، نقشه تولید و قیمت.
 */

import { toRegistryPattern } from './customPatterns.js';

/* ─────────── helpers هندسی مشترک ─────────── */

/** برش خط به داخل مستطیل (Liang–Barsky) — برای شیارهایی که از لبه بیرون می‌زنند */
export function clipLineToRect(x1, y1, x2, y2, minX, minY, maxX, maxY) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (!clip(-dx, x1 - minX)) return null;
  if (!clip(dx, maxX - x1)) return null;
  if (!clip(-dy, y1 - minY)) return null;
  if (!clip(dy, maxY - y1)) return null;
  return {
    x1: x1 + t0 * dx, y1: y1 + t0 * dy,
    x2: x1 + t1 * dx, y2: y1 + t1 * dy,
  };
}

/** نمونه‌گیری منحنی بزیه درجه‌دو به نقاط — برای موج و کاتدرال */
function quadBezier(p0, p1, p2, segments = 24) {
  const pts = [];
  for (let i = 1; i <= segments; i++) {
    const t = i / segments, mt = 1 - t;
    pts.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    });
  }
  return pts;
}

/** یک کادر بسته (۴ خط) با حاشیه inset */
function rectOps(W, H, inset) {
  const x = inset, y = inset, w = W - 2 * inset, h = H - 2 * inset;
  return [
    { type: 'line', x1: x, y1: y, x2: x + w, y2: y },
    { type: 'line', x1: x + w, y1: y, x2: x + w, y2: y + h },
    { type: 'line', x1: x + w, y1: y + h, x2: x, y2: y + h },
    { type: 'line', x1: x, y1: y + h, x2: x, y2: y },
  ];
}

/* ─────────── ریجستری ─────────── */

export const DOOR_PATTERNS = {
  /* ══════════ طرح‌های پایه (مهاجرت‌یافته از if/else قدیمی) ══════════ */

  flat: {
    id: 'flat',
    label: 'مدرن ساده (Flat)',
    category: 'classic_frame',
    phase: 0,
    priceMultiplier: 1.0,
    render3d: { kind: 'flat' },
    params: [],
    build2d: () => ({ ops: [], groove: { width: 0, depth: 0 } }),
  },

  shaker: {
    id: 'shaker',
    label: 'شیکر / کلاف (Shaker)',
    category: 'classic_frame',
    phase: 0,
    priceMultiplier: 1.25,
    render3d: { kind: 'frame', glass: false, panelInset: 0.18 },
    params: [
      { key: 'frameWidth', label: 'عرض کلاف', min: 40, max: 120, step: 5, default: 65, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      return { ops: rectOps(W, H, fw), groove: { width: 8, depth: 7 } };
    },
  },

  double_frame: {
    id: 'double_frame',
    label: 'قاب دوبل CNC (Double Frame)',
    category: 'classic_frame',
    phase: 0,
    priceMultiplier: 1.45,
    render3d: { kind: 'stepped' },
    params: [
      { key: 'frameWidth', label: 'عرض کلاف اصلی', min: 40, max: 120, step: 5, default: 65, unit: 'mm' },
      { key: 'innerFrameWidth', label: 'عرض قاب پله دوم', min: 15, max: 50, step: 5, default: 25, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const ifw = Math.min(p.innerFrameWidth, (W - 2 * fw) / 3, (H - 2 * fw) / 3);
      return {
        ops: [...rectOps(W, H, fw), ...rectOps(W, H, fw + ifw)],
        groove: { width: 8, depth: 7 },
      };
    },
  },

  arch: {
    id: 'arch',
    label: 'قوس‌دار (Arch)',
    category: 'classic_curve',
    phase: 0,
    priceMultiplier: 1.55,
    render3d: { kind: 'arch' },
    params: [
      { key: 'frameWidth', label: 'عرض کلاف', min: 40, max: 120, step: 5, default: 65, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const innerW = W - 2 * fw;
      const innerH = H - 2 * fw;
      const r = Math.min(innerW / 2, innerH / 2 - 10);
      const arcCenterY = H - fw - r;
      return {
        ops: [
          { type: 'line', x1: fw, y1: fw, x2: W - fw, y2: fw },
          { type: 'line', x1: W - fw, y1: fw, x2: W - fw, y2: arcCenterY },
          { type: 'arc', cx: W / 2, cy: arcCenterY, r, start: 0, end: 180 },
          { type: 'line', x1: fw, y1: arcCenterY, x2: fw, y2: fw },
        ],
        groove: { width: 8, depth: 7 },
      };
    },
  },

  glass: {
    id: 'glass',
    label: 'ویترینی شیشه (Glass)',
    category: 'classic_frame',
    phase: 0,
    priceMultiplier: 1.35,
    render3d: { kind: 'frame', glass: true, mullions: 1 },
    params: [
      { key: 'frameWidth', label: 'عرض کلاف', min: 40, max: 120, step: 5, default: 65, unit: 'mm' },
      { key: 'mullions', label: 'مولیون افقی', min: 0, max: 5, step: 1, default: 1, unit: 'عدد' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const ops = rectOps(W, H, fw);
      const innerH = H - 2 * fw;
      for (let i = 1; i <= (p.mullions || 0); i++) {
        const y = fw + (innerH / (p.mullions + 1)) * i;
        ops.push({ type: 'line', x1: fw, y1: y, x2: W - fw, y2: y });
      }
      return { ops, groove: { width: 8, depth: 7 } };
    },
  },

  fluted: {
    id: 'fluted',
    label: 'کرکره‌ای / فلوت (Fluted)',
    category: 'modern_flat',
    phase: 0,
    priceMultiplier: 1.5,
    render3d: { kind: 'fluted' },
    params: [
      { key: 'fluteSpacing', label: 'فاصله شیارها', min: 12, max: 45, step: 2, default: 20, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const spacing = Math.max(12, p.fluteSpacing || 20);
      const count = Math.floor((W - 20) / spacing);
      const startX = (W - (count - 1) * spacing) / 2;
      const ops = [];
      for (let i = 0; i < count; i++) {
        const x = startX + i * spacing;
        ops.push({ type: 'line', x1: x, y1: 0, x2: x, y2: H });
      }
      return { ops, groove: { width: spacing * 0.8, depth: 5 } };
    },
  },

  /* ══════════ فاز ۱ — خطی‌های مستطیلی ══════════ */

  linea: {
    id: 'linea',
    label: 'خطی افقی (Linea)',
    category: 'modern_flat',
    phase: 1,
    priceMultiplier: 1.1,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'spacing', label: 'فاصله شیارها', min: 40, max: 300, step: 5, default: 80, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 8, step: 0.5, default: 4, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const margin = 40;
      const usable = H - 2 * margin;
      const count = Math.max(2, Math.floor(usable / p.spacing) + 1);
      const step = usable / (count - 1);
      const ops = [];
      for (let i = 0; i < count; i++) {
        const y = margin + step * i;
        ops.push({ type: 'line', x1: margin, y1: y, x2: W - margin, y2: y });
      }
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  diamond: {
    id: 'diamond',
    label: 'لوزی (Diamond)',
    category: 'modern_flat',
    phase: 1,
    priceMultiplier: 1.2,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'spacing', label: 'فاصله خطوط', min: 60, max: 250, step: 5, default: 120, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 8, step: 0.5, default: 4, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const minX = 30, minY = 30, maxX = W - 30, maxY = H - 30;
      const ops = [];
      const span = W + H;
      // دو خانواده خط با شیب +45 و −45
      for (let c = -span; c <= span; c += p.spacing) {
        const a = clipLineToRect(0, c, span, c + span, minX, minY, maxX, maxY);
        if (a) ops.push({ type: 'line', ...a });
        const b = clipLineToRect(0, c, span, c - span, minX, minY, maxX, maxY);
        if (b) ops.push({ type: 'line', ...b });
      }
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  grid: {
    id: 'grid',
    label: 'شطرنجی (Grid)',
    category: 'modern_flat',
    phase: 1,
    priceMultiplier: 1.15,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'spacing', label: 'اندازه خانه', min: 50, max: 300, step: 5, default: 120, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 8, step: 0.5, default: 4, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const margin = 30;
      const ops = [];
      for (let x = margin; x <= W - margin; x += p.spacing) {
        ops.push({ type: 'line', x1: x, y1: margin, x2: x, y2: H - margin });
      }
      for (let y = margin; y <= H - margin; y += p.spacing) {
        ops.push({ type: 'line', x1: margin, y1: y, x2: W - margin, y2: y });
      }
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  diagonal: {
    id: 'diagonal',
    label: 'پله مایل (Diagonal)',
    category: 'modern_flat',
    phase: 1,
    priceMultiplier: 1.15,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'spacing', label: 'فاصله خطوط', min: 40, max: 250, step: 5, default: 100, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 8, step: 0.5, default: 4, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const minX = 20, minY = 20, maxX = W - 20, maxY = H - 20;
      const ops = [];
      const span = W + H;
      for (let c = -span; c <= span; c += p.spacing) {
        const a = clipLineToRect(0, c, span, c + span, minX, minY, maxX, maxY);
        if (a) ops.push({ type: 'line', ...a });
      }
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  inset_frame: {
    id: 'inset_frame',
    label: 'فرورفته مرکزی (Inset)',
    category: 'modern_flat',
    phase: 1,
    priceMultiplier: 1.08,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'inset', label: 'فاصله از لبه', min: 40, max: 150, step: 5, default: 60, unit: 'mm' },
      { key: 'double', label: 'کادر دوبل', min: 0, max: 1, step: 1, default: 0, unit: 'بله/خیر' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 6, step: 0.5, default: 3, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const ops = [...rectOps(W, H, p.inset)];
      if (p.double) ops.push(...rectOps(W, H, p.inset + 30));
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  stepped_shaker: {
    id: 'stepped_shaker',
    label: 'شیکر پله‌ای (Stepped)',
    category: 'classic_frame',
    phase: 1,
    priceMultiplier: 1.3,
    render3d: { kind: 'stepped' },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 50, max: 120, step: 5, default: 70, unit: 'mm' },
      { key: 'stepWidth', label: 'عرض پله دوم', min: 15, max: 40, step: 1, default: 25, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 3, max: 10, step: 0.5, default: 6, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const ops = [
        ...rectOps(W, H, fw),
        ...rectOps(W, H, fw + p.stepWidth),
      ];
      return { ops, groove: { width: 8, depth: p.depth } };
    },
  },

  slim_shaker: {
    id: 'slim_shaker',
    label: 'شیکر باریک (Slim)',
    category: 'classic_frame',
    phase: 1,
    priceMultiplier: 1.2,
    render3d: { kind: 'frame', glass: false },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 30, max: 60, step: 5, default: 45, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 3, max: 10, step: 0.5, default: 7, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      return { ops: rectOps(W, H, fw), groove: { width: 8, depth: p.depth } };
    },
  },

  metal_inlay: {
    id: 'metal_inlay',
    label: 'نوار فلزی (Inlay)',
    category: 'modern_flat',
    phase: 1,
    priceMultiplier: 1.12,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'fromTop', label: 'فاصله از بالا', min: 40, max: 400, step: 5, default: 100, unit: 'mm' },
      { key: 'count', label: 'تعداد نوار', min: 1, max: 3, step: 1, default: 1, unit: 'خط' },
    ],
    build2d: (W, H, p) => {
      const margin = 50;
      const ops = [];
      for (let i = 0; i < p.count; i++) {
        const y = H - p.fromTop - i * 60;
        if (y < margin) break;
        ops.push({ type: 'line', x1: margin, y1: y, x2: W - margin, y2: y });
      }
      return { ops, groove: { width: 3, depth: 10 } }; // دقیقاً پروفیل آلومینیوم ۳×۱۰
    },
  },

  /* ══════════ فاز ۲ — منحنی‌ها و شبکه‌ها ══════════ */

  wave: {
    id: 'wave',
    label: 'موج (Wave)',
    category: 'modern_flat',
    phase: 2,
    priceMultiplier: 1.18,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'amplitude', label: 'دامنه موج', min: 10, max: 60, step: 5, default: 25, unit: 'mm' },
      { key: 'wavelength', label: 'طول موج', min: 80, max: 400, step: 10, default: 150, unit: 'mm' },
      { key: 'spacing', label: 'فاصله خطوط', min: 80, max: 300, step: 5, default: 110, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 8, step: 0.5, default: 4, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const margin = 50;
      const usable = H - 2 * margin;
      const rows = Math.max(1, Math.floor(usable / p.spacing) + 1);
      const ops = [];
      const stepX = 8; // گام نمونه‌گیری — CAM راحت می‌خواند
      for (let r = 0; r < rows; r++) {
        const baseY = margin + (usable / (rows - 1)) * r;
        const pts = [];
        for (let x = margin; x <= W - margin; x += stepX) {
          pts.push({
            x,
            y: baseY + p.amplitude * Math.sin((2 * Math.PI * (x - margin)) / p.wavelength),
          });
        }
        pts.push({ x: W - margin, y: baseY });
        ops.push({ type: 'poly', points: pts });
      }
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  scallop: {
    id: 'scallop',
    label: 'دالبری (Scallop)',
    category: 'modern_flat',
    phase: 2,
    priceMultiplier: 1.18,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'radius', label: 'شعاع دالبر', min: 30, max: 120, step: 5, default: 60, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 8, step: 0.5, default: 4, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const margin = 30;
      const innerW = W - 2 * margin, innerH = H - 2 * margin;
      const cols = Math.max(1, Math.ceil(innerW / (2 * p.radius)));
      const rows = Math.max(1, Math.ceil(innerH / (p.radius * 1.1)));
      const ops = [];
      for (let r = 0; r < rows; r++) {
        const y = margin + r * p.radius * 1.1;
        const offsetX = r % 2 ? p.radius : 0; // ردیف‌های یک‌درمیان
        for (let c = 0; c <= cols; c++) {
          const cx = margin + offsetX + c * 2 * p.radius;
          if (cx > W - margin) break;
          ops.push({ type: 'arc', cx, cy: y, r: p.radius, start: 0, end: 180 });
        }
      }
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  hex: {
    id: 'hex',
    label: 'شش‌ضلعی (Hex)',
    category: 'modern_flat',
    phase: 2,
    priceMultiplier: 1.2,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'radius', label: 'شعاع شش‌ضلعی', min: 25, max: 100, step: 5, default: 50, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 2, max: 8, step: 0.5, default: 4, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const margin = p.radius;
      const dx = p.radius * Math.sqrt(3);
      const dy = p.radius * 1.5;
      const ops = [];
      let row = 0;
      for (let y = margin; y <= H - margin + dy; y += dy, row++) {
        const offX = row % 2 ? dx / 2 : 0;
        for (let x = margin + offX; x <= W - margin + dx; x += dx) {
          // ۶ ضلع شش‌ضلعی دوار
          for (let k = 0; k < 6; k++) {
            const a1 = (60 * k * Math.PI) / 180;
            const a2 = (60 * (k + 1) * Math.PI) / 180;
            const p1 = { x: x + p.radius * Math.cos(a1), y: y + p.radius * Math.sin(a1) };
            const p2 = { x: x + p.radius * Math.cos(a2), y: y + p.radius * Math.sin(a2) };
            // فقط داخل کادر
            if (p1.x < margin || p2.x < margin || p1.x > W - margin || p2.x > W - margin) continue;
            if (p1.y < margin || p2.y < margin || p1.y > H - margin || p2.y > H - margin) continue;
            ops.push({ type: 'line', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
          }
        }
      }
      return { ops, groove: { width: 6, depth: p.depth } };
    },
  },

  perforated: {
    id: 'perforated',
    label: 'سوراخ‌دار (Perforated)',
    category: 'modern_flat',
    phase: 2,
    priceMultiplier: 1.15,
    render3d: { kind: 'grooves' },
    params: [
      { key: 'spacing', label: 'فاصله سوراخ‌ها', min: 20, max: 120, step: 5, default: 40, unit: 'mm' },
      { key: 'diameter', label: 'قطر سوراخ', min: 4, max: 20, step: 1, default: 8, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const margin = 40;
      const ops = [];
      const rows = Math.floor((H - 2 * margin) / p.spacing) + 1;
      const cols = Math.floor((W - 2 * margin) / p.spacing) + 1;
      const spanY = (rows - 1) * p.spacing, spanX = (cols - 1) * p.spacing;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ops.push({
            type: 'circle', drill: true,
            cx: margin + ((W - 2 * margin) - spanX) / 2 + c * p.spacing,
            cy: margin + ((H - 2 * margin) - spanY) / 2 + r * p.spacing,
            r: p.diameter / 2,
          });
        }
      }
      return { ops, groove: { width: 0, depth: 0 } };
    },
  },

  cathedral: {
    id: 'cathedral',
    label: 'کاتدرال (Cathedral)',
    category: 'classic_curve',
    phase: 2,
    priceMultiplier: 1.6,
    render3d: { kind: 'frame', glass: false },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 60, max: 140, step: 5, default: 90, unit: 'mm' },
      { key: 'rise', label: 'ارتفاع قله', min: 100, max: 400, step: 10, default: 220, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 3, max: 10, step: 0.5, default: 7, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const ops = [...rectOps(W, H, fw)];
      const innerH = H - 2 * fw;
      const baseY = fw + innerH * 0.25;
      const apexY = Math.min(H - fw - 10, baseY + p.rise);
      const midX = W / 2;
      const startX = fw + 20;
      // دو قوس S شکل تا قله مرکزی (کاتدرال دوتکه)
      const left = quadBezier({ x: startX, y: baseY }, { x: midX * 0.55, y: baseY + p.rise * 0.9 }, { x: midX, y: apexY }, 28);
      const right = quadBezier({ x: W - startX, y: baseY }, { x: midX * 1.45, y: baseY + p.rise * 0.9 }, { x: midX, y: apexY }, 28);
      ops.push({ type: 'poly', points: [{ x: startX, y: baseY }, ...left] });
      ops.push({ type: 'poly', points: [{ x: W - startX, y: baseY }, ...right] });
      // خطوط عمودی ابتدای قوس‌ها
      ops.push({ type: 'line', x1: startX, y1: fw, x2: startX, y2: baseY });
      ops.push({ type: 'line', x1: W - startX, y1: fw, x2: W - startX, y2: baseY });
      return { ops, groove: { width: 8, depth: p.depth } };
    },
  },

  peaked: {
    id: 'peaked',
    label: 'پنته (Peaked)',
    category: 'classic_curve',
    phase: 2,
    priceMultiplier: 1.5,
    render3d: { kind: 'frame', glass: false },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 60, max: 140, step: 5, default: 90, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 3, max: 10, step: 0.5, default: 7, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const ops = [...rectOps(W, H, fw)];
      const shoulderY = fw + (H - 2 * fw) * 0.3;
      const apexY = H - fw - 15;
      ops.push({ type: 'line', x1: fw + 20, y1: shoulderY, x2: W / 2, y2: apexY });
      ops.push({ type: 'line', x1: W / 2, y1: apexY, x2: W - fw - 20, y2: shoulderY });
      ops.push({ type: 'line', x1: fw + 20, y1: fw, x2: fw + 20, y2: shoulderY });
      ops.push({ type: 'line', x1: W - fw - 20, y1: fw, x2: W - fw - 20, y2: shoulderY });
      return { ops, groove: { width: 8, depth: p.depth } };
    },
  },

  french_2x3: {
    id: 'french_2x3',
    label: 'فرنچ ۲×۳ شیشه‌ای',
    category: 'classic_frame',
    phase: 2,
    priceMultiplier: 1.4,
    render3d: { kind: 'frame', glass: true, mullions: 2, cols: 2 },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 60, max: 130, step: 5, default: 85, unit: 'mm' },
      { key: 'depth', label: 'عمق شیار', min: 3, max: 10, step: 0.5, default: 7, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 4);
      const ops = [...rectOps(W, H, fw)];
      const innerH = H - 2 * fw;
      // مولیون ۲ ستون × ۳ ردیف → ۱ خط عمودی + ۲ خط افقی
      ops.push({ type: 'line', x1: W / 2, y1: fw, x2: W / 2, y2: H - fw });
      ops.push({ type: 'line', x1: fw, y1: fw + innerH / 3, x2: W - fw, y2: fw + innerH / 3 });
      ops.push({ type: 'line', x1: fw, y1: fw + (2 * innerH) / 3, x2: W - fw, y2: fw + (2 * innerH) / 3 });
      // سوراخ‌های پیچ مولیون در تقاطع‌ها
      const ys = [fw + innerH / 3, fw + (2 * innerH) / 3];
      ys.forEach((y) => {
        ops.push({ type: 'circle', drill: true, cx: W / 2, cy: y, r: 2.5 });
      });
      return { ops, groove: { width: 10, depth: p.depth } };
    },
  },

  /* ══════════ فاز ۳ — برجسته / وکیوم / دستگیره یکپارچه ══════════ */

  raised_panel: {
    id: 'raised_panel',
    label: 'برجسته کلاسیک (Raised Panel)',
    category: 'classic_frame',
    phase: 3,
    priceMultiplier: 1.75,
    render3d: { kind: 'raised' },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 50, max: 140, step: 5, default: 90, unit: 'mm' },
      { key: 'raise', label: 'برجستگی پنل', min: 3, max: 12, step: 1, default: 7, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      // شیار ریل/استایل + خط پروفیل پنل برجسته
      return {
        ops: [...rectOps(W, H, fw), ...rectOps(W, H, fw + 25)],
        groove: { width: 10, depth: p.raise + 3 },
      };
    },
  },

  beaded: {
    id: 'beaded',
    label: 'مهره‌ای (Beaded)',
    category: 'classic_frame',
    phase: 3,
    priceMultiplier: 1.65,
    render3d: { kind: 'beaded' },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 50, max: 130, step: 5, default: 85, unit: 'mm' },
      { key: 'beadRadius', label: 'شعاع مهره', min: 3, max: 12, step: 1, default: 6, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const ops = [...rectOps(W, H, fw)];
      // مهره = ردیف نیم‌دایره داخل لبه داخلی فریم
      const br = p.beadRadius;
      const innerW = W - 2 * fw, innerH = H - 2 * fw;
      const stepB = br * 2.2;
      // بالا
      for (let x = fw + br; x <= W - fw - br; x += stepB) {
        ops.push({ type: 'arc', cx: x, cy: fw + br, r: br, start: 180, end: 360 });
      }
      // پایین
      for (let x = fw + br; x <= W - fw - br; x += stepB) {
        ops.push({ type: 'arc', cx: x, cy: H - fw - br, r: br, start: 0, end: 180 });
      }
      // چپ و راست
      for (let y = fw + br; y <= H - fw - br; y += stepB) {
        ops.push({ type: 'arc', cx: fw + br, cy: y, r: br, start: 90, end: 270 });
        ops.push({ type: 'arc', cx: W - fw - br, cy: y, r: br, start: 270, end: 450 });
      }
      if (innerW < 0 || innerH < 0) return { ops: [], groove: { width: 8, depth: 6 } };
      return { ops, groove: { width: 8, depth: 6 } };
    },
  },

  roman_vacuum: {
    id: 'roman_vacuum',
    label: 'وکیوم رومن (Roman)',
    category: 'vacuum',
    phase: 3,
    priceMultiplier: 1.55,
    render3d: { kind: 'raised', soft: true },
    params: [
      { key: 'frameWidth', label: 'عرض فریم', min: 60, max: 160, step: 5, default: 100, unit: 'mm' },
      { key: 'raise', label: 'ارتفاع پنل', min: 2, max: 10, step: 1, default: 6, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const fw = Math.min(p.frameWidth, W / 3, H / 3);
      const ops = [...rectOps(W, H, fw)];
      // پروفیل گرد رومن — دو کادر نزدیک لبه برای پرس
      ops.push(...rectOps(W, H, fw + 18));
      return { ops, groove: { width: 0, depth: 0 } }; // فقط ابزارزنی/پرس، بدون شیار
    },
  },

  minimal_vacuum: {
    id: 'minimal_vacuum',
    label: 'وکیوم مینیمال',
    category: 'vacuum',
    phase: 3,
    priceMultiplier: 1.3,
    render3d: { kind: 'raised', soft: true },
    params: [
      { key: 'inset', label: 'فاصله پروفیل از لبه', min: 30, max: 120, step: 5, default: 70, unit: 'mm' },
    ],
    build2d: (W, H, p) => ({
      ops: rectOps(W, H, p.inset),
      groove: { width: 0, depth: 0 },
    }),
  },

  j_profile_top: {
    id: 'j_profile_top',
    label: 'گولا بالا (J-Profile)',
    category: 'integrated_handle',
    phase: 3,
    priceMultiplier: 1.2,
    render3d: { kind: 'jprofile', side: 'top' },
    params: [
      { key: 'depth', label: 'عمق گولا', min: 10, max: 30, step: 1, default: 18, unit: 'mm' },
      { key: 'height', label: 'ارتفاع دهانه', min: 8, max: 25, step: 1, default: 12, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      // شیار L شکل پشت لبه بالا — دو خط: افقی داخل + عمودی کم‌عمق
      const ops = [
        { type: 'line', x1: 0, y1: H - p.depth, x2: W, y2: H - p.depth },
        { type: 'line', x1: 0, y1: H - p.depth - p.height, x2: W, y2: H - p.depth - p.height },
      ];
      return { ops, groove: { width: 8, depth: 6 } };
    },
  },

  j_profile_side: {
    id: 'j_profile_side',
    label: 'گولا کنار عمودی (J-Side)',
    category: 'integrated_handle',
    phase: 3,
    priceMultiplier: 1.2,
    render3d: { kind: 'jprofile', side: 'side' },
    params: [
      { key: 'depth', label: 'عمق گولا', min: 10, max: 30, step: 1, default: 18, unit: 'mm' },
      { key: 'height', label: 'ارتفاع دهانه', min: 8, max: 25, step: 1, default: 12, unit: 'mm' },
    ],
    build2d: (W, H, p) => {
      const ops = [
        { type: 'line', x1: W - p.depth, y1: 0, x2: W - p.depth, y2: H },
        { type: 'line', x1: W - p.depth - p.height, y1: 0, x2: W - p.depth - p.height, y2: H },
      ];
      return { ops, groove: { width: 8, depth: 6 } };
    },
  },

  edge_step: {
    id: 'edge_step',
    label: 'پله لبه (Edge Step)',
    category: 'integrated_handle',
    phase: 3,
    priceMultiplier: 1.15,
    render3d: { kind: 'edgeStep' },
    params: [
      { key: 'stepHeight', label: 'ارتفاع پله', min: 5, max: 20, step: 1, default: 8, unit: 'mm' },
      { key: 'stepDepth', label: 'عمق پله', min: 10, max: 40, step: 1, default: 22, unit: 'mm' },
    ],
    build2d: (W, H, p) => ({
      // پله بالای درب = یک خط شیار افقی
      ops: [{ type: 'line', x1: 0, y1: H - p.stepHeight, x2: W, y2: H - p.stepHeight }],
      groove: { width: 10, depth: 8 },
    }),
  },
};

/** گروه‌بندی برای منوی انتخاب */
export const PATTERN_CATEGORIES = [
  { id: 'modern_flat', label: 'مدرن تخت (ابزار روی سطح)' },
  { id: 'classic_frame', label: 'قاب‌دار کلاسیک' },
  { id: 'classic_curve', label: 'قوس‌دار کلاسیک' },
  { id: 'vacuum', label: 'وکیوم / ممبران' },
  { id: 'integrated_handle', label: 'دستگیره یکپارچه (بدون دستگیره)' },
  { id: 'custom', label: 'طرح‌های سفارشی من' },
];

/* ─── طرح‌های سفارشی کاربر (پویا — از CustomPatternPanel ذخیره می‌شوند) ─── */

/** طرح‌های سفارشی ثبت‌شده در این نشست/بوت */
const CUSTOM_PATTERNS = {};

/**
 * ثبت طرح‌های سفارشی ذخیره‌شده در ریجستری اصلی.
 * هر entry از toRegistryPattern ساخته می‌شود و دقیقاً مثل طرح‌های داخلی
 * در ۳D/DXF/کارت قطعه/نستینگ/قیمت/نقشه تولید ظاهر می‌شود.
 */
export function registerCustomPatterns(list = []) {
  Object.keys(CUSTOM_PATTERNS).forEach((id) => delete CUSTOM_PATTERNS[id]);
  list.forEach((custom) => {
    if (!custom?.id) return;
    const entry = toRegistryPattern(custom);
    DOOR_PATTERNS[entry.id] = entry;
    CUSTOM_PATTERNS[entry.id] = entry;
  });
}

/** لیست تخت همه طرح‌ها (داخلی + سفارشی) برای منوی انتخاب */
export function getPatternList() {
  return Object.values(DOOR_PATTERNS);
}

/** طرح سفارشی مخصوصاً — برای پنل ساخت */
export function getCustomPatternsList() {
  return Object.values(CUSTOM_PATTERNS);
}

/** شناسه‌های طرح‌های سفارشی */
export function listCustomPatternIds() {
  return Object.keys(CUSTOM_PATTERNS);
}

/** آیا استایل داده‌شده طرح سفارشی است؟ */
export function isCustomPatternId(styleId) {
  return String(styleId || '').startsWith('custom_');
}

/** لیست تخت برای کنترل‌ها */
export const PATTERN_LIST = Object.values(DOOR_PATTERNS);
/** آیا استایل داده‌شده یک طرح ریجستری است؟ */
export function getDoorPattern(styleId) {
  return DOOR_PATTERNS[styleId] || null;
}

/**
 * تبدیل خروجی build2d به فیلدهای استاندارد قطعه (grooves/holes)
 * تا کارت قطعه، پارامتر CNC و نقشه تولید خودکار پر شوند.
 */
export function patternToPartFields(patternId, W, H, params = {}) {
  const pattern = getDoorPattern(patternId);
  if (!pattern) return { grooves: [], holes: [] };

  const merged = {};
  (pattern.params || []).forEach((prm) => {
    merged[prm.key] = params[prm.key] !== undefined ? params[prm.key] : prm.default;
  });

  const { ops, groove } = pattern.build2d(W, H, merged);
  const grooves = [];
  const holes = [];

  (ops || []).forEach((op) => {
    if (op.type === 'line') {
      grooves.push({
        path: [{ x: op.x1, y: op.y1 }, { x: op.x2, y: op.y2 }],
        width: groove?.width || 6,
        depth: groove?.depth || 4,
      });
    } else if (op.type === 'poly') {
      const pts = op.points || [];
      for (let i = 0; i + 1 < pts.length; i++) {
        grooves.push({
          path: [{ x: pts[i].x, y: pts[i].y }, { x: pts[i + 1].x, y: pts[i + 1].y }],
          width: groove?.width || 6,
          depth: groove?.depth || 4,
        });
      }
    } else if (op.type === 'arc') {
      // قوس → خطوط مماسی نمونه‌گیری‌شده (CAM و کارت قطعه هر دو ساده مصرف می‌کنند)
      const segs = 12;
      const a0 = (op.start * Math.PI) / 180, a1 = (op.end * Math.PI) / 180;
      for (let i = 0; i < segs; i++) {
        const s = a0 + ((a1 - a0) * i) / segs;
        const e = a0 + ((a1 - a0) * (i + 1)) / segs;
        grooves.push({
          path: [
            { x: op.cx + op.r * Math.cos(s), y: op.cy + op.r * Math.sin(s) },
            { x: op.cx + op.r * Math.cos(e), y: op.cy + op.r * Math.sin(e) },
          ],
          width: groove?.width || 6,
          depth: groove?.depth || 4,
        });
      }
    } else if (op.type === 'circle' && op.drill) {
      holes.push({ x: op.cx, y: op.cy, d: op.r * 2, depth: 'عبور', fromSide: 'F' });
    } else if (op.type === 'circle') {
      grooves.push({
        path: Array.from({ length: 12 }, (_, i) => {
          const a = (2 * Math.PI * i) / 12;
          return { x: op.cx + op.r * Math.cos(a), y: op.cy + op.r * Math.sin(a) };
        }).concat([{ x: op.cx + op.r, y: op.cy }]),
        width: groove?.width || 6,
        depth: groove?.depth || 4,
      });
    }
  });

  return { grooves, holes };
}

/** پیش‌فرض پارامترهای یک طرح (برای استور) */
export function defaultPatternParams(patternId) {
  const pattern = getDoorPattern(patternId);
  if (!pattern) return {};
  const out = {};
  (pattern.params || []).forEach((p) => { out[p.key] = p.default; });
  return out;
}
