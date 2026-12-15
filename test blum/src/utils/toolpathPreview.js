/**
 * پیش‌نمایش مسیر ابزار CNC (Toolpath Preview Generator)
 *
 * خروجی: دادهٔ SVG آماده برای رسم مسیر ابزار با رنگ‌بندی عملیات
 *   - مسیر سوراخ = دایرهٔ سبز
 *   - مسیر شیار = خط نارنجی dashed
 *   - مسیر کانتور برش = خط آبی (با جبران شعاع ابزار)
 *   - مسیر حرکت سریع = خط نقطه‌چین خاکستری
 *   - تَب‌ها = مربع سبز روی کانتور
 */

export const TOOLPATH_COLORS = {
  hole: '#22c55e',
  groove: '#f97316',
  contour: '#3b82f6',
  rapid: '#64748b',
  tab: '#22c55e',
};

/**
 * محاسبهٔ مسیر ابزار برای یک قطعه (شامل جبران شعاع ابزار)
 * @returns {{ paths: Array, bounds: { minX, minY, maxX, maxY } }}
 */
export function computePartToolpath(part, tool = { diameter: 6 }, cnc = { bitDiameter: 6, tabs: 2, tabLengthMm: 8 }) {
  const halfBit = (tool.diameter || cnc.bitDiameter || 6) / 2;
  const w = Number(part.width || 0);
  const h = Number(part.height || 0);
  const x = Number(part.x || 0);
  const y = Number(part.y || 0);

  const paths = [];

  // مسیر سوراخ‌ها
  const holes = part.holes || [];
  holes.forEach((hole) => {
    const hx = part.rotated ? (hole.y ?? 0) : (hole.x ?? 0);
    const hy = part.rotated ? (h - (hole.x ?? 0)) : (hole.y ?? 0);
    paths.push({
      type: 'hole',
      shape: 'circle',
      cx: x + hx,
      cy: y + hy,
      r: (hole.d || 35) / 2,
      depth: hole.depth,
    });
  });

  // مسیر شیارها
  const grooves = part.grooves || [];
  grooves.forEach((groove) => {
    if (groove.path) {
      paths.push({
        type: 'groove',
        shape: 'polyline',
        points: groove.path.map((p) => ({
          x: part.rotated ? p.y : p.x,
          y: part.rotated ? h - p.x : p.y,
        })),
        width: groove.width,
      });
    }
  });

  // مسیر کانتور دور قطعه (با جبران شعاع ابزار)
  const ox0 = x - halfBit;
  const oy0 = y - halfBit;
  const ox1 = x + w + halfBit;
  const oy1 = y + h + halfBit;

  const contourPoints = [
    { x: ox0, y: oy0 },
    { x: ox1, y: oy0 },
    { x: ox1, y: oy1 },
    { x: ox0, y: oy1 },
    { x: ox0, y: oy0 },
  ];

  // محاسبهٔ موقعیت تَب‌ها
  const tabCount = Math.min(3, cnc.tabs || 0);
  const tabs = [];
  if (tabCount >= 1) {
    tabs.push({ x: (ox0 + ox1) / 2, y: oy0, side: 'top' });
  }
  if (tabCount >= 2) {
    tabs.push({ x: ox0, y: (oy0 + oy1) / 2, side: 'left' });
  }
  if (tabCount >= 3) {
    tabs.push({ x: ox1, y: (oy0 + oy1) / 2, side: 'right' });
  }

  paths.push({
    type: 'contour',
    shape: 'polyline',
    points: contourPoints,
    closed: true,
    tabs,
  });

  // محاسبهٔ محدوده
  const allPoints = [];
  paths.forEach((p) => {
    if (p.shape === 'circle') {
      allPoints.push({ x: p.cx - p.r, y: p.cy - p.r }, { x: p.cx + p.r, y: p.cy + p.r });
    } else if (p.points) {
      p.points.forEach((pt) => allPoints.push(pt));
    }
  });

  const bounds = {
    minX: Math.min(...allPoints.map((p) => p.x), x),
    minY: Math.min(...allPoints.map((p) => p.y), y),
    maxX: Math.max(...allPoints.map((p) => p.x), x + w),
    maxY: Math.max(...allPoints.map((p) => p.y), y + h),
  };

  return { paths, bounds, w, h, x, y };
}

/**
 * تولید SVG پیش‌نمایش مسیر ابزار برای یک ورق کامل
 */
export function generateToolpathPreviewSvg(sheet, tool, cnc) {
  if (!sheet || !Array.isArray(sheet.parts) || !sheet.parts.length) return null;

  const sheetW = Number(sheet.width || 2440);
  const sheetH = Number(sheet.height || 1220);
  const pad = 40;

  let allBounds = { minX: 0, minY: 0, maxX: sheetW, maxY: sheetH };

  const partPaths = sheet.parts.map((part) => {
    const tp = computePartToolpath(part, tool, cnc);
    // به‌روزرسانی bounds کلی
    allBounds.minX = Math.min(allBounds.minX, tp.bounds.minX - 10);
    allBounds.minY = Math.min(allBounds.minY, tp.bounds.minY - 10);
    allBounds.maxX = Math.max(allBounds.maxX, tp.bounds.maxX + 10);
    allBounds.maxY = Math.max(allBounds.maxY, tp.bounds.maxY + 10);
    return { part, paths: tp.paths };
  });

  const viewBox = `${allBounds.minX - pad} ${allBounds.minY - pad} ${allBounds.maxX - allBounds.minX + pad * 2} ${allBounds.maxY - allBounds.minY + pad * 2}`;

  const renderPath = (paths, partId) => {
    return paths
      .map((p, idx) => {
        if (p.type === 'hole') {
          return `<circle key="${partId}-h${idx}" cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="none" stroke="${TOOLPATH_COLORS.hole}" strokeWidth="1.5" strokeDasharray="3 3" />`;
        }
        if (p.type === 'groove' && p.points?.length) {
          const pts = p.points.map((pt) => `${pt.x},${pt.y}`).join(' ');
          return `<polyline key="${partId}-g${idx}" points="${pts}" fill="none" stroke="${TOOLPATH_COLORS.groove}" strokeWidth="${Math.min(4, p.width || 4)}" strokeDasharray="8 4" opacity="0.8" />`;
        }
        if (p.type === 'contour' && p.points?.length) {
          const pts = p.points.map((pt) => `${pt.x},${pt.y}`).join(' ');
          return `<polyline key="${partId}-c${idx}" points="${pts}" fill="none" stroke="${TOOLPATH_COLORS.contour}" strokeWidth="2" opacity="0.9" />`;
        }
        return '';
      })
      .join('\n');
  };

  const tabRects = partPaths
    .flatMap(({ paths, partId }) =>
      paths
        .filter((p) => p.type === 'contour' && p.tabs)
        .flatMap((p) =>
          p.tabs.map((tab, idx) => ({
            ...tab,
            key: `${partId}-tab${idx}`,
          })),
        ),
    )
    .map(
      (tab) =>
        `<rect key="${tab.key}" x="${tab.x - 6}" y="${tab.y - 6}" width="12" height="12" fill="${TOOLPATH_COLORS.tab}" opacity="0.3" stroke="${TOOLPATH_COLORS.tab}" strokeWidth="1" />`,
    )
    .join('\n');

  const partOutlines = sheet.parts
    .map(
      (part) =>
        `<rect x="${part.x}" y="${part.y}" width="${part.width}" height="${part.height}" fill="rgba(148,163,184,0.06)" stroke="rgba(148,163,184,0.2)" strokeWidth="0.8" />`,
    )
    .join('\n');

  const svg = `
    <svg viewBox="${viewBox}" style="width:100%;height:auto;" fontFamily="Vazirmatn, Tahoma, sans-serif">
      <rect x="0" y="0" width="${sheetW}" height="${sheetH}" fill="var(--t-bg-canvas, #101a2e)" stroke="var(--t-border-strong)" strokeWidth="1" />
      ${partOutlines}
      ${partPaths.map(({ paths, partId }) => renderPath(paths, partId)).join('\n')}
      ${tabRects}
    </svg>
  `;

  return {
    svg,
    toolCount: new Set(sheet.parts.map((p) => p.isDoor ? 'drill' : 'endmill')).size,
    partCount: sheet.parts.length,
    viewBox,
  };
}

/**
 * برآورد زمان ماشین‌کاری بر اساس طول مسیر و نرخ پیشروی
 */
export function estimateMachiningTime(sheet, tool = { feedCut: 4500 }, cnc = { bitDiameter: 6, passes: 3 }) {
  if (!sheet?.parts?.length) return { minutes: 0, rapidMinutes: 0 };
  let cutLengthMm = 0;
  let rapidMoves = sheet.parts.length * 2; // هر قطعه: نزدیک‌شدن + عقب‌کشیدن

  sheet.parts.forEach((part) => {
    const w = Number(part.width || 0);
    const h = Number(part.height || 0);
    // کانتور
    cutLengthMm += 2 * (w + h) * cnc.passes;
    // شیارها
    (part.grooves || []).forEach((g) => {
      if (g.path) {
        for (let i = 1; i < g.path.length; i++) {
          const dx = g.path[i].x - g.path[i - 1].x;
          const dy = g.path[i].y - g.path[i - 1].y;
          cutLengthMm += Math.hypot(dx, dy);
        }
      }
    });
    // سوراخ‌ها (حلقه‌زدن برای سوراخ‌های بزرگ)
    (part.holes || []).forEach((hole) => {
      if ((hole.d || 35) > cnc.bitDiameter) {
        const boreR = (hole.d - cnc.bitDiameter) / 2;
        cutLengthMm += 2 * Math.PI * boreR;
      }
    });
  });

  const minutes = cutLengthMm / tool.feedCut;
  const rapidMinutes = (rapidMoves * 30) / 6000; // ~30mm حرکت سریع

  return {
    minutes: Math.round(minutes + rapidMinutes),
    cutLengthM: Math.round(cutLengthMm / 1000 * 10) / 10,
    rapidCount: rapidMoves,
  };
}
