/**
 * Studio Layering System («لایه‌بندی» — SSOT across 2D Plan, 2D Wall Elevation, and 3D).
 * Supports independent visibility (Hide/Show) and interaction lock (Lock/Unlock)
 * for all 7 studio layers, plus seamless bidirectional sync with legacy parallaxLayers.
 */

export const STUDIO_LAYER_DEFS = [
  { key: 'wallsColumns', labelFa: 'دیوار و ستون', labelEn: 'Walls & Columns', shortFa: 'دیوار' },
  { key: 'utilities', labelFa: 'تأسیسات', labelEn: 'Utilities', shortFa: 'تأسیسات' },
  { key: 'baseCabinets', labelFa: 'کابینت زمینی', labelEn: 'Base Cabinets', shortFa: 'زمینی' },
  { key: 'wallCabinets', labelFa: 'کابینت هوایی', labelEn: 'Wall Cabinets', shortFa: 'هوایی' },
  { key: 'surfacesTrim', labelFa: 'صفحه رویه و تاج/پاخور', labelEn: 'Countertop & Trim', shortFa: 'صفحه و تاج' },
  { key: 'dimensionsRulers', labelFa: 'خط‌کش و اندازه‌ها', labelEn: 'Rulers & Dimensions', shortFa: 'خط‌کش' },
  { key: 'freeDrafting', labelFa: 'ترسیمات آزاد', labelEn: 'Free Drafting', shortFa: 'ترسیم آزاد' },
];

export const STUDIO_LAYER_KEYS = STUDIO_LAYER_DEFS.map((d) => d.key);

export const VALID_STUDIO_LAYER_KEYS = new Set(STUDIO_LAYER_KEYS);

export const LAYER_STAGE_PRESETS = [
  { id: 'walls', labelFa: '۱. دیوار', shortLabelFa: 'دیوار' },
  { id: 'utilities', labelFa: '۲. تأسیسات', shortLabelFa: 'تأسیسات' },
  { id: 'units', labelFa: '۳. یونیت', shortLabelFa: 'یونیت' },
  { id: 'all', labelFa: 'نمای کامل', shortLabelFa: 'کامل' },
];

export function createDefaultStudioLayers() {
  const out = {};
  for (const key of STUDIO_LAYER_KEYS) {
    out[key] = { visible: true, locked: false };
  }
  return out;
}

export function normalizeStudioLayers(raw) {
  const base = createDefaultStudioLayers();
  if (!raw || typeof raw !== 'object') return base;
  for (const key of STUDIO_LAYER_KEYS) {
    const entry = raw[key];
    if (entry && typeof entry === 'object') {
      base[key] = {
        visible: entry.visible !== false,
        locked: Boolean(entry.locked),
      };
    }
  }
  return base;
}

export function studioLayersForStage(stage, prevStudioLayers) {
  const prev = normalizeStudioLayers(prevStudioLayers);
  const next = {};
  for (const key of STUDIO_LAYER_KEYS) {
    next[key] = { ...prev[key] };
  }
  if (stage === 'walls') {
    next.wallsColumns.visible = true;
    next.utilities.visible = false;
    next.baseCabinets.visible = false;
    next.wallCabinets.visible = false;
    next.surfacesTrim.visible = false;
    next.dimensionsRulers.visible = true;
    next.freeDrafting.visible = true;
  } else if (stage === 'utilities') {
    next.wallsColumns.visible = true;
    next.utilities.visible = true;
    next.baseCabinets.visible = true;
    next.wallCabinets.visible = true;
    next.surfacesTrim.visible = true;
    next.dimensionsRulers.visible = true;
    next.freeDrafting.visible = true;
  } else {
    for (const key of STUDIO_LAYER_KEYS) {
      next[key].visible = true;
    }
  }
  return next;
}

export function deriveLegacyParallaxLayers(studioLayers, prevParallax) {
  const sl = normalizeStudioLayers(studioLayers);
  return {
    walls: sl.wallsColumns.visible,
    utilities: sl.utilities.visible,
    units: sl.baseCabinets.visible || sl.wallCabinets.visible,
    xrayUnits: Boolean(prevParallax?.xrayUnits),
  };
}

export function syncStudioLayersFromLegacyParallax(parallaxLayers, prevStudioLayers) {
  const prev = normalizeStudioLayers(prevStudioLayers);
  if (!parallaxLayers || typeof parallaxLayers !== 'object') return prev;
  const next = {};
  for (const key of STUDIO_LAYER_KEYS) {
    next[key] = { ...prev[key] };
  }
  if (typeof parallaxLayers.walls === 'boolean') {
    next.wallsColumns.visible = parallaxLayers.walls;
  }
  if (typeof parallaxLayers.utilities === 'boolean') {
    next.utilities.visible = parallaxLayers.utilities;
  }
  if (typeof parallaxLayers.units === 'boolean') {
    next.baseCabinets.visible = parallaxLayers.units;
    next.wallCabinets.visible = parallaxLayers.units;
    next.surfacesTrim.visible = parallaxLayers.units;
  }
  return next;
}

export function resolveUnitLayerKey(unit) {
  if (!unit) return 'baseCabinets';
  const cat = String(unit.category || '').toLowerCase();
  const ut = String(unit.unitType || '').toLowerCase();
  if (cat === 'wall' || ut.startsWith('wall_') || ut === 'hood' || ut === 'hood_unit') {
    return 'wallCabinets';
  }
  return 'baseCabinets';
}

export function isLayerVisible(studioLayers, parallaxLayers, layerKey) {
  const sl = studioLayers?.[layerKey];
  if (sl && typeof sl.visible === 'boolean') return sl.visible;
  if (!parallaxLayers) return true;
  if (layerKey === 'wallsColumns') return parallaxLayers.walls !== false;
  if (layerKey === 'utilities') return parallaxLayers.utilities !== false;
  if (layerKey === 'baseCabinets' || layerKey === 'wallCabinets' || layerKey === 'surfacesTrim') {
    return parallaxLayers.units !== false;
  }
  return true;
}

export function isLayerLocked(studioLayers, layerKey) {
  return Boolean(studioLayers?.[layerKey]?.locked);
}

export function isUnitLayerVisible(unit, studioLayers, parallaxLayers) {
  const key = resolveUnitLayerKey(unit);
  return isLayerVisible(studioLayers, parallaxLayers, key);
}

export function isUnitLayerLocked(unit, studioLayers) {
  const key = resolveUnitLayerKey(unit);
  return isLayerLocked(studioLayers, key);
}
