import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { calculateCabinetParts } from '../utils/cutlistCalculator';
import { buildDefaultCatalogs } from '../utils/catalogDefaults';
import { applyTheme, DEFAULT_THEME } from '../utils/theme';
import { DOOR_PATTERNS, patternToPartFields, registerCustomPatterns } from '../utils/doorPatterns';
import { getPlusChoobDoorByCode } from '../utils/plusChoobCatalog.js';
import { findRalColor, isValidHex } from '../utils/ralColors.js';
import { buildUnitFromTemplate } from '../utils/unitTemplateEngine';
import { buildCurvedIslandSpec } from '../utils/curvedIslandEngine';
import { KITCHEN_SAMPLE_LAYOUTS, UNIT_TYPE_TO_TEMPLATE } from '../utils/unitPresets';
import { evaluatePartRouting, generateProductionRoute, getNextStation } from '../utils/workflowGenerator';
import {
  DEFAULT_ROOM_CONFIG,
  computeKitchenLayout,
  reconcileWallUnitsForShape,
} from '../utils/kitchenLayoutEngine';
import { computeUtilityLayoutPatch } from '../utils/utilityCollisionEngine.js';
import {
  COUNTERTOP_FRONT_OVERHANG_MM,
  WALL_BACK_INNER_Y_MM,
  WALL_THICKNESS_MM,
  fitWallInterval,
  solveCornerTriangle,
  wallSpanForSide,
} from '../utils/roomGeometry';
import {
  PROJECT_SCHEMA,
  applyProject,
  downloadProjectFile,
  readProjectFile,
} from '../utils/projectIo.js';
import { summarizeNestingResultForPersist } from '../utils/productionPackage.js';
import {
  applyPartEdit,
  applyJointBetweenParts,
  normalizeEdgesArray,
} from '../utils/partJointEngine';
import {
  DEFAULT_DESIGN_CATEGORIES,
  getCategoryReadyDesigns,
  resolveDesignCategoryId,
  clearCategoryReadyDesignsCache,
  summarizeDesignProduction,
} from '../utils/designCatalogEngine';
import {
  createCadId,
  cadEntityToKitchenUnit,
  cadEntitiesToCutParts,
  exportCadBlueprintDxf,
} from '../utils/cadDraftingEngine';
import {
  createDefaultStudioLayers,
  normalizeStudioLayers,
  studioLayersForStage,
  deriveLegacyParallaxLayers,
  syncStudioLayersFromLegacyParallax,
  VALID_STUDIO_LAYER_KEYS,
} from '../utils/studioLayers.js';
import {
  normalizeColumnConfig,
  buildStandaloneColumnCoverParts,
} from '../utils/columnIntegrationEngine.js';
import {
  normalizePanelCutout,
  normalizeNegativeVolume,
  buildHoodChimneyNegativeVolume,
} from '../utils/booleanCutoutEngine.js';
import { normalizeRectCorners } from '../utils/cornerCurveEngine.js';
import {
  normalizeCncGeometricShape,
  resolveUnitCncShapesForProduction,
} from '../utils/cncShapeBuilderEngine.js';
import { buildMultiAngleWallEntities } from '../utils/multiWallEngine.js';
import { buildUnitProductionPackage } from '../utils/unitProductionSsot.js';
import {
  createDefaultIranRules,
  normalizeDesignRules,
  extractUnitRulesPayload,
  applyUnitRulesPayload,
} from '../utils/iranDesignRulesEngine.js';
import {
  generateSmartApplianceLayout,
  divideEmptySpaceIntoUnits,
  mirrorUnitsOnWall,
  arrayCloneUnit,
  alignOrStepUnits,
  buildSmartCornerPatch,
  normalizePanelOverrides,
  computeSkewCabinetCut,
  buildDoorSwingPatch,
  cycleDoorSwing,
  normalizeInteriorConfig,
  computeLedGrooveMetrics,
  computeTrimAndMiterSpecs,
  normalizeEdgeBanding4,
  captureProjectDna,
  bulkReplaceProjectMaterial,
  buildCncHardwareDrillOps,
} from '../utils/cabinetToolsEngine.js';

export const STYLE_MULTIPLIERS = {
  flat: 1.0,
  shaker: 1.25,
  double_frame: 1.45,
  arch: 1.55,
  glass: 1.35,
  fluted: 1.50,
  // ضرایب طرح‌های ریجستری — به‌طور خودکار از doorPatterns خوانده می‌شود
  ...Object.fromEntries(
    Object.values(DOOR_PATTERNS).map((p) => [p.id, p.priceMultiplier])
  ),
};

export const MATERIAL_MULTIPLIERS = {
  solid: 1.0,
  beech: 1.15,
  oak: 1.30,
  walnut: 1.55,
};

const LUXURY_TEMPLATE_FALLBACK = {
  wall_twotier: 'ut_wall_twotier',
  wall_curved_corner: 'ut_wall_curved_corner',
  base_gola: 'ut_base_gola',
  wall_alu_glass: 'ut_wall_alu_glass',
};

const LUXURY_UNIT_DEFAULTS = {
  wall_twotier: {
    category: 'wall',
    title: 'هوایی دوطبقه پله‌ای + LED',
    frontType: 'door_double',
    width: 900,
    height: 950,
    depth: 560,
    upperTierDepth: 560,
    upperTierHeight: 400,
    lowerTierHeight: 550,
    hasUnderCabinetLed: true,
  },
  wall_curved_corner: {
    category: 'wall',
    title: 'هوایی کنج قوس‌دار + شلف نوری',
    frontType: 'door_single',
    width: 650,
    height: 1350,
    depth: 360,
    nicheHeight: 500,
    hasUnderCabinetLed: true,
    doorMaterialId: 'walnut_18',
    carcassMaterialId: 'walnut_18',
  },
  base_gola: {
    category: 'base',
    title: 'زمینی بدون دستگیره گولا L/C',
    frontType: 'drawers',
    width: 800,
    height: 850,
    depth: 560,
    golaProfile: 'L',
    drawerCount: 3,
    countertopMaterialId: 'marble_black',
    backsplashMaterialId: 'marble_black',
    doorMaterialId: 'walnut_18',
  },
  wall_alu_glass: {
    category: 'wall',
    title: 'ویترین فریم آلومینیوم شیشه دودی',
    frontType: 'glass',
    width: 800,
    height: 720,
    depth: 340,
    shelvesCount: 2,
    hasUnderCabinetLed: true,
    doorStyle: 'glass',
    doorMaterialId: 'glass_smoked',
    carcassMaterialId: 'walnut_18',
  },
};

export const DEFAULT_WALL_UNITS = KITCHEN_SAMPLE_LAYOUTS[0].units;

const ROOM_UTILITY_DEFAULTS = {
  water_pipe: { label: 'لوله آب', elevationMm: 550, sizeMm: 60, depthMm: 60, heightMm: 140 },
  gas_pipe: { label: 'لوله گاز', elevationMm: 900, sizeMm: 50, depthMm: 50, heightMm: 140 },
  outlet: { label: 'پریز برق', elevationMm: 1100, sizeMm: 85, depthMm: 40, heightMm: 85 },
  hood_vent: { label: 'دودکش هود', elevationMm: 2250, sizeMm: 160, depthMm: 80, heightMm: 160 },
  package: { label: 'پکیج دیواری', elevationMm: 1350, sizeMm: 440, depthMm: 300, heightMm: 740 },
  drain: { label: 'کفشور / فاضلاب', elevationMm: 0, sizeMm: 110, depthMm: 110, heightMm: 40 },
};

const VALID_UTILITY_WALL_SIDES = new Set(['back', 'left', 'right', 'floor']);
const BOX_UTILITY_KINDS = new Set(['package', 'outlet', 'hood_vent']);
const VALID_UTILITY_RUN_MODES = new Set([
  'point',
  'vertical_full',
  'vertical_segment',
  'horizontal_full',
  'horizontal_segment',
  'drawn_path',
  'drawn_path_3d',
]);
const VALID_UTILITY_COLLISION_POLICIES = new Set([
  'split_filler',
  'back_notch',
  'through_cabinet',
]);
const SUBKIND_UTILITY_PRESETS = {
  cold_water: { label: 'لوله آب سرد', diameterMm: 25 },
  hot_water: { label: 'لوله آب گرم', diameterMm: 25 },
  gas_pipe: { label: 'لوله گاز', diameterMm: 25 },
  gas_riser: { label: 'لوله گاز', diameterMm: 25 },
  drain_pipe: { label: 'لوله فاضلاب', diameterMm: 63 },
  package_boiler: {
    label: 'پکیج دیواری',
    widthMm: 420,
    heightMm: 720,
    depthFromWallMm: 320,
    elevationMm: 1350,
  },
};
const VALID_CANVAS_2D_VIEWS = new Set(['plan', 'elev_back', 'elev_left', 'elev_right']);
const VALID_UTILITY_DRAW_TOOLS = new Set([
  'gas_pipe',
  'cold_water',
  'hot_water',
  'drain',
  'package',
  'hood_vent',
  'outlet',
  'measure',
  'chain_measure',
  'negative_volume',
]);
const DEFAULT_PARALLAX_LAYERS = {
  walls: true,
  utilities: true,
  units: true,
  xrayUnits: false,
};
const VALID_PARALLAX_STAGES = new Set(['walls', 'utilities', 'units', 'all']);
const VALID_PARALLAX_LAYER_KEYS = new Set(['walls', 'utilities', 'units', 'xrayUnits']);

function round01(v) {
  return Math.round(Number(v) * 10) / 10;
}

function clampCanvas2dViewForShape(view, shape) {
  const valid = VALID_CANVAS_2D_VIEWS.has(view) ? view : 'plan';
  const effShape = shape || 'straight';
  if (valid === 'elev_left' && effShape === 'straight') return 'elev_back';
  if (valid === 'elev_right' && (effShape === 'straight' || effShape === 'l_shape')) return 'elev_back';
  return valid;
}

function normalizeRoomUtility(raw = {}, room = {}, fallbackIndex = 0) {
  const kind = Object.prototype.hasOwnProperty.call(ROOM_UTILITY_DEFAULTS, raw.kind)
    ? raw.kind
    : 'water_pipe';
  const defs = ROOM_UTILITY_DEFAULTS[kind];
  const isBox = BOX_UTILITY_KINDS.has(kind);
  const wallSide = VALID_UTILITY_WALL_SIDES.has(raw.wallSide) ? raw.wallSide : 'back';
  const isFloor = wallSide === 'floor';
  const ceiling = Math.max(600, Number(room?.ceilingHeightMm) || 2800);
  const span = isFloor ? 0 : wallSpanForSide(wallSide, { room });

  const subKind = raw.subKind ? String(raw.subKind) : '';
  const subPreset = subKind ? SUBKIND_UTILITY_PRESETS[subKind] || null : null;
  const runMode = VALID_UTILITY_RUN_MODES.has(raw.runMode)
    ? raw.runMode
    : subKind === 'gas_riser'
      ? 'vertical_full'
      : 'point';

  const rawOffset = Number.isFinite(Number(raw.offsetMm)) ? Number(raw.offsetMm) : 800 + fallbackIndex * 350;
  let offsetMm = isFloor ? 0 : Math.round(Math.max(0, Math.min(span, rawOffset)));

  const rawElevation = Number.isFinite(Number(raw.elevationMm))
    ? Number(raw.elevationMm)
    : Number.isFinite(Number(raw.offsetFromBottomMm))
      ? Number(raw.offsetFromBottomMm)
      : subPreset?.elevationMm !== undefined
        ? subPreset.elevationMm
        : defs.elevationMm;
  let elevationMm = Math.round(Math.max(0, Math.min(ceiling, rawElevation)));

  let widthMm;
  let diameterMm;
  if (isBox) {
    const rawBoxWidth =
      raw.widthMm !== undefined && raw.widthMm !== null && Number.isFinite(Number(raw.widthMm))
        ? Number(raw.widthMm)
        : raw.sizeMm !== undefined && raw.sizeMm !== null && Number.isFinite(Number(raw.sizeMm))
          ? Number(raw.sizeMm)
          : raw.diameterMm !== undefined && raw.diameterMm !== null && Number.isFinite(Number(raw.diameterMm))
            ? Number(raw.diameterMm)
            : subPreset?.widthMm !== undefined
              ? subPreset.widthMm
              : defs.sizeMm;
    widthMm = Math.max(10, Math.round(rawBoxWidth));
    diameterMm = widthMm;
  } else {
    const rawDiam =
      raw.diameterMm !== undefined && raw.diameterMm !== null && Number.isFinite(Number(raw.diameterMm))
        ? Number(raw.diameterMm)
        : raw.sizeMm !== undefined && raw.sizeMm !== null && Number.isFinite(Number(raw.sizeMm))
          ? Number(raw.sizeMm)
          : subPreset?.diameterMm !== undefined
            ? subPreset.diameterMm
            : defs.sizeMm;
    diameterMm = Math.max(1, rawDiam);
  }

  const rawDepth = Number.isFinite(Number(raw.depthFromWallMm))
    ? Number(raw.depthFromWallMm)
    : Number.isFinite(Number(raw.depthMm))
      ? Number(raw.depthMm)
      : subPreset?.depthFromWallMm !== undefined
        ? subPreset.depthFromWallMm
        : defs.depthMm;
  const depthFromWallMm = Math.max(1, rawDepth);

  let heightMm = Math.max(
    1,
    Number.isFinite(Number(raw.heightMm))
      ? Number(raw.heightMm)
      : subPreset?.heightMm !== undefined
        ? subPreset.heightMm
        : defs.heightMm,
  );

  const defaultClearance = kind === 'gas_pipe' ? 25 : 15;
  const clearanceMm = Math.max(
    0,
    Number.isFinite(Number(raw.clearanceMm)) ? Number(raw.clearanceMm) : defaultClearance,
  );

  const hasValve = Boolean(raw.hasValve);
  const valveElevationMm = Math.round(
    Math.max(
      0,
      Math.min(
        ceiling,
        Number.isFinite(Number(raw.valveElevationMm)) ? Number(raw.valveElevationMm) : 1050,
      ),
    ),
  );

  const collisionPolicy = VALID_UTILITY_COLLISION_POLICIES.has(raw.collisionPolicy)
    ? raw.collisionPolicy
    : kind === 'gas_pipe'
      ? 'split_filler'
      : 'back_notch';

  let endOffsetMm;
  if (!isFloor) {
    if (raw.endOffsetMm !== undefined && raw.endOffsetMm !== null && Number.isFinite(Number(raw.endOffsetMm))) {
      endOffsetMm = Math.round(Math.max(0, Math.min(span, Number(raw.endOffsetMm))));
    } else if (runMode === 'horizontal_full') {
      endOffsetMm = Math.round(span);
    } else if (runMode === 'horizontal_segment') {
      endOffsetMm = Math.round(Math.min(span, offsetMm + 600));
    }
  }

  let startElevationMm;
  if (
    raw.startElevationMm !== undefined &&
    raw.startElevationMm !== null &&
    Number.isFinite(Number(raw.startElevationMm))
  ) {
    startElevationMm = Math.round(Math.max(0, Math.min(ceiling, Number(raw.startElevationMm))));
  } else if (runMode === 'vertical_full') {
    startElevationMm = 0;
  } else if (runMode === 'vertical_segment') {
    startElevationMm = elevationMm;
  }

  let endElevationMm;
  if (
    raw.endElevationMm !== undefined &&
    raw.endElevationMm !== null &&
    Number.isFinite(Number(raw.endElevationMm))
  ) {
    endElevationMm = Math.round(Math.max(0, Math.min(ceiling, Number(raw.endElevationMm))));
  } else if (runMode === 'vertical_full') {
    endElevationMm = Math.round(ceiling);
  } else if (runMode === 'vertical_segment') {
    endElevationMm = Math.round(Math.min(ceiling, elevationMm + heightMm));
  }

  let planX = Number.isFinite(Number(raw.planX)) ? round01(Number(raw.planX)) : 0;
  let planY = Number.isFinite(Number(raw.planY)) ? round01(Number(raw.planY)) : 1250;

  let points;
  if (runMode === 'drawn_path' || runMode === 'drawn_path_3d') {
    const rawPts = Array.isArray(raw.points) ? raw.points : [];
    if (runMode === 'drawn_path_3d') {
      points = rawPts
        .filter((p) => p && typeof p === 'object')
        .map((p) => {
          const out = {};
          if (Number.isFinite(Number(p.planX ?? p.x))) out.planX = round01(Number(p.planX ?? p.x));
          if (Number.isFinite(Number(p.planY ?? p.y))) out.planY = round01(Number(p.planY ?? p.y));
          if (Number.isFinite(Number(p.offsetMm))) out.offsetMm = round01(Math.max(0, Math.min(span || 15000, Number(p.offsetMm))));
          out.elevationMm = round01(Math.max(0, Math.min(ceiling, Number(p.elevationMm ?? p.z ?? elevationMm) || 0)));
          out.depthFromWallMm = round01(Math.max(1, Number(p.depthFromWallMm ?? depthFromWallMm) || depthFromWallMm));
          return out;
        });
    } else if (isFloor) {
      points = rawPts
        .filter((p) => p && Number.isFinite(Number(p.planX ?? p.x)) && Number.isFinite(Number(p.planY ?? p.y)))
        .map((p) => ({
          planX: round01(Number(p.planX ?? p.x)),
          planY: round01(Number(p.planY ?? p.y)),
          ...(Number.isFinite(Number(p.elevationMm ?? p.z)) ? { elevationMm: round01(Math.max(0, Math.min(ceiling, Number(p.elevationMm ?? p.z)))) } : {}),
        }));
      if (points.length > 0) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const pt of points) {
          if (pt.planX < minX) minX = pt.planX;
          if (pt.planX > maxX) maxX = pt.planX;
          if (pt.planY < minY) minY = pt.planY;
          if (pt.planY > maxY) maxY = pt.planY;
        }
        planX = round01((minX + maxX) / 2);
        planY = round01((minY + maxY) / 2);
      }
    } else {
      points = rawPts
        .filter((p) => p && Number.isFinite(Number(p.offsetMm)) && Number.isFinite(Number(p.elevationMm)))
        .map((p) => ({
          offsetMm: round01(Math.max(0, Math.min(span, Number(p.offsetMm)))),
          elevationMm: round01(Math.max(0, Math.min(ceiling, Number(p.elevationMm)))),
          ...(p.depthFromWallMm !== undefined && p.depthFromWallMm !== null && Number.isFinite(Number(p.depthFromWallMm))
            ? { depthFromWallMm: round01(Math.max(1, Number(p.depthFromWallMm))) }
            : {}),
        }));
      if (points.length > 0) {
        let minOff = Infinity;
        let maxOff = -Infinity;
        let minElev = Infinity;
        let maxElev = -Infinity;
        for (const pt of points) {
          if (pt.offsetMm < minOff) minOff = pt.offsetMm;
          if (pt.offsetMm > maxOff) maxOff = pt.offsetMm;
          if (pt.elevationMm < minElev) minElev = pt.elevationMm;
          if (pt.elevationMm > maxElev) maxElev = pt.elevationMm;
        }
        offsetMm = minOff;
        endOffsetMm = maxOff;
        startElevationMm = minElev;
        endElevationMm = maxElev;
        elevationMm = minElev;
        heightMm = Math.max(1, round01(maxElev - minElev));
      }
    }
  }

  const defaultBaseLabel = subPreset?.label || defs.label;

  return {
    ...raw,
    id: raw.id || `rut_${Date.now()}_${fallbackIndex}_${Math.floor(Math.random() * 1000)}`,
    kind,
    ...(subKind ? { subKind } : {}),
    runMode,
    wallSide,
    offsetMm,
    ...(endOffsetMm !== undefined ? { endOffsetMm } : {}),
    ...(isFloor ? { planX, planY } : {}),
    ...(points !== undefined ? { points } : {}),
    elevationMm,
    ...(startElevationMm !== undefined ? { startElevationMm } : {}),
    ...(endElevationMm !== undefined ? { endElevationMm } : {}),
    ...(isBox ? { widthMm } : {}),
    diameterMm,
    sizeMm: isBox ? widthMm : diameterMm,
    depthFromWallMm,
    depthMm: depthFromWallMm,
    heightMm,
    clearanceMm,
    hasValve,
    valveElevationMm,
    collisionPolicy,
    label: raw.label || `${defaultBaseLabel} ${fallbackIndex + 1}`,
  };
}

function withRoomDefaults(room) {
  const merged = { ...DEFAULT_ROOM_CONFIG, ...(room || {}) };
  return {
    ...merged,
    openings: Array.isArray(merged.openings) ? merged.openings : [],
    columns: Array.isArray(merged.columns) ? merged.columns : [],
    utilities: Array.isArray(merged.utilities) ? merged.utilities : [],
    utilityDims: Array.isArray(merged.utilityDims) ? merged.utilityDims : [],
    negativeVolumes: Array.isArray(merged.negativeVolumes) ? merged.negativeVolumes : [],
    designRules: normalizeDesignRules(merged.designRules),
    chainRulerPoints: Array.isArray(merged.chainRulerPoints) ? merged.chainRulerPoints : [],
  };
}

const STUDIO_HISTORY_LIMIT = 40;
const STUDIO_HISTORY_COALESCE_MS = 400;
let historyNow = () => Date.now();
let lastHistoryCoalesceKey = null;
let lastHistoryCoalesceAt = 0;

export function setStudioHistoryNow(fn) {
  historyNow = typeof fn === 'function' ? fn : () => Date.now();
  lastHistoryCoalesceKey = null;
  lastHistoryCoalesceAt = 0;
}

function resetStudioHistoryCoalesce() {
  lastHistoryCoalesceKey = null;
  lastHistoryCoalesceAt = 0;
}

function shouldRecordHistory(arg) {
  if (typeof arg === 'boolean') return arg;
  if (arg && typeof arg === 'object' && 'recordHistory' in arg) {
    return arg.recordHistory !== false;
  }
  return true;
}

function cloneStudioSnapshot(state) {
  const raw = {
    roomConfig: state.roomConfig || DEFAULT_ROOM_CONFIG,
    wallUnits: state.wallUnits || [],
    cadEntities: state.cadEntities || [],
  };
  try {
    if (typeof structuredClone === 'function') {
      return structuredClone(raw);
    }
  } catch {
    // fallback below
  }
  return JSON.parse(JSON.stringify(raw));
}

function studioHistoryPatch(state, coalesceKey = null, recordHistory = true) {
  if (!recordHistory) return {};
  const now = historyNow();
  const past = state.studioHistoryPast || [];
  const withinWindow =
    Boolean(coalesceKey) &&
    lastHistoryCoalesceKey === coalesceKey &&
    past.length > 0 &&
    now - lastHistoryCoalesceAt >= 0 &&
    now - lastHistoryCoalesceAt <= STUDIO_HISTORY_COALESCE_MS;

  if (withinWindow) {
    lastHistoryCoalesceAt = now;
    return { studioHistoryFuture: [] };
  }

  lastHistoryCoalesceKey = coalesceKey;
  lastHistoryCoalesceAt = now;
  return {
    studioHistoryPast: [...past.slice(-(STUDIO_HISTORY_LIMIT - 1)), cloneStudioSnapshot(state)],
    studioHistoryFuture: [],
  };
}

export function isEmbeddedKardoWizardMode() {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.location?.search === 'string' &&
      new URLSearchParams(window.location.search).get('embed') === 'kardo-wizard'
    );
  } catch {
    return false;
  }
}

export function resolveEdgeBandRatePerMeter(unitSpec, catalogs, fallbackRate = 18000) {
  const bands = Array.isArray(catalogs?.bands) ? catalogs.bands : [];
  const targetId = unitSpec?.bandId || unitSpec?.edgeBandId || null;
  const targetLabel = unitSpec?.bandLabel || unitSpec?.edgeBandLabel || null;

  if (targetId && bands.length) {
    const matched = bands.find((b) => b?.id === targetId || b?.code === targetId);
    if (matched && Number.isFinite(Number(matched.pricePerMeter))) {
      return Number(matched.pricePerMeter);
    }
  }
  if (targetLabel && bands.length) {
    const clean = String(targetLabel).trim();
    const matched = bands.find(
      (b) => String(b?.label || '').trim() === clean || String(b?.code || '').trim() === clean,
    );
    if (matched && Number.isFinite(Number(matched.pricePerMeter))) {
      return Number(matched.pricePerMeter);
    }
  }
  if (bands.length) {
    return bands.reduce((a, b) => a + (Number(b?.pricePerMeter) || 0), 0) / bands.length;
  }
  return Number(fallbackRate) || 18000;
}

const embeddedStoreMemory = new Map();
let storageQuotaWarned = false;
const safeZustandStorage = {
  getItem: (name) => {
    if (isEmbeddedKardoWizardMode()) {
      return embeddedStoreMemory.has(name) ? embeddedStoreMemory.get(name) : null;
    }
    try {
      return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(name)
        : null;
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    if (isEmbeddedKardoWizardMode()) {
      embeddedStoreMemory.set(name, String(value));
      return;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(name, value);
      }
    } catch (err) {
      if (!storageQuotaWarned) {
        storageQuotaWarned = true;
        console.warn(
          '[useDoorStore] localStorage write failed (storage quota exceeded or unavailable):',
          err?.name || err?.message || err,
        );
      }
    }
  },
  removeItem: (name) => {
    if (isEmbeddedKardoWizardMode()) {
      embeddedStoreMemory.delete(name);
      return;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(name);
      }
    } catch {
      // ignore storage errors
    }
  },
};

function recalcOrderItemFromParts(item, parts = [], state = {}) {
  const qty = Math.max(1, Number(item.quantity) || 1);
  const matById = new Map((state.catalogs?.materials || []).map((m) => [m.id, m]));
  const basePrice = Number(state.basePricePerSqm) || 3800000;
  const pvcRate1 = Number(state.pvcRate1mm) || 16000;
  const pvcRate2 = Number(state.pvcRate2mm) || 28000;

  let areaPerUnit = 0;
  let matCost = 0;
  let pvc1PerUnit = 0;
  let pvc2PerUnit = 0;
  const stationMap = new Map();

  (parts || []).forEach((p) => {
    const cnt = Math.max(1, Number(p.count) || 1);
    const L = Math.max(0, Number(p.length ?? p.height) || 0);
    const W = Math.max(0, Number(p.width) || 0);
    const a = (L * W * cnt) / 1_000_000;
    areaPerUnit += a;
    const mat = matById.get(p.materialId);
    matCost += a * (mat?.pricePerSqm || basePrice);

    const normalizedEdges = normalizeEdgesArray(p.edges);
    normalizedEdges.forEach((e) => {
      const side = String(e.side || '').toUpperCase();
      const edgeLenM = ((side === 'L' || side === 'R' ? L : W) * cnt) / 1000;
      const is2mm =
        Number(e.thickness) >= 2 ||
        String(e.bandLabel || '').includes('۲') ||
        String(e.bandLabel || '').includes('2');
      if (is2mm) pvc2PerUnit += edgeLenM;
      else pvc1PerUnit += edgeLenM;
    });

    (p.productionRoute || []).forEach((st) => {
      if (st?.active !== false && st?.id) {
        stationMap.set(st.id, {
          id: st.id,
          code: st.code,
          title: st.title,
          partsCount: (stationMap.get(st.id)?.partsCount || 0) + cnt,
        });
      }
    });
  });

  const hardwareCost = (item.hardwareList || []).reduce(
    (sum, h) => sum + (Number(h.qty) || 0) * (Number(h.price) || 0),
    0,
  );
  const bandCost = pvc1PerUnit * pvcRate1 + pvc2PerUnit * pvcRate2;
  const unitPrice = Math.round(matCost + bandCost + hardwareCost);

  return {
    ...item,
    parts,
    totalArea: Number((areaPerUnit * qty).toFixed(3)),
    totalPvc1mm: Number((pvc1PerUnit * qty).toFixed(2)),
    totalPvc2mm: Number((pvc2PerUnit * qty).toFixed(2)),
    productionSummary: [...stationMap.values()],
    unitPrice,
    totalPrice: unitPrice * qty,
  };
}

export const useDoorStore = create(
  persist(
    (set, get) => ({
      // حالت اصلی برنامه و تب فعال
      mode: 'cabinet', // 'door' | 'cabinet'
      activeTab: 'wall_layout', // 'wall_layout' | 'designer' | 'nesting' | 'quick_entry' | 'tariffs'

      // سیستم چیدمان سه‌بعدی ردیف دیوار آشپزخانه (Kitchen Wall Layout 3D)
      wallUnits: DEFAULT_WALL_UNITS,
      selectedWallUnitId: DEFAULT_WALL_UNITS[1]?.id || DEFAULT_WALL_UNITS[0]?.id || null,
      wallOpenAngle: 0,
      roomConfig: withRoomDefaults(DEFAULT_ROOM_CONFIG),
      studioHistoryPast: [],
      studioHistoryFuture: [],
      recordStudioSnapshot: () =>
        set((state) => studioHistoryPatch(state, null, true)),
      undoStudio: () => {
        resetStudioHistoryCoalesce();
        set((state) => {
          const past = state.studioHistoryPast || [];
          if (past.length === 0) return state;
          const prev = past[past.length - 1];
          const currentSnap = cloneStudioSnapshot(state);
          return {
            studioHistoryPast: past.slice(0, -1),
            studioHistoryFuture: [currentSnap, ...(state.studioHistoryFuture || []).slice(0, STUDIO_HISTORY_LIMIT - 1)],
            roomConfig: prev.roomConfig,
            wallUnits: prev.wallUnits,
            cadEntities: prev.cadEntities,
          };
        });
      },
      redoStudio: () => {
        resetStudioHistoryCoalesce();
        set((state) => {
          const future = state.studioHistoryFuture || [];
          if (future.length === 0) return state;
          const next = future[0];
          const currentSnap = cloneStudioSnapshot(state);
          return {
            studioHistoryPast: [...(state.studioHistoryPast || []).slice(-(STUDIO_HISTORY_LIMIT - 1)), currentSnap],
            studioHistoryFuture: future.slice(1),
            roomConfig: next.roomConfig,
            wallUnits: next.wallUnits,
            cadEntities: next.cadEntities,
          };
        });
      },
      setRoomConfig: (patch, opts) =>
        set((state) => {
          const nextRoom = withRoomDefaults({ ...state.roomConfig, ...patch });
          return {
            ...studioHistoryPatch(state, 'setRoomConfig', shouldRecordHistory(opts)),
            roomConfig: nextRoom,
            canvas2dView: clampCanvas2dViewForShape(state.canvas2dView, nextRoom.shape),
          };
        }),
      updateRoomConfig: (patch, opts) => get().setRoomConfig(patch, opts),
      changeRoomShape: (targetShape, strategy = 'move_back', opts) =>
        set((state) => {
          const shape =
            targetShape === 'u_shape'
              ? 'u_shape'
              : targetShape === 'l_shape'
                ? 'l_shape'
                : 'straight';
          const currentUnits = state.wallUnits || [];
          const nextUnits = reconcileWallUnitsForShape(currentUnits, shape, strategy);
          const nextUnitIds = new Set(nextUnits.map((u) => u.id));
          const removedUnits = currentUnits.filter((u) => u && !nextUnitIds.has(u.id));
          const removedIds = new Set(removedUnits.map((u) => u.id));
          const removedLinkedOrderIds = new Set(
            removedUnits.map((u) => u.linkedOrderId).filter(Boolean),
          );
          const nextOrders =
            removedIds.size > 0
              ? (state.orderList || []).filter(
                  (o) =>
                    !removedLinkedOrderIds.has(o.id) &&
                    !removedIds.has(o.recipeConfig?.id),
                )
              : state.orderList;
          const nextSelected =
            state.selectedWallUnitId && removedIds.has(state.selectedWallUnitId)
              ? (nextUnits[0]?.id || null)
              : state.selectedWallUnitId;
          const nextRoomPatch = { shape };
          if (shape !== 'straight' && !(Number(state.roomConfig?.leftWallMm) > 0)) {
            nextRoomPatch.leftWallMm = DEFAULT_ROOM_CONFIG.leftWallMm;
          }
          if (shape === 'u_shape' && !(Number(state.roomConfig?.rightWallMm) > 0)) {
            nextRoomPatch.rightWallMm = DEFAULT_ROOM_CONFIG.rightWallMm;
          }
          const nextRoom = withRoomDefaults({ ...state.roomConfig, ...nextRoomPatch });
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: nextRoom,
            wallUnits: nextUnits,
            orderList: nextOrders,
            selectedWallUnitId: nextSelected,
            canvas2dView: clampCanvas2dViewForShape(state.canvas2dView, nextRoom.shape),
          };
        }),
      addRoomOpening: (kind = 'window', wallSideOrOpts = 'back', maybeOpts) => {
        const wallSide = typeof wallSideOrOpts === 'string' ? wallSideOrOpts : 'back';
        const opts = typeof wallSideOrOpts === 'object' && wallSideOrOpts !== null ? wallSideOrOpts : maybeOpts;
        set((state) => {
          const isDoor = kind === 'door';
          const count = (state.roomConfig?.openings || []).length;
          const room = { ...DEFAULT_ROOM_CONFIG, ...(state.roomConfig || {}) };
          const span = wallSpanForSide(wallSide, { room });
          const rawWidth = isDoor ? 900 : 1200;
          const rawOffset = 1400 + count * 300;
          const [fittedOffset, fittedWidth] = fitWallInterval(rawOffset, rawWidth, span);
          const opening = {
            id: `op_${Date.now()}_${count}`,
            kind,
            wallSide,
            offsetMm: Math.round(fittedOffset),
            widthMm: Math.round(fittedWidth),
            heightMm: isDoor ? 2100 : 1100,
            sillMm: isDoor ? 0 : 1100,
          };
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...state.roomConfig,
              openings: [...(state.roomConfig?.openings || []), opening],
            },
          };
        });
      },
      updateRoomOpening: (id, patch, opts) =>
        set((state) => ({
          ...studioHistoryPatch(state, `updateRoomOpening:${id}`, shouldRecordHistory(opts)),
          roomConfig: {
            ...state.roomConfig,
            openings: (state.roomConfig?.openings || []).map((o) => (o.id === id ? { ...o, ...patch } : o)),
          },
        })),
      removeRoomOpening: (id, opts) =>
        set((state) => {
          const openings = state.roomConfig?.openings || [];
          if (!openings.some((o) => o.id === id)) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...state.roomConfig,
              openings: openings.filter((o) => o.id !== id),
            },
          };
        }),
      addRoomColumn: (wallSideOrOpts = 'back', maybeOpts) => {
        const isObjFirst = typeof wallSideOrOpts === 'object' && wallSideOrOpts !== null;
        const wallSide = isObjFirst ? (wallSideOrOpts.wallSide || 'back') : (typeof wallSideOrOpts === 'string' ? wallSideOrOpts : 'back');
        const cfg = isObjFirst ? wallSideOrOpts : (typeof maybeOpts === 'object' && maybeOpts !== null ? maybeOpts : {});
        const opts = isObjFirst ? maybeOpts : cfg;
        set((state) => {
          const count = (state.roomConfig?.columns || []).length;
          const room = { ...DEFAULT_ROOM_CONFIG, ...(state.roomConfig || {}) };
          let column;
          if (wallSide === 'floor') {
            column = normalizeColumnConfig(
              {
                id: `col_${Date.now()}_${count}`,
                wallSide: 'floor',
                planX: cfg.planX ?? (count % 2 === 0 ? 0 : 450),
                planY: cfg.planY ?? 1250,
                widthMm: cfg.widthMm ?? 350,
                depthMm: cfg.depthMm ?? 350,
                heightMm: cfg.heightMm ?? (state.roomConfig?.ceilingHeightMm || 2800),
                label: cfg.label || `ستون آزاد ${count + 1}`,
                integrationMode: cfg.integrationMode || 'notch_wrap',
                clearanceMm: cfg.clearanceMm ?? 10,
                shallowShelvesCount: cfg.shallowShelvesCount ?? 2,
                overhangLeftMm: cfg.overhangLeftMm ?? 0,
                overhangRightMm: cfg.overhangRightMm ?? 0,
                overhangTopMm: cfg.overhangTopMm ?? 0,
                overhangBottomMm: cfg.overhangBottomMm ?? 0,
              },
              state.roomConfig?.ceilingHeightMm || 2800,
            );
          } else {
            const span = wallSpanForSide(wallSide, { room });
            const rawWidth = Number(cfg.widthMm) || 350;
            const rawOffset = Number.isFinite(Number(cfg.offsetMm)) ? Number(cfg.offsetMm) : 1000 + count * 350;
            const [fittedOffset, fittedWidth] = fitWallInterval(rawOffset, rawWidth, span);
            column = normalizeColumnConfig(
              {
                id: `col_${Date.now()}_${count}`,
                wallSide,
                offsetMm: Math.round(fittedOffset),
                widthMm: Math.round(fittedWidth),
                depthMm: cfg.depthMm ?? 350,
                heightMm: cfg.heightMm ?? (state.roomConfig?.ceilingHeightMm || 2800),
                label: cfg.label || `ستون ${count + 1}`,
                integrationMode: cfg.integrationMode || 'notch_wrap',
                clearanceMm: cfg.clearanceMm ?? 10,
                shallowShelvesCount: cfg.shallowShelvesCount ?? 2,
                overhangLeftMm: cfg.overhangLeftMm ?? 0,
                overhangRightMm: cfg.overhangRightMm ?? 0,
                overhangTopMm: cfg.overhangTopMm ?? 0,
                overhangBottomMm: cfg.overhangBottomMm ?? 0,
              },
              state.roomConfig?.ceilingHeightMm || 2800,
            );
          }
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...state.roomConfig,
              columns: [...(state.roomConfig?.columns || []), column],
            },
          };
        });
      },
      updateRoomColumn: (id, patch, opts) =>
        set((state) => ({
          ...studioHistoryPatch(state, `updateRoomColumn:${id}`, shouldRecordHistory(opts)),
          roomConfig: {
            ...state.roomConfig,
            columns: (state.roomConfig?.columns || []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
          },
        })),
      removeRoomColumn: (id, opts) =>
        set((state) => {
          const columns = state.roomConfig?.columns || [];
          if (!columns.some((c) => c.id === id)) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...state.roomConfig,
              columns: columns.filter((c) => c.id !== id),
            },
          };
        }),
      addRoomUtility: (kindOrOpts = 'water_pipe', maybeOpts, opts) => {
        const isObjFirst = typeof kindOrOpts === 'object' && kindOrOpts !== null;
        const cfg = isObjFirst
          ? kindOrOpts
          : (typeof maybeOpts === 'object' && maybeOpts !== null ? maybeOpts : {});
        const rawKind = isObjFirst ? (cfg.kind || 'water_pipe') : (kindOrOpts || cfg.kind || 'water_pipe');
        const historyOpts = isObjFirst
          ? (maybeOpts !== undefined ? maybeOpts : cfg)
          : (opts !== undefined ? opts : maybeOpts);
        const record = shouldRecordHistory(historyOpts);

        let created = null;
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          const list = room.utilities;
          created = normalizeRoomUtility({ ...cfg, kind: rawKind }, room, list.length);

          return {
            ...studioHistoryPatch(state, null, record),
            roomConfig: {
              ...room,
              utilities: [...list, created],
            },
          };
        });
        return created;
      },
      addIslandUtility: (opts = {}) => {
        const s = get();
        const island = (s.wallUnits || []).find((u) => u.category === 'island');
        const planX = Number.isFinite(Number(opts.planX))
          ? Number(opts.planX)
          : (island?.planX ?? island?.centerMm ?? 0);
        const planY = Number.isFinite(Number(opts.planY))
          ? Number(opts.planY)
          : (island?.planY ?? 1250);
        const kind = Object.prototype.hasOwnProperty.call(ROOM_UTILITY_DEFAULTS, opts.kind)
          ? opts.kind
          : 'water_pipe';
        const subKind = opts.subKind || (kind === 'water_pipe' ? 'cold_water' : '');
        const elevationMm = Math.max(50, Math.min(2400, Math.round(Number(opts.elevationMm ?? 750) || 750)));
        const isBox = BOX_UTILITY_KINDS.has(kind);
        const defaultLabels = {
          cold_water: 'آب سرد داخل جزیره',
          hot_water: 'آب گرم داخل جزیره',
          drain: 'فاضلاب داخل جزیره',
          gas_pipe: 'لوله گاز داخل جزیره',
          outlet: 'پریز برق داخل جزیره',
        };
        const label = opts.label || defaultLabels[subKind || kind] || 'تأسیسات داخل جزیره';
        const payload = isBox
          ? {
              kind,
              ...(subKind ? { subKind } : {}),
              label,
              wallSide: 'floor',
              runMode: 'point',
              isIslandUtility: true,
              planX,
              planY,
              elevationMm,
              widthMm: Number(opts.widthMm) || 90,
              heightMm: Number(opts.heightMm) || 90,
              depthFromWallMm: Number(opts.depthFromWallMm) || 45,
            }
          : {
              kind,
              ...(subKind ? { subKind } : {}),
              label,
              wallSide: 'floor',
              runMode: 'drawn_path_3d',
              isIslandUtility: true,
              planX,
              planY,
              elevationMm,
              diameterMm: Number(opts.diameterMm) || (kind === 'drain' ? 50 : 25),
              points: [
                { planX, planY, elevationMm: 0 },
                { planX, planY, elevationMm },
              ],
            };
        return s.addRoomUtility(payload, opts);
      },
      updateRoomUtility: (id, patch, opts) => {
        if (!id || !patch || typeof patch !== 'object') return;
        const record = shouldRecordHistory(opts);
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          const list = room.utilities;
          if (!list.some((u) => u.id === id)) return state;
          const nextUtilities = list.map((u, idx) => {
            if (u.id !== id) return u;
            const merged = { ...u, ...patch };
            const isBox = BOX_UTILITY_KINDS.has(merged.kind);
            if (isBox) {
              if (Object.prototype.hasOwnProperty.call(patch, 'widthMm')) {
                merged.sizeMm = patch.widthMm;
                merged.diameterMm = patch.widthMm;
              } else if (Object.prototype.hasOwnProperty.call(patch, 'sizeMm') && !Object.prototype.hasOwnProperty.call(patch, 'widthMm')) {
                merged.widthMm = patch.sizeMm;
                merged.diameterMm = patch.sizeMm;
              } else if (Object.prototype.hasOwnProperty.call(patch, 'diameterMm') && !Object.prototype.hasOwnProperty.call(patch, 'widthMm')) {
                merged.widthMm = patch.diameterMm;
                merged.sizeMm = patch.diameterMm;
              }
            } else if (Object.prototype.hasOwnProperty.call(patch, 'diameterMm') && !Object.prototype.hasOwnProperty.call(patch, 'sizeMm')) {
              merged.sizeMm = patch.diameterMm;
            } else if (Object.prototype.hasOwnProperty.call(patch, 'sizeMm') && !Object.prototype.hasOwnProperty.call(patch, 'diameterMm')) {
              merged.diameterMm = patch.sizeMm;
            }
            if (Object.prototype.hasOwnProperty.call(patch, 'depthFromWallMm') && !Object.prototype.hasOwnProperty.call(patch, 'depthMm')) {
              merged.depthMm = patch.depthFromWallMm;
            } else if (Object.prototype.hasOwnProperty.call(patch, 'depthMm') && !Object.prototype.hasOwnProperty.call(patch, 'depthFromWallMm')) {
              merged.depthFromWallMm = patch.depthMm;
            }
            if (
              merged.isIslandUtility &&
              merged.runMode === 'drawn_path_3d' &&
              (Object.prototype.hasOwnProperty.call(patch, 'planX') ||
                Object.prototype.hasOwnProperty.call(patch, 'planY') ||
                Object.prototype.hasOwnProperty.call(patch, 'elevationMm'))
            ) {
              const px = Number(merged.planX) || 0;
              const py = Number(merged.planY) || 1250;
              const ez = Math.max(50, Math.min(2400, Number(merged.elevationMm) || 750));
              merged.points = [
                { planX: px, planY: py, elevationMm: 0 },
                { planX: px, planY: py, elevationMm: ez },
              ];
            }
            return normalizeRoomUtility(merged, room, idx);
          });
          return {
            ...studioHistoryPatch(state, `updateRoomUtility:${id}`, record),
            roomConfig: {
              ...room,
              utilities: nextUtilities,
            },
          };
        });
      },
      removeRoomUtility: (id, opts) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          const list = room.utilities;
          if (!list.some((u) => u.id === id)) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...room,
              utilities: list.filter((u) => u.id !== id),
            },
          };
        }),
      addUtilityDim: (dim = {}, opts) => {
        const record = shouldRecordHistory(opts);
        const id = dim.id || `udim_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const view = VALID_CANVAS_2D_VIEWS.has(dim.view) ? dim.view : 'plan';
        const x1 = Number.isFinite(Number(dim.x1)) ? round01(Number(dim.x1)) : 0;
        const y1 = Number.isFinite(Number(dim.y1)) ? round01(Number(dim.y1)) : 0;
        const x2 = Number.isFinite(Number(dim.x2)) ? round01(Number(dim.x2)) : 0;
        const y2 = Number.isFinite(Number(dim.y2)) ? round01(Number(dim.y2)) : 0;
        const offset = Number.isFinite(Number(dim.offset)) ? Number(dim.offset) : 220;
        const entry = {
          id,
          view,
          x1,
          y1,
          x2,
          y2,
          offset,
          ...(dim.label !== undefined && dim.label !== null && String(dim.label) !== ''
            ? { label: String(dim.label) }
            : {}),
        };
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return {
            ...studioHistoryPatch(state, null, record),
            roomConfig: {
              ...room,
              utilityDims: [...room.utilityDims, entry],
            },
          };
        });
        return id;
      },
      removeUtilityDim: (id, opts) =>
        set((state) => {
          if (!id) return state;
          const room = withRoomDefaults(state.roomConfig);
          if (!room.utilityDims.some((d) => d.id === id)) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...room,
              utilityDims: room.utilityDims.filter((d) => d.id !== id),
            },
          };
        }),
      clearUtilityDims: (view = null, opts) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          if (room.utilityDims.length === 0) return state;
          const nextDims = view ? room.utilityDims.filter((d) => d.view !== view) : [];
          if (nextDims.length === room.utilityDims.length) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...room,
              utilityDims: nextDims,
            },
          };
        }),
      canvas2dView: 'plan',
      activeUtilityDrawTool: null,
      setCanvas2dView: (view) =>
        set((state) => ({
          canvas2dView: clampCanvas2dViewForShape(view, state.roomConfig?.shape),
        })),
      setActiveUtilityDrawTool: (tool) =>
        set((state) => {
          if (tool === null || tool === undefined || tool === '') {
            return { activeUtilityDrawTool: null };
          }
          if (!VALID_UTILITY_DRAW_TOOLS.has(tool)) return state;
          return {
            activeUtilityDrawTool: tool,
            parallaxLayers: {
              ...DEFAULT_PARALLAX_LAYERS,
              ...(state.parallaxLayers || {}),
              utilities: true,
            },
          };
        }),
      parallaxStage: 'all',
      parallaxLayers: { ...DEFAULT_PARALLAX_LAYERS },
      studioLayers: createDefaultStudioLayers(),
      setParallaxStage: (stage) => {
        const nextStage = VALID_PARALLAX_STAGES.has(stage) ? stage : 'all';
        const nextLayers =
          nextStage === 'walls'
            ? { walls: true, utilities: false, units: false, xrayUnits: false }
            : nextStage === 'utilities'
              ? { walls: true, utilities: true, units: true, xrayUnits: true }
              : { walls: true, utilities: true, units: true, xrayUnits: false };
        set((state) => ({
          parallaxStage: nextStage,
          parallaxLayers: nextLayers,
          studioLayers: studioLayersForStage(nextStage, state.studioLayers),
        }));
      },
      toggleParallaxLayer: (key) => {
        if (!VALID_PARALLAX_LAYER_KEYS.has(key)) return;
        set((state) => {
          const nextParallax = {
            ...DEFAULT_PARALLAX_LAYERS,
            ...(state.parallaxLayers || {}),
            [key]: !(state.parallaxLayers?.[key] ?? DEFAULT_PARALLAX_LAYERS[key]),
          };
          return {
            parallaxLayers: nextParallax,
            studioLayers: syncStudioLayersFromLegacyParallax(nextParallax, state.studioLayers),
          };
        });
      },
      toggleStudioLayerVisible: (layerKey) => {
        if (!VALID_STUDIO_LAYER_KEYS.has(layerKey)) return;
        set((state) => {
          const cur = normalizeStudioLayers(state.studioLayers);
          const nextStudio = {
            ...cur,
            [layerKey]: { ...cur[layerKey], visible: !cur[layerKey].visible },
          };
          return {
            studioLayers: nextStudio,
            parallaxLayers: deriveLegacyParallaxLayers(nextStudio, state.parallaxLayers),
          };
        });
      },
      toggleStudioLayerLocked: (layerKey) => {
        if (!VALID_STUDIO_LAYER_KEYS.has(layerKey)) return;
        set((state) => {
          const cur = normalizeStudioLayers(state.studioLayers);
          return {
            studioLayers: {
              ...cur,
              [layerKey]: { ...cur[layerKey], locked: !cur[layerKey].locked },
            },
          };
        });
      },
      setStudioLayerState: (layerKey, patch = {}) => {
        if (!VALID_STUDIO_LAYER_KEYS.has(layerKey)) return;
        set((state) => {
          const cur = normalizeStudioLayers(state.studioLayers);
          const nextStudio = {
            ...cur,
            [layerKey]: {
              visible: patch.visible !== undefined ? Boolean(patch.visible) : cur[layerKey].visible,
              locked: patch.locked !== undefined ? Boolean(patch.locked) : cur[layerKey].locked,
            },
          };
          return {
            studioLayers: nextStudio,
            parallaxLayers: deriveLegacyParallaxLayers(nextStudio, state.parallaxLayers),
          };
        });
      },
      // ── حجم منفی فضایی (Boolean Negative Volumes) ──
      addNegativeVolume: (cfg = {}, opts) => {
        let created = null;
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          created = normalizeNegativeVolume(cfg);
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: { ...room, negativeVolumes: [...room.negativeVolumes, created] },
          };
        });
        return created;
      },
      updateNegativeVolume: (id, patch = {}, opts) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          if (!room.negativeVolumes.some((v) => v.id === id)) return state;
          return {
            ...studioHistoryPatch(state, `updateNegativeVolume:${id}`, shouldRecordHistory(opts)),
            roomConfig: {
              ...room,
              negativeVolumes: room.negativeVolumes.map((v) =>
                v.id === id ? normalizeNegativeVolume({ ...v, ...patch, id }) : v,
              ),
            },
          };
        }),
      removeNegativeVolume: (id, opts) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          if (!room.negativeVolumes.some((v) => v.id === id)) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            roomConfig: {
              ...room,
              negativeVolumes: room.negativeVolumes.filter((v) => v.id !== id),
            },
          };
        }),
      // ── سوراخ‌کاری روی تک‌تک ورق‌های یونیت و دودکش هود ──
      addUnitPanelCutout: (unitId, cutoutCfg = {}, opts) => {
        if (!unitId) return null;
        const created = normalizePanelCutout(cutoutCfg);
        set((state) => ({
          ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId ? { ...u, panelCutouts: [...(u.panelCutouts || []), created] } : u,
          ),
        }));
        return created;
      },
      updateUnitPanelCutout: (unitId, cutoutId, patch = {}, opts) =>
        set((state) => ({
          ...studioHistoryPatch(state, `cutout:${unitId}:${cutoutId}`, shouldRecordHistory(opts)),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId
              ? {
                  ...u,
                  panelCutouts: (u.panelCutouts || []).map((c) =>
                    c.id === cutoutId ? normalizePanelCutout({ ...c, ...patch, id: cutoutId }) : c,
                  ),
                }
              : u,
          ),
        })),
      removeUnitPanelCutout: (unitId, cutoutId, opts) =>
        set((state) => ({
          ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId
              ? { ...u, panelCutouts: (u.panelCutouts || []).filter((c) => c.id !== cutoutId) }
              : u,
          ),
        })),
      addUnitHoodChimneyCutout: (unitId, opts = {}) => {
        const unit = get().wallUnits.find((u) => u.id === unitId);
        if (!unit) return null;
        const nv = buildHoodChimneyNegativeVolume(unit, opts);
        set((state) => ({
          ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId ? { ...u, negativeVolumes: [...(u.negativeVolumes || []), nv] } : u,
          ),
        }));
        return nv;
      },
      // ── موتور قوانین طراحی استاندارد ایران + قوانین سفارشی سراسری و قطعه‌ای ──
      addProjectDesignRule: (ruleCfg = {}) => {
        const id = ruleCfg.id || `rule_custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        const entry = {
          id,
          code: ruleCfg.code || id,
          category: ruleCfg.category || 'custom',
          titleFa: ruleCfg.titleFa || 'قانون سفارشی جدید',
          descriptionFa: ruleCfg.descriptionFa || '',
          metric: ruleCfg.metric || 'custom_unit_min_width_mm',
          valueMm: Number(ruleCfg.valueMm) || 300,
          minMm: Number(ruleCfg.minMm) || 0,
          maxMm: Number(ruleCfg.maxMm) || 3000,
          stepMm: Number(ruleCfg.stepMm) || 10,
          severity: ruleCfg.severity || 'warning',
          enabled: ruleCfg.enabled !== false,
          builtIn: false,
          targetUnitType: ruleCfg.targetUnitType || null,
        };
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return {
            ...studioHistoryPatch(state, null, true),
            roomConfig: { ...room, designRules: [...room.designRules, entry] },
          };
        });
        return entry;
      },
      updateProjectDesignRule: (ruleId, patch = {}) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return {
            ...studioHistoryPatch(state, `rule:${ruleId}`, true),
            roomConfig: {
              ...room,
              designRules: room.designRules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
            },
          };
        }),
      toggleProjectDesignRule: (ruleId) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return {
            ...studioHistoryPatch(state, null, true),
            roomConfig: {
              ...room,
              designRules: room.designRules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r)),
            },
          };
        }),
      removeProjectDesignRule: (ruleId) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return {
            ...studioHistoryPatch(state, null, true),
            roomConfig: {
              ...room,
              designRules: room.designRules.filter((r) => r.id !== ruleId),
            },
          };
        }),
      resetProjectDesignRules: () =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return {
            ...studioHistoryPatch(state, null, true),
            roomConfig: { ...room, designRules: createDefaultIranRules() },
          };
        }),
      addUnitCustomRule: (unitId, ruleCfg = {}) => {
        if (!unitId) return null;
        const entry = {
          id: ruleCfg.id || `urule_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          code: ruleCfg.code || 'UNIT_CUSTOM_RULE',
          titleFa: ruleCfg.titleFa || 'قانون اختصاصی یونیت',
          descriptionFa: ruleCfg.descriptionFa || '',
          metric: ruleCfg.metric || 'custom_unit_min_width_mm',
          valueMm: Number(ruleCfg.valueMm) || 400,
          severity: ruleCfg.severity || 'warning',
          enabled: ruleCfg.enabled !== false,
        };
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId ? { ...u, customRules: [...(u.customRules || []), entry] } : u,
          ),
        }));
        return entry;
      },
      updateUnitCustomRule: (unitId, ruleId, patch = {}) =>
        set((state) => ({
          ...studioHistoryPatch(state, `urule:${unitId}:${ruleId}`, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId
              ? { ...u, customRules: (u.customRules || []).map((r) => (r.id === ruleId ? { ...r, ...patch } : r)) }
              : u,
          ),
        })),
      removeUnitCustomRule: (unitId, ruleId) =>
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId
              ? { ...u, customRules: (u.customRules || []).filter((r) => r.id !== ruleId) }
              : u,
          ),
        })),
      // ── سازنده شکل هندسی دقیق CNC (حجم مثبت / منفی روی هر ضلع) ──
      addUnitCncShape: (unitId, shapeCfg = {}) => {
        if (!unitId) return null;
        const created = normalizeCncGeometricShape(shapeCfg);
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId ? { ...u, cncShapes: [...(u.cncShapes || []), created] } : u,
          ),
        }));
        const uAfter = get().wallUnits.find((u) => u.id === unitId);
        if (uAfter?.linkedOrderId) get().registerWallUnitToOrder(uAfter);
        return created;
      },
      updateUnitCncShape: (unitId, shapeId, patch = {}) => {
        set((state) => ({
          ...studioHistoryPatch(state, `cncshape:${unitId}:${shapeId}`, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId
              ? {
                  ...u,
                  cncShapes: (u.cncShapes || []).map((sh) =>
                    sh.id === shapeId ? normalizeCncGeometricShape({ ...sh, ...patch, id: shapeId }) : sh,
                  ),
                }
              : u,
          ),
        }));
        const uAfter = get().wallUnits.find((u) => u.id === unitId);
        if (uAfter?.linkedOrderId) get().registerWallUnitToOrder(uAfter);
      },
      removeUnitCncShape: (unitId, shapeId) => {
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId
              ? { ...u, cncShapes: (u.cncShapes || []).filter((sh) => sh.id !== shapeId) }
              : u,
          ),
        }));
        const uAfter = get().wallUnits.find((u) => u.id === unitId);
        if (uAfter?.linkedOrderId) get().registerWallUnitToOrder(uAfter);
      },
      // ── ترسیم زنجیره دیوارهای چندزاویه (۹۰°، ۴۵° و هر زاویه دلخواه) ──
      addMultiAngleWallChain: (segments = [], options = {}) => {
        const s = get();
        const entities = buildMultiAngleWallEntities(segments, {
          heightMm: s.roomConfig?.ceilingHeightMm || 2800,
          thicknessMm: s.roomConfig?.wallThicknessMm ?? WALL_THICKNESS_MM,
          ...options,
        });
        if (entities.length === 0) return [];
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          cadEntities: [...(state.cadEntities || []), ...entities],
        }));
        return entities;
      },
      appendSegmentToMultiWallChain: (segment = {}, options = {}) => {
        const s = get();
        const existingChains = (s.cadEntities || []).filter((e) => e?.type === 'wall' && e?.isMultiWallChain);
        const last = existingChains[existingChains.length - 1] || null;
        const entities = buildMultiAngleWallEntities([segment], {
          heightMm: s.roomConfig?.ceilingHeightMm || 2800,
          thicknessMm: last?.thicknessMm ?? s.roomConfig?.wallThicknessMm ?? WALL_THICKNESS_MM,
          ...(last ? { originX: last.x2, originY: last.y2, startHeadingDeg: last.headingDeg || 0 } : {}),
          ...options,
        });
        if (entities.length === 0) return null;
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          cadEntities: [...(state.cadEntities || []), ...entities],
        }));
        return entities[0];
      },
      clearMultiAngleWallChains: () =>
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          cadEntities: (state.cadEntities || []).filter((e) => !(e?.type === 'wall' && e?.isMultiWallChain)),
        })),
      // ── کپی و انتقال قوانین و مشخصات بین یونیت‌ها (Copy / Paste Rules) ──
      copiedUnitRules: null,
      copyUnitRules: (unitId) => {
        const unit = get().wallUnits.find((u) => u.id === unitId);
        if (!unit) return null;
        const payload = extractUnitRulesPayload(unit);
        set({ copiedUnitRules: payload });
        return payload;
      },
      pasteUnitRules: (targetUnitIds, sections = null) => {
        const payload = get().copiedUnitRules;
        if (!payload) return 0;
        const ids = new Set(Array.isArray(targetUnitIds) ? targetUnitIds : [targetUnitIds]);
        let count = 0;
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (!ids.has(u.id)) return u;
            count += 1;
            return applyUnitRulesPayload(u, payload, sections);
          }),
        }));
        return count;
      },
      // ── کِرو کردن پیشرفته هر کنج با نقطه شروع قوس (curveStartMm + radiusMm) ──
      updateUnitCorners: (unitId, target = 'doorCorners', cornersPatch = {}) => {
        if (!unitId) return;
        set((state) => ({
          ...studioHistoryPatch(state, `corners:${unitId}:${target}`, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (u.id !== unitId) return u;
            if (target === 'islandCorners') {
              const prev = normalizeRectCorners(u.curvedConfig?.corners || u.islandCorners);
              const merged = normalizeRectCorners({ ...prev, ...cornersPatch });
              return {
                ...u,
                islandCorners: merged,
                ...(u.curvedConfig ? { curvedConfig: { ...u.curvedConfig, corners: merged } } : {}),
              };
            }
            const prev = normalizeRectCorners(u[target]);
            return { ...u, [target]: normalizeRectCorners({ ...prev, ...cornersPatch }) };
          }),
        }));
        const uAfter = get().wallUnits.find((u) => u.id === unitId);
        if (uAfter?.linkedOrderId) get().registerWallUnitToOrder(uAfter);
      },
      // ── تنظیم دقیق ۴ وجه (چپ/راست/بالا/پایین) ──
      adjustUnitFace: (unitId, face, valueMm, mode = 'delta') => {
        if (!unitId) return;
        set((state) => ({
          ...studioHistoryPatch(state, `face:${unitId}:${face}`, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (u.id !== unitId) return u;
            const curW = Number(u.width) || 600;
            const curH = Number(u.height) || 850;
            const curD = Number(u.depth) || 560;
            const curGap = Number(u.gapBeforeMm) || 0;
            const curPlinth = Number(u.plinthHeightMm ?? 100);
            const v = Number(valueMm) || 0;
            if (face === 'right') {
              const nextW = mode === 'set' ? v : curW + v;
              return { ...u, width: Math.max(150, Math.min(3600, Math.round(nextW))) };
            }
            if (face === 'left') {
              if (mode === 'set') {
                return { ...u, gapBeforeMm: Math.max(0, Math.round(v)) };
              }
              const nextGap = Math.max(0, Math.round(curGap - v));
              const actualDelta = curGap - nextGap;
              return { ...u, gapBeforeMm: nextGap, width: Math.max(150, Math.min(3600, Math.round(curW + actualDelta))) };
            }
            if (face === 'top') {
              const nextH = mode === 'set' ? v : curH + v;
              return { ...u, height: Math.max(200, Math.min(3000, Math.round(nextH))) };
            }
            if (face === 'bottom') {
              if (u.category === 'wall') {
                const nextH = mode === 'set' ? v : curH + v;
                return { ...u, height: Math.max(200, Math.min(2000, Math.round(nextH))) };
              }
              const nextPlinth = mode === 'set' ? v : curPlinth + v;
              return { ...u, plinthHeightMm: Math.max(0, Math.min(300, Math.round(nextPlinth))) };
            }
            if (face === 'front' || face === 'depth') {
              const nextD = mode === 'set' ? v : curD + v;
              return { ...u, depth: Math.max(150, Math.min(1600, Math.round(nextD))) };
            }
            return u;
          }),
        }));
      },
      // ── ویرایش تک‌تک ورق‌ها و نوارلبه ۴ وجه (ابزار ۹ و ۱۵) ──
      updateUnitPanelOverride: (unitId, panelKey, patch = {}) => {
        set((state) => ({
          ...studioHistoryPatch(state, `panel:${unitId}:${panelKey}`, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (u.id !== unitId) return u;
            const prev = u.panelOverrides || {};
            const next = {
              ...prev,
              [panelKey]: { ...(prev[panelKey] || {}), ...patch },
            };
            return { ...u, panelOverrides: normalizePanelOverrides(next) };
          }),
        }));
        const uAfter = get().wallUnits.find((u) => u.id === unitId);
        if (uAfter?.linkedOrderId) get().registerWallUnitToOrder(uAfter);
      },
      updateUnitEdgeBanding: (unitId, edgesPatch = {}) => {
        set((state) => ({
          ...studioHistoryPatch(state, `edge:${unitId}`, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId
              ? { ...u, edgeBanding: normalizeEdgeBanding4({ ...(u.edgeBanding || {}), ...edgesPatch }) }
              : u,
          ),
        }));
        const uAfter = get().wallUnits.find((u) => u.id === unitId);
        if (uAfter?.linkedOrderId) get().registerWallUnitToOrder(uAfter);
      },
      // ── سوییچر سریع بازشوی درب (ابزار ۱۱) ──
      setUnitDoorSwing: (unitId, swingId) => {
        const patch = buildDoorSwingPatch(swingId);
        return get().updateWallUnitDoor(unitId, patch);
      },
      cycleUnitDoorSwing: (unitId) => {
        const u = get().wallUnits.find((x) => x.id === unitId);
        if (!u) return null;
        const patch = cycleDoorSwing(u.doorSwing || u.hingeSide);
        return get().updateWallUnitDoor(unitId, patch);
      },
      // ── چیدمان داخلی یونیت (ابزار ۱۲) ──
      updateUnitInterior: (unitId, interiorPatch = {}) =>
        set((state) => ({
          ...studioHistoryPatch(state, `interior:${unitId}`, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (u.id !== unitId) return u;
            const merged = normalizeInteriorConfig({
              ...(u.interiorConfig || {}),
              shelvesCount: u.shelvesCount ?? 1,
              ...interiorPatch,
            });
            return { ...u, shelvesCount: merged.shelvesCount, interiorConfig: merged };
          }),
        })),
      addUnitCustomSheet: (unitId, sheetCfg = {}) =>
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (u.id !== unitId) return u;
            const cur = normalizeInteriorConfig(u.interiorConfig || { shelvesCount: u.shelvesCount ?? 1 });
            const newSheet = {
              id: `cs_${Date.now()}_${cur.customSheets.length}`,
              label: sheetCfg.label || (sheetCfg.orientation === 'vertical' ? 'جداکننده عمودی' : 'طبقه سفارشی'),
              orientation: sheetCfg.orientation === 'vertical' ? 'vertical' : 'horizontal',
              positionMm: Math.max(20, Math.min(2600, Number(sheetCfg.positionMm) || 350)),
              thicknessMm: Math.max(8, Math.min(36, Number(sheetCfg.thicknessMm) || 16)),
              depthMm: Number(sheetCfg.depthMm) || null,
            };
            return { ...u, interiorConfig: { ...cur, customSheets: [...cur.customSheets, newSheet] } };
          }),
        })),
      removeUnitCustomSheet: (unitId, sheetId) =>
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (u.id !== unitId) return u;
            const cur = normalizeInteriorConfig(u.interiorConfig || { shelvesCount: u.shelvesCount ?? 1 });
            return {
              ...u,
              interiorConfig: { ...cur, customSheets: cur.customSheets.filter((s) => s.id !== sheetId) },
            };
          }),
        })),
      // ── ابزارهای ۲۰گانه طراحی کابینت ──
      applySmartApplianceLayout: (options = {}) => {
        const s = get();
        const generated = generateSmartApplianceLayout(s.roomConfig, {
          doorMaterialId: s.projectMaterials?.doorMaterialId,
          carcassMaterialId: s.projectMaterials?.carcassMaterialId,
          ...options,
        });
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: options.replace === false ? [...state.wallUnits, ...generated] : generated,
          selectedWallUnitId: generated[0]?.id || null,
        }));
        return generated;
      },
      addColumnAutoCoverToOrder: (columnId) => {
        const s = get();
        const col = (s.roomConfig?.columns || []).find((c) => c.id === columnId);
        if (!col) return null;
        const coverParts = buildStandaloneColumnCoverParts(col, {
          materialId: s.projectMaterials?.doorMaterialId || 'mdf_16_white',
        });
        const totalArea = Number(
          coverParts.reduce((sum, p) => sum + ((p.w * p.h * (p.qty || 1)) / 1_000_000), 0).toFixed(3),
        );
        const orderItem = {
          id: `col_cover_${col.id}`,
          itemType: 'unit_template',
          unitType: 'column_cover',
          title: `کاور و فیلر ستون (${col.label || col.id})`,
          width: col.widthMm,
          height: col.heightMm,
          depth: col.depthMm,
          thickness: 18,
          materialId: s.projectMaterials?.doorMaterialId || 'mdf_16_white',
          quantity: 1,
          totalArea,
          totalHinges: 0,
          totalDrawers: 0,
          parts: coverParts.map((p) => ({
            ...p,
            length: p.h,
            width: p.w,
            count: p.qty || 1,
            productionRoute: generateProductionRoute(p),
            nextStation: getNextStation(generateProductionRoute(p)),
          })),
          unitPrice: Math.round(totalArea * (s.basePricePerSqm || 2400000)),
          totalPrice: Math.round(totalArea * (s.basePricePerSqm || 2400000)),
        };
        set((state) => {
          const exists = state.orderList.some((o) => o.id === orderItem.id);
          return {
            orderList: exists
              ? state.orderList.map((o) => (o.id === orderItem.id ? orderItem : o))
              : [orderItem, ...state.orderList],
          };
        });
        return orderItem;
      },
      divideEmptySpace: (options = {}) => {
        const s = get();
        const layout = computeKitchenLayout(s.wallUnits, s.roomConfig);
        const wallSide = options.wallSide || 'back';
        const remaining = options.spaceMm ?? (
          wallSide === 'left'
            ? layout.remainingLeftWallMm
            : wallSide === 'right'
              ? layout.remainingRightWallMm
              : layout.remainingBackWallMm
        );
        const templateUnit = s.wallUnits.find((u) => u.id === s.selectedWallUnitId) || s.wallUnits[0] || null;
        const created = divideEmptySpaceIntoUnits({
          spaceMm: remaining,
          count: options.count || 2,
          wallSide,
          category: options.category || 'base',
          templateUnit,
        });
        if (created.length === 0) return [];
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: [...state.wallUnits, ...created],
          selectedWallUnitId: created[0].id,
        }));
        return created;
      },
      mirrorWallLayout: (wallSide = 'back', options = {}) => {
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: mirrorUnitsOnWall(state.wallUnits, wallSide, options),
        }));
      },
      arrayCloneWallUnit: (unitId, count = 2, options = {}) => {
        const s = get();
        const unit = s.wallUnits.find((u) => u.id === unitId);
        if (!unit) return [];
        const clones = arrayCloneUnit(unit, count, options);
        set((state) => {
          const idx = state.wallUnits.findIndex((u) => u.id === unitId);
          const next = [...state.wallUnits];
          next.splice(idx + 1, 0, ...clones);
          return {
            ...studioHistoryPatch(state, null, true),
            wallUnits: next,
            selectedWallUnitId: clones[clones.length - 1]?.id || unitId,
          };
        });
        return clones;
      },
      alignOrStepWallUnits: (options = {}) => {
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: alignOrStepUnits(state.wallUnits, options),
        }));
      },
      convertUnitToSmartCorner: (unitId, cornerType = 'l_corner', options = {}) => {
        const unit = get().wallUnits.find((u) => u.id === unitId);
        if (!unit) return null;
        const patch = buildSmartCornerPatch(unit, cornerType, options);
        return get().updateWallUnitDetails(unitId, patch);
      },
      applyUnitSkewCut: (unitId, skewConfig = {}) => {
        const unit = get().wallUnits.find((u) => u.id === unitId);
        if (!unit) return null;
        const skew = computeSkewCabinetCut(unit, skewConfig);
        return get().updateWallUnitDetails(unitId, { skewCut: skew });
      },
      updateUnitLedConfig: (unitId, ledPatch = {}) =>
        set((state) => ({
          ...studioHistoryPatch(state, `led:${unitId}`, true),
          wallUnits: (state.wallUnits || []).map((u) => {
            if (u.id !== unitId) return u;
            const nextLed = { ...(u.ledConfig || {}), ...ledPatch };
            return {
              ...u,
              hasUnderCabinetLed: Boolean(nextLed.underCabinet),
              ledConfig: nextLed,
            };
          }),
        })),
      updateUnitTrimConfig: (unitId, trimPatch = {}) =>
        set((state) => ({
          ...studioHistoryPatch(state, `trim:${unitId}`, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId ? { ...u, trimConfig: { ...(u.trimConfig || {}), ...trimPatch } } : u,
          ),
        })),
      // ── قالب «روح پروژه» (Project DNA Presets — ابزار ۱۶) ──
      projectDnaPresets: [],
      saveProjectDnaPreset: (name = 'روح پروژه سفارشی') => {
        const preset = captureProjectDna(get(), name);
        set((state) => ({
          projectDnaPresets: [preset, ...(state.projectDnaPresets || [])].slice(0, 20),
        }));
        return preset;
      },
      applyProjectDnaPreset: (dnaId) => {
        const preset = (get().projectDnaPresets || []).find((p) => p.id === dnaId);
        if (!preset) return false;
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          style: preset.doorStyle || state.style,
          projectMaterials: {
            ...state.projectMaterials,
            doorMaterialId: preset.doorMaterialId,
            carcassMaterialId: preset.carcassMaterialId,
            backMaterialId: preset.backMaterialId,
          },
          roomConfig: {
            ...withRoomDefaults(state.roomConfig),
            countertopMaterialId: preset.countertopMaterialId,
            backsplashMaterialId: preset.backsplashMaterialId,
            wallMountHeightMm: preset.wallMountHeightMm,
            crownEnabled: preset.crownEnabled,
            plinthEnabled: preset.plinthEnabled,
            ...(preset.designRules ? { designRules: normalizeDesignRules(preset.designRules) } : {}),
          },
          wallUnits: (state.wallUnits || []).map((u) =>
            u.materialException
              ? u
              : {
                  ...u,
                  doorStyle: preset.doorStyle,
                  doorMaterialId: preset.doorMaterialId,
                  carcassMaterialId: preset.carcassMaterialId,
                  handleStyle: preset.handleStyle,
                  edgeBanding: preset.edgeBanding,
                  ...(u.category !== 'wall' ? { plinthHeightMm: preset.plinthHeightMm } : {}),
                },
          ),
        }));
        return true;
      },
      deleteProjectDnaPreset: (dnaId) =>
        set((state) => ({
          projectDnaPresets: (state.projectDnaPresets || []).filter((p) => p.id !== dnaId),
        })),
      // ── جایگزین گروهی متریال با استثنای تک‌یونیت (ابزار ۱۷) ──
      toggleUnitMaterialException: (unitId) =>
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          wallUnits: (state.wallUnits || []).map((u) =>
            u.id === unitId ? { ...u, materialException: !u.materialException } : u,
          ),
        })),
      bulkReplaceMaterial: (options = {}) => {
        let summary = { updatedCount: 0, skippedExceptionCount: 0 };
        set((state) => {
          const res = bulkReplaceProjectMaterial(state.wallUnits, options);
          summary = { updatedCount: res.updatedCount, skippedExceptionCount: res.skippedExceptionCount };
          return {
            ...studioHistoryPatch(state, null, true),
            wallUnits: res.nextWallUnits,
          };
        });
        return summary;
      },
      // ── خط‌کش زنجیره‌ای (ابزار ۱۸) ──
      addChainRulerPoint: (pt) =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return {
            roomConfig: {
              ...room,
              chainRulerPoints: [...room.chainRulerPoints, { x: round01(pt.x), y: round01(pt.y) }],
            },
          };
        }),
      clearChainRuler: () =>
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          return { roomConfig: { ...room, chainRulerPoints: [] } };
        }),
      // ── شابلون سوراخ‌کاری و یراق CNC (ابزار ۲۰) ──
      applyCncHardwareTemplate: (unitId, options = {}) => {
        const unit = get().wallUnits.find((u) => u.id === unitId);
        if (!unit) return [];
        const ops = buildCncHardwareDrillOps(unit, options);
        get().updateWallUnitDetails(unitId, { cncHardwareOps: ops, cncBoring: true });
        return ops;
      },
      applyRoomUtilityPolicies: (opts) => {
        const record = shouldRecordHistory(opts);
        let result = { appliedCount: 0, summary: [] };
        set((state) => {
          const room = withRoomDefaults(state.roomConfig);
          const currentUnits = state.wallUnits || [];
          const layout = computeKitchenLayout(currentUnits, room);
          const patched = computeUtilityLayoutPatch(layout, currentUnits);
          const appliedCount = Number(patched?.appliedCount) || 0;
          const summary = Array.isArray(patched?.summary) ? patched.summary : [];
          result = { appliedCount, summary };
          if (!Array.isArray(patched?.nextWallUnits)) return state;
          const hadAnnotations = currentUnits.some(
            (u) =>
              u?.utilitySeamFiller ||
              u?.countertopPipeNotch ||
              (Array.isArray(u?.utilityNotches) && u.utilityNotches.length > 0),
          );
          const hasAnnotationsAfter = patched.nextWallUnits.some(
            (u) =>
              u?.utilitySeamFiller ||
              u?.countertopPipeNotch ||
              (Array.isArray(u?.utilityNotches) && u.utilityNotches.length > 0),
          );
          if (appliedCount <= 0 && !(hadAnnotations && !hasAnnotationsAfter)) return state;
          return {
            ...studioHistoryPatch(state, null, record),
            wallUnits: patched.nextWallUnits,
          };
        });
        return result;
      },
      projectMaterials: {
        carcassMaterialId: 'white_16',
        doorMaterialId: 'oak_18',
        backType: 'fiber_4',
      },
      setProjectMaterials: (patch = {}, opts = {}) =>
        set((state) => {
          const next = {
            ...(state.projectMaterials || {
              carcassMaterialId: 'white_16',
              doorMaterialId: 'oak_18',
              backType: 'fiber_4',
            }),
            ...(patch && typeof patch === 'object' ? patch : {}),
          };
          const nextBackThickness =
            next.backType === 'mdf_16' ? 16 : next.backType === 'mdf_8' ? 8 : 4;
          const nextUnits = opts?.applyToAll
            ? (state.wallUnits || []).map((u) => ({
                ...u,
                carcassMaterialId: next.carcassMaterialId,
                doorMaterialId: next.doorMaterialId,
                backType: next.backType,
              }))
            : state.wallUnits;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            projectMaterials: next,
            cabBackThickness: nextBackThickness,
            wallUnits: nextUnits,
          };
        }),
      importedBlueprint: null,
      setImportedBlueprint: (bp, opts) =>
        set((state) => ({
          ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
          importedBlueprint: bp,
        })),
      cadEntities: [],
      cadHistoryPast: [],
      cadHistoryFuture: [],
      cadDraftMode: false,
      setCadDraftMode: (val) => set({ cadDraftMode: Boolean(val) }),
      designCategories: DEFAULT_DESIGN_CATEGORIES,
      userDesigns: [],
      designOverrides: {},
      deletedDesignIds: [],
      loadedDesignCategories: [],
      readyDesigns: [],

      // دامنه یراق‌آلات/مونتاژ، سوراخ‌کاری CNC و حالت ویرایش یونیت/درب
      hardwareScope: 'WORKSHOP', // 'WORKSHOP' | 'INSTALLER' | 'ON_SITE' | 'NONE'
      cncBoringEnabled: false,
      activeUnitEditScope: null, // 'unit' | 'door' | null

      // سیستم رهگیری وضعیت برش و گردش کار ایستگاه‌ها
      cutPartsStatus: {}, // { [partId]: { isCut: boolean, cutAt: string } }
      stationPartsStatus: {}, // { [partKey]: { [stationId]: boolean } }
      partWorkflows: {},  // { [partIdOrName]: [...] }
      quickEntryParts: [], // قطعات ورودی سریع تایپیست
      nestingSource: 'current', // 'current' | 'all' | 'quick'
      nestingResult: null, // نتیجه آخرین چیدمان برش روی ورق
      editingOrderItemId: null, // شناسه آیتم در حال ویرایش در پنل قالب یونیت

      // پارامترهای درب
      width: 450,
      height: 720,
      thickness: 18,
      style: 'double_frame', // استایل‌های ثابت + شناسه‌های DOOR_PATTERNS
      doorModelCode: '', // کد مدل پلاس چوب (مثلاً 'DN 2030') یا '' برای طرح عمومی
      patternParams: {}, // پارامترهای قابل ویرایش هر طرح ریجستری: { [patternId]: {key: value} }
      frameWidth: 65,
      innerFrameWidth: 25,
      bevelSize: 3,
      mullions: 1,
      fluteSpacing: 20,

      // رنگ، متریال و فینیش درب
      materialType: 'oak', // 'solid' | 'oak' | 'walnut' | 'beech'
      grainDirection: 'vertical', // 'vertical' | 'horizontal'
      color: '#e2e8f0',
      ralCode: '', // کد استاندارد RAL (مثلاً 'RAL 7035') یا '' در حالت تعیین بعدی
      ralNameFa: '',
      colorAssignMode: 'UNASSIGNED', // 'UNASSIGNED' | 'RAL' | 'CUSTOM'
      finish: 'matte', // 'matte' | 'semi_gloss' | 'gloss'

      // یراق‌آلات درب
      handleType: 'bar', // 'none' | 'bar' | 'knob' | 'edge' | 'profile_j' | 'push_to_open'
      handlePos: 'middle', // 'top' | 'middle' | 'bottom'
      hingeSide: 'left', // 'left' | 'right'
      showBack: false,

      // پارامترهای پیشرفته یونیت کابینت (Carcass)
      cabType: 'base', // 'base' (زمینی با پاخور) | 'wall' (دیواری)
      plinthHeight: 100, // ارتفاع پاخور/پایه (mm)
      cabWidth: 600,
      cabHeight: 850, // ارتفاع کل شامل پاخور
      cabDepth: 560,
      cabThickness: 18,
      cabBackThickness: 4,
      cabDoorType: 'full_overlay', // 'full_overlay' | 'half_overlay' | 'inset' | 'custom'
      cabDoorGap: 2,
      // تنظیمات ساختار بدنه و اورلی Polyboard
      overlayMode: 'full_overlay', // 'full_overlay' | 'half_overlay' | 'inset' | 'custom'
      overlayLeftMm: 16,
      overlayRightMm: 16,
      overlayTopMm: 16,
      overlayBottomMm: 16,
      centerGapMm: 3,
      insetGapMm: 2,
      topPriority: 'between_sides', // 'between_sides' | 'over_sides'
      bottomPriority: 'between_sides', // 'between_sides' | 'under_sides'
      backConstruction: 'grooved', // 'grooved' | 'rebated' | 'overlay_nailed' | 'inset'
      shelfSetbackMm: 10,
      cabOpenAngle: 0, // 0 تا 110 درجه
      cabColor: '#ffffff',
      carcassMaterial: 'solid', // متریال مستقل بدنه یونیت

      // معماری داخلی و ساختار جلو
      frontType: 'door_single', // 'door_single' | 'door_double' | 'drawers'
      drawerCount: 3, // ۱ تا ۴ کشو
      shelvesCount: 1, // ۰ تا ۵ طبقه
      hasPartition: false, // دیواره وسط
      topConstruction: 'stretchers', // 'stretchers' (قیدهای دوبل) | 'full_top' (سقف کامل)

      // امکانات بصری پیشرفته
      explodedView: 0, // ۰ تا ۱۰۰ درصد نمای انفجاری
      show3DDimensions: true, // نمایش خطوط اندازه‌گذاری سه‌بعدی

      // سیستم سفارشات و مالی
      quantity: 1,
      basePricePerSqm: 3800000, // تومان به ازای هر مترمربع ورق
      pvcRate1mm: 16000, // تومان در هر متر نوار ۱ میل
      pvcRate2mm: 28000, // تومان در هر متر نوار ۲ میل
      shopCurrency: {
        storedUnit: 'RIAL', // مطابق ShopSettings.storedUnit در کاردو API
        panelUnit: 'TOMAN', // واحد نمایش پیش‌فرض در کارگاه/صفحه
        siteUnit: 'TOMAN',
      },
      projectMeta: {
        customerId: '',
        customerName: '',
        customerPhone: '',
        customerCity: '',
        projectTitle: '',
        orderId: '',
        orderCode: '',
        trackingToken: '',
        intakeStage: '',
      },
      setShopCurrency: (patch) =>
        set((state) => ({
          shopCurrency: {
            ...state.shopCurrency,
            ...(patch && typeof patch === 'object' ? patch : {}),
          },
        })),
      setProjectMeta: (patch) =>
        set((state) => ({
          projectMeta: {
            ...state.projectMeta,
            ...(patch && typeof patch === 'object' ? patch : {}),
          },
        })),
      orderList: [],

      // ── کاتالوگ‌های قابل ویرایش کارگاه (متریال/نوار/یراق/پرداخت/ایستگاه/قالب یونیت) ──
      catalogs: buildDefaultCatalogs(),

      // قطعه فعال برای نمایش کارت قطعه (Part Card Modal)
      partCardKey: null,

      // ── سیستم ظاهر (تم) — پالت + رنگ تأکید، ذخیره و اعمال لحظه‌ای ──
      theme: DEFAULT_THEME,

      // ── طرح‌های سفارشی ساخته‌شده کاربر (در ریجستری doorPatterns ثبت می‌شوند) ──
      customPatterns: [],

      saveCustomPattern: (custom) => {
        set((state) => {
          const exists = state.customPatterns.some((c) => c.id === custom.id);
          const next = exists
            ? state.customPatterns.map((c) => (c.id === custom.id ? custom : c))
            : [...state.customPatterns, custom];
          registerCustomPatterns(next);
          return { customPatterns: next };
        });
      },

      deleteCustomPattern: (id) => {
        set((state) => {
          const next = state.customPatterns.filter((c) => c.id !== id);
          registerCustomPatterns(next);
          return { customPatterns: next };
        });
      },

      setTheme: (partial) => {
        set((state) => {
          const next = { ...state.theme, ...partial };
          applyTheme(next.paletteId, next.accentId);
          return { theme: next };
        });
      },

      // اکشن‌ها
      setParam: (key, value) =>
        set((state) => {
          const patch = { [key]: value };
          if (key === 'overlayMode') {
            patch.cabDoorType = value;
            const T = state.cabThickness || 18;
            const gap = state.insetGapMm ?? state.cabDoorGap ?? 2;
            if (value === 'full_overlay') {
              patch.overlayLeftMm = T - gap;
              patch.overlayRightMm = T - gap;
              patch.overlayTopMm = T - gap;
              patch.overlayBottomMm = T - gap;
            } else if (value === 'half_overlay') {
              patch.overlayLeftMm = Number(((T - gap) / 2).toFixed(1));
              patch.overlayRightMm = Number(((T - gap) / 2).toFixed(1));
              patch.overlayTopMm = T - gap;
              patch.overlayBottomMm = T - gap;
            } else if (value === 'inset') {
              patch.overlayLeftMm = -gap;
              patch.overlayRightMm = -gap;
              patch.overlayTopMm = -gap;
              patch.overlayBottomMm = -gap;
            }
          } else if (key === 'cabDoorType') {
            patch.overlayMode = value;
          } else if (key === 'insetGapMm') {
            patch.cabDoorGap = value;
          } else if (key === 'cabDoorGap') {
            patch.insetGapMm = value;
          }
          return patch;
        }),
      setParams: (obj) =>
        set(() => {
          const patch = { ...obj };
          if (patch.overlayMode !== undefined && patch.cabDoorType === undefined) {
            patch.cabDoorType = patch.overlayMode;
          } else if (patch.cabDoorType !== undefined && patch.overlayMode === undefined) {
            patch.overlayMode = patch.cabDoorType;
          }
          if (patch.insetGapMm !== undefined && patch.cabDoorGap === undefined) {
            patch.cabDoorGap = patch.insetGapMm;
          } else if (patch.cabDoorGap !== undefined && patch.insetGapMm === undefined) {
            patch.insetGapMm = patch.cabDoorGap;
          }
          return patch;
        }),

      selectPlusChoobDoor: (doorCode) => {
        const door = getPlusChoobDoorByCode(doorCode);
        if (!door) return null;
        set((state) => {
          const nextThickness = door.thicknessesMm.includes(state.thickness)
            ? state.thickness
            : door.thicknessesMm[0] || state.thickness;
          const nextColor =
            state.colorAssignMode === 'UNASSIGNED' ? door.defaultColorHex : state.color;
          const fw = Number(door.kardoTemplateParams?.frameWidth);
          return {
            doorModelCode: door.code,
            style: door.studioStyleId,
            thickness: nextThickness,
            finish: door.defaultFinish || state.finish,
            materialType: 'solid',
            color: nextColor,
            ...(Number.isFinite(fw) && fw > 0 ? { frameWidth: fw } : {}),
          };
        });
        return door;
      },

      clearPlusChoobDoor: () => set({ doorModelCode: '' }),

      selectRalColor: (ralEntry) => {
        const entry = typeof ralEntry === 'string' ? findRalColor(ralEntry) : ralEntry;
        if (!entry || !entry.ralCode) return null;
        set({
          ralCode: entry.ralCode,
          ralNameFa: entry.nameFa || '',
          color: entry.hex || '#e2e8f0',
          materialType: 'solid',
          colorAssignMode: entry.system || 'RAL',
        });
        return entry;
      },

      setCustomColorCode: (code, hex) => {
        const trimmed = String(code || '').trim();
        set((state) => ({
          ralCode: trimmed,
          ralNameFa: '',
          color: isValidHex(hex) ? hex.trim() : state.color,
          ...(trimmed ? { materialType: 'solid' } : {}),
          colorAssignMode: trimmed ? 'CUSTOM' : 'UNASSIGNED',
        }));
      },

      clearRalColor: () =>
        set({
          ralCode: '',
          ralNameFa: '',
          colorAssignMode: 'UNASSIGNED',
        }),

      // ── CRUD کاتالوگ‌های کارگاه ──
      upsertCatalogItem: (section, item) =>
        set((state) => {
          const list = state.catalogs[section] || [];
          const exists = list.some((x) => x.id === item.id);
          const next = exists
            ? list.map((x) => (x.id === item.id ? { ...x, ...item } : x))
            : [...list, { ...item }];
          return { catalogs: { ...state.catalogs, [section]: next } };
        }),

      deleteCatalogItem: (section, id) =>
        set((state) => ({
          catalogs: {
            ...state.catalogs,
            [section]: (state.catalogs[section] || []).filter((x) => x.id !== id),
          },
        })),

      resetCatalogSection: (section) =>
        set((state) => {
          const defaults = buildDefaultCatalogs();
          return { catalogs: { ...state.catalogs, [section]: defaults[section] } };
        }),

      setPartCard: (partKey) => set({ partCardKey: partKey }),
      setEditingOrderItemId: (id) => set({ editingOrderItemId: id }),

      setHardwareScope: (scope, opts) => {
        const raw = String(scope || 'WORKSHOP').trim().toUpperCase();
        const nextScope =
          raw === 'NONE' || raw === 'INSTALLER' || raw === 'ON_SITE' || raw === 'WORKSHOP'
            ? raw
            : 'WORKSHOP';
        const isNone = nextScope === 'NONE';
        const omitAssembly = isNone || nextScope === 'INSTALLER' || nextScope === 'ON_SITE';
        const record = shouldRecordHistory(opts);
        set((state) => {
          const nextWallUnits = (state.wallUnits || []).map((u) => ({
            ...u,
            hardwareScope: nextScope,
            ...(isNone
              ? { handleStyle: 'none' }
              : u.handleStyle === 'none'
                ? { handleStyle: 'bar' }
                : {}),
          }));

          const nextOrderList = (state.orderList || []).map((item) => {
            const nextParts = (item.parts || []).map((p) => {
              const patched = { ...p, hardwareScope: nextScope, omitAssembly };
              const evalRes = evaluatePartRouting(patched);
              return {
                ...patched,
                hasCNC: evalRes.hasCNC,
                isCnc: evalRes.hasCNC,
                cncReasons: evalRes.cncReasons,
                canonicalStationCodes: evalRes.canonicalStationCodes,
                productionRoute: evalRes.route,
                nextStation: getNextStation(evalRes.route),
              };
            });

            if (isNone) {
              const updated = recalcOrderItemFromParts(
                {
                  ...item,
                  hardwareScope: 'NONE',
                  handleType: 'none',
                  hardwareList: [],
                  totalHinges: 0,
                },
                nextParts,
                state
              );
              return updated;
            }

            // در صورت بازگشت از حالت NONE به WORKSHOP/INSTALLER، بازسازی یراق برای آیتم‌های قالب یونیت
            if (item.itemType === 'unit_template' && item.templateId && item.recipeConfig && (!item.hardwareList || item.hardwareList.length === 0)) {
              try {
                const rebuilt = buildUnitFromTemplate(
                  item.templateId,
                  { ...item.recipeConfig, hardwareScope: nextScope, handleStyle: item.recipeConfig.handleStyle === 'none' ? 'bar' : item.recipeConfig.handleStyle },
                  state.catalogs
                );
                const qty = Math.max(1, Number(item.quantity) || 1);
                return recalcOrderItemFromParts(
                  {
                    ...item,
                    hardwareScope: nextScope,
                    hardwareList: rebuilt.hardwareList,
                    accessoriesList: rebuilt.accessoriesList,
                    totalHinges: (rebuilt.totalHinges || 0) * qty,
                    recipeConfig: { ...item.recipeConfig, hardwareScope: nextScope },
                  },
                  rebuilt.parts,
                  state
                );
              } catch {
                // fallback to part routing update only
              }
            }

            return recalcOrderItemFromParts(
              {
                ...item,
                hardwareScope: nextScope,
                ...(item.handleType === 'none' ? { handleType: 'bar' } : {}),
              },
              nextParts,
              state
            );
          });

          return {
            ...studioHistoryPatch(state, null, record),
            hardwareScope: nextScope,
            handleType: isNone ? 'none' : state.handleType === 'none' ? 'bar' : state.handleType,
            wallUnits: nextWallUnits,
            orderList: nextOrderList,
          };
        });
      },

      setCncBoringEnabled: (enabled) => set({ cncBoringEnabled: Boolean(enabled) }),

      setActiveUnitEditScope: (scope) =>
        set({
          activeUnitEditScope: scope === 'unit' || scope === 'door' ? scope : null,
        }),

      /**
       * افزودن یا بروزرسانی یونیت کامل از قالب فرمول‌محور در لیست سفارش.
       * قطعات، یراق، ملزومات کارگاه و مراحل تولید همه محاسبه می‌شوند.
       */
      addUnitFromTemplate: (templateId, override = {}, existingOrderId = null) => {
        const s = get();
        const effectiveOverride = {
          ...override,
          hardwareScope: override.hardwareScope ?? s.hardwareScope ?? 'WORKSHOP',
          cncBoring: override.cncBoring ?? s.cncBoringEnabled ?? false,
        };
        const unit = buildUnitFromTemplate(templateId, effectiveOverride, s.catalogs);
        const qty = Math.max(1, Number(override.quantity) || 1);

        const matById = new Map(s.catalogs.materials.map((m) => [m.id, m]));
        let materialCost = 0;
        Object.entries(unit.totals.byMaterial).forEach(([matId, m2]) => {
          const mat = matById.get(matId);
          materialCost += m2 * (mat?.pricePerSqm || s.basePricePerSqm);
        });
        const bandRate = resolveEdgeBandRatePerMeter(override, s.catalogs, s.pvcRate1mm);
        const bandCost = unit.totals.pvcMeters * bandRate;
        const hardwareCost = unit.hardwareList.reduce((a, h) => a + h.qty * h.price, 0);

        const unitPrice = Math.round(materialCost + bandCost + hardwareCost);
        const config = unit.config;

        const builtItem = {
          id: existingOrderId || `ut_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          itemType: 'unit_template',
          templateId,
          unitType: config.unitType,
          hardwareScope: config.hardwareScope || 'WORKSHOP',
          title: override.title || `${unit.label} ${config.width}×${config.height}×${config.depth}`,
          style: config.doorStyle,
          width: config.width,
          height: config.height,
          depth: config.depth,
          thickness: config.thickness,
          materialType: 'solid',
          materialId: config.carcassMaterialId,
          doorMaterialId: config.doorMaterialId,
          finishId: config.finishId,
          ...(override.bandId ? { bandId: override.bandId } : {}),
          ...(override.bandLabel ? { bandLabel: override.bandLabel } : {}),
          grainDirection: 'vertical',
          quantity: qty,
          totalArea: unit.totals.areaM2 * qty,
          totalHinges: (unit.totalHinges ?? 0) * qty,
          totalDrawers:
            (unit.hardwareList.find((h) => h.id === 'hw_slide')?.qty || 0) * qty,
          totalPvc1mm: unit.totals.pvcMeters * 0.5 * qty,
          totalPvc2mm: unit.totals.pvcMeters * 0.5 * qty,
          parts: unit.parts,
          hardwareList: unit.hardwareList,
          accessoriesList: unit.accessoriesList,
          productionSummary: unit.productionSummary,
          notes: unit.notes,
          recipeConfig: {
            ...config,
            ...(override.id ? { id: override.id } : {}),
            ...(override.bandId ? { bandId: override.bandId } : {}),
            ...(override.bandLabel ? { bandLabel: override.bandLabel } : {}),
            title: override.title || unit.label,
            quantity: qty,
          },
          unitPrice,
          totalPrice: unitPrice * qty,
        };

        set((state) => {
          const exists = existingOrderId && state.orderList.some((x) => x.id === existingOrderId);
          return {
            orderList: exists
              ? state.orderList.map((x) => (x.id === existingOrderId ? builtItem : x))
              : [builtItem, ...state.orderList],
          };
        });
        return builtItem;
      },

      // هر قطعه با تشخیص نقش، متریال، نوار و مسیر کامل تولید وارد لیست سفارش می‌شود
      addImportedPartsToOrder: (parts, options = {}) => {
        const s = get();
        const defaultThickness = options.thickness || 18;
        const newItems = parts.map((p, idx) => {
          const t = p.thickness || defaultThickness;
          const mat =
            (p.materialType === 'hdf_back' || p.role === 'back_panel')
              ? s.catalogs.materials.find((m) => m.id === 'fiber_4' || m.thickness <= 6) || s.catalogs.materials[0]
              : p.materialType === 'stone_slab'
                ? s.catalogs.materials.find((m) => m.thickness >= 28) || s.catalogs.materials[0]
                : s.catalogs.materials.find((m) => m.thickness === t) ||
                  s.catalogs.materials.find((m) => m.thickness >= 16 && m.thickness <= 20) ||
                  s.catalogs.materials[0];

          const enrichedPart = {
            ...p,
            thickness: t,
            materialId: p.materialId || mat?.id || 'white_16',
            material: p.material || p.materialLabel || mat?.label,
          };
          const route = generateProductionRoute(enrichedPart);
          enrichedPart.productionRoute = route;
          enrichedPart.nextStation = getNextStation(route);

          const area = (p.length * p.width) / 1_000_000;
          const unitPrice = Math.round(area * (mat?.pricePerSqm || s.basePricePerSqm));
          const qty = p.count || 1;
          const cupHoles = Array.isArray(p.holes) ? p.holes.filter((h) => h.d >= 30 && h.d <= 40).length : 0;
          const hinges = p.role === 'door' ? Math.max(2, cupHoles) * qty : 0;
          const drawers = p.role === 'drawer_front' ? qty : 0;
          const pvcCount = p.features?.pvcEdgesCount ?? 0;
          const pvcMeters = Number((((p.length + p.width) / 1000) * (pvcCount / 2) * qty).toFixed(2));

          return {
            id: `imp_${Date.now()}_${idx}`,
            itemType: 'imported',
            title: p.name || `قطعه ایمپورت ${idx + 1}`,
            source: p.source || 'file',
            width: p.width,
            height: p.length,
            thickness: t,
            materialId: enrichedPart.materialId,
            materialType: p.materialType || 'solid',
            quantity: qty,
            totalArea: area * qty,
            totalHinges: hinges,
            totalDrawers: drawers,
            totalPvc1mm: p.role === 'door' ? 0 : pvcMeters,
            totalPvc2mm: p.role === 'door' ? pvcMeters : 0,
            parts: [enrichedPart],
            unitPrice,
            totalPrice: unitPrice * qty,
          };
        });
        set((state) => ({ orderList: [...newItems, ...state.orderList] }));
      },

      // ثبت درختی پروژه واردشده از اتوکد / 3ds Max / اکسل بر اساس «یونیت مادر» + «قطعات متفرقه»
      // هر یونیت مادر (کافی‌بار، هود، سینک...) به صورت یک ردیف یونیت کامل با لیست برش، یراق بلوم و مراحل تولید ثبت می‌شود
      addImportedProjectToOrder: ({ parts = [], assemblies = [], fileName = '', mode = 'dxf', thickness = 18 } = {}) => {
        if (!parts.length) return;
        const s = get();
        const defaultThickness = thickness || 18;
        const asmMap = new Map((assemblies || []).map((a) => [a.id, a]));

        const enrichPart = (p) => {
          const t = p.thickness || defaultThickness;
          const mat =
            p.materialType === 'hdf_back' || p.role === 'back_panel'
              ? s.catalogs.materials.find((m) => m.id === 'fiber_4' || m.thickness <= 6) || s.catalogs.materials[0]
              : p.materialType === 'stone_slab'
                ? s.catalogs.materials.find((m) => m.thickness >= 28) || s.catalogs.materials[0]
                : s.catalogs.materials.find((m) => m.thickness === t) ||
                  s.catalogs.materials.find((m) => m.thickness >= 16 && m.thickness <= 20) ||
                  s.catalogs.materials[0];

          const enriched = {
            ...p,
            thickness: t,
            materialId: p.materialId || mat?.id || 'white_16',
            material: p.material || p.materialLabel || mat?.label,
            pvc2mm: p.pvc2mm ?? (p.role === 'door' || p.role === 'drawer_front'),
          };
          const route = generateProductionRoute(enriched);
          enriched.productionRoute = route;
          enriched.nextStation = getNextStation(route);
          return { enriched, mat };
        };

        // گروه‌بندی قطعات بر اساس parentUnitId (حفظ ترتیب یونیت‌ها + گروه متفرقه در انتها)
        const groupsMap = new Map();
        parts.forEach((rawPart) => {
          const gid = rawPart.parentUnitId || 'misc';
          if (!groupsMap.has(gid)) {
            const asm = asmMap.get(gid);
            groupsMap.set(gid, {
              id: gid,
              asm,
              unitType: asm?.unitType || rawPart.parentUnitType || 'misc',
              title:
                asm?.title ||
                rawPart.parentUnitTitle ||
                (fileName ? `قطعات نقشه (${fileName})` : 'قطعات متفرقه نقشه'),
              rawParts: [],
            });
          }
          groupsMap.get(gid).rawParts.push(rawPart);
        });

        const now = Date.now();
        const orderItems = [];
        let gIdx = 0;

        groupsMap.forEach((grp) => {
          let totalArea = 0;
          let totalPrice = 0;
          let totalHinges = 0;
          let totalDrawers = 0;
          let totalPvc1mm = 0;
          let totalPvc2mm = 0;

          const enrichedParts = grp.rawParts.map((rp) => {
            const { enriched, mat } = enrichPart(rp);
            const qty = Math.max(1, Number(enriched.count) || 1);
            const area = ((Number(enriched.length) || 0) * (Number(enriched.width) || 0)) / 1_000_000;
            totalArea += area * qty;
            totalPrice += Math.round(area * (mat?.pricePerSqm || s.basePricePerSqm)) * qty;

            const cupHoles = Array.isArray(enriched.holes)
              ? enriched.holes.filter((h) => h.d >= 30 && h.d <= 40).length
              : 0;
            if ((enriched.role === 'door' || enriched.isDoor) && enriched.role !== 'drawer_front') {
              totalHinges += (enriched._hingeCount || Math.max(2, cupHoles)) * qty;
            }
            if (enriched.role === 'drawer_front') {
              totalDrawers += qty;
            }

            const pvcCount = enriched.features?.pvcEdgesCount ?? 0;
            const pvcMeters = Number(
              ((((Number(enriched.length) || 0) + (Number(enriched.width) || 0)) / 1000) * (pvcCount / 2) * qty).toFixed(2),
            );
            if (enriched.role === 'door' || enriched.role === 'drawer_front') {
              totalPvc2mm += pvcMeters;
            } else {
              totalPvc1mm += pvcMeters;
            }
            return enriched;
          });

          const asm = grp.asm;
          const hardwareList = Array.isArray(asm?.hardwareList) && asm.hardwareList.length > 0
            ? asm.hardwareList
            : [
                ...(totalHinges > 0
                  ? [{ id: 'hw_hinge_blum', label: 'لولا گازور آرام‌بند بلوم', qty: totalHinges, unit: 'عدد' }]
                  : []),
                ...(totalDrawers > 0
                  ? [{ id: 'hw_runner_blum', label: 'ریل کشو تاندم بلوم', qty: totalDrawers, unit: 'جفت' }]
                  : []),
              ];

          orderItems.push({
            id: `imp_grp_${now}_${gIdx++}`,
            itemType: asm && grp.unitType !== 'misc' ? 'unit_template' : 'imported',
            unitType: grp.unitType !== 'misc' ? grp.unitType : 'base_standard',
            templateId: UNIT_TYPE_TO_TEMPLATE[grp.unitType] || 'ut_base_standard',
            title: grp.title,
            source: mode,
            sourceFileName: fileName || null,
            width: asm?.width || Math.round(enrichedParts[0]?.width || 600),
            height: asm?.height || Math.round(enrichedParts[0]?.length || 720),
            depth: asm?.depth || 560,
            thickness: asm?.thickness || defaultThickness,
            materialId: enrichedParts[0]?.materialId || 'white_16',
            materialType: enrichedParts[0]?.materialType || 'solid',
            quantity: 1,
            totalArea: Number(totalArea.toFixed(3)),
            totalHinges,
            totalDrawers,
            totalPvc1mm: Number(totalPvc1mm.toFixed(2)),
            totalPvc2mm: Number(totalPvc2mm.toFixed(2)),
            hardwareList,
            accessoriesList: asm?.accessoriesList || [],
            productionSummary: asm?.productionSummary || [],
            parts: enrichedParts,
            unitPrice: totalPrice,
            totalPrice,
          });
        });

        set((state) => ({
          orderList: [...orderItems, ...state.orderList],
          nestingSource: 'all',
          nestingResult: null,
        }));
      },

      // وارد کردن یونیت‌های شناسایی‌شده از نقشه DXF یا مدل 3ds Max مستقیم به چیدمان ۳D/۲D آشپزخانه
      importDxfAssembliesToKitchen: (assemblies = [], opts = {}) => {
        if (!assemblies.length) return;
        const { replace = true } = opts || {};
        const record = shouldRecordHistory(opts);
        const s = get();
        const nextUnits = assemblies.map((asm, idx) => {
          const type = asm.unitType && asm.unitType !== 'misc' ? asm.unitType : 'base_standard';
          const templateId = UNIT_TYPE_TO_TEMPLATE[type] || LUXURY_TEMPLATE_FALLBACK[type] || 'ut_base_standard';
          const tpl = (s.catalogs?.unitTemplates || []).find((t) => t.id === templateId) || {};
          const cat =
            type === 'island' || type === 'curved_island'
              ? 'island'
              : type === 'coffee_bar' || type === 'fridge_box' || type.startsWith('tall_')
                ? 'tall'
                : type === 'hood_unit' || type.startsWith('wall_')
                  ? 'wall'
                  : 'base';
          const w = asm.width || tpl.defaultW || (cat === 'island' ? 1800 : 600);
          const h = asm.height || tpl.defaultH || (cat === 'tall' ? 2150 : cat === 'wall' ? 720 : 850);
          const d = asm.depth || tpl.defaultD || (cat === 'wall' ? 340 : cat === 'island' ? 950 : 560);

          const baseUnit = {
            id: `dxf_unit_${Date.now()}_${idx}`,
            templateId,
            unitType: type,
            category: cat,
            title: asm.title || tpl.label || 'یونیت واردشده',
            frontType: type === 'base_drawers' ? 'drawers' : 'door_double',
            width: w,
            height: h,
            depth: d,
            wallSide: 'back',
            doorStyle: 'flat',
            doorMaterialId: 'oak_18',
            carcassMaterialId: type === 'base_sink' ? 'pvc_16' : 'white_16',
            drawerCount: type === 'base_drawers' || type === 'coffee_bar' ? 3 : 0,
            shelvesCount: type === 'base_sink' ? 0 : cat === 'wall' ? 2 : 1,
          };

          if (type === 'coffee_bar') {
            Object.assign(baseUnit, {
              lowerHeight: Math.round(h * 0.4),
              nicheHeight: Math.round(h * 0.26),
              lowerFrontType: 'drawers',
              upperFrontType: 'door_double',
              hasLedLiner: true,
              hasCupShelf: true,
            });
          } else if (type === 'hood_unit') {
            Object.assign(baseUnit, {
              ductDiameter: 150,
              hasDuctCutout: true,
            });
          } else if (type === 'fridge_box') {
            Object.assign(baseUnit, {
              fridgeWidth: Math.max(600, w - 90),
              fridgeHeight: Math.max(1650, h - 360),
              sideClearance: 25,
              topClearance: 50,
            });
          } else if (type === 'curved_island') {
            Object.assign(baseUnit, {
              planX: 0,
              planY: 1300,
              curvedConfig: {
                shapeType: 'capsule',
                length: w,
                depth: d,
                height: h,
                plinthHeight: 100,
                skinMethod: 'kerf_bend',
                countertopType: 'mdf_double',
              },
            });
          }

          return baseUnit;
        });

        set((state) => ({
          ...studioHistoryPatch(state, null, record),
          wallUnits: replace ? nextUnits : [...state.wallUnits, ...nextUnits],
          selectedWallUnitId: nextUnits[0]?.id || state.selectedWallUnitId,
        }));
      },

      // مدیریت چیدمان ۲D/۳D آشپزخانه (پشتیبانی از کافی‌بار، یخچال، هود، جزیره هلالی/فرم آزاد و یونیت‌های استاندارد)
      addWallUnit: (type, opts) => {
        const s = get();
        const record = shouldRecordHistory(opts);
        const id = 'unit_' + Date.now() + '_' + Math.floor(Math.random() * 100);
        if (type === 'curved_island') {
          const newCurved = {
            id,
            unitType: 'curved_island',
            category: 'island',
            title: 'جزیره هلالی / قوس‌دار',
            width: 2200,
            height: 900,
            depth: 950,
            planX: 0,
            planY: 1250,
            doorStyle: 'fluted',
            doorMaterialId: 'raw_18',
            carcassMaterialId: 'white_16',
            curvedConfig: {
              shapeType: 'capsule',
              length: 2200,
              depth: 950,
              height: 900,
              plinthHeight: 100,
              arcDepth: 260,
              waveAmplitude: 180,
              filletRadius: 240,
              overhangMm: 280,
              ribSpacingMm: 200,
              skinMethod: 'kerf_mdf',
              countertopType: 'mdf_32',
              countertopMaterialId: 'quartz_white',
              finishType: 'polyurethane',
              drawerCount: 3,
              hasToeKickLed: true,
              hasWaterfallSide: false,
              slatMaterialId: 'oak_18',
              skinMaterialId: 'raw_18',
              carcassMaterialId: 'white_16',
            },
          };
          set((state) => ({
            ...studioHistoryPatch(state, null, record),
            wallUnits: [...state.wallUnits, newCurved],
            selectedWallUnitId: id,
          }));
          return;
        }
        const templateId = UNIT_TYPE_TO_TEMPLATE[type] || LUXURY_TEMPLATE_FALLBACK[type] || 'ut_base_standard';
        const tpl = (s.catalogs?.unitTemplates || []).find((t) => t.id === templateId) || {};
        const luxDefaults = LUXURY_UNIT_DEFAULTS[type] || {};
        const resolvedCat = luxDefaults.category || (tpl.category === 'special' ? 'tall' : (tpl.category || 'base'));
        const newUnit = {
          id,
          templateId,
          unitType: type,
          category: resolvedCat,
          title: tpl.label || luxDefaults.title || 'یونیت کابینت',
          frontType: tpl.frontType || luxDefaults.frontType || 'door_double',
          width: tpl.defaultW || luxDefaults.width || 800,
          height: tpl.defaultH || luxDefaults.height || 850,
          depth: tpl.defaultD || luxDefaults.depth || 560,
          wallSide: 'back',
          doorStyle: luxDefaults.doorStyle || 'flat',
          doorMaterialId: luxDefaults.doorMaterialId || 'oak_18',
          carcassMaterialId: luxDefaults.carcassMaterialId || (type === 'base_sink' ? 'pvc_16' : 'white_16'),
          drawerCount: luxDefaults.drawerCount ?? 3,
          shelvesCount: luxDefaults.shelvesCount ?? 1,
          ...luxDefaults,
          ...(type === 'coffee_bar' ? { lowerHeight: 850, nicheHeight: 550, lowerFrontType: 'drawers', upperFrontType: 'door_double', hasLedLiner: true, hasCupShelf: true, doorStyle: 'linea' } : {}),
          ...(type === 'fridge_box' ? { fridgeWidth: 910, fridgeHeight: 1790, sideClearance: 25, topClearance: 50 } : {}),
          ...(type === 'hood_unit' ? { ductDiameter: 150, hasDuctCutout: true, doorOverhang: 30 } : {}),
          ...(type === 'island' ? { overhangDepth: 300, hasWaterfallSides: true, backPanelStyle: 'fluted_panel', doorStyle: 'fluted' } : {}),
        };

        set((state) => ({
          ...studioHistoryPatch(state, null, record),
          wallUnits: [...state.wallUnits, newUnit],
          selectedWallUnitId: id,
        }));
      },

      updateWallUnit: (id, patch, opts) => {
        set((state) => ({
          ...studioHistoryPatch(state, `updateWallUnit:${id}`, shouldRecordHistory(opts)),
          wallUnits: state.wallUnits.map((u) => (u.id === id ? { ...u, ...patch } : u)),
        }));
      },

      // جابه‌جایی ساده یونیت روی همان ردیف دیوار (-1 به چپ، +1 به راست)
      moveWallUnitStep: (id, direction, opts) => {
        const record = shouldRecordHistory(opts);
        set((state) => {
          const idx = state.wallUnits.findIndex((u) => u.id === id);
          if (idx < 0) return state;
          const target = state.wallUnits[idx];
          const isWallGroup = target.category === 'wall';
          const sameWallSide = target.wallSide || 'back';
          // پیدا کردن همسایه قبلی یا بعدی روی همان دیوار و همان ردیف (زمینی vs هوایی)
          const step = direction < 0 ? -1 : 1;
          let neighborIdx = idx + step;
          while (neighborIdx >= 0 && neighborIdx < state.wallUnits.length) {
            const cand = state.wallUnits[neighborIdx];
            const candIsWall = cand.category === 'wall';
            if ((cand.wallSide || 'back') === sameWallSide && candIsWall === isWallGroup && cand.category !== 'island') {
              break;
            }
            neighborIdx += step;
          }
          if (neighborIdx < 0 || neighborIdx >= state.wallUnits.length) return state;
          const next = [...state.wallUnits];
          next[idx] = next[neighborIdx];
          next[neighborIdx] = target;
          return {
            ...studioHistoryPatch(state, `moveWallUnitStep:${id}`, record),
            wallUnits: next,
          };
        });
      },

      nudgeWallUnitGap: (id, deltaMm, opts) => {
        const delta = Number(deltaMm) || 0;
        set((state) => ({
          ...studioHistoryPatch(state, `nudgeWallUnitGap:${id}`, shouldRecordHistory(opts)),
          wallUnits: state.wallUnits.map((u) => {
            if (u.id !== id) return u;
            const cur = Math.max(0, Number(u.gapBeforeMm) || 0);
            const nextGap = Math.max(0, Math.min(2000, Math.round(cur + delta)));
            return { ...u, gapBeforeMm: nextGap };
          }),
        }));
      },

      fillRemainingWallGap: (gapMm, wallSideOrOpts = 'back', maybeOpts) => {
        const wallSide = typeof wallSideOrOpts === 'string' ? wallSideOrOpts : 'back';
        const opts = typeof wallSideOrOpts === 'object' && wallSideOrOpts !== null ? wallSideOrOpts : maybeOpts;
        const w = Math.max(50, Math.round(gapMm));
        const isFiller = w <= 250;
        const newUnit = {
          id: `fill_${Date.now()}`,
          templateId: 'ut_base_standard',
          unitType: 'base_standard',
          category: 'base',
          title: isFiller ? `فیلر پرکننده (${Math.round(w / 10)}cm)` : `یونیت تکمیلی (${Math.round(w / 10)}cm)`,
          frontType: isFiller ? 'door_single' : w >= 650 ? 'door_double' : 'door_single',
          width: w,
          height: 850,
          depth: 560,
          wallSide,
          doorStyle: 'flat',
          doorMaterialId: 'oak_18',
          carcassMaterialId: 'white_16',
        };
        set((state) => ({
          ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
          wallUnits: [...state.wallUnits, newUnit],
          selectedWallUnitId: newUnit.id,
        }));
      },

      loadKitchenSampleLayout: (layoutId, opts) => {
        const found = KITCHEN_SAMPLE_LAYOUTS.find((l) => l.id === layoutId);
        if (!found) return;
        const cloned = found.units.map((u, idx) => ({
          ...u,
          id: `${u.id}_${Date.now()}_${idx}`,
          linkedOrderId: null,
        }));
        set((state) => ({
          ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
          wallUnits: cloned,
          selectedWallUnitId: cloned[1]?.id || cloned[0]?.id || null,
        }));
      },

      registerWallUnitToOrder: (unit, templateIdOverride = null) => {
        const s = get();
        const effectiveScope = String(unit.hardwareScope ?? s.hardwareScope ?? 'WORKSHOP').toUpperCase();
        const isHardwareNone = effectiveScope === 'NONE';
        if (unit.unitType === 'curved_island' || unit.curvedConfig) {
          const spec = buildCurvedIslandSpec(
            {
              ...unit.curvedConfig,
              length: unit.width || unit.curvedConfig?.length || 2200,
              depth: unit.depth || unit.curvedConfig?.depth || 950,
              height: unit.height || unit.curvedConfig?.height || 900,
              title: unit.title,
            },
            s.catalogs
          );
          const curvedParts = isHardwareNone
            ? (spec.parts || []).map((p) => {
                const evalRes = evaluatePartRouting({ ...p, hardwareScope: 'NONE', omitAssembly: true });
                return {
                  ...p,
                  hardwareScope: 'NONE',
                  omitAssembly: true,
                  canonicalStationCodes: evalRes.canonicalStationCodes,
                  productionRoute: evalRes.route,
                  nextStation: getNextStation(evalRes.route),
                };
              })
            : spec.parts;
          const curvedHw = isHardwareNone ? [] : spec.hardwareList;
          const matPrice = s.basePricePerSqm * 1.25; // ضریب پیچیدگی قوس و CNC
          const hwCost = curvedHw.reduce((a, h) => a + h.qty * h.price, 0);
          const unitPrice = Math.round(spec.totals.areaM2 * matPrice + hwCost);
          const existingId = unit.linkedOrderId || null;
          const curvedOrderItem = {
            id: existingId || `curv_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            itemType: 'unit_template',
            unitType: 'curved_island',
            hardwareScope: effectiveScope,
            title: `${unit.title} (${spec.config.shapeType}) ${spec.config.length}×${spec.config.depth}`,
            style: spec.config.skinMethod === 'fluted_slats' ? 'fluted' : 'flat',
            width: spec.config.length,
            height: spec.config.height,
            depth: spec.config.depth,
            thickness: 16,
            materialType: 'solid',
            materialId: spec.config.carcassMaterialId,
            quantity: 1,
            totalArea: spec.totals.areaM2,
            totalHinges: isHardwareNone ? 0 : (curvedHw.find((h) => h.id === 'hw_hinge')?.qty || 0),
            totalDrawers: spec.config.drawerCount || 0,
            totalPvc1mm: 0,
            totalPvc2mm: 0,
            parts: curvedParts,
            hardwareList: curvedHw,
            accessoriesList: spec.accessoriesList,
            productionSummary: spec.productionSummary,
            recipeConfig: { ...spec.config, ...(unit.id ? { id: unit.id } : {}), hardwareScope: effectiveScope },
            unitPrice,
            totalPrice: unitPrice,
          };
          set((state) => {
            const exists = existingId && state.orderList.some((x) => x.id === existingId);
            return {
              orderList: exists
                ? state.orderList.map((x) => (x.id === existingId ? curvedOrderItem : x))
                : [curvedOrderItem, ...state.orderList],
            };
          });
          if (unit.id) {
            s.updateWallUnit(unit.id, { linkedOrderId: curvedOrderItem.id }, { recordHistory: false });
          }
          return curvedOrderItem;
        }
        const tplId = templateIdOverride || unit.templateId || UNIT_TYPE_TO_TEMPLATE[unit.unitType] || 'ut_base_standard';
        const savedItem = s.addUnitFromTemplate(
          tplId,
          {
            ...unit,
            plinthHeight: unit.plinthHeightMm ?? unit.plinthHeight ?? 100,
            backThickness: unit.backThicknessMm ?? unit.backThickness,
            backMaterialId: unit.backMaterialId ?? unit.panelOverrides?.back?.materialId,
            hardwareScope: effectiveScope,
            cncBoring: unit.cncBoring ?? s.cncBoringEnabled ?? false,
          },
          unit.linkedOrderId || null
        );
        if (savedItem) {
          // اتصال یکپارچه SSOT: برش‌ها، حجم منفی، اشکال CNC مثبت/منفی، ستون، ۶ ضلع، کِرو، اریب و مراحل تولید
          const pkg = buildUnitProductionPackage(unit, {
            wallUnits: s.wallUnits,
            roomConfig: s.roomConfig,
            catalogs: s.catalogs,
            hardwareScope: effectiveScope,
            cncBoringEnabled: s.cncBoringEnabled,
            templateIdOverride: tplId,
          });
          set((state) => ({
            orderList: state.orderList.map((o) =>
              o.id === savedItem.id
                ? {
                    ...o,
                    parts: pkg.parts,
                    hardwareList: pkg.hardwareList,
                    columnIntegration: pkg.columnIntegration,
                    booleanCutoutCount: pkg.negativeCutouts.length,
                  }
                : o,
            ),
          }));
          if (unit.id) {
            s.updateWallUnit(unit.id, { linkedOrderId: savedItem.id, templateId: tplId }, { recordHistory: false });
          }
        }
        return get().orderList.find((o) => o.id === savedItem?.id) || savedItem;
      },

      syncKitchenToOrder: () => {
        const s = get();
        s.wallUnits.forEach((unit) => {
          s.registerWallUnitToOrder(unit);
        });

        // محاسبه متراژ صفحه روی کابینت یک‌پارچه و دیوارپوش بین‌کابینتی در سفارش
        const layout = computeKitchenLayout(s.wallUnits, s.roomConfig);
        const surfaceParts = [];
        const ctMat = s.catalogs?.materials?.find((m) => m.id === layout.room.countertopMaterialId);
        const bsMat = s.catalogs?.materials?.find((m) => m.id === layout.room.backsplashMaterialId);
        const WALL_LABELS_FA = {
          back: 'دیوار پشت',
          left: 'دیوار چپ',
          right: 'دیوار راست',
        };

        layout.countertopSegments.forEach((seg, idx) => {
          const len = Math.round(seg.endMm - seg.startMm);
          if (len <= 0) return;
          const wid = Math.round((seg.maxDepth || 560) + COUNTERTOP_FRONT_OVERHANG_MM);
          const hasSink = seg.units.some((u) => u.unitType === 'base_sink');
          const ctCutouts = [];
          seg.units.forEach((su) => {
            const fullU = (s.wallUnits || []).find((u) => u.id === su.id) || su;
            const prod = resolveUnitCncShapesForProduction(fullU);
            (prod.negativeCutouts || [])
              .filter((c) => c.targetPanel === 'countertop')
              .forEach((c) => ctCutouts.push(c));
          });
          const wallSide = seg.wallSide || 'back';
          const wallLabel = WALL_LABELS_FA[wallSide] || WALL_LABELS_FA.back;
          const p = {
            name: `صفحه روی کابینت ${wallLabel} ردیف ${idx + 1}${hasSink ? ' (برش CNC سینک)' : ''}`,
            wallSide,
            surfaceKind: 'countertop',
            count: 1,
            length: len,
            width: wid,
            thickness: 32,
            materialId: layout.room.countertopMaterialId || 'marble_black',
            materialType: 'stone_slab',
            material: ctMat?.label || 'اسلب سنگ / کوارتز',
            role: 'countertop',
            isCnc: hasSink || ctCutouts.length > 0,
            ...(ctCutouts.length > 0 ? { cutouts: ctCutouts } : {}),
            features: { hasCNC: hasSink || ctCutouts.length > 0, cncType: 'stone_contour', pvcEdgesCount: 0, hasMiter45: true, hasBackGroove: false, hasHingeDrill: false },
          };
          p.productionRoute = generateProductionRoute(p);
          p.nextStation = getNextStation(p.productionRoute);
          surfaceParts.push(p);
        });

        if (layout.room.backsplashEnabled) {
          const bsSegments =
            layout.countertopSegments.length > 0
              ? layout.countertopSegments
              : computeKitchenLayout(s.wallUnits, { ...s.roomConfig, countertopEnabled: true }).countertopSegments;
          bsSegments.forEach((seg, idx) => {
            const len = Math.round(seg.endMm - seg.startMm);
            if (len <= 0) return;
            const wallSide = seg.wallSide || 'back';
            const wallLabel = WALL_LABELS_FA[wallSide] || WALL_LABELS_FA.back;
            const p = {
              name: `دیوارپوش بین‌کابینتی ${wallLabel} ردیف ${idx + 1} (Backsplash)`,
              wallSide,
              surfaceKind: 'backsplash',
              count: 1,
              length: len,
              width: 620,
              thickness: 18,
              materialId: layout.room.backsplashMaterialId || 'quartz_white',
              materialType: 'stone_slab',
              material: bsMat?.label || 'اسلب بین‌کابینتی',
              role: 'countertop',
              isCnc: true,
              features: { hasCNC: true, cncType: 'stone_contour', pvcEdgesCount: 0, hasMiter45: false, hasBackGroove: false, hasHingeDrill: false },
            };
            p.productionRoute = generateProductionRoute(p);
            p.nextStation = getNextStation(p.productionRoute);
            surfaceParts.push(p);
          });
        }

        // افزودن تاج، پاخور، پنل نمای انتهایی (با فارسی‌بُر ۴۵ درجه) و متراژ لاین نوری LED به لیست سفارش
        const trimSpecs = computeTrimAndMiterSpecs(layout, s.wallUnits, layout.room);
        const ledMetrics = computeLedGrooveMetrics(s.wallUnits);
        trimSpecs.trimParts.forEach((tp) => {
          const p = {
            ...tp,
            length: tp.w,
            width: tp.h,
            count: tp.qty || 1,
            surfaceKind: tp.partType,
            features: { hasCNC: Boolean(tp.hasMiter45), hasMiter45: Boolean(tp.hasMiter45), pvcEdgesCount: 4 },
          };
          p.productionRoute = generateProductionRoute(p);
          p.nextStation = getNextStation(p.productionRoute);
          surfaceParts.push(p);
        });
        if (ledMetrics.totalMeters > 0) {
          const ledPart = {
            id: 'kitchen_led_groove_summary',
            name: `شیار لاین نوری LED (${ledMetrics.totalMeters} متر طول)`,
            surfaceKind: 'led_groove',
            length: Math.round(ledMetrics.totalMeters * 1000),
            width: 17,
            thickness: 8,
            count: 1,
            materialId: 'led_profile',
            features: { hasCNC: true, cncType: 'led_groove' },
            meta: ledMetrics,
          };
          ledPart.productionRoute = generateProductionRoute(ledPart);
          ledPart.nextStation = getNextStation(ledPart.productionRoute);
          surfaceParts.push(ledPart);
        }

        if (surfaceParts.length > 0) {
          const totalArea = Number(surfaceParts.reduce((a, p) => a + (p.length * p.width) / 1_000_000, 0).toFixed(3));
          const ctRate = ctMat?.pricePerSqm || 5200000;
          const bsRate = bsMat?.pricePerSqm || ctRate;
          const totalPrice = Math.round(
            surfaceParts.reduce((sum, p) => {
              const area = (p.length * p.width) / 1_000_000;
              return sum + area * (p.surfaceKind === 'backsplash' ? bsRate : ctRate);
            }, 0),
          );
          const surfaceOrderItem = {
            id: 'kitchen_room_surfaces',
            itemType: 'unit_template',
            unitType: 'room_surfaces',
            title: `صفحه روی کابینت و بین‌کابینتی پروژه (${totalArea} m²)`,
            width: Math.round(layout.backSpanMm),
            height: 620,
            depth: 600,
            thickness: 32,
            materialId: layout.room.countertopMaterialId || 'marble_black',
            materialType: 'stone_slab',
            quantity: 1,
            totalArea,
            totalHinges: 0,
            totalDrawers: 0,
            totalPvc1mm: 0,
            totalPvc2mm: 0,
            parts: surfaceParts,
            unitPrice: totalPrice,
            totalPrice,
          };
          set((state) => {
            const exists = state.orderList.some((x) => x.id === 'kitchen_room_surfaces');
            return {
              orderList: exists
                ? state.orderList.map((x) => (x.id === 'kitchen_room_surfaces' ? surfaceOrderItem : x))
                : [surfaceOrderItem, ...state.orderList],
            };
          });
        }
      },

      // مدیریت موانع تاسیساتی یونیت (لوله گاز، آب، ستون و پریز)
      addUnitUtility: (unitId, kindOrOpts = 'gas_pipe', maybeOpts) => {
        const kind = typeof kindOrOpts === 'string' ? kindOrOpts : 'gas_pipe';
        const opts = typeof kindOrOpts === 'object' && kindOrOpts !== null ? kindOrOpts : maybeOpts;
        const defaults = {
          gas_pipe: { orient: 'vertical', offsetFromLeftMm: 60, offsetFromBottomMm: 400, sizeMm: 40, depthMm: 50 },
          water_pipe: { orient: 'vertical', offsetFromLeftMm: 200, offsetFromBottomMm: 350, sizeMm: 60, depthMm: 70 },
          pillar: { orient: 'vertical', offsetFromLeftMm: 0, offsetFromBottomMm: 0, sizeMm: 180, depthMm: 180 },
          outlet: { orient: 'vertical', offsetFromLeftMm: 350, offsetFromBottomMm: 1050, sizeMm: 80, depthMm: 80 },
        };
        const base = defaults[kind] || defaults.gas_pipe;
        set((state) => {
          if (!(state.wallUnits || []).some((u) => u.id === unitId)) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            wallUnits: state.wallUnits.map((u) => {
              if (u.id !== unitId) return u;
              const list = Array.isArray(u.utilities) ? u.utilities : [];
              return {
                ...u,
                utilities: [...list, { id: `ut_${Date.now()}_${list.length}`, kind, ...base }],
              };
            }),
          };
        });
      },

      updateUnitUtility: (unitId, utilityId, patch, opts) => {
        set((state) => {
          if (!(state.wallUnits || []).some((u) => u.id === unitId)) return state;
          return {
            ...studioHistoryPatch(state, `updateUnitUtility:${unitId}:${utilityId}`, shouldRecordHistory(opts)),
            wallUnits: state.wallUnits.map((u) => {
              if (u.id !== unitId) return u;
              return {
                ...u,
                utilities: (u.utilities || []).map((ut) => (ut.id === utilityId ? { ...ut, ...patch } : ut)),
              };
            }),
          };
        });
      },

      removeUnitUtility: (unitId, utilityId, opts) => {
        set((state) => {
          if (!(state.wallUnits || []).some((u) => u.id === unitId)) return state;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            wallUnits: state.wallUnits.map((u) => {
              if (u.id !== unitId) return u;
              return {
                ...u,
                utilities: (u.utilities || []).filter((ut) => ut.id !== utilityId),
              };
            }),
          };
        });
      },

      // بارگذاری تنبل (Lazy) و کش‌شده ۵۰۰ طرح آماده برای فقط یک دسته‌بندی درخواستی
      ensureCategoryDesignsLoaded: (categoryId) => {
        const s = get();
        const resolved = resolveDesignCategoryId(categoryId || 'full_kitchen');
        const alreadyLoaded =
          Array.isArray(s.loadedDesignCategories) &&
          s.loadedDesignCategories.includes(resolved);
        if (alreadyLoaded) {
          return (s.readyDesigns || []).filter((d) => d.categoryId === resolved);
        }

        const catDesigns = getCategoryReadyDesigns(resolved, s.designCategories || DEFAULT_DESIGN_CATEGORIES, {
          userDesigns: s.userDesigns || [],
          designOverrides: s.designOverrides || {},
          deletedDesignIds: s.deletedDesignIds || [],
        });

        set((state) => {
          const prevLoaded = Array.isArray(state.loadedDesignCategories) ? state.loadedDesignCategories : [];
          if (prevLoaded.includes(resolved)) return state;
          const others = (state.readyDesigns || []).filter((d) => d.categoryId !== resolved);
          return {
            loadedDesignCategories: [...prevLoaded, resolved],
            readyDesigns: [...others, ...catDesigns],
          };
        });
        return catDesigns;
      },

      // مدیریت کامل دسته‌بندی‌ها و طرح‌های آماده (افزودن، ویرایش، شخصی‌سازی و ذخیره دلتا بدون پر شدن localStorage یا RAM)
      addDesignCategory: (label) => {
        const clean = String(label || '').trim();
        if (!clean) return null;
        const newCat = { id: `cat_${Date.now()}`, label: clean, unitType: 'base_standard' };
        set((state) => ({
          designCategories: [...(state.designCategories || DEFAULT_DESIGN_CATEGORIES), newCat],
        }));
        return newCat;
      },

      renameDesignCategory: (categoryId, newLabel) => {
        const clean = String(newLabel || '').trim();
        if (!clean) return;
        set((state) => ({
          designCategories: (state.designCategories || DEFAULT_DESIGN_CATEGORIES).map((c) =>
            c.id === categoryId ? { ...c, label: clean } : c
          ),
        }));
      },

      deleteDesignCategory: (categoryId) => {
        set((state) => {
          const remaining = (state.designCategories || DEFAULT_DESIGN_CATEGORIES).filter((c) => c.id !== categoryId);
          if (remaining.length === 0) return state;
          const nextUser = (state.userDesigns || []).filter((d) => d.categoryId !== categoryId);
          return {
            designCategories: remaining,
            userDesigns: nextUser,
            loadedDesignCategories: (state.loadedDesignCategories || []).filter((id) => id !== categoryId),
            readyDesigns: (state.readyDesigns || []).filter((d) => d.categoryId !== categoryId),
          };
        });
      },

      // ذخیره طراحی فعلی به عنوان طرح آماده در هر دسته‌بندی + حذف/بروزرسانی/شخصی‌سازی طرح‌ها
      saveCurrentAsDesign: ({ title, categoryId = 'coffee_bar', scope = 'unit', unitId = null }) => {
        const s = get();
        const id = `des_${Date.now()}`;
        const code = `KD-${String((s.userDesigns || []).length + 1).padStart(2, '0')}`;
        let newDesign = null;

        if (scope === 'kitchen') {
          const units = s.wallUnits.map((u) => ({ ...u, linkedOrderId: null }));
          const prod = summarizeDesignProduction({ units });
          newDesign = {
            id,
            code,
            isCustom: true,
            categoryId: categoryId || 'full_kitchen',
            scope: 'kitchen',
            title: title?.trim() || `آشپزخانه آماده ${code}`,
            shortLabel: title?.trim() || `آشپزخانه آماده ${code}`,
            skinLabel: `${units.length} یونیت • ثبت‌شده از پروژه فعلی`,
            width: s.roomConfig?.backWallMm || 4200,
            height: s.roomConfig?.ceilingHeightMm || 2800,
            depth: 600,
            stageCount: prod.stageCount,
            productionShort: prod.stageShort,
            units,
            roomConfig: { ...(s.roomConfig || DEFAULT_ROOM_CONFIG) },
          };
        } else {
          const target = s.wallUnits.find((u) => u.id === (unitId || s.selectedWallUnitId)) || s.wallUnits[0];
          if (!target) return null;
          const unitSpec = { ...target, linkedOrderId: null };
          const prod = summarizeDesignProduction(unitSpec);
          newDesign = {
            id,
            code,
            isCustom: true,
            categoryId,
            scope: 'unit',
            title: title?.trim() || target.title,
            shortLabel: title?.trim() || target.title,
            skinLabel: `${Math.round((target.width || 800) / 10)}×${Math.round((target.height || 850) / 10)}×${Math.round((target.depth || 560) / 10)} cm`,
            baseMode: target.baseMode || 'legs_plinth',
            backType: target.backType || 'fiber_4',
            handleStyle: target.handleStyle || 'bar',
            coffeeStyle: target.coffeeStyle || null,
            unitType: target.unitType,
            templateId: target.templateId,
            width: target.width,
            height: target.height,
            depth: target.depth,
            stageCount: prod.stageCount,
            productionShort: prod.stageShort,
            unitSpec,
          };
        }

        set((state) => ({
          userDesigns: [newDesign, ...(state.userDesigns || [])],
          readyDesigns: [newDesign, ...(state.readyDesigns || []).filter((d) => d.id !== newDesign.id)],
        }));
        return newDesign;
      },

      deleteReadyDesign: (designId) => {
        set((state) => {
          const nextUser = (state.userDesigns || []).filter((d) => d.id !== designId);
          const nextDeleted = state.deletedDesignIds?.includes(designId)
            ? state.deletedDesignIds
            : [...(state.deletedDesignIds || []), designId];
          const nextOverrides = { ...(state.designOverrides || {}) };
          delete nextOverrides[designId];
          return {
            userDesigns: nextUser,
            deletedDesignIds: nextDeleted,
            designOverrides: nextOverrides,
            readyDesigns: (state.readyDesigns || []).filter((d) => d.id !== designId),
          };
        });
      },

      deleteCustomDesign: (designId) => {
        get().deleteReadyDesign(designId);
      },

      updateReadyDesign: (designId, patch) => {
        set((state) => {
          const existing =
            (state.readyDesigns || []).find((d) => d.id === designId) ||
            (state.userDesigns || []).find((d) => d.id === designId);
          if (!existing || !patch) return state;

          const prevOverride = state.designOverrides?.[designId] || {};
          const mergedUnitSpec = patch.unitSpec
            ? { ...(existing.unitSpec || {}), ...(prevOverride.unitSpec || {}), ...patch.unitSpec }
            : prevOverride.unitSpec || existing.unitSpec;

          const normalizedPatch = {
            ...prevOverride,
            ...patch,
            ...(patch.title !== undefined && patch.shortLabel === undefined ? { shortLabel: patch.title } : {}),
            ...(mergedUnitSpec ? { unitSpec: mergedUnitSpec } : {}),
            ...(mergedUnitSpec?.width !== undefined ? { width: mergedUnitSpec.width } : {}),
            ...(mergedUnitSpec?.height !== undefined ? { height: mergedUnitSpec.height } : {}),
            ...(mergedUnitSpec?.depth !== undefined ? { depth: mergedUnitSpec.depth } : {}),
            ...(mergedUnitSpec?.baseMode !== undefined ? { baseMode: mergedUnitSpec.baseMode } : {}),
            ...(mergedUnitSpec?.backType !== undefined ? { backType: mergedUnitSpec.backType } : {}),
            ...(mergedUnitSpec?.handleStyle !== undefined ? { handleStyle: mergedUnitSpec.handleStyle } : {}),
            ...(mergedUnitSpec?.coffeeStyle !== undefined ? { coffeeStyle: mergedUnitSpec.coffeeStyle } : {}),
          };

          const applyToItem = (item) => {
            if (item.id !== designId) return item;
            const merged = {
              ...item,
              ...normalizedPatch,
              isCustomized: true,
              ...(mergedUnitSpec ? { unitSpec: mergedUnitSpec } : {}),
            };
            const prod = summarizeDesignProduction(merged.scope === 'kitchen' ? merged : mergedUnitSpec || merged);
            merged.stageCount = prod.stageCount;
            merged.productionShort = prod.stageShort;
            return merged;
          };

          const nextOverrides = { ...(state.designOverrides || {}), [designId]: normalizedPatch };
          return {
            designOverrides: nextOverrides,
            userDesigns: (state.userDesigns || []).map(applyToItem),
            readyDesigns: (state.readyDesigns || []).map(applyToItem),
          };
        });
      },

      resetReadyDesigns: () => {
        clearCategoryReadyDesignsCache();
        set({
          designCategories: DEFAULT_DESIGN_CATEGORIES,
          userDesigns: [],
          designOverrides: {},
          deletedDesignIds: [],
          loadedDesignCategories: [],
          readyDesigns: [],
        });
      },

      applyCatalogDesign: (design, opts = {}) => {
        if (!design) return;
        const { replaceKitchen = true } = opts || {};
        const record = shouldRecordHistory(opts);
        if (design.scope === 'kitchen' && Array.isArray(design.units)) {
          const cloned = design.units.map((u, idx) => ({
            ...u,
            id: `${u.id || 'u'}_${Date.now()}_${idx}`,
            linkedOrderId: null,
          }));
          set((state) => ({
            ...studioHistoryPatch(state, null, record),
            wallUnits: replaceKitchen ? cloned : [...state.wallUnits, ...cloned],
            ...(replaceKitchen ? { cadEntities: [] } : {}),
            roomConfig: design.roomConfig ? withRoomDefaults(design.roomConfig) : state.roomConfig,
            selectedWallUnitId: cloned[0]?.id || state.selectedWallUnitId,
          }));
          return;
        }
        const spec = design.unitSpec || {};
        const newUnit = {
          ...spec,
          id: `lib_${Date.now()}_${Math.floor(Math.random() * 100)}`,
          title: design.shortLabel || spec.title || design.title,
          wallSide: spec.wallSide || 'back',
          linkedOrderId: null,
        };
        set((state) => ({
          ...studioHistoryPatch(state, null, record),
          wallUnits: [...state.wallUnits, newUnit],
          selectedWallUnitId: newUnit.id,
        }));
      },

      // استودیو ترسیم اتوکد ۲D (افزودن، ویرایش، تاریخچه Undo/Redo و تبدیل به کابینت ۳D / برش)
      addCadEntity: (entity, opts) => {
        if (!entity) return null;
        const record = shouldRecordHistory(opts);
        const created = { ...entity, id: entity.id || createCadId(entity.type || 'cad') };
        set((state) => ({
          ...studioHistoryPatch(state, null, record),
          ...(record
            ? { cadHistoryPast: [...(state.cadHistoryPast || []).slice(-39), state.cadEntities || []], cadHistoryFuture: [] }
            : {}),
          cadEntities: [...(state.cadEntities || []), created],
        }));
        return created;
      },

      addSkewWallFromTriangle: ({
        aMm,
        bMm,
        diagMm,
        originX = 0,
        originY = WALL_BACK_INNER_Y_MM,
        thicknessMm = WALL_THICKNESS_MM,
        wallLengthMm,
      } = {}, opts) => {
        const tri = solveCornerTriangle(aMm, bMm, diagMm);
        if (!tri) return null;
        const lenNum = Number(wallLengthMm);
        const len = Number.isFinite(lenNum) && lenNum > 0 ? lenNum : Number(bMm);
        if (!Number.isFinite(len) || len <= 0) return null;
        const ox = Number.isFinite(Number(originX)) ? Number(originX) : 0;
        const oy = Number.isFinite(Number(originY)) ? Number(originY) : WALL_BACK_INNER_Y_MM;
        const thkNum = Number(thicknessMm);
        const thk = Number.isFinite(thkNum) && thkNum > 0 ? thkNum : WALL_THICKNESS_MM;
        const x2 = ox + len * Math.cos(tri.angleRad);
        const y2 = oy + len * Math.sin(tri.angleRad);
        const entity = get().addCadEntity(
          {
            type: 'wall',
            layer: 'walls',
            x1: ox,
            y1: oy,
            x2,
            y2,
            thicknessMm: thk,
          },
          opts,
        );
        return {
          entity,
          angleDeg: tri.angleDeg,
          skewDeg: tri.skewDeg,
          angleRad: tri.angleRad,
        };
      },

      updateCadEntity: (id, patch, recordHistory = true) => {
        const record = shouldRecordHistory(recordHistory);
        set((state) => {
          const prev = state.cadEntities || [];
          const next = prev.map((e) => (e.id === id ? { ...e, ...patch } : e));
          return {
            ...studioHistoryPatch(state, `updateCadEntity:${id}`, record),
            ...(record
              ? { cadHistoryPast: [...(state.cadHistoryPast || []).slice(-39), prev], cadHistoryFuture: [] }
              : {}),
            cadEntities: next,
          };
        });
      },

      recordCadSnapshot: () => {
        set((state) => ({
          ...studioHistoryPatch(state, null, true),
          cadHistoryPast: [...(state.cadHistoryPast || []).slice(-39), state.cadEntities || []],
          cadHistoryFuture: [],
        }));
      },

      removeCadEntities: (ids = [], opts) => {
        const dropSet = new Set(ids);
        if (dropSet.size === 0) return;
        const record = shouldRecordHistory(opts);
        set((state) => {
          const prev = state.cadEntities || [];
          if (!prev.some((e) => dropSet.has(e.id))) return state;
          return {
            ...studioHistoryPatch(state, null, record),
            ...(record
              ? { cadHistoryPast: [...(state.cadHistoryPast || []).slice(-39), prev], cadHistoryFuture: [] }
              : {}),
            cadEntities: prev.filter((e) => !dropSet.has(e.id)),
          };
        });
      },

      clearCadEntities: (opts) => {
        const record = shouldRecordHistory(opts);
        set((state) => ({
          ...studioHistoryPatch(state, null, record),
          ...(record
            ? { cadHistoryPast: [...(state.cadHistoryPast || []).slice(-39), state.cadEntities || []], cadHistoryFuture: [] }
            : {}),
          cadEntities: [],
        }));
      },

      undoCad: () => {
        set((state) => {
          const past = state.cadHistoryPast || [];
          if (past.length === 0) return state;
          const prev = past[past.length - 1];
          return {
            cadHistoryPast: past.slice(0, -1),
            cadHistoryFuture: [state.cadEntities || [], ...(state.cadHistoryFuture || []).slice(0, 39)],
            cadEntities: prev,
          };
        });
      },

      redoCad: () => {
        set((state) => {
          const future = state.cadHistoryFuture || [];
          if (future.length === 0) return state;
          const next = future[0];
          return {
            cadHistoryPast: [...(state.cadHistoryPast || []).slice(-39), state.cadEntities || []],
            cadHistoryFuture: future.slice(1),
            cadEntities: next,
          };
        });
      },

      convertCadEntityToUnit: (entityId, unitTypeOrOpts = 'base_standard', maybeOpts) => {
        const unitType = typeof unitTypeOrOpts === 'string' ? unitTypeOrOpts : 'base_standard';
        const opts = typeof unitTypeOrOpts === 'object' && unitTypeOrOpts !== null ? unitTypeOrOpts : maybeOpts;
        const state = get();
        const ent = (state.cadEntities || []).find((e) => e.id === entityId);
        const layout = computeKitchenLayout(state.wallUnits || [], state.roomConfig || DEFAULT_ROOM_CONFIG);
        const unit = cadEntityToKitchenUnit(ent, unitType, layout);
        if (!unit) return null;
        set((st) => ({
          ...studioHistoryPatch(st, null, shouldRecordHistory(opts)),
          wallUnits: [...st.wallUnits, unit],
          selectedWallUnitId: unit.id,
        }));
        return unit;
      },

      sendCadEntitiesToNesting: (entityIds = null) => {
        const state = get();
        const target = Array.isArray(entityIds) && entityIds.length > 0
          ? (state.cadEntities || []).filter((e) => entityIds.includes(e.id))
          : state.cadEntities || [];
        const parts = cadEntitiesToCutParts(target);
        if (parts.length === 0) return 0;
        set({
          quickEntryParts: parts,
          nestingSource: 'quick',
          activeTab: 'nesting',
        });
        return parts.length;
      },

      /**
       * افزودن یک یونیت (یا unitSpec یک طرح آماده) به آشپزخانه فعلی بدون پاک کردن یونیت‌های موجود،
       * جانمایی هوشمند روی دیوار مناسب و ثبت هم‌زمان در لیست سفارش.
       */
      addUnitToCurrentKitchen: (unitSpecOrDesign, opts) => {
        if (!unitSpecOrDesign || typeof unitSpecOrDesign !== 'object') return null;
        const record = shouldRecordHistory(opts);
        const s = get();

        // اگر طرح آشپزخانه کامل پاس داده شد، بدون پاک کردن یونیت‌های فعلی، یونیت‌های آن را اضافه کن
        if (unitSpecOrDesign.scope === 'kitchen' && Array.isArray(unitSpecOrDesign.units)) {
          if (record && unitSpecOrDesign.units.length > 0) {
            get().recordStudioSnapshot();
          }
          const addedUnits = [];
          unitSpecOrDesign.units.forEach((rawU) => {
            const added = get().addUnitToCurrentKitchen(rawU, { recordHistory: false });
            if (added) addedUnits.push(added);
          });
          if (addedUnits[0]) {
            set({ selectedWallUnitId: addedUnits[0].id });
          }
          return addedUnits[0] || null;
        }

        const spec = unitSpecOrDesign.unitSpec
          ? { ...unitSpecOrDesign.unitSpec }
          : { ...unitSpecOrDesign };

        const unitType = spec.unitType || 'base_standard';
        const templateId =
          spec.templateId ||
          UNIT_TYPE_TO_TEMPLATE[unitType] ||
          LUXURY_TEMPLATE_FALLBACK[unitType] ||
          'ut_base_standard';
        const tpl = (s.catalogs?.unitTemplates || []).find((t) => t.id === templateId) || {};
        const isIsland =
          spec.category === 'island' ||
          spec.wallSide === 'island' ||
          spec.wall === 'island' ||
          unitType === 'island' ||
          unitType === 'curved_island' ||
          unitType === 'island_l_shape';
        const category = isIsland
          ? 'island'
          : spec.category ||
            (tpl.category === 'special' ? 'tall' : tpl.category) ||
            (unitType.startsWith('wall_') || unitType === 'hood_unit'
              ? 'wall'
              : unitType.startsWith('tall_') || unitType === 'coffee_bar' || unitType === 'coffee_bar_arched' || unitType === 'fridge_box'
                ? 'tall'
                : 'base');
        const width = Math.max(150, Number(spec.width) || tpl.defaultW || (isIsland ? 1800 : 800));
        const height = Math.max(200, Number(spec.height) || tpl.defaultH || (category === 'wall' ? 720 : category === 'tall' ? 2150 : 850));
        const depth = Math.max(150, Number(spec.depth) || tpl.defaultD || (category === 'wall' ? 340 : isIsland ? 950 : 560));

        // انتخاب خودکار دیوار مناسب بر اساس فضای آزاد باقی‌مانده
        let chosenWall = spec.wall || spec.wallSide || null;
        if (isIsland) {
          chosenWall = 'island';
        } else if (chosenWall !== 'back' && chosenWall !== 'left' && chosenWall !== 'right') {
          const layout = computeKitchenLayout(s.wallUnits || [], s.roomConfig || DEFAULT_ROOM_CONFIG);
          const shape = layout.effectiveShape || s.roomConfig?.shape || 'straight';
          if (category === 'wall') {
            const wallUsed = (side) =>
              (s.wallUnits || [])
                .filter((u) => u.category === 'wall' && (u.wallSide || 'back') === side)
                .reduce((acc, u) => acc + (Number(u.width) || 600) + Math.max(0, Number(u.gapBeforeMm) || 0), 0);
            const backFree = (layout.room.backWallMm || 4200) - wallUsed('back');
            const leftFree = (layout.room.leftWallMm || 2800) - 320 - wallUsed('left');
            const rightFree = (layout.room.rightWallMm || 2800) - 320 - wallUsed('right');
            if (backFree >= width) chosenWall = 'back';
            else if ((shape === 'l_shape' || shape === 'u_shape') && leftFree >= width) chosenWall = 'left';
            else if (shape === 'u_shape' && rightFree >= width) chosenWall = 'right';
            else chosenWall = 'back';
          } else {
            if ((layout.remainingBackWallMm ?? 0) >= width) chosenWall = 'back';
            else if ((shape === 'l_shape' || shape === 'u_shape') && (layout.remainingLeftWallMm ?? 0) >= width) chosenWall = 'left';
            else if (shape === 'u_shape' && (layout.remainingRightWallMm ?? 0) >= width) chosenWall = 'right';
            else chosenWall = 'back';
          }
        }

        const existingIslands = (s.wallUnits || []).filter((u) => u.category === 'island');
        const effectiveScope = spec.hardwareScope ?? s.hardwareScope ?? 'WORKSHOP';
        const newId = `unit_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const newUnit = {
          ...spec,
          id: newId,
          templateId,
          unitType,
          category,
          title: unitSpecOrDesign.shortLabel || spec.title || unitSpecOrDesign.title || tpl.label || 'یونیت کابینت',
          width,
          height,
          depth,
          wallSide: chosenWall,
          hardwareScope: effectiveScope,
          cncBoring: spec.cncBoring ?? s.cncBoringEnabled ?? false,
          ...(String(effectiveScope).toUpperCase() === 'NONE' ? { handleStyle: 'none' } : {}),
          ...(isIsland
            ? {
                planX: spec.planX ?? existingIslands.length * 400,
                planY: spec.planY ?? 1250 + existingIslands.length * 250,
              }
            : {}),
          linkedOrderId: null,
        };
        delete newUnit.wall;

        set((state) => ({
          ...studioHistoryPatch(state, null, record),
          wallUnits: [...(state.wallUnits || []), newUnit],
          selectedWallUnitId: newId,
        }));

        get().registerWallUnitToOrder(newUnit);
        return get().wallUnits.find((u) => u.id === newId) || newUnit;
      },

      /**
       * ویرایش اختصاصی مشخصات درب یک یونیت در آشپزخانه + بازسازی هم‌زمان آیتم سفارش مرتبط
       */
      updateWallUnitDoor: (unitId, doorPatch = {}, opts) => {
        if (!unitId || !doorPatch || typeof doorPatch !== 'object') return null;
        const ALLOWED_DOOR_KEYS = [
          'doorStyle',
          'doorMaterialId',
          'finishId',
          'overlayMode',
          'handleStyle',
          'color',
          'doorColorHex',
          'ralCode',
          'ralNameFa',
          'colorAssignMode',
          'doorPattern',
          'doorModelCode',
          'grainDirection',
          'hingeSide',
          'doorSwing',
          'doorCount',
          'liftHardware',
          'doorCorners',
          'requiresVeneerPress',
          'frameWidth',
          'innerFrameWidth',
          'bevelSize',
          'fluteSpacing',
          'patternParams',
        ];
        const filteredPatch = {};
        ALLOWED_DOOR_KEYS.forEach((k) => {
          if (doorPatch[k] !== undefined) filteredPatch[k] = doorPatch[k];
        });
        if (filteredPatch.doorPattern !== undefined && filteredPatch.doorStyle === undefined) {
          filteredPatch.doorStyle = filteredPatch.doorPattern;
        }
        if (filteredPatch.color !== undefined && filteredPatch.doorColorHex === undefined) {
          filteredPatch.doorColorHex = filteredPatch.color || null;
        }
        if (Object.keys(filteredPatch).length === 0) {
          return get().wallUnits.find((u) => u.id === unitId) || null;
        }

        let updatedUnit = null;
        set((state) => {
          if (!(state.wallUnits || []).some((u) => u.id === unitId)) return state;
          return {
            ...studioHistoryPatch(state, `updateWallUnitDoor:${unitId}`, shouldRecordHistory(opts)),
            wallUnits: (state.wallUnits || []).map((u) => {
              if (u.id !== unitId) return u;
              updatedUnit = { ...u, ...filteredPatch };
              return updatedUnit;
            }),
          };
        });

        if (!updatedUnit) return null;

        const st = get();
        const linkedOrder =
          (updatedUnit.linkedOrderId && st.orderList.find((o) => o.id === updatedUnit.linkedOrderId)) ||
          st.orderList.find((o) => o.recipeConfig?.id === unitId);
        if (linkedOrder) {
          const unitWithLink = updatedUnit.linkedOrderId
            ? updatedUnit
            : { ...updatedUnit, linkedOrderId: linkedOrder.id };
          st.registerWallUnitToOrder(unitWithLink);
        }
        return get().wallUnits.find((u) => u.id === unitId) || updatedUnit;
      },

      /**
       * ویرایش ابعاد، ساختار بدنه، طبقات/کشو و تنظیمات مهندسی یک یونیت + بازسازی هم‌زمان آیتم سفارش مرتبط
       */
      updateWallUnitDetails: (unitId, patch = {}, opts) => {
        if (!unitId || !patch || typeof patch !== 'object') return null;
        const nextPatch = { ...patch };
        if (nextPatch.width !== undefined) {
          nextPatch.width = Math.max(150, Math.min(3600, Math.round(Number(nextPatch.width) || 600)));
        }
        if (nextPatch.height !== undefined) {
          nextPatch.height = Math.max(200, Math.min(3000, Math.round(Number(nextPatch.height) || 850)));
        }
        if (nextPatch.depth !== undefined) {
          nextPatch.depth = Math.max(150, Math.min(1600, Math.round(Number(nextPatch.depth) || 560)));
        }
        if (nextPatch.shelvesCount !== undefined) {
          nextPatch.shelvesCount = Math.max(0, Math.min(8, Math.round(Number(nextPatch.shelvesCount) || 0)));
        }
        if (nextPatch.drawerCount !== undefined) {
          nextPatch.drawerCount = Math.max(0, Math.min(8, Math.round(Number(nextPatch.drawerCount) || 0)));
        }
        if (nextPatch.plinthHeightMm !== undefined) {
          nextPatch.plinthHeightMm = Math.max(0, Math.min(300, Math.round(Number(nextPatch.plinthHeightMm) || 0)));
        }
        if (nextPatch.rotationDeg !== undefined) {
          nextPatch.rotationDeg = ((Number(nextPatch.rotationDeg) || 0) % 360 + 360) % 360;
        }
        if (nextPatch.backThicknessMm !== undefined) {
          nextPatch.backThicknessMm = Math.max(3, Math.min(25, Math.round(Number(nextPatch.backThicknessMm) || 4)));
        }
        if (nextPatch.serviceVoidMm !== undefined) {
          nextPatch.serviceVoidMm = Math.max(0, Math.min(200, Math.round(Number(nextPatch.serviceVoidMm) || 0)));
        }
        if (nextPatch.backConstruction === 'overlay') {
          nextPatch.backConstruction = 'overlay_nailed';
        }
        if (nextPatch.backGrooveDepthMm !== undefined) {
          nextPatch.backGrooveDepthMm = Math.max(4, Math.min(18, Math.round(Number(nextPatch.backGrooveDepthMm) || 8)));
        }
        if (nextPatch.backGrooveOffsetMm !== undefined) {
          nextPatch.backGrooveOffsetMm = Math.max(4, Math.min(40, Math.round(Number(nextPatch.backGrooveOffsetMm) || 16)));
        }

        let updatedUnit = null;
        set((state) => {
          if (!(state.wallUnits || []).some((u) => u.id === unitId)) return state;
          return {
            ...studioHistoryPatch(state, `updateWallUnitDetails:${unitId}`, shouldRecordHistory(opts)),
            wallUnits: (state.wallUnits || []).map((u) => {
              if (u.id !== unitId) return u;
              const mergedCurved = u.curvedConfig
                ? {
                    ...u.curvedConfig,
                    ...(nextPatch.curvedConfig || {}),
                    ...(nextPatch.width !== undefined ? { length: nextPatch.width } : {}),
                    ...(nextPatch.height !== undefined ? { height: nextPatch.height } : {}),
                    ...(nextPatch.depth !== undefined ? { depth: nextPatch.depth } : {}),
                  }
                : nextPatch.curvedConfig;
              updatedUnit = {
                ...u,
                ...nextPatch,
                ...(mergedCurved ? { curvedConfig: mergedCurved } : {}),
              };
              return updatedUnit;
            }),
          };
        });

        if (!updatedUnit) return null;

        const st = get();
        const linkedOrder =
          (updatedUnit.linkedOrderId && st.orderList.find((o) => o.id === updatedUnit.linkedOrderId)) ||
          st.orderList.find((o) => o.recipeConfig?.id === unitId);
        if (linkedOrder) {
          const unitWithLink = updatedUnit.linkedOrderId
            ? updatedUnit
            : { ...updatedUnit, linkedOrderId: linkedOrder.id };
          st.registerWallUnitToOrder(unitWithLink);
        }
        return get().wallUnits.find((u) => u.id === unitId) || updatedUnit;
      },

      duplicateWallUnit: (id, opts) => {
        let duplicated = null;
        let hadLinkedOrder = false;
        set((state) => {
          const idx = state.wallUnits.findIndex((u) => u.id === id);
          if (idx === -1) return state;
          const target = state.wallUnits[idx];
          hadLinkedOrder = Boolean(
            target.linkedOrderId || state.orderList.some((o) => o.recipeConfig?.id === id)
          );
          duplicated = {
            ...target,
            ...(target.curvedConfig ? { curvedConfig: { ...target.curvedConfig } } : {}),
            ...(Array.isArray(target.utilities) ? { utilities: target.utilities.map((ut) => ({ ...ut })) } : {}),
            id: `unit_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            title: `${target.title} (کپی)`,
            linkedOrderId: null,
          };
          const next = [...state.wallUnits];
          next.splice(idx + 1, 0, duplicated);
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            wallUnits: next,
            selectedWallUnitId: duplicated.id,
          };
        });
        if (duplicated && hadLinkedOrder) {
          get().registerWallUnitToOrder(duplicated);
          return get().wallUnits.find((u) => u.id === duplicated.id) || duplicated;
        }
        return duplicated;
      },

      removeWallUnit: (unitId, opts) => {
        set((state) => {
          const target = (state.wallUnits || []).find((u) => u.id === unitId);
          if (!target) return state;
          const nextUnits = state.wallUnits.filter((u) => u.id !== unitId);
          const nextOrders = (state.orderList || []).filter(
            (o) =>
              (!target.linkedOrderId || o.id !== target.linkedOrderId) &&
              o.recipeConfig?.id !== unitId
          );
          const nextSelected =
            state.selectedWallUnitId === unitId
              ? (nextUnits[0]?.id || null)
              : state.selectedWallUnitId;
          return {
            ...studioHistoryPatch(state, null, shouldRecordHistory(opts)),
            wallUnits: nextUnits,
            orderList: nextOrders,
            selectedWallUnitId: nextSelected,
            ...(nextSelected ? {} : { activeUnitEditScope: null }),
          };
        });
      },

      deleteWallUnit: (id, opts) => {
        get().removeWallUnit(id, opts);
      },

      /**
       * جابه‌جایی یونیت در آشپزخانه:
       *  - پشتیبانی از تغییر دیوار (back | left | right | island)
       *  - تغییر ترتیب چپ/راست روی همان دیوار (swapWithDirection: 'left' | 'right')
       *  - تنظیم فاصله دقیق (offsetMm) یا جابه‌جایی افزایشی (deltaMm / deltaYMm) برای یونیت دیواری و جزیره
       *  - سازگار با فراخوانی عددی قدیمی moveWallUnit(id, -1 | +1)
       */
      moveWallUnit: (unitId, optsOrDirection, historyOpts) => {
        if (typeof optsOrDirection === 'number') {
          const record = shouldRecordHistory(historyOpts);
          set((state) => {
            const idx = state.wallUnits.findIndex((u) => u.id === unitId);
            if (idx === -1) return state;
            const targetIdx = idx + optsOrDirection;
            if (targetIdx < 0 || targetIdx >= state.wallUnits.length) return state;
            const next = [...state.wallUnits];
            const [moved] = next.splice(idx, 1);
            next.splice(targetIdx, 0, moved);
            return {
              ...studioHistoryPatch(state, `moveWallUnit:${unitId}`, record),
              wallUnits: next,
            };
          });
          return;
        }

        if (!optsOrDirection || typeof optsOrDirection !== 'object') return;
        const { wall, offsetMm, offsetYMm, deltaMm, deltaYMm, swapWithDirection } = optsOrDirection;
        const record = shouldRecordHistory(historyOpts !== undefined ? historyOpts : optsOrDirection);

        set((state) => {
          const list = [...(state.wallUnits || [])];
          const idx = list.findIndex((u) => u.id === unitId);
          if (idx === -1) return state;

          let target = { ...list[idx] };

          // ۱. انتقال بین دیوارها و جزیره
          if (wall === 'back' || wall === 'left' || wall === 'right' || wall === 'island') {
            if (wall === 'island') {
              if (target.category !== 'island') {
                target._prevCategory = target.category || 'base';
              }
              target.category = 'island';
              target.wallSide = 'island';
              target.planX = Number.isFinite(Number(target.planX)) ? Number(target.planX) : 0;
              target.planY = Number.isFinite(Number(target.planY)) ? Number(target.planY) : 1250;
            } else {
              if (target.category === 'island') {
                target.category = target._prevCategory || 'base';
              }
              target.wallSide = wall;
              if (offsetMm === undefined && deltaMm === undefined) {
                target.gapBeforeMm = 0;
              }
            }
            list[idx] = target;
          }

          // ۲. تغییر ترتیب چپ/راست روی همان دیوار و همان ردیف (زمینی vs هوایی vs جزیره)
          if (swapWithDirection === 'left' || swapWithDirection === 'right' || swapWithDirection === -1 || swapWithDirection === 1) {
            const step = swapWithDirection === 'left' || swapWithDirection === -1 ? -1 : 1;
            const isWallGroup = target.category === 'wall';
            const isIslandGroup = target.category === 'island';
            const sameWallSide = target.wallSide || 'back';
            let neighborIdx = idx + step;
            while (neighborIdx >= 0 && neighborIdx < list.length) {
              const cand = list[neighborIdx];
              const candIsIsland = cand.category === 'island';
              const candIsWall = cand.category === 'wall';
              if (isIslandGroup) {
                if (candIsIsland) break;
              } else if (!candIsIsland && (cand.wallSide || 'back') === sameWallSide && candIsWall === isWallGroup) {
                break;
              }
              neighborIdx += step;
            }
            if (neighborIdx >= 0 && neighborIdx < list.length) {
              const neighbor = list[neighborIdx];
              list[idx] = neighbor;
              list[neighborIdx] = target;
            }
          }

          // ۳. تنظیم دقیق offsetMm یا جابه‌جایی افزایشی deltaMm
          const activeIdx = list.findIndex((u) => u.id === unitId);
          if (activeIdx !== -1) {
            const cur = { ...list[activeIdx] };
            const isIslandUnit = cur.category === 'island';

            if (Number.isFinite(Number(offsetMm))) {
              if (isIslandUnit) {
                cur.planX = Math.round(Number(offsetMm));
                if (Number.isFinite(Number(offsetYMm))) {
                  cur.planY = Math.round(Number(offsetYMm));
                }
              } else {
                const layout = computeKitchenLayout(list, state.roomConfig || DEFAULT_ROOM_CONFIG);
                const group = cur.category === 'wall' ? layout.wallPlacements : layout.floorPlacements;
                const wallGroup = group.filter((p) => (p.wallSide || 'back') === (cur.wallSide || 'back'));
                const posInRow = wallGroup.findIndex((p) => p.id === unitId);
                let prevEndFromWallStart = 0;
                if (posInRow > 0) {
                  const prev = wallGroup[posInRow - 1];
                  prevEndFromWallStart = (prev.offsetFromWallStartMm || 0) + (prev.widthMm || prev.width || 0);
                } else if (posInRow === 0 && (cur.wallSide === 'left' || cur.wallSide === 'right')) {
                  // شروع ردیف دیوار کناری بعد از کنج دیوار پشت
                  prevEndFromWallStart = Math.max(0, (wallGroup[0].offsetFromWallStartMm || 0) - (Number(cur.gapBeforeMm) || 0));
                }
                cur.gapBeforeMm = Math.max(0, Math.min(4000, Math.round(Number(offsetMm) - prevEndFromWallStart)));
              }
            }

            if (Number.isFinite(Number(deltaMm)) || Number.isFinite(Number(deltaYMm))) {
              if (isIslandUnit) {
                if (Number.isFinite(Number(deltaMm))) {
                  cur.planX = Math.round((Number(cur.planX) || 0) + Number(deltaMm));
                }
                if (Number.isFinite(Number(deltaYMm))) {
                  cur.planY = Math.round((Number(cur.planY) || 1250) + Number(deltaYMm));
                }
              } else if (Number.isFinite(Number(deltaMm))) {
                const prevGap = Math.max(0, Number(cur.gapBeforeMm) || 0);
                cur.gapBeforeMm = Math.max(0, Math.min(4000, Math.round(prevGap + Number(deltaMm))));
              }
            }

            list[activeIdx] = cur;
          }

          return {
            ...studioHistoryPatch(state, `moveWallUnit:${unitId}`, record),
            wallUnits: list,
          };
        });
      },

      updateWallUnitWidth: (id, width, opts) => {
        set((state) => {
          if (!(state.wallUnits || []).some((u) => u.id === id)) return state;
          return {
            ...studioHistoryPatch(state, `updateWallUnitWidth:${id}`, shouldRecordHistory(opts)),
            wallUnits: state.wallUnits.map((u) =>
              u.id === id ? { ...u, width: Math.max(300, Math.min(2800, width)) } : u
            ),
          };
        });
      },

      // افزودن به لیست سفارش پروژه با محاسبات مهندسی قطعات و نوار PVC
      addToOrder: () => {
        const s = get();
        const isCab = s.mode === 'cabinet';
        const resolvedScope = String(s.hardwareScope || 'WORKSHOP').trim().toUpperCase();
        const isHardwareNone = resolvedScope === 'NONE';
        const omitWorkshopAssembly =
          isHardwareNone || resolvedScope === 'INSTALLER' || resolvedScope === 'ON_SITE';
        const orderNotes = [
          s.doorModelCode ? `مدل: ${s.doorModelCode}` : '',
          s.ralCode ? `رنگ: ${s.ralCode}${s.ralNameFa ? ` (${s.ralNameFa})` : ''}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        const doorIsCnc = Boolean(s.doorModelCode) || s.style !== 'flat';

        if (isCab) {
          const cutlistInfo = calculateCabinetParts(s);
          const styleMult = STYLE_MULTIPLIERS[s.style] || 1;
          const matMult = MATERIAL_MULTIPLIERS[s.materialType] || 1;

          // محاسبه قیمت قطعات MDF + نوار PVC + یراق‌آلات
          const mdfCost = cutlistInfo.totalCarcassArea * s.basePricePerSqm * 1.1 +
                          cutlistInfo.totalDoorArea * s.basePricePerSqm * styleMult * matMult;
          const pvcCost = cutlistInfo.totalPvc1mm * s.pvcRate1mm + cutlistInfo.totalPvc2mm * s.pvcRate2mm;
          const hardwareCost = isHardwareNone
            ? 0
            : cutlistInfo.hardware.hinges * 45000 +
              cutlistInfo.hardware.drawerSlides * 220000 +
              cutlistInfo.hardware.legs * 18000 +
              cutlistInfo.hardware.handles * 55000;

          const unitPrice = Math.round(mdfCost + pvcCost + hardwareCost);
          const totalPrice = unitPrice * s.quantity;
          const finalParts = omitWorkshopAssembly
            ? (cutlistInfo.parts || []).map((p) => {
                const evalRes = evaluatePartRouting({ ...p, hardwareScope: resolvedScope, omitAssembly: true });
                return {
                  ...p,
                  hardwareScope: resolvedScope,
                  omitAssembly: true,
                  canonicalStationCodes: evalRes.canonicalStationCodes,
                  productionRoute: evalRes.route,
                  nextStation: getNextStation(evalRes.route),
                };
              })
            : cutlistInfo.parts;

          const newItem = {
            id: Date.now() + Math.random(),
            itemType: 'cabinet',
            hardwareScope: s.hardwareScope || 'WORKSHOP',
            title: `یونیت ${s.cabType === 'base' ? 'زمینی' : 'دیواری'} ${
              s.frontType === 'door_single'
                ? 'تک درب'
                : s.frontType === 'door_double'
                ? 'دو درب'
                : `${s.drawerCount} کشو`
            }${s.doorModelCode ? ` (${s.doorModelCode})` : ''}`,
            style: s.style,
            doorModelCode: s.doorModelCode || null,
            ralCode: s.ralCode || null,
            ralNameFa: s.ralNameFa || null,
            colorAssignMode: s.colorAssignMode || 'UNASSIGNED',
            isCnc: doorIsCnc,
            ...(orderNotes ? { notes: orderNotes } : {}),
            width: s.cabWidth,
            height: s.cabHeight,
            depth: s.cabDepth,
            thickness: s.cabThickness,
            materialType: s.materialType,
            grainDirection: s.grainDirection,
            color: s.color,
            finish: s.finish,
            handleType: isHardwareNone ? 'none' : s.handleType,
            hingeSide: s.hingeSide,
            quantity: s.quantity,
            totalArea: cutlistInfo.totalArea * s.quantity,
            totalHinges: isHardwareNone ? 0 : cutlistInfo.hardware.hinges * s.quantity,
            totalDrawers: isHardwareNone ? 0 : cutlistInfo.hardware.drawerSlides * s.quantity,
            totalPvc1mm: cutlistInfo.totalPvc1mm * s.quantity,
            totalPvc2mm: cutlistInfo.totalPvc2mm * s.quantity,
            hardwareList: isHardwareNone
              ? []
              : [
                  ...(cutlistInfo.hardware.hinges > 0
                    ? [
                        {
                          id: cutlistInfo.hardware.hingeId || 'hw_hinge',
                          code: cutlistInfo.hardware.hingeCranking?.code || '71B3550',
                          label: cutlistInfo.hardware.hingeCranking?.labelFa || 'لولای ساده بلوم',
                          unit: 'عدد',
                          qty: cutlistInfo.hardware.hinges,
                          price: 48000,
                          cranking: cutlistInfo.hardware.hingeCranking?.cranking || 'straight',
                          crankingMm: cutlistInfo.hardware.hingeCranking?.crankingMm ?? 0,
                        },
                      ]
                    : []),
                  ...(cutlistInfo.hardware.drawerSlides > 0
                    ? [{ id: 'hw_slide', label: 'ریل کشو بلوم', unit: 'جفت', qty: cutlistInfo.hardware.drawerSlides, price: 220000 }]
                    : []),
                  ...(cutlistInfo.hardware.legs > 0
                    ? [{ id: 'hw_leg', label: 'پایه کابینت', unit: 'عدد', qty: cutlistInfo.hardware.legs, price: 18000 }]
                    : []),
                  ...(cutlistInfo.hardware.handles > 0
                    ? [{ id: 'hw_handle', label: 'دستگیره', unit: 'عدد', qty: cutlistInfo.hardware.handles, price: 55000 }]
                    : []),
                ],
            construction: {
              overlayMode: s.overlayMode || s.cabDoorType || 'full_overlay',
              overlayLeftMm: s.overlayLeftMm,
              overlayRightMm: s.overlayRightMm,
              overlayTopMm: s.overlayTopMm,
              overlayBottomMm: s.overlayBottomMm,
              centerGapMm: s.centerGapMm,
              insetGapMm: s.insetGapMm,
              topPriority: s.topPriority,
              bottomPriority: s.bottomPriority,
              topConstruction: s.topConstruction,
              backConstruction: s.backConstruction,
              shelfSetbackMm: s.shelfSetbackMm,
            },
            parts: finalParts,
            unitPrice,
            totalPrice,
          };

          set((state) => ({
            orderList: [newItem, ...state.orderList],
            quantity: 1,
          }));
        } else {
          // درب تک
          const area = (s.width * s.height) / 1_000_000;
          const styleMult = STYLE_MULTIPLIERS[s.style] || 1;
          const matMult = MATERIAL_MULTIPLIERS[s.materialType] || 1;
          const unitPrice = Math.round(area * s.basePricePerSqm * styleMult * matMult);
          const hingesPerDoor = isHardwareNone ? 0 : (s.height <= 900 ? 2 : s.height <= 1600 ? 3 : s.height <= 2100 ? 4 : 5);

          // طرح ریجستری؟ → شیارها و سوراخ‌ها به‌طور خودکار به قطعه می‌چسبند
          const isPattern = Boolean(DOOR_PATTERNS[s.style]);
          const patternFields = isPattern
            ? patternToPartFields(s.style, s.width, s.height, s.patternParams?.[s.style])
            : { grooves: [], holes: [] };

          const doorPart = {
            name: s.doorModelCode ? `درب پلاس چوب ${s.doorModelCode}` : `درب ${s.style}`,
            count: 1,
            length: s.height,
            width: s.width,
            thickness: s.thickness,
            material: s.materialType,
            color: s.color,
            doorModelCode: s.doorModelCode || null,
            ralCode: s.ralCode || null,
            ralNameFa: s.ralNameFa || null,
            colorAssignMode: s.colorAssignMode || 'UNASSIGNED',
            isDoor: true,
            isCnc: doorIsCnc,
            hardwareScope: s.hardwareScope || 'WORKSHOP',
            ...(isHardwareNone ? { omitAssembly: true } : {}),
            styleId: s.style,
            style: s.style,
            ...(orderNotes ? { notes: orderNotes } : {}),
            ...(isPattern ? { grooves: patternFields.grooves, holes: patternFields.holes } : {}),
          };

          const newItem = {
            id: Date.now() + Math.random(),
            itemType: 'door',
            hardwareScope: s.hardwareScope || 'WORKSHOP',
            title: s.doorModelCode ? `درب تک (${s.doorModelCode})` : `درب تک (${s.style})`,
            style: s.style,
            doorModelCode: s.doorModelCode || null,
            ralCode: s.ralCode || null,
            ralNameFa: s.ralNameFa || null,
            colorAssignMode: s.colorAssignMode || 'UNASSIGNED',
            isCnc: doorIsCnc,
            ...(orderNotes ? { notes: orderNotes } : {}),
            width: s.width,
            height: s.height,
            thickness: s.thickness,
            materialType: s.materialType,
            grainDirection: s.grainDirection,
            color: s.color,
            finish: s.finish,
            handleType: isHardwareNone ? 'none' : s.handleType,
            hingeSide: s.hingeSide,
            quantity: s.quantity,
            totalArea: area * s.quantity,
            totalHinges: hingesPerDoor * s.quantity,
            totalDrawers: 0,
            totalPvc1mm: 0,
            totalPvc2mm: ((2 * (s.width + s.height)) / 1000) * s.quantity,
            ...(isHardwareNone ? { hardwareList: [] } : {}),
            parts: [doorPart],
            unitPrice,
            totalPrice: unitPrice * s.quantity,
          };

          set((state) => ({
            orderList: [newItem, ...state.orderList],
            quantity: 1,
          }));
        }
      },

      removeFromOrder: (id) =>
        set((state) => ({
          orderList: state.orderList.filter((item) => item.id !== id),
          nestingResult: null,
        })),

      clearOrder: () => set({ orderList: [], nestingResult: null }),

      // ── ویرایشگر کامل تک‌قطعه، افزودن قید/قطعه تقویتی و اتصالات فارسی‌بر ۴۵° / اورلپ ──
      updateOrderPart: (orderItemId, partIndexOrKey, patch = {}) => {
        const s = get();
        let updatedPartOut = null;
        set((state) => ({
          nestingResult: null,
          orderList: state.orderList.map((item) => {
            if (item.id !== orderItemId) return item;
            const parts = Array.isArray(item.parts) && item.parts.length > 0 ? [...item.parts] : [{ ...item }];
            const idx =
              typeof partIndexOrKey === 'number'
                ? partIndexOrKey
                : parts.findIndex(
                    (p) => (p.id && p.id === partIndexOrKey) || p.name === partIndexOrKey,
                  );
            if (idx < 0 || idx >= parts.length) return item;
            const nextPart = applyPartEdit(parts[idx], patch, state.catalogs);
            updatedPartOut = nextPart;
            parts[idx] = nextPart;
            return recalcOrderItemFromParts(item, parts, state);
          }),
        }));
        return updatedPartOut || (s.orderList.find((x) => x.id === orderItemId)?.parts || [])[0] || null;
      },

      addPartsToOrderItem: (orderItemId, newParts = []) => {
        const toAdd = Array.isArray(newParts) ? newParts : newParts ? [newParts] : [];
        if (toAdd.length === 0) return [];
        set((state) => ({
          nestingResult: null,
          orderList: state.orderList.map((item) => {
            if (item.id !== orderItemId) return item;
            const existing = Array.isArray(item.parts) && item.parts.length > 0 ? [...item.parts] : [];
            const normalized = toAdd.map((p) => applyPartEdit(p, {}, state.catalogs));
            return recalcOrderItemFromParts(item, [...existing, ...normalized], state);
          }),
        }));
        return toAdd;
      },

      removePartFromOrderItem: (orderItemId, partIndexOrKey) => {
        set((state) => ({
          nestingResult: null,
          orderList: state.orderList.map((item) => {
            if (item.id !== orderItemId) return item;
            const parts = Array.isArray(item.parts) ? [...item.parts] : [];
            const idx =
              typeof partIndexOrKey === 'number'
                ? partIndexOrKey
                : parts.findIndex(
                    (p) => (p.id && p.id === partIndexOrKey) || p.name === partIndexOrKey,
                  );
            if (idx < 0 || idx >= parts.length) return item;
            parts.splice(idx, 1);
            return recalcOrderItemFromParts(item, parts, state);
          }),
        }));
      },

      duplicatePartInOrderItem: (orderItemId, partIndexOrKey) => {
        let duplicated = null;
        set((state) => ({
          nestingResult: null,
          orderList: state.orderList.map((item) => {
            if (item.id !== orderItemId) return item;
            const parts = Array.isArray(item.parts) ? [...item.parts] : [];
            const idx =
              typeof partIndexOrKey === 'number'
                ? partIndexOrKey
                : parts.findIndex(
                    (p) => (p.id && p.id === partIndexOrKey) || p.name === partIndexOrKey,
                  );
            if (idx < 0 || idx >= parts.length) return item;
            const src = parts[idx];
            const copy = applyPartEdit(
              {
                ...src,
                id: `copy_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
                name: `${src.name || 'قطعه'} (کپی)`,
                edges: Array.isArray(src.edges) ? src.edges.map((e) => ({ ...e })) : src.edges,
                edgeJoints: src.edgeJoints ? { ...src.edgeJoints } : undefined,
                holes: Array.isArray(src.holes) ? src.holes.map((h) => ({ ...h })) : [],
                grooves: Array.isArray(src.grooves) ? src.grooves.map((g) => ({ ...g })) : [],
                pockets: Array.isArray(src.pockets) ? src.pockets.map((pk) => ({ ...pk })) : [],
              },
              {},
              state.catalogs,
            );
            duplicated = copy;
            parts.splice(idx + 1, 0, copy);
            return recalcOrderItemFromParts(item, parts, state);
          }),
        }));
        return duplicated;
      },

      applyJointToOrderParts: (orderItemId, jointConfig = {}) => {
        let resultMeta = { summaryFa: '', deltaNoteFa: '' };
        set((state) => ({
          nestingResult: null,
          orderList: state.orderList.map((item) => {
            if (item.id !== orderItemId) return item;
            const parts = Array.isArray(item.parts) ? [...item.parts] : [];
            const res = applyJointBetweenParts(parts, jointConfig, state.catalogs);
            resultMeta = { summaryFa: res.summaryFa, deltaNoteFa: res.deltaNoteFa };
            return recalcOrderItemFromParts(item, res.parts, state);
          }),
        }));
        return resultMeta;
      },

      // اکشن‌های رهگیری برش و مراحل تولید ایستگاه‌ها
      markPartCut: (partId, isCut = true) =>
        set((state) => ({
          cutPartsStatus: {
            ...state.cutPartsStatus,
            [partId]: {
              isCut,
              cutAt: isCut ? new Date().toISOString() : null,
            },
          },
        })),

      togglePartCut: (partId) =>
        set((state) => {
          const current = state.cutPartsStatus[partId]?.isCut || false;
          return {
            cutPartsStatus: {
              ...state.cutPartsStatus,
              [partId]: {
                isCut: !current,
                cutAt: !current ? new Date().toISOString() : null,
              },
            },
          };
        }),

      togglePartStation: (partKey, stationId) =>
        set((state) => {
          if (stationId === 'cut') {
            const current = state.cutPartsStatus[partKey]?.isCut || false;
            return {
              cutPartsStatus: {
                ...state.cutPartsStatus,
                [partKey]: { isCut: !current, cutAt: !current ? new Date().toISOString() : null },
              },
            };
          }
          const prevPart = state.stationPartsStatus[partKey] || {};
          return {
            stationPartsStatus: {
              ...state.stationPartsStatus,
              [partKey]: { ...prevPart, [stationId]: !prevPart[stationId] },
            },
          };
        }),

      setPartWorkflow: (partId, workflow) =>
        set((state) => ({
          partWorkflows: {
            ...state.partWorkflows,
            [partId]: workflow,
          },
        })),

      applyWorkflowToSimilar: (partName, workflow) =>
        set((state) => ({
          partWorkflows: {
            ...state.partWorkflows,
            [partName]: workflow,
          },
        })),

      resetSheetCutStatus: () => set({ cutPartsStatus: {} }),

      // ذخیره و انتقال قطعات ورودی سریع تایپیست
      setQuickEntryParts: (parts) => set({ quickEntryParts: parts }),

      addQuickEntryPartsToOrder: (parts) => {
        const s = get();
        const newItems = parts.map((p, idx) => {
          const area = (p.width * p.height) / 1_000_000;
          const unitPrice = Math.round(area * s.basePricePerSqm);
          const qty = Math.max(1, Number(p.count) || 1);
          return {
            id: Date.now() + idx + Math.random(),
            itemType: 'quick_entry',
            title: `${p.name} (${p.material || 'MDF'})`,
            style: p.style || 'custom',
            ...(p.doorModelCode ? { doorModelCode: p.doorModelCode } : {}),
            ...(p.ralCode ? { ralCode: p.ralCode } : {}),
            ...(p.ralNameFa ? { ralNameFa: p.ralNameFa } : {}),
            ...(p.colorAssignMode ? { colorAssignMode: p.colorAssignMode } : {}),
            ...(p.color ? { color: p.color } : {}),
            ...(p.isCnc ? { isCnc: true } : {}),
            ...(p.notes ? { notes: p.notes } : {}),
            width: p.width,
            height: p.height,
            thickness: p.thickness || 16,
            materialType: p.material || 'solid',
            quantity: qty,
            totalArea: area * qty,
            totalHinges: p.notes?.includes('لولا') ? 2 * qty : 0,
            totalDrawers: 0,
            totalPvc1mm: p.pvcCode && p.pvcCode !== '0' ? 2 : 0,
            totalPvc2mm: 0,
            // تعداد ردیف در item.quantity نگهداری می‌شود تا در محاسبه کل ضرب تکراری رخ ندهد
            parts: [{ ...p, count: 1 }],
            unitPrice,
            totalPrice: unitPrice * qty,
          };
        });

        set((state) => ({
          orderList: [...newItems, ...state.orderList],
          nestingSource: 'all',
          activeTab: 'nesting',
        }));
      },

      // تبدیل جدول ۲۹ قطعه‌ای تصویر به سفارش واقعی + ورود مستقیم به نستینگ
      addSampleImageCutListOrder: () => {
        const sampleParts = [
          {
            id: 'img-sample-1',
            name: 'Sample part 1',
            width: 450,
            height: 1800,
            length: 450,
            count: 1,
            material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
            materialId: 'white_16',
            thickness: 16,
            allowRotation: true,
            edges: { top: false, bottom: false, left: false, right: false },
            pvcCode: '0',
            notes: 'ردیف ۱ جدول تصویر',
          },
          {
            id: 'img-sample-2',
            name: 'Sample part 2',
            width: 534,
            height: 926,
            length: 534,
            count: 2,
            material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
            materialId: 'white_16',
            thickness: 16,
            allowRotation: true,
            edges: { top: false, bottom: false, left: false, right: false },
            pvcCode: '0',
            notes: 'ردیف ۲ جدول تصویر',
          },
          {
            id: 'img-sample-3',
            name: 'Sample part 3',
            width: 576,
            height: 120,
            length: 576,
            count: 16,
            material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
            materialId: 'white_16',
            thickness: 16,
            allowRotation: true,
            edges: { top: false, bottom: false, left: false, right: false },
            pvcCode: '0',
            notes: 'ردیف ۳ جدول تصویر',
          },
          {
            id: 'img-sample-4',
            name: 'Sample part 4',
            width: 518,
            height: 120,
            length: 518,
            count: 1,
            material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
            materialId: 'white_16',
            thickness: 16,
            allowRotation: true,
            edges: { top: false, bottom: false, left: false, right: false },
            pvcCode: '0',
            notes: 'ردیف ۴ جدول تصویر',
          },
          {
            id: 'img-sample-5',
            name: 'Sample part 5',
            width: 456,
            height: 490,
            length: 456,
            count: 8,
            material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
            materialId: 'white_16',
            thickness: 16,
            allowRotation: true,
            edges: { top: false, bottom: false, left: false, right: false },
            pvcCode: '0',
            notes: 'ردیف ۵ جدول تصویر',
          },
          {
            id: 'img-sample-6',
            name: 'Sample part 6',
            width: 456,
            height: 150,
            length: 456,
            count: 1,
            material: 'ام‌دی‌اف سفید صابونی (۱۶ میل)',
            materialId: 'white_16',
            thickness: 16,
            allowRotation: true,
            edges: { top: false, bottom: false, left: false, right: false },
            pvcCode: '0',
            notes: 'ردیف ۶ جدول تصویر',
          },
        ];
        get().setQuickEntryParts(sampleParts);
        get().addQuickEntryPartsToOrder(sampleParts);
        return sampleParts;
      },

      resetAll: () => {
        resetStudioHistoryCoalesce();
        set({
          mode: 'cabinet',
          width: 450,
          height: 720,
          thickness: 18,
          style: 'double_frame',
          doorModelCode: '',
          frameWidth: 65,
          innerFrameWidth: 25,
          bevelSize: 3,
          mullions: 1,
          fluteSpacing: 20,
          materialType: 'oak',
          grainDirection: 'vertical',
          color: '#e2e8f0',
          ralCode: '',
          ralNameFa: '',
          colorAssignMode: 'UNASSIGNED',
          finish: 'matte',
          handleType: 'bar',
          handlePos: 'middle',
          hingeSide: 'left',
          showBack: false,
          cabType: 'base',
          plinthHeight: 100,
          cabWidth: 600,
          cabHeight: 850,
          cabDepth: 560,
          cabThickness: 18,
          cabDoorType: 'full_overlay',
          overlayMode: 'full_overlay',
          overlayLeftMm: 16,
          overlayRightMm: 16,
          overlayTopMm: 16,
          overlayBottomMm: 16,
          centerGapMm: 3,
          insetGapMm: 2,
          topPriority: 'between_sides',
          bottomPriority: 'between_sides',
          backConstruction: 'grooved',
          shelfSetbackMm: 10,
          cabOpenAngle: 0,
          frontType: 'door_single',
          drawerCount: 3,
          shelvesCount: 1,
          hasPartition: false,
          topConstruction: 'stretchers',
          explodedView: 0,
          show3DDimensions: true,
          wallUnits: DEFAULT_WALL_UNITS,
          selectedWallUnitId: DEFAULT_WALL_UNITS[0]?.id || null,
          wallOpenAngle: 0,
          roomConfig: withRoomDefaults(DEFAULT_ROOM_CONFIG),
          parallaxStage: 'all',
          parallaxLayers: { ...DEFAULT_PARALLAX_LAYERS },
          studioLayers: createDefaultStudioLayers(),
          copiedUnitRules: null,
          canvas2dView: 'plan',
          activeUtilityDrawTool: null,
          cadEntities: [],
          cadHistoryPast: [],
          cadHistoryFuture: [],
          studioHistoryPast: [],
          studioHistoryFuture: [],
          hardwareScope: 'WORKSHOP',
          cncBoringEnabled: false,
          activeUnitEditScope: null,
        });
      },
      /* ─────── ذخیره و بازگردانی فایل پروژه (Save/Open Project) ───────
       * فایل JSON شامل سفارش‌ها، یونیت‌ها، اتاق، CAD، کاتالوگ و تم است.
       * مسیر ذخیره در مرورگر یا دسکتاپ (Tauri) را saveTextFile هندل می‌کند.
       */
      exportProject: (meta = {}) => {
        const state = get();
        const title =
          meta.title ||
          (state.orderList?.[0]?.title ? `پروژه ${state.orderList[0].title}` : 'پروژه کاردو');
        return downloadProjectFile(state, undefined, { title, notes: meta.notes });
      },
      exportProjectDxf: (filename) => {
        const state = get();
        return exportCadBlueprintDxf(state.cadEntities, state.wallUnits, state.roomConfig, filename);
      },
      importProject: async (fileOrResult) => {
        let res;
        if (fileOrResult && typeof fileOrResult === 'object' && typeof fileOrResult.ok === 'boolean') {
          res = fileOrResult;
        } else if (fileOrResult && typeof fileOrResult === 'object' && fileOrResult.schema === PROJECT_SCHEMA) {
          res = applyProject(fileOrResult);
        } else {
          res = await readProjectFile(fileOrResult);
        }
        if (res?.cancelled) {
          return { cancelled: true, warnings: [] };
        }
        if (!res.ok) throw new Error(res.error);
        const patch = res.data;
        const normalizedRoomConfig = patch.roomConfig ? withRoomDefaults(patch.roomConfig) : null;
        resetStudioHistoryCoalesce();
        set((state) => ({
          ...state,
          ...patch,
          ...(normalizedRoomConfig ? { roomConfig: normalizedRoomConfig } : {}),
          canvas2dView: clampCanvas2dViewForShape(
            state.canvas2dView,
            (normalizedRoomConfig || state.roomConfig)?.shape,
          ),
          studioHistoryPast: [],
          studioHistoryFuture: [],
        }));
        // طرح‌های سفارشی جدید را در ریجستری الگوها ثبت کن (همان مسیر rehydrate)
        try {
          registerCustomPatterns(patch.customPatterns || []);
        } catch {
          // بی‌صدا — قطع نکردن عملیات به‌خاطر یک طرح خراب
        }
        if (Array.isArray(res.warnings) && res.warnings.length) {
          console.warn('[project import]', res.warnings);
        }
        return {
          warnings: res.warnings || [],
          ...(res.migratedFrom ? { migratedFrom: res.migratedFrom } : {}),
          ...(res.path ? { path: res.path } : {}),
        };
      },
      /* ─────── پروژهٔ تازه ───────
       * کار سفارش‌ها/یونیت‌ها را پاک می‌کند ولی کاتالوگ‌ها، طرح‌های سفارشی و تم
       * کاربر دست‌نخورده می‌ماند (رفتار حرفه‌ای «New Project»).
       */
      newProject: (opts = {}) => {
        // اول بازنشانی کامل پارامترها/یونیت‌ها/اتاق، بعد پاک‌کردن داده‌های سفارش
        get().resetAll();
        resetStudioHistoryCoalesce();
        return set({
          orderList: [],
          cutPartsStatus: {},
          stationPartsStatus: {},
          partWorkflows: {},
          quickEntryParts: [],
          cadEntities: [],
          ...(opts.patch || {}),
          studioHistoryPast: [],
          studioHistoryFuture: [],
        });
      },
    }),
    {
      name: 'cabinet_configurator_state_v3',
      storage: createJSONStorage(() => safeZustandStorage),
      merge: (persistedState, currentState) => {
        if (!persistedState || typeof persistedState !== 'object') return currentState;
        const mergeById = (defaults = [], saved = []) => {
          const map = new Map(defaults.map((item) => [item.id, item]));
          (saved || []).forEach((item) => {
            if (item?.id) map.set(item.id, { ...(map.get(item.id) || {}), ...item });
          });
          return Array.from(map.values());
        };
        const defCats = currentState.catalogs;
        const savCats = persistedState.catalogs || {};
        const defCatIds = new Set(DEFAULT_DESIGN_CATEGORIES.map((c) => c.id));
        const customPersistedCats = Array.isArray(persistedState.designCategories)
          ? persistedState.designCategories.filter((c) => c?.id && !defCatIds.has(c.id) && c.id !== 'tv_desk')
          : [];
        const cats = [...DEFAULT_DESIGN_CATEGORIES, ...customPersistedCats];
        const legacySaved = Array.isArray(persistedState.savedCustomDesigns) ? persistedState.savedCustomDesigns : [];
        const baseUser = Array.isArray(persistedState.userDesigns) ? persistedState.userDesigns : [];
        const seenUserIds = new Set(baseUser.map((d) => d?.id).filter(Boolean));
        const userDesigns = [...baseUser];
        legacySaved.forEach((d) => {
          if (d?.id && !seenUserIds.has(d.id)) userDesigns.push(d);
        });
        const designOverrides = persistedState.designOverrides && typeof persistedState.designOverrides === 'object' ? persistedState.designOverrides : {};
        const deletedDesignIds = Array.isArray(persistedState.deletedDesignIds) ? persistedState.deletedDesignIds : [];

        return {
          ...currentState,
          ...persistedState,
          hardwareScope:
            persistedState.hardwareScope === 'NONE' ||
            persistedState.hardwareScope === 'INSTALLER' ||
            persistedState.hardwareScope === 'ON_SITE' ||
            persistedState.hardwareScope === 'WORKSHOP'
              ? persistedState.hardwareScope
              : 'WORKSHOP',
          cncBoringEnabled: Boolean(persistedState.cncBoringEnabled ?? false),
          activeUnitEditScope: null,
          designCategories: cats,
          userDesigns,
          designOverrides,
          deletedDesignIds,
          loadedDesignCategories: [],
          readyDesigns: userDesigns,
          roomConfig: withRoomDefaults(persistedState.roomConfig),
          projectMaterials: {
            carcassMaterialId: 'white_16',
            doorMaterialId: 'oak_18',
            backType: 'fiber_4',
            ...(persistedState.projectMaterials || {}),
          },
          cadEntities: Array.isArray(persistedState.cadEntities) ? persistedState.cadEntities : [],
          studioHistoryPast: [],
          studioHistoryFuture: [],
          shopCurrency: {
            storedUnit: 'RIAL',
            panelUnit: 'TOMAN',
            siteUnit: 'TOMAN',
            ...(persistedState.shopCurrency || {}),
          },
          projectMeta: {
            customerId: '',
            customerName: '',
            customerPhone: '',
            customerCity: '',
            projectTitle: '',
            orderId: '',
            orderCode: '',
            trackingToken: '',
            intakeStage: '',
            ...(persistedState.projectMeta || {}),
          },
          nestingResult: persistedState.nestingResult || null,
          catalogs: {
            ...defCats,
            ...savCats,
            materials: mergeById(defCats.materials, savCats.materials),
            bands: mergeById(defCats.bands, savCats.bands),
            hardware: mergeById(defCats.hardware, savCats.hardware),
            finishes: mergeById(defCats.finishes, savCats.finishes),
            stations: mergeById(defCats.stations, savCats.stations),
            unitTemplates: mergeById(defCats.unitTemplates, savCats.unitTemplates),
          },
        };
      },
      // ثبت طرح‌های سفارشی ذخیره‌شده در ریجستری پس از بازگردانی استور
      onRehydrateStorage: () => (state) => {
        try {
          registerCustomPatterns(state?.customPatterns || []);
        } catch {
          // بی‌صدا — قطع نکردن بوت به‌خاطر یک طرح خراب
        }
      },
      partialize: (state) => ({
        mode: state.mode,
        activeTab: state.activeTab,
        selectedWallUnitId: state.selectedWallUnitId,
        activeUnitEditScope: state.activeUnitEditScope,
        wallOpenAngle: state.wallOpenAngle,
        nestingSource: state.nestingSource,
        cadDraftMode: state.cadDraftMode,
        orderList: state.orderList,
        basePricePerSqm: state.basePricePerSqm,
        pvcRate1mm: state.pvcRate1mm,
        pvcRate2mm: state.pvcRate2mm,
        cutPartsStatus: state.cutPartsStatus,
        stationPartsStatus: state.stationPartsStatus,
        partWorkflows: state.partWorkflows,
        quickEntryParts: state.quickEntryParts,
        wallUnits: state.wallUnits,
        roomConfig: state.roomConfig,
        projectMaterials: state.projectMaterials,
        cadEntities: state.cadEntities,
        designCategories: state.designCategories,
        userDesigns: state.userDesigns,
        designOverrides: state.designOverrides,
        deletedDesignIds: state.deletedDesignIds,
        catalogs: state.catalogs,
        theme: state.theme,
        patternParams: state.patternParams,
        customPatterns: state.customPatterns,
        // ابعاد و تنظیمات درب تک‌واحدی
        width: state.width,
        height: state.height,
        thickness: state.thickness,
        // استایل فعال درب و کدهای طرح/رنگ نیز ماندگار شوند
        style: state.style,
        doorModelCode: state.doorModelCode,
        ralCode: state.ralCode,
        ralNameFa: state.ralNameFa,
        colorAssignMode: state.colorAssignMode,
        color: state.color,
        frameWidth: state.frameWidth,
        innerFrameWidth: state.innerFrameWidth,
        bevelSize: state.bevelSize,
        mullions: state.mullions,
        fluteSpacing: state.fluteSpacing,
        materialType: state.materialType,
        grainDirection: state.grainDirection,
        finish: state.finish,
        handleType: state.handleType,
        handlePos: state.handlePos,
        hingeSide: state.hingeSide,
        showBack: state.showBack,
        // ابعاد و تنظیمات یونیت کابینت تک‌واحدی
        cabType: state.cabType,
        plinthHeight: state.plinthHeight,
        cabWidth: state.cabWidth,
        cabHeight: state.cabHeight,
        cabDepth: state.cabDepth,
        cabThickness: state.cabThickness,
        cabBackThickness: state.cabBackThickness,
        cabDoorType: state.cabDoorType,
        cabDoorGap: state.cabDoorGap,
        overlayMode: state.overlayMode,
        overlayLeftMm: state.overlayLeftMm,
        overlayRightMm: state.overlayRightMm,
        overlayTopMm: state.overlayTopMm,
        overlayBottomMm: state.overlayBottomMm,
        centerGapMm: state.centerGapMm,
        insetGapMm: state.insetGapMm,
        topPriority: state.topPriority,
        bottomPriority: state.bottomPriority,
        backConstruction: state.backConstruction,
        shelfSetbackMm: state.shelfSetbackMm,
        cabOpenAngle: state.cabOpenAngle,
        cabColor: state.cabColor,
        carcassMaterial: state.carcassMaterial,
        frontType: state.frontType,
        drawerCount: state.drawerCount,
        shelvesCount: state.shelvesCount,
        hasPartition: state.hasPartition,
        topConstruction: state.topConstruction,
        explodedView: state.explodedView,
        show3DDimensions: state.show3DDimensions,
        quantity: state.quantity,
        shopCurrency: state.shopCurrency,
        projectMeta: state.projectMeta,
        hardwareScope: state.hardwareScope,
        cncBoringEnabled: state.cncBoringEnabled,
        projectDnaPresets: state.projectDnaPresets,
        nestingResult: summarizeNestingResultForPersist(state.nestingResult),
      }),
    }
  )
);
