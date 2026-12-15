/**
 * موتور مشترک چیدمان اتاق، دیوارها، پنجره‌ها، صفحه روی کابینت و تراز یونیت‌ها (۲D و ۳D)
 * استفاده هم‌زمان در KitchenPlan2D و KitchenWallLayout3D برای جلوگیری از هرگونه اختلاف مختصات
 */

import {
  WALL_THICKNESS_MM,
  WALL_BACK_INNER_Y_MM,
  computeWallRects,
  columnRect,
  openingRect,
  wallMountBottomMm,
  unitPlanRect,
} from './roomGeometry.js';
import { computeColumnUnitIntegration, intersectRects } from './columnIntegrationEngine.js';

export { WALL_THICKNESS_MM, WALL_BACK_INNER_Y_MM, computeWallRects };
export { computeWallRects as computeRoomWallGeometry };

export const DEFAULT_ROOM_CONFIG = {
  shape: 'straight', // 'straight' | 'l_shape' | 'u_shape'
  backWallMm: 4200,
  leftWallMm: 2800,
  rightWallMm: 2800,
  ceilingHeightMm: 2800,
  wallMountHeightMm: 1450,
  countertopEnabled: true,
  countertopMaterialId: 'marble_black',
  plinthEnabled: true,
  backsplashEnabled: true,
  backsplashMaterialId: 'quartz_white',
  crownEnabled: false,
  openings: [], // [{ id, kind: 'window'|'door', wallSide: 'back'|'left'|'right', offsetMm, widthMm, heightMm, sillMm }]
  columns: [], // [{ id, wallSide: 'back'|'left'|'right', offsetMm, widthMm, depthMm, heightMm, label }]
};

export const COUNTERTOP_SWATCHES = [
  { id: 'marble_black', label: 'مرمر مشکی', color: '#1f2937' },
  { id: 'quartz_white', label: 'سفید کوارتز', color: '#f1f5f9' },
  { id: 'stone_cream', label: 'کرم مرمر', color: '#e7dfd3' },
  { id: 'granite_brown_gold', label: 'گرانیت قهوه‌ای طلایی', color: '#6e4f37' },
  { id: 'oak_18', label: 'چوب بلوط', color: '#c88d55' },
];

export const BACKSPLASH_SWATCHES = [
  { id: 'quartz_white', label: 'سرامیک سفید', color: '#e2e8f0' },
  { id: 'marble_black', label: 'اسلب مشکی', color: '#1e293b' },
  { id: 'stone_cream', label: 'تراورتن کرم', color: '#d6ccc2' },
  { id: 'fluted_cream_tile', label: 'بین‌کابینتی شیاردار کرم', color: '#dfd4be' },
  { id: 'glass_smoked', label: 'شیشه دودی', color: '#475569' },
];

/**
 * گروه‌بندی قطعات مجاور هم روی یک ردیف برای رسم صفحه کانترتاپ یا پاخور یک‌پارچه
 */
function buildContiguousRuns(items, maxGapMm = 4) {
  const sorted = [...items].sort(
    (a, b) =>
      String(a.wallSide || 'back').localeCompare(String(b.wallSide || 'back')) ||
      a.startMm - b.startMm,
  );
  const runs = [];
  for (const item of sorted) {
    const prev = runs[runs.length - 1];
    if (
      prev &&
      prev.wallSide === item.wallSide &&
      Math.abs(item.startMm - prev.endMm) <= maxGapMm &&
      item.height === prev.height
    ) {
      prev.endMm = Math.max(prev.endMm, item.endMm);
      prev.maxDepth = Math.max(prev.maxDepth, item.depthMm);
      prev.units.push(item);
    } else {
      runs.push({
        wallSide: item.wallSide,
        startMm: item.startMm,
        endMm: item.endMm,
        height: item.height,
        maxDepth: item.depthMm,
        units: [item],
      });
    }
  }
  return runs;
}

/**
 * دیوارهایی که در یک فرم اتاق مجاز نیستند (برای تشخیص تداخل هنگام کوچک‌کردن فرم از U به L یا L/U به صاف)
 */
export function getDisallowedWallSidesForShape(shape = 'straight') {
  if (shape === 'straight') return ['left', 'right'];
  if (shape === 'l_shape') return ['right'];
  return [];
}

/**
 * یونیت‌هایی که روی دیوارهای حذف‌شده قرار دارند (جزیره آزاد هرگز وابسته به دیوار نیست)
 */
export function getUnitsOnDisallowedWalls(wallUnits = [], targetShape = 'straight') {
  const disallowed = new Set(getDisallowedWallSidesForShape(targetShape));
  if (disallowed.size === 0) return [];
  return (wallUnits || []).filter(
    (u) => u && u.category !== 'island' && disallowed.has(u.wallSide),
  );
}

/**
 * تطبیق یونیت‌های دیوارهای حذف‌شده با فرم جدید اتاق طبق انتخاب کاربر:
 * - 'move_back': انتقال به دیوار پشت
 * - 'move_left': انتقال به دیوار چپ (فقط در فرم L معتبر است)
 * - 'delete': حذف یونیت‌های روی دیوارهای حذف‌شده
 */
export function reconcileWallUnitsForShape(
  wallUnits = [],
  targetShape = 'straight',
  strategy = 'move_back',
) {
  const disallowed = new Set(getDisallowedWallSidesForShape(targetShape));
  if (disallowed.size === 0) return (wallUnits || []).slice();
  if (strategy === 'delete') {
    return (wallUnits || []).filter(
      (u) => !(u && u.category !== 'island' && disallowed.has(u.wallSide)),
    );
  }
  const fallbackSide = strategy === 'move_left' && targetShape === 'l_shape' ? 'left' : 'back';
  return (wallUnits || []).map((u) => {
    if (!u || u.category === 'island' || !disallowed.has(u.wallSide)) return u;
    return { ...u, wallSide: fallbackSide };
  });
}

/**
 * محاسبه دقیق جایگاه هر یونیت، ردیف‌های صفحه و پاخور و بررسی تداخل با پنجره/درب اتاق
 * تمام اعداد بر حسب میلی‌متر (mm) هستند.
 */
export function computeKitchenLayout(wallUnits = [], rawRoom = {}) {
  const room = { ...DEFAULT_ROOM_CONFIG, ...(rawRoom || {}) };

  const floorUnits = wallUnits.filter(
    (u) => u.category !== 'wall' && u.category !== 'island'
  );
  const wallMountUnits = wallUnits.filter((u) => u.category === 'wall');
  const islandUnits = wallUnits.filter((u) => u.category === 'island');

  const splitByWall = (list) => ({
    back: list.filter((u) => (u.wallSide || 'back') === 'back'),
    left: list.filter((u) => u.wallSide === 'left'),
    right: list.filter((u) => u.wallSide === 'right'),
  });

  const fByWall = splitByWall(floorUnits);
  const wByWall = splitByWall(wallMountUnits);

  const runRawLength = (units) =>
    units.reduce((sum, u) => sum + (u.width || 600) + Math.max(0, u.gapBeforeMm || 0), 0);

  const backFloorTotalMm = runRawLength(fByWall.back);
  const backWallTotalMm = runRawLength(wByWall.back);
  const islandTotalMm = runRawLength(islandUnits);

  const hasLeftUnits = fByWall.left.length > 0 || wByWall.left.length > 0;
  const hasRightUnits = fByWall.right.length > 0 || wByWall.right.length > 0;

  const effectiveShape =
    hasRightUnits || room.shape === 'u_shape'
      ? 'u_shape'
      : hasLeftUnits || room.shape === 'l_shape'
        ? 'l_shape'
        : 'straight';

  const backSpanMm = Math.max(room.backWallMm || 4200, backFloorTotalMm, backWallTotalMm, 600);
  const leftSpanMm = Math.max(room.leftWallMm || 2800, runRawLength(fByWall.left), runRawLength(wByWall.left), 600);
  const rightSpanMm = Math.max(room.rightWallMm || 2800, runRawLength(fByWall.right), runRawLength(wByWall.right), 600);

  // مرجع محور X دیوار پشت: چپ اتاق = -backSpanMm / 2
  const placeBackRun = (units, defaultDepth) => {
    const startWallX = -backSpanMm / 2;
    let cursor = startWallX;
    return units.map((u) => {
      const gap = Math.max(0, Number(u.gapBeforeMm) || 0);
      const w = Number(u.width) || 600;
      const d = Number(u.depth) || defaultDepth;
      const h = Number(u.height) || (u.category === 'wall' ? 720 : 850);
      const startMm = cursor + gap;
      const endMm = startMm + w;
      cursor = endMm;
      return {
        ...u,
        wallSide: 'back',
        gapBeforeMm: gap,
        widthMm: w,
        depthMm: d,
        height: h,
        startMm,
        endMm,
        centerMm: startMm + w / 2,
        // فاصله از لبه چپ دیوار (cm/mm قابل فهم برای کاربر)
        offsetFromWallStartMm: Math.round(startMm - startWallX),
      };
    });
  };

  // دیوارهای جانبی از فاصله‌ای بعد از کنج دیوار پشت شروع می‌شوند که با عمق یونیت کنج دیوار پشت هماهنگ باشد
  const placeSideRun = (units, wallSide, defaultDepth, startOffsetMm = 320) => {
    let cursor = Math.max(0, startOffsetMm);
    return units.map((u) => {
      const gap = Math.max(0, Number(u.gapBeforeMm) || 0);
      const w = Number(u.width) || 600;
      const d = Number(u.depth) || defaultDepth;
      const h = Number(u.height) || (u.category === 'wall' ? 720 : 850);
      const startMm = cursor + gap;
      const endMm = startMm + w;
      cursor = endMm;
      return {
        ...u,
        wallSide,
        gapBeforeMm: gap,
        widthMm: w,
        depthMm: d,
        height: h,
        startMm,
        endMm,
        centerMm: startMm + w / 2,
        offsetFromWallStartMm: Math.round(startMm),
      };
    });
  };

  const backFloorPlacements = placeBackRun(fByWall.back, 560);
  const backWallPlacements = placeBackRun(wByWall.back, 340);

  /**
   * عمق مؤثر یونیت‌های دیوار پشت که به کنج می‌رسند —
   * ردیف دیوار کناری باید بعد از این عمق شروع شود وگرنه در یونیت کنج فرو می‌رود
   * (همان منطق Corner Fillout در Cabinet Vision / 2020 Design)
   */
  const CORNER_TOUCH_TOL_MM = 30;
  const backCornerDepth = (placements, atLeftCorner) => {
    let depth = 0;
    (placements || []).forEach((p) => {
      const touches = atLeftCorner
        ? p.startMm - (-backSpanMm / 2) <= CORNER_TOUCH_TOL_MM
        : backSpanMm / 2 - p.endMm <= CORNER_TOUCH_TOL_MM;
      if (touches) depth = Math.max(depth, p.depthMm || 0);
    });
    return depth;
  };

  // نوار عمودی هر ردیف باید با هم‌ارتفاع خودش مقایسه شود:
  //   زمینی با زمینی (ز ۰..۸۵۰) و هوایی با هوایی (ز ۱۴۵۰+) — تداخل ارتفاعی ندارند
  const sideFloorStartLeftMm = Math.max(320, backCornerDepth(backFloorPlacements, true));
  const sideFloorStartRightMm = Math.max(320, backCornerDepth(backFloorPlacements, false));
  const sideWallStartLeftMm = Math.max(320, backCornerDepth(backWallPlacements, true));
  const sideWallStartRightMm = Math.max(320, backCornerDepth(backWallPlacements, false));

  const floorPlacements = [
    ...backFloorPlacements,
    ...placeSideRun(fByWall.left, 'left', 560, sideFloorStartLeftMm),
    ...placeSideRun(fByWall.right, 'right', 560, sideFloorStartRightMm),
  ];

  const wallPlacements = [
    ...backWallPlacements,
    ...placeSideRun(wByWall.left, 'left', 340, sideWallStartLeftMm),
    ...placeSideRun(wByWall.right, 'right', 340, sideWallStartRightMm),
  ];

  const islandPlacements = (() => {
    let cursor = -islandTotalMm / 2;
    return islandUnits.map((u) => {
      const w = Number(u.width) || 1600;
      const d = Number(u.depth) || 950;
      const startMm = cursor;
      const endMm = startMm + w;
      cursor = endMm;
      return {
        ...u,
        widthMm: w,
        depthMm: d,
        centerMm: startMm + w / 2,
      };
    });
  })();

  // صفحه روی کابینت و پاخور پیوسته فقط روی یونیت‌های زمینی آشپزخانه (نه میز/روشویی/تی‌وی/پذیرش)
  const NON_KITCHEN_BASE_TYPES = new Set([
    'desk_office',
    'desk_executive',
    'desk_l_shaped',
    'table_dining',
    'table_meeting',
    'table_bar',
    'table_coffee',
    'tv_console',
    'tv_wall',
    'console_vanity',
    'bathroom_vanity',
    'shoe_cabinet',
    'reception_counter',
    'wardrobe_sliding',
  ]);
  const baseFloorItems = floorPlacements.filter(
    (u) => u.category === 'base' && !NON_KITCHEN_BASE_TYPES.has(u.unitType)
  );
  const countertopSegments = room.countertopEnabled ? buildContiguousRuns(baseFloorItems, 6) : [];
  const plinthSegments = room.plinthEnabled ? buildContiguousRuns(baseFloorItems, 6) : [];
  const crownWallItems = wallPlacements.filter(
    (u) => u.hoodStyle !== 'classic_mantle' && u.templateId !== 'ut_classic_mantle_hood',
  );
  const crownSegments = room.crownEnabled ? buildContiguousRuns(crownWallItems, 6) : [];

  // فضای خالی باقی‌مانده روی دیوار پشت (برای پیشنهاد فیلر به کاربر تازه‌کار)
  const backFloorMaxEnd = floorPlacements
    .filter((u) => u.wallSide === 'back')
    .reduce((m, u) => Math.max(m, u.endMm), -backSpanMm / 2);
  const remainingBackWallMm = Math.max(0, Math.round(backSpanMm / 2 - backFloorMaxEnd));

  // فضای خالی باقی‌مانده روی دیوارهای کناری (فقط وقتی یونیت جانبی وجود دارد — وگرنه ۰ تا نویز نشود)
  const remainingSideWall = (side, spanMm) => {
    const list = floorPlacements.filter((u) => u.wallSide === side);
    if (!list.length) return 0;
    const maxEnd = list.reduce((m, u) => Math.max(m, u.endMm), 0);
    return Math.max(0, Math.round(spanMm - maxEnd));
  };
  const remainingLeftWallMm = remainingSideWall('left', leftSpanMm);
  const remainingRightWallMm = remainingSideWall('right', rightSpanMm);

  // محاسبه هندسه کلمپ‌شدهٔ بازشوها و ستون‌ها از ماژول واحد roomGeometry
  const geometryContext = {
    room: { ...room, shape: effectiveShape },
    effectiveShape,
    backSpanMm,
    leftSpanMm,
    rightSpanMm,
  };
  const openings = (Array.isArray(room.openings) ? room.openings : []).map((op) =>
    openingRect(op, geometryContext),
  );
  const columns = (Array.isArray(room.columns) ? room.columns : []).map((col) =>
    columnRect(col, geometryContext),
  );

  // بررسی ساده برخورد کابینت‌های هوایی یا قدی با پنجره/درب اتاق
  const collisionWarnings = [];
  openings.forEach((op) => {
    const opWallStart = op.wallSide === 'back' ? -backSpanMm / 2 : 0;
    const opS = opWallStart + op.offsetMm;
    const opE = opS + op.widthMm;
    const opBottom = op.bottomMm;
    const opTop = opBottom + op.heightMm;

    [...floorPlacements, ...wallPlacements].forEach((u) => {
      if ((u.wallSide || 'back') !== op.wallSide) return;
      const overlapsX = Math.min(u.endMm, opE) - Math.max(u.startMm, opS) > 30;
      if (!overlapsX) return;
      const uBottom = u.category === 'wall' ? wallMountBottomMm(u, room) : 0;
      const uTop = uBottom + (u.height || 850);
      const overlapsY = Math.min(uTop, opTop) - Math.max(uBottom, opBottom) > 30;
      if (overlapsY) {
        collisionWarnings.push({
          id: `warn_${op.id}_${u.id}`,
          openingId: op.id,
          unitId: u.id,
          unitTitle: u.title,
          openingKind: op.kind,
          message:
            op.kind === 'window'
              ? `«${u.title}» جلوی پنجره قرار گرفته است`
              : `«${u.title}» جلوی درب اتاق قرار گرفته است`,
        });
      }
    });
  });

  // بررسی برخورد با ستون‌های معماری (دیواری + ستون آزاد وسط آشپزخانه) و محاسبهٔ کسر عمق سفارشی
  const columnIntegrations = [];
  const tempLayoutForRects = {
    room: { ...room, shape: effectiveShape },
    effectiveShape,
    backSpanMm,
    leftSpanMm,
    rightSpanMm,
    wallGeometry: { innerY: WALL_BACK_INNER_Y_MM },
  };
  columns.forEach((col) => {
    const colWall = col.wallSide;
    const colH = col.heightMm;

    if (colWall === 'floor' && col.rect) {
      const allTargets = [
        ...floorPlacements.map((u) => ({ u, kind: 'floor' })),
        ...wallPlacements.map((u) => ({ u, kind: 'wall' })),
        ...islandPlacements.map((u) => ({ u, kind: 'island' })),
      ];
      allTargets.forEach(({ u, kind }) => {
        const uRect = unitPlanRect(u, tempLayoutForRects, kind);
        const uBottom = kind === 'wall' ? wallMountBottomMm(u, room) : 0;
        const uTop = uBottom + (u.height || 850);
        const overlapsY = Math.min(uTop, colH) - Math.max(uBottom, 0) > 20;
        if (!overlapsY || !uRect) return;
        const hit = intersectRects(uRect, col.rect);
        if (hit && hit.width > 15 && hit.height > 15) {
          const integration = computeColumnUnitIntegration({
            unit: u,
            unitPlanRect: uRect,
            column: col,
            columnPlanRect: col.rect,
          });
          if (integration) columnIntegrations.push(integration);
          collisionWarnings.push({
            id: `warn_col_${col.id}_${u.id}`,
            columnId: col.id,
            unitId: u.id,
            unitTitle: u.title,
            openingKind: 'column',
            integration,
            message: `«${u.title}» با ${col.label || 'ستون آزاد'} تداخل دارد (کسر عمق ${integration?.deductedDepthMm || col.depthMm}mm)`,
          });
        }
      });
      return;
    }

    const colWallStart = colWall === 'back' ? -backSpanMm / 2 : 0;
    const colS = colWallStart + col.offsetMm;
    const colE = colS + col.widthMm;

    [...floorPlacements, ...wallPlacements].forEach((u) => {
      if ((u.wallSide || 'back') !== colWall) return;
      const overlapsX = Math.min(u.endMm, colE) - Math.max(u.startMm, colS) > 20;
      if (!overlapsX) return;
      const uBottom = u.category === 'wall' ? wallMountBottomMm(u, room) : 0;
      const uTop = uBottom + (u.height || 850);
      const overlapsY = Math.min(uTop, colH) - Math.max(uBottom, 0) > 20;
      if (overlapsY) {
        const uRect = unitPlanRect(u, tempLayoutForRects, u.category === 'wall' ? 'wall' : 'floor');
        const integration = col.rect && uRect
          ? computeColumnUnitIntegration({
              unit: u,
              unitPlanRect: uRect,
              column: col,
              columnPlanRect: col.rect,
            })
          : null;
        if (integration) columnIntegrations.push(integration);
        collisionWarnings.push({
          id: `warn_col_${col.id}_${u.id}`,
          columnId: col.id,
          unitId: u.id,
          unitTitle: u.title,
          openingKind: 'column',
          integration,
          message: `«${u.title}» با ${col.label || 'ستون'} تداخل دارد`,
        });
      }
    });
  });

  const baseLayout = {
    room: { ...room, shape: effectiveShape, openings, columns },
    effectiveShape,
    backSpanMm,
    leftSpanMm,
    rightSpanMm,
    backFloorTotalMm,
    backWallTotalMm,
    remainingBackWallMm,
    remainingLeftWallMm,
    remainingRightWallMm,
    sideFloorStartLeftMm,
    sideFloorStartRightMm,
    sideWallStartLeftMm,
    sideWallStartRightMm,
    floorPlacements,
    wallPlacements,
    islandPlacements,
    countertopSegments,
    plinthSegments,
    crownSegments,
    collisionWarnings,
    columnIntegrations,
  };

  return {
    ...baseLayout,
    wallGeometry: computeWallRects(baseLayout, WALL_THICKNESS_MM),
  };
}
