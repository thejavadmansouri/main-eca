/**
 * 20 Cabinetry Design Tools Engine (4 Categories × 5 Tools = 20 Tools).
 * Pure, testable transformations & calculators wired to Zustand store, Cutlist, Pricing, and DXF/CNC.
 */

import { buildStandaloneColumnCoverParts } from './columnIntegrationEngine.js';
import { buildRoundedRectGeometry, normalizeRectCorners } from './cornerCurveEngine.js';
import { buildHoodChimneyNegativeVolume } from './booleanCutoutEngine.js';

export const CABINET_TOOL_CATALOG = [
  // Category 1: Smart Layout & Placement
  { id: 'smart_appliances', number: 1, category: 'layout', titleFa: 'جانمایی یک‌کلیکی لوازم کلیدی', descFa: 'چیدمان استاندارد سینک، گاز، یخچال، فر و ظرفشویی' },
  { id: 'column_auto_cover', number: 2, category: 'layout', titleFa: 'فیلر و کاور خودکار ستون', descFa: 'کاور ۴ طرفه ستون با بیرون‌زدگی و لقی دلخواه' },
  { id: 'smart_space_divider', number: 3, category: 'layout', titleFa: 'تقسیم‌کننده هوشمند فضای خالی', descFa: 'تقسیم فاصله بین دو یونیت یا تا دیوار به N یونیت هم‌عرض' },
  { id: 'mirror_array_clone', number: 4, category: 'layout', titleFa: 'آینه (Mirror) و کپی ردیفی', descFa: 'قرینه‌سازی و تکرار ردیفی با حفظ/معکوس جهت بازشو' },
  { id: 'align_stepper', number: 5, category: 'layout', titleFa: 'ترازکننده ارتفاع و پله‌ای کردن', descFa: 'هم‌ترازی ارتفاع یونیت‌ها یا پله‌ای کردن با گام دقیق' },

  // Category 2: Geometry, Cutouts & Special Forms
  { id: 'boolean_cutout', number: 6, category: 'geometry', titleFa: 'حجم منفی و سوراخ‌کاری آزاد', descFa: 'برش مستطیلی، دایره‌ای و چندضلعی متصل به CNC و هود' },
  { id: 'corner_curve_chamfer', number: 7, category: 'geometry', titleFa: 'کِروکن و پخ‌زن کنج با نقطه شروع قوس', descFa: 'کِرو مستقل هر گوشه جزیره، صفحه و درب با ARC واقعی' },
  { id: 'smart_corner_manager', number: 8, category: 'geometry', titleFa: 'مدیریت هوشمند کنج (L / کور / مجیک)', descFa: 'تبدیل به کنج L، کنج کور با فیلر یا مجیک‌کرنر' },
  { id: 'per_panel_editor', number: 9, category: 'geometry', titleFa: 'ویرایشگر تک‌تک ورق‌های یونیت', descFa: 'ضخامت ۱۶/۱۸/۲۵، جنس و رنگ مجزا برای هر وجه' },
  { id: 'skew_cabinet_cutter', number: 10, category: 'geometry', titleFa: 'برش اریب دیوار قناس', descFa: 'برش اریب بدنه و صفحه مطابق زاویه دیوار متصل به برش' },

  // Category 3: Doors, Interior & Trim
  { id: 'door_swing_switcher', number: 11, category: 'doors_interior', titleFa: 'سوییچر سریع بازشوی درب روی بوم', descFa: 'چپ، راست، دودرب، جکی بلوم Aventos یا پمپی' },
  { id: 'interior_organizer', number: 12, category: 'doors_interior', titleFa: 'چیدمان داخلی یونیت', descFa: 'طبقه، کشوی مخفی، جداکننده، سطل ریلی و سوپری' },
  { id: 'led_groove_liner', number: 13, category: 'doors_interior', titleFa: 'لاین نوری و شیار LED', descFa: 'شیار LED زیرکابینتی/پاخور متصل به متراژ CNC و پیش‌فاکتور' },
  { id: 'crown_plinth_miter', number: 14, category: 'doors_interior', titleFa: 'تاج، پاخور، پنل نما و فارسی‌بُر', descFa: 'محاسبه متراژ و فارسی‌بُر ۴۵ درجه متصل به برش و فاکتور' },
  { id: 'visual_edge_banding', number: 15, category: 'doors_interior', titleFa: 'نوارلبه دیداری روی ۴ لبه', descFa: 'تنظیم دیداری PVC 2mm / 1mm / بدون نوار روی ۴ ضلع' },

  // Category 4: Standards, Materials & Pro Controls
  { id: 'project_dna_preset', number: 16, category: 'pro_standards', titleFa: 'قالب «روح پروژه» (Project DNA)', descFa: 'ذخیره و اعمال یک‌کلیکی استایل، متریال و قوانین پروژه' },
  { id: 'bulk_material_replace', number: 17, category: 'pro_standards', titleFa: 'جایگزین گروهی متریال با استثنا', descFa: 'تغییر یک رنگ در کل پروژه با حفظ استثنای تک‌یونیت' },
  { id: 'chain_ruler_ergonomics', number: 18, category: 'pro_standards', titleFa: 'خط‌کش زنجیره‌ای و ارگونومی زنده', descFa: 'اندازه‌گیری زنجیره‌ای و کنترل زنده مثلث کار' },
  { id: 'copy_paste_rules', number: 19, category: 'pro_standards', titleFa: 'کپی و انتقال هوشمند قوانین و مشخصات', descFa: 'انتقال قوانین، پایه، درب و نوارلبه به یونیت‌های دیگر' },
  { id: 'cnc_hardware_template', number: 20, category: 'pro_standards', titleFa: 'شابلون سوراخ‌کاری و یراق سریع CNC', descFa: 'گازور ۳۵mm، پین سیستم ۳۲ و الگوی دستگیره متصل به DXF' },
];

export const CABINET_TOOL_CATEGORIES = [
  { id: 'layout', labelFa: '۱. چیدمان و جانمایی' },
  { id: 'geometry', labelFa: '۲. هندسه، برش و کنج' },
  { id: 'doors_interior', labelFa: '۳. درب، داخل و نور' },
  { id: 'pro_standards', labelFa: '۴. استاندارد و متریال' },
];

export const DOOR_SWING_MODES = [
  { id: 'left', labelFa: 'تک‌درب چپ‌بازشو', hingeSide: 'left', doorCount: 1, hardware: 'hinge' },
  { id: 'right', labelFa: 'تک‌درب راست‌بازشو', hingeSide: 'right', doorCount: 1, hardware: 'hinge' },
  { id: 'double', labelFa: 'دودرب (چپ و راست)', hingeSide: 'both', doorCount: 2, hardware: 'hinge' },
  { id: 'lift_blum', labelFa: 'جکی بلوم (Aventos HF/HL)', hingeSide: 'top', doorCount: 1, hardware: 'blum_aventos' },
  { id: 'lift_gas', labelFa: 'پمپی / جک گازی بالا', hingeSide: 'top', doorCount: 1, hardware: 'gas_strut' },
];

export const CORNER_TYPES = [
  { id: 'l_corner', labelFa: 'کنج L نود درجه (900×900)', widthMm: 900, depthMm: 900, fillerMm: 0 },
  { id: 'blind_corner', labelFa: 'کنج کور با فیلر دستگیره', widthMm: 1050, depthMm: 560, fillerMm: 70 },
  { id: 'magic_corner', labelFa: 'مجیک‌کرنر ریلی (سیمی/تاشو)', widthMm: 1000, depthMm: 560, fillerMm: 50 },
];

export const PLINTH_PRESETS_MM = [0, 50, 100, 140];

// ── Tool 1: One-click Smart Key Appliances Layout (Iran ergonomics) ──────────
export function generateSmartApplianceLayout(roomConfig = {}, options = {}) {
  const wallSide = options.wallSide || 'back';
  const spanMm = wallSide === 'left'
    ? (Number(roomConfig.leftWallMm) || 2800)
    : wallSide === 'right'
      ? (Number(roomConfig.rightWallMm) || 2800)
      : (Number(roomConfig.backWallMm) || 4200);
  const baseH = Number(options.baseHeightMm) || 850;
  const plinthMm = Number(options.plinthHeightMm ?? 100);
  const doorMaterialId = options.doorMaterialId || 'mdf_16_white';
  const carcassMaterialId = options.carcassMaterialId || 'mdf_16_white';
  const ts = Date.now();

  const units = [];
  let used = 0;
  const pushUnit = (spec) => {
    if (used + spec.width > spanMm + 10) return false;
    units.push({
      id: `smart_${spec.key}_${ts}_${units.length}`,
      title: spec.title,
      category: spec.category || 'base',
      unitType: spec.unitType,
      wallSide,
      width: spec.width,
      height: spec.height ?? baseH,
      depth: spec.depth ?? 560,
      gapBeforeMm: 0,
      plinthHeightMm: spec.category === 'wall' ? 0 : plinthMm,
      doorStyle: 'flat',
      doorSwing: spec.doorSwing || (spec.width >= 800 ? 'double' : 'left'),
      hingeSide: spec.doorSwing === 'right' ? 'right' : 'left',
      shelvesCount: spec.shelvesCount ?? 1,
      drawerCount: spec.drawerCount ?? 0,
      serviceVoidMm: spec.serviceVoidMm ?? 0,
      doorMaterialId,
      carcassMaterialId,
    });
    if (spec.category !== 'wall') used += spec.width;
    return true;
  };

  // Optimal Iran kitchen order: Fridge -> Tall Oven -> Prep/Drawers -> Stove (600+ away from sink) -> Prep (600+) -> Sink -> Dishwasher
  if (options.includeFridge !== false) {
    pushUnit({ key: 'fridge', title: 'باکس یخچال ساید', category: 'tall', unitType: 'tall_fridge', width: 920, height: 2200, depth: 620, doorSwing: 'lift_gas' });
  }
  if (options.includeOven !== false && spanMm >= 4200) {
    pushUnit({ key: 'oven', title: 'کمد فر و مایکروویو', category: 'tall', unitType: 'tall_oven', width: 600, height: 2200, depth: 580, serviceVoidMm: 60, drawerCount: 2 });
  }
  pushUnit({ key: 'prep_l', title: 'کابینت کشودار کنار گاز', category: 'base', unitType: 'base_drawers', width: 450, drawerCount: 3 });
  if (options.includeStove !== false) {
    pushUnit({ key: 'stove', title: 'یونیت اجاق گاز صفحه‌ای', category: 'base', unitType: 'base_stove', width: 900, drawerCount: 2 });
  }
  // 600mm+ ergonomic work zone between stove and sink (Iran standard)
  pushUnit({ key: 'prep_mid', title: 'فضای آماده‌سازی بین گاز و سینک', category: 'base', unitType: 'base_standard', width: 600, doorSwing: 'left' });
  if (options.includeSink !== false) {
    pushUnit({ key: 'sink', title: 'کابینت زیر سینک', category: 'base', unitType: 'base_sink', width: 900, doorSwing: 'double', shelvesCount: 0 });
  }
  if (options.includeDishwasher !== false) {
    pushUnit({ key: 'dishwasher', title: 'جای ماشین ظرفشویی', category: 'base', unitType: 'base_dishwasher', width: 600, doorSwing: 'left', shelvesCount: 0 });
  }

  // Matching wall hood directly above stove + wall cabinets
  const stoveUnit = units.find((u) => u.unitType === 'base_stove');
  if (stoveUnit) {
    const stoveOffset = units
      .slice(0, units.indexOf(stoveUnit))
      .reduce((acc, u) => acc + (u.category !== 'wall' ? u.width : 0), 0);
    units.push({
      id: `smart_hood_${ts}`,
      title: 'کابینت هود مخفی',
      category: 'wall',
      unitType: 'wall_hood',
      wallSide,
      width: stoveUnit.width,
      height: 720,
      depth: 340,
      gapBeforeMm: stoveOffset,
      doorStyle: 'flat',
      doorSwing: 'lift_blum',
      hingeSide: 'top',
      shelvesCount: 1,
      doorMaterialId,
      carcassMaterialId,
      negativeVolumes: [buildHoodChimneyNegativeVolume({ id: `smart_hood_${ts}`, width: stoveUnit.width, depth: 340, height: 720 })],
    });
  }

  return units;
}

// ── Tool 2: Auto Column Filler & Cover ───────────────────────────────────────
export { buildStandaloneColumnCoverParts };

// ── Tool 3: Smart Empty Space Divider into N equal-width units ───────────────
export function divideEmptySpaceIntoUnits({
  spaceMm,
  count = 2,
  wallSide = 'back',
  category = 'base',
  heightMm,
  depthMm,
  plinthHeightMm = 100,
  templateUnit = null,
}) {
  const n = Math.max(1, Math.min(12, Math.round(Number(count) || 2)));
  const total = Math.max(150, Math.round(Number(spaceMm) || 0));
  const baseW = Math.floor(total / n);
  const remainder = total - baseW * n;
  if (baseW < 150) return [];

  const ts = Date.now();
  const list = [];
  for (let i = 0; i < n; i++) {
    const w = i === n - 1 ? baseW + remainder : baseW;
    list.push({
      id: `div_${ts}_${i}`,
      title: category === 'wall' ? `هوایی تقسیم ${i + 1}` : `زمینی تقسیم ${i + 1}`,
      category,
      unitType: category === 'wall' ? 'wall_standard' : 'base_standard',
      wallSide,
      width: w,
      height: heightMm ?? (templateUnit?.height || (category === 'wall' ? 720 : 850)),
      depth: depthMm ?? (templateUnit?.depth || (category === 'wall' ? 340 : 560)),
      gapBeforeMm: 0,
      plinthHeightMm: category === 'wall' ? 0 : (templateUnit?.plinthHeightMm ?? plinthHeightMm),
      doorStyle: templateUnit?.doorStyle || 'flat',
      doorSwing: w >= 750 ? 'double' : (i % 2 === 0 ? 'left' : 'right'),
      hingeSide: i % 2 === 0 ? 'left' : 'right',
      shelvesCount: templateUnit?.shelvesCount ?? 1,
      drawerCount: 0,
      doorMaterialId: templateUnit?.doorMaterialId || 'mdf_16_white',
      carcassMaterialId: templateUnit?.carcassMaterialId || 'mdf_16_white',
    });
  }
  return list;
}

// ── Tool 4: Mirror & Row Array/Clone with Hinge/Swing Preservation ───────────
export function flipDoorSwing(swing) {
  if (swing === 'left') return 'right';
  if (swing === 'right') return 'left';
  return swing || 'left';
}

export function mirrorUnitsOnWall(wallUnits = [], wallSide = 'back', options = {}) {
  const invertSwing = options.invertSwing !== false;
  const targetIndices = [];
  const targetUnits = [];
  wallUnits.forEach((u, idx) => {
    if ((u.wallSide || 'back') === wallSide && (!options.category || u.category === options.category)) {
      targetIndices.push(idx);
      targetUnits.push(u);
    }
  });
  if (targetUnits.length === 0) return wallUnits;

  const reversed = [...targetUnits].reverse().map((u) => {
    if (!invertSwing) return { ...u };
    return {
      ...u,
      doorSwing: flipDoorSwing(u.doorSwing || u.hingeSide),
      hingeSide: flipDoorSwing(u.hingeSide || u.doorSwing),
    };
  });

  const next = [...wallUnits];
  targetIndices.forEach((origIdx, i) => {
    next[origIdx] = reversed[i];
  });
  return next;
}

export function arrayCloneUnit(unit, count = 2, options = {}) {
  if (!unit) return [];
  const n = Math.max(1, Math.min(10, Math.round(Number(count) || 2)));
  const gapMm = Math.max(0, Number(options.gapMm) || 0);
  const alternateSwing = Boolean(options.alternateSwing);
  const ts = Date.now();
  const clones = [];
  for (let i = 0; i < n; i++) {
    const baseSwing = unit.doorSwing || unit.hingeSide || 'left';
    const swing = alternateSwing && i % 2 === 0 ? flipDoorSwing(baseSwing) : baseSwing;
    clones.push({
      ...JSON.parse(JSON.stringify(unit)),
      id: `${unit.id}_arr_${ts}_${i + 1}`,
      title: `${unit.title || 'یونیت'} (${i + 2})`,
      gapBeforeMm: gapMm,
      doorSwing: swing,
      hingeSide: swing === 'left' || swing === 'right' ? swing : (unit.hingeSide || 'left'),
    });
  }
  return clones;
}

// ── Tool 5: Align Heights & Stepper ──────────────────────────────────────────
export function alignOrStepUnits(wallUnits = [], options = {}) {
  const category = options.category || 'wall';
  const mode = options.mode === 'step' ? 'step' : 'align';
  const baseHeightMm = Math.max(200, Math.min(2800, Number(options.targetHeightMm) || (category === 'wall' ? 720 : 850)));
  const stepMm = Number(options.stepMm) || 100;
  const wallSide = options.wallSide || null;

  let stepIdx = 0;
  return wallUnits.map((u) => {
    if (u.category !== category) return u;
    if (wallSide && (u.wallSide || 'back') !== wallSide) return u;
    const h = mode === 'align'
      ? baseHeightMm
      : Math.max(200, Math.min(2800, baseHeightMm + stepIdx * stepMm));
    stepIdx += 1;
    return { ...u, height: Math.round(h) };
  });
}

// ── Tool 8: Smart Corner Unit Converter (L / Blind / Magic) ──────────────────
export function buildSmartCornerPatch(unit, cornerType = 'l_corner', options = {}) {
  const spec = CORNER_TYPES.find((c) => c.id === cornerType) || CORNER_TYPES[0];
  const fillerMm = Number.isFinite(Number(options.fillerMm)) ? Math.max(0, Number(options.fillerMm)) : spec.fillerMm;
  const doorWidthMm = cornerType === 'l_corner'
    ? Math.max(280, Math.round((spec.widthMm - 560)))
    : Math.max(350, Math.round(spec.widthMm / 2 - fillerMm));

  return {
    unitType: cornerType === 'l_corner' ? 'base_l_corner' : cornerType === 'magic_corner' ? 'base_magic_corner' : 'base_blind_corner',
    title: spec.labelFa,
    width: options.widthMm || spec.widthMm,
    depth: options.depthMm || spec.depthMm,
    cornerConfig: {
      type: cornerType,
      fillerMm,
      doorWidthMm,
      hasMagicBasket: cornerType === 'magic_corner',
      handleClearanceMm: Math.max(40, fillerMm),
    },
    ...(unit?.category === 'wall' ? { unitType: 'wall_l_corner', depth: 600, width: 600 } : {}),
  };
}

// ── Tool 9: Per-Panel Override Editor (Thickness 16/18/25, Material, Color) ──
export const UNIT_PANEL_FACES = [
  { id: 'left_side', labelFa: 'بدنه چپ' },
  { id: 'right_side', labelFa: 'بدنه راست' },
  { id: 'bottom', labelFa: 'کف' },
  { id: 'top', labelFa: 'سقف' },
  { id: 'back', labelFa: 'پشتی' },
  { id: 'door', labelFa: 'درب' },
];

export function normalizePanelOverrides(raw = {}) {
  const out = {};
  for (const f of UNIT_PANEL_FACES) {
    const entry = raw?.[f.id];
    if (entry && typeof entry === 'object') {
      const rawW = Number(entry.widthMm);
      const rawH = Number(entry.heightMm);
      const rawBevel = Number(entry.bevelDeg);
      const bevelDeg = Number.isFinite(rawBevel) ? Math.max(0, Math.min(60, rawBevel)) : 0;
      const miter45 = Boolean(entry.miter45) || bevelDeg >= 30;
      out[f.id] = {
        thicknessMm: Math.max(3, Math.min(50, Number(entry.thicknessMm) || (f.id === 'back' ? 8 : 16))),
        materialId: entry.materialId || null,
        colorHex: entry.colorHex || null,
        widthMm: Number.isFinite(rawW) && rawW >= 50 ? Math.max(50, Math.min(3600, Math.round(rawW))) : null,
        heightMm: Number.isFinite(rawH) && rawH >= 50 ? Math.max(50, Math.min(3600, Math.round(rawH))) : null,
        bevelDeg,
        miter45,
        edges: normalizeEdgeBanding4(entry.edges),
      };
    }
  }
  return out;
}

// ── Tool 10: Skew Cabinet Cutter (for non-90° walls) ─────────────────────────
export function computeSkewCabinetCut(unit, skewConfig = {}) {
  const side = skewConfig.side === 'left' ? 'left' : skewConfig.side === 'right' ? 'right' : 'back';
  const angleDeg = Math.max(-45, Math.min(45, Number(skewConfig.angleDeg) || 0));
  const w = Math.max(150, Number(unit?.width) || 600);
  const d = Math.max(150, Number(unit?.depth) || 560);
  const tanA = Math.tan((angleDeg * Math.PI) / 180);

  let leftDepthMm = d;
  let rightDepthMm = d;
  let frontWidthMm = w;
  let backWidthMm = w;

  if (side === 'back') {
    const delta = Math.round(w * tanA);
    if (delta >= 0) {
      rightDepthMm = Math.max(150, d - delta);
    } else {
      leftDepthMm = Math.max(150, d + delta);
    }
  } else if (side === 'left') {
    const delta = Math.round(d * tanA);
    backWidthMm = Math.max(150, w - delta);
  } else {
    const delta = Math.round(d * tanA);
    backWidthMm = Math.max(150, w - delta);
  }

  // Exact polygon contour for horizontal panels (bottom, top, shelves, countertop)
  const contour = [
    { x: 0, y: d - leftDepthMm },
    { x: backWidthMm, y: d - rightDepthMm },
    { x: frontWidthMm, y: d },
    { x: 0, y: d },
  ];
  const backCutLengthMm = Math.round(Math.hypot(backWidthMm, (d - rightDepthMm) - (d - leftDepthMm)));

  return {
    enabled: Math.abs(angleDeg) > 0.1,
    side,
    angleDeg,
    leftDepthMm,
    rightDepthMm,
    frontWidthMm,
    backWidthMm,
    backCutLengthMm,
    contour,
  };
}

// ── Tool 11: Door Swing Switcher ─────────────────────────────────────────────
export function buildDoorSwingPatch(swingId) {
  const mode = DOOR_SWING_MODES.find((m) => m.id === swingId) || DOOR_SWING_MODES[0];
  return {
    doorSwing: mode.id,
    hingeSide: mode.hingeSide,
    doorCount: mode.doorCount,
    liftHardware: mode.hardware === 'blum_aventos' || mode.hardware === 'gas_strut' ? mode.hardware : null,
  };
}

export function cycleDoorSwing(currentSwing) {
  const idx = DOOR_SWING_MODES.findIndex((m) => m.id === currentSwing);
  const next = DOOR_SWING_MODES[(idx + 1) % DOOR_SWING_MODES.length];
  return buildDoorSwingPatch(next.id);
}

// ── Tool 12: Interior Organizer (Shelves, Hidden Drawers, Dividers, Trash, Super Pantry)
export function normalizeInteriorConfig(raw = {}) {
  return {
    shelvesCount: Math.max(0, Math.min(8, Math.round(Number(raw.shelvesCount ?? 1)))),
    hiddenDrawersCount: Math.max(0, Math.min(5, Math.round(Number(raw.hiddenDrawersCount ?? 0)))),
    verticalDividersCount: Math.max(0, Math.min(4, Math.round(Number(raw.verticalDividersCount ?? 0)))),
    hasPullOutTrash: Boolean(raw.hasPullOutTrash),
    hasSuperPantry: Boolean(raw.hasSuperPantry),
    customSheets: Array.isArray(raw.customSheets)
      ? raw.customSheets.map((s, idx) => ({
          id: s.id || `cs_${idx}`,
          label: s.label || 'ورق داخلی',
          orientation: s.orientation === 'vertical' ? 'vertical' : 'horizontal',
          positionMm: Math.max(20, Math.min(2600, Number(s.positionMm) || 300)),
          thicknessMm: Math.max(8, Math.min(36, Number(s.thicknessMm) || 16)),
          depthMm: Number(s.depthMm) || null,
        }))
      : [],
  };
}

export function buildInteriorExtraParts(unit, boardThicknessMm = 16) {
  const cfg = normalizeInteriorConfig({
    ...unit?.interiorConfig,
    shelvesCount: unit?.shelvesCount ?? unit?.interiorConfig?.shelvesCount ?? 1,
  });
  const w = Math.max(150, Number(unit?.width) || 600);
  const d = Math.max(150, Number(unit?.depth) || 560);
  const h = Math.max(200, Number(unit?.height) || 850);
  const plinth = unit?.category === 'wall' ? 0 : Math.max(0, Number(unit?.plinthHeightMm ?? 100));
  const innerW = Math.max(80, w - 2 * boardThicknessMm);
  const innerH = Math.max(100, h - plinth - 2 * boardThicknessMm);
  const innerD = Math.max(100, d - 25);
  const matId = unit?.carcassMaterialId || 'mdf_16_white';
  const parts = [];
  const hardware = [];

  if (cfg.verticalDividersCount > 0) {
    parts.push({
      id: `${unit.id}_vdivider`,
      name: `جداکننده عمودی داخلی (${unit.title || unit.id})`,
      partType: 'partition',
      w: innerD,
      h: innerH,
      qty: cfg.verticalDividersCount,
      thickness: boardThicknessMm,
      materialId: matId,
      edges: { top: 0, bottom: 0, left: 1, right: 0 },
    });
  }

  if (cfg.hiddenDrawersCount > 0) {
    const drawerW = Math.max(100, innerW - 26);
    const drawerD = Math.min(500, Math.max(270, innerD - 30));
    parts.push({
      id: `${unit.id}_hdrawer_front`,
      name: `پیشانی کشوی مخفی (${unit.title || unit.id})`,
      partType: 'hidden_drawer_front',
      w: drawerW,
      h: 140,
      qty: cfg.hiddenDrawersCount,
      thickness: boardThicknessMm,
      materialId: matId,
      edges: { top: 1, bottom: 1, left: 1, right: 1 },
    });
    parts.push({
      id: `${unit.id}_hdrawer_bottom`,
      name: `کف کشوی مخفی (${unit.title || unit.id})`,
      partType: 'hidden_drawer_bottom',
      w: drawerW,
      h: drawerD,
      qty: cfg.hiddenDrawersCount,
      thickness: 16,
      materialId: matId,
      edges: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    hardware.push({
      code: 'HIDDEN_DRAWER_RUNNER',
      nameFa: 'ریل کشوی مخفی تاندوم/ساچمه‌ای',
      qty: cfg.hiddenDrawersCount,
      unit: 'جفت',
    });
  }

  if (cfg.hasPullOutTrash) {
    hardware.push({
      code: 'PULLOUT_TRASH_BIN',
      nameFa: 'سطل زباله ریلی داخل کابینت',
      qty: 1,
      unit: 'عدد',
    });
  }

  if (cfg.hasSuperPantry) {
    hardware.push({
      code: 'SUPER_PANTRY_RACK',
      nameFa: unit?.category === 'tall' ? 'سوپرمارکت قدی ریلی' : 'سوپری زمینی ریلی',
      qty: 1,
      unit: 'دستگاه',
    });
  }

  for (const cs of cfg.customSheets) {
    parts.push({
      id: `${unit.id}_${cs.id}`,
      name: `${cs.label} (${unit.title || unit.id})`,
      partType: cs.orientation === 'vertical' ? 'partition' : 'shelf',
      w: cs.orientation === 'vertical' ? (cs.depthMm || innerD) : innerW,
      h: cs.orientation === 'vertical' ? innerH : (cs.depthMm || innerD),
      qty: 1,
      thickness: cs.thicknessMm,
      materialId: matId,
      edges: { top: 1, bottom: 0, left: 0, right: 0 },
      meta: { positionMm: cs.positionMm, orientation: cs.orientation },
    });
  }

  return { parts, hardware, config: cfg };
}

// ── Tool 13: LED Strip & CNC Groove Calculator ───────────────────────────────
export function computeLedGrooveMetrics(wallUnits = []) {
  let totalMeters = 0;
  const items = [];
  for (const u of wallUnits) {
    const cfg = u.ledConfig || {};
    const underCab = Boolean(u.hasUnderCabinetLed || cfg.underCabinet);
    const toeKick = Boolean(cfg.toeKick || u.curvedConfig?.hasToeKickLed);
    const insideShelf = Boolean(cfg.insideCabinet);
    const widthM = (Number(u.width) || 600) / 1000;
    let uMeters = 0;
    if (underCab) uMeters += widthM;
    if (toeKick) uMeters += widthM;
    if (insideShelf) uMeters += ((Number(u.height) || 720) * 2) / 1000;
    if (uMeters > 0) {
      totalMeters += uMeters;
      items.push({
        unitId: u.id,
        title: u.title || u.id,
        meters: Number(uMeters.toFixed(2)),
        grooveWidthMm: Number(cfg.grooveWidthMm) || 17,
        grooveDepthMm: Number(cfg.grooveDepthMm) || 8,
        setbackFromFrontMm: Number(cfg.setbackFromFrontMm) || 40,
        underCabinet: underCab,
        toeKick,
        insideCabinet: insideShelf,
      });
    }
  }
  return {
    totalMeters: Number(totalMeters.toFixed(2)),
    items,
  };
}

// ── Tool 14: Crown, Plinth, End Panel & 45° Miter Calculator ─────────────────
export function computeTrimAndMiterSpecs(layout, wallUnits = [], roomConfig = {}) {
  const crownSegments = layout?.crownSegments || [];
  const plinthSegments = layout?.plinthSegments || [];
  const crownMeters = crownSegments.reduce((s, seg) => s + (Number(seg.lengthMm) || 0) / 1000, 0);
  const plinthMeters = plinthSegments.reduce((s, seg) => s + (Number(seg.lengthMm) || 0) / 1000, 0);

  let miter45Count = 0;
  if (roomConfig.shape === 'l_shape') miter45Count += 2;
  if (roomConfig.shape === 'u_shape') miter45Count += 4;

  const trimParts = [];
  const matId = roomConfig.trimMaterialId || wallUnits[0]?.doorMaterialId || 'mdf_16_white';

  if (roomConfig.crownEnabled && crownSegments.length > 0) {
    crownSegments.forEach((seg, idx) => {
      trimParts.push({
        id: `trim_crown_${idx}`,
        name: `تاج کابینت هوایی (${seg.wallSide || 'back'})`,
        partType: 'crown_trim',
        w: Math.round(seg.lengthMm || 600),
        h: Number(roomConfig.crownHeightMm) || 80,
        qty: 1,
        thickness: 18,
        materialId: matId,
        edges: { top: 2, bottom: 2, left: 2, right: 2 },
        hasMiter45: miter45Count > 0,
      });
    });
  }

  if (roomConfig.plinthEnabled && plinthSegments.length > 0) {
    plinthSegments.forEach((seg, idx) => {
      trimParts.push({
        id: `trim_plinth_${idx}`,
        name: `پاخور یکپارچه (${seg.wallSide || 'back'})`,
        partType: 'plinth_trim',
        w: Math.round(seg.lengthMm || 600),
        h: Number(roomConfig.plinthHeightMm) || 100,
        qty: 1,
        thickness: 16,
        materialId: matId,
        edges: { top: 1, bottom: 1, left: 0, right: 0 },
        hasMiter45: miter45Count > 0,
      });
    });
  }

  // Unit-level decorative end panels & mitered waterfalls
  for (const u of wallUnits) {
    const tc = u.trimConfig || {};
    if (tc.leftEndPanel) {
      trimParts.push({
        id: `${u.id}_endpanel_l`,
        name: `پنل نمای چپ (${u.title || u.id})`,
        partType: 'end_panel',
        w: Number(u.depth) || 580,
        h: Number(u.height) || 850,
        qty: 1,
        thickness: 18,
        materialId: u.doorMaterialId || matId,
        edges: { top: 2, bottom: 2, left: 2, right: 2 },
        hasMiter45: Boolean(tc.miter45),
      });
      if (tc.miter45) miter45Count += 1;
    }
    if (tc.rightEndPanel) {
      trimParts.push({
        id: `${u.id}_endpanel_r`,
        name: `پنل نمای راست (${u.title || u.id})`,
        partType: 'end_panel',
        w: Number(u.depth) || 580,
        h: Number(u.height) || 850,
        qty: 1,
        thickness: 18,
        materialId: u.doorMaterialId || matId,
        edges: { top: 2, bottom: 2, left: 2, right: 2 },
        hasMiter45: Boolean(tc.miter45),
      });
      if (tc.miter45) miter45Count += 1;
    }
  }

  return {
    crownMeters: Number(crownMeters.toFixed(2)),
    plinthMeters: Number(plinthMeters.toFixed(2)),
    miter45Count,
    trimParts,
  };
}

// ── Tool 15: Visual 4-Edge PVC Banding Editor ────────────────────────────────
export function normalizeEdgeBanding4(raw) {
  const norm = (v) => {
    if (v === 2 || v === '2' || v === '2mm') return 2;
    if (v === 1 || v === '1' || v === '1mm' || v === true) return 1;
    return 0;
  };
  if (!raw || typeof raw !== 'object') {
    return { top: 2, bottom: 2, left: 2, right: 2 };
  }
  return {
    top: norm(raw.top),
    bottom: norm(raw.bottom),
    left: norm(raw.left),
    right: norm(raw.right),
  };
}

export function cycleEdgeThicknessMm(current) {
  if (current === 0) return 1;
  if (current === 1) return 2;
  return 0;
}

export function computePartEdgeBandMeters(widthMm, heightMm, rawEdges) {
  const e = normalizeEdgeBanding4(rawEdges);
  let pvc1m = 0;
  let pvc2m = 0;
  const add = (mm, lenMm) => {
    if (mm === 1) pvc1m += lenMm / 1000;
    else if (mm === 2) pvc2m += lenMm / 1000;
  };
  add(e.top, widthMm);
  add(e.bottom, widthMm);
  add(e.left, heightMm);
  add(e.right, heightMm);
  return {
    pvc1mmMeters: Number(pvc1m.toFixed(3)),
    pvc2mmMeters: Number(pvc2m.toFixed(3)),
  };
}

// ── Tool 16: Project DNA Preset ──────────────────────────────────────────────
export function captureProjectDna(state, name = 'روح پروژه سفارشی') {
  const firstUnit = state?.wallUnits?.[0] || {};
  return {
    id: `dna_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    createdAt: Date.now(),
    doorStyle: firstUnit.doorStyle || state?.style || 'flat',
    doorMaterialId: state?.projectMaterials?.doorMaterialId || firstUnit.doorMaterialId || 'mdf_16_white',
    carcassMaterialId: state?.projectMaterials?.carcassMaterialId || firstUnit.carcassMaterialId || 'mdf_16_white',
    backMaterialId: state?.projectMaterials?.backMaterialId || 'mdf_8_white',
    countertopMaterialId: state?.roomConfig?.countertopMaterialId || 'marble_black',
    backsplashMaterialId: state?.roomConfig?.backsplashMaterialId || 'quartz_white',
    plinthHeightMm: firstUnit.plinthHeightMm ?? 100,
    wallMountHeightMm: state?.roomConfig?.wallMountHeightMm || 1450,
    handleStyle: firstUnit.handleStyle || state?.handleStyle || 'modern',
    crownEnabled: Boolean(state?.roomConfig?.crownEnabled),
    plinthEnabled: state?.roomConfig?.plinthEnabled !== false,
    edgeBanding: normalizeEdgeBanding4(firstUnit.edgeBanding),
    designRules: Array.isArray(state?.roomConfig?.designRules)
      ? state.roomConfig.designRules.map((r) => ({ ...r }))
      : null,
  };
}

// ── Tool 17: Bulk Material Replacement with Single-Unit Exceptions ───────────
export function bulkReplaceProjectMaterial(wallUnits = [], { targetField = 'doorMaterialId', fromMaterialId = null, toMaterialId, respectExceptions = true }) {
  if (!toMaterialId) return { nextWallUnits: wallUnits, updatedCount: 0, skippedExceptionCount: 0 };
  let updatedCount = 0;
  let skippedExceptionCount = 0;
  const nextWallUnits = wallUnits.map((u) => {
    if (respectExceptions && u.materialException) {
      skippedExceptionCount += 1;
      return u;
    }
    const currentVal = u[targetField];
    if (fromMaterialId && currentVal !== fromMaterialId) return u;
    updatedCount += 1;
    return { ...u, [targetField]: toMaterialId };
  });
  return { nextWallUnits, updatedCount, skippedExceptionCount };
}

// ── Tool 20: Quick CNC Hardware Drilling Template (35mm Hinge / System-32 / Handle)
export function buildCncHardwareDrillOps(unit, options = {}) {
  const w = Math.max(150, Number(unit?.width) || 600);
  const h = Math.max(200, Number(unit?.height) || 720);
  const hingeSide = unit?.hingeSide || 'left';
  const hingeCount = h >= 1600 ? 4 : h >= 1000 ? 3 : 2;
  const hingeInsetMm = Number(options.hingeInsetMm) || 100;
  const cupOffsetX = hingeSide === 'right' ? w - 22.5 : 22.5;
  const ops = [];

  for (let i = 0; i < hingeCount; i++) {
    const y = hingeCount === 1
      ? Math.round(h / 2)
      : Math.round(hingeInsetMm + (i * (h - 2 * hingeInsetMm)) / (hingeCount - 1));
    ops.push({
      type: 'hinge_cup_35',
      diameterMm: 35,
      depthMm: 12.5,
      xMm: cupOffsetX,
      yMm: y,
      targetPanel: 'door',
    });
  }

  // Handle drill holes (standard 128mm / 160mm / 192mm pitch)
  const handlePitchMm = Number(options.handlePitchMm) || 128;
  const handleX = hingeSide === 'right' ? 40 : w - 40;
  const handleBaseY = unit?.category === 'wall' ? 60 : h - 60 - handlePitchMm;
  ops.push(
    { type: 'handle_drill', diameterMm: 5, depthMm: 18, xMm: handleX, yMm: Math.max(25, handleBaseY), targetPanel: 'door' },
    { type: 'handle_drill', diameterMm: 5, depthMm: 18, xMm: handleX, yMm: Math.max(25, handleBaseY + handlePitchMm), targetPanel: 'door' },
  );

  // System 32 shelf pin holes on left/right gables
  if (options.includeSystem32 !== false) {
    const pinStartY = 160;
    const pinEndY = Math.max(pinStartY + 64, h - 160);
    for (let py = pinStartY; py <= pinEndY; py += 32) {
      ops.push({ type: 'system32_pin', diameterMm: 5, depthMm: 11, xMm: 37, yMm: py, targetPanel: 'left_side' });
      ops.push({ type: 'system32_pin', diameterMm: 5, depthMm: 11, xMm: 37, yMm: py, targetPanel: 'right_side' });
    }
  }

  return ops;
}

export { buildRoundedRectGeometry, normalizeRectCorners };
