import { z } from 'zod';

export const polyarcNodeSchema = z.strictObject({
  xMm: z.number().finite(),
  yMm: z.number().finite(),
});
export type PolyarcNode = z.infer<typeof polyarcNodeSchema>;

export const polyarcSegmentSchema = z.strictObject({
  bulge: z.number().finite(),
});
export type PolyarcSegment = z.infer<typeof polyarcSegmentSchema>;

export const polyarcGeomSchema = z.strictObject({
  nodes: z.array(polyarcNodeSchema).min(2),
  segments: z.array(polyarcSegmentSchema).min(1),
  closed: z.boolean(),
});
export type PolyarcGeom = z.infer<typeof polyarcGeomSchema>;

export const cabinetShapeCategorySchema = z.enum([
  'ARCH',
  'CABINET_ARC',
  'HOOD_CROWN',
  'DOOR_FRAME',
  'COUNTER',
  'CUTOUT',
  'BASIC',
]);
export type CabinetShapeCategory = z.infer<typeof cabinetShapeCategorySchema>;

export interface CabinetShapeTemplate {
  id: string;
  category: CabinetShapeCategory;
  nameFa: string;
  defaultWidthMm: number;
  defaultHeightMm: number;
  geom: PolyarcGeom;
}

export const CABINET_SHAPE_CATEGORIES: ReadonlyArray<{
  id: CabinetShapeCategory | 'ALL';
  labelFa: string;
}> = [
  { id: 'ALL', labelFa: 'همه (۶۰)' },
  { id: 'ARCH', labelFa: 'طاق و قوس' },
  { id: 'CABINET_ARC', labelFa: 'کابینت و جزیره' },
  { id: 'HOOD_CROWN', labelFa: 'هود و تاج' },
  { id: 'DOOR_FRAME', labelFa: 'قاب درب CNC' },
  { id: 'COUNTER', labelFa: 'صفحه و میز' },
  { id: 'CUTOUT', labelFa: 'برش و تأسیسات' },
  { id: 'BASIC', labelFa: 'اشکال پایه' },
];

// Normalized Polyarc builders centered at (0,0) inside [-0.5, 0.5]
// Internal Y-up convention: bulge > 0 bows LEFT of travel; bulge < 0 bows RIGHT.
// On CCW closed loops, bulge < 0 is outward (convex) and bulge > 0 is inward (concave).
const mkRect = (w = 1, h = 1): PolyarcGeom => ({
  nodes: [
    { xMm: -w / 2, yMm: -h / 2 },
    { xMm: w / 2, yMm: -h / 2 },
    { xMm: w / 2, yMm: h / 2 },
    { xMm: -w / 2, yMm: h / 2 },
  ],
  segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }],
  closed: true,
});

const mkRoundedRect = (r = 0.2): PolyarcGeom => {
  const a = 0.5;
  const c = Math.max(0.04, Math.min(0.46, r));
  const k = -0.41421356;
  return {
    nodes: [
      { xMm: -a + c, yMm: -a },
      { xMm: a - c, yMm: -a },
      { xMm: a, yMm: -a + c },
      { xMm: a, yMm: a - c },
      { xMm: a - c, yMm: a },
      { xMm: -a + c, yMm: a },
      { xMm: -a, yMm: a - c },
      { xMm: -a, yMm: -a + c },
    ],
    segments: [
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
    ],
    closed: true,
  };
};

const mkChamferRect = (c = 0.18): PolyarcGeom => ({
  nodes: [
    { xMm: -0.5 + c, yMm: -0.5 },
    { xMm: 0.5 - c, yMm: -0.5 },
    { xMm: 0.5, yMm: -0.5 + c },
    { xMm: 0.5, yMm: 0.5 - c },
    { xMm: 0.5 - c, yMm: 0.5 },
    { xMm: -0.5 + c, yMm: 0.5 },
    { xMm: -0.5, yMm: 0.5 - c },
    { xMm: -0.5, yMm: -0.5 + c },
  ],
  segments: Array.from({ length: 8 }, () => ({ bulge: 0 })),
  closed: true,
});

const mkConcaveRect = (c = 0.2): PolyarcGeom => {
  const a = 0.5;
  const k = 0.41421356;
  return {
    nodes: [
      { xMm: -a + c, yMm: -a },
      { xMm: a - c, yMm: -a },
      { xMm: a, yMm: -a + c },
      { xMm: a, yMm: a - c },
      { xMm: a - c, yMm: a },
      { xMm: -a + c, yMm: a },
      { xMm: -a, yMm: a - c },
      { xMm: -a, yMm: -a + c },
    ],
    segments: [
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
      { bulge: 0 },
      { bulge: k },
    ],
    closed: true,
  };
};

const mkArchPanel = (bTop = -0.85, baseY = -0.5, springY = 0.04): PolyarcGeom => ({
  nodes: [
    { xMm: -0.5, yMm: baseY },
    { xMm: 0.5, yMm: baseY },
    { xMm: 0.5, yMm: springY },
    { xMm: -0.5, yMm: springY },
  ],
  segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: bTop }, { bulge: 0 }],
  closed: true,
});

const mkEllipse = (rx = 0.5, ry = 0.5): PolyarcGeom => {
  const k = -0.41421356;
  return {
    nodes: [
      { xMm: -rx, yMm: 0 },
      { xMm: 0, yMm: -ry },
      { xMm: rx, yMm: 0 },
      { xMm: 0, yMm: ry },
    ],
    segments: [{ bulge: k }, { bulge: k }, { bulge: k }, { bulge: k }],
    closed: true,
  };
};

const mkRegularPoly = (n: number, rotDeg = -90): PolyarcGeom => {
  const nodes: PolyarcNode[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((rotDeg + (i * 360) / n) * Math.PI) / 180;
    nodes.push({ xMm: Math.cos(a) * 0.5, yMm: Math.sin(a) * 0.5 });
  }
  return {
    nodes,
    segments: Array.from({ length: n }, () => ({ bulge: 0 })),
    closed: true,
  };
};

const mkTrapezoid = (topHalf = 0.3, botHalf = 0.5, h = 0.85): PolyarcGeom => ({
  nodes: [
    { xMm: -botHalf, yMm: -h / 2 },
    { xMm: botHalf, yMm: -h / 2 },
    { xMm: topHalf, yMm: h / 2 },
    { xMm: -topHalf, yMm: h / 2 },
  ],
  segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }],
  closed: true,
});

export const CABINET_SHAPES_LIBRARY: readonly CabinetShapeTemplate[] = [
  // 1. ARCH (9 shapes)
  { id: 'arch_semi', category: 'ARCH', nameFa: 'طاق نیم‌دایره', defaultWidthMm: 1100, defaultHeightMm: 700, geom: mkArchPanel(-1.0, -0.5, -0.02) },
  { id: 'arch_segmental', category: 'ARCH', nameFa: 'طاق قوسی کم‌خیز', defaultWidthMm: 1200, defaultHeightMm: 500, geom: mkArchPanel(-0.42, -0.5, 0.22) },
  { id: 'arch_three_center', category: 'ARCH', nameFa: 'طاق سه‌مرکزی', defaultWidthMm: 1320, defaultHeightMm: 820, geom: { nodes: [{ xMm: -0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.05 }, { xMm: 0.34, yMm: 0.34 }, { xMm: -0.34, yMm: 0.34 }, { xMm: -0.5, yMm: -0.05 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.28 }, { bulge: -0.18 }, { bulge: -0.28 }, { bulge: 0 }], closed: true } },
  { id: 'arch_pointed', category: 'ARCH', nameFa: 'طاق جناغی', defaultWidthMm: 1000, defaultHeightMm: 860, geom: { nodes: [{ xMm: -0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.08 }, { xMm: 0, yMm: 0.5 }, { xMm: -0.5, yMm: -0.08 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.25 }, { bulge: -0.25 }, { bulge: 0 }], closed: true } },
  { id: 'arch_horseshoe', category: 'ARCH', nameFa: 'طاق نعل‌اسبی', defaultWidthMm: 960, defaultHeightMm: 920, geom: { nodes: [{ xMm: -0.36, yMm: -0.5 }, { xMm: 0.36, yMm: -0.5 }, { xMm: 0.36, yMm: -0.12 }, { xMm: -0.36, yMm: -0.12 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -1.48 }, { bulge: 0 }], closed: true } },
  { id: 'arch_asym_left', category: 'ARCH', nameFa: 'طاق نامتقارن چپ', defaultWidthMm: 1150, defaultHeightMm: 760, geom: { nodes: [{ xMm: -0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.5 }, { xMm: 0.5, yMm: 0.05 }, { xMm: -0.2, yMm: 0.45 }, { xMm: -0.5, yMm: -0.05 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.28 }, { bulge: -0.34 }, { bulge: 0 }], closed: true } },
  { id: 'arch_asym_right', category: 'ARCH', nameFa: 'طاق نامتقارن راست', defaultWidthMm: 1150, defaultHeightMm: 760, geom: { nodes: [{ xMm: -0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.05 }, { xMm: 0.2, yMm: 0.45 }, { xMm: -0.5, yMm: 0.05 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.34 }, { bulge: -0.28 }, { bulge: 0 }], closed: true } },
  { id: 'arch_shouldered', category: 'ARCH', nameFa: 'طاق شانه‌دار', defaultWidthMm: 1240, defaultHeightMm: 780, geom: { nodes: [{ xMm: -0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.5 }, { xMm: 0.5, yMm: 0.06 }, { xMm: 0.28, yMm: 0.06 }, { xMm: -0.28, yMm: 0.06 }, { xMm: -0.5, yMm: 0.06 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: -0.95 }, { bulge: 0 }, { bulge: 0 }], closed: true } },
  { id: 'arch_elliptic', category: 'ARCH', nameFa: 'طاق بیضی', defaultWidthMm: 1360, defaultHeightMm: 640, geom: { nodes: [{ xMm: -0.5, yMm: -0.45 }, { xMm: 0.5, yMm: -0.45 }, { xMm: 0.5, yMm: 0.02 }, { xMm: 0, yMm: 0.45 }, { xMm: -0.5, yMm: 0.02 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.36 }, { bulge: -0.36 }, { bulge: 0 }], closed: true } },

  // 2. CABINET_ARC (9 shapes)
  { id: 'cab_island_end', category: 'CABINET_ARC', nameFa: 'سر جزیره نیم‌دایره', defaultWidthMm: 900, defaultHeightMm: 480, geom: { nodes: [{ xMm: -0.5, yMm: -0.4 }, { xMm: 0.5, yMm: -0.4 }, { xMm: 0.5, yMm: 0.0 }, { xMm: -0.5, yMm: 0.0 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -1.0 }, { bulge: 0 }], closed: true } },
  { id: 'cab_double_round', category: 'CABINET_ARC', nameFa: 'جزیره دو سر گرد', defaultWidthMm: 1400, defaultHeightMm: 700, geom: { nodes: [{ xMm: -0.32, yMm: -0.38 }, { xMm: 0.32, yMm: -0.38 }, { xMm: 0.32, yMm: 0.38 }, { xMm: -0.32, yMm: 0.38 }], segments: [{ bulge: 0 }, { bulge: -1.0 }, { bulge: 0 }, { bulge: -1.0 }], closed: true } },
  { id: 'cab_quarter_250', category: 'CABINET_ARC', nameFa: 'گوشه گرد ربع‌دایره (R250)', defaultWidthMm: 500, defaultHeightMm: 500, geom: { nodes: [{ xMm: -0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.5 }, { xMm: -0.5, yMm: 0.5 }], segments: [{ bulge: 0 }, { bulge: -0.41421356 }, { bulge: 0 }], closed: true } },
  { id: 'cab_fillet_100', category: 'CABINET_ARC', nameFa: 'گوشه گرد نرم (R100)', defaultWidthMm: 600, defaultHeightMm: 600, geom: mkRoundedRect(0.18) },
  { id: 'cab_concave_cut', category: 'CABINET_ARC', nameFa: 'قوس مقعر داخلی', defaultWidthMm: 960, defaultHeightMm: 360, geom: { nodes: [{ xMm: -0.5, yMm: -0.3 }, { xMm: 0.5, yMm: -0.3 }, { xMm: 0.5, yMm: 0.3 }, { xMm: -0.5, yMm: 0.3 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0.72 }, { bulge: 0 }], closed: true } },
  { id: 'cab_convex_front', category: 'CABINET_ARC', nameFa: 'قوس محدب بیرونی', defaultWidthMm: 960, defaultHeightMm: 360, geom: { nodes: [{ xMm: -0.5, yMm: -0.2 }, { xMm: 0.5, yMm: -0.2 }, { xMm: 0.5, yMm: 0.1 }, { xMm: -0.5, yMm: 0.1 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.68 }, { bulge: 0 }], closed: true } },
  { id: 'cab_wave_s', category: 'CABINET_ARC', nameFa: 'دیوار موج‌دار S-شکل', defaultWidthMm: 1200, defaultHeightMm: 420, geom: { nodes: [{ xMm: -0.5, yMm: -0.28 }, { xMm: 0.5, yMm: -0.28 }, { xMm: 0.5, yMm: 0.1 }, { xMm: 0, yMm: 0.1 }, { xMm: -0.5, yMm: 0.1 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.58 }, { bulge: 0.58 }, { bulge: 0 }], closed: true } },
  { id: 'cab_double_wave', category: 'CABINET_ARC', nameFa: 'قوس موج‌دار دوبل', defaultWidthMm: 1400, defaultHeightMm: 420, geom: { nodes: [{ xMm: -0.5, yMm: -0.26 }, { xMm: 0.5, yMm: -0.26 }, { xMm: 0.5, yMm: 0.12 }, { xMm: 0.17, yMm: 0.12 }, { xMm: -0.17, yMm: 0.12 }, { xMm: -0.5, yMm: 0.12 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.52 }, { bulge: 0.52 }, { bulge: -0.52 }, { bulge: 0 }], closed: true } },
  { id: 'cab_concave_corner', category: 'CABINET_ARC', nameFa: 'کنج مقعر داخلی', defaultWidthMm: 540, defaultHeightMm: 540, geom: { nodes: [{ xMm: -0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.5 }, { xMm: 0.5, yMm: -0.05 }, { xMm: -0.05, yMm: 0.5 }, { xMm: -0.5, yMm: 0.5 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0.41421356 }, { bulge: 0 }, { bulge: 0 }], closed: true } },

  // 3. HOOD_CROWN (8 shapes)
  { id: 'hood_semi', category: 'HOOD_CROWN', nameFa: 'هلال هود نیم‌دایره', defaultWidthMm: 960, defaultHeightMm: 360, geom: mkArchPanel(-0.98, -0.35, -0.05) },
  { id: 'hood_low', category: 'HOOD_CROWN', nameFa: 'هلال هود کم‌خیز', defaultWidthMm: 1000, defaultHeightMm: 320, geom: mkArchPanel(-0.48, -0.35, 0.15) },
  { id: 'hood_trap', category: 'HOOD_CROWN', nameFa: 'کاور هود ذوزنقه‌ای', defaultWidthMm: 960, defaultHeightMm: 420, geom: mkTrapezoid(0.28, 0.5, 0.85) },
  { id: 'hood_trap_round', category: 'HOOD_CROWN', nameFa: 'کاور هود ذوزنقه‌ای گوشه‌گرد', defaultWidthMm: 980, defaultHeightMm: 440, geom: { nodes: [{ xMm: -0.5, yMm: -0.4 }, { xMm: 0.5, yMm: -0.4 }, { xMm: 0.34, yMm: 0.35 }, { xMm: 0.24, yMm: 0.45 }, { xMm: -0.24, yMm: 0.45 }, { xMm: -0.34, yMm: 0.35 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.28 }, { bulge: 0 }, { bulge: -0.28 }, { bulge: 0 }], closed: true } },
  { id: 'hood_concave_fascia', category: 'HOOD_CROWN', nameFa: 'پیشانی هود قوس مقعر', defaultWidthMm: 1000, defaultHeightMm: 380, geom: { nodes: [{ xMm: -0.5, yMm: -0.35 }, { xMm: 0.5, yMm: -0.35 }, { xMm: 0.5, yMm: 0.35 }, { xMm: -0.5, yMm: 0.35 }], segments: [{ bulge: 0.5 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }], closed: true } },
  { id: 'crown_stepped', category: 'HOOD_CROWN', nameFa: 'تاج پله‌ای کلاسیک', defaultWidthMm: 1100, defaultHeightMm: 220, geom: { nodes: [{ xMm: -0.5, yMm: -0.35 }, { xMm: 0.5, yMm: -0.35 }, { xMm: 0.5, yMm: 0.05 }, { xMm: 0.42, yMm: 0.05 }, { xMm: 0.42, yMm: 0.35 }, { xMm: -0.42, yMm: 0.35 }, { xMm: -0.42, yMm: 0.05 }, { xMm: -0.5, yMm: 0.05 }], segments: Array.from({ length: 8 }, () => ({ bulge: 0 })), closed: true } },
  { id: 'crown_arched', category: 'HOOD_CROWN', nameFa: 'تاج قوسی بالا', defaultWidthMm: 1100, defaultHeightMm: 260, geom: mkArchPanel(-0.34, -0.3, 0.12) },
  { id: 'hood_tier', category: 'HOOD_CROWN', nameFa: 'کاور هود پله‌دار', defaultWidthMm: 960, defaultHeightMm: 520, geom: { nodes: [{ xMm: -0.5, yMm: -0.45 }, { xMm: 0.5, yMm: -0.45 }, { xMm: 0.5, yMm: -0.05 }, { xMm: 0.34, yMm: -0.05 }, { xMm: 0.34, yMm: 0.45 }, { xMm: -0.34, yMm: 0.45 }, { xMm: -0.34, yMm: -0.05 }, { xMm: -0.5, yMm: -0.05 }], segments: Array.from({ length: 8 }, () => ({ bulge: 0 })), closed: true } },

  // 4. DOOR_FRAME (9 shapes)
  { id: 'door_rect', category: 'DOOR_FRAME', nameFa: 'قاب مستطیلی ساده', defaultWidthMm: 440, defaultHeightMm: 720, geom: mkRect(0.84, 0.96) },
  { id: 'door_rounded', category: 'DOOR_FRAME', nameFa: 'قاب چهارگوشه گرد', defaultWidthMm: 440, defaultHeightMm: 720, geom: mkRoundedRect(0.16) },
  { id: 'door_arch_top', category: 'DOOR_FRAME', nameFa: 'قاب درب سرقوسی', defaultWidthMm: 440, defaultHeightMm: 720, geom: mkArchPanel(-0.72, -0.5, 0.22) },
  { id: 'door_arch_both', category: 'DOOR_FRAME', nameFa: 'قاب دو سر قوسی', defaultWidthMm: 440, defaultHeightMm: 720, geom: { nodes: [{ xMm: -0.36, yMm: -0.32 }, { xMm: 0.36, yMm: -0.32 }, { xMm: 0.36, yMm: 0.32 }, { xMm: -0.36, yMm: 0.32 }], segments: [{ bulge: -0.68 }, { bulge: 0 }, { bulge: -0.68 }, { bulge: 0 }], closed: true } },
  { id: 'door_concave_corner', category: 'DOOR_FRAME', nameFa: 'قاب گوشه مقعر', defaultWidthMm: 440, defaultHeightMm: 720, geom: mkConcaveRect(0.18) },
  { id: 'door_chamfer', category: 'DOOR_FRAME', nameFa: 'قاب گوشه پخ‌خورده', defaultWidthMm: 440, defaultHeightMm: 720, geom: mkChamferRect(0.16) },
  { id: 'door_oval_glass', category: 'DOOR_FRAME', nameFa: 'قاب بیضی شیشه‌خور', defaultWidthMm: 380, defaultHeightMm: 620, geom: mkEllipse(0.36, 0.48) },
  { id: 'door_circle', category: 'DOOR_FRAME', nameFa: 'قاب دایره‌ای', defaultWidthMm: 420, defaultHeightMm: 420, geom: mkEllipse(0.46, 0.46) },
  { id: 'door_double_window', category: 'DOOR_FRAME', nameFa: 'قاب پنجره دوقسمتی', defaultWidthMm: 460, defaultHeightMm: 760, geom: { nodes: [{ xMm: -0.42, yMm: -0.48 }, { xMm: 0.42, yMm: -0.48 }, { xMm: 0.42, yMm: -0.04 }, { xMm: 0.34, yMm: -0.04 }, { xMm: 0.34, yMm: 0.04 }, { xMm: 0.42, yMm: 0.04 }, { xMm: 0.42, yMm: 0.48 }, { xMm: -0.42, yMm: 0.48 }, { xMm: -0.42, yMm: 0.04 }, { xMm: -0.34, yMm: 0.04 }, { xMm: -0.34, yMm: -0.04 }, { xMm: -0.42, yMm: -0.04 }], segments: Array.from({ length: 12 }, () => ({ bulge: 0 })), closed: true } },

  // 5. COUNTER (9 shapes)
  { id: 'cnt_l_arc', category: 'COUNTER', nameFa: 'صفحه L با کنج قوسی', defaultWidthMm: 1200, defaultHeightMm: 780, geom: { nodes: [{ xMm: -0.5, yMm: -0.42 }, { xMm: 0.5, yMm: -0.42 }, { xMm: 0.5, yMm: 0.05 }, { xMm: 0.05, yMm: 0.05 }, { xMm: 0.05, yMm: 0.42 }, { xMm: -0.5, yMm: 0.42 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0.41421356 }, { bulge: 0 }, { bulge: 0 }], closed: true } },
  { id: 'cnt_chamfer_45', category: 'COUNTER', nameFa: 'صفحه گوشه پخ ۴۵ درجه', defaultWidthMm: 1100, defaultHeightMm: 600, geom: { nodes: [{ xMm: -0.5, yMm: -0.35 }, { xMm: 0.5, yMm: -0.35 }, { xMm: 0.5, yMm: 0.1 }, { xMm: 0.25, yMm: 0.35 }, { xMm: -0.5, yMm: 0.35 }], segments: Array.from({ length: 5 }, () => ({ bulge: 0 })), closed: true } },
  { id: 'cnt_trapezoid', category: 'COUNTER', nameFa: 'صفحه ذوزنقه‌ای کانتر', defaultWidthMm: 1300, defaultHeightMm: 620, geom: mkTrapezoid(0.36, 0.5, 0.65) },
  { id: 'cnt_one_round', category: 'COUNTER', nameFa: 'صفحه یک‌سر گرد', defaultWidthMm: 1250, defaultHeightMm: 600, geom: { nodes: [{ xMm: -0.5, yMm: -0.3 }, { xMm: 0.25, yMm: -0.3 }, { xMm: 0.25, yMm: 0.3 }, { xMm: -0.5, yMm: 0.3 }], segments: [{ bulge: 0 }, { bulge: -1.0 }, { bulge: 0 }, { bulge: 0 }], closed: true } },
  { id: 'cnt_ellipse', category: 'COUNTER', nameFa: 'صفحه بیضی کامل', defaultWidthMm: 1400, defaultHeightMm: 760, geom: mkEllipse(0.5, 0.32) },
  { id: 'cnt_double_bow', category: 'COUNTER', nameFa: 'صفحه دوپهلوقوسی', defaultWidthMm: 1360, defaultHeightMm: 680, geom: { nodes: [{ xMm: -0.46, yMm: -0.28 }, { xMm: 0.46, yMm: -0.28 }, { xMm: 0.46, yMm: 0.28 }, { xMm: -0.46, yMm: 0.28 }], segments: [{ bulge: -0.18 }, { bulge: 0 }, { bulge: -0.18 }, { bulge: 0 }], closed: true } },
  { id: 'cnt_recess_front', category: 'COUNTER', nameFa: 'صفحه با تورفتگی مقعر', defaultWidthMm: 1200, defaultHeightMm: 620, geom: { nodes: [{ xMm: -0.5, yMm: -0.3 }, { xMm: -0.22, yMm: -0.3 }, { xMm: 0.22, yMm: -0.3 }, { xMm: 0.5, yMm: -0.3 }, { xMm: 0.5, yMm: 0.3 }, { xMm: -0.5, yMm: 0.3 }], segments: [{ bulge: 0 }, { bulge: 0.55 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }], closed: true } },
  { id: 'cnt_curved_arc', category: 'COUNTER', nameFa: 'صفحه منحنی هلالی', defaultWidthMm: 1400, defaultHeightMm: 640, geom: { nodes: [{ xMm: -0.5, yMm: -0.25 }, { xMm: 0.5, yMm: -0.25 }, { xMm: 0.35, yMm: 0.25 }, { xMm: -0.35, yMm: 0.25 }], segments: [{ bulge: -0.42 }, { bulge: 0 }, { bulge: 0.42 }, { bulge: 0 }], closed: true } },
  { id: 'cnt_u_arched', category: 'COUNTER', nameFa: 'صفحه U قوس‌دار', defaultWidthMm: 1500, defaultHeightMm: 860, geom: { nodes: [{ xMm: -0.5, yMm: -0.4 }, { xMm: -0.22, yMm: -0.4 }, { xMm: -0.22, yMm: 0.08 }, { xMm: 0.22, yMm: 0.08 }, { xMm: 0.22, yMm: -0.4 }, { xMm: 0.5, yMm: -0.4 }, { xMm: 0.5, yMm: 0.4 }, { xMm: -0.5, yMm: 0.4 }], segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: -0.78 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }, { bulge: 0 }], closed: true } },

  // 6. CUTOUT (8 shapes)
  { id: 'cut_handle_semi', category: 'CUTOUT', nameFa: 'دستگیره مخفی نیم‌دایره', defaultWidthMm: 200, defaultHeightMm: 100, geom: mkArchPanel(-1.0, -0.25, -0.25) },
  { id: 'cut_handle_capsule', category: 'CUTOUT', nameFa: 'دستگیره مخفی کپسولی', defaultWidthMm: 220, defaultHeightMm: 70, geom: { nodes: [{ xMm: -0.36, yMm: -0.16 }, { xMm: 0.36, yMm: -0.16 }, { xMm: 0.36, yMm: 0.16 }, { xMm: -0.36, yMm: 0.16 }], segments: [{ bulge: 0 }, { bulge: -1.0 }, { bulge: 0 }, { bulge: -1.0 }], closed: true } },
  { id: 'cut_handle_rect', category: 'CUTOUT', nameFa: 'دستگیره مخفی مستطیل گوشه‌گرد', defaultWidthMm: 200, defaultHeightMm: 80, geom: mkRoundedRect(0.24) },
  { id: 'cut_sink', category: 'CUTOUT', nameFa: 'برش سینک زیرصفحه‌ای', defaultWidthMm: 720, defaultHeightMm: 420, geom: mkRoundedRect(0.14) },
  { id: 'cut_hob', category: 'CUTOUT', nameFa: 'برش گاز صفحه‌ای', defaultWidthMm: 820, defaultHeightMm: 490, geom: mkRoundedRect(0.08) },
  { id: 'cut_grommet', category: 'CUTOUT', nameFa: 'برش گرد عبور سیم و لوله', defaultWidthMm: 80, defaultHeightMm: 80, geom: mkEllipse(0.45, 0.45) },
  { id: 'cut_socket', category: 'CUTOUT', nameFa: 'برش پریز توکار', defaultWidthMm: 160, defaultHeightMm: 90, geom: mkRoundedRect(0.12) },
  { id: 'cut_vent', category: 'CUTOUT', nameFa: 'برش شیار هواکش', defaultWidthMm: 400, defaultHeightMm: 70, geom: { nodes: [{ xMm: -0.45, yMm: -0.12 }, { xMm: 0.45, yMm: -0.12 }, { xMm: 0.45, yMm: 0.12 }, { xMm: -0.45, yMm: 0.12 }], segments: [{ bulge: 0 }, { bulge: -1.0 }, { bulge: 0 }, { bulge: -1.0 }], closed: true } },

  // 7. BASIC (8 shapes)
  { id: 'bas_circle', category: 'BASIC', nameFa: 'دایره کامل', defaultWidthMm: 500, defaultHeightMm: 500, geom: mkEllipse(0.48, 0.48) },
  { id: 'bas_semicircle', category: 'BASIC', nameFa: 'نیم‌دایره', defaultWidthMm: 700, defaultHeightMm: 350, geom: { nodes: [{ xMm: -0.5, yMm: -0.2 }, { xMm: 0.5, yMm: -0.2 }], segments: [{ bulge: -1.0 }, { bulge: 0 }], closed: true } },
  { id: 'bas_quarter', category: 'BASIC', nameFa: 'ربع‌دایره', defaultWidthMm: 450, defaultHeightMm: 450, geom: { nodes: [{ xMm: -0.45, yMm: -0.45 }, { xMm: 0.45, yMm: -0.45 }, { xMm: -0.45, yMm: 0.45 }], segments: [{ bulge: 0 }, { bulge: -0.41421356 }, { bulge: 0 }], closed: true } },
  { id: 'bas_crescent', category: 'BASIC', nameFa: 'هلال دوقوسی', defaultWidthMm: 800, defaultHeightMm: 420, geom: { nodes: [{ xMm: -0.5, yMm: 0 }, { xMm: 0.5, yMm: 0 }], segments: [{ bulge: -0.92 }, { bulge: 0.48 }], closed: true } },
  { id: 'bas_triangle', category: 'BASIC', nameFa: 'مثلث متساوی‌الاضلاع', defaultWidthMm: 520, defaultHeightMm: 460, geom: mkRegularPoly(3, 90) },
  { id: 'bas_hexagon', category: 'BASIC', nameFa: 'شش‌ضلعی منظم', defaultWidthMm: 520, defaultHeightMm: 460, geom: mkRegularPoly(6, 0) },
  { id: 'bas_octagon', category: 'BASIC', nameFa: 'هشت‌ضلعی منظم', defaultWidthMm: 520, defaultHeightMm: 520, geom: mkRegularPoly(8, 22.5) },
  { id: 'bas_trapezoid', category: 'BASIC', nameFa: 'ذوزنقه متساوی‌الساقین', defaultWidthMm: 620, defaultHeightMm: 400, geom: mkTrapezoid(0.32, 0.5, 0.72) },
];

export interface EvaluatedPolyarcSegment {
  isArc: boolean;
  chordMm: number;
  lengthMm: number;
  radiusMm: number;
  sagittaMm: number;
  sweepRad: number;
  sweepDeg: number;
  midPt: PolyarcNode;
  center: PolyarcNode | null;
  startAngle: number;
  nx: number;
  ny: number;
  bulge: number;
}

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

export function clonePolyarcGeom(geom: PolyarcGeom): PolyarcGeom {
  return {
    nodes: geom.nodes.map(n => ({ xMm: n.xMm, yMm: n.yMm })),
    segments: geom.segments.map(s => ({ bulge: s.bulge })),
    closed: geom.closed,
  };
}

export function evalPolyarcSegment(
  a: PolyarcNode,
  b: PolyarcNode,
  bulge: number,
): EvaluatedPolyarcSegment {
  const dx = b.xMm - a.xMm;
  const dy = b.yMm - a.yMm;
  const chordMm = Math.hypot(dx, dy);
  const mx = (a.xMm + b.xMm) / 2;
  const my = (a.yMm + b.yMm) / 2;
  if (chordMm < 1e-6) {
    return {
      isArc: false,
      chordMm: 0,
      lengthMm: 0,
      radiusMm: Infinity,
      sagittaMm: 0,
      sweepRad: 0,
      sweepDeg: 0,
      midPt: { xMm: mx, yMm: my },
      center: null,
      startAngle: 0,
      nx: 0,
      ny: 1,
      bulge: 0,
    };
  }
  const nx = -dy / chordMm;
  const ny = dx / chordMm;

  if (!Number.isFinite(bulge) || Math.abs(bulge) < 1e-4) {
    return {
      isArc: false,
      chordMm,
      lengthMm: chordMm,
      radiusMm: Infinity,
      sagittaMm: 0,
      sweepRad: 0,
      sweepDeg: 0,
      midPt: { xMm: mx, yMm: my },
      center: null,
      startAngle: 0,
      nx,
      ny,
      bulge: 0,
    };
  }

  const absB = Math.abs(bulge);
  const sagittaMm = (absB * chordMm) / 2;
  const radiusMm = (chordMm / 4) * (absB + 1 / absB);
  const sweepRad = -4 * Math.atan(bulge);
  const sweepDeg = (Math.abs(sweepRad) * 180) / Math.PI;
  const lengthMm = radiusMm * Math.abs(sweepRad);
  const midPt: PolyarcNode = {
    xMm: mx + bulge * (chordMm / 2) * nx,
    yMm: my + bulge * (chordMm / 2) * ny,
  };
  const centerOffset = ((1 - bulge * bulge) / (4 * bulge)) * chordMm;
  const center: PolyarcNode = {
    xMm: mx - centerOffset * nx,
    yMm: my - centerOffset * ny,
  };
  const startAngle = Math.atan2(a.yMm - center.yMm, a.xMm - center.xMm);

  return {
    isArc: true,
    chordMm,
    lengthMm,
    radiusMm,
    sagittaMm,
    sweepRad,
    sweepDeg,
    midPt,
    center,
    startAngle,
    nx,
    ny,
    bulge,
  };
}

export function samplePolyarcPoints(geom: PolyarcGeom, stepsPerArc = 16): PolyarcNode[] {
  const pts: PolyarcNode[] = [];
  const segCount = geom.closed ? geom.nodes.length : Math.max(0, geom.nodes.length - 1);
  for (let i = 0; i < segCount; i++) {
    const a = geom.nodes[i]!;
    const b = geom.nodes[(i + 1) % geom.nodes.length]!;
    const info = evalPolyarcSegment(a, b, geom.segments[i]?.bulge ?? 0);
    if (!info.isArc || !info.center) {
      pts.push({ xMm: a.xMm, yMm: a.yMm });
      continue;
    }
    const steps = Math.max(6, Math.round(stepsPerArc * Math.max(0.5, info.sweepDeg / 90)));
    for (let k = 0; k < steps; k++) {
      const phi = info.startAngle + (k / steps) * info.sweepRad;
      pts.push({
        xMm: info.center.xMm + info.radiusMm * Math.cos(phi),
        yMm: info.center.yMm + info.radiusMm * Math.sin(phi),
      });
    }
  }
  if (!geom.closed && geom.nodes.length > 0) {
    const last = geom.nodes[geom.nodes.length - 1]!;
    pts.push({ xMm: last.xMm, yMm: last.yMm });
  }
  return pts;
}

export function computePolyarcBounds(geom: PolyarcGeom): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  widthMm: number;
  heightMm: number;
  cx: number;
  cy: number;
} {
  // Endpoints and cardinal extrema give exact bounds, including major arcs.
  const pts = [...geom.nodes];
  const tau = 2 * Math.PI;
  const count = geom.closed ? geom.nodes.length : geom.nodes.length - 1;
  for (let i = 0; i < count; i++) {
    const arc = evalPolyarcSegment(geom.nodes[i]!, geom.nodes[(i + 1) % geom.nodes.length]!, geom.segments[i]?.bulge ?? 0);
    if (!arc.center) continue;
    for (let k = 0; k < 4; k++) {
      const angle = k * Math.PI / 2;
      const delta = (angle - arc.startAngle) * Math.sign(arc.sweepRad);
      const distance = ((delta % tau) + tau) % tau;
      if (distance <= Math.abs(arc.sweepRad)) {
        pts.push({
          xMm: arc.center.xMm + arc.radiusMm * Math.cos(angle),
          yMm: arc.center.yMm + arc.radiusMm * Math.sin(angle),
        });
      }
    }
  }
  if (pts.length === 0) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, widthMm: 0, heightMm: 0, cx: 0, cy: 0 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.xMm < minX) minX = p.xMm;
    if (p.xMm > maxX) maxX = p.xMm;
    if (p.yMm < minY) minY = p.yMm;
    if (p.yMm > maxY) maxY = p.yMm;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    widthMm: Math.max(0, maxX - minX),
    heightMm: Math.max(0, maxY - minY),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function computePolyarcAreaMm2(geom: PolyarcGeom): number {
  if (!geom.closed) return 0;
  const pts = samplePolyarcPoints(geom, 16);
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    sum += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  return Math.abs(sum) / 2;
}

export function computePolyarcMetrics(geom: PolyarcGeom): {
  perimeterMm: number;
  curvedLengthMm: number;
  straightLengthMm: number;
  minRadiusMm: number;
  areaMm2: number;
} {
  let curvedLengthMm = 0;
  let straightLengthMm = 0;
  let minRadiusMm = Infinity;
  const segCount = geom.closed ? geom.nodes.length : Math.max(0, geom.nodes.length - 1);
  for (let i = 0; i < segCount; i++) {
    const a = geom.nodes[i]!;
    const b = geom.nodes[(i + 1) % geom.nodes.length]!;
    const info = evalPolyarcSegment(a, b, geom.segments[i]?.bulge ?? 0);
    if (info.isArc) {
      curvedLengthMm += info.lengthMm;
      if (info.radiusMm < minRadiusMm) minRadiusMm = info.radiusMm;
    } else {
      straightLengthMm += info.lengthMm;
    }
  }
  return {
    perimeterMm: round2(curvedLengthMm + straightLengthMm),
    curvedLengthMm: round2(curvedLengthMm),
    straightLengthMm: round2(straightLengthMm),
    minRadiusMm: Number.isFinite(minRadiusMm) ? round2(minRadiusMm) : Infinity,
    areaMm2: round2(computePolyarcAreaMm2(geom)),
  };
}

export function normalizePolyarc(geom: PolyarcGeom): {
  normGeom: PolyarcGeom;
  widthMm: number;
  heightMm: number;
} {
  const b = computePolyarcBounds(geom);
  const w = Math.max(1, b.widthMm);
  const h = Math.max(1, b.heightMm);
  return {
    normGeom: {
      nodes: geom.nodes.map(n => ({
        xMm: round4((n.xMm - b.cx) / w),
        yMm: round4((n.yMm - b.cy) / h),
      })),
      segments: geom.segments.map(s => ({ bulge: s.bulge })),
      closed: geom.closed,
    },
    widthMm: round2(w),
    heightMm: round2(h),
  };
}

// Stretch only on explicit construction/resize. Saved world coordinates remain authoritative.
// An anisotropically scaled arc is elliptical. Fit short circular arcs through
// its endpoints and midpoint so DXF and the editor retain curved segments.
function stretchPolyarc(geom: PolyarcGeom, width: number, height: number): PolyarcGeom {
  const box = computePolyarcBounds(geom);
  if (!(box.widthMm > 0 && box.heightMm > 0)) throw new RangeError('Degenerate polyarc bounds');
  const sx = width / box.widthMm, sy = height / box.heightMm;
  const project = (p: PolyarcNode) => ({
    xMm: (p.xMm - box.cx) * sx, yMm: (p.yMm - box.cy) * sy,
  });
  const nodes: PolyarcNode[] = [];
  const segments: PolyarcSegment[] = [];
  const count = geom.closed ? geom.nodes.length : geom.nodes.length - 1;
  for (let i = 0; i < count; i++) {
    const a = geom.nodes[i]!, b = geom.nodes[(i + 1) % geom.nodes.length]!;
    const arc = evalPolyarcSegment(a, b, geom.segments[i]?.bulge ?? 0);
    const center = arc.center;
    if (!center || Math.abs(sx - sy) < 1e-9) {
      nodes.push(project(a));
      segments.push({ bulge: arc.bulge });
      continue;
    }
    const at = (t: number) => {
      const angle = arc.startAngle + t * arc.sweepRad;
      return project({
        xMm: center.xMm + arc.radiusMm * Math.cos(angle),
        yMm: center.yMm + arc.radiusMm * Math.sin(angle),
      });
    };
    function fit(lo: number, hi: number, start: PolyarcNode, end: PolyarcNode, level: number) {
      const mid = (lo + hi) / 2, m = at(mid);
      const ax = start.xMm - m.xMm, ay = start.yMm - m.yMm;
      const bx = end.xMm - m.xMm, by = end.yMm - m.yMm;
      const turn = Math.atan2(ax * by - ay * bx, -ax * bx - ay * by);
      const bulge = Math.tan(turn / 2);
      const candidate = evalPolyarcSegment(start, end, bulge);
      const error = (t: number) => {
        const p = at(t);
        if (!candidate.center) {
          return Math.abs((p.xMm - start.xMm) * (end.yMm - start.yMm) -
            (p.yMm - start.yMm) * (end.xMm - start.xMm)) / candidate.chordMm;
        }
        return Math.abs(Math.hypot(p.xMm - candidate.center.xMm, p.yMm - candidate.center.yMm) - candidate.radiusMm);
      };
      if (Math.abs(arc.sweepRad * (hi - lo)) > Math.PI / 2 || Math.abs(turn) > Math.PI / 4 ||
          Math.max(error((lo + mid) / 2), error((hi + mid) / 2), error(mid)) > 0.01) {
        if (level >= 16) throw new RangeError('Arc fit precision exceeded');
        fit(lo, mid, start, m, level + 1);
        fit(mid, hi, m, end, level + 1);
      } else {
        nodes.push(start);
        segments.push({ bulge: candidate.bulge });
      }
    }
    fit(0, 1, project(a), project(b), 0);
  }
  if (!geom.closed) nodes.push(project(geom.nodes[count]!));
  const result = { nodes, segments, closed: geom.closed };
  const bounds = computePolyarcBounds(result);
  if (!(Math.abs(bounds.widthMm - width) <= 0.05 && Math.abs(bounds.heightMm - height) <= 0.05)) {
    throw new RangeError('Stretched polyarc exceeds dimensional tolerance');
  }
  return result;
}

export function scalePolyarcToBox(
  normGeom: PolyarcGeom,
  widthMm: number,
  heightMm: number,
  fitMode: 'STRETCH' | 'INSCRIBED' | 'CIRCUMSCRIBED' = 'STRETCH',
): PolyarcGeom {
  const safeW = Math.max(10, widthMm);
  const safeH = Math.max(10, heightMm);
  if (fitMode === 'STRETCH') return stretchPolyarc(normGeom, safeW, safeH);
  let sx = safeW;
  let sy = safeH;
  {
    const b = computePolyarcBounds(normGeom);
    const nw = Math.max(0.01, b.widthMm);
    const nh = Math.max(0.01, b.heightMm);
    const u = fitMode === 'INSCRIBED' ? Math.min(safeW / nw, safeH / nh) : Math.max(safeW / nw, safeH / nh);
    sx = u;
    sy = u;
  }
  return {
    nodes: normGeom.nodes.map(n => ({
      xMm: round2(n.xMm * sx),
      yMm: round2(n.yMm * sy),
    })),
    segments: normGeom.segments.map(s => ({ bulge: s.bulge })),
    closed: normGeom.closed,
  };
}

export function transformPolyarc(
  normGeom: PolyarcGeom,
  tf: { xMm: number; yMm: number; widthMm: number; heightMm: number; rotDeg?: number },
): PolyarcGeom {
  const rad = ((tf.rotDeg ?? 0) * Math.PI) / 180;
  const cs = Math.cos(rad);
  const sn = Math.sin(rad);
  return {
    nodes: normGeom.nodes.map(n => {
      const lx = n.xMm * tf.widthMm;
      const ly = n.yMm * tf.heightMm;
      return {
        xMm: round2(tf.xMm + lx * cs - ly * sn),
        yMm: round2(tf.yMm + lx * sn + ly * cs),
      };
    }),
    segments: normGeom.segments.map(s => ({ bulge: s.bulge })),
    closed: normGeom.closed,
  };
}

export function splitPolyarcSegment(geom: PolyarcGeom, segIndex: number): PolyarcGeom {
  const segCount = geom.closed ? geom.nodes.length : Math.max(0, geom.nodes.length - 1);
  if (segCount === 0) return clonePolyarcGeom(geom);
  const i = Math.max(0, Math.min(segCount - 1, segIndex));
  const a = geom.nodes[i]!;
  const b = geom.nodes[(i + 1) % geom.nodes.length]!;
  const bulge = geom.segments[i]?.bulge ?? 0;
  const info = evalPolyarcSegment(a, b, bulge);
  const halfBulge = info.isArc ? round4(Math.tan(Math.atan(bulge) / 2)) : 0;

  const nodes = geom.nodes.map(n => ({ ...n }));
  const segments = geom.segments.map(s => ({ ...s }));
  nodes.splice(i + 1, 0, { xMm: round2(info.midPt.xMm), yMm: round2(info.midPt.yMm) });
  segments.splice(i, 1, { bulge: halfBulge }, { bulge: halfBulge });
  return { nodes, segments, closed: geom.closed };
}

export function mirrorPolyarc(geom: PolyarcGeom, axis: 'H' | 'V'): PolyarcGeom {
  const b = computePolyarcBounds(geom);
  return {
    nodes: geom.nodes.map(n => ({
      xMm: axis === 'H' ? round2(2 * b.cx - n.xMm) : n.xMm,
      yMm: axis === 'V' ? round2(2 * b.cy - n.yMm) : n.yMm,
    })),
    segments: geom.segments.map(s => ({ bulge: -s.bulge })),
    closed: geom.closed,
  };
}

/**
 * Replaces a sharp vertex between two straight segments with a smooth convex or concave arc fillet.
 */
export function applyVertexFillet(
  geom: PolyarcGeom,
  vertexIndex: number,
  radiusMm: number,
  concave = false,
): PolyarcGeom {
  const n = geom.nodes.length;
  if (n < 3 || radiusMm <= 0) return clonePolyarcGeom(geom);
  const vi = ((vertexIndex % n) + n) % n;
  if (!geom.closed && (vi === 0 || vi === n - 1)) return clonePolyarcGeom(geom);

  const prevIdx = (vi - 1 + n) % n;
  const nextIdx = (vi + 1) % n;
  const pPrev = geom.nodes[prevIdx]!;
  const pCurr = geom.nodes[vi]!;
  const pNext = geom.nodes[nextIdx]!;

  const v1x = pPrev.xMm - pCurr.xMm;
  const v1y = pPrev.yMm - pCurr.yMm;
  const v2x = pNext.xMm - pCurr.xMm;
  const v2y = pNext.yMm - pCurr.yMm;
  const l1 = Math.hypot(v1x, v1y);
  const l2 = Math.hypot(v2x, v2y);
  if (l1 < 1e-3 || l2 < 1e-3) return clonePolyarcGeom(geom);

  const u1x = v1x / l1;
  const u1y = v1y / l1;
  const u2x = v2x / l2;
  const u2y = v2y / l2;
  const dot = Math.max(-0.999, Math.min(0.999, u1x * u2x + u1y * u2y));
  const halfAngle = Math.acos(dot) / 2;
  const tanHalf = Math.tan(halfAngle);
  if (tanHalf < 1e-3) return clonePolyarcGeom(geom);

  const maxSetback = Math.min(l1, l2) * 0.45;
  const setback = Math.min(maxSetback, radiusMm / tanHalf);
  if (setback < 1) return clonePolyarcGeom(geom);

  const aPt: PolyarcNode = {
    xMm: round2(pCurr.xMm + u1x * setback),
    yMm: round2(pCurr.yMm + u1y * setback),
  };
  const bPt: PolyarcNode = {
    xMm: round2(pCurr.xMm + u2x * setback),
    yMm: round2(pCurr.yMm + u2y * setback),
  };

  const cross = u1x * u2y - u1y * u2x;
  const turnSign = cross >= 0 ? 1 : -1;
  const filletSweepRad = Math.PI - 2 * halfAngle;
  const baseBulge = Math.tan(filletSweepRad / 4);
  const bulge = round4((concave ? -turnSign : turnSign) * baseBulge);

  const nodes = geom.nodes.map(pt => ({ ...pt }));
  const segments = geom.segments.map(s => ({ ...s }));
  nodes.splice(vi, 1, aPt, bPt);
  segments.splice(vi, 0, { bulge });

  return { nodes, segments, closed: geom.closed };
}

export function offsetPolyarcPoints(
  pts: readonly PolyarcNode[],
  closed: boolean,
  offsetMm: number,
): PolyarcNode[] {
  const n = pts.length;
  if (n < 2) return pts.map(p => ({ ...p }));
  if (Math.abs(offsetMm) < 1e-4) return pts.map(p => ({ ...p }));

  const segCount = closed ? n : n - 1;
  const normals: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < segCount; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const dx = b.xMm - a.xMm;
    const dy = b.yMm - a.yMm;
    const len = Math.hypot(dx, dy) || 1;
    normals.push({ x: dy / len, y: -dx / len });
  }

  const out: PolyarcNode[] = [];
  for (let i = 0; i < n; i++) {
    let nx: number;
    let ny: number;
    if (!closed && i === 0) {
      nx = normals[0]!.x;
      ny = normals[0]!.y;
    } else if (!closed && i === n - 1) {
      nx = normals[n - 2]!.x;
      ny = normals[n - 2]!.y;
    } else {
      const nPrev = normals[(i - 1 + segCount) % segCount]!;
      const nCurr = normals[i % segCount]!;
      const ax = nPrev.x + nCurr.x;
      const ay = nPrev.y + nCurr.y;
      const alen = Math.hypot(ax, ay);
      if (alen < 1e-4) {
        nx = nCurr.x;
        ny = nCurr.y;
      } else {
        const ux = ax / alen;
        const uy = ay / alen;
        const cosHalf = ux * nCurr.x + uy * nCurr.y;
        const miter = Math.min(2.2, 1 / Math.max(0.45, Math.abs(cosHalf)));
        nx = ux * miter;
        ny = uy * miter;
      }
    }
    out.push({
      xMm: round2(pts[i]!.xMm + nx * offsetMm),
      yMm: round2(pts[i]!.yMm + ny * offsetMm),
    });
  }
  return out;
}
