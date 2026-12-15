/**
 * Boolean Cutout & Spatial Negative Volume Engine.
 * Handles:
 *  1. Per-sheet cutouts (rect, circle, polygon) on any panel:
 *     back, left_side, right_side, bottom, top, door, countertop, shelf, partition
 *  2. Spatial 3D Negative Volumes (room-level or unit-level) intersecting all
 *     overlapping panels in one operation — including production presets such as
 *     Hood Chimney Shaft cutout & Angled Hood Gable profile.
 *  3. Exact 2D cutout projection for Cutlist, CNC nesting toolpaths, and DXF export.
 */

export const CUTOUT_PANEL_TARGETS = [
  { id: 'back', labelFa: 'پشتی' },
  { id: 'left_side', labelFa: 'بدنه چپ' },
  { id: 'right_side', labelFa: 'بدنه راست' },
  { id: 'bottom', labelFa: 'کف یونیت' },
  { id: 'top', labelFa: 'سقف یونیت' },
  { id: 'door', labelFa: 'درب' },
  { id: 'countertop', labelFa: 'صفحه رویه' },
  { id: 'shelf', labelFa: 'طبقه' },
  { id: 'partition', labelFa: 'جداکننده' },
];

export const CUTOUT_SHAPES = [
  { id: 'rect', labelFa: 'مستطیل' },
  { id: 'circle', labelFa: 'دایره / گردبر' },
  { id: 'polygon', labelFa: 'چندضلعی آزاد' },
];

export const NEGATIVE_VOLUME_PRESETS = [
  {
    id: 'hood_chimney',
    labelFa: 'دودکش هود مخفی / شومینه‌ای',
    shape: 'rect',
    widthMm: 220,
    depthMm: 220,
    heightMm: 720,
    cornerRadiusMm: 0,
    affectedPanels: ['top', 'bottom', 'shelf', 'back'],
  },
  {
    id: 'hood_duct_round',
    labelFa: 'سوراخ گرد لوله هود (۱۵۰mm)',
    shape: 'circle',
    diameterMm: 155,
    widthMm: 155,
    depthMm: 155,
    heightMm: 720,
    cornerRadiusMm: 0,
    affectedPanels: ['top', 'shelf'],
  },
  {
    id: 'hood_angled_gable',
    labelFa: 'برش اریب بدنه هود مورب',
    shape: 'polygon',
    widthMm: 340,
    depthMm: 340,
    heightMm: 450,
    polygonPoints: [
      { x: 0, y: 0 },
      { x: 220, y: 0 },
      { x: 220, y: 360 },
      { x: 80, y: 360 },
    ],
    affectedPanels: ['left_side', 'right_side'],
  },
  {
    id: 'pipe_chase',
    labelFa: 'حجم منفی داکت / لوله تأسیسات',
    shape: 'rect',
    widthMm: 120,
    depthMm: 120,
    heightMm: 2800,
    cornerRadiusMm: 0,
    affectedPanels: ['back', 'bottom', 'top', 'shelf', 'countertop'],
  },
  {
    id: 'sink_basin',
    labelFa: 'برش لگن سینک روی صفحه',
    shape: 'rect',
    widthMm: 760,
    depthMm: 480,
    heightMm: 220,
    cornerRadiusMm: 15,
    affectedPanels: ['countertop', 'top'],
  },
  {
    id: 'cooktop_cutout',
    labelFa: 'برش اجاق گاز صفحه‌ای',
    shape: 'rect',
    widthMm: 830,
    depthMm: 490,
    heightMm: 120,
    cornerRadiusMm: 10,
    affectedPanels: ['countertop', 'top'],
  },
];

const clamp = (v, min, max, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
};

export function normalizePanelCutout(raw = {}) {
  const validShapes = new Set(['rect', 'circle', 'polygon']);
  const shape = validShapes.has(raw.shape) ? raw.shape : 'rect';
  const validPanels = new Set(CUTOUT_PANEL_TARGETS.map((p) => p.id));
  const targetPanel = validPanels.has(raw.targetPanel) ? raw.targetPanel : 'back';

  const polygonPoints = Array.isArray(raw.polygonPoints)
    ? raw.polygonPoints
        .map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    : [];

  const diameterMm = clamp(raw.diameterMm ?? raw.widthMm, 5, 1500, 120);
  const widthMm = shape === 'circle' ? diameterMm : clamp(raw.widthMm, 5, 3000, 150);
  const heightMm = shape === 'circle' ? diameterMm : clamp(raw.heightMm, 5, 3000, 150);

  return {
    id: raw.id || `cut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: raw.label || 'برش سفارشی',
    targetPanel,
    shape,
    xMm: clamp(raw.xMm, 0, 5000, 100),
    yMm: clamp(raw.yMm, 0, 5000, 100),
    widthMm,
    heightMm,
    diameterMm,
    cornerRadiusMm: clamp(raw.cornerRadiusMm, 0, Math.min(widthMm, heightMm) / 2, 0),
    polygonPoints,
    throughCut: raw.throughCut !== false,
    pocketDepthMm: raw.throughCut === false ? clamp(raw.pocketDepthMm, 1, 50, 8) : null,
    corners: raw.corners || null,
  };
}

export function normalizeNegativeVolume(raw = {}) {
  const validShapes = new Set(['rect', 'circle', 'polygon']);
  const shape = validShapes.has(raw.shape) ? raw.shape : 'rect';
  const diameterMm = clamp(raw.diameterMm ?? raw.widthMm, 20, 2000, 200);
  const widthMm = shape === 'circle' ? diameterMm : clamp(raw.widthMm, 20, 4000, 240);
  const depthMm = shape === 'circle' ? diameterMm : clamp(raw.depthMm, 20, 4000, 240);
  const heightMm = clamp(raw.heightMm, 20, 3500, 720);
  const polygonPoints = Array.isArray(raw.polygonPoints)
    ? raw.polygonPoints
        .map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    : [];

  return {
    id: raw.id || `nvol_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: raw.label || 'حجم منفی',
    preset: raw.preset || 'custom',
    shape,
    scope: raw.scope === 'unit' ? 'unit' : 'room',
    targetUnitId: raw.targetUnitId || null,
    // Plan world coordinates (mm) for room scope, or unit-local (mm) for unit scope
    planX: clamp(raw.planX, -8000, 8000, 0),
    planY: clamp(raw.planY, -8000, 8000, 0),
    elevationMm: clamp(raw.elevationMm, 0, 3500, 1450),
    widthMm,
    depthMm,
    heightMm,
    diameterMm,
    cornerRadiusMm: clamp(raw.cornerRadiusMm, 0, Math.min(widthMm, depthMm) / 2, 0),
    corners: raw.corners || null,
    polygonPoints,
    affectedPanels: Array.isArray(raw.affectedPanels) && raw.affectedPanels.length > 0
      ? raw.affectedPanels
      : ['top', 'bottom', 'shelf', 'back', 'countertop'],
  };
}

/**
 * Classifies a cutlist part name / partType into a canonical panel target key.
 */
export function classifyPartPanelTarget(part) {
  const pt = String(part?.partType || '').toLowerCase();
  const name = String(part?.name || '');
  if (pt.includes('countertop') || name.includes('صفحه رویه') || name.includes('صفحه')) return 'countertop';
  if (pt.includes('door') || pt.includes('front') || name.includes('درب') || name.includes('نمای کشو')) return 'door';
  if (pt.includes('back') || name.includes('پشتی')) return 'back';
  if (pt.includes('left') || name.includes('بدنه چپ') || name.includes('دیواره چپ')) return 'left_side';
  if (pt.includes('right') || name.includes('بدنه راست') || name.includes('دیواره راست')) return 'right_side';
  if (pt.includes('gable') || pt.includes('side') || name.includes('بدنه')) return 'left_side';
  if (pt.includes('bottom') || pt.includes('deck') || name.includes('کف')) return 'bottom';
  if (pt.includes('top') || pt.includes('stretcher') || name.includes('سقف') || name.includes('قید')) return 'top';
  if (pt.includes('shelf') || name.includes('طبقه') || name.includes('قفسه')) return 'shelf';
  if (pt.includes('partition') || pt.includes('divider') || name.includes('جداکننده')) return 'partition';
  return 'other';
}

/**
 * Projects spatial room/unit negative volumes onto a specific unit, returning
 * concrete panel cutout descriptors that feed directly into Cutlist, CNC, and DXF.
 */
export function resolveUnitBooleanCutouts({ unit, unitPlanRect, unitElevationRange, roomNegativeVolumes = [] }) {
  const results = [];
  if (!unit) return results;

  // 1. Direct per-panel cutouts explicitly added to the unit
  const directCutouts = Array.isArray(unit.panelCutouts) ? unit.panelCutouts : [];
  for (const raw of directCutouts) {
    results.push({ ...normalizePanelCutout(raw), source: 'panel_cutout' });
  }

  // 2. Unit-local negative volumes (e.g. hood chimney shaft inside a wall/hood unit)
  const unitVols = Array.isArray(unit.negativeVolumes) ? unit.negativeVolumes : [];
  for (const raw of unitVols) {
    const nv = normalizeNegativeVolume({ ...raw, scope: 'unit', targetUnitId: unit.id });
    for (const targetPanel of nv.affectedPanels) {
      results.push({
        id: `${nv.id}_${targetPanel}`,
        source: 'negative_volume',
        negativeVolumeId: nv.id,
        label: nv.label,
        targetPanel,
        shape: nv.shape,
        xMm: Math.max(0, Math.round(nv.planX)),
        yMm: Math.max(0, Math.round(nv.planY)),
        widthMm: Math.round(nv.widthMm),
        heightMm: targetPanel === 'left_side' || targetPanel === 'right_side' || targetPanel === 'back' || targetPanel === 'door'
          ? Math.round(nv.heightMm)
          : Math.round(nv.depthMm),
        diameterMm: Math.round(nv.diameterMm),
        cornerRadiusMm: Math.round(nv.cornerRadiusMm),
        corners: nv.corners,
        polygonPoints: nv.polygonPoints,
        throughCut: true,
        pocketDepthMm: null,
      });
    }
  }

  // 3. Room-level spatial negative volumes intersecting this unit's 3D bounding box
  if (unitPlanRect && Array.isArray(roomNegativeVolumes) && roomNegativeVolumes.length > 0) {
    const uMinZ = unitElevationRange?.bottomMm ?? 0;
    const uMaxZ = unitElevationRange?.topMm ?? (Number(unit.height) || 850);

    for (const raw of roomNegativeVolumes) {
      const nv = normalizeNegativeVolume(raw);
      if (nv.targetUnitId && nv.targetUnitId !== unit.id) continue;

      const nvRect = {
        x: nv.planX - nv.widthMm / 2,
        y: nv.planY - nv.depthMm / 2,
        width: nv.widthMm,
        height: nv.depthMm,
      };
      const ox1 = Math.max(unitPlanRect.x, nvRect.x);
      const oy1 = Math.max(unitPlanRect.y, nvRect.y);
      const ox2 = Math.min(unitPlanRect.x + unitPlanRect.width, nvRect.x + nvRect.width);
      const oy2 = Math.min(unitPlanRect.y + unitPlanRect.height, nvRect.y + nvRect.height);
      if (ox2 <= ox1 + 1 || oy2 <= oy1 + 1) continue;

      const oz1 = Math.max(uMinZ, nv.elevationMm);
      const oz2 = Math.min(uMaxZ, nv.elevationMm + nv.heightMm);
      if (oz2 <= oz1 + 1) continue;

      const localX = Math.round(ox1 - unitPlanRect.x);
      const localY = Math.round(oy1 - unitPlanRect.y);
      const cutW = Math.round(ox2 - ox1);
      const cutD = Math.round(oy2 - oy1);
      const cutH = Math.round(oz2 - oz1);

      for (const targetPanel of nv.affectedPanels) {
        const isVerticalPanel = targetPanel === 'back' || targetPanel === 'door' || targetPanel === 'left_side' || targetPanel === 'right_side' || targetPanel === 'partition';
        results.push({
          id: `${nv.id}_${unit.id}_${targetPanel}`,
          source: 'room_negative_volume',
          negativeVolumeId: nv.id,
          label: nv.label,
          targetPanel,
          shape: nv.shape,
          xMm: localX,
          yMm: isVerticalPanel ? Math.round(oz1 - uMinZ) : localY,
          widthMm: cutW,
          heightMm: isVerticalPanel ? cutH : cutD,
          diameterMm: Math.round(Math.min(nv.diameterMm, Math.max(cutW, cutD))),
          cornerRadiusMm: Math.round(nv.cornerRadiusMm),
          corners: nv.corners,
          polygonPoints: nv.polygonPoints,
          throughCut: true,
          pocketDepthMm: null,
        });
      }
    }
  }

  return results;
}

/**
 * Attaches resolved cutouts (and optional column notches) onto generated cutlist parts,
 * updating routing metadata so CNC Nesting & DXF export pick them up automatically.
 */
export function attachCutoutsToParts(parts = [], cutouts = [], columnIntegration = null) {
  if (!Array.isArray(parts)) return [];
  const list = Array.isArray(cutouts) ? cutouts : [];

  return parts.map((part) => {
    const target = classifyPartPanelTarget(part);
    const matching = list.filter((c) => c.targetPanel === target || (target === 'left_side' && c.targetPanel === 'right_side' && String(part.name || '').includes('بدنه') && !String(part.name || '').includes('چپ')));

    const partCutouts = Array.isArray(part.cutouts) ? [...part.cutouts] : [];
    for (const c of matching) {
      if (!partCutouts.some((existing) => existing.id === c.id)) {
        partCutouts.push(c);
      }
    }

    // Column notch deduction on horizontal parts (bottom, top, shelf, countertop)
    if (columnIntegration?.horizontalNotch && (target === 'bottom' || target === 'top' || target === 'shelf' || target === 'countertop')) {
      const n = columnIntegration.horizontalNotch;
      if (!partCutouts.some((existing) => existing.id === n.id)) {
        partCutouts.push({
          id: n.id,
          source: 'column_notch',
          label: `برش ستون (${n.columnLabel})`,
          targetPanel: target,
          shape: 'rect',
          xMm: n.xMm,
          yMm: n.yMm,
          widthMm: n.widthMm,
          heightMm: n.depthMm,
          cornerRadiusMm: 0,
          throughCut: true,
          pocketDepthMm: null,
        });
      }
    }

    if (partCutouts.length === 0) return part;

    const existingOps = Array.isArray(part.cncOps) ? part.cncOps : [];
    const mergedOps = [...existingOps];
    for (const c of partCutouts) {
      const opType = c.shape === 'circle' ? 'cutout_circle' : c.shape === 'polygon' ? 'cutout_polygon' : 'cutout_rect';
      if (!mergedOps.some((op) => op.cutoutId === c.id)) {
        mergedOps.push({
          cutoutId: c.id,
          type: opType,
          label: c.label,
          xMm: c.xMm,
          yMm: c.yMm,
          widthMm: c.widthMm,
          heightMm: c.heightMm,
          diameterMm: c.diameterMm,
          cornerRadiusMm: c.cornerRadiusMm || 0,
          polygonPoints: c.polygonPoints || [],
          throughCut: c.throughCut !== false,
          pocketDepthMm: c.pocketDepthMm,
        });
      }
    }

    return {
      ...part,
      cutouts: partCutouts,
      cncOps: mergedOps,
      requiresCncCutout: true,
    };
  });
}

/**
 * Generates a one-click Hood Cabinet + Chimney Negative Volume package.
 */
export function buildHoodChimneyNegativeVolume(unit, opts = {}) {
  const w = Number(unit?.width) || 900;
  const d = Number(unit?.depth) || 340;
  const h = Number(unit?.height) || 720;
  const ductW = clamp(opts.widthMm, 80, Math.max(120, w - 60), 220);
  const ductD = clamp(opts.depthMm, 80, Math.max(120, d - 30), Math.min(220, d - 40));
  return normalizeNegativeVolume({
    label: opts.label || 'دودکش هود',
    preset: opts.shape === 'circle' ? 'hood_duct_round' : 'hood_chimney',
    scope: 'unit',
    targetUnitId: unit?.id || null,
    shape: opts.shape || 'rect',
    planX: Math.round((w - ductW) / 2),
    planY: 0,
    elevationMm: 0,
    widthMm: ductW,
    depthMm: ductD,
    heightMm: h,
    diameterMm: opts.diameterMm || ductW,
    affectedPanels: ['top', 'bottom', 'shelf'],
  });
}
