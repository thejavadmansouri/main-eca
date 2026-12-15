/**
 * Iran Kitchen & Cabinetry Design Rules Engine.
 *
 * Provides:
 *  - Complete Iranian cabinetry & kitchen ergonomics/safety standard defaults
 *  - Project-level rules CRUD (add, edit, toggle, increment/decrement, delete, reset)
 *  - Per-unit / per-part custom rules & overrides
 *  - Copy Rules / Paste Rules between units
 *  - Real-time violation evaluation & live ergonomics / work triangle summary
 */

import { unitPlanRect } from './roomGeometry.js';

export const RULE_CATEGORIES = [
  { id: 'ergonomics', labelFa: 'ارگونومی و فاصله لوازم' },
  { id: 'safety', labelFa: 'ایمنی گاز و حرارت' },
  { id: 'dimensions', labelFa: 'ابعاد استاندارد ایران' },
  { id: 'hardware', labelFa: 'یراق‌آلات و ریل' },
  { id: 'custom', labelFa: 'قانون سفارشی' },
];

export const DEFAULT_IRAN_DESIGN_RULES = [
  {
    id: 'IR_SINK_STOVE_MIN_DIST',
    code: 'IR_SINK_STOVE_MIN_DIST',
    category: 'ergonomics',
    titleFa: 'حداقل فاصلهٔ سینک تا اجاق گاز',
    descriptionFa: 'فاصلهٔ استاندارد فضای آماده‌سازی بین سینک ظرفشویی و اجاق گاز در آشپزخانه ایران',
    metric: 'sink_stove_min_mm',
    valueMm: 600,
    minMm: 300,
    maxMm: 1800,
    stepMm: 50,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_FRIDGE_STOVE_MIN_DIST',
    code: 'IR_FRIDGE_STOVE_MIN_DIST',
    category: 'safety',
    titleFa: 'حداقل فاصلهٔ یخچال تا اجاق گاز / فر',
    descriptionFa: 'جلوگیری از انتقال حرارت اجاق و فر به کمپرسور یخچال',
    metric: 'fridge_stove_min_mm',
    valueMm: 300,
    minMm: 100,
    maxMm: 1500,
    stepMm: 50,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_HOOD_TO_STOVE_MIN',
    code: 'IR_HOOD_TO_STOVE_MIN',
    category: 'safety',
    titleFa: 'حداقل ارتفاع هود از روی صفحهٔ گاز',
    descriptionFa: 'ارتفاع استاندارد نصب هود بالای اجاق گاز (۶۵۰ تا ۷۵۰ میلی‌متر)',
    metric: 'hood_clearance_min_mm',
    valueMm: 650,
    minMm: 550,
    maxMm: 900,
    stepMm: 10,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_HOOD_WIDTH_MATCH',
    code: 'IR_HOOD_WIDTH_MATCH',
    category: 'ergonomics',
    titleFa: 'تناسب عرض هود با عرض اجاق گاز',
    descriptionFa: 'عرض یونیت هود نباید از عرض یونیت اجاق گاز کمتر باشد',
    metric: 'hood_width_min_delta_mm',
    valueMm: 0,
    minMm: 0,
    maxMm: 300,
    stepMm: 50,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_DISHWASHER_SINK_MAX_DIST',
    code: 'IR_DISHWASHER_SINK_MAX_DIST',
    category: 'ergonomics',
    titleFa: 'حداکثر فاصلهٔ ماشین ظرفشویی تا سینک',
    descriptionFa: 'محدودیت شلنگ فاضلاب و دسترسی لوله‌کشی ظرفشویی کنار سینک',
    metric: 'dishwasher_sink_max_mm',
    valueMm: 1200,
    minMm: 600,
    maxMm: 2500,
    stepMm: 100,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_COUNTERTOP_HEIGHT_MIN',
    code: 'IR_COUNTERTOP_HEIGHT_MIN',
    category: 'dimensions',
    titleFa: 'حداقل ارتفاع صفحهٔ رویه زمینی',
    descriptionFa: 'ارتفاع استاندارد صفحهٔ کابینت زمینی ایران (۸۵۰ تا ۹۲۰ میلی‌متر)',
    metric: 'countertop_height_min_mm',
    valueMm: 850,
    minMm: 750,
    maxMm: 950,
    stepMm: 10,
    severity: 'info',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_COUNTERTOP_HEIGHT_MAX',
    code: 'IR_COUNTERTOP_HEIGHT_MAX',
    category: 'dimensions',
    titleFa: 'حداکثر ارتفاع صفحهٔ رویه زمینی',
    descriptionFa: 'سقف ارگونومیک ارتفاع کابینت زمینی در استاندارد ایران',
    metric: 'countertop_height_max_mm',
    valueMm: 920,
    minMm: 850,
    maxMm: 1050,
    stepMm: 10,
    severity: 'info',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_WALL_MOUNT_MIN_GAP',
    code: 'IR_WALL_MOUNT_MIN_GAP',
    category: 'dimensions',
    titleFa: 'حداقل فضای بین‌کابینتی (زمینی تا هوایی)',
    descriptionFa: 'فاصلهٔ استاندارد بین صفحهٔ زمینی و کف کابینت هوایی (۵۰۰ تا ۶۰۰ میلی‌متر)',
    metric: 'backsplash_gap_min_mm',
    valueMm: 500,
    minMm: 400,
    maxMm: 700,
    stepMm: 10,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_GAS_VALVE_ACCESS',
    code: 'IR_GAS_VALVE_ACCESS',
    category: 'safety',
    titleFa: 'حریم ایمنی و دسترسی شیر گاز',
    descriptionFa: 'حداقل فاصلهٔ آزاد اطراف شیر گاز و منع حبس پشت کشو یا لوازم توکار',
    metric: 'gas_valve_clearance_mm',
    valueMm: 50,
    minMm: 25,
    maxMm: 200,
    stepMm: 5,
    severity: 'blocker',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_STOVE_SIDE_MIN_WIDTH',
    code: 'IR_STOVE_SIDE_MIN_WIDTH',
    category: 'safety',
    titleFa: 'حداقل عرض کابینت ایمن کنار اجاق گاز',
    descriptionFa: 'حداقل عرض فضای کار ایمن در مجاورت شعلهٔ گاز (۳۰۰ میلی‌متر)',
    metric: 'stove_side_min_width_mm',
    valueMm: 300,
    minMm: 150,
    maxMm: 600,
    stepMm: 50,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_DRAWER_RUNNER_WIDTH_BLUM',
    code: 'IR_DRAWER_RUNNER_WIDTH_BLUM',
    category: 'hardware',
    titleFa: 'آستانهٔ عرض کشو برای ریل بلوم سنگین',
    descriptionFa: 'کشوهای عریض‌تر از این مقدار نیازمند ریل تاندوم‌باکس/لگراباکس (نه ساچمه‌ای ساده)',
    metric: 'drawer_blum_threshold_mm',
    valueMm: 600,
    minMm: 450,
    maxMm: 1200,
    stepMm: 50,
    severity: 'info',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'IR_OVEN_VENT_VOID',
    code: 'IR_OVEN_VENT_VOID',
    category: 'safety',
    titleFa: 'فضای تهویهٔ پشت کمد فر و مایکروویو',
    descriptionFa: 'حداقل عمق آزاد پشت کمد فر جهت تخلیهٔ گرما',
    metric: 'oven_vent_void_mm',
    valueMm: 50,
    minMm: 30,
    maxMm: 150,
    stepMm: 10,
    severity: 'warning',
    enabled: true,
    builtIn: true,
  },
];

export function createDefaultIranRules() {
  return DEFAULT_IRAN_DESIGN_RULES.map((r) => ({ ...r }));
}

export function normalizeDesignRules(rawRules) {
  if (!Array.isArray(rawRules) || rawRules.length === 0) {
    return createDefaultIranRules();
  }
  const byId = new Map();
  for (const r of rawRules) {
    if (!r || typeof r !== 'object' || !r.id) continue;
    byId.set(r.id, {
      id: String(r.id),
      code: String(r.code || r.id),
      category: r.category || 'custom',
      titleFa: r.titleFa || r.title || 'قانون طراحی',
      descriptionFa: r.descriptionFa || '',
      metric: r.metric || 'custom_unit_min_width_mm',
      valueMm: Number.isFinite(Number(r.valueMm)) ? Number(r.valueMm) : 0,
      minMm: Number.isFinite(Number(r.minMm)) ? Number(r.minMm) : 0,
      maxMm: Number.isFinite(Number(r.maxMm)) ? Number(r.maxMm) : 5000,
      stepMm: Number.isFinite(Number(r.stepMm)) ? Math.max(1, Number(r.stepMm)) : 10,
      severity: r.severity === 'blocker' || r.severity === 'info' ? r.severity : 'warning',
      enabled: r.enabled !== false,
      builtIn: Boolean(r.builtIn),
      targetUnitType: r.targetUnitType || null,
    });
  }
  return [...byId.values()];
}

export function classifyUnitRole(unit) {
  if (!unit) return 'other';
  const ut = String(unit.unitType || '').toLowerCase();
  const title = String(unit.title || '');
  if (ut.includes('sink') || title.includes('سینک')) return 'sink';
  if (
    ut.includes('stove') ||
    ut.includes('hob') ||
    ut.includes('cook') ||
    Boolean(unit.hasGasHob) ||
    (!title.includes('کنار') && !title.includes('بالای') && (title.includes('گاز') || title.includes('اجاق')))
  ) {
    return 'stove';
  }
  if (ut.includes('hood') || title.includes('هود')) return 'hood';
  if (ut.includes('fridge') || title.includes('یخچال')) return 'fridge';
  if (ut.includes('dishwasher') || title.includes('ظرفشویی')) return 'dishwasher';
  if (ut.includes('oven') || title.includes('فر')) return 'oven';
  if (ut.includes('drawer') || Number(unit.drawerCount) > 0) return 'drawer';
  return 'other';
}

function centerDistance2D(pA, pB, layout = null) {
  if (!pA || !pB) return null;
  const uA = pA.unit || pA;
  const uB = pB.unit || pB;
  if (layout) {
    const rA = unitPlanRect({ ...uA, ...pA }, layout, uA.category || 'base');
    const rB = unitPlanRect({ ...uB, ...pB }, layout, uB.category || 'base');
    if (rA && rB) {
      const ax = rA.x + rA.width / 2;
      const ay = rA.y + rA.height / 2;
      const bx = rB.x + rB.width / 2;
      const by = rB.y + rB.height / 2;
      return Math.round(Math.hypot(bx - ax, by - ay));
    }
  }
  const ax = Number(pA.planX ?? pA.centerXMm ?? 0);
  const ay = Number(pA.planY ?? pA.centerYMm ?? 0);
  const bx = Number(pB.planX ?? pB.centerXMm ?? 0);
  const by = Number(pB.planY ?? pB.centerYMm ?? 0);
  return Math.round(Math.hypot(bx - ax, by - ay));
}

function edgeDistanceSameWall(pA, pB, layout = null) {
  if (!pA || !pB) return null;
  const uA = pA.unit || pA;
  const uB = pB.unit || pB;
  const sideA = uA.category === 'island' ? 'island' : (pA.wallSide || 'back');
  const sideB = uB.category === 'island' ? 'island' : (pB.wallSide || 'back');
  if (sideA !== 'island' && sideA === sideB && Number.isFinite(pA.startMm) && Number.isFinite(pB.startMm)) {
    const endA = pA.startMm + (Number(uA.width) || 0);
    const endB = pB.startMm + (Number(uB.width) || 0);
    if (endA <= pB.startMm) return Math.round(pB.startMm - endA);
    if (endB <= pA.startMm) return Math.round(pA.startMm - endB);
    return 0;
  }
  if (layout) {
    const rA = unitPlanRect({ ...uA, ...pA }, layout, uA.category || 'base');
    const rB = unitPlanRect({ ...uB, ...pB }, layout, uB.category || 'base');
    if (rA && rB) {
      const dx = Math.max(0, Math.max(rA.x - (rB.x + rB.width), rB.x - (rA.x + rA.width)));
      const dy = Math.max(0, Math.max(rA.y - (rB.y + rB.height), rB.y - (rA.y + rA.height)));
      return Math.round(Math.hypot(dx, dy));
    }
  }
  const d = centerDistance2D(pA, pB, layout);
  if (d === null) return null;
  const halfWidths = ((Number(uA.width) || 600) + (Number(uB.width) || 600)) / 2;
  return Math.max(0, Math.round(d - halfWidths));
}

/**
 * Evaluates live kitchen ergonomics (Work Triangle + key appliance distances).
 */
export function computeKitchenErgonomics(layout) {
  const allPlacements = [
    ...(layout?.floorPlacements || []),
    ...(layout?.islandPlacements || []),
  ];
  const sink = allPlacements.find((p) => classifyUnitRole(p.unit || p) === 'sink');
  const stove = allPlacements.find((p) => classifyUnitRole(p.unit || p) === 'stove');
  const fridge = allPlacements.find((p) => classifyUnitRole(p.unit || p) === 'fridge');
  const dishwasher = allPlacements.find((p) => classifyUnitRole(p.unit || p) === 'dishwasher');

  const sinkToStoveMm = sink && stove ? edgeDistanceSameWall(sink, stove, layout) : null;
  const stoveToFridgeMm = stove && fridge ? edgeDistanceSameWall(stove, fridge, layout) : null;
  const sinkToFridgeMm = sink && fridge ? edgeDistanceSameWall(sink, fridge, layout) : null;
  const dishwasherToSinkMm = dishwasher && sink ? edgeDistanceSameWall(dishwasher, sink, layout) : null;

  const leg1 = sink && stove ? centerDistance2D(sink, stove, layout) : null;
  const leg2 = stove && fridge ? centerDistance2D(stove, fridge, layout) : null;
  const leg3 = sink && fridge ? centerDistance2D(sink, fridge, layout) : null;
  const trianglePerimeterMm = leg1 !== null && leg2 !== null && leg3 !== null
    ? leg1 + leg2 + leg3
    : null;
  const triangleStatus = trianglePerimeterMm === null
    ? 'incomplete'
    : trianglePerimeterMm < 3600
      ? 'too_tight'
      : trianglePerimeterMm > 7900
        ? 'too_wide'
        : 'optimal';

  return {
    hasSink: Boolean(sink),
    hasStove: Boolean(stove),
    hasFridge: Boolean(fridge),
    hasDishwasher: Boolean(dishwasher),
    sinkToStoveMm,
    stoveToFridgeMm,
    sinkToFridgeMm,
    dishwasherToSinkMm,
    trianglePerimeterMm,
    triangleStatus,
  };
}

/**
 * Evaluates both project-level Iran/custom design rules and per-unit custom rules.
 * Returns normalized validation issues compatible with `designValidation.js`.
 */
export function evaluateIranDesignRules({ wallUnits = [], room = {}, layout = null }) {
  const issues = [];
  const rules = normalizeDesignRules(room.designRules);
  const byMetric = new Map();
  for (const r of rules) {
    if (r.enabled) byMetric.set(r.metric, r);
  }

  const floorPlacements = (layout?.floorPlacements || []).map((p) => (p.unit ? p : { ...p, unit: p }));
  const wallPlacements = (layout?.wallPlacements || []).map((p) => (p.unit ? p : { ...p, unit: p }));
  const islandPlacements = (layout?.islandPlacements || []).map((p) => (p.unit ? p : { ...p, unit: p }));
  const allFloor = [...floorPlacements, ...islandPlacements];

  const sinks = allFloor.filter((p) => classifyUnitRole(p.unit) === 'sink');
  const stoves = allFloor.filter((p) => classifyUnitRole(p.unit) === 'stove');
  const fridges = allFloor.filter((p) => classifyUnitRole(p.unit) === 'fridge');
  const dishwashers = allFloor.filter((p) => classifyUnitRole(p.unit) === 'dishwasher');
  const ovens = allFloor.filter((p) => classifyUnitRole(p.unit) === 'oven');
  const hoods = wallPlacements.filter((p) => classifyUnitRole(p.unit) === 'hood');

  const pushRuleIssue = (rule, title, message, unitIds = [], meta = {}) => {
    issues.push({
      id: `iran_rule_${rule.id}_${unitIds.join('_') || 'global'}`,
      severity: rule.severity,
      code: rule.code || rule.id,
      title,
      message,
      unitIds,
      meta: { ruleId: rule.id, thresholdMm: rule.valueMm, ...meta },
    });
  };

  // 1. Sink to Stove minimum distance
  const rSinkStove = byMetric.get('sink_stove_min_mm');
  if (rSinkStove && sinks.length > 0 && stoves.length > 0) {
    for (const s of sinks) {
      for (const st of stoves) {
        const dist = edgeDistanceSameWall(s, st, layout);
        if (dist !== null && dist < rSinkStove.valueMm) {
          pushRuleIssue(
            rSinkStove,
            `فاصلهٔ سینک تا گاز (${dist}mm) کمتر از استاندارد (${rSinkStove.valueMm}mm)`,
            `طبق استاندارد طراحی ایران، حداقل ${rSinkStove.valueMm} میلی‌متر فضای کار بین سینک و اجاق گاز لازم است.`,
            [s.unit.id, st.unit.id],
            { actualMm: dist },
          );
        }
      }
    }
  }

  // 2. Fridge to Stove/Oven minimum distance
  const rFridgeStove = byMetric.get('fridge_stove_min_mm');
  if (rFridgeStove && fridges.length > 0 && (stoves.length > 0 || ovens.length > 0)) {
    for (const f of fridges) {
      for (const heat of [...stoves, ...ovens]) {
        const dist = edgeDistanceSameWall(f, heat, layout);
        if (dist !== null && dist < rFridgeStove.valueMm) {
          pushRuleIssue(
            rFridgeStove,
            `فاصلهٔ یخچال تا منبع حرارت (${dist}mm) کمتر از ${rFridgeStove.valueMm}mm`,
            `برای ایمنی و طول عمر کمپرسور یخچال، حداقل ${rFridgeStove.valueMm} میلی‌متر فاصله از گاز/فر رعایت کنید.`,
            [f.unit.id, heat.unit.id],
            { actualMm: dist },
          );
        }
      }
    }
  }

  // 3. Hood clearance above stove & width match
  const rHoodMin = byMetric.get('hood_clearance_min_mm');
  const rHoodW = byMetric.get('hood_width_min_delta_mm');
  const wallMountBottom = Number(room.wallMountHeightMm) || 1450;
  for (const st of stoves) {
    const baseTop = Number(st.unit.height) || 850;
    for (const hd of hoods) {
      if ((hd.wallSide || 'back') !== (st.wallSide || 'back')) continue;
      const hoodBottom = Number(hd.unit.mountHeightMm ?? wallMountBottom) || 1450;
      const gap = Math.round(hoodBottom - baseTop);
      if (rHoodMin && gap < rHoodMin.valueMm) {
        pushRuleIssue(
          rHoodMin,
          `ارتفاع هود از روی گاز (${gap}mm) کمتر از حداقل استاندارد (${rHoodMin.valueMm}mm)`,
          `ارتفاع نصب هوایی را افزایش دهید تا حداقل ${rHoodMin.valueMm} میلی‌متر فاصله بالای شعله حفظ شود.`,
          [hd.unit.id, st.unit.id],
          { actualMm: gap },
        );
      }
      if (rHoodW && Number(hd.unit.width) < Number(st.unit.width) + rHoodW.valueMm) {
        pushRuleIssue(
          rHoodW,
          `عرض هود (${hd.unit.width}mm) کمتر از عرض اجاق گاز (${st.unit.width}mm)`,
          'برای مکش مناسب، عرض یونیت هود حداقل باید برابر عرض اجاق گاز باشد.',
          [hd.unit.id, st.unit.id],
        );
      }
    }
  }

  // 4. Dishwasher to Sink maximum distance
  const rDwSink = byMetric.get('dishwasher_sink_max_mm');
  if (rDwSink && dishwashers.length > 0 && sinks.length > 0) {
    for (const dw of dishwashers) {
      let bestDist = Infinity;
      let nearestSink = sinks[0];
      for (const s of sinks) {
        const d = edgeDistanceSameWall(dw, s, layout);
        if (d !== null && d < bestDist) {
          bestDist = d;
          nearestSink = s;
        }
      }
      if (Number.isFinite(bestDist) && bestDist > rDwSink.valueMm) {
        pushRuleIssue(
          rDwSink,
          `فاصلهٔ ظرفشویی تا سینک (${bestDist}mm) بیش از حد مجاز (${rDwSink.valueMm}mm)`,
          `ماشین ظرفشویی را نزدیک‌تر به سینک قرار دهید تا لوله‌کشی آب و فاضلاب استاندارد باشد.`,
          [dw.unit.id, nearestSink.unit.id],
          { actualMm: bestDist },
        );
      }
    }
  }

  // 5. Base countertop height range (min/max) & backsplash gap
  const rTopMin = byMetric.get('countertop_height_min_mm');
  const rTopMax = byMetric.get('countertop_height_max_mm');
  const rBacksplash = byMetric.get('backsplash_gap_min_mm');
  for (const p of allFloor) {
    const u = p.unit;
    if (u.category === 'tall' || Number(u.height) >= 1600) continue;
    const h = Number(u.height) || 850;
    const isIsland = u.category === 'island';
    const topHeight = isIsland ? h : h + (room.countertopEnabled !== false ? 32 : 0);
    if (rTopMin && topHeight < rTopMin.valueMm) {
      pushRuleIssue(
        rTopMin,
        `ارتفاع صفحهٔ یونیت «${u.title || u.id}» (${topHeight}mm) کمتر از ${rTopMin.valueMm}mm`,
        `ارتفاع استاندارد صفحهٔ رویه در ایران بین ${rTopMin.valueMm} تا 920 میلی‌متر است.`,
        [u.id],
        { actualMm: topHeight },
      );
    }
    if (rTopMax && topHeight > rTopMax.valueMm) {
      pushRuleIssue(
        rTopMax,
        `ارتفاع صفحهٔ یونیت «${u.title || u.id}» (${topHeight}mm) بیشتر از ${rTopMax.valueMm}mm`,
        `ارتفاع بیش از ${rTopMax.valueMm} میلی‌متر برای کار روزمره ارگونومیک نیست.`,
        [u.id],
        { actualMm: topHeight },
      );
    }
    if (rBacksplash && !isIsland && wallPlacements.length > 0) {
      const gap = Math.round(wallMountBottom - topHeight);
      if (gap < rBacksplash.valueMm) {
        pushRuleIssue(
          rBacksplash,
          `فضای بین‌کابینتی (${gap}mm) کمتر از حداقل ${rBacksplash.valueMm}mm`,
          `فاصلهٔ صفحهٔ زمینی تا کف هوایی روی «${u.title || u.id}» کمتر از استاندارد است.`,
          [u.id],
          { actualMm: gap },
        );
      }
    }
  }

  // 6. Stove adjacent cabinet minimum width
  const rStoveSide = byMetric.get('stove_side_min_width_mm');
  if (rStoveSide && stoves.length > 0) {
    for (const st of stoves) {
      const sameWall = floorPlacements
        .filter((p) => (p.wallSide || 'back') === (st.wallSide || 'back'))
        .sort((a, b) => a.startMm - b.startMm);
      const idx = sameWall.findIndex((p) => p.unit.id === st.unit.id);
      const neighbors = [sameWall[idx - 1], sameWall[idx + 1]].filter(Boolean);
      for (const nb of neighbors) {
        if (Number(nb.unit.width) < rStoveSide.valueMm) {
          pushRuleIssue(
            rStoveSide,
            `عرض کابینت کنار گاز «${nb.unit.title || nb.unit.id}» (${nb.unit.width}mm) کمتر از ${rStoveSide.valueMm}mm`,
            `حداقل عرض مجاز کنار اجاق گاز برای ایمنی قابلمه و دستهٔ ظروف ${rStoveSide.valueMm} میلی‌متر است.`,
            [nb.unit.id, st.unit.id],
            { actualMm: nb.unit.width },
          );
        }
      }
    }
  }

  // 7. Drawer runner threshold (Blum heavy box vs ball-bearing)
  const rDrawerBlum = byMetric.get('drawer_blum_threshold_mm');
  if (rDrawerBlum) {
    for (const u of wallUnits) {
      if (classifyUnitRole(u) === 'drawer' && Number(u.width) > rDrawerBlum.valueMm && u.runnerType !== 'blum_tandembox' && u.runnerType !== 'blum_legrabox') {
        pushRuleIssue(
          rDrawerBlum,
          `پیشنهاد ریل بلوم سنگین برای کشوی عریض «${u.title || u.id}» (${u.width}mm)`,
          `برای کشوی عریض‌تر از ${rDrawerBlum.valueMm} میلی‌متر استفاده از ریل باکس بلوم به‌جای ریل ساچمه‌ای توصیه می‌شود.`,
          [u.id],
          { actualMm: u.width },
        );
      }
    }
  }

  // 8. Oven ventilation void
  const rOvenVent = byMetric.get('oven_vent_void_mm');
  if (rOvenVent) {
    for (const ov of ovens) {
      const voidMm = Number(ov.unit.serviceVoidMm ?? 0);
      if (voidMm < rOvenVent.valueMm) {
        pushRuleIssue(
          rOvenVent,
          `فضای تهویهٔ پشت کمد فر «${ov.unit.title || ov.unit.id}» (${voidMm}mm) کمتر از ${rOvenVent.valueMm}mm`,
          `برای جلوگیری از داغ شدن بدنه، فضای تهویه (serviceVoidMm) پشت کمد فر را حداقل ${rOvenVent.valueMm} میلی‌متر تنظیم کنید.`,
          [ov.unit.id],
          { actualMm: voidMm },
        );
      }
    }
  }

  // 9. Gas valve clearance rule
  const rGasClear = byMetric.get('gas_valve_clearance_mm');
  if (rGasClear && Array.isArray(room.utilities)) {
    for (const ut of room.utilities) {
      if (ut.kind === 'gas_pipe' && ut.hasValve && Number(ut.clearanceMm ?? 25) < rGasClear.valueMm) {
        pushRuleIssue(
          rGasClear,
          `حریم دسترسی شیر گاز «${ut.label || ut.id}» (${ut.clearanceMm ?? 25}mm) کمتر از ${rGasClear.valueMm}mm`,
          `فاصلهٔ ایمنی اطراف شیر گاز باید حداقل ${rGasClear.valueMm} میلی‌متر باشد.`,
          [],
          { utilityId: ut.id, actualMm: ut.clearanceMm ?? 25 },
        );
      }
    }
  }

  // 10. Custom project-level & per-unit rules (width/height/depth/plinth min/max checks)
  const checkCustomRuleOnUnit = (rule, u) => {
    if (!rule.enabled) return;
    const val = Number(rule.valueMm) || 0;
    if (rule.targetUnitType && rule.targetUnitType !== u.unitType && rule.targetUnitType !== u.category) return;
    if (rule.metric === 'custom_unit_min_width_mm' && Number(u.width) < val) {
      pushRuleIssue(rule, `${rule.titleFa}: «${u.title || u.id}» (${u.width}mm < ${val}mm)`, rule.descriptionFa || 'تخطی از حداقل عرض مجاز', [u.id], { actualMm: u.width });
    } else if (rule.metric === 'custom_unit_max_width_mm' && Number(u.width) > val) {
      pushRuleIssue(rule, `${rule.titleFa}: «${u.title || u.id}» (${u.width}mm > ${val}mm)`, rule.descriptionFa || 'تخطی از حداکثر عرض مجاز', [u.id], { actualMm: u.width });
    } else if (rule.metric === 'custom_unit_min_depth_mm' && Number(u.depth) < val) {
      pushRuleIssue(rule, `${rule.titleFa}: «${u.title || u.id}» (${u.depth}mm < ${val}mm)`, rule.descriptionFa || 'تخطی از حداقل عمق مجاز', [u.id], { actualMm: u.depth });
    } else if (rule.metric === 'custom_unit_min_height_mm' && Number(u.height) < val) {
      pushRuleIssue(rule, `${rule.titleFa}: «${u.title || u.id}» (${u.height}mm < ${val}mm)`, rule.descriptionFa || 'تخطی از حداقل ارتفاع مجاز', [u.id], { actualMm: u.height });
    } else if (rule.metric === 'custom_plinth_height_mm' && u.category !== 'wall' && Math.abs((Number(u.plinthHeightMm ?? 100)) - val) > 1) {
      pushRuleIssue(rule, `${rule.titleFa}: ارتفاع پایه «${u.title || u.id}» (${u.plinthHeightMm ?? 100}mm ≠ ${val}mm)`, rule.descriptionFa || 'عدم تطابق ارتفاع پایه با قانون', [u.id], { actualMm: u.plinthHeightMm ?? 100 });
    }
  };

  const customProjectRules = rules.filter((r) => !r.builtIn && r.enabled);
  for (const r of customProjectRules) {
    for (const u of wallUnits) checkCustomRuleOnUnit(r, u);
  }
  for (const u of wallUnits) {
    const unitRules = Array.isArray(u.customRules) ? u.customRules : [];
    for (const r of unitRules) checkCustomRuleOnUnit(r, u);
  }

  return issues;
}

/**
 * Extracts a portable "Copy Rules" bundle from a unit so it can be pasted
 * onto one or multiple target units (`Paste Rules`).
 */
export function extractUnitRulesPayload(unit) {
  if (!unit) return null;
  return {
    sourceUnitId: unit.id,
    sourceTitle: unit.title || unit.id,
    copiedAt: Date.now(),
    plinthHeightMm: unit.plinthHeightMm ?? 100,
    doorStyle: unit.doorStyle || 'flat',
    doorMaterialId: unit.doorMaterialId || null,
    carcassMaterialId: unit.carcassMaterialId || null,
    handleStyle: unit.handleStyle || null,
    hingeSide: unit.hingeSide || 'left',
    doorSwing: unit.doorSwing || 'left',
    overlayMode: unit.overlayMode || 'full_overlay',
    shelvesCount: unit.shelvesCount ?? 1,
    drawerCount: unit.drawerCount ?? 0,
    edgeBanding: unit.edgeBanding ? JSON.parse(JSON.stringify(unit.edgeBanding)) : null,
    panelOverrides: unit.panelOverrides ? JSON.parse(JSON.stringify(unit.panelOverrides)) : null,
    interiorConfig: unit.interiorConfig ? JSON.parse(JSON.stringify(unit.interiorConfig)) : null,
    doorCorners: unit.doorCorners ? JSON.parse(JSON.stringify(unit.doorCorners)) : null,
    customRules: Array.isArray(unit.customRules)
      ? unit.customRules.map((r) => ({ ...r }))
      : [],
    hasUnderCabinetLed: Boolean(unit.hasUnderCabinetLed),
    ledConfig: unit.ledConfig ? { ...unit.ledConfig } : null,
    trimConfig: unit.trimConfig ? { ...unit.trimConfig } : null,
  };
}

/**
 * Applies a copied rules payload onto a target unit without overwriting identity/position.
 */
export function applyUnitRulesPayload(targetUnit, payload, sections = null) {
  if (!targetUnit || !payload) return targetUnit;
  const allow = (key) => !sections || sections.includes(key);
  const patch = {};
  if (allow('plinth') && targetUnit.category !== 'wall') {
    patch.plinthHeightMm = payload.plinthHeightMm;
  }
  if (allow('door')) {
    if (payload.doorStyle) patch.doorStyle = payload.doorStyle;
    if (payload.doorMaterialId) patch.doorMaterialId = payload.doorMaterialId;
    if (payload.handleStyle) patch.handleStyle = payload.handleStyle;
    if (payload.hingeSide) patch.hingeSide = payload.hingeSide;
    if (payload.doorSwing) patch.doorSwing = payload.doorSwing;
    if (payload.overlayMode) patch.overlayMode = payload.overlayMode;
    if (payload.doorCorners) patch.doorCorners = JSON.parse(JSON.stringify(payload.doorCorners));
  }
  if (allow('materials')) {
    if (payload.carcassMaterialId) patch.carcassMaterialId = payload.carcassMaterialId;
    if (payload.edgeBanding) patch.edgeBanding = JSON.parse(JSON.stringify(payload.edgeBanding));
    if (payload.panelOverrides) patch.panelOverrides = JSON.parse(JSON.stringify(payload.panelOverrides));
  }
  if (allow('interior')) {
    patch.shelvesCount = payload.shelvesCount;
    if (payload.interiorConfig) patch.interiorConfig = JSON.parse(JSON.stringify(payload.interiorConfig));
  }
  if (allow('rules')) {
    patch.customRules = Array.isArray(payload.customRules)
      ? payload.customRules.map((r) => ({ ...r }))
      : [];
  }
  if (allow('led_trim')) {
    patch.hasUnderCabinetLed = payload.hasUnderCabinetLed;
    if (payload.ledConfig) patch.ledConfig = { ...payload.ledConfig };
    if (payload.trimConfig) patch.trimConfig = { ...payload.trimConfig };
  }
  return { ...targetUnit, ...patch };
}
