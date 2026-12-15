import { Injectable, Logger } from '@nestjs/common';
import { AnalyzeDesignPhotoDto, DesignPhotoVisualHintsDto } from './dto/wood-industry.dto';
import { normalizePieceStationCode, WORKSHOP_STATION_ORDER } from './piece-routing';

export type DesignPhotoAnalysisMode = 'gemini' | 'openai' | 'heuristic';
export type DesignOverlayMode = 'full_overlay' | 'half_overlay' | 'inset';

export interface DesignPhotoFeatures {
  hasArch: boolean;
  hasGlassDoors: boolean;
  hasLedLiner: boolean;
  hasStemwareRack: boolean;
  hasScallopedPlinth: boolean;
  hasMiter45: boolean;
  hasVeneerWood: boolean;
  hasDrawers: boolean;
  drawerCount: number;
}

export interface DesignPhotoDimensions {
  width: number;
  height: number;
  depth: number;
  upperDepth?: number;
}

export interface DesignPhotoAnalysisResult {
  mode: DesignPhotoAnalysisMode;
  confidence: number;
  templateId: string;
  unitType: string;
  categoryId: string;
  title: string;
  dimensions: DesignPhotoDimensions;
  overlayMode: DesignOverlayMode;
  doorStyle: string;
  carcassMaterialId: string;
  doorMaterialId: string;
  finishId: string | null;
  features: DesignPhotoFeatures;
  detectedFeaturesFa: string[];
  suggestedStations: string[];
  productionNotesFa: string[];
}

interface TemplatePreset {
  templateId: string;
  unitType: string;
  categoryId: string;
  title: string;
  dimensions: DesignPhotoDimensions;
  overlayMode: DesignOverlayMode;
  doorStyle: string;
  carcassMaterialId: string;
  doorMaterialId: string;
  finishId: string | null;
  features: DesignPhotoFeatures;
  defaultRequiresPaint?: boolean;
  defaultRequiresCnc?: boolean;
}

const PROVIDER_TIMEOUT_MS = 12_000;

export const SUPPORTED_DESIGN_TEMPLATE_IDS = [
  'ut_coffee_bar_arched',
  'ut_coffee_bar_modern',
  'ut_coffee_bar_classic',
  'ut_island_waterfall',
  'ut_island_l_shape',
  'ut_desk_office',
  'ut_desk_executive',
  'ut_desk_l_shaped',
  'ut_table_dining',
  'ut_table_meeting',
  'ut_table_bar',
  'ut_table_coffee',
  'ut_tv_console',
  'ut_tv_wall',
  'ut_console_vanity',
  'ut_bathroom_vanity',
  'ut_shoe_cabinet',
  'ut_reception_counter',
  'ut_wardrobe_sliding',
  'ut_tall_wardrobe',
  'ut_base_standard',
  'ut_wall_standard',
  'ut_tall_oven',
  'ut_fridge_side',
] as const;

const VALID_MATERIAL_IDS = new Set([
  'white_16',
  'oak_18',
  'walnut_18',
  'highgloss_16',
  'pvc_16',
  'raw_18',
  'marble_black',
  'quartz_white',
]);

const VALID_FINISH_IDS = new Set([
  'finish_melamine',
  'finish_veneer_press',
  'finish_vacuum',
  'finish_polyurethane',
]);

const VALID_DOOR_STYLES = new Set([
  'flat',
  'fluted',
  'shaker',
  'linea',
  'glass',
  'arch',
  'double_frame',
]);

const BASE_FEATURES: DesignPhotoFeatures = {
  hasArch: false,
  hasGlassDoors: false,
  hasLedLiner: false,
  hasStemwareRack: false,
  hasScallopedPlinth: false,
  hasMiter45: false,
  hasVeneerWood: false,
  hasDrawers: false,
  drawerCount: 0,
};

function makeFeatures(overrides: Partial<DesignPhotoFeatures> = {}): DesignPhotoFeatures {
  const drawerCount = Math.max(0, Math.min(12, Math.round(Number(overrides.drawerCount ?? 0) || 0)));
  const hasDrawers = overrides.hasDrawers !== undefined ? Boolean(overrides.hasDrawers) : drawerCount > 0;
  return {
    ...BASE_FEATURES,
    ...overrides,
    hasDrawers,
    drawerCount: hasDrawers ? Math.max(1, drawerCount || 2) : 0,
  };
}

const TEMPLATE_CATALOG: Record<string, TemplatePreset> = {
  ut_coffee_bar_arched: {
    templateId: 'ut_coffee_bar_arched',
    unitType: 'coffee_bar',
    categoryId: 'coffee_bar',
    title: 'کافی‌بار آرک‌دار نئوکلاسیک شیشه‌خور',
    dimensions: { width: 1200, height: 2150, depth: 500, upperDepth: 340 },
    overlayMode: 'inset',
    doorStyle: 'arch',
    carcassMaterialId: 'oak_18',
    doorMaterialId: 'raw_18',
    finishId: 'finish_veneer_press',
    features: makeFeatures({
      hasArch: true,
      hasGlassDoors: true,
      hasLedLiner: true,
      hasStemwareRack: true,
      hasScallopedPlinth: true,
      hasVeneerWood: true,
      hasDrawers: true,
      drawerCount: 2,
    }),
    defaultRequiresCnc: true,
  },
  ut_coffee_bar_modern: {
    templateId: 'ut_coffee_bar_modern',
    unitType: 'coffee_bar',
    categoryId: 'coffee_bar',
    title: 'کافی‌بار مدرن لاینردار با نیش باز',
    dimensions: { width: 1200, height: 2150, depth: 580, upperDepth: 360 },
    overlayMode: 'full_overlay',
    doorStyle: 'fluted',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'walnut_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasLedLiner: true,
      hasDrawers: true,
      drawerCount: 2,
    }),
    defaultRequiresCnc: true,
  },
  ut_coffee_bar_classic: {
    templateId: 'ut_coffee_bar_classic',
    unitType: 'coffee_bar',
    categoryId: 'coffee_bar',
    title: 'کافی‌بار کلاسیک تاج‌دار با قاب شیکر',
    dimensions: { width: 1400, height: 2200, depth: 580, upperDepth: 350 },
    overlayMode: 'inset',
    doorStyle: 'shaker',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'raw_18',
    finishId: 'finish_polyurethane',
    features: makeFeatures({
      hasGlassDoors: true,
      hasLedLiner: true,
      hasScallopedPlinth: true,
      hasDrawers: true,
      drawerCount: 2,
    }),
    defaultRequiresPaint: true,
    defaultRequiresCnc: true,
  },
  ut_island_waterfall: {
    templateId: 'ut_island_waterfall',
    unitType: 'island',
    categoryId: 'island_table',
    title: 'جزیره آبشاری فارسی‌بر ۴۵ درجه',
    dimensions: { width: 2200, height: 900, depth: 950 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'walnut_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasMiter45: true,
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresCnc: true,
  },
  ut_island_l_shape: {
    templateId: 'ut_island_l_shape',
    unitType: 'island_l_shape',
    categoryId: 'island_table',
    title: 'جزیره L شکل با کانتر صبحانه‌خوری',
    dimensions: { width: 2400, height: 900, depth: 1200 },
    overlayMode: 'full_overlay',
    doorStyle: 'fluted',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'oak_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasMiter45: true,
      hasLedLiner: true,
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresCnc: true,
  },
  ut_desk_office: {
    templateId: 'ut_desk_office',
    unitType: 'desk_office',
    categoryId: 'desks_tables',
    title: 'میز کار اداری مدرن با فایل کشویی',
    dimensions: { width: 1400, height: 750, depth: 650 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'oak_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresCnc: true,
  },
  ut_desk_executive: {
    templateId: 'ut_desk_executive',
    unitType: 'desk_executive',
    categoryId: 'desks_tables',
    title: 'میز مدیریت لاکچری روکش چوب با لاینر نوری',
    dimensions: { width: 2000, height: 760, depth: 900 },
    overlayMode: 'full_overlay',
    doorStyle: 'fluted',
    carcassMaterialId: 'walnut_18',
    doorMaterialId: 'walnut_18',
    finishId: 'finish_veneer_press',
    features: makeFeatures({
      hasMiter45: true,
      hasLedLiner: true,
      hasVeneerWood: true,
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresCnc: true,
  },
  ut_desk_l_shaped: {
    templateId: 'ut_desk_l_shaped',
    unitType: 'desk_l_shaped',
    categoryId: 'desks_tables',
    title: 'میز کار L شکل با کنسول جانبی',
    dimensions: { width: 1600, height: 750, depth: 1400 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'oak_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresCnc: true,
  },
  ut_table_dining: {
    templateId: 'ut_table_dining',
    unitType: 'table_dining',
    categoryId: 'desks_tables',
    title: 'میز ناهارخوری چوبی ۶ تا ۸ نفره',
    dimensions: { width: 1800, height: 760, depth: 950 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'oak_18',
    doorMaterialId: 'oak_18',
    finishId: 'finish_veneer_press',
    features: makeFeatures({
      hasVeneerWood: true,
    }),
    defaultRequiresCnc: true,
  },
  ut_table_meeting: {
    templateId: 'ut_table_meeting',
    unitType: 'table_meeting',
    categoryId: 'desks_tables',
    title: 'میز کنفرانس و جلسات اداری',
    dimensions: { width: 2600, height: 760, depth: 1100 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'walnut_18',
    doorMaterialId: 'walnut_18',
    finishId: 'finish_veneer_press',
    features: makeFeatures({
      hasVeneerWood: true,
    }),
    defaultRequiresCnc: true,
  },
  ut_table_bar: {
    templateId: 'ut_table_bar',
    unitType: 'table_bar',
    categoryId: 'desks_tables',
    title: 'میز بار بلند با اتصال فارسی‌بر',
    dimensions: { width: 1400, height: 1050, depth: 550 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'oak_18',
    doorMaterialId: 'oak_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasMiter45: true,
    }),
    defaultRequiresCnc: true,
  },
  ut_table_coffee: {
    templateId: 'ut_table_coffee',
    unitType: 'table_coffee',
    categoryId: 'desks_tables',
    title: 'میز جلو مبلی مدرن کشودار',
    dimensions: { width: 1100, height: 420, depth: 650 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'walnut_18',
    doorMaterialId: 'walnut_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 2,
    }),
    defaultRequiresCnc: true,
  },
  ut_tv_console: {
    templateId: 'ut_tv_console',
    unitType: 'tv_console',
    categoryId: 'tv_console',
    title: 'میز تلویزیون مدرن کشودار',
    dimensions: { width: 1800, height: 480, depth: 420 },
    overlayMode: 'full_overlay',
    doorStyle: 'fluted',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'oak_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasLedLiner: true,
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresCnc: true,
  },
  ut_tv_wall: {
    templateId: 'ut_tv_wall',
    unitType: 'tv_wall',
    categoryId: 'tv_console',
    title: 'تی‌وی‌وال کامل با ترمووال و نور مخفی',
    dimensions: { width: 2800, height: 2400, depth: 400 },
    overlayMode: 'full_overlay',
    doorStyle: 'fluted',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'walnut_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasGlassDoors: true,
      hasLedLiner: true,
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresCnc: true,
  },
  ut_console_vanity: {
    templateId: 'ut_console_vanity',
    unitType: 'console_vanity',
    categoryId: 'tv_console',
    title: 'میز آرایش و کنسول آینه‌دار',
    dimensions: { width: 1200, height: 800, depth: 450 },
    overlayMode: 'full_overlay',
    doorStyle: 'fluted',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'raw_18',
    finishId: 'finish_polyurethane',
    features: makeFeatures({
      hasLedLiner: true,
      hasDrawers: true,
      drawerCount: 2,
    }),
    defaultRequiresPaint: true,
    defaultRequiresCnc: true,
  },
  ut_bathroom_vanity: {
    templateId: 'ut_bathroom_vanity',
    unitType: 'bathroom_vanity',
    categoryId: 'vanity_entry',
    title: 'کابینت روشویی تمام PVC ضدآب',
    dimensions: { width: 900, height: 550, depth: 480 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'pvc_16',
    doorMaterialId: 'pvc_16',
    finishId: 'finish_polyurethane',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 2,
    }),
    defaultRequiresPaint: true,
    defaultRequiresCnc: true,
  },
  ut_shoe_cabinet: {
    templateId: 'ut_shoe_cabinet',
    unitType: 'shoe_cabinet',
    categoryId: 'vanity_entry',
    title: 'جاکفشی مدرن ورودی با کشوی اکسسوری',
    dimensions: { width: 1000, height: 1150, depth: 360 },
    overlayMode: 'full_overlay',
    doorStyle: 'linea',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'oak_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 1,
    }),
    defaultRequiresCnc: true,
  },
  ut_reception_counter: {
    templateId: 'ut_reception_counter',
    unitType: 'reception_counter',
    categoryId: 'commercial_counter',
    title: 'کانتر پذیرش تجاری با نورپردازی خطی',
    dimensions: { width: 2200, height: 1100, depth: 650 },
    overlayMode: 'full_overlay',
    doorStyle: 'fluted',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'walnut_18',
    finishId: 'finish_polyurethane',
    features: makeFeatures({
      hasMiter45: true,
      hasLedLiner: true,
      hasDrawers: true,
      drawerCount: 2,
    }),
    defaultRequiresPaint: true,
    defaultRequiresCnc: true,
  },
  ut_wardrobe_sliding: {
    templateId: 'ut_wardrobe_sliding',
    unitType: 'wardrobe_sliding',
    categoryId: 'closet_wardrobe',
    title: 'کمد دیواری ریلی قدی با ریل آرام‌بند',
    dimensions: { width: 2000, height: 2400, depth: 600 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'white_16',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 4,
    }),
    defaultRequiresCnc: true,
  },
  ut_tall_wardrobe: {
    templateId: 'ut_tall_wardrobe',
    unitType: 'tall_wardrobe',
    categoryId: 'closet_wardrobe',
    title: 'کمد لباس لولایی قدی نئوکلاسیک',
    dimensions: { width: 1200, height: 2400, depth: 600 },
    overlayMode: 'full_overlay',
    doorStyle: 'shaker',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'raw_18',
    finishId: 'finish_polyurethane',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 3,
    }),
    defaultRequiresPaint: true,
    defaultRequiresCnc: true,
  },
  ut_base_standard: {
    templateId: 'ut_base_standard',
    unitType: 'base_standard',
    categoryId: 'base_kitchen',
    title: 'کابینت زمینی استاندارد دولنگه',
    dimensions: { width: 800, height: 850, depth: 560 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'white_16',
    finishId: 'finish_melamine',
    features: makeFeatures(),
  },
  ut_wall_standard: {
    templateId: 'ut_wall_standard',
    unitType: 'wall_standard',
    categoryId: 'wall_hood',
    title: 'کابینت هوایی استاندارد دیواری',
    dimensions: { width: 800, height: 720, depth: 340 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'white_16',
    finishId: 'finish_melamine',
    features: makeFeatures(),
  },
  ut_tall_oven: {
    templateId: 'ut_tall_oven',
    unitType: 'tall_oven',
    categoryId: 'tall_equipment',
    title: 'کمد قدی فر و مایکروویو توکار',
    dimensions: { width: 600, height: 2150, depth: 600 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'oak_18',
    finishId: 'finish_melamine',
    features: makeFeatures({
      hasDrawers: true,
      drawerCount: 2,
    }),
  },
  ut_fridge_side: {
    templateId: 'ut_fridge_side',
    unitType: 'fridge_box',
    categoryId: 'tall_equipment',
    title: 'باکس یخچال ساید با یونیت هوایی بالا',
    dimensions: { width: 1000, height: 2150, depth: 650 },
    overlayMode: 'full_overlay',
    doorStyle: 'flat',
    carcassMaterialId: 'white_16',
    doorMaterialId: 'white_16',
    finishId: 'finish_melamine',
    features: makeFeatures(),
  },
};

function normalizeHintText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/\u200c/g, ' ')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[_/\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function hasAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

function clampDim(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.round(Math.min(max, Math.max(min, num)));
}

function clampConfidence(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(1, Math.max(0, num)) * 100) / 100;
}

function extractImagePayload(
  imageBase64?: string,
  explicitMimeType?: string,
): { rawBase64: string; mimeType: string } | null {
  const trimmed = String(imageBase64 ?? '').trim();
  if (!trimmed) return null;

  const dataUrlMatch = /^data:([^;,]+);base64,(.+)$/is.exec(trimmed);
  if (dataUrlMatch) {
    const detectedMime = dataUrlMatch[1].trim().toLowerCase();
    const raw = dataUrlMatch[2].replace(/\s+/g, '');
    if (!raw) return null;
    return {
      rawBase64: raw,
      mimeType: explicitMimeType?.trim() || detectedMime || 'image/jpeg',
    };
  }

  const clean = trimmed.replace(/\s+/g, '');
  if (!clean) return null;
  return {
    rawBase64: clean,
    mimeType: explicitMimeType?.trim() || 'image/jpeg',
  };
}

function parseJsonObjectFromLlmText(rawText: string): Record<string, any> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(stripped);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, any>;
    }
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, any>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function orderCanonicalStations(codes: Iterable<string>): string[] {
  const normalized = new Set<string>();
  for (const raw of codes) {
    const code = normalizePieceStationCode(raw);
    if (code && WORKSHOP_STATION_ORDER.includes(code)) {
      normalized.add(code);
    }
  }
  return Array.from(normalized).sort(
    (a, b) => WORKSHOP_STATION_ORDER.indexOf(a) - WORKSHOP_STATION_ORDER.indexOf(b),
  );
}

export function computeSuggestedStations(params: {
  finishId: string | null;
  doorStyle: string;
  doorMaterialId: string;
  features: DesignPhotoFeatures;
  requiresPaint?: boolean;
  requiresCnc?: boolean;
}): string[] {
  const { finishId, doorStyle, doorMaterialId, features } = params;
  const finish = String(finishId ?? '').toLowerCase();

  const needsVeneerPress =
    finish === 'finish_veneer_press' || features.hasVeneerWood;
  const needsVacuum = finish === 'finish_vacuum';
  const needsPaint =
    !needsVeneerPress &&
    !needsVacuum &&
    (Boolean(params.requiresPaint) ||
      finish === 'finish_polyurethane' ||
      (!finish && doorMaterialId === 'raw_18'));
  const needsCnc =
    Boolean(params.requiresCnc) ||
    (Boolean(doorStyle) && doorStyle !== 'flat') ||
    features.hasArch ||
    features.hasGlassDoors ||
    features.hasLedLiner ||
    features.hasScallopedPlinth ||
    needsVacuum;

  const stations = new Set<string>(['SAW', 'ASSM', 'QC_PACK', 'LOAD']);

  if (needsVeneerPress) {
    stations.add('VENEER_PRESS');
  }
  if (!needsVacuum && !needsPaint) {
    stations.add('EDGE');
  }
  if (needsCnc) {
    stations.add('CNC');
  }
  if (features.hasMiter45) {
    stations.add('MITER');
  }
  if (needsVacuum) {
    stations.add('SANDING');
    stations.add('GLUE');
    stations.add('VACUUM');
  } else if (needsVeneerPress) {
    stations.add('SANDING');
  } else if (needsPaint) {
    stations.add('SANDING');
    stations.add('PAINT');
  }
  if (features.hasGlassDoors) {
    stations.add('GLASS');
  }

  return orderCanonicalStations(stations);
}

function buildDetectedFeaturesFa(
  overlayMode: DesignOverlayMode,
  doorStyle: string,
  finishId: string | null,
  features: DesignPhotoFeatures,
): string[] {
  const list: string[] = [];

  if (features.hasArch) list.push('قوس آرک CNC در تاج و قاب درب‌ها');
  if (features.hasGlassDoors) list.push('درب شیشه‌خور / ویترینی با فاق CNC');
  if (features.hasLedLiner) list.push('شیار نور مخفی لاینر LED');
  if (features.hasStemwareRack) list.push('آویز گیلاس‌خور سقفی (Stemware Rack)');
  if (features.hasScallopedPlinth) list.push('پاخور قوسی طرح‌دار کلاسیک (Scalloped Plinth)');
  if (features.hasMiter45) list.push('اتصال فارسی‌بر ۴۵ درجه (آبشاری)');
  if (features.hasVeneerWood || finishId === 'finish_veneer_press') {
    list.push('روکش چوب طبیعی نیازمند پرس روکش');
  }
  if (finishId === 'finish_vacuum') list.push('روکش وکیوم / ممبران با چسب حرارتی');
  if (finishId === 'finish_polyurethane') list.push('پوشش رنگ پلی‌اورتان کارگاهی');
  if (overlayMode === 'inset') list.push('درب توکار داخل بدنه (Inset)');
  else if (overlayMode === 'half_overlay') list.push('درب نیم‌روبند (Half Overlay)');
  if (doorStyle === 'fluted') list.push('نمای شیاری / کرکره‌ای (Fluted)');
  else if (doorStyle === 'shaker') list.push('قاب کلاسیک شیکر CNC');
  else if (doorStyle === 'linea') list.push('طرح خطی لاینر (Linea)');
  if (features.hasDrawers && features.drawerCount > 0) {
    list.push(`دارای ${features.drawerCount} کشو با ریل آرام‌بند`);
  }

  if (list.length === 0) {
    list.push('یونیت استاندارد مدرن با بدنه ملامینه');
  }

  return Array.from(new Set(list));
}

function buildProductionNotesFa(
  stations: string[],
  overlayMode: DesignOverlayMode,
  features: DesignPhotoFeatures,
): string[] {
  const notes: string[] = [];

  if (stations.includes('VENEER_PRESS')) {
    notes.push('ابتدا ورق‌های روکش طبیعی در ایستگاه پرس روکش (VENEER_PRESS) پرس و هم‌رگه شوند.');
  }
  if (stations.includes('CNC')) {
    const cncDetails: string[] = [];
    if (features.hasArch) cncDetails.push('برش قوس آرک');
    if (features.hasGlassDoors) cncDetails.push('فاق شیشه‌خور');
    if (features.hasLedLiner) cncDetails.push('شیار لاینر LED');
    if (features.hasScallopedPlinth) cncDetails.push('طرح پاخور قوسی');
    notes.push(
      cncDetails.length > 0
        ? `عملیات CNC شامل ${cncDetails.join('، ')} پیش از پرداخت انجام شود.`
        : 'ماشین‌کاری شیارها و سوراخ‌کاری CNC پیش از مونتاژ انجام شود.',
    );
  }
  if (stations.includes('MITER')) {
    notes.push('لبه‌های اتصال آبشاری با زاویه دقیق ۴۵ درجه در ایستگاه فارسی‌بر (MITER) اجرا شود.');
  }
  if (stations.includes('VACUUM')) {
    notes.push('پس از سنباده‌کاری نرم و پاشش چسب وکیوم (GLUE)، پرس ممبران در ایستگاه VACUUM انجام شود.');
  } else if (stations.includes('PAINT')) {
    notes.push('پس از سنباده‌کاری کامل (SANDING)، آستر و رنگ نهایی در سالن رنگ (PAINT) اجرا و خشک شود.');
  }
  if (stations.includes('GLASS')) {
    notes.push('برش و جاگذاری شیشه در ایستگاه شیشه (GLASS) پیش از مونتاژ نهایی کنترل شود.');
  }
  if (overlayMode === 'inset') {
    notes.push('به دلیل نصب توکار درب‌ها (Inset)، از لولای توکار (Cranked 18mm) و درز محیطی ۲ میلی‌متر استفاده شود.');
  }
  if (features.hasStemwareRack) {
    notes.push('شاخک‌های آویز گیلاس‌خور سقفی در بخش بالایی یونیت پیش از بسته‌بندی تست و نصب شوند.');
  }
  if (notes.length === 0) {
    notes.push('برش ورق، نوارکاری PVC و مونتاژ مطابق لیست برش استاندارد کارگاه انجام شود.');
  }

  return notes;
}

@Injectable()
export class DesignPhotoAnalyzerService {
  private readonly logger = new Logger(DesignPhotoAnalyzerService.name);

  async analyzeDesignPhoto(dto: AnalyzeDesignPhotoDto): Promise<DesignPhotoAnalysisResult> {
    const safeDto: AnalyzeDesignPhotoDto = dto ?? {};
    const image = extractImagePayload(safeDto.imageBase64, safeDto.mimeType);
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const openaiKey = process.env.OPENAI_API_KEY?.trim();

    if (geminiKey && image) {
      try {
        const result = await this.analyzeWithGemini(geminiKey, image.rawBase64, image.mimeType, safeDto);
        if (result) return result;
      } catch (err) {
        this.logger.warn(
          `Gemini vision analysis failed; falling back to heuristic: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return this.analyzeHeuristic(safeDto);
    }

    if (openaiKey && image) {
      try {
        const result = await this.analyzeWithOpenAi(openaiKey, image.rawBase64, image.mimeType, safeDto);
        if (result) return result;
      } catch (err) {
        this.logger.warn(
          `OpenAI vision analysis failed; falling back to heuristic: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return this.analyzeHeuristic(safeDto);
    }

    return this.analyzeHeuristic(safeDto);
  }

  private buildVisionPrompt(dto: AnalyzeDesignPhotoDto): string {
    const hintPart = dto.hint ? `User hint / filename: "${dto.hint}".` : 'No user text hint provided.';
    const visualPart = dto.visualHints
      ? `Client visual hints: ${JSON.stringify(dto.visualHints)}.`
      : '';

    return [
      'You are Kardo Wood Industry CAD/CAM design vision analyzer.',
      'Inspect the attached cabinet or furniture photo and return ONLY a single valid JSON object (no markdown, no explanation).',
      `Choose the closest templateId strictly from this list: ${SUPPORTED_DESIGN_TEMPLATE_IDS.join(', ')}.`,
      `Valid material IDs: ${Array.from(VALID_MATERIAL_IDS).join(', ')}.`,
      `Valid finish IDs: ${Array.from(VALID_FINISH_IDS).join(', ')} (or null).`,
      `Valid doorStyle values: ${Array.from(VALID_DOOR_STYLES).join(', ')}.`,
      'Valid overlayMode values: full_overlay, half_overlay, inset.',
      hintPart,
      visualPart,
      'Return JSON with exact keys:',
      '{',
      '  "confidence": 0.0-1.0,',
      '  "templateId": string,',
      '  "title": string (Persian concise furniture title),',
      '  "dimensions": { "width": number_mm, "height": number_mm, "depth": number_mm, "upperDepth"?: number_mm },',
      '  "overlayMode": "full_overlay" | "half_overlay" | "inset",',
      '  "doorStyle": string,',
      '  "carcassMaterialId": string,',
      '  "doorMaterialId": string,',
      '  "finishId": string | null,',
      '  "features": {',
      '    "hasArch": boolean, "hasGlassDoors": boolean, "hasLedLiner": boolean,',
      '    "hasStemwareRack": boolean, "hasScallopedPlinth": boolean, "hasMiter45": boolean,',
      '    "hasVeneerWood": boolean, "hasDrawers": boolean, "drawerCount": number',
      '  },',
      '  "detectedFeaturesFa": string[],',
      '  "productionNotesFa": string[]',
      '}',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private async fetchJsonWithTimeout(url: string, init: RequestInit): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  private async analyzeWithGemini(
    apiKey: string,
    rawBase64: string,
    mimeType: string,
    dto: AnalyzeDesignPhotoDto,
  ): Promise<DesignPhotoAnalysisResult | null> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: this.buildVisionPrompt(dto) },
            { inlineData: { mimeType, data: rawBase64 } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.15,
      },
    };

    const responseJson = await this.fetchJsonWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const text = responseJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Empty Gemini response text');
    }

    const parsed = parseJsonObjectFromLlmText(text);
    if (!parsed) {
      throw new Error('Malformed JSON from Gemini');
    }

    return this.normalizeLlmResult('gemini', parsed);
  }

  private async analyzeWithOpenAi(
    apiKey: string,
    rawBase64: string,
    mimeType: string,
    dto: AnalyzeDesignPhotoDto,
  ): Promise<DesignPhotoAnalysisResult | null> {
    const url = 'https://api.openai.com/v1/chat/completions';
    const payload = {
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      temperature: 0.15,
      messages: [
        {
          role: 'system',
          content:
            'You are Kardo Wood Industry CAD/CAM vision analyzer. Return strictly valid JSON matching the requested schema.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: this.buildVisionPrompt(dto) },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${rawBase64}` },
            },
          ],
        },
      ],
    };

    const responseJson = await this.fetchJsonWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    const text = responseJson?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Empty OpenAI response content');
    }

    const parsed = parseJsonObjectFromLlmText(text);
    if (!parsed) {
      throw new Error('Malformed JSON from OpenAI');
    }

    return this.normalizeLlmResult('openai', parsed);
  }

  private normalizeLlmResult(
    mode: 'gemini' | 'openai',
    raw: Record<string, any>,
  ): DesignPhotoAnalysisResult {
    const rawTemplateId = typeof raw.templateId === 'string' ? raw.templateId.trim() : '';
    const preset = TEMPLATE_CATALOG[rawTemplateId] ?? TEMPLATE_CATALOG.ut_base_standard;

    const rawOverlay = typeof raw.overlayMode === 'string' ? raw.overlayMode.trim().toLowerCase() : '';
    const overlayMode: DesignOverlayMode =
      rawOverlay === 'inset' || rawOverlay === 'half_overlay' || rawOverlay === 'full_overlay'
        ? rawOverlay
        : preset.overlayMode;

    const rawDoorStyle = typeof raw.doorStyle === 'string' ? raw.doorStyle.trim().toLowerCase() : '';
    const doorStyle = VALID_DOOR_STYLES.has(rawDoorStyle) ? rawDoorStyle : preset.doorStyle;

    const rawCarcass = typeof raw.carcassMaterialId === 'string' ? raw.carcassMaterialId.trim() : '';
    const carcassMaterialId = VALID_MATERIAL_IDS.has(rawCarcass) ? rawCarcass : preset.carcassMaterialId;

    const rawDoorMat = typeof raw.doorMaterialId === 'string' ? raw.doorMaterialId.trim() : '';
    const doorMaterialId = VALID_MATERIAL_IDS.has(rawDoorMat) ? rawDoorMat : preset.doorMaterialId;

    let finishId: string | null = preset.finishId;
    if (raw.finishId === null) {
      finishId = null;
    } else if (typeof raw.finishId === 'string' && VALID_FINISH_IDS.has(raw.finishId.trim())) {
      finishId = raw.finishId.trim();
    }

    const rawDims = raw.dimensions && typeof raw.dimensions === 'object' ? raw.dimensions : {};
    const dimensions: DesignPhotoDimensions = {
      width: clampDim(rawDims.width, preset.dimensions.width, 250, 5000),
      height: clampDim(rawDims.height, preset.dimensions.height, 250, 3200),
      depth: clampDim(rawDims.depth, preset.dimensions.depth, 200, 1800),
    };
    if (rawDims.upperDepth !== undefined || preset.dimensions.upperDepth !== undefined) {
      dimensions.upperDepth = clampDim(
        rawDims.upperDepth,
        preset.dimensions.upperDepth ?? Math.round(dimensions.depth * 0.68),
        180,
        900,
      );
    }

    const rf = raw.features && typeof raw.features === 'object' ? raw.features : {};
    const features = makeFeatures({
      hasArch: typeof rf.hasArch === 'boolean' ? rf.hasArch : preset.features.hasArch,
      hasGlassDoors:
        typeof rf.hasGlassDoors === 'boolean' ? rf.hasGlassDoors : preset.features.hasGlassDoors,
      hasLedLiner: typeof rf.hasLedLiner === 'boolean' ? rf.hasLedLiner : preset.features.hasLedLiner,
      hasStemwareRack:
        typeof rf.hasStemwareRack === 'boolean' ? rf.hasStemwareRack : preset.features.hasStemwareRack,
      hasScallopedPlinth:
        typeof rf.hasScallopedPlinth === 'boolean'
          ? rf.hasScallopedPlinth
          : preset.features.hasScallopedPlinth,
      hasMiter45: typeof rf.hasMiter45 === 'boolean' ? rf.hasMiter45 : preset.features.hasMiter45,
      hasVeneerWood:
        typeof rf.hasVeneerWood === 'boolean' ? rf.hasVeneerWood : preset.features.hasVeneerWood,
      hasDrawers: typeof rf.hasDrawers === 'boolean' ? rf.hasDrawers : preset.features.hasDrawers,
      drawerCount:
        typeof rf.drawerCount === 'number' && Number.isFinite(rf.drawerCount)
          ? rf.drawerCount
          : preset.features.drawerCount,
    });

    const suggestedStations = computeSuggestedStations({
      finishId,
      doorStyle,
      doorMaterialId,
      features,
      requiresPaint: preset.defaultRequiresPaint,
      requiresCnc: preset.defaultRequiresCnc,
    });

    const llmFeaturesFa = Array.isArray(raw.detectedFeaturesFa)
      ? raw.detectedFeaturesFa.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const llmNotesFa = Array.isArray(raw.productionNotesFa)
      ? raw.productionNotesFa.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];

    const title =
      typeof raw.title === 'string' && raw.title.trim().length >= 3 ? raw.title.trim() : preset.title;

    return {
      mode,
      confidence: clampConfidence(raw.confidence, 0.88),
      templateId: preset.templateId,
      unitType: preset.unitType,
      categoryId: preset.categoryId,
      title,
      dimensions,
      overlayMode,
      doorStyle,
      carcassMaterialId,
      doorMaterialId,
      finishId,
      features,
      detectedFeaturesFa:
        llmFeaturesFa.length > 0
          ? llmFeaturesFa
          : buildDetectedFeaturesFa(overlayMode, doorStyle, finishId, features),
      suggestedStations,
      productionNotesFa:
        llmNotesFa.length > 0
          ? llmNotesFa
          : buildProductionNotesFa(suggestedStations, overlayMode, features),
    };
  }

  analyzeHeuristic(dto: AnalyzeDesignPhotoDto): DesignPhotoAnalysisResult {
    const hint = normalizeHintText(dto.hint);
    const vh: DesignPhotoVisualHintsDto = dto.visualHints ?? {};
    const aspectRatio =
      typeof vh.aspectRatio === 'number' && Number.isFinite(vh.aspectRatio) && vh.aspectRatio > 0
        ? vh.aspectRatio
        : vh.widthPx && vh.heightPx && vh.heightPx > 0
          ? vh.widthPx / vh.heightPx
          : undefined;

    const { templateId, confidence } = this.pickHeuristicTemplate(hint, vh, aspectRatio);
    const preset = TEMPLATE_CATALOG[templateId] ?? TEMPLATE_CATALOG.ut_base_standard;

    const features: DesignPhotoFeatures = { ...preset.features };
    let overlayMode: DesignOverlayMode = preset.overlayMode;
    let doorStyle = preset.doorStyle;
    let carcassMaterialId = preset.carcassMaterialId;
    let doorMaterialId = preset.doorMaterialId;
    let finishId: string | null = preset.finishId;
    let requiresPaint = Boolean(preset.defaultRequiresPaint);
    let requiresCnc = Boolean(preset.defaultRequiresCnc);
    const dimensions: DesignPhotoDimensions = { ...preset.dimensions };

    // Apply explicit Persian/English feature & process modifiers from hint
    const mentionsVacuum = hasAnyKeyword(hint, ['وکیوم', 'ممبران', 'vacuum', 'membrane']);
    const mentionsVeneer = hasAnyKeyword(hint, [
      'روکش',
      'پرس روکش',
      'چوب طبیعی',
      'بلوط',
      'گردو',
      'veneer',
      'oak',
      'walnut',
    ]);
    const mentionsPaint = hasAnyKeyword(hint, [
      'رنگ',
      'پلی اورتان',
      'نئوکلاسیک',
      'انزو',
      'paint',
      'polyurethane',
      'lacquer',
      'neoclassic',
    ]);
    const mentionsArch = hasAnyKeyword(hint, ['آرک', 'قوس', 'کمانی', 'منحنی', 'arch', 'arched']);
    const mentionsGlass = hasAnyKeyword(hint, ['شیشه', 'ویترین', 'ویترینی', 'بوفه', 'glass', 'vitrine']);
    const mentionsLed = hasAnyKeyword(hint, ['لاینر', 'نور مخفی', 'ال ای دی', 'نورپردازی', 'led', 'liner']);
    const mentionsStemware = hasAnyKeyword(hint, ['گیلاس', 'جالیوانی', 'لیوان', 'stemware', 'wine']);
    const mentionsScalloped = hasAnyKeyword(hint, ['پاخور قوسی', 'پاخور طرح', 'تاج', 'scallop', 'plinth']);
    const mentionsMiter = hasAnyKeyword(hint, ['فارسی', '45', 'آبشاری', 'miter', 'waterfall']);
    const mentionsInset = hasAnyKeyword(hint, ['توکار', 'اینست', 'inset']);
    const mentionsHalfOverlay = hasAnyKeyword(hint, ['نیم روبند', 'half overlay']);
    const mentionsFluted = hasAnyKeyword(hint, ['کرکره', 'فلوت', 'شیاری', 'ترمووال', 'fluted']);
    const mentionsShaker = hasAnyKeyword(hint, ['شیکر', 'قابدار', 'کلاسیک', 'shaker']);

    if (mentionsArch) {
      features.hasArch = true;
      doorStyle = 'arch';
      requiresCnc = true;
    }
    if (mentionsGlass) {
      features.hasGlassDoors = true;
      requiresCnc = true;
    }
    if (mentionsLed) {
      features.hasLedLiner = true;
      requiresCnc = true;
    }
    if (mentionsStemware) {
      features.hasStemwareRack = true;
    }
    if (mentionsScalloped) {
      features.hasScallopedPlinth = true;
      requiresCnc = true;
    }
    if (mentionsMiter) {
      features.hasMiter45 = true;
    }
    if (mentionsInset) {
      overlayMode = 'inset';
    } else if (mentionsHalfOverlay) {
      overlayMode = 'half_overlay';
    }
    if (mentionsFluted && !mentionsArch) {
      doorStyle = 'fluted';
      requiresCnc = true;
    } else if (mentionsShaker && !mentionsArch && doorStyle === 'flat') {
      doorStyle = 'shaker';
      requiresCnc = true;
    }

    // Drawer modifier from hint
    const drawerMatch = /(\d+)\s*(?:کشو|drawer)/.exec(hint);
    if (drawerMatch) {
      const cnt = Math.max(1, Math.min(12, Number(drawerMatch[1])));
      features.hasDrawers = true;
      features.drawerCount = cnt;
    } else if (hasAnyKeyword(hint, ['کشو', 'فایل', 'drawer']) && !features.hasDrawers) {
      features.hasDrawers = true;
      features.drawerCount = 2;
    }

    // Material & finish modifiers
    if (mentionsVacuum) {
      finishId = 'finish_vacuum';
      doorMaterialId = 'raw_18';
      requiresPaint = false;
      requiresCnc = true;
      if (doorStyle === 'flat') {
        doorStyle = 'shaker';
      }
    } else if (mentionsVeneer) {
      features.hasVeneerWood = true;
      finishId = 'finish_veneer_press';
      requiresPaint = true;
      if (hint.includes('گردو') || hint.includes('walnut')) {
        carcassMaterialId = 'walnut_18';
        if (doorMaterialId !== 'raw_18') doorMaterialId = 'walnut_18';
      } else if (hint.includes('بلوط') || hint.includes('oak')) {
        carcassMaterialId = 'oak_18';
        if (doorMaterialId !== 'raw_18') doorMaterialId = 'oak_18';
      }
    } else if (mentionsPaint) {
      if (finishId !== 'finish_veneer_press') {
        finishId = 'finish_polyurethane';
      }
      doorMaterialId = 'raw_18';
      requiresPaint = true;
    } else if (vh.isWhiteDominant && !vh.hasWarmWood && finishId === 'finish_melamine') {
      carcassMaterialId = carcassMaterialId === 'pvc_16' ? 'pvc_16' : 'white_16';
      doorMaterialId = doorMaterialId === 'pvc_16' ? 'pvc_16' : 'white_16';
    } else if (vh.hasWarmWood && !vh.isDarkDominant && doorMaterialId === 'white_16') {
      doorMaterialId = 'oak_18';
    }

    const suggestedStations = computeSuggestedStations({
      finishId,
      doorStyle,
      doorMaterialId,
      features,
      requiresPaint,
      requiresCnc,
    });

    const detectedFeaturesFa = buildDetectedFeaturesFa(overlayMode, doorStyle, finishId, features);
    const productionNotesFa = buildProductionNotesFa(suggestedStations, overlayMode, features);

    return {
      mode: 'heuristic',
      confidence,
      templateId: preset.templateId,
      unitType: preset.unitType,
      categoryId: preset.categoryId,
      title: preset.title,
      dimensions,
      overlayMode,
      doorStyle,
      carcassMaterialId,
      doorMaterialId,
      finishId,
      features,
      detectedFeaturesFa,
      suggestedStations,
      productionNotesFa,
    };
  }

  private pickHeuristicTemplate(
    hint: string,
    vh: DesignPhotoVisualHintsDto,
    aspectRatio?: number,
  ): { templateId: string; confidence: number } {
    const isDarkAndWarm = Boolean(vh.isDarkDominant && vh.hasWarmWood);

    // 1) Explicit text hint classification
    if (hint) {
      const mentionsCoffeeBar = hasAnyKeyword(hint, [
        'کافی بار',
        'مینی بار',
        'بار قهوه',
        'بوفه قهوه',
        'coffee bar',
        'coffeebar',
        'minibar',
        'wine bar',
      ]);
      const mentionsArchFeature = hasAnyKeyword(hint, [
        'آرک',
        'قوس',
        'کمانی',
        'arch',
        'arched',
        'گیلاس',
        'stemware',
      ]);

      if (mentionsCoffeeBar) {
        if (
          mentionsArchFeature ||
          hasAnyKeyword(hint, ['شیشه', 'نئوکلاسیک', 'glass', 'vitrine', 'neoclassic']) ||
          isDarkAndWarm
        ) {
          return { templateId: 'ut_coffee_bar_arched', confidence: 0.86 };
        }
        if (hasAnyKeyword(hint, ['کلاسیک', 'شیکر', 'تاج', 'classic', 'shaker'])) {
          return { templateId: 'ut_coffee_bar_classic', confidence: 0.82 };
        }
        return { templateId: 'ut_coffee_bar_modern', confidence: 0.82 };
      }

      if (
        mentionsArchFeature &&
        (hasAnyKeyword(hint, ['شیشه', 'ویترین', 'کافه', 'بار', 'بوفه', 'glass', 'vitrine', 'bar']) ||
          isDarkAndWarm)
      ) {
        return { templateId: 'ut_coffee_bar_arched', confidence: 0.84 };
      }

      if (
        hasAnyKeyword(hint, [
          'کانتر پذیرش',
          'پیشخوان',
          'پذیرش',
          'رسپشن',
          'کانتر کافه',
          'کانتر فروش',
          'reception',
          'front desk',
          'counter',
        ])
      ) {
        return { templateId: 'ut_reception_counter', confidence: 0.85 };
      }

      if (
        hasAnyKeyword(hint, ['روشویی', 'سرویس بهداشتی', 'حمام', 'bathroom', 'vanity']) &&
        !hasAnyKeyword(hint, ['آرایش', 'dressing', 'console'])
      ) {
        return { templateId: 'ut_bathroom_vanity', confidence: 0.85 };
      }

      if (hasAnyKeyword(hint, ['جاکفشی', 'جا کفشی', 'shoe cabinet', 'shoe rack', 'shoe'])) {
        return { templateId: 'ut_shoe_cabinet', confidence: 0.84 };
      }

      if (hasAnyKeyword(hint, ['تی وی وال', 'دیوار تلویزیون', 'tv wall', 'media wall', 'ترمووال'])) {
        return { templateId: 'ut_tv_wall', confidence: 0.84 };
      }

      if (hasAnyKeyword(hint, ['میز تلویزیون', 'میز تی وی', 'میز tv', 'tv console', 'tv stand', 'تی وی'])) {
        return { templateId: 'ut_tv_console', confidence: 0.83 };
      }

      if (hasAnyKeyword(hint, ['میز آرایش', 'کنسول آینه', 'کنسول', 'dressing table', 'console vanity'])) {
        return { templateId: 'ut_console_vanity', confidence: 0.81 };
      }

      if (hasAnyKeyword(hint, ['جزیره', 'شبه جزیره', 'island', 'peninsula'])) {
        if (hasAnyKeyword(hint, ['ال شکل', 'l shape', 'l-shape'])) {
          return { templateId: 'ut_island_l_shape', confidence: 0.83 };
        }
        return { templateId: 'ut_island_waterfall', confidence: 0.84 };
      }

      if (hasAnyKeyword(hint, ['میز مدیریت', 'میز مدیر', 'executive desk', 'ceo desk'])) {
        return { templateId: 'ut_desk_executive', confidence: 0.84 };
      }

      if (
        hasAnyKeyword(hint, ['میز کار', 'میز اداری', 'میز تحریر', 'میز کامپیوتر', 'office desk', 'desk'])
      ) {
        if (hasAnyKeyword(hint, ['ال شکل', 'l shape', 'l shaped', 'کنج'])) {
          return { templateId: 'ut_desk_l_shaped', confidence: 0.83 };
        }
        return { templateId: 'ut_desk_office', confidence: 0.85 };
      }

      if (hasAnyKeyword(hint, ['ناهارخوری', 'نهارخوری', 'غذاخوری', 'dining table', 'dining'])) {
        return { templateId: 'ut_table_dining', confidence: 0.85 };
      }

      if (hasAnyKeyword(hint, ['کنفرانس', 'جلسه', 'جلسات', 'meeting table', 'conference'])) {
        return { templateId: 'ut_table_meeting', confidence: 0.83 };
      }

      if (hasAnyKeyword(hint, ['میز بار', 'bar table', 'high table'])) {
        return { templateId: 'ut_table_bar', confidence: 0.82 };
      }

      if (hasAnyKeyword(hint, ['جلو مبلی', 'جلومبلی', 'عسلی', 'coffee table'])) {
        return { templateId: 'ut_table_coffee', confidence: 0.82 };
      }

      if (hasAnyKeyword(hint, ['کمد دیواری', 'کمد ریلی', 'کلوزت', 'کمد لباس', 'کمد', 'wardrobe', 'closet'])) {
        if (hasAnyKeyword(hint, ['لولایی', 'نئوکلاسیک', 'شیکر', 'hinged', 'tall wardrobe'])) {
          return { templateId: 'ut_tall_wardrobe', confidence: 0.82 };
        }
        return { templateId: 'ut_wardrobe_sliding', confidence: 0.83 };
      }

      if (hasAnyKeyword(hint, ['کمد فر', 'باکس فر', 'فر توکار', 'مایکروویو', 'tall oven', 'oven'])) {
        return { templateId: 'ut_tall_oven', confidence: 0.83 };
      }

      if (hasAnyKeyword(hint, ['یخچال', 'ساید', 'fridge', 'refrigerator'])) {
        return { templateId: 'ut_fridge_side', confidence: 0.83 };
      }

      if (hasAnyKeyword(hint, ['هوایی', 'آبچکان', 'wall cabinet', 'upper cabinet'])) {
        return { templateId: 'ut_wall_standard', confidence: 0.8 };
      }

      if (hasAnyKeyword(hint, ['زمینی', 'زیرسینک', 'base cabinet', 'lower cabinet'])) {
        return { templateId: 'ut_base_standard', confidence: 0.8 };
      }

      // Vacuum/membrane unit without specific furniture type
      if (hasAnyKeyword(hint, ['وکیوم', 'ممبران', 'vacuum', 'membrane'])) {
        if (aspectRatio !== undefined && aspectRatio < 0.8) {
          return { templateId: 'ut_tall_wardrobe', confidence: 0.76 };
        }
        return { templateId: 'ut_base_standard', confidence: 0.78 };
      }
    }

    // 2) Visual-hints-only classification
    if (isDarkAndWarm && (aspectRatio === undefined || aspectRatio <= 1.35)) {
      return { templateId: 'ut_coffee_bar_arched', confidence: 0.76 };
    }

    if (aspectRatio !== undefined) {
      if (aspectRatio >= 1.65) {
        if (vh.isWhiteDominant && !vh.isDarkDominant) {
          return { templateId: 'ut_island_waterfall', confidence: 0.66 };
        }
        return { templateId: 'ut_tv_console', confidence: 0.68 };
      }
      if (aspectRatio >= 1.25) {
        if (vh.hasWarmWood && !vh.isDarkDominant) {
          return { templateId: 'ut_desk_office', confidence: 0.65 };
        }
        if (vh.isWhiteDominant) {
          return { templateId: 'ut_base_standard', confidence: 0.64 };
        }
        return { templateId: 'ut_tv_wall', confidence: 0.64 };
      }
      if (aspectRatio < 0.78) {
        if (vh.isWhiteDominant) {
          return { templateId: 'ut_wardrobe_sliding', confidence: 0.66 };
        }
        if (vh.hasWarmWood) {
          return { templateId: 'ut_coffee_bar_modern', confidence: 0.66 };
        }
        return { templateId: 'ut_tall_wardrobe', confidence: 0.64 };
      }
    }

    if (vh.isDarkDominant) {
      return { templateId: 'ut_coffee_bar_arched', confidence: 0.66 };
    }
    if (vh.hasWarmWood) {
      return { templateId: 'ut_coffee_bar_modern', confidence: 0.64 };
    }

    return { templateId: 'ut_base_standard', confidence: 0.58 };
  }
}
