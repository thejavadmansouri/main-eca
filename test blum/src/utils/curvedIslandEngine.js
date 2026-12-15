/**
 * موتور هندسه، قطعه‌بندی کارگاهی، خروجی DXF و ترتیب مراحل تولید
 * برای «جزیره هلالی / قوس‌دار» و «اشکال آزاد معمارانه (Free-form Millwork)»
 *
 * لایه‌های مهندسی تولید در کارگاه:
 *   ۱. اسکلت قوس‌دار (CNC First: صفحه کف/سقف هلالی + دنده‌های عمودی فاق‌وزبانه)
 *   ۲. باکس‌ها و کشوهای مستقیم/ذوزنقه‌ای داخل جزیره (Cut First → PVC → Drill)
 *   ۳. پوسته خم بیرونی (CNC Kerf شیاردار یا اسلت کرکره‌ای Fluted)
 *   ۴. صفحه رویه هلالی (MDF دولایه فارسی‌بر یا فایل DXF سنگ/کورین)
 */

import { saveTextFile } from './saveFile.js';
import {
  buildRoundedRectGeometry,
  hasAnyCornerCurve,
  primitivesToDxfEntities,
} from './cornerCurveEngine.js';
import { selectBlumRunnerLength, calculatePartWeightKg, calculateBlumHingeCount } from './blumHardwareEngine.js';
import { generateProductionRoute, getNextStation } from './workflowGenerator.js';

export const CURVED_SHAPES = [
  { id: 'capsule', label: 'کپسولی (دوطرف نیم‌دایره)', desc: 'جزیره مدور پرطرفدار با دو سر قوس کامل' },
  { id: 'single_arc', label: 'تک‌قوس جلو (هلالی)', desc: 'پشت صاف و نمای جلو دارای کمان قوس‌دار' },
  { id: 'serpentine', label: 'موج‌دار S-شکل (Serpentine)', desc: 'طرح لوکس معمارانه با انحنای موجی پیوسته' },
  { id: 'l_curved', label: 'جزیره L با گوشه گرد', desc: 'جزیره ال‌شکل با شعاع گردش نرم در کنج' },
  { id: 'freeform', label: 'فرم آزاد کاربر (Free-form)', desc: 'چندضلعی آزاد با تبدیل گوشه‌ها به قوس دلخواه' },
];

export const DEFAULT_FREEFORM_POINTS = [
  { x: -1100, y: -420 },
  { x: 1100, y: -420 },
  { x: 1250, y: 120 },
  { x: 650, y: 480 },
  { x: -750, y: 450 },
  { x: -1250, y: 80 },
];

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function dist2D(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * تبدیل چندضلعی آزاد به کانتور گوشه‌گرد (Fillet Radius) با محاسبه نقاط پیوسته
 */
function buildFilletedPolygonPoints(rawPts, filletRadius = 180, arcSteps = 10) {
  const pts = Array.isArray(rawPts) && rawPts.length >= 3 ? rawPts : DEFAULT_FREEFORM_POINTS;
  const n = pts.length;
  const result = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const u1x = v1x / len1;
    const u1y = v1y / len1;
    const u2x = v2x / len2;
    const u2y = v2y / len2;

    const dot = Math.max(-0.999, Math.min(0.999, u1x * u2x + u1y * u2y));
    const angle = Math.acos(dot);
    const localR = clampNum(curr.radius ?? filletRadius, 0, Math.min(len1, len2) * 0.45, filletRadius);

    if (localR < 8 || angle > Math.PI - 0.05 || angle < 0.08) {
      result.push({ x: curr.x, y: curr.y, isCurved: false });
      continue;
    }

    const tanDist = Math.min(localR / Math.tan(angle / 2), Math.min(len1, len2) * 0.45);
    const pStart = { x: curr.x + u1x * tanDist, y: curr.y + u1y * tanDist };
    const pEnd = { x: curr.x + u2x * tanDist, y: curr.y + u2y * tanDist };

    // قوس درجه دو بزیه برای نرمی گوشه فیلت‌خورده
    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps;
      const omt = 1 - t;
      result.push({
        x: omt * omt * pStart.x + 2 * omt * t * curr.x + t * t * pEnd.x,
        y: omt * omt * pStart.y + 2 * omt * t * curr.y + t * t * pEnd.y,
        isCurved: true,
      });
    }
  }
  return result;
}

/**
 * محاسبه کانتور ۲D، طول کمان قوس، محیط کل و مساحت صفحه رویه (واحد: میلی‌متر)
 */
export function generateCurvedContour(config = {}) {
  const shapeType = config.shapeType || 'capsule';
  const lengthMm = clampNum(config.length, 1000, 4800, 2200);
  const depthMm = clampNum(config.depth, 600, 1800, 950);
  const arcDepthMm = clampNum(config.arcDepth, 80, 700, 260);
  const waveAmpMm = clampNum(config.waveAmplitude, 60, 400, 180);
  const filletR = clampNum(config.filletRadius, 40, 600, 240);

  let points = [];
  let arcLengthMm = 0;
  let minRadiusMm = depthMm / 2;

  if (shapeType === 'capsule') {
    const r = depthMm / 2;
    const straightHalf = Math.max(50, lengthMm / 2 - r);
    const steps = 20;
    // نیم‌دایره راست (از -90 تا +90)
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI / 2 + (i / steps) * Math.PI;
      points.push({ x: straightHalf + Math.cos(a) * r, y: Math.sin(a) * r, isCurved: true });
    }
    // نیم‌دایره چپ (از +90 تا +270)
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI / 2 + (i / steps) * Math.PI;
      points.push({ x: -straightHalf + Math.cos(a) * r, y: Math.sin(a) * r, isCurved: true });
    }
    arcLengthMm = Math.round(2 * Math.PI * r);
    minRadiusMm = r;
  } else if (shapeType === 'single_arc') {
    const halfW = lengthMm / 2;
    const backY = -depthMm / 2;
    const sagitta = Math.max(40, arcDepthMm);
    // فرمول دایره عبوری از سه نقطه: (-halfW, frontEdgeY), (0, depthMm/2), (halfW, frontEdgeY)
    const R = (halfW * halfW + sagitta * sagitta) / (2 * sagitta);
    const cy = depthMm / 2 - R;
    const halfTheta = Math.asin(Math.min(0.999, halfW / R));
    const steps = 28;

    points.push({ x: -halfW, y: backY, isCurved: false });
    points.push({ x: halfW, y: backY, isCurved: false });
    // کمان جلو از راست به چپ
    for (let i = 0; i <= steps; i++) {
      const angle = Math.PI / 2 - halfTheta + (i / steps) * (2 * halfTheta);
      points.push({
        x: Math.cos(angle) * R,
        y: cy + Math.sin(angle) * R,
        isCurved: true,
      });
    }
    arcLengthMm = Math.round(2 * halfTheta * R);
    minRadiusMm = Math.round(R);
  } else if (shapeType === 'serpentine') {
    const halfW = lengthMm / 2;
    const halfD = depthMm / 2;
    const steps = 36;
    // لبه پایین موج‌دار
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = -halfW + t * lengthMm;
      const wave = Math.sin(t * Math.PI * 2) * waveAmpMm;
      points.push({ x, y: -halfD + wave, isCurved: true });
    }
    // لبه بالا موج‌دار
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const x = -halfW + t * lengthMm;
      const wave = Math.sin(t * Math.PI * 2) * waveAmpMm;
      points.push({ x, y: halfD + wave, isCurved: true });
    }
    // محاسبه عددی طول دو لبه قوس‌دار
    let curveLen = 0;
    for (let i = 1; i <= steps; i++) curveLen += dist2D(points[i - 1], points[i]);
    arcLengthMm = Math.round(curveLen * 2);
    minRadiusMm = Math.max(180, Math.round((lengthMm * lengthMm) / (36 * waveAmpMm)));
  } else if (shapeType === 'l_curved') {
    const halfW = lengthMm / 2;
    const halfD = depthMm / 2;
    const wingLen = clampNum(config.wingLength, 700, 2200, Math.round(depthMm * 1.45));
    const wingW = Math.min(lengthMm * 0.48, clampNum(config.wingWidth, 550, 1200, 820));
    const poly = [
      { x: -halfW, y: -halfD, radius: filletR },
      { x: halfW, y: -halfD, radius: filletR },
      { x: halfW, y: -halfD + wingLen, radius: filletR },
      { x: halfW - wingW, y: -halfD + wingLen, radius: filletR * 0.7 },
      { x: halfW - wingW, y: halfD, radius: filletR * 0.6 },
      { x: -halfW, y: halfD, radius: filletR },
    ];
    points = buildFilletedPolygonPoints(poly, filletR, 10);
    minRadiusMm = filletR;
  } else {
    // freeform polygon با گوشه‌های گرد
    points = buildFilletedPolygonPoints(config.freeformPoints || DEFAULT_FREEFORM_POINTS, filletR, 10);
    minRadiusMm = filletR;
  }

  // محاسبه محیط کل، مساحت (Shoelace Formula) و طول بخش‌های قوس‌دار
  let perimeterMm = 0;
  let signedArea = 0;
  let computedCurveArc = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const seg = dist2D(p1, p2);
    perimeterMm += seg;
    if (p1.isCurved || p2.isCurved) computedCurveArc += seg;
    signedArea += p1.x * p2.y - p2.x * p1.y;
    if (p1.x < minX) minX = p1.x;
    if (p1.x > maxX) maxX = p1.x;
    if (p1.y < minY) minY = p1.y;
    if (p1.y > maxY) maxY = p1.y;
  }

  if (!arcLengthMm) {
    arcLengthMm = Math.round(computedCurveArc || perimeterMm * 0.65);
  }

  const areaSqm = Number((Math.abs(signedArea) / 2 / 1_000_000).toFixed(3));
  const svgPath =
    points.length > 0
      ? `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} ` +
        points
          .slice(1)
          .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ') +
        ' Z'
      : '';

  return {
    shapeType,
    points,
    svgPath,
    arcLengthMm: Math.round(arcLengthMm),
    perimeterMm: Math.round(perimeterMm),
    areaSqm,
    minRadiusMm: Math.round(minRadiusMm),
    boundingBox: {
      widthMm: Math.round(maxX - minX),
      depthMm: Math.round(maxY - minY),
      minX: Math.round(minX),
      maxX: Math.round(maxX),
      minY: Math.round(minY),
      maxY: Math.round(maxY),
    },
  };
}

/**
 * محاسبه مشخصات فنی شیارزنی Kerf برای خم کردن ام‌دی‌اف
 */
export function computeKerfSpecs(minRadiusMm = 300, boardThicknessMm = 16) {
  const safeR = Math.max(80, minRadiusMm);
  const t = Math.max(8, boardThicknessMm);
  const remainingSkinMm = 1.4; // ضخامت باقی‌مانده رویه برای جلوگیری از شکستن
  const cutDepthMm = Number((t - remainingSkinMm).toFixed(1));
  const kerfBladeWidthMm = 3.2;
  // فرمول دقیق گام شیار: pitch = R * bladeWidth / (t - remainingSkin)
  const rawPitch = (safeR * kerfBladeWidthMm) / cutDepthMm;
  const kerfSpacingMm = Math.max(10, Math.min(38, Math.round(rawPitch)));
  return {
    boardThicknessMm: t,
    remainingSkinMm,
    cutDepthMm,
    kerfBladeWidthMm,
    kerfSpacingMm,
  };
}

/**
 * موتور جامع قطعه‌بندی، یراق بلوم، ملزومات و ترتیب مراحل ساخت جزیره هلالی / فرم آزاد
 */
export function buildCurvedIslandSpec(rawConfig = {}, catalogs = null) {
  const cfg = {
    shapeType: rawConfig.shapeType || 'capsule',
    title: rawConfig.title || 'جزیره هلالی اختصاصی',
    length: clampNum(rawConfig.length, 1000, 4800, 2200),
    depth: clampNum(rawConfig.depth, 600, 1800, 950),
    height: clampNum(rawConfig.height, 760, 1080, 900),
    plinthHeight: clampNum(rawConfig.plinthHeight, 60, 160, 100),
    arcDepth: clampNum(rawConfig.arcDepth, 80, 700, 260),
    waveAmplitude: clampNum(rawConfig.waveAmplitude, 60, 400, 180),
    filletRadius: clampNum(rawConfig.filletRadius, 40, 600, 240),
    overhangMm: clampNum(rawConfig.overhangMm, 0, 450, 280),
    ribSpacingMm: clampNum(rawConfig.ribSpacingMm, 120, 350, 200),
    skinMethod: rawConfig.skinMethod || 'kerf_mdf', // 'kerf_mdf' | 'fluted_slats'
    countertopType: rawConfig.countertopType || 'mdf_32', // 'mdf_32' | 'stone_dxf'
    finishType: rawConfig.finishType || 'polyurethane', // 'polyurethane' | 'membrane' | 'wood_coating'
    drawerCount: clampNum(rawConfig.drawerCount, 0, 6, 3),
    hasToeKickLed: rawConfig.hasToeKickLed ?? true,
    hasWaterfallSide: rawConfig.hasWaterfallSide ?? false,
    carcassMaterialId: rawConfig.carcassMaterialId || 'white_16',
    skinMaterialId: rawConfig.skinMaterialId || 'raw_18',
    slatMaterialId: rawConfig.slatMaterialId || 'oak_18',
    countertopMaterialId: rawConfig.countertopMaterialId || '',
    freeformPoints: rawConfig.freeformPoints || DEFAULT_FREEFORM_POINTS,
    wingLength: rawConfig.wingLength,
    wingWidth: rawConfig.wingWidth,
  };

  const contour = generateCurvedContour(cfg);
  const carcassH = cfg.height - cfg.plinthHeight - 32; // ارتفاع مفید بدنه بدون پاخور و صفحه ۳۲ میل
  const ribDepth = Math.max(180, Math.round(cfg.depth - cfg.overhangMm - 18));
  const kerf = computeKerfSpecs(contour.minRadiusMm, 16);

  const parts = [];
  const pushPart = (p) => {
    const route = generateProductionRoute(p);
    parts.push({
      ...p,
      productionRoute: route,
      nextStation: getNextStation(route),
    });
  };

  // ═══════════════════════════════════════════════════════════════
  // لایه ۱: اسکلت قوس‌دار (CNC First — مستقیم روی دستگاه CNC روتاری)
  // ═══════════════════════════════════════════════════════════════
  const bbW = contour.boundingBox.widthMm;
  const bbD = Math.max(320, contour.boundingBox.depthMm - cfg.overhangMm);
  const plateSegments = bbW > 2400 ? 2 : 1;

  pushPart({
    id: 'curved_base_plate',
    name: 'صفحه الگوی کف هلالی اسکلت',
    layerGroup: '۱. اسکلت قوس‌دار (CNC First)',
    count: plateSegments,
    length: Math.round(bbW / plateSegments),
    width: Math.round(bbD),
    thickness: 18,
    materialId: cfg.carcassMaterialId,
    material: 'ام‌دی‌اف ۱۸ میل / پلای‌وود الگو',
    role: 'carcass',
    materialType: 'melamine_mdf',
    finish: 'none',
    cncFirst: true,
    skipPvc: true,
    features: { hasCNC: true, cncType: 'cnc_ribs', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    allowRotation: false,
    notes: 'ایستگاه ۱ مستقیم CNC (برش قوس + شیار فاق پازل دنده‌ها، بدون نوار PVC)',
  });

  pushPart({
    id: 'curved_top_plate',
    name: 'صفحه الگوی سقف هلالی اسکلت',
    layerGroup: '۱. اسکلت قوس‌دار (CNC First)',
    count: plateSegments,
    length: Math.round(bbW / plateSegments),
    width: Math.round(bbD),
    thickness: 18,
    materialId: cfg.carcassMaterialId,
    material: 'ام‌دی‌اف ۱۸ میل / پلای‌وود الگو',
    role: 'carcass',
    materialType: 'melamine_mdf',
    finish: 'none',
    cncFirst: true,
    skipPvc: true,
    features: { hasCNC: true, cncType: 'cnc_ribs', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    allowRotation: false,
    notes: 'ایستگاه ۱ مستقیم CNC (برش مسیر قوس + حفره سبک‌سازی و عبور لوله/سیم)',
  });

  const ribCount = Math.max(5, Math.ceil(contour.arcLengthMm / cfg.ribSpacingMm));
  pushPart({
    id: 'curved_vertical_ribs',
    name: 'دنده عمودی قوس جزیره (Ribs فاق‌دار)',
    layerGroup: '۱. اسکلت قوس‌دار (CNC First)',
    count: ribCount,
    length: carcassH,
    width: Math.min(280, Math.max(140, Math.round(ribDepth * 0.35))),
    thickness: 18,
    materialId: cfg.carcassMaterialId,
    material: 'ام‌دی‌اف ۱۸ میل / پلای‌وود سازه‌ای',
    role: 'carcass',
    materialType: 'melamine_mdf',
    finish: 'none',
    cncFirst: true,
    skipPvc: true,
    features: { hasCNC: true, cncType: 'cnc_ribs', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
    allowRotation: true,
    notes: `گام استقرار هر ${cfg.ribSpacingMm}mm (${ribCount} عدد) — مستقیم CNC بدون نوار`,
  });

  // ═══════════════════════════════════════════════════════════════
  // لایه ۲: باکس‌های داخلی و کشوهای داخل جزیره (Cut First → PVC)
  // ═══════════════════════════════════════════════════════════════
  const innerSpan = Math.max(600, Math.round(cfg.length * 0.58));
  const innerDepth = Math.max(360, Math.round(ribDepth - 40));
  const moduleCount = innerSpan >= 1400 ? 2 : 1;
  const moduleW = Math.round(innerSpan / moduleCount);

  pushPart({
    id: 'inner_gables',
    name: 'دیواره باکس‌های داخلی جزیره',
    layerGroup: '۲. باکس‌ها و کشوهای داخلی',
    count: moduleCount * 2,
    length: carcassH,
    width: innerDepth,
    thickness: 16,
    materialId: cfg.carcassMaterialId,
    role: 'carcass',
    materialType: 'melamine_mdf',
    finish: 'none',
    edges: [{ side: 'L', bandLabel: '1mm' }, { side: 'T', bandLabel: '1mm' }, { side: 'B', bandLabel: '1mm' }],
    allowRotation: false,
    notes: 'ایستگاه ۱: دورکن ← نوار PVC سه لبه ← دریل ریل بلوم',
  });

  pushPart({
    id: 'inner_bottoms',
    name: 'کف و کلاف باکس‌های داخلی',
    layerGroup: '۲. باکس‌ها و کشوهای داخلی',
    count: moduleCount * 2,
    length: moduleW - 32,
    width: innerDepth,
    thickness: 16,
    materialId: cfg.carcassMaterialId,
    role: 'carcass',
    materialType: 'melamine_mdf',
    finish: 'none',
    edges: [{ side: 'L', bandLabel: '1mm' }],
    allowRotation: true,
  });

  pushPart({
    id: 'inner_back_hdf',
    name: 'فیبر پشت باکس داخلی (۴ میل)',
    layerGroup: '۲. باکس‌ها و کشوهای داخلی',
    count: moduleCount,
    length: carcassH - 12,
    width: moduleW - 12,
    thickness: 4,
    materialId: 'fiber_4',
    role: 'back_panel',
    materialType: 'hdf_back',
    finish: 'none',
    allowRotation: true,
  });

  const runnerSpec = selectBlumRunnerLength(innerDepth, 16, 4, 'GROOVED');
  if (cfg.drawerCount > 0) {
    const drawerFrontH = Math.round((carcassH - (cfg.drawerCount - 1) * 4) / cfg.drawerCount);
    pushPart({
      id: 'island_drawer_fronts',
      name: 'نمای کشو داخلی جزیره (بدون دستگیره)',
      layerGroup: '۲. باکس‌ها و کشوهای داخلی',
      count: cfg.drawerCount,
      length: drawerFrontH,
      width: moduleW - 4,
      thickness: 18,
      materialId: cfg.skinMaterialId,
      role: 'drawer_front',
      materialType: 'raw_mdf',
      finish: cfg.finishType,
      isCnc: true,
      features: { hasCNC: true, cncType: 'gola_cnc', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
      allowRotation: false,
      notes: 'ابزار مخفی J-Pull یا TIP-ON بلوم — رنگ پلی‌اورتان بدون نوار PVC',
    });

    pushPart({
      id: 'island_drawer_boxes',
      name: 'دیواره و کف باکس کشو تاندوم',
      layerGroup: '۲. باکس‌ها و کشوهای داخلی',
      count: cfg.drawerCount * 3,
      length: runnerSpec.nominalLengthMm,
      width: 150,
      thickness: 16,
      materialId: cfg.carcassMaterialId,
      role: 'carcass',
      materialType: 'melamine_mdf',
      finish: 'none',
      edges: [{ side: 'T', bandLabel: '1mm' }],
      allowRotation: true,
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // لایه ۳: پوسته خم‌شونده بیرونی (CNC Kerf MDF یا کرکره‌ای Fluted)
  // ═══════════════════════════════════════════════════════════════
  if (cfg.skinMethod === 'kerf_mdf') {
    const skinSegments = Math.max(1, Math.ceil(contour.arcLengthMm / 2400));
    const segArcW = Math.round(contour.arcLengthMm / skinSegments);
    const kerfSlotCount = Math.round(contour.arcLengthMm / kerf.kerfSpacingMm);

    pushPart({
      id: 'curved_kerf_skin',
      name: 'پوسته خم ام‌دی‌اف شیاردار (CNC Kerf MDF)',
      layerGroup: '۳. پوسته نمای هلالی',
      count: skinSegments,
      length: carcassH,
      width: segArcW,
      thickness: 16,
      materialId: cfg.skinMaterialId,
      role: 'door',
      materialType: 'raw_mdf',
      finish: cfg.finishType,
      hasBendPress: true,
      skipPvc: true,
      features: { hasCNC: true, cncType: 'cnc_kerf', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
      allowRotation: false,
      notes: `${kerfSlotCount} شیار با گام ${kerf.kerfSpacingMm}mm و عمق ${kerf.cutDepthMm}mm (باقی‌مانده ${kerf.remainingSkinMm}mm)`,
    });

    pushPart({
      id: 'curved_over_skin_3mm',
      name: 'رویه دوم خم ۳ میل (محو خط شیار)',
      layerGroup: '۳. پوسته نمای هلالی',
      count: skinSegments,
      length: carcassH,
      width: segArcW,
      thickness: 4,
      materialId: 'fiber_4',
      role: 'door',
      materialType: 'raw_mdf',
      finish: cfg.finishType,
      hasBendPress: true,
      skipPvc: true,
      features: { hasCNC: false, pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
      allowRotation: true,
      notes: 'چسباندن روی لایه Kerf جهت جلوگیری از سایه‌انداختن شیار زیر رنگ',
    });
  } else {
    // روش کرکره‌ای (Fluted Slats)
    const slatPitchMm = 40;
    const slatCount = Math.max(12, Math.ceil(contour.arcLengthMm / slatPitchMm));
    pushPart({
      id: 'curved_fluted_slats',
      name: 'پروفیل کرکره‌ای نمای هلالی (Fluted Slats)',
      layerGroup: '۳. پوسته نمای هلالی',
      count: slatCount,
      length: carcassH,
      width: 34,
      thickness: 18,
      materialId: cfg.slatMaterialId,
      role: 'door',
      materialType: cfg.slatMaterialId.includes('oak') || cfg.slatMaterialId.includes('walnut') ? 'wood_veneer' : 'raw_mdf',
      finish: cfg.slatMaterialId.includes('oak') || cfg.slatMaterialId.includes('walnut') ? 'wood_coating' : cfg.finishType,
      skipPvc: true,
      features: { hasCNC: true, cncType: 'fluted_cnc', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
      allowRotation: false,
      notes: `گام تکرار ${slatPitchMm}mm (${slatCount} شاخه عمودی روی محیط قوس ${contour.arcLengthMm}mm)`,
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // لایه ۴: صفحه رویه و آبشاری هلالی
  // ═══════════════════════════════════════════════════════════════
  const isStoneTop = cfg.countertopType === 'stone_dxf';
  const topMaterialId = cfg.countertopMaterialId || (isStoneTop ? 'marble_black' : cfg.skinMaterialId);

  pushPart({
    id: 'curved_countertop',
    name: isStoneTop
      ? 'نقشه DXF صفحه سنگ / کورین هلالی'
      : 'صفحه رویه MDF دولایه هلالی (CNC پروفیل)',
    layerGroup: '۴. صفحه رویه و آبشاری',
    count: isStoneTop ? 1 : 2,
    length: bbW,
    width: contour.boundingBox.depthMm,
    thickness: isStoneTop ? 20 : 16,
    materialId: topMaterialId,
    role: 'door',
    materialType: isStoneTop ? 'stone_slab' : 'raw_mdf',
    finish: isStoneTop ? 'none' : cfg.finishType,
    cncFirst: true,
    skipPvc: true,
    isMiter45: Boolean(cfg.hasWaterfallSide),
    features: {
      hasCNC: true,
      cncType: 'curved_contour',
      pvcEdgesCount: 0,
      hasMiter45: Boolean(cfg.hasWaterfallSide),
      hasBackGroove: false,
      hasHingeDrill: false,
    },
    allowRotation: false,
    notes: isStoneTop
      ? `برون‌سپاری سنگ/کورین با فایل DXF کانتور (${contour.areaSqm} m²)`
      : `CNC برش کانتور هلالی + ${cfg.hasWaterfallSide ? 'فارسی ۴۵° آبشاری' : 'پخ نرم لبه'}`,
  });

  if (cfg.hasWaterfallSide) {
    pushPart({
      id: 'curved_waterfall_side',
      name: 'پنل آبشاری بغل جزیره (فارسی ۴۵°)',
      layerGroup: '۴. صفحه رویه و آبشاری',
      count: 2,
      length: Math.round(cfg.height),
      width: Math.round(contour.boundingBox.depthMm),
      thickness: isStoneTop ? 20 : 32,
      materialId: topMaterialId,
      role: 'carcass',
      materialType: isStoneTop ? 'stone_slab' : 'raw_mdf',
      finish: isStoneTop ? 'none' : cfg.finishType,
      cncFirst: isStoneTop,
      skipPvc: true,
      isMiter45: true,
      features: {
        hasCNC: true,
        cncType: 'curved_contour',
        pvcEdgesCount: 0,
        hasMiter45: true,
        hasBackGroove: false,
        hasHingeDrill: false,
      },
      allowRotation: false,
      notes: isStoneTop
        ? 'پنل آبشاری اسلب سنگ/کوارتز با فارسی‌بر ۴۵° متصل به صفحه رویه'
        : 'پنل آبشاری MDF دوبل ۳۲ میل با فارسی‌بر ۴۵° متصل به صفحه رویه',
    });
  }

  // لولاها، ریل بلوم و ملزومات مصرفی
  const doorWeight = calculatePartWeightKg(moduleW / 2, carcassH, 18, 'MDF').weightKg;
  const hingeCount = calculateBlumHingeCount(carcassH, doorWeight).count * 2;
  const hwById = new Map((catalogs?.hardware || []).map((h) => [h.id, h]));
  const rawHardware = [
    { id: 'hw_slide', qty: cfg.drawerCount },
    { id: 'hw_hinge', qty: hingeCount },
    { id: 'hw_leg', qty: Math.max(6, Math.ceil(cfg.length / 450) * 2) },
    { id: 'hw_minifix', qty: ribCount * 2 + moduleCount * 8 },
    ...(cfg.hasToeKickLed ? [{ id: 'hw_led_liner', qty: Number((contour.arcLengthMm / 1000).toFixed(1)) }, { id: 'hw_led_driver', qty: 1 }] : []),
  ];

  const hardwareList = rawHardware
    .filter((h) => h.qty > 0)
    .map((h) => {
      const def = hwById.get(h.id);
      return {
        id: h.id,
        label: def?.label || h.id,
        code: def?.code || '',
        unit: def?.unit || 'عدد',
        price: def?.price ?? 0,
        qty: h.qty,
      };
    });

  const accessoriesList = [
    { name: 'چسب پلی‌اورتان پرکننده شیار Kerf و پرس قوس', qty: Math.max(2, Math.ceil(contour.arcLengthMm / 1200)), unit: 'کیلوگرم' },
    { name: 'پیچ ام‌دی‌اف ۳.۵×۵۰ + دوبل چوبی مونتاژ دنده', qty: ribCount * 6, unit: 'عدد' },
    { name: 'پد سنباده اسفنجی نرم قوسی (۱۸۰ / ۲۴۰)', qty: 4, unit: 'برگ' },
    { name: 'منگنه بادی ۱۸mm مهار موقت هنگام خم‌کاری', qty: 1, unit: 'بسته' },
    { name: 'فوم ضربه‌گیر و سلفون بسته‌بندی کارگاهی', qty: Math.max(4, Math.ceil(contour.areaSqm * 2)), unit: 'متر' },
  ];

  // خلاصه مسیر تولید تفکیک‌شده (نمایش دقیق ایستگاه اول هر قطعه)
  const stationOrder = new Map();
  parts.forEach((p) => {
    (p.productionRoute || []).forEach((st) => {
      if (!st.active) return;
      const prev = stationOrder.get(st.id) || { id: st.id, code: st.code, title: st.title, partsCount: 0, sampleParts: [] };
      prev.partsCount += p.count || 1;
      if (prev.sampleParts.length < 3) prev.sampleParts.push(p.name);
      stationOrder.set(st.id, prev);
    });
  });

  // جمع متراژ ورق
  let totalAreaM2 = 0;
  parts.forEach((p) => {
    totalAreaM2 += ((p.length || 0) * (p.width || 0) * (p.count || 1)) / 1_000_000;
  });

  const dxfString = generateCurvedIslandDxf(cfg, contour, kerf, ribCount);

  return {
    config: cfg,
    contour,
    kerf,
    ribCount,
    runnerSpec,
    parts,
    hardwareList,
    accessoriesList,
    productionSummary: [...stationOrder.values()],
    totals: {
      areaM2: Number(totalAreaM2.toFixed(2)),
      pieceCount: parts.reduce((a, p) => a + (p.count || 1), 0),
      footprintSqm: contour.areaSqm,
      arcLengthMm: contour.arcLengthMm,
      estimatedSheets: Math.max(1, Math.ceil(totalAreaM2 / 2.65)),
    },
    dxfString,
  };
}

/**
 * تولید فایل استاندارد AutoCAD R12 DXF شامل کانتور رویه، صفحه الگو و پروفیل دنده‌ها
 */
export function generateCurvedIslandDxf(cfg, contour, kerf, ribCount) {
  const pts = contour?.points || [];
  let entities = '';

  const addPoly = (layer, polyPts, offsetX = 0, offsetY = 0) => {
    let out = '';
    for (let i = 0; i < polyPts.length; i++) {
      const a = polyPts[i];
      const b = polyPts[(i + 1) % polyPts.length];
      out += [
        '0', 'LINE',
        '8', layer,
        '10', (a.x + offsetX).toFixed(3),
        '20', (a.y + offsetY).toFixed(3),
        '11', (b.x + offsetX).toFixed(3),
        '21', (b.y + offsetY).toFixed(3),
      ].join('\n') + '\n';
    }
    return out;
  };

  // ۱. کانتور خارجی صفحه رویه — در صورت وجود کنج کِرو/کپسولی، خروجی واقعی ARC صادر می‌شود
  if (hasAnyCornerCurve(cfg?.corners)) {
    const w = Number(cfg.length) || 2200;
    const d = Number(cfg.depth) || 950;
    const geom = buildRoundedRectGeometry(w, d, cfg.corners, { originX: -w / 2, originY: -d / 2 });
    entities += primitivesToDxfEntities(geom.primitives, 'CONTOUR_TOP', { flipY: false }).join('\n') + '\n';
  } else if (cfg?.shapeType === 'capsule' || cfg?.shapeType === 'single_arc') {
    const w = Number(cfg.length) || 2200;
    const d = Number(cfg.depth) || 950;
    const r = Math.min(Number(cfg.radius) || d / 2, d / 2);
    const capsuleCorners = cfg.shapeType === 'capsule'
      ? {
          tl: { type: 'fillet', radiusMm: r, curveStartMm: 0 },
          tr: { type: 'fillet', radiusMm: r, curveStartMm: 0 },
          br: { type: 'fillet', radiusMm: r, curveStartMm: 0 },
          bl: { type: 'fillet', radiusMm: r, curveStartMm: 0 },
        }
      : {
          tl: { type: 'square', radiusMm: 0, curveStartMm: 0 },
          tr: { type: 'fillet', radiusMm: r, curveStartMm: 0 },
          br: { type: 'fillet', radiusMm: r, curveStartMm: 0 },
          bl: { type: 'square', radiusMm: 0, curveStartMm: 0 },
        };
    const geom = buildRoundedRectGeometry(w, d, capsuleCorners, { originX: -w / 2, originY: -d / 2 });
    entities += primitivesToDxfEntities(geom.primitives, 'CONTOUR_TOP', { flipY: false }).join('\n') + '\n';
  } else {
    entities += addPoly('CONTOUR_TOP', pts, 0, 0);
  }

  // ۲. کانتور صفحه الگوی اسکلت با آفست تورفته (به اندازه اوورهنگ/ضخامت پوسته)
  const insetScale = 0.92;
  const basePts = pts.map((p) => ({ x: p.x * insetScale, y: p.y * insetScale }));
  entities += addPoly('SKELETON_BASE', basePts, 0, 0);

  // ۳. پروفیل یک دنده نمونه کنار نقشه اصلی
  const ribW = 200;
  const ribH = (cfg.height || 900) - (cfg.plinthHeight || 100) - 32;
  const rx = (contour?.boundingBox?.maxX || 1200) + 250;
  const ry = -(ribH / 2);
  entities += addPoly('RIB_PROFILE', [
    { x: rx, y: ry },
    { x: rx + ribW, y: ry },
    { x: rx + ribW, y: ry + ribH },
    { x: rx, y: ry + ribH },
  ]);

  // ۴. متن مشخصات فنی Kerf روی لایه DIMENSIONS
  entities += [
    '0', 'TEXT',
    '8', 'DIMENSIONS',
    '10', (contour?.boundingBox?.minX || -1000).toFixed(3),
    '20', ((contour?.boundingBox?.maxY || 500) + 120).toFixed(3),
    '40', '45.0',
    '1', `CURVED ISLAND ${cfg.shapeType} | ARC=${contour?.arcLengthMm || 0}mm | RIBS=${ribCount} | KERF_STEP=${kerf?.kerfSpacingMm || 18}mm`,
  ].join('\n') + '\n';

  return `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`;
}

export async function downloadCurvedIslandDxf(config, catalogs = null) {
  const spec = buildCurvedIslandSpec(config, catalogs);
  return saveTextFile({
    content: spec.dxfString,
    defaultName: `curved-island-${spec.config.shapeType}-${spec.config.length}x${spec.config.depth}.dxf`,
    extension: 'dxf',
    filterName: 'AutoCAD DXF File',
    mimeType: 'application/dxf',
  });
}
