import React from 'react';
import { Door3D } from './Door3D';
import { CabinetBaseExtras } from './CabinetBaseExtras';
import { useDoorStore } from '../store/useDoorStore';
import { resolveThemeHex } from '../utils/themeColors';

const S = 0.001;

/**
 * یونیت سه‌بعدی تخصصی زیرسینک (Sink Unit 3D)
 * دارای قیدهای عمودی، لگن سینک ظرفشویی توکار، شیر آب و درب‌های دولنگه
 */
export function SinkUnit3D({
  width = 900,
  height = 850,
  depth = 560,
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
  const rad = (openAngle * Math.PI) / 180;

  const resolvedCarcassHex = resolveThemeHex(carcassColor, '#ffffff');
  const resolvedSoft2Hex = resolveThemeHex('--t-text-soft2', '#cbd5e1');
  const resolvedTextHex = resolveThemeHex('--t-text', '#f8fafc');
  const resolvedMuteHex = resolveThemeHex('--t-text-mute', '#94a3b8');
  const resolvedBorderHex = resolveThemeHex('--t-border', '#1e293b');
  const resolvedBorderStrongHex = resolveThemeHex('--t-border-strong', '#334155');

  const carcassMaterial = (
    <meshStandardMaterial color={resolvedCarcassHex} roughness={0.6} />
  );

  const sinkMetal = (
    <meshStandardMaterial color={resolvedSoft2Hex} metalness={0.9} roughness={0.15} />
  );

  const chromeMaterial = (
    <meshStandardMaterial color={resolvedTextHex} metalness={0.98} roughness={0.05} />
  );

  const doorW = (width - 4) / 2;
  const doorH = carcassH - 4;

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

      {/* بدنه اصلی */}
      <group position={[0, plinthH + carcassH / 2, 0]}>
        {/* دیواره چپ */}
        <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          {carcassMaterial}
        </mesh>

        {/* دیواره راست */}
        <mesh position={[W / 2 - T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          {carcassMaterial}
        </mesh>

        {/* کف یونیت */}
        <mesh position={[0, -carcassH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D]} />
          {carcassMaterial}
        </mesh>

        {/* قید عمودی جلو (Vertical Front Stretcher) */}
        <mesh
          position={[0, carcassH / 2 - 0.04, D / 2 - T / 2]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[W - 2 * T, 0.08, T]} />
          {carcassMaterial}
        </mesh>

        {/* قید عمودی عقب (Vertical Rear Stretcher) */}
        <mesh
          position={[0, carcassH / 2 - 0.04, -D / 2 + T / 2]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[W - 2 * T, 0.08, T]} />
          {carcassMaterial}
        </mesh>

        {/* فیبر تاسیساتی پشت (کوتاه برای لوله‌ها) */}
        <mesh position={[0, -carcassH * 0.15, -D / 2 + 0.015]} receiveShadow>
          <boxGeometry args={[W - 2 * T + 0.012, carcassH * 0.65, 0.004]} />
          <meshStandardMaterial color={resolvedMuteHex} roughness={0.8} />
        </mesh>

        {/* لگن سینک استیل توکار */}
        <group position={[0, carcassH / 2 - 0.06, 0]}>
          {/* لگن چپ */}
          <mesh position={[-0.18, -0.08, 0]} castShadow>
            <boxGeometry args={[0.32, 0.18, 0.36]} />
            {sinkMetal}
          </mesh>
          {/* لگن راست */}
          <mesh position={[0.18, -0.08, 0]} castShadow>
            <boxGeometry args={[0.32, 0.18, 0.36]} />
            {sinkMetal}
          </mesh>
          {/* لبه دور سینک */}
          <mesh position={[0, 0.01, 0]}>
            <boxGeometry args={[0.78, 0.012, 0.44]} />
            {sinkMetal}
          </mesh>

          {/* شیر آب شلنگدار استیل */}
          <group position={[0, 0.06, -0.16]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.015, 0.018, 0.12, 16]} />
              {chromeMaterial}
            </mesh>
            {/* قوس آب‌ریز */}
            <mesh position={[0, 0.1, 0.04]} rotation={[Math.PI / 4, 0, 0]} castShadow>
              <cylinderGeometry args={[0.01, 0.01, 0.1, 16]} />
              {chromeMaterial}
            </mesh>
          </group>
        </group>

        {/* درب‌های دو لنگه زیرسینک */}
        <group position={[0, 0, D / 2 + T / 2 + 0.002]}>
          {/* لنگه چپ */}
          <group position={[-W / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
            <group position={[doorW * S / 2, 0, 0]}>
              <Door3D
                customWidth={doorW}
                customHeight={doorH}
                isMountedOnCabinet={true}
                customHingeSide="left"
                customHandleSide="right"
                customHandlePos="top"
              />
            </group>
          </group>

          {/* لنگه راست */}
          <group position={[W / 2 - 0.002, 0, 0]} rotation={[0, rad, 0]}>
            <group position={[-doorW * S / 2, 0, 0]}>
              <Door3D
                customWidth={doorW}
                customHeight={doorH}
                isMountedOnCabinet={true}
                customHingeSide="right"
                customHandleSide="left"
                customHandlePos="top"
              />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

/**
 * یونیت سه‌بعدی ترکیبی کشو در بالا + درب در پایین (Combo Unit 3D)
 */
export function ComboUnit3D({
  width = 600,
  height = 850,
  depth = 560,
  thickness = 16,
  plinthHeight = 100,
  drawerHeight = 160,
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
  const drawerH = drawerHeight * S;
  const doorH = carcassH - drawerH - 0.006;

  const rad = (openAngle * Math.PI) / 180;
  const slideZ = (openAngle / 110) * (D * 0.7);

  const resolvedCarcassHex = resolveThemeHex(carcassColor, '#ffffff');
  const resolvedMuteHex = resolveThemeHex('--t-text-mute', '#94a3b8');
  const resolvedSoft2Hex = resolveThemeHex('--t-text-soft2', '#cbd5e1');
  const resolvedBorderHex = resolveThemeHex('--t-border', '#1e293b');
  const resolvedBorderStrongHex = resolveThemeHex('--t-border-strong', '#334155');

  const carcassMaterial = (
    <meshStandardMaterial color={resolvedCarcassHex} roughness={0.6} />
  );

  return (
    <group>
      <CabinetBaseExtras
        width={width}
        depth={depth}
        plinthHeight={plinthHeight}
        showCountertop={false}
        countertopColor={resolvedBorderHex}
        plinthColor={resolvedBorderStrongHex}
      />

      <group position={[0, plinthH + carcassH / 2, 0]}>
        {/* دیواره‌های چپ و راست */}
        <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          {carcassMaterial}
        </mesh>
        <mesh position={[W / 2 - T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          {carcassMaterial}
        </mesh>

        {/* کف یونیت */}
        <mesh position={[0, -carcassH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D]} />
          {carcassMaterial}
        </mesh>

        {/* طبقه میانی جداکننده کشو از کمد */}
        <mesh position={[0, carcassH / 2 - drawerH, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D - 0.01]} />
          {carcassMaterial}
        </mesh>

        {/* قیدهای سقف */}
        <mesh position={[0, carcassH / 2 - T / 2, D / 2 - 0.05]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, 0.1]} />
          {carcassMaterial}
        </mesh>
        <mesh position={[0, carcassH / 2 - T / 2, -D / 2 + 0.05]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, 0.1]} />
          {carcassMaterial}
        </mesh>

        {/* فیبر پشت */}
        <mesh position={[0, 0, -D / 2 + 0.015]} receiveShadow>
          <boxGeometry args={[W - 2 * T + 0.012, carcassH - 2 * T + 0.012, 0.004]} />
          <meshStandardMaterial color={resolvedMuteHex} roughness={0.8} />
        </mesh>

        {/* کشو بالا با حرکت ریلی */}
        <group position={[0, carcassH / 2 - drawerH / 2, D / 2 + T / 2 + slideZ]}>
          <Door3D
            customWidth={width - 4}
            customHeight={drawerHeight - 4}
            isMountedOnCabinet={true}
          />
          {/* باکس داخلی کشو */}
          <group position={[0, -0.01, -D / 2 + 0.03]}>
            <mesh castShadow>
              <boxGeometry args={[W - 2 * T - 0.03, drawerH * 0.65, D - 0.08]} />
              <meshStandardMaterial color={resolvedSoft2Hex} roughness={0.5} />
            </mesh>
          </group>
        </group>

        {/* درب کمد پایین */}
        <group
          position={[-W / 2 + 0.002, -carcassH / 2 + doorH / 2 + 0.002, D / 2 + T / 2 + 0.002]}
          rotation={[0, -rad, 0]}
        >
          <group position={[(width - 4) * S / 2, 0, 0]}>
            <Door3D
              customWidth={width - 4}
              customHeight={doorH * 1000}
              isMountedOnCabinet={true}
              customHingeSide="left"
              customHandleSide="right"
              customHandlePos="top"
            />
          </group>
        </group>
      </group>
    </group>
  );
}
