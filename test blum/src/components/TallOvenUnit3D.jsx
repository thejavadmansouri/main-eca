import React from 'react';
import { Door3D } from './Door3D';
import { CabinetBaseExtras } from './CabinetBaseExtras';
import { useDoorStore } from '../store/useDoorStore';
import { resolveThemeHex } from '../utils/themeColors';

const S = 0.001;

/**
 * یونیت سه‌بعدی کمد ایستاده فر و مایکروویو (Tall Oven & Microwave Tower 3D)
 * به همراه شبیه‌سازی لوازم خانگی توکار و فضای تهویه ۵۰ میلیمتری
 */
export function TallOvenUnit3D({
  width = 600,
  height = 2150,
  depth = 580,
  thickness = 16,
  plinthHeight = 100,
  openAngle = 0,
  carcassColor = '#ffffff',
}) {
  useDoorStore((s) => s.theme);
  const W = width * S;
  const H = height * S;
  const D = depth * S;
  const T = thickness * S;
  const plinthH = plinthHeight * S;
  const carcassH = H - plinthH;

  const baseSectionH = 0.70; // ارتفاع بخش کشوهای پایین (۷۰ سانت)
  const ovenH = 0.595; // ارتفاع استاندارد فر توکار (۵۹.۵ سانت)
  const microH = 0.380; // ارتفاع مایکروویو توکار (۳۸ سانت)
  const ventSetback = 0.05; // عقب‌نشینی ۵۰ میلیمتری طبقات برای عبور حرارت
  const topSectionH = carcassH - baseSectionH - ovenH - microH - 4 * T;

  const rad = (openAngle * Math.PI) / 180;
  const slideZ = (openAngle / 110) * (D * 0.6);

  const resolvedCarcassHex = resolveThemeHex(carcassColor, '#ffffff');
  const resolvedDeepHex = resolveThemeHex('--t-bg-deep', '#0a0e1a');
  const resolvedSoft2Hex = resolveThemeHex('--t-text-soft2', '#cbd5e1');
  const resolvedMuteHex = resolveThemeHex('--t-text-mute', '#94a3b8');
  const resolvedBorderHex = resolveThemeHex('--t-border', '#1e293b');
  const resolvedBorderStrongHex = resolveThemeHex('--t-border-strong', '#334155');
  const resolvedAccentLightHex = resolveThemeHex('--t-accent-light', '#38bdf8');
  const resolvedAccentHex = resolveThemeHex('--t-accent', '#0284c7');

  const carcassMaterial = (
    <meshStandardMaterial color={resolvedCarcassHex} roughness={0.6} />
  );

  const applianceGlass = (
    <meshPhysicalMaterial
      color={resolvedDeepHex}
      roughness={0.05}
      metalness={0.9}
      clearcoat={1}
      reflectivity={0.9}
    />
  );

  const applianceSteel = (
    <meshStandardMaterial color={resolvedSoft2Hex} metalness={0.95} roughness={0.15} />
  );

  // موقعیت‌های عمودی طبقات از کف کارکاس
  const yBaseTop = -carcassH / 2 + baseSectionH;
  const yOvenTop = yBaseTop + T + ovenH;
  const yMicroTop = yOvenTop + T + microH;

  return (
    <group>
      {/* پایه‌ها و پاخور */}
      <CabinetBaseExtras
        width={width}
        depth={depth}
        plinthHeight={plinthHeight}
        showCountertop={false}
        countertopColor={resolvedBorderHex}
        plinthColor={resolvedBorderStrongHex}
      />

      <group position={[0, plinthH + carcassH / 2, 0]}>
        {/* دیواره‌های قدی بلند طرفین */}
        <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          {carcassMaterial}
        </mesh>
        <mesh position={[W / 2 - T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          {carcassMaterial}
        </mesh>

        {/* کف اصلی یونیت */}
        <mesh position={[0, -carcassH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D]} />
          {carcassMaterial}
        </mesh>

        {/* سقف اصلی یونیت */}
        <mesh position={[0, carcassH / 2 - T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D]} />
          {carcassMaterial}
        </mesh>

        {/* ۱. طبقه باربر بالای کشوهای پایین (زیر فر) با ۵۰mm شیار تهویه هوا */}
        <mesh position={[0, yBaseTop, ventSetback / 2]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D - ventSetback]} />
          {carcassMaterial}
        </mesh>

        {/* ۲. طبقه جداکننده بین فر و مایکروویو */}
        <mesh position={[0, yOvenTop, ventSetback / 2]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D - ventSetback]} />
          {carcassMaterial}
        </mesh>

        {/* ۳. طبقه بالای مایکروویو (کف کمد بالا) */}
        <mesh position={[0, yMicroTop, ventSetback / 2]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D - ventSetback]} />
          {carcassMaterial}
        </mesh>

        {/* فیبر پشت بخش پایینی */}
        <mesh position={[0, -carcassH / 2 + baseSectionH / 2, -D / 2 + 0.015]} receiveShadow>
          <boxGeometry args={[W - 2 * T + 0.012, baseSectionH, 0.004]} />
          <meshStandardMaterial color={resolvedMuteHex} roughness={0.8} />
        </mesh>

        {/* فیبر پشت بخش بالایی */}
        <mesh position={[0, carcassH / 2 - topSectionH / 2, -D / 2 + 0.015]} receiveShadow>
          <boxGeometry args={[W - 2 * T + 0.012, topSectionH, 0.004]} />
          <meshStandardMaterial color={resolvedMuteHex} roughness={0.8} />
        </mesh>

        {/* شبیه‌سازی ۳ بعدی دستگاه فر توکار (Built-in Oven) */}
        <group position={[0, yBaseTop + T + ovenH / 2, 0.01]}>
          {/* پنل شیشه‌ای مشکی فر */}
          <mesh position={[0, 0, D / 2]} castShadow>
            <boxGeometry args={[W - 0.01, ovenH - 0.01, 0.02]} />
            {applianceGlass}
          </mesh>
          {/* پنجره داخلی فر */}
          <mesh position={[0, -0.04, D / 2 + 0.005]}>
            <boxGeometry args={[W * 0.7, ovenH * 0.5, 0.005]} />
            <meshStandardMaterial color={resolvedBorderHex} metalness={0.7} roughness={0.2} />
          </mesh>
          {/* دستگیره افقی استیل فر */}
          <mesh position={[0, ovenH * 0.28, D / 2 + 0.03]} castShadow>
            <cylinderGeometry args={[0.008, 0.008, W * 0.75, 16]} rotation={[0, 0, Math.PI / 2]} />
            {applianceSteel}
          </mesh>
          {/* ولوم‌های کنترلی یا نمایشگر دیجیتال */}
          <mesh position={[0, ovenH * 0.38, D / 2 + 0.012]}>
            <boxGeometry args={[0.18, 0.035, 0.004]} />
            <meshBasicMaterial color={resolvedAccentLightHex} />
          </mesh>
        </group>

        {/* شبیه‌سازی ۳ بعدی دستگاه مایکروویو توکار (Built-in Microwave) */}
        <group position={[0, yOvenTop + T + microH / 2, 0.01]}>
          <mesh position={[0, 0, D / 2]} castShadow>
            <boxGeometry args={[W - 0.01, microH - 0.01, 0.02]} />
            {applianceGlass}
          </mesh>
          <mesh position={[-0.06, 0, D / 2 + 0.005]}>
            <boxGeometry args={[W * 0.65, microH * 0.65, 0.005]} />
            <meshStandardMaterial color={resolvedBorderHex} metalness={0.7} />
          </mesh>
          {/* پنل لمسی مایکروویو در سمت راست */}
          <mesh position={[W / 2 - 0.06, 0, D / 2 + 0.006]}>
            <boxGeometry args={[0.08, microH * 0.7, 0.002]} />
            <meshStandardMaterial color={resolvedAccentHex} />
          </mesh>
        </group>

        {/* ۲ عدد کشوی عمیق بخش پایین فر */}
        {[0, 1].map((drawerIdx) => {
          const singleH = (baseSectionH - 0.01) / 2;
          const curY = -carcassH / 2 + baseSectionH - singleH / 2 - drawerIdx * (singleH + 0.005);
          return (
            <group key={drawerIdx} position={[0, curY, D / 2 + T / 2 + slideZ]}>
              <Door3D
                customWidth={width - 4}
                customHeight={singleH * 1000}
                isMountedOnCabinet={true}
              />
            </group>
          );
        })}

        {/* درب کمد بالای مایکروویو */}
        <group
          position={[-W / 2 + 0.002, carcassH / 2 - topSectionH / 2, D / 2 + T / 2 + 0.002]}
          rotation={[0, -rad, 0]}
        >
          <group position={[(width - 4) * S / 2, 0, 0]}>
            <Door3D
              customWidth={width - 4}
              customHeight={topSectionH * 1000}
              isMountedOnCabinet={true}
              customHingeSide="left"
              customHandleSide="right"
              customHandlePos="bottom"
            />
          </group>
        </group>
      </group>
    </group>
  );
}

export default TallOvenUnit3D;
