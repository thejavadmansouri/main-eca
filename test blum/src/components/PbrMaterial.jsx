import React, { useMemo } from 'react';
import { getWoodTextures } from '../utils/woodTexture.js';
import { resolvePbr } from '../utils/pbrMaterials.js';

/**
 * متریال PBR آماده برای مش‌های سه‌بعدی کابینت
 *
 * <PbrMaterial id="walnut_18" fallbackHex="#5a3822" />
 *
 * - متریال شناخته‌شده → پریست فیزیکی (roughness/metalness/envMapIntensity) + تکسچر رگه چوب
 * - متریال ناشناخته → رنگ fallback با فینیش satin
 * - kindOverride برای اجباری‌کردن فینیش (مثل سنگ روی کانترتاپ مستقل از متریال)
 * - پارامترهای اضافه (transparent، opacity و...) از rest پاس می‌شود
 */
export function PbrMaterial({
  id,
  fallbackHex = '#f1f5f9',
  kindOverride = null,
  grainDirection = 'vertical',
  grainSizeMeters: _ignoredGrainSizeMeters,
  ...rest
}) {
  const pbr = resolvePbr(id, fallbackHex, { kindOverride });
  const kind = pbr.kind;

  // استفاده از تکسچر تک‌نمونه کش‌شده (فقط برای متریال‌های چوب؛ بدون بازتولید به ازای ابعاد هر مش)
  const isWood = kind === 'wood' && pbr.woodType && typeof document !== 'undefined';
  const woodMap = useMemo(() => {
    if (!isWood) return null;
    try {
      const t = getWoodTextures(pbr.woodType, grainDirection);
      return t.boxMap || null;
    } catch {
      return null;
    }
  }, [isWood, pbr.woodType, grainDirection]);

  return (
    <meshStandardMaterial
      color={pbr.color}
      roughness={pbr.roughness}
      metalness={pbr.metalness}
      envMapIntensity={0}
      map={woodMap || undefined}
      {...rest}
    />
  );
}

export default PbrMaterial;
