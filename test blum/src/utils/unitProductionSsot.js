/**
 * Single Source of Truth (SSOT) Per-Unit Production Package & Breakdown Engine.
 *
 * Used identically by:
 *   - `useDoorStore.registerWallUnitToOrder` (Order Cart, Cutlist, Nesting, DXF, Kardo Wizard Bridge)
 *   - `UnitPopupEditorModal` Tab 5 ("مراحل تولید و تفکیک قطعات")
 *
 * Ensures zero discrepancy between 2D/3D edits, 6-face overrides, back panel construction,
 * positive/negative CNC geometric shapes, column fillers, interior extras, and workshop routing.
 */

import { buildUnitFromTemplate } from './unitTemplateEngine.js';
import { buildCurvedIslandSpec } from './curvedIslandEngine.js';
import { UNIT_TYPE_TO_TEMPLATE } from './unitPresets.js';
import { computeKitchenLayout } from './kitchenLayoutEngine.js';
import { unitPlanRect, wallMountBottomMm } from './roomGeometry.js';
import {
  attachCutoutsToParts,
  classifyPartPanelTarget,
  resolveUnitBooleanCutouts,
} from './booleanCutoutEngine.js';
import { resolveUnitCncShapesForProduction } from './cncShapeBuilderEngine.js';
import { hasAnyCornerCurve } from './cornerCurveEngine.js';
import {
  buildInteriorExtraParts,
  normalizeEdgeBanding4,
} from './cabinetToolsEngine.js';
import {
  evaluatePartRouting,
  generateProductionRoute,
  getNextStation,
} from './workflowGenerator.js';

export const STATION_LABELS_FA = {
  SAW: 'برش',
  VENEER_PRESS: 'پرس روکش',
  EDGE: 'نوارلبه',
  CNC: 'CNC',
  SANDING: 'سنباده',
  GLUE: 'چسب وکیوم',
  VACUUM: 'وکیوم',
  PAINT: 'رنگ',
  GLASS: 'شیشه',
  ASSM: 'مونتاژ',
  QC_PACK: 'بسته‌بندی',
  CUT: 'برش',
  GROOVE: 'شیار',
  HINGE: 'گازور',
};

const PANEL_CATEGORY_LABELS_FA = {
  door: 'درب',
  back: 'پشتی',
  left_side: 'بدنه چپ',
  right_side: 'بدنه راست',
  top: 'سقف',
  bottom: 'کف',
  shelf: 'طبقه',
  partition: 'جداکننده',
  countertop: 'صفحه رویه',
  cnc_positive: 'حجم مثبت CNC',
  filler: 'فیلر / پایه',
  other: 'قطعه',
};

function formatEdgeSummaryFa(part) {
  if (part.skipPvc || part.role === 'back_panel') return 'بدون نوار';
  const e = part.edges;
  if (!e) return 'طبق استاندارد';
  if (Array.isArray(e)) {
    if (e.length === 0) return 'بدون نوار';
    return e.map((x) => `${x.side || ''}:${x.bandLabel || x.thickness || 'PVC'}`).join(' · ');
  }
  if (typeof e === 'object') {
    const eb = normalizeEdgeBanding4(e);
    const sides = [];
    if (eb.top > 0) sides.push(`بالا ${eb.top}mm`);
    if (eb.right > 0) sides.push(`راست ${eb.right}mm`);
    if (eb.bottom > 0) sides.push(`پایین ${eb.bottom}mm`);
    if (eb.left > 0) sides.push(`چپ ${eb.left}mm`);
    return sides.length > 0 ? sides.join(' · ') : 'بدون نوار';
  }
  return 'طبق استاندارد';
}

function resolvePartCategoryFa(part) {
  if (part.partType === 'cnc_positive_volume' || part.role === 'cnc_positive') return PANEL_CATEGORY_LABELS_FA.cnc_positive;
  if (part.partType?.startsWith?.('column_')) return PANEL_CATEGORY_LABELS_FA.filler;
  const target = classifyPartPanelTarget(part);
  if (target !== 'other' && PANEL_CATEGORY_LABELS_FA[target]) return PANEL_CATEGORY_LABELS_FA[target];
  if (part.role === 'filler') return PANEL_CATEGORY_LABELS_FA.filler;
  return PANEL_CATEGORY_LABELS_FA.other;
}

function splitCombinedGablesIfNeeded(parts, unit) {
  const po = unit?.panelOverrides || {};
  const hasGableOverride = Boolean(po.left_side || po.right_side);
  const hasLeftRightShape =
    Array.isArray(unit?.cncShapes) &&
    unit.cncShapes.some((s) => s?.targetFace === 'left_side' || s?.targetFace === 'right_side');
  const hasLeftRightCutout =
    Array.isArray(unit?.panelCutouts) &&
    unit.panelCutouts.some((c) => c?.targetPanel === 'left_side' || c?.targetPanel === 'right_side');

  if (!hasGableOverride && !hasLeftRightShape && !hasLeftRightCutout) {
    return parts;
  }

  const out = [];
  for (const p of parts) {
    const nameStr = String(p?.name || '');
    const cnt = Number(p?.count ?? p?.qty) || 1;
    const isCombinedGables =
      cnt === 2 &&
      (nameStr.includes('دیواره طرفین') ||
        nameStr.includes('دیواره قدی') ||
        nameStr.includes('بغل') ||
        (nameStr.includes('بدنه') && !nameStr.includes('چپ') && !nameStr.includes('راست')));
    if (isCombinedGables) {
      out.push({
        ...p,
        id: p.id ? `${p.id}_left` : undefined,
        name: 'بدنه چپ (Left Gable)',
        partType: 'left_side',
        count: 1,
        qty: 1,
      });
      out.push({
        ...p,
        id: p.id ? `${p.id}_right` : undefined,
        name: 'بدنه راست (Right Gable)',
        partType: 'right_side',
        count: 1,
        qty: 1,
      });
    } else {
      out.push(p);
    }
  }
  return out;
}

/**
 * Builds the complete, deterministic production package for a single unit.
 */
export function buildUnitProductionPackage(
  unit,
  {
    wallUnits = [],
    roomConfig = {},
    catalogs = {},
    hardwareScope = 'WORKSHOP',
    cncBoringEnabled = false,
    templateIdOverride = null,
  } = {},
) {
  if (!unit) {
    return {
      parts: [],
      hardwareList: [],
      accessoriesList: [],
      totals: { pieceCount: 0, areaM2: 0, pvcMeters: 0, byMaterial: {} },
      columnIntegration: null,
      negativeCutouts: [],
      positiveParts: [],
      templateId: null,
    };
  }

  const effectiveScope = String(unit.hardwareScope ?? hardwareScope ?? 'WORKSHOP').toUpperCase();
  const isHardwareNone = effectiveScope === 'NONE';
  const matById = new Map((catalogs?.materials || []).map((m) => [m.id, m]));

  if (unit.unitType === 'curved_island' || unit.curvedConfig) {
    const spec = buildCurvedIslandSpec(
      {
        ...unit.curvedConfig,
        length: unit.width || unit.curvedConfig?.length || 2200,
        depth: unit.depth || unit.curvedConfig?.depth || 950,
        height: unit.height || unit.curvedConfig?.height || 900,
        title: unit.title,
      },
      catalogs,
    );
    const cncShapeProd = resolveUnitCncShapesForProduction(unit);
    const rawParts = [
      ...(spec.parts || []),
      ...(cncShapeProd.positiveParts || []).map((ep) => ({
        ...ep,
        length: ep.h,
        width: ep.w,
        count: ep.qty || 1,
      })),
    ].map((p) => {
      const base = isHardwareNone ? { ...p, hardwareScope: 'NONE', omitAssembly: true } : { ...p };
      const evalRes = evaluatePartRouting(base);
      const codes = evalRes.canonicalStationCodes || [];
      return {
        ...base,
        canonicalStationCodes: codes,
        stationFlowLabels: codes.map((c) => STATION_LABELS_FA[c] || c),
        productionRoute: evalRes.route,
        nextStation: getNextStation(evalRes.route),
        _w: Math.round(Number(base.width ?? base.w) || 0),
        _h: Math.round(Number(base.length ?? base.height ?? base.h) || 0),
        _t: Math.round(Number(base.thickness) || 16),
        _qty: Number(base.count ?? base.qty) || 1,
        _categoryFa: resolvePartCategoryFa(base),
        _materialLabel: matById.get(base.materialId)?.label || base.material || base.materialId || 'ام‌دی‌اف',
        _edgeSummaryFa: formatEdgeSummaryFa(base),
        _cncSummaryList: evalRes.cncReasons || base.cncReasons || [],
      };
    });

    return {
      parts: rawParts,
      hardwareList: isHardwareNone ? [] : (spec.hardwareList || []),
      accessoriesList: spec.accessoriesList || [],
      totals: spec.totals || { pieceCount: rawParts.length, areaM2: 0 },
      columnIntegration: null,
      negativeCutouts: cncShapeProd.negativeCutouts || [],
      positiveParts: cncShapeProd.positiveParts || [],
      templateId: 'ut_curved_island',
      config: spec.config,
    };
  }

  const tplId = templateIdOverride || unit.templateId || UNIT_TYPE_TO_TEMPLATE[unit.unitType] || 'ut_base_standard';
  const built = buildUnitFromTemplate(
    tplId,
    {
      ...unit,
      plinthHeight: unit.plinthHeightMm ?? unit.plinthHeight ?? 100,
      backThickness: unit.backThicknessMm ?? unit.backThickness,
      backMaterialId: unit.backMaterialId ?? unit.panelOverrides?.back?.materialId,
      hardwareScope: effectiveScope,
      cncBoring: unit.cncBoring ?? cncBoringEnabled ?? false,
    },
    catalogs,
  );

  const unitsCtx = Array.isArray(wallUnits) && wallUnits.length > 0 ? wallUnits : [unit];
  const layout = computeKitchenLayout(unitsCtx, roomConfig);
  const placed =
    layout.floorPlacements.find((p) => p.id === unit.id) ||
    layout.wallPlacements.find((p) => p.id === unit.id) ||
    layout.islandPlacements.find((p) => p.id === unit.id);
  const uRect = placed
    ? unitPlanRect(placed, layout, unit.category === 'island' ? 'island' : unit.category === 'wall' ? 'wall' : 'floor')
    : null;
  const uBottom = unit.category === 'wall' ? wallMountBottomMm(unit, layout.room) : 0;

  const resolvedCutouts = resolveUnitBooleanCutouts({
    unit,
    unitPlanRect: uRect,
    unitElevationRange: { bottomMm: uBottom, topMm: uBottom + (Number(unit.height) || 850) },
    roomNegativeVolumes: layout.room.negativeVolumes || [],
  });
  const cncShapeProd = resolveUnitCncShapesForProduction(unit);
  const allCutouts = [...resolvedCutouts, ...(cncShapeProd.negativeCutouts || [])];
  const colIntegration = (layout.columnIntegrations || []).find((ci) => ci.unitId === unit.id) || null;

  const splitParts = splitCombinedGablesIfNeeded(built.parts || [], unit);
  let enrichedParts = attachCutoutsToParts(splitParts, allCutouts, colIntegration);

  const pOverrides = unit.panelOverrides || {};
  enrichedParts = enrichedParts.map((p) => {
    const target = classifyPartPanelTarget(p);
    const ov = pOverrides[target];
    let nextP = { ...p };
    if (target === 'back' && !String(nextP.name || '').includes('کف باکس کشو')) {
      if (!ov?.thicknessMm && Number(unit.backThicknessMm) >= 3) {
        nextP.thickness = Number(unit.backThicknessMm);
      }
      if (!ov?.materialId && unit.backMaterialId) {
        nextP.materialId = unit.backMaterialId;
        const bm = matById.get(unit.backMaterialId);
        if (bm?.label) nextP.material = bm.label;
      }
    }
    if (ov) {
      if (ov.thicknessMm) nextP.thickness = ov.thicknessMm;
      if (ov.materialId) {
        nextP.materialId = ov.materialId;
        const m = matById.get(ov.materialId);
        if (m?.label) nextP.material = m.label;
      }
      if (ov.widthMm) nextP.width = ov.widthMm;
      if (ov.heightMm) {
        nextP.length = ov.heightMm;
        nextP.height = ov.heightMm;
      }
      if (ov.edges) nextP.edges = ov.edges;
      if (ov.bevelDeg > 0 || ov.miter45) {
        nextP.hasMiter45 = true;
        nextP.bevelDeg = ov.bevelDeg || 45;
      }
    }
    if (target === 'door') {
      if (unit.edgeBanding) nextP.edges = unit.edgeBanding;
      if (hasAnyCornerCurve(unit.doorCorners)) nextP.corners = unit.doorCorners;
      if (unit.doorStyle) nextP.style = unit.doorStyle;
      if (unit.doorPattern) nextP.doorPattern = unit.doorPattern;
      if (unit.doorModelCode) nextP.doorModelCode = unit.doorModelCode;
      if (unit.ralCode) nextP.ralCode = unit.ralCode;
      if (unit.ralNameFa) nextP.ralNameFa = unit.ralNameFa;
      if (unit.colorAssignMode) nextP.colorAssignMode = unit.colorAssignMode;
      if (unit.grainDirection) nextP.grainDirection = unit.grainDirection;
      if (unit.handleStyle) nextP.handleType = unit.handleStyle;
      if (unit.hingeSide) nextP.hingeSide = unit.hingeSide;
    }
    if ((target === 'bottom' || target === 'top' || target === 'shelf') && unit.skewCut?.enabled) {
      nextP.contour = unit.skewCut.contour;
      nextP.isSkewCut = true;
    }
    if (Array.isArray(unit.cncHardwareOps) && unit.cncHardwareOps.length > 0) {
      const matchedOps = unit.cncHardwareOps.filter((op) => op.targetPanel === target);
      if (matchedOps.length > 0) {
        nextP.cncOps = [...(nextP.cncOps || []), ...matchedOps];
      }
    }
    return nextP;
  });

  const interiorExtra = buildInteriorExtraParts(unit, unit.thickness || 16);
  const extraParts = [
    ...(colIntegration?.extraParts || []),
    ...(interiorExtra.parts || []),
    ...(cncShapeProd.positiveParts || []),
  ].map((ep) => {
    const pr = generateProductionRoute(ep);
    return {
      ...ep,
      length: ep.h ?? ep.length,
      width: ep.w ?? ep.width,
      count: ep.qty || ep.count || 1,
      productionRoute: pr,
      nextStation: getNextStation(pr),
    };
  });

  const finalParts = [...enrichedParts, ...extraParts].map((p, idx) => {
    const evalRes = evaluatePartRouting(p);
    const codes = evalRes.canonicalStationCodes || [];
    const cncReasons = [...(evalRes.cncReasons || [])];
    if (Array.isArray(p.cutouts) && p.cutouts.length > 0) {
      p.cutouts.forEach((c) => {
        const lbl = c?.label ? `${c.label}${c.throughCut === false && c.pocketDepthMm ? ` (جیب ${c.pocketDepthMm}mm)` : ' (برش CNC)'}` : 'برش CNC';
        if (!cncReasons.includes(lbl)) cncReasons.push(lbl);
      });
    }
    if (p.bevelDeg > 0) {
      const bLbl = `پخ / فارسی‌بر ${p.bevelDeg}°`;
      if (!cncReasons.includes(bLbl)) cncReasons.push(bLbl);
    }
    if (p.partType === 'cnc_positive_volume') {
      const posLbl = `برجستگی CNC (${p.thickness}mm)`;
      if (!cncReasons.includes(posLbl)) cncReasons.push(posLbl);
    }

    return {
      ...p,
      hasCNC: evalRes.hasCNC,
      isCnc: evalRes.hasCNC,
      cncReasons,
      canonicalStationCodes: codes,
      stationFlowLabels: codes.map((c) => STATION_LABELS_FA[c] || c),
      productionRoute: evalRes.route,
      nextStation: getNextStation(evalRes.route),
      _idx: idx + 1,
      _w: Math.round(Number(p.width ?? p.w) || 0),
      _h: Math.round(Number(p.length ?? p.height ?? p.h) || 0),
      _t: Math.round(Number(p.thickness) || 16),
      _qty: Number(p.count ?? p.qty) || 1,
      _categoryFa: resolvePartCategoryFa(p),
      _materialLabel: matById.get(p.materialId)?.label || p.material || p.materialId || 'ام‌دی‌اف',
      _edgeSummaryFa: formatEdgeSummaryFa(p),
      _cncSummaryList: cncReasons,
    };
  });

  const finalHw = isHardwareNone ? [] : [...(built.hardwareList || []), ...(interiorExtra.hardware || [])];
  const pieceCount = finalParts.reduce((s, p) => s + p._qty, 0);
  const areaM2 = Number(
    finalParts.reduce((s, p) => s + ((p._w * p._h) / 1_000_000) * p._qty, 0).toFixed(2),
  );

  return {
    parts: finalParts,
    hardwareList: finalHw,
    accessoriesList: built.accessoriesList || [],
    totals: {
      ...(built.totals || {}),
      pieceCount,
      areaM2,
      cncCount: finalParts.filter((p) => p.hasCNC).length,
      positiveCount: (cncShapeProd.positiveParts || []).length,
      negativeCount: allCutouts.length,
    },
    columnIntegration: colIntegration,
    negativeCutouts: allCutouts,
    positiveParts: cncShapeProd.positiveParts || [],
    templateId: tplId,
    config: built.config,
  };
}
