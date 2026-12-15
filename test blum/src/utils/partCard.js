/**
 * کارت قطعه (Part Card) — ساخت داده‌ی نمایشی و چاپی هر قطعه
 *
 * خروجی: هندسه SVG آماده رندر (کادر/کانتور + سوراخ + شیار + ضلع‌های نوار PVC)
 * + جدول مشخصات + مسیر تولید. مصرف‌کننده‌ها: PartCardModal و چاپ.
 */

import { resolvePartProfile } from './workflowGenerator';
import { computeCncParams } from './nestingCnc';
import { getPartRoute } from './routingEngine';

/**
 * ساخت کامل کارت قطعه
 * @param {object} part      قطعه (name/length/width/thickness/contour/holes/grooves/edges...)
 * @param {object} material  متریال کاتالوگ (اختیاری)
 * @param {object} catalogs  کاتالوگ‌های کارگاه (برای مسیر تولید)
 * @returns {{geo: object, specs: Array, route: Array, cnc: object, profile: object}}
 */
export function buildPartCard(part, material = null, catalogs = null) {
  const profile = resolvePartProfile(part);
  const length = Number(part.length ?? part.height ?? 0);
  const width = Number(part.width ?? 0);
  const thickness = Number(part.thickness ?? material?.thickness ?? 18);

  // هندسه SVG — viewBox بر حسب mm با حاشیه برای نوار PVC و اندازه‌گذاری
  const margin = Math.max(40, thickness);
  const contour = Array.isArray(part.contour) && part.contour.length >= 3 ? part.contour : null;
  const geo = {
    viewBox: `0 0 ${width + margin * 2} ${length + margin * 2}`,
    margin,
    width,
    length,
    thickness,
    // کانتور به دستگاه مختصات SVG منتقل می‌شود (Y به سمت بالا → معکوس)
    contour: contour
      ? contour.map((p) => ({ x: margin + p.x, y: margin + (length - p.y) }))
      : null,
    rect: { x: margin, y: margin, w: width, h: length },
    holes: (part.holes || []).map((h) => ({
      x: margin + h.x,
      y: margin + (length - h.y),
      r: h.d / 2,
      depth: h.depth,
    })),
    grooves: (part.grooves || []).map((g) => ({
      points: (g.path || []).map((p) => ({
        x: margin + p.x,
        y: margin + (length - p.y),
      })),
      width: g.width,
      depth: g.depth,
    })),
    // ضلع‌های نوار — چهار کادر دور قطعه
    edges: resolvePartEdges(part, profile),
    labels: {
      W: { x: margin + width / 2, y: margin + length + margin / 2, text: `${width}` },
      H: { x: margin / 2, y: margin + length / 2, text: `${length}` },
    },
  };

  // مشخصات جدول کارت
  const areaM2 = ((length * width) / 1_000_000).toFixed(3);
  const cnc = computeCncParams(part, material);
  const specs = [
    { label: 'نام قطعه', value: part.name || '—' },
    { label: 'ابعاد نهایی', value: `${length} × ${width} × ${thickness} mm` },
    { label: 'مساحت', value: `${areaM2} m²` },
    { label: 'متریال', value: material?.label || part.material || '—' },
    {
      label: 'نوار PVC',
      value: geo.edges.length
        ? geo.edges.map((e) => `${sideLabel(e.side)}: ${e.bandLabel || 'PVC'}`).join('، ')
        : cnc ? 'بدون نوار' : '—',
    },
    { label: 'سوراخ‌ها', value: summarizeHoles(geo.holes) },
    { label: 'شیارها', value: summarizeGrooves(geo.grooves) },
    { label: 'پرداخت', value: part.finishId || (profile.finish || '—') },
    { label: 'رگه چوب', value: part.allowRotation === false ? 'قفل شده' : 'آزاد' },
  ];

  // مسیر تولید
  const { route, details } = getPartRoute(part, catalogs);

  return { geo, specs, route, cnc, profile, details };
}

/**
 * تعیین ضلع‌های نوار PVC قطعه — اولویت با مدل صریح edges[]،
 * در غیر این صورت بر اساس نقش قطعه (درب = دور کامل، بدنه = لبه‌های دیده‌شده)
 */
function resolvePartEdges(part, profile) {
  if (Array.isArray(part.edges) && part.edges.length) {
    return part.edges.map((e) => ({ ...e }));
  }

  const sides = [];
  if (profile.role === 'door') {
    ['L', 'T', 'R', 'B'].forEach((s) => sides.push(s));
  } else if (part.pvcCode || part.pvc2mm || profile.features.pvcEdgesCount) {
    // پیش‌فرض کارگاه: بدنه فقط لبه‌های جلویی می‌گیرند
    const count = profile.features.pvcEdgesCount || 1;
    ['T', 'L', 'R', 'B'].slice(0, Math.min(4, count)).forEach((s) => sides.push(s));
  }

  const bandLabel = part.pvc2mm ? 'PVC ۲میل' : 'PVC ۱میل';
  return sides.map((side) => ({ side, bandLabel, width: part.pvc2mm ? 2 : 1 }));
}

/** برچسب فارسی ضلع */
export function sideLabel(side) {
  return { L: 'چپ', R: 'راست', T: 'بالا', B: 'پایین' }[side] || side;
}

/**
 * خلاصه‌سازی سوراخ‌ها بر اساس قطر — شمارش گروهی
 * (مثلاً «⌀8 ×35 عبور، ⌀35 ×2 عمق 12.5» به‌جای فهرست بلند)
 */
function summarizeHoles(holes = []) {
  if (!holes.length) return '—';
  const groups = new Map();
  holes.forEach((h) => {
    const d = Number((h.r * 2).toFixed(1));
    const key = `${d}|${h.depth}`;
    groups.set(key, (groups.get(key) || 0) + 1);
  });
  return [...groups.entries()]
    .map(([key, count]) => {
      const [d, depth] = key.split('|');
      const depthText = depth === 'undefined' || depth === 'null' ? '' : ` عمق ${depth}`;
      return `⌀${d} ×${count}${depthText}`;
    })
    .join('، ');
}

/** خلاصه‌سازی شیارها بر اساس ابعاد — شمارش گروهی */
function summarizeGrooves(grooves = []) {
  if (!grooves.length) return '—';
  const groups = new Map();
  grooves.forEach((g) => {
    const key = `${g.width}×${g.depth}`;
    groups.set(key, (groups.get(key) || 0) + 1);
  });
  return [...groups.entries()]
    .map(([key, count]) => `${key} ×${count}`)
    .join('، ');
}

/** رنگ‌های استاندارد نمایش: نوار، سوراخ، شیار */
export const PART_CARD_COLORS = {
  band: '#0284c7',
  hole: '#16a34a',
  groove: '#7c3aed',
  contour: '#f8fafc',
  cutPath: '#ef4444',
};
