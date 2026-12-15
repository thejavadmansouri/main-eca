/**
 * موتور مسیریابی مبتنی بر متریال و ویژگی قطعات کابینت و درب (Material & Feature-Driven Routing Engine)
 * طراحی شده بر اساس استانداردهای مهندسی کارگاه‌های تولید MDF، CNC، وکیوم و چوب
 */

export const STATION_COLORS = {
  cut: '#64748b',       // خاکستری (برش پانل‌بر / دورکن)
  veneer_press: '#b45309', // کهربایی تیره (پرس روکش طبیعی)
  cnc: '#7c3aed',       // بنفش (سی‌ان‌سی و ابزار)
  edge: '#0284c7',      // آبی اقیانوسی (نوار PVC)
  pvc: '#0284c7',
  miter: '#ea580c',     // نارنجی (فارسی‌بر ۴۵ درجه)
  finish: '#db2777',    // صورتی/سرخابی (مراحل پوشش، سنباده و وکیوم)
  sanding: '#db2777',
  glue: '#818cf8',      // آبی-بنفش (چسب وکیوم)
  vacuum: '#4f46e5',    // نیلی (روکش وکیوم)
  trim: '#0891b2',      // فیروزه‌ای تیره (برش نهایی / تریم)
  paint: '#d97706',     // کهربایی (رنگ‌آمیزی)
  glass: '#0ea5e9',     // آبی روشن (شیشه و آلومینیوم)
  assembly: '#16a34a',  // سبز زمردی (آماده مونتاژ و بسته‌بندی)
  qc: '#16a34a',
  cut_done: '#ef4444',  // قرمز (بریده شده و لیبل‌خورده در ایستگاه برش)
};

export const NEXT_STATION_BADGE = {
  cut: 'برش',
  veneer_press: 'پرس روکش',
  cnc: 'CNC',
  cnc_kerf: 'شیار Kerf',
  bend_press: 'خم‌کاری قوس',
  sand_arch: 'سنباده قوس',
  pvc_edge: 'PVC',
  pvc: 'PVC',
  miter_45: '۴۵°',
  miter: '۴۵°',
  alu_frame_assembly: 'شیشه/آلومینیوم',
  glass_fit: 'شیشه',
  glass: 'شیشه',
  sand_rough: 'سنباده زبر',
  sand_fine: 'سنباده نرم',
  vacuum_glue: 'چسب وکیوم',
  glue: 'چسب وکیوم',
  membrane_press: 'وکیوم/ممبران',
  vacuum: 'وکیوم/ممبران',
  trim: 'تریم',
  sand_wood: 'سنباده چوب',
  sealer_killer: 'سیلر و کیلر',
  paint_final: 'رنگ نهایی',
  qc_assembly: 'مونتاژ',
  qc: 'مونتاژ',
};

export const CANONICAL_STATION_TITLES = {
  SAW: 'برش ورق (دورکن / پنل‌بر)',
  VENEER_PRESS: 'پرس روکش چوب طبیعی',
  EDGE: 'نوار لبه (PVC)',
  CNC: 'ماشین‌کاری CNC',
  SANDING: 'سنباده‌زنی و آماده‌سازی',
  GLUE: 'چسب وکیوم',
  VACUUM: 'پرس وکیوم / ممبران',
  TRIM: 'برش نهایی / تریم',
  PAINT: 'پوشش رنگ (پلی‌اورتان / سیلر و کیلر)',
  GLASS: 'شیشه و آلومینیوم',
  ASSM: 'مونتاژ یونیت و نصب یراق',
  QC_PACK: 'کنترل کیفیت و بسته‌بندی',
};

/**
 * تشخیص هندسی کانتور غیرمستطیلی (قوس‌دار، فاق‌دار، برش اریب یا چندضلعی > ۴ گوشه)
 */
export function isNonRectangularContour(contour = []) {
  if (!Array.isArray(contour) || contour.length < 3) return false;
  // حذف نقاط تکراری پی‌درپی
  const pts = [];
  for (let i = 0; i < contour.length; i++) {
    const p = contour[i];
    if (!p || !Number.isFinite(Number(p.x)) || !Number.isFinite(Number(p.y))) continue;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.5) {
      pts.push({ x: Number(p.x), y: Number(p.y) });
    }
  }
  if (pts.length >= 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= 0.5) {
    pts.pop();
  }
  if (pts.length < 3) return false;

  // حذف رئوس هم‌خط (collinear)
  const corners = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 0.5 || l2 < 0.5) continue;
    const cross = Math.abs(v1x * v2y - v1y * v2x) / (l1 * l2);
    if (cross > 0.02) corners.push(b);
  }
  if (corners.length !== 4) return true;

  // مقایسه مساحت چندضلعی با مساحت کادر محیطی (اگر اریب یا متوازی‌الاضلاع باشد)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let area2 = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x);
    minY = Math.min(minY, a.y);
    maxY = Math.max(maxY, a.y);
    area2 += a.x * b.y - b.x * a.y;
  }
  const bboxArea = (maxX - minX) * (maxY - minY);
  if (bboxArea <= 1) return false;
  const polyArea = Math.abs(area2) / 2;
  return Math.abs(polyArea - bboxArea) / bboxArea > 0.03;
}

/**
 * تبدیل آرایه ایستگاه‌های تولید به کدهای استاندارد کاردو ERP
 * کدهای مجاز: SAW | VENEER_PRESS | EDGE | CNC | SANDING | GLUE | VACUUM | PAINT | GLASS | ASSM | QC_PACK
 */
export function mapRouteToCanonicalStationCodes(route = []) {
  const codes = [];
  const push = (code) => {
    if (code && !codes.includes(code)) codes.push(code);
  };

  (route || []).forEach((st) => {
    if (!st || (typeof st === 'object' && st.active === false)) return;
    if (typeof st === 'string') {
      const upper = st.trim().toUpperCase();
      if (upper) {
        if (upper === 'TRIMMING' || upper === 'FINAL_TRIM') push('TRIM');
        else push(upper);
        return;
      }
    }
    if (typeof st === 'object' && typeof st.stationCode === 'string' && st.stationCode.trim()) {
      const upper = st.stationCode.trim().toUpperCase();
      if (upper === 'TRIMMING' || upper === 'FINAL_TRIM') push('TRIM');
      else push(upper);
      return;
    }
    const id = String(st.stationId || st.id || '').toLowerCase();
    if (id === 'cut' || id === 'saw') {
      push('SAW');
    } else if (id === 'veneer_press') {
      push('VENEER_PRESS');
    } else if (id === 'pvc_edge' || id === 'pvc' || id === 'banding' || id === 'edge') {
      push('EDGE');
    } else if (id === 'cnc' || id === 'cnc_kerf' || id === 'miter_45' || id === 'miter') {
      push('CNC');
    } else if (
      id === 'sanding' ||
      id === 'sand_rough' ||
      id === 'sand_fine' ||
      id === 'sand_wood' ||
      id === 'sand_arch'
    ) {
      push('SANDING');
    } else if (id === 'vacuum_glue' || id === 'glue') {
      push('GLUE');
    } else if (id === 'vacuum' || id === 'membrane_press' || id === 'bend_press') {
      push('VACUUM');
    } else if (id === 'trim' || id === 'trimming' || id === 'final_trim') {
      push('TRIM');
    } else if (
      id === 'paint' ||
      id === 'paint_final' ||
      id === 'primer' ||
      id === 'sealer_killer'
    ) {
      push('PAINT');
    } else if (id === 'glass' || id === 'glass_fit' || id === 'alu_frame_assembly') {
      push('GLASS');
    } else if (id === 'qc_assembly' || id === 'assembly' || id === 'qc' || id === 'assm') {
      push('ASSM');
      push('QC_PACK');
    } else if (id === 'qc_pack') {
      push('QC_PACK');
    }
  });

  return codes;
}

export function buildCanonicalWorkflowSteps(route = []) {
  const codes = mapRouteToCanonicalStationCodes(route);
  return codes.map((stationCode, idx) => ({
    id: `step-${idx + 1}-${stationCode.toLowerCase()}`,
    stationCode,
    title: CANONICAL_STATION_TITLES[stationCode] || stationCode,
    active: true,
    done: false,
  }));
}

/**
 * تشخیص هوشمند نقش (Role)، جنس (Material)، فینیش (Finish) و ویژگی‌های مهندسی قطعه (Features)
 */
export function resolvePartProfile(part) {
  if (!part) {
    return {
      role: 'carcass',
      material: 'melamine_mdf',
      finish: 'none',
      hasCNC: false,
      cncReasons: [],
      features: { hasCNC: false, pvcEdgesCount: 1, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    };
  }

  const name = String(part.name || '').trim().toLowerCase();
  const matStr = String(part.material || part.materialId || '').toLowerCase();

  // ۱. تشخیص نقش قطعه (Role)
  let role = part.role;
  if (!role) {
    const hasCupHole = Array.isArray(part.holes) && part.holes.some((h) => h.d >= 30 && h.d <= 40);
    if (part.isDoor || name.includes('درب') || hasCupHole) {
      role = 'door';
    } else if (name.includes('نمای کشو') || name.includes('کشو بالا') || name.includes('کشو پایین') || name.includes('کشو')) {
      role = 'drawer_front';
    } else if (name.includes('کانتر') || name.includes('صفحه') || name.includes('سینک') || name.includes('counter')) {
      role = 'countertop';
    } else if (name.includes('طبقه') || name.includes('shelf')) {
      role = 'shelf';
    } else if (name.includes('چوب زیرسازی') || name.includes('کلاف چوبی') || name.includes('blocking')) {
      role = 'wood_blocking';
    } else if (name.includes('فیبر') || name.includes('پشت') || (part.thickness && part.thickness <= 4)) {
      role = 'back_panel';
    } else if (name.includes('پاخور') || name.includes('پاسنگ') || name.includes('فیلر') || name.includes('تاج')) {
      role = 'filler';
    } else {
      // کف یونیت، دیواره طرفین، سقف، قیدها، باکس کشو
      role = 'carcass';
    }
  }

  // ۲. تشخیص جنس ورق (Material)
  let material = part.materialType;
  if (!material) {
    const isExplicitStoneMat =
      matStr.includes('marble') ||
      matStr.includes('quartz') ||
      matStr.includes('stone') ||
      matStr.includes('corian') ||
      matStr.includes('سنگ') ||
      matStr.includes('کوارتز') ||
      matStr.includes('مرمر') ||
      matStr.includes('کورین');
    const isExplicitWoodOrBoard =
      matStr.includes('oak') ||
      matStr.includes('walnut') ||
      matStr.includes('white') ||
      matStr.includes('pvc') ||
      matStr.includes('raw') ||
      matStr.includes('mdf') ||
      matStr.includes('highgloss') ||
      matStr.includes('بلوط') ||
      matStr.includes('گردو') ||
      matStr.includes('روکش') ||
      matStr.includes('خام') ||
      matStr.includes('ملامینه') ||
      matStr.includes('ام‌دی‌اف');

    if (role === 'back_panel' || (part.thickness && part.thickness <= 4 && !matStr.includes('glass')) || matStr.includes('fiber')) {
      material = 'hdf_back';
    } else if (isExplicitStoneMat || (role === 'countertop' && !isExplicitWoodOrBoard)) {
      material = 'stone_slab';
    } else if (role === 'wood_blocking' || matStr.includes('oak') || matStr.includes('walnut') || matStr.includes('بلوط') || matStr.includes('گردو') || matStr.includes('روکش')) {
      material = 'wood_veneer';
    } else if (matStr.includes('alum') || matStr.includes('glass_smoked') || matStr.includes('آلومینیوم') || matStr.includes('دودی')) {
      material = 'alu_glass';
    } else if (matStr.includes('highgloss') || matStr.includes('هایگلاس')) {
      material = 'high_gloss';
    } else if (matStr.includes('raw') || matStr.includes('خام') || (role === 'door' && part.style && part.style !== 'flat' && !matStr.includes('بلوط'))) {
      material = 'raw_mdf';
    } else {
      material = 'melamine_mdf'; // ام‌دی‌اف سفید صابونی / ملامینه / پلای‌وود
    }
  }

  // ۳. نوع پوشش نهایی (Finish) و پرس روکش طبیعی
  const finishIdStr = String(part.finishId || '').toLowerCase();
  const isBackPanel = role === 'back_panel' || material === 'hdf_back';
  const requiresVeneerPress =
    !isBackPanel &&
    material !== 'stone_slab' &&
    material !== 'alu_glass' &&
    Boolean(
      part.requiresVeneerPress ||
      finishIdStr.includes('veneer') ||
      finishIdStr.includes('press'),
    );

  let finish = part.finish;
  if (!finish) {
    if (material === 'stone_slab' || material === 'alu_glass' || isBackPanel) {
      finish = 'none'; // سنگ طبیعی/کوارتز، فریم آلومینیوم-شیشه و فیبر پشت رنگ/وکیوم نمی‌خواهند
    } else if (finishIdStr.includes('vacuum') || finishIdStr.includes('membrane')) {
      finish = 'membrane';
    } else if (
      finishIdStr.includes('polyurethane') ||
      finishIdStr.includes('paint') ||
      finishIdStr.includes('highgloss') ||
      finishIdStr.includes('supermatte')
    ) {
      finish = 'polyurethane';
    } else if (finishIdStr.includes('veneer') || finishIdStr.includes('press') || material === 'wood_veneer') {
      finish = 'wood_coating'; // سیلر، کیلر یا روغن چوب
    } else if (finishIdStr === 'finish_melamine' || finishIdStr === 'finish_raw') {
      finish = 'none';
    } else if (role === 'carcass' || role === 'filler' || role === 'shelf') {
      finish = 'none'; // بدنه کابینت، طبقه و فیلر آماده مصرف هستند و رنگ/وکیوم نمی‌خواهند
    } else if (material === 'raw_mdf') {
      finish = 'membrane'; // وکیوم ممبران (یا پلی‌اورتان در صورت سفارش)
    } else {
      finish = 'none'; // ملامینه یا هایگلاس آماده مصرف
    }
  }

  // ۴. استخراج ویژگی‌های ماشین‌کاری (Features) — کاملاً مهندسی و قطعی (Deterministic)
  const existingFeatures = part.features || {};

  // ج) فارسی‌بر ۴۵ درجه
  const edgeJointValues =
    part.edgeJoints && typeof part.edgeJoints === 'object'
      ? Object.values(part.edgeJoints)
      : [];
  const hasMiterEdgeJoint = edgeJointValues.includes('miter_45');
  const hasMiter45 = existingFeatures.hasMiter45 !== undefined
    ? existingFeatures.hasMiter45
    : part.hasMiter45 === false
      ? hasMiterEdgeJoint
      : Boolean(
          part.hasMiter45 ||
          part.isMiter45 ||
          hasMiterEdgeJoint ||
          (part.miter && part.miter !== 'none') ||
          part.notes?.includes('فارسی'),
        );

  // الف) تحلیل قطعی نیاز به CNC و دلایل فارسی آن (cncReasons)
  // سوراخ‌های دستی (h.manual === true) هرگز باعث ارسال قطعه به ایستگاه CNC نمی‌شوند
  const grooves = Array.isArray(part.grooves) ? part.grooves : [];
  const holes = Array.isArray(part.holes) ? part.holes : [];
  const cncHoles = holes.filter((h) => h && h.manual !== true);
  const pockets = Array.isArray(part.pockets) ? part.pockets : [];
  const cutouts = Array.isArray(part.cutouts) ? part.cutouts : [];
  const explicitCncOps = Array.isArray(part.cncOps) ? part.cncOps : [];

  const hasRealGrooves = grooves.length > 0;
  const hasCncBoring = cncHoles.length > 0 && part.cncBoring !== false;
  const hasPocketsOrCutouts = pockets.length > 0 || cutouts.length > 0;
  const hasNonRectContour = Boolean(part.isNonRectangular || isNonRectangularContour(part.contour));
  const hasLightLiner = Boolean(
    part.hasLightLiner ||
    (part.liner && part.liner !== 'none') ||
    name.includes('لاینر') ||
    part.notes?.includes('لاینر'),
  );
  const hasDuctCutout = Boolean(part.hasDuctCutout || name.includes('دودکش') || name.includes('برش هود'));
  const styleVal = part.styleId || part.style;
  const hasGlassRebate = Boolean(part.hasGlassRebate || styleVal === 'glass');
  const hasCarvedDoorPattern = Boolean(
    material !== 'alu_glass' &&
    (Boolean(part.doorModelCode) ||
      ((role === 'door' || role === 'drawer_front') && styleVal && styleVal !== 'flat' && styleVal !== 'custom')),
  );

  const cncReasons = [];
  const addReason = (reason) => {
    const clean = String(reason || '').trim();
    if (clean && !cncReasons.includes(clean)) cncReasons.push(clean);
  };

  if (Array.isArray(part.cncReasons)) {
    part.cncReasons.forEach(addReason);
  }

  let cncType = existingFeatures.cncType;

  if (material === 'stone_slab') {
    addReason('برش کانتور اسلب سنگ / کوارتز');
    if (!cncType) cncType = 'stone_contour';
  }
  if (hasLightLiner) {
    addReason('شیار لاینر LED');
    if (!cncType) cncType = 'led_groove';
  }
  if (hasDuctCutout) {
    addReason('برش دهانه دودکش / مکش CNC');
    if (!cncType) cncType = 'duct_cutout';
  }
  if (hasGlassRebate) {
    addReason('فاق شیشه‌خور ویترین CNC');
    if (!cncType) cncType = 'glass_rebate';
  }
  if (hasNonRectContour) {
    addReason('کانتور غیرمستطیلی');
    if (!cncType) cncType = 'curved_contour';
  }
  if (hasPocketsOrCutouts) {
    pockets.forEach((pk) => addReason(pk?.label || 'برش داخلی / پاکت CNC'));
    cutouts.forEach((ct) => addReason(ct?.label || 'برش داخلی / پاکت CNC'));
    if (!cncType) cncType = 'duct_cutout';
  }
  if (hasRealGrooves) {
    grooves.forEach((g) => addReason(g?.label || 'شیار CNC'));
    if (!cncType) cncType = 'door_design';
  }
  if (hasCarvedDoorPattern) {
    addReason(part.doorModelCode ? `طرح درب CNC (${part.doorModelCode})` : 'طرح درب CNC');
    if (!cncType) cncType = 'door_design';
  }
  if (hasMiter45) {
    addReason('فارسی‌بر ۴۵ درجه');
    if (!cncType) cncType = 'door_design';
  }
  if (edgeJointValues.includes('dado_groove') && !hasRealGrooves) {
    addReason('شیار کام و زبانه CNC');
    if (!cncType) cncType = 'door_design';
  }
  if (edgeJointValues.includes('minifix_dowel') && !hasCncBoring) {
    addReason('سوراخ‌کاری الیت و دوبل CNC');
    if (!cncType) cncType = 'nesting_drill';
  }
  if (hasCncBoring) {
    const hasCup35 = cncHoles.some((h) => Number(h?.d) >= 30 && Number(h?.d) <= 40);
    const hasSmallBore = cncHoles.some((h) => Number(h?.d) > 0 && Number(h?.d) < 30);
    const hasLargeCut = cncHoles.some((h) => Number(h?.d) > 40);
    if (hasCup35) addReason('جای لولا ۳۵ میلی‌متر');
    if (hasSmallBore) addReason('سوراخ‌کاری CNC');
    if (hasLargeCut) addReason('برش دایره‌ای CNC');
    if (!cncType) cncType = 'nesting_drill';
  }
  if (explicitCncOps.length > 0) {
    explicitCncOps.forEach((op) => addReason(op?.label || 'عملیات CNC'));
    if (!cncType) cncType = 'door_design';
  }

  let hasCNC;
  if (existingFeatures.hasCNC !== undefined) {
    hasCNC = Boolean(existingFeatures.hasCNC);
    if (hasCNC && cncReasons.length === 0) {
      if (cncType === 'nesting_drill') addReason('سوراخ‌کاری CNC');
      else if (cncType === 'cnc_kerf') addReason('شیار Kerf خم‌کاری');
      else if (cncType === 'cnc_ribs') addReason('برش قوس و دنده CNC');
      else if (cncType === 'gola_cnc') addReason('فرزکاری پروفیل گولا');
      else if (cncType === 'fluted_cnc') addReason('شیارزنی کرکره‌ای CNC');
      else addReason('عملیات CNC');
    }
    if (!hasCNC) {
      cncReasons.length = 0;
    }
  } else if (cncReasons.length > 0) {
    hasCNC = true;
  } else if (part.isCnc === true) {
    hasCNC = true;
    addReason('عملیات CNC');
    if (!cncType) cncType = 'door_design';
  } else {
    hasCNC = false;
  }

  // ب) نوار PVC (تعداد لبه‌ها) — قطعات بدون لبه (فیبر ۳ میل / edges: []) هرگز نوار نمی‌گیرند
  let pvcEdgesCount = existingFeatures.pvcEdgesCount;
  const hasExplicitZeroEdges =
    (Array.isArray(part.edges) && part.edges.length === 0) ||
    (part.edges &&
      typeof part.edges === 'object' &&
      !Array.isArray(part.edges) &&
      !['top', 'bottom', 'left', 'right', 'L1', 'L2', 'W1', 'W2'].some((k) => {
        const v = part.edges[k];
        return Boolean(v) && v !== '0' && v !== 'ندارد' && v !== 'none';
      }));

  if (role === 'back_panel' || material === 'hdf_back' || material === 'stone_slab' || material === 'alu_glass') {
    pvcEdgesCount = 0;
  } else if (hasExplicitZeroEdges) {
    pvcEdgesCount = 0;
  } else if (pvcEdgesCount === undefined) {
    if (Array.isArray(part.edges)) {
      // قرارداد جدید قطعه: edges = [{side:'L'|'T'|'R'|'B', bandLabel}]
      pvcEdgesCount = part.edges.length;
    } else if (part.edges && typeof part.edges === 'object') {
      pvcEdgesCount = ['top', 'bottom', 'left', 'right'].filter((side) => Boolean(part.edges[side])).length;
    } else if (part.pvcCode) {
      const c = String(part.pvcCode).toLowerCase();
      pvcEdgesCount = c.includes('4') ? 4 : c.includes('2') ? 2 : c.includes('1') ? 1 : 0;
    } else if (part.pvc1mm || part.pvc2mm) {
      pvcEdgesCount = (part.pvc2mm ? 1 : 0) + (part.pvc1mm ? 2 : 0);
    } else if (role === 'shelf') {
      pvcEdgesCount = 1; // طبقه فقط ۱ لبه نما نوار می‌خورد
    } else if (role === 'filler') {
      pvcEdgesCount = 2;
    } else if (role === 'drawer_front') {
      pvcEdgesCount = finish === 'membrane' ? 0 : 4;
    } else if (role === 'carcass') {
      pvcEdgesCount = name.includes('دیواره') ? 3 : 1; // دیواره ۳ لبه، کف و طبقات ۱ لبه
    } else if (role === 'door') {
      pvcEdgesCount = finish === 'membrane' ? 0 : 4; // ممبران نوار نمی‌خورد
    } else {
      pvcEdgesCount = 0;
    }
  }

  // د) سوراخکاری گازور (فقط سوراخ‌های غیر‌دستی CNC)
  const hasHingeDrill = existingFeatures.hasHingeDrill !== undefined
    ? existingFeatures.hasHingeDrill
    : Boolean(
        (hasCncBoring && cncHoles.some((h) => Number(h?.d) >= 30 && Number(h?.d) <= 40)) ||
        (role === 'door' && material !== 'alu_glass' && part.cncBoring !== false && (cncHoles.length > 0 || part.notes?.includes('لولا'))),
      );

  const cncFirst = part.cncFirst !== undefined ? part.cncFirst : material === 'stone_slab';
  const skipPvc = part.skipPvc !== undefined
    ? Boolean(part.skipPvc) || pvcEdgesCount <= 0
    : (pvcEdgesCount <= 0 || material === 'stone_slab' || material === 'alu_glass' || role === 'wood_blocking' || role === 'back_panel');

  const hasBackGroove = existingFeatures.hasBackGroove !== undefined
    ? Boolean(existingFeatures.hasBackGroove)
    : grooves.some((g) => /پشت|back|فیبر/i.test(String(g?.label || '')));

  return {
    ...part,
    role,
    material,
    finish,
    requiresVeneerPress,
    hasGlassWork: material === 'alu_glass' || hasGlassRebate,
    cncFirst,
    skipPvc,
    hasCNC,
    isCnc: hasCNC,
    cncReasons,
    features: {
      hasCNC,
      cncType: hasCNC ? (cncType || 'door_design') : null,
      pvcEdgesCount,
      hasMiter45,
      hasBackGroove: material === 'stone_slab' || material === 'alu_glass' ? false : hasBackGroove,
      hasHingeDrill,
      requiresVeneerPress,
      hasGlassWork: material === 'alu_glass' || hasGlassRebate,
    },
  };
}

/**
 * الگوریتم اصلی تولید خودکار ایستگاه‌های ساخت بر اساس ویژگی‌های مهندسی
 * (Material & Feature-Driven Routing Engine)
 */
export function generateProductionRoute(rawPart) {
  const part = resolvePartProfile(rawPart);

  // اگر کاربر دستی ایستگاه‌ها را ویرایش کرده، اولویت با تنظیمات کاربر است
  if (part.customStationsOverride && part.customStationsOverride.length > 0) {
    return part.customStationsOverride.map((st, idx) => ({
      ...st,
      stationBadge: `${idx + 1}: ${st.code || st.stationBadge || 'کارگاهی'}`,
    }));
  }

  const stations = [];
  const normalizedHardwareScope = String(part.hardwareScope || '').trim().toUpperCase();
  const omitAssembly =
    normalizedHardwareScope === 'NONE' ||
    normalizedHardwareScope === 'INSTALLER' ||
    normalizedHardwareScope === 'ON_SITE' ||
    part.omitAssembly === true;
  const finalStation = (hasPvc, parentUnitTitle = '') =>
    omitAssembly
      ? getPackOnlyStation(parentUnitTitle, normalizedHardwareScope)
      : getAssemblyStation(hasPvc, parentUnitTitle);

  // مسیر اختصاصی ویترین فریم آلومینیوم و شیشه دودی (برش ۴۵° پروفیل آلومینیوم ← مونتاژ فریم ← کنترل کیفیت)
  if (part.material === 'alu_glass') {
    stations.push(
      {
        id: 'cut',
        code: 'برش ۴۵°',
        title: 'برش ۴۵ درجه پروفیل آلومینیوم و قواره شیشه',
        description: 'برش فارسی ۴۵ درجه پروفیل آلومینیومی آنودایز با اره دوکله و آماده‌سازی شیشه سکوریت',
        category: 'miter',
        active: true,
        done: Boolean(part.isCut),
      },
      {
        id: 'alu_frame_assembly',
        code: 'مونتاژ فریم',
        title: 'مونتاژ فریم آلومینیومی و جاگذاری شیشه',
        description: 'اتصال گوشه‌های ۴۵ درجه با گونیا، نصب لاستیک درزگیر و جاگذاری شیشه دودی داخل فریم',
        category: 'assembly',
        active: true,
        done: false,
      },
      finalStation(false)
    );
    return finalizeStationBadges(stations);
  }

  // ۱. ایستگاه برش (مگر قطعات قوس‌دار / اسلب سنگ / CNC First که مستقیم روی روتاری CNC برش می‌خورند)
  if (!part.cncFirst) {
    stations.push({
      id: 'cut',
      code: 'برش',
      title: 'برش روی ورق (دورکن / پنل‌بر)',
      description: 'برش دقیق ابعاد با کسر تیغ اره',
      category: 'cut',
      active: true,
      done: Boolean(part.isCut),
    });
  }

  // اگر فیبر پشت است: بدون نوار PVC (فقط در صورت داشتن برش تاسیسات/لوله، CNC اضافه می‌شود)
  if (part.role === 'back_panel' || part.material === 'hdf_back') {
    if (part.features.hasCNC) {
      stations.push({
        id: 'cnc',
        code: 'CNC',
        title: 'برش CNC دهانه تاسیسات / لوله در فیبر پشت',
        description: 'بازکردن محل عبور لوله تخلیه سینک یا پریز در تخته پشت',
        category: 'cnc',
        active: true,
        done: false,
      });
    }
    stations.push(finalStation(false));
    return finalizeStationBadges(stations);
  }

  // ۱-ب. ایستگاه پرس روکش چوب طبیعی (پیش از نوار/CNC برای قطعات روکش طبیعی)
  if (part.requiresVeneerPress) {
    stations.push({
      id: 'veneer_press',
      code: 'پرس روکش',
      title: 'پرس روکش چوب طبیعی (گرم / سرد)',
      description: 'چسب‌زنی و پرس روکش طبیعی بلوط/گردو/راش روی مغز MDF',
      category: 'veneer_press',
      active: true,
      done: false,
    });
  }

  // ۲ و ۳. ترتیب استاندارد کارگاه تولید MDF ایران:
  //   - اگر قطعه فقط سوراخ‌کاری گازور/الیت (nesting_drill) دارد و نوار PVC می‌خورد: اول نوار PVC، بعد گازور/سوراخ‌کاری (تا فاصله ۲۲.۵mm از لبه نوارخورده دقیق باشد)
  //   - اگر قطعه ابزارخور رویه، شیار لاینر کافی‌بار، برش دودکش هود یا MDF خام ممبران/رنگ است: اول CNC، بعد نوار یا سنباده/وکیوم
  const hasExplicitNonEmptyEdges = Array.isArray(part.edges) && part.edges.length > 0;
  const needsPVC =
    !part.skipPvc &&
    part.features.pvcEdgesCount > 0 &&
    part.finish !== 'membrane' &&
    (part.finish !== 'polyurethane' || (hasExplicitNonEmptyEdges && !part.features.hasCNC));

  const isDrillOnlyAfterBanding =
    needsPVC &&
    part.features.hasCNC &&
    (part.requiresVeneerPress || (part.features.cncType === 'nesting_drill' && part.material !== 'raw_mdf'));

  const pushCncStation = () => {
    if (!part.features.hasCNC) return;
    const cncDescMap = {
      door_design: 'حکاکی طرح و ابزار درب CNC',
      led_groove: 'ایجاد شیار پروفیل نور مخفی (لاینر LED کافی‌بار)',
      duct_cutout: 'برش دهانه دودکش / مکش هود با CNC',
      glass_rebate: 'تخلیه فاق و جای شیشه ویترین با CNC',
      nesting_drill: part.features.hasHingeDrill
        ? 'سوراخ‌کاری جای لولا گازور ۳۵mm و اتصالات الیت'
        : 'سوراخ‌کاری اتصالات الیت، دوبل و پین طبقه',
      cnc_ribs: 'برش مسیر قوس و فاق‌وزبانه دنده/الگوی جزیره هلالی روی CNC روتاری',
      cnc_kerf: 'شیارکشی پشت ورق (CNC Kerf) با گام مهندسی برای خم‌کاری',
      gola_cnc: 'فرزکاری فاق پروفیل گولا (Gola L/C) روی دیواره / دستگیره مخفی J-Pull',
      fluted_cnc: 'شیارزنی عمودی کرکره‌ای (Fluted Slats)',
      curved_contour: 'برش کانتور هلالی صفحه رویه و گردبری CNC',
      stone_contour: 'برش کانتور CNC اسلب سنگ / کوارتز، درآوردن جای سینک/گاز و ابزار لبه',
    };
    const isGazorDrill = part.features.cncType === 'nesting_drill' && part.features.hasHingeDrill;
    const cncTitle = part.material === 'stone_slab'
      ? 'سی‌ان‌سی سنگ و کوارتز (ایستگاه اول)'
      : part.cncFirst
        ? 'سی‌ان‌سی روتاری قوس (ایستگاه اول)'
        : isGazorDrill
          ? 'سوراخ‌کاری گازور ۳۵mm / سی‌ان‌سی'
          : 'سی‌ان‌سی (CNC / شیار و ابزار)';
    stations.push({
      id: part.features.cncType === 'cnc_kerf' ? 'cnc_kerf' : 'cnc',
      code: part.features.cncType === 'cnc_kerf' ? 'شیار Kerf' : isGazorDrill ? 'گازور/CNC' : 'CNC',
      title: cncTitle,
      description:
        part.cncReasons && part.cncReasons.length > 0
          ? part.cncReasons.join(' • ')
          : (cncDescMap[part.features.cncType || 'door_design'] || 'طرح و ابزارزنی CNC'),
      category: 'cnc',
      active: true,
      done: false,
    });
  };

  const pushPvcStation = () => {
    if (!needsPVC) return;
    stations.push({
      id: 'pvc_edge',
      code: 'PVC',
      title: `نوار لبه چسبان (${part.features.pvcEdgesCount} لبه)`,
      description: part.pvc2mm || part.role === 'door' || part.role === 'drawer_front'
        ? 'نوار ۲ میل لبه‌های نما و پرداخت گوشه‌ها'
        : 'چسباندن نوار PVC همرنگ و پرداخت لبه‌ها',
      category: 'edge',
      active: true,
      done: false,
    });
  };

  if (isDrillOnlyAfterBanding) {
    pushPvcStation();
    pushCncStation();
  } else {
    pushCncStation();
  }

  if (part.features.hasMiter45) {
    stations.push({
      id: 'miter_45',
      code: '۴۵°',
      title: 'برش فارسی ۴۵ درجه',
      description: 'فارسی‌بری لبه‌ها برای اتصال مخفی',
      category: 'miter',
      active: true,
      done: false,
    });
  }

  // ۲-ب. ایستگاه خم‌کاری قوس روی اسکلت و سنباده قوسی (مخصوص پوسته‌های هلالی)
  if (part.hasBendPress) {
    stations.push(
      {
        id: 'bend_press',
        code: 'خم‌کاری قوس',
        title: 'خم‌کاری و تزریق چسب پلی‌اورتان روی اسکلت',
        description: 'خواباندن پوسته دور دنده‌ها، تزریق چسب در شیارها و کلاف‌بندی',
        category: 'finish',
        active: true,
        done: false,
      },
      {
        id: 'sand_arch',
        code: 'سنباده قوس',
        title: 'سنباده‌زنی قوسی با پد نرم',
        description: 'پرداخت بدون پله سطح منحنی پیش از رنگ یا وکیوم',
        category: 'finish',
        active: true,
        done: false,
      }
    );
  }

  if (!isDrillOnlyAfterBanding) {
    pushPvcStation();
  }

  // ۴. مراحل پوشش سطح و رنگ (فقط برای متریال‌های خام، پرداخت سفارش‌داده‌شده یا روکش چوب)
  if (part.finish === 'membrane') {
    stations.push(
      {
        id: 'sand_rough',
        code: 'سنباده زبر',
        title: 'سنباده‌زنی و بتونه‌کاری (مرحله اول)',
        description: 'سنباده زبر ۱۲۰ و بتونه‌کاری درزها',
        category: 'finish',
        active: true,
        done: false,
      },
      {
        id: 'sand_fine',
        code: 'سنباده نرم',
        title: 'سنباده‌زنی نهایی (نرم)',
        description: 'سنباده ۲۴۰ / ۴۰۰ برای خواب چوب و آماده‌سازی سطح',
        category: 'finish',
        active: true,
        done: false,
      },
      {
        id: 'vacuum_glue',
        code: 'چسب وکیوم',
        title: 'چسب‌زنی (پاشش چسب وکیوم)',
        description: 'پاشش یکنواخت چسب پلی‌اورتان پایه آب',
        category: 'glue',
        active: true,
        done: false,
      },
      {
        id: 'membrane_press',
        code: 'پرس وکیوم',
        title: 'روکش / پرس وکیوم ممبران',
        description: 'پرس تحت حرارت و فشار منفی',
        category: 'vacuum',
        active: true,
        done: false,
      },
      {
        id: 'trim',
        code: 'تریم',
        title: 'برش نهایی / تریم',
        description: 'برش نهایی و پیرایش لبه‌های وکیوم',
        category: 'trim',
        active: true,
        done: false,
      }
    );
  } else if (part.finish === 'polyurethane') {
    stations.push(
      {
        id: 'sand_rough',
        code: 'سنباده و آستر',
        title: 'سنباده‌زنی و پاشش آستر (پرایمر)',
        description: 'بتونه‌کاری و پاشش آستر پلی‌اورتان',
        category: 'finish',
        active: true,
        done: false,
      },
      {
        id: 'paint_final',
        code: 'رنگ نهایی',
        title: 'پاشش رنگ نهایی پلی‌اورتان',
        description: 'رنگ‌آمیزی در اتاق رنگ و خشک‌شدن',
        category: 'paint',
        active: true,
        done: false,
      }
    );
  } else if (part.finish === 'wood_coating' && (part.material === 'wood_veneer' || part.requiresVeneerPress)) {
    stations.push(
      {
        id: 'sand_wood',
        code: 'سنباده چوب',
        title: 'سنباده‌زنی روکش چوب',
        description: 'آماده‌سازی سطح روکش طبیعی',
        category: 'finish',
        active: true,
        done: false,
      },
      {
        id: 'trim',
        code: 'تریم',
        title: 'برش نهایی / تریم',
        description: 'برش نهایی و پیرایش لبه‌های روکش طبیعی',
        category: 'trim',
        active: true,
        done: false,
      },
      {
        id: 'sealer_killer',
        code: 'سیلر و کیلر',
        title: 'رنگ‌آمیزی / سیلر و کیلر',
        description: 'پوشش محافظ و جلای روکش چوب',
        category: 'paint',
        active: true,
        done: false,
      }
    );
  }

  // ۴-ب. ایستگاه شیشه و آلومینیوم (برای درب‌های شیشه‌خور و ویترین)
  if (part.hasGlassWork && part.material !== 'alu_glass') {
    stations.push({
      id: 'glass_fit',
      code: 'شیشه',
      title: 'برش و جاگذاری شیشه سکوریت / فریم',
      description: 'نصب شیشه سکوریت دودی یا شفاف و لاستیک درزگیر داخل فاق درب',
      category: 'glass',
      active: true,
      done: false,
    });
  }

  // ۵. کنترل کیفیت و مونتاژ یونیت مادر (در حالت بدون یراق/مونتاژ، فقط کنترل کیفیت و بسته‌بندی)
  stations.push(finalStation(needsPVC, part.parentUnitTitle));

  return finalizeStationBadges(stations);
}

function getPackOnlyStation(parentUnitTitle = '', hardwareScope = '') {
  const unitSuffix = parentUnitTitle && !parentUnitTitle.includes('متفرقه') ? ` (${parentUnitTitle})` : '';
  const isOnSite = hardwareScope === 'INSTALLER' || hardwareScope === 'ON_SITE';
  return {
    id: 'qc_pack',
    code: 'بسته‌بندی',
    title: `کنترل کیفیت و بسته‌بندی${unitSuffix}`,
    description: isOnSite
      ? 'کنترل ابعاد، لیبل‌زنی و بسته‌بندی قطعات جهت مونتاژ و نصب در محل (بدون مونتاژ کارگاهی)'
      : 'کنترل ابعاد، لیبل‌زنی و بسته‌بندی قطعات بدون مونتاژ و یراق‌آلات',
    category: 'qc',
    active: true,
    done: false,
  };
}

function getAssemblyStation(hasPVC, parentUnitTitle = '') {
  const unitSuffix = parentUnitTitle && !parentUnitTitle.includes('متفرقه') ? ` (${parentUnitTitle})` : '';
  return {
    id: 'qc_assembly',
    code: 'مونتاژ',
    title: `مونتاژ یونیت و کنترل کیفیت${unitSuffix}`,
    description: hasPVC
      ? 'مونتاژ بدنه و نصب یراق بلوم، کنترل لبه‌های نوار و بسته‌بندی'
      : 'مونتاژ، بررسی کیفیت سطح و بسته‌بندی با فوم و سلفون',
    category: 'assembly',
    active: true,
    done: false,
  };
}

/**
 * شماره‌گذاری داینامیک ایستگاه‌ها بر اساس اندیس ردیف در پایپلاین
 */
function finalizeStationBadges(stations) {
  let activeIndex = 0;
  return stations.map((st) => {
    const id = String(st.stationId || st.id || '').toLowerCase();
    const canonicalCode =
      id === 'cut'
        ? 'SAW'
        : id === 'veneer_press'
          ? 'VENEER_PRESS'
          : id === 'pvc_edge' || id === 'pvc' || id === 'banding'
            ? 'EDGE'
            : id === 'cnc' || id === 'cnc_kerf' || id === 'miter_45'
              ? 'CNC'
              : id.startsWith('sand')
                ? 'SANDING'
                : id === 'vacuum_glue' || id === 'glue'
                  ? 'GLUE'
                  : id === 'membrane_press' || id === 'vacuum' || id === 'bend_press'
                    ? 'VACUUM'
                    : id === 'trim' || id === 'trimming' || id === 'final_trim'
                      ? 'TRIM'
                      : id === 'paint_final' || id === 'sealer_killer' || id === 'primer' || id === 'paint'
                      ? 'PAINT'
                      : id === 'glass_fit' || id === 'glass' || id === 'alu_frame_assembly'
                        ? 'GLASS'
                        : id === 'qc_pack'
                          ? 'QC_PACK'
                          : 'ASSM';
    if (st.active) {
      activeIndex++;
      return {
        ...st,
        canonicalCode,
        stationBadge: `${activeIndex}: ${st.code}`,
        note: st.description,
      };
    }
    return {
      ...st,
      canonicalCode,
      stationBadge: st.code,
      note: st.description,
    };
  });
}

/**
 * ارزیابی جامع مسیر تولید یک قطعه همراه با دلایل فارسی CNC و کدهای استاندارد کاردو ERP
 */
export function evaluatePartRouting(rawPart) {
  const profile = resolvePartProfile(rawPart);
  const preserveExplicitOrder = Boolean(
    rawPart?.preserveExplicitOrder === true &&
      Array.isArray(rawPart?.customWorkflowSteps) &&
      rawPart.customWorkflowSteps.length > 0,
  );
  if (preserveExplicitOrder) {
    const customWorkflowSteps = buildCanonicalWorkflowSteps(rawPart.customWorkflowSteps);
    const canonicalStationCodes = customWorkflowSteps.map((s) => s.stationCode);
    return {
      profile,
      route: customWorkflowSteps,
      hasCNC: Boolean(profile.hasCNC || canonicalStationCodes.includes('CNC')),
      cncReasons: profile.cncReasons || [],
      canonicalStationCodes,
      customWorkflowSteps,
      preserveExplicitOrder: true,
    };
  }
  const route = generateProductionRoute(rawPart);
  const canonicalStationCodes = mapRouteToCanonicalStationCodes(route);
  const customWorkflowSteps = buildCanonicalWorkflowSteps(route);
  return {
    profile,
    route,
    hasCNC: Boolean(profile.hasCNC),
    cncReasons: profile.cncReasons || [],
    canonicalStationCodes,
    customWorkflowSteps,
    preserveExplicitOrder: false,
  };
}

/**
 * نام مستعار جهت حفظ سازگاری با سایر ماژول‌ها
 */
export const generateDefaultWorkflow = generateProductionRoute;

/**
 * دریافت مرحله فعال بعدی (Next Station) که هنوز انجام نشده است
 */
export function getNextStation(workflow) {
  if (!workflow || workflow.length === 0) {
    return { key: 'pvc_edge', code: 'PVC', badge: '۲: PVC', title: 'نوار PVC' };
  }

  const activeSteps = workflow.filter((s) => s.active);
  const nextIncomplete = activeSteps.find((s) => s.id !== 'cut' && !s.done);

  if (!nextIncomplete) {
    const allDone = activeSteps.every((s) => s.done);
    return {
      key: 'qc_assembly',
      code: 'مونتاژ',
      badge: allDone ? '✓ تکمیل' : 'مونتاژ',
      title: allDone ? 'تکمیل شده' : 'کنترل کیفیت و مونتاژ',
    };
  }

  return {
    key: nextIncomplete.id,
    code: nextIncomplete.code || 'کارگاهی',
    badge: nextIncomplete.stationBadge || `${nextIncomplete.code || nextIncomplete.title}`,
    title: nextIncomplete.title,
    category: nextIncomplete.category,
  };
}

/**
 * تعیین رنگ قطعه بر اساس وضعیت برش و ایستگاه بعدی
 */
export function getPartColorByStation(part, workflow, isCut = false) {
  if (isCut) {
    return '#dc2626'; // قرمز مشخص = بریده شده و برچسب‌خورده در ایستگاه برش
  }

  const next = getNextStation(workflow);
  const cat = next.category || (next.key.includes('pvc') ? 'edge' : next.key.includes('cnc') ? 'cnc' : 'edge');
  return STATION_COLORS[cat] || STATION_COLORS[next.key] || '#0284c7';
}
