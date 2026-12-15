import React from 'react';
import { useDoorStore } from '../store/useDoorStore';
import { resolveThemeHex } from '../utils/themeColors';

const S = 0.001; // تبدیل میلیمتر به متر

/**
 * کامپوننت سه‌بعدی اجزای تکمیلی کابینت زمینی: پایه‌های رگلاژی، پاخور (Plinth) و صفحه رویه (Countertop)
 */
export function CabinetBaseExtras({
  width = 600,
  depth = 560,
  plinthHeight = 100,
  showLegs = true,
  showToeKick = true,
  showCountertop = true,
  countertopThickness = 32,
  countertopOverhang = 30, // بیرون‌زدگی صفحه از جلو (mm)
  countertopColor, // رنگ صفحه (کوارتز/کورین تیره یا طرح سنگ)
  plinthColor,
}) {
  useDoorStore((s) => s.theme);
  const W = width * S;
  const D = depth * S;
  const plinthH = plinthHeight * S;
  const cThick = countertopThickness * S;
  const cOver = countertopOverhang * S;

  const resolvedLegHex = resolveThemeHex('--t-border', '#d1d5db');
  const resolvedPlinthHex = resolveThemeHex(plinthColor || '--t-border-strong', '#334155');
  const resolvedCountertopHex = resolveThemeHex(countertopColor || '--t-border', '#1e293b');

  const legMaterial = (
    <meshStandardMaterial
      color={resolvedLegHex}
      roughness={0.3}
      metalness={0.7}
    />
  );

  return (
    <group>
      {/* ۱. پایه‌های رگلاژی قابل تنظیم */}
      {showLegs && (
        <group position={[0, plinthH / 2, 0]}>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <group
                key={`${sx}-${sz}`}
                position={[
                  sx * (W / 2 - 0.05),
                  0,
                  sz * (D / 2 - 0.07),
                ]}
              >
                {/* میله اصلی پایه */}
                <mesh castShadow receiveShadow>
                  <cylinderGeometry args={[0.022, 0.022, plinthH, 20]} />
                  {legMaterial}
                </mesh>
                {/* دیسک کف رگلاژی */}
                <mesh position={[0, -plinthH / 2 + 0.007, 0]} castShadow>
                  <cylinderGeometry args={[0.034, 0.034, 0.014, 24]} />
                  {legMaterial}
                </mesh>
                {/* پایه بالا پیچ شونده به یونیت */}
                <mesh position={[0, plinthH / 2 - 0.005, 0]}>
                  <cylinderGeometry args={[0.036, 0.036, 0.01, 24]} />
                  {legMaterial}
                </mesh>
              </group>
            ))
          )}
        </group>
      )}

      {/* ۲. پاخور جلو (Plinth / Toe Kick) با فرورفتگی استاندارد ۴۵ میلیمتر */}
      {showToeKick && (
        <mesh
          position={[0, plinthH / 2, D / 2 - 0.045]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[W, plinthH, 0.018]} />
          <meshStandardMaterial color={resolvedPlinthHex} roughness={0.6} />
        </mesh>
      )}

      {/* ۳. صفحه رویه کابینت زمینی (Countertop) */}
      {showCountertop && (
        <mesh
          position={[0, cThick / 2, cOver / 2]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[W + 0.004, cThick, D + cOver]} />
          <meshStandardMaterial
            color={resolvedCountertopHex}
            roughness={0.2}
            metalness={0.15}
          />
        </mesh>
      )}
    </group>
  );
}

export default CabinetBaseExtras;
