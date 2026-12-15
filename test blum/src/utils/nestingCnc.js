/**
 * لایه CNC چیدمان برش (CNC Nesting Layer)
 *
 * سه وظیفه دارد:
 *   ۱. محاسبه پارامترهای ماشین‌کاری هر قطعه (ابزار، عمق، پله‌ها، تَب، فاصله)
 *      — الهام‌گرفته از استاندارد نستینگ صنعتی Vectric (tabs + step-down + spacing)
 *   ۲. خوشه‌بندی قطعات یکسان (۲۰ درب هم‌شکل → یک گروه)
 *   ۳. پیشنهاد چیدمان گرید برای گروه‌های یکسان روی ورق قبل از بهینه‌ساز عمومی
 */

/* پارامترهای پیش‌فرض ماشین‌کاری کارگاه — قابل override از کاتالوگ */
export const CNC_DEFAULTS = {
  bitDiameter: 6,          // قطر ابزار پیش‌فرض برش (فریز ۶ میل کمپرشن)
  stepDownMm: 6,           // پیشروی عمقی در هر پله (Z-stepdown)
  depthAllowanceMm: 0.5,   // اضافه‌برش برای جداسازی تمیز قطعه
  minTabDistanceMm: 60,    // حداقل فاصله تَب از گوشه
  spacingExtraMm: 2,       // فاصله اضافی بین قطعات علاوه بر قطر ابزار
  hingeCupDiameter: 35,    // گازور لولا
  hingeCupDepth: 12.5,     // عمق استاندارد گازور
  system32RowMm: 32,       // گام سوراخ System 32
};

/**
 * محاسبه پارامترهای CNC یک قطعه بر اساس ضخامت متریال و ویژگی‌هایش.
 *
 * @param {object} part      قطعه (dims/holes/grooves)
 * @param {object} material  متریال از کاتالوگ (thickness، kerf...)
 * @param {object} overrides پارامترهای دستی کاربر (bitDiameter/stepDownMm/depthMm...)
 * @returns {cnc: {bitDiameter, cutDepthMm, passes, stepDownMm, tabs, tabLengthMm,
 *                 spacingMm, grooveOps[], holeOps[], feedNote}}
 */
export function computeCncParams(part, material = null, overrides = {}) {
  const cfg = { ...CNC_DEFAULTS, ...overrides };
  const thickness = Number(part.thickness ?? material?.thickness ?? 18);

  // عمق برش دور قطعه = ضخامت ورق + جبران ۰.۵ میل
  const cutDepthMm = overrides.depthMm ?? thickness + cfg.depthAllowanceMm;
  const passes = Math.max(1, Math.ceil(cutDepthMm / (overrides.stepDownMm ?? cfg.stepDownMm)));

  // تَب فقط برای برش عبوری لازم است تا قطعه هنگام آخرین پله جدا نشود
  const length = Number(part.length ?? part.height ?? 0);
  const width = Number(part.width ?? 0);
  const maxSide = Math.max(length, width);
  const tabCount = maxSide >= 600 ? 3 : maxSide >= 300 ? 2 : 1;

  // فاصله بین قطعات روی ورق = قطر ابزار + اضافی
  const spacingMm = (overrides.bitDiameter ?? cfg.bitDiameter) + cfg.spacingExtraMm;

  // عملیات سوراخ‌کاری — از مدل صریح قطعه یا قانون گازور لولا
  const holeOps = [];
  if (Array.isArray(part.holes)) {
    part.holes.forEach((h) => {
      holeOps.push({ x: h.x, y: h.y, d: h.d, depth: h.depth ?? 'عبور', fromSide: h.fromSide || 'F' });
    });
  } else if (part.hasHingeDrill) {
    holeOps.push({ x: null, y: null, d: cfg.hingeCupDiameter, depth: cfg.hingeCupDepth, fromSide: 'B' });
  }

  // عملیات شیار — ابزار باید از عرض شیار کوچکتر یا مساوی باشد
  const grooveOps = (part.grooves || []).map((g) => ({
    width: g.width,
    depth: g.depth,
    bitDiameter: Math.min(cfg.bitDiameter, g.width),
    path: g.path || null,
  }));

  // عملیات برش داخلی / حجم منفی (Boolean Cutouts)
  const cutoutOps = (part.cutouts || []).map((c) => {
    if (c.shape === 'circle') {
      holeOps.push({
        x: c.xMm,
        y: c.yMm,
        d: c.diameterMm || c.widthMm || 60,
        depth: c.throughCut === false ? (c.pocketDepthMm || c.depthMm || 8) : 'عبور',
        fromSide: 'F',
        label: c.label,
      });
    }
    return {
      id: c.id,
      shape: c.shape || 'rect',
      shapeKind: c.shapeKind || c.shape || 'rect',
      label: c.label || 'برش داخلی',
      xMm: c.xMm || 0,
      yMm: c.yMm || 0,
      widthMm: c.widthMm || 0,
      heightMm: c.heightMm || 0,
      diameterMm: c.diameterMm || 0,
      throughCut: c.throughCut !== false,
      pocketDepthMm: c.throughCut === false ? (c.pocketDepthMm ?? c.depthMm ?? 8) : null,
      hasPrimitives: Array.isArray(c.primitives) && c.primitives.length > 0,
    };
  });

  if (part.partType === 'cnc_positive_volume' || (Array.isArray(part.cncPrimitives) && part.cncPrimitives.length > 0)) {
    cutoutOps.push({
      id: part.id || 'pos_relief',
      shape: 'positive_relief',
      label: part.name || 'حجم مثبت CNC',
      xMm: 0,
      yMm: 0,
      widthMm: width,
      heightMm: length,
      throughCut: true,
      pocketDepthMm: null,
      hasPrimitives: true,
    });
  }

  if (Array.isArray(part.cncOps)) {
    for (const op of part.cncOps) {
      if (op.type === 'hinge_cup_35' || op.type === 'handle_drill' || op.type === 'system32_pin') {
        holeOps.push({
          x: op.xMm,
          y: op.yMm,
          d: op.diameterMm || 5,
          depth: op.depthMm || 12,
          fromSide: op.type === 'hinge_cup_35' ? 'B' : 'F',
        });
      }
    }
  }

  const feedNote =
    passes > 1
      ? `برش عبوری ${cutDepthMm}mm در ${passes} پله (هر پله ${(cutDepthMm / passes).toFixed(1)}mm) با فریز ${(overrides.bitDiameter ?? cfg.bitDiameter)}mm`
      : `برش عبوری ${cutDepthMm}mm تک‌پله با فریز ${(overrides.bitDiameter ?? cfg.bitDiameter)}mm`;

  return {
    bitDiameter: overrides.bitDiameter ?? cfg.bitDiameter,
    cutDepthMm: Number(cutDepthMm.toFixed(2)),
    passes,
    stepDownMm: overrides.stepDownMm ?? cfg.stepDownMm,
    tabs: tabCount,
    tabLengthMm: 8,
    spacingMm,
    holeOps,
    grooveOps,
    cutoutOps,
    feedNote,
  };
}

/**
 * خوشه‌بندی قطعات یکسان بر اساس ابعاد (و کانتور در صورت وجود).
 * هم لیست خام (با فیلد count) و هم لیست باز‌شده را می‌پذیرد —
 * تعداد هر گروه = مجموع فیلد count ردیف‌ها.
 * خروجی گروه‌ها مرتب بر اساس بیشترین تعداد — برای پیشنهاد «۲۰ درب هم‌شکل».
 */
export function clusterIdenticalParts(partsList = []) {
  const groups = new Map();
  partsList.forEach((p) => {
    const w = Math.round(Number(p.width ?? p.w ?? 0));
    const h = Math.round(Number(p.height ?? p.length ?? p.h ?? 0));
    const shapeKey = Array.isArray(p.contour) ? p.contour.length : 'rect';
    const key = `${w}x${h}x${shapeKey}`;
    if (!groups.has(key)) {
      groups.set(key, { key, width: w, height: h, shapeKey, count: 0, sample: p, names: new Set() });
    }
    const g = groups.get(key);
    g.count += Math.max(1, Number(p.count) || 1);
    g.names.add(p.name || p.id);
  });

  return [...groups.values()]
    .map((g) => ({ ...g, names: [...g.names] }))
    .sort((a, b) => b.count - a.count);
}

/**
 * پیشنهاد چیدمان گرید یک گروه یکسان روی ورق (قبل از بهینه‌ساز عمومی).
 * هم حالت بدون چرخش و هم با چرخش ۹۰ درجه بررسی می‌شود و بهره‌ورتر پیشنهاد می‌شود.
 *
 * @returns {columns, rows, perSheet, sheetsNeeded, coveragePercent, rotated, fitsSheet}
 */
export function suggestGridNesting(group, sheetWidth, sheetHeight, kerf = 4, trim = 10, spacingMm = 8) {
  const usableW = sheetWidth - trim * 2;
  const usableH = sheetHeight - trim * 2;
  const gap = kerf + spacingMm;

  const attempt = (w, h, rotated) => {
    const columns = Math.floor((usableW + gap) / (w + gap));
    const rowsCount = Math.floor((usableH + gap) / (h + gap));
    if (columns < 1 || rowsCount < 1) return null;
    const perSheet = columns * rowsCount;
    return { columns, rows: rowsCount, perSheet, rotated };
  };

  const normal = attempt(group.width, group.height, false);
  const rotated = attempt(group.height, group.width, true);
  const best = [normal, rotated].filter(Boolean).sort((a, b) => b.perSheet - a.perSheet)[0];

  if (!best) {
    return { fitsSheet: false, columns: 0, rows: 0, perSheet: 0, sheetsNeeded: 0, coveragePercent: 0, rotated: false };
  }

  const sheetsNeeded = Math.ceil(group.count / best.perSheet);
  const partArea = group.width * group.height;
  const coveragePercent = Number(((best.perSheet * partArea) / (sheetWidth * sheetHeight) * 100).toFixed(1));

  return {
    fitsSheet: true,
    columns: best.columns,
    rows: best.rows,
    perSheet: best.perSheet,
    sheetsNeeded,
    coveragePercent,
    rotated: best.rotated,
    spacingMm,
  };
}

/**
 * تحلیل کامل CNC برای نتیجه نستینگ: به هر ورق، پارامترهای CNC قطعاتش را می‌چسباند
 * و خلاصه ابزار لازم (مته/فریز) را برمی‌گرداند.
 */
export function analyzeSheetsForCnc(nestingResult, material = null, overrides = {}) {
  if (!nestingResult?.sheets) return null;

  const toolSummary = new Map();
  const sheets = nestingResult.sheets.map((sheet) => ({
    ...sheet,
    parts: sheet.parts.map((p) => {
      const cnc = computeCncParams(p, material, overrides);
      // ثبت ابزار مورد نیاز در خلاصه
      const bitKey = `فریز ${cnc.bitDiameter}mm`;
      toolSummary.set(bitKey, (toolSummary.get(bitKey) || 0) + 1);
      cnc.holeOps.forEach((h) => {
        const drillKey = `مته ⌀${h.d}mm`;
        toolSummary.set(drillKey, (toolSummary.get(drillKey) || 0) + 1);
      });
      cnc.grooveOps.forEach((g) => {
        const grooveKey = `فریز شیار ${g.bitDiameter}mm`;
        toolSummary.set(grooveKey, (toolSummary.get(grooveKey) || 0) + 1);
      });
      return { ...p, cnc };
    }),
  }));

  return {
    sheets,
    tools: [...toolSummary.entries()].map(([tool, count]) => ({ tool, count })),
    totalHoleOps: nestingResult.sheets.reduce(
      (sum, s) => sum + s.parts.reduce((a, p) => a + computeCncParams(p, material, overrides).holeOps.length, 0),
      0
    ),
  };
}
