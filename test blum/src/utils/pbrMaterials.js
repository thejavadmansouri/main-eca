/**
 * موتور متریال PBR (Physically Based Rendering) — نگاشت متریال کارگاه به پارامترهای واقع‌گرایانه سه‌بعدی
 *
 * هر متریال کاتالوگ (materialsConfig) به یک «فینیش» فیزیکی نگاشت می‌شود:
 *   matte (ام‌دی‌اف مات)، satin (نیم‌براق)، gloss (هایگلاس)،
 *   wood (روکش چوب با تکسچر رگه)، glass (شیشه)، metal (آلومینیوم/برنز)، stone (سنگ/کوارتز)
 *
 * خروجی مستقیماً به meshStandardMaterial اعمال می‌شود:
 *   { color, roughness, metalness, envMapIntensity, kind, woodType }
 * الهام: Cabinet Vision → Render Mode، imos →(Material Editor) ، Blender Principled BSDF
 */

import { resolveHex } from './materialsConfig.js';

/**
 * پریست فینیش‌های فیزیکی — مقادیر بر اساس مرجع Substance/Blender برای MDF، چوب، سنگ و فلز
 */
export const PBR_FINISH_PRESETS = {
  matte: { roughness: 0.62, metalness: 0.02, envMapIntensity: 0.7 },
  satin: { roughness: 0.4, metalness: 0.03, envMapIntensity: 0.9 },
  gloss: { roughness: 0.08, metalness: 0.05, envMapIntensity: 1.35 },
  wood: { roughness: 0.48, metalness: 0.0, envMapIntensity: 0.85 },
  glass: { roughness: 0.06, metalness: 0.1, envMapIntensity: 1.5 },
  metal: { roughness: 0.28, metalness: 0.9, envMapIntensity: 1.2 },
  stone: { roughness: 0.18, metalness: 0.04, envMapIntensity: 1.1 },
};

/**
 * نگاشت شناسه متریال کاتالوگ → فینیش فیزیکی (+ نوع تکسچر چوب)
 */
export const PBR_MATERIAL_KINDS = {
  white_16: { kind: 'matte', woodType: null },
  highgloss_16: { kind: 'gloss', woodType: null },
  oak_18: { kind: 'wood', woodType: 'oak' },
  walnut_18: { kind: 'wood', woodType: 'walnut' },
  pvc_16: { kind: 'matte', woodType: null },
  raw_18: { kind: 'matte', woodType: null },
  fiber_4: { kind: 'matte', woodType: null },
  marble_black: { kind: 'stone', woodType: null },
  quartz_white: { kind: 'stone', woodType: null },
  alum_bronze: { kind: 'metal', woodType: null },
  glass_smoked: { kind: 'glass', woodType: null },
  granite_brown_gold: { kind: 'stone', woodType: null },
  fluted_cream_tile: { kind: 'stone', woodType: null },
};

/**
 * رزولو پارامترهای PBR برای یک شناسه متریال
 * @param {string} materialId - شناسه متریال کاتالوگ (مثل highgloss_16)
 * @param {string} fallbackHex - رنگ جایگزین اگر شناسه شناخته نشد
 * @param {object} opts - { kindOverride: 'matte'|'gloss'|... }
 * @returns {{ color, roughness, metalness, envMapIntensity, kind, woodType, known }}
 */
export function resolvePbr(materialId, fallbackHex = '#f1f5f9', opts = {}) {
  const def = PBR_MATERIAL_KINDS[materialId] || null;
  const kind = opts.kindOverride || def?.kind || 'satin';
  const preset = PBR_FINISH_PRESETS[kind] || PBR_FINISH_PRESETS.satin;
  return {
    // رنگ: متریال شناخته‌شده → رنگ کاتالوگ (MAT_HEX)، ناشناخته → fallback کاربر
    color: def ? resolveHex(materialId, fallbackHex) : fallbackHex,
    roughness: preset.roughness,
    metalness: preset.metalness,
    envMapIntensity: preset.envMapIntensity,
    kind,
    woodType: def?.woodType || null,
    known: Boolean(def),
  };
}

/**
 * برچسب فارسی فینیش (برای HUD/tooltip)
 */
export function pbrKindLabelFa(kind) {
  const labels = {
    matte: 'مات',
    satin: 'نیم‌براق',
    gloss: 'هایگلاس',
    wood: 'روکش چوب',
    glass: 'شیشه',
    metal: 'فلزی',
    stone: 'سنگ',
  };
  return labels[kind] || 'استاندارد';
}
