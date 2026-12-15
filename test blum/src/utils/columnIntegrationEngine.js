/**
 * Custom Column Integration Engine (Wall-Attached & Freestanding Floor Columns).
 * Supports:
 *  - wallSide: 'back' | 'left' | 'right' | 'floor'
 *  - Custom tolerance/clearance around the column (clearanceMm, default 10mm)
 *  - User-selectable integration mode:
 *      'filler_cover'    — fixed facade cover / filler panels wrapping column with 4-side overhang
 *      'shallow_cabinet' — shallow cabinet in front of column with custom shelf count
 *      'notch_wrap'      — L/U notch deducted from carcass depth while keeping front door flush
 *  - Full Cutlist parts & CNC notch/cutout descriptors.
 */

export const COLUMN_INTEGRATION_MODES = [
  { id: 'notch_wrap', labelFa: 'برش بدنه دور ستون (هم‌تراز درب)', labelEn: 'Carcass Notch (Flush Front)' },
  { id: 'shallow_cabinet', labelFa: 'کابینت کم‌عمق با قفسه دلخواه', labelEn: 'Shallow Cabinet w/ Custom Shelves' },
  { id: 'filler_cover', labelFa: 'نما / فیلر ثابت کاور ستون', labelEn: 'Fixed Column Cover / Filler' },
];

export const DEFAULT_COLUMN_INTEGRATION = {
  integrationMode: 'notch_wrap',
  clearanceMm: 10,
  shallowShelvesCount: 2,
  overhangLeftMm: 0,
  overhangRightMm: 0,
  overhangTopMm: 0,
  overhangBottomMm: 0,
};

export function normalizeColumnConfig(raw = {}, ceilingHeightMm = 2800) {
  const validSides = new Set(['back', 'left', 'right', 'floor']);
  const wallSide = validSides.has(raw.wallSide) ? raw.wallSide : 'back';
  const modeValid = new Set(['notch_wrap', 'shallow_cabinet', 'filler_cover']);
  const integrationMode = modeValid.has(raw.integrationMode)
    ? raw.integrationMode
    : DEFAULT_COLUMN_INTEGRATION.integrationMode;
  const clampNum = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  const widthMm = clampNum(raw.widthMm, 50, 2000, 350);
  const depthMm = clampNum(raw.depthMm, 50, 2000, 350);
  const heightMm = clampNum(raw.heightMm, 100, Math.max(4000, ceilingHeightMm), ceilingHeightMm);
  const clearanceMm = clampNum(raw.clearanceMm, 0, 150, DEFAULT_COLUMN_INTEGRATION.clearanceMm);

  return {
    id: raw.id || `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    wallSide,
    offsetMm: clampNum(raw.offsetMm, 0, 15000, 0),
    planX: clampNum(raw.planX, -8000, 8000, 0),
    planY: clampNum(raw.planY, -8000, 8000, 1200),
    widthMm,
    depthMm,
    heightMm,
    label: raw.label || (wallSide === 'floor' ? 'ستون آزاد وسط' : 'ستون'),
    integrationMode,
    clearanceMm,
    shallowShelvesCount: Math.round(clampNum(raw.shallowShelvesCount, 0, 8, 2)),
    overhangLeftMm: clampNum(raw.overhangLeftMm, 0, 300, 0),
    overhangRightMm: clampNum(raw.overhangRightMm, 0, 300, 0),
    overhangTopMm: clampNum(raw.overhangTopMm, 0, 300, 0),
    overhangBottomMm: clampNum(raw.overhangBottomMm, 0, 300, 0),
  };
}

/**
 * Computes exact plan-space rectangle { x, y, width, height } for any column,
 * including freestanding floor columns (wallSide === 'floor').
 */
export function computeColumnPlanRect(col, layout, wallColumnRectFn) {
  if (!col) return null;
  if (col.wallSide === 'floor') {
    const w = Math.max(50, Number(col.widthMm) || 350);
    const d = Math.max(50, Number(col.depthMm) || 350);
    const cx = Number(col.planX) || 0;
    const cy = Number(col.planY) || 1200;
    return {
      x: cx - w / 2,
      y: cy - d / 2,
      width: w,
      height: d,
      side: 'floor',
    };
  }
  if (typeof wallColumnRectFn === 'function') {
    const r = wallColumnRectFn(col, layout);
    return r ? { ...r, side: col.wallSide || 'back' } : null;
  }
  return null;
}

/**
 * Computes overlap rectangle between two axis-aligned rects { x, y, width, height }.
 */
export function intersectRects(a, b) {
  if (!a || !b) return null;
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 <= x1 + 0.5 || y2 <= y1 + 0.5) return null;
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/**
 * Analyzes column-vs-unit (including islands) overlap and computes exact
 * depth deductions, flush front alignment, shallow cabinet config, filler covers,
 * and CNC notch polygons.
 */
export function computeColumnUnitIntegration({
  unit,
  unitPlanRect,
  column,
  columnPlanRect,
  boardThicknessMm = 18,
}) {
  if (!unit || !unitPlanRect || !column || !columnPlanRect) return null;
  const col = normalizeColumnConfig(column);
  const clearance = col.clearanceMm;
  const expandedCol = {
    x: columnPlanRect.x - clearance,
    y: columnPlanRect.y - clearance,
    width: columnPlanRect.width + clearance * 2,
    height: columnPlanRect.height + clearance * 2,
  };
  const overlap = intersectRects(unitPlanRect, expandedCol);
  if (!overlap) return null;

  const unitWidth = Math.max(150, Number(unit.width) || 600);
  const unitDepth = Math.max(150, Number(unit.depth) || 560);
  const unitHeight = Math.max(200, Number(unit.height) || 850);
  const plinthMm = Math.max(0, Number(unit.plinthHeightMm ?? 100));
  const carcassHeight = Math.max(120, unitHeight - (unit.category === 'wall' ? 0 : plinthMm));

  // Map overlap into unit-local coordinates (localX along unit width, localDepth from back of unit)
  const side = unit.wallSide || 'back';
  let localX = 0;
  let notchWidthMm = Math.min(unitWidth, overlap.width);
  let notchDepthMm = Math.min(unitDepth, overlap.height);
  let localFromBackMm = 0;

  if (side === 'back' || side === 'island') {
    localX = Math.max(0, overlap.x - unitPlanRect.x);
    notchWidthMm = Math.min(unitWidth - localX, overlap.width);
    localFromBackMm = Math.max(0, overlap.y - unitPlanRect.y);
    notchDepthMm = Math.min(unitDepth - localFromBackMm, overlap.height);
  } else if (side === 'left') {
    localX = Math.max(0, overlap.y - unitPlanRect.y);
    notchWidthMm = Math.min(unitWidth - localX, overlap.height);
    localFromBackMm = Math.max(0, overlap.x - unitPlanRect.x);
    notchDepthMm = Math.min(unitDepth - localFromBackMm, overlap.width);
  } else if (side === 'right') {
    localX = Math.max(0, overlap.y - unitPlanRect.y);
    notchWidthMm = Math.min(unitWidth - localX, overlap.height);
    localFromBackMm = Math.max(0, (unitPlanRect.x + unitPlanRect.width) - (overlap.x + overlap.width));
    notchDepthMm = Math.min(unitDepth - localFromBackMm, overlap.width);
  }

  // Remaining clear front depth in front of the column — front door stays flush with unitDepth!
  const remainingFrontDepthMm = Math.max(0, Math.round(unitDepth - (localFromBackMm + notchDepthMm)));
  const fullWidthCovered = notchWidthMm >= unitWidth - 20;
  const mode = unit.columnIntegrationMode || col.integrationMode || 'notch_wrap';
  const shallowShelvesCount = Number.isFinite(Number(unit.columnShallowShelvesCount))
    ? Math.max(0, Math.min(8, Math.round(Number(unit.columnShallowShelvesCount))))
    : col.shallowShelvesCount;

  // Determine notch corner/position: 'left_back' | 'right_back' | 'center_back' | 'interior_island' | 'full_back'
  let position = 'center_back';
  if (localFromBackMm > 20 && side === 'island') {
    position = 'interior_island';
  } else if (fullWidthCovered) {
    position = 'full_back';
  } else if (localX <= 20) {
    position = 'left_back';
  } else if (localX + notchWidthMm >= unitWidth - 20) {
    position = 'right_back';
  }

  // Build exact CNC cutout descriptor for horizontal panels (deck, top, shelves, countertop)
  const horizontalNotch = {
    id: `col_notch_${col.id}_${unit.id}`,
    source: 'column',
    columnId: col.id,
    columnLabel: col.label,
    shape: 'rect',
    position,
    xMm: Math.round(localX),
    yMm: Math.round(localFromBackMm),
    widthMm: Math.round(notchWidthMm),
    depthMm: Math.round(notchDepthMm),
    clearanceMm: clearance,
  };

  // Build Cutlist parts specific to the chosen column integration mode
  const extraParts = [];
  const t = Math.max(12, Number(boardThicknessMm) || 18);
  const doorMatId = unit.doorMaterialId || unit.carcassMaterialId || 'mdf_16_white';
  const carcassMatId = unit.carcassMaterialId || 'mdf_16_white';

  if (mode === 'filler_cover') {
    const frontW = Math.round(col.widthMm + col.overhangLeftMm + col.overhangRightMm + clearance * 2);
    const coverH = Math.round(Math.min(col.heightMm, unitHeight) + col.overhangTopMm + col.overhangBottomMm);
    const sideD = Math.round(col.depthMm + clearance + t);
    extraParts.push({
      id: `${unit.id}_col_cover_front_${col.id}`,
      name: `نمای جلوی کاور ستون (${col.label})`,
      partType: 'column_cover_front',
      w: frontW,
      h: coverH,
      qty: 1,
      thickness: t,
      materialId: doorMatId,
      edges: { top: 2, bottom: 2, left: 2, right: 2 },
      meta: { columnId: col.id, integrationMode: mode, clearanceMm: clearance },
    });
    if (col.wallSide === 'floor' || position !== 'left_back') {
      extraParts.push({
        id: `${unit.id}_col_cover_left_${col.id}`,
        name: `فیلر چپ کاور ستون (${col.label})`,
        partType: 'column_cover_side',
        w: sideD,
        h: coverH,
        qty: 1,
        thickness: t,
        materialId: doorMatId,
        edges: { top: 2, bottom: 2, left: 2, right: 0 },
        meta: { columnId: col.id, integrationMode: mode, clearanceMm: clearance },
      });
    }
    if (col.wallSide === 'floor' || position !== 'right_back') {
      extraParts.push({
        id: `${unit.id}_col_cover_right_${col.id}`,
        name: `فیلر راست کاور ستون (${col.label})`,
        partType: 'column_cover_side',
        w: sideD,
        h: coverH,
        qty: 1,
        thickness: t,
        materialId: doorMatId,
        edges: { top: 2, bottom: 2, left: 2, right: 0 },
        meta: { columnId: col.id, integrationMode: mode, clearanceMm: clearance },
      });
    }
    if (col.wallSide === 'floor') {
      extraParts.push({
        id: `${unit.id}_col_cover_back_${col.id}`,
        name: `نمای پشت کاور ستون آزاد (${col.label})`,
        partType: 'column_cover_back',
        w: frontW,
        h: coverH,
        qty: 1,
        thickness: t,
        materialId: doorMatId,
        edges: { top: 2, bottom: 2, left: 2, right: 2 },
        meta: { columnId: col.id, integrationMode: mode, clearanceMm: clearance },
      });
    }
  } else if (mode === 'shallow_cabinet') {
    const shallowD = Math.max(80, remainingFrontDepthMm);
    const innerW = Math.max(80, Math.round(unitWidth - 2 * t));
    if (shallowShelvesCount > 0) {
      extraParts.push({
        id: `${unit.id}_col_shallow_shelf_${col.id}`,
        name: `طبقه کابینت کم‌عمق جلوی ستون (${col.label})`,
        partType: 'column_shallow_shelf',
        w: innerW,
        h: Math.max(60, shallowD - 15),
        qty: shallowShelvesCount,
        thickness: t,
        materialId: carcassMatId,
        edges: { top: 1, bottom: 0, left: 0, right: 0 },
        meta: { columnId: col.id, integrationMode: mode, shallowDepthMm: shallowD, clearanceMm: clearance },
      });
    }
  } else {
    // notch_wrap: add inner closure strips boxing the column cleanly inside the carcass
    const stripH = Math.round(carcassHeight - 2 * t);
    extraParts.push({
      id: `${unit.id}_col_box_front_${col.id}`,
      name: `پشتی بسته جلوی ستون (${col.label})`,
      partType: 'column_notch_closure',
      w: Math.round(notchWidthMm),
      h: Math.max(80, stripH),
      qty: 1,
      thickness: t,
      materialId: carcassMatId,
      edges: { top: 0, bottom: 0, left: 0, right: 0 },
      meta: { columnId: col.id, integrationMode: mode, clearanceMm: clearance },
    });
    if (position !== 'full_back') {
      extraParts.push({
        id: `${unit.id}_col_box_return_${col.id}`,
        name: `برگشتی بغل ستون (${col.label})`,
        partType: 'column_notch_return',
        w: Math.round(notchDepthMm),
        h: Math.max(80, stripH),
        qty: position === 'center_back' || position === 'interior_island' ? 2 : 1,
        thickness: t,
        materialId: carcassMatId,
        edges: { top: 0, bottom: 0, left: 0, right: 0 },
        meta: { columnId: col.id, integrationMode: mode, clearanceMm: clearance },
      });
    }
  }

  return {
    unitId: unit.id,
    columnId: col.id,
    columnLabel: col.label,
    columnWallSide: col.wallSide,
    mode,
    clearanceMm: clearance,
    position,
    frontAligned: true,
    originalDepthMm: unitDepth,
    deductedDepthMm: Math.round(notchDepthMm),
    remainingFrontDepthMm,
    shallowShelvesCount,
    horizontalNotch,
    countertopNotch: {
      columnId: col.id,
      xMm: Math.round(localX),
      yMm: Math.round(localFromBackMm),
      widthMm: Math.round(notchWidthMm),
      depthMm: Math.round(notchDepthMm),
    },
    extraParts,
  };
}

/**
 * Generates standalone column cover parts for a column (Tool #2: Auto Column Filler & Cover)
 * even when no cabinet overlaps it yet, supporting 4-side overhangs.
 */
export function buildStandaloneColumnCoverParts(rawColumn, options = {}) {
  const col = normalizeColumnConfig(rawColumn);
  const t = Math.max(12, Number(options.thicknessMm) || 18);
  const materialId = options.materialId || 'mdf_16_white';
  const c = col.clearanceMm;
  const frontW = Math.round(col.widthMm + c * 2 + col.overhangLeftMm + col.overhangRightMm);
  const sideD = Math.round(col.depthMm + c + t);
  const h = Math.round(col.heightMm + col.overhangTopMm + col.overhangBottomMm);

  const parts = [
    {
      id: `col_auto_front_${col.id}`,
      name: `کاور جلوی ستون ${col.label}`,
      partType: 'column_cover_front',
      w: frontW,
      h,
      qty: 1,
      thickness: t,
      materialId,
      edges: { top: 2, bottom: 2, left: 2, right: 2 },
      meta: { columnId: col.id, clearanceMm: c },
    },
    {
      id: `col_auto_left_${col.id}`,
      name: `کاور چپ ستون ${col.label}`,
      partType: 'column_cover_side',
      w: sideD,
      h,
      qty: 1,
      thickness: t,
      materialId,
      edges: { top: 2, bottom: 2, left: 2, right: 0 },
      meta: { columnId: col.id, clearanceMm: c },
    },
    {
      id: `col_auto_right_${col.id}`,
      name: `کاور راست ستون ${col.label}`,
      partType: 'column_cover_side',
      w: sideD,
      h,
      qty: 1,
      thickness: t,
      materialId,
      edges: { top: 2, bottom: 2, left: 2, right: 0 },
      meta: { columnId: col.id, clearanceMm: c },
    },
  ];
  if (col.wallSide === 'floor') {
    parts.push({
      id: `col_auto_back_${col.id}`,
      name: `کاور پشت ستون آزاد ${col.label}`,
      partType: 'column_cover_back',
      w: frontW,
      h,
      qty: 1,
      thickness: t,
      materialId,
      edges: { top: 2, bottom: 2, left: 2, right: 2 },
      meta: { columnId: col.id, clearanceMm: c },
    });
  }
  return parts;
}
