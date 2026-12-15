import React from 'react';
import { Door3D } from './Door3D';
import { useDoorStore } from '../store/useDoorStore';
import { resolveThemeHex } from '../utils/themeColors';

const S = 0.001;

/**
 * کامپوننت سه‌بعدی درب‌های بالارو / جک اتوبوسی (Aventos HF & Single Lift)
 * به همراه انیمیشن تا شدن دولنگه و بازوهای مکانیکی
 */
export function WallLiftDoors3D({
  width = 800,
  height = 720,
  depth = 360,
  thickness = 18,
  gap = 2,
  openAngle = 0, // 0 تا 100 درجه
  liftType = 'aventos_hf', // 'aventos_hf' | 'single_lift'
  doorMaterialProps = {},
}) {
  useDoorStore((s) => s.theme);
  const W = width * S;
  const H = height * S;
  const D = depth * S;
  const T = thickness * S;
  const G = gap * S;

  // محاسبه زوایای چرخش بر حسب رادیان
  const angleNorm = Math.min(1, Math.max(0, openAngle / 90));
  const doorZ = D / 2 + T / 2 + 0.002;

  const mechColor = resolveThemeHex('--t-text-mute', '#94a3b8');
  const accentColor = resolveThemeHex('--t-accent', '#0284c7');
  const chromeColor = resolveThemeHex('--t-text', '#f8fafc');

  // متریال بازوهای فلزی جک
  const mechanismMaterial = (
    <meshStandardMaterial
      color={mechColor}
      metalness={0.9}
      roughness={0.2}
    />
  );

  const armAccentMaterial = (
    <meshStandardMaterial
      color={accentColor}
      metalness={0.8}
      roughness={0.3}
    />
  );

  // ۱. جک اونتوس HF (Aventos Bi-Fold)
  if (liftType === 'aventos_hf') {
    const halfH = (H - G) / 2;
    // لنگه بالایی حول لبه بالای یونیت می‌چرخد
    const topRotation = angleNorm * (Math.PI * 0.42); // تا حدود ۷۵ درجه
    // لنگه پایینی نسبت به لنگه بالا به سمت بیرون/بالا تا می‌شود
    const bottomFoldAngle = angleNorm * (Math.PI * 0.55);

    return (
      <group position={[0, 0, doorZ]}>
        {/* بازوهای مکانیکی جانبی چپ و راست */}
        {[-1, 1].map((side) => {
          const armX = side * (W / 2 - 0.03);
          return (
            <group key={side} position={[armX, 0, -D / 2 + 0.06]}>
              {/* کاور بدنه جک روی دیواره داخلی */}
              <mesh position={[0, 0.05, 0]} castShadow>
                <boxGeometry args={[0.024, 0.12, 0.08]} />
                {armAccentMaterial}
              </mesh>
              {/* بازوی اول متصل به لنگه بالا */}
              <mesh
                position={[0, 0.08 + angleNorm * 0.06, 0.04 + angleNorm * 0.08]}
                rotation={[-topRotation * 0.7, 0, 0]}
              >
                <boxGeometry args={[0.008, 0.16, 0.016]} />
                {mechanismMaterial}
              </mesh>
              {/* بازوی تلسکوپی کمکی */}
              <mesh
                position={[0, -0.02 + angleNorm * 0.04, 0.08 + angleNorm * 0.12]}
                rotation={[-topRotation * 1.1, 0, 0]}
              >
                <boxGeometry args={[0.006, 0.18, 0.012]} />
                {mechanismMaterial}
              </mesh>
            </group>
          );
        })}

        {/* لنگه بالایی (مفصل در لبه بالای یونیت) */}
        <group position={[0, H / 2, 0]} rotation={[topRotation, 0, 0]}>
          <group position={[0, -halfH / 2, 0]}>
            <Door3D
              customWidth={width}
              customHeight={(height - gap) / 2}
              isMountedOnCabinet={true}
              customHandleSide="none"
              {...doorMaterialProps}
            />
          </group>

          {/* مفصل میانی لنگه پایینی (در لبه پایین لنگه اول) */}
          <group position={[0, -halfH, 0]} rotation={[-bottomFoldAngle, 0, 0]}>
            <group position={[0, -halfH / 2, 0]}>
              <Door3D
                customWidth={width}
                customHeight={(height - gap) / 2}
                isMountedOnCabinet={true}
                customHandlePos="bottom"
                customHandleSide="center"
                {...doorMaterialProps}
              />
            </group>
          </group>
        </group>
      </group>
    );
  }

  // ۲. جک پمپی بالارو ساده (Single Lift / Gas Strut)
  const singleLiftRotation = angleNorm * (Math.PI * 0.45); // تا حدود ۸۰ درجه

  return (
    <group position={[0, 0, doorZ]}>
      {/* جک‌های پمپی گازور در دو طرف */}
      {[-1, 1].map((side) => {
        const strutX = side * (W / 2 - 0.025);
        return (
          <group key={side} position={[strutX, 0, -D / 2 + 0.05]}>
            {/* سیلندر پیستون */}
            <mesh
              position={[0, angleNorm * 0.06, 0.04 + angleNorm * 0.05]}
              rotation={[-singleLiftRotation * 0.6, 0, 0]}
              castShadow
            >
              <cylinderGeometry args={[0.008, 0.008, 0.18, 16]} />
              {mechanismMaterial}
            </mesh>
            {/* میله کروم براق */}
            <mesh
              position={[0, 0.08 + angleNorm * 0.08, 0.08 + angleNorm * 0.1]}
              rotation={[-singleLiftRotation * 0.6, 0, 0]}
            >
              <cylinderGeometry args={[0.004, 0.004, 0.14, 16]} />
              <meshStandardMaterial color={chromeColor} metalness={0.98} roughness={0.05} />
            </mesh>
          </group>
        );
      })}

      {/* درب تک‌لنگه با لولا در بالا */}
      <group position={[0, H / 2, 0]} rotation={[singleLiftRotation, 0, 0]}>
        <group position={[0, -H / 2, 0]}>
          <Door3D
            customWidth={width}
            customHeight={height}
            isMountedOnCabinet={true}
            customHandlePos="bottom"
            customHandleSide="center"
            {...doorMaterialProps}
          />
        </group>
      </group>
    </group>
  );
}

export default WallLiftDoors3D;
