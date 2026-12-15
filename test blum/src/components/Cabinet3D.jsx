import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDoorStore } from '../store/useDoorStore';
import { Door3D } from './Door3D';
import { resolveThemeHex } from '../utils/themeColors';
import { computePolyboardFrontDimensions } from '../utils/unitTemplateEngine';

const S = 0.001; // تبدیل میلیمتر به متر

export function Cabinet3D() {
  const {
    cabType,
    plinthHeight,
    cabWidth,
    cabHeight,
    cabDepth,
    cabThickness,
    cabBackThickness,
    cabDoorType,
    cabDoorGap,
    overlayMode,
    overlayLeftMm,
    overlayRightMm,
    overlayTopMm,
    overlayBottomMm,
    centerGapMm,
    insetGapMm,
    topPriority,
    bottomPriority,
    backConstruction,
    shelfSetbackMm,
    cabOpenAngle,
    cabColor,
    frontType,
    drawerCount,
    shelvesCount,
    hasPartition,
    topConstruction,
    explodedView,
    hingeSide,
    handlePos,
    hardwareScope,
  } = useDoorStore(
    useShallow((s) => ({
      cabType: s.cabType,
      plinthHeight: s.plinthHeight,
      cabWidth: s.cabWidth,
      cabHeight: s.cabHeight,
      cabDepth: s.cabDepth,
      cabThickness: s.cabThickness,
      cabBackThickness: s.cabBackThickness,
      cabDoorType: s.cabDoorType,
      cabDoorGap: s.cabDoorGap,
      overlayMode: s.overlayMode,
      overlayLeftMm: s.overlayLeftMm,
      overlayRightMm: s.overlayRightMm,
      overlayTopMm: s.overlayTopMm,
      overlayBottomMm: s.overlayBottomMm,
      centerGapMm: s.centerGapMm,
      insetGapMm: s.insetGapMm,
      topPriority: s.topPriority,
      bottomPriority: s.bottomPriority,
      backConstruction: s.backConstruction,
      shelfSetbackMm: s.shelfSetbackMm,
      cabOpenAngle: s.cabOpenAngle,
      cabColor: s.cabColor,
      frontType: s.frontType,
      drawerCount: s.drawerCount,
      shelvesCount: s.shelvesCount,
      hasPartition: s.hasPartition,
      topConstruction: s.topConstruction,
      explodedView: s.explodedView,
      hingeSide: s.hingeSide,
      handlePos: s.handlePos,
      hardwareScope: s.hardwareScope,
      theme: s.theme,
    })),
  );
  const hideHandles = hardwareScope === 'NONE';

  const isBase = cabType === 'base';
  const plinthH = isBase ? plinthHeight * S : 0;
  const totalH = cabHeight * S;
  const carcassH = totalH - plinthH;
  const W = cabWidth * S;
  const D = cabDepth * S;
  const T = cabThickness * S;
  const BT = cabBackThickness * S;
  const effectiveOverlayMode = overlayMode || cabDoorType || 'full_overlay';
  const effectiveInsetGapMm = insetGapMm ?? cabDoorGap ?? 2;
  const effectiveCenterGapMm = centerGapMm ?? 3;
  const CG = effectiveCenterGapMm * S;

  // اولویت اتصال Polyboard بدنه (سقف/کف روکار یا توکار)
  const isTopOver = topPriority === 'over_sides';
  const isBottomUnder = bottomPriority === 'under_sides';
  const sideH = carcassH - (isTopOver ? T : 0) - (isBottomUnder ? T : 0);
  const sideCenterY = ((isBottomUnder ? T : 0) - (isTopOver ? T : 0)) / 2;
  const bottomW = isBottomUnder ? W : W - 2 * T;
  const topW = isTopOver ? W : W - 2 * T;

  // موقعیت و ابعاد فیبر پشت بر اساس backConstruction
  const backMode = backConstruction || 'grooved';
  const backW =
    backMode === 'overlay_nailed'
      ? W - 0.004
      : backMode === 'inset'
        ? W - 2 * T - 0.002
        : W - 2 * T + 0.012;
  const backH =
    backMode === 'overlay_nailed'
      ? carcassH - 0.004
      : backMode === 'inset'
        ? carcassH - 2 * T - 0.002
        : carcassH - 2 * T + 0.012;
  const backZ =
    backMode === 'overlay_nailed'
      ? -D / 2 - BT / 2
      : backMode === 'rebated' || backMode === 'inset'
        ? -D / 2 + BT / 2 + 0.001
        : -D / 2 + BT / 2 + 0.015;

  // عمق طبقه با در نظر گرفتن عقب‌نشینی طبقه از جلو (shelfSetbackMm)
  const setbackM = Math.max(0, Number(shelfSetbackMm ?? 10)) * S;
  const backClearanceM = backMode === 'grooved' ? 0.02 : backMode === 'overlay_nailed' ? 0 : 0.01;
  const shelfD = Math.max(0.1, D - backClearanceM - setbackM);
  const shelfZ = (backClearanceM - setbackM) / 2;

  // ضریب نمای انفجاری (Exploded View displacement)
  const exp = (explodedView / 100) * 0.25;

  // موقعیت مرکز عمودی یونیت
  const baseY = plinthH + carcassH / 2;

  const resolvedCarcassHex = resolveThemeHex(cabColor || '#ffffff', '#ffffff');
  const resolvedBackHex = resolveThemeHex('--t-text-mute', '#94a3b8');
  const resolvedLegHex = resolveThemeHex('--t-border', '#1e293b');
  const resolvedPlinthHex = resolveThemeHex('--t-border-strong', '#334155');
  const resolvedDrawerSideHex = resolveThemeHex('--t-text-soft2', '#cbd5e1');
  const resolvedRailHex = resolveThemeHex('--t-text-faint', '#64748b');

  const carcassMaterial = (
    <meshStandardMaterial
      color={resolvedCarcassHex}
      roughness={0.65}
      metalness={0.05}
    />
  );

  const backMaterial = (
    <meshStandardMaterial
      color={resolvedBackHex}
      roughness={0.8}
    />
  );

  const legMaterial = (
    <meshStandardMaterial
      color={resolvedLegHex}
      roughness={0.4}
      metalness={0.8}
    />
  );

  // زاویه باز شدن درب (رادیان)
  const rad = (cabOpenAngle * Math.PI) / 180;
  const drawerSlideZ = (cabOpenAngle / 110) * (D * 0.7);

  // محاسبه ابعاد دقیق درب جلو بر اساس قوانین اورلی Polyboard
  const frontDims = computePolyboardFrontDimensions({
    outerW: cabWidth,
    outerH: cabHeight - (isBase ? plinthHeight : 0),
    thickness: cabThickness,
    overlayMode: effectiveOverlayMode,
    overlayLeftMm,
    overlayRightMm,
    overlayTopMm,
    overlayBottomMm,
    centerGapMm: effectiveCenterGapMm,
    insetGapMm: effectiveInsetGapMm,
    doorCount: frontType === 'door_double' ? 2 : 1,
    hingeSide,
  });

  const totalFrontW = frontDims.totalFrontW * S;
  const totalFrontH = frontDims.totalFrontH * S;
  const isInsetFront = effectiveOverlayMode === 'inset';
  const doorZ = isInsetFront ? D / 2 - T / 2 : D / 2 + T / 2 + 0.002;
  const ovL = frontDims.effectiveOverlays.left * S;
  const ovR = frontDims.effectiveOverlays.right * S;
  const ovT = frontDims.effectiveOverlays.top * S;
  const ovB = frontDims.effectiveOverlays.bottom * S;
  const frontLeftEdgeX = -W / 2 + T - ovL;
  const frontRightEdgeX = W / 2 - T + ovR;
  const frontCenterY = (ovT - ovB) / 2;
  const frontCenterX = (frontLeftEdgeX + frontRightEdgeX) / 2;

  // محاسبه جای طبقات متحرک
  const shelfYPositions = [];
  const innerUsableH = carcassH - 2 * T;
  if (shelvesCount > 0) {
    const step = innerUsableH / (shelvesCount + 1);
    for (let i = 1; i <= shelvesCount; i++) {
      shelfYPositions.push(-innerUsableH / 2 + i * step);
    }
  }

  return (
    <group position={[0, 0, 0]}>
      {/* ۱. پایه‌های زمینی و پاخور جلو */}
      {isBase && (
        <group position={[0, plinthH / 2 - exp * 0.5, 0]}>
          {/* پاخور جلو */}
          <mesh position={[0, 0, D / 2 - 0.04]} castShadow receiveShadow>
            <boxGeometry args={[W, plinthH, T]} />
            <meshStandardMaterial color={resolvedPlinthHex} roughness={0.7} />
          </mesh>

          {/* ۴ عدد پایه تنظیم شونده */}
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <group
                key={`${sx}-${sz}`}
                position={[sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.08)]}
              >
                <mesh castShadow>
                  <cylinderGeometry args={[0.024, 0.024, plinthH, 20]} />
                  {legMaterial}
                </mesh>
                {/* طوقه پایه */}
                <mesh position={[0, -plinthH / 2 + 0.008, 0]}>
                  <cylinderGeometry args={[0.032, 0.032, 0.016, 20]} />
                  {legMaterial}
                </mesh>
              </group>
            ))
          )}
        </group>
      )}

      {/* ۲. بدنه اصلی یونیت (Carcass) با قابلیت نمای انفجاری */}
      <group position={[0, baseY, 0]}>
        {/* دیواره چپ */}
        <mesh
          position={[-W / 2 + T / 2 - exp, sideCenterY, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[T, sideH, D]} />
          {carcassMaterial}
        </mesh>

        {/* دیواره راست */}
        <mesh
          position={[W / 2 - T / 2 + exp, sideCenterY, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[T, sideH, D]} />
          {carcassMaterial}
        </mesh>

        {/* کف یونیت */}
        <mesh
          position={[0, -carcassH / 2 + T / 2 - exp, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[bottomW, T, D]} />
          {carcassMaterial}
        </mesh>

        {/* سقف یونیت یا قیدهای دوبل */}
        {topConstruction === 'full_top' ? (
          <mesh
            position={[0, carcassH / 2 - T / 2 + exp, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[topW, T, D]} />
            {carcassMaterial}
          </mesh>
        ) : (
          <group position={[0, carcassH / 2 - T / 2 + exp, 0]}>
            {/* قید جلو (۱۰۰mm) */}
            <mesh position={[0, 0, D / 2 - 0.05]} castShadow receiveShadow>
              <boxGeometry args={[topW, T, 0.1]} />
              {carcassMaterial}
            </mesh>
            {/* قید عقب (۱۰۰mm) */}
            <mesh position={[0, 0, -D / 2 + 0.05]} castShadow receiveShadow>
              <boxGeometry args={[topW, T, 0.1]} />
              {carcassMaterial}
            </mesh>
          </group>
        )}

        {/* فیبر پشت بر اساس ساختار انتخابی Polyboard */}
        <mesh
          position={[0, 0, backZ - exp * 1.5]}
          receiveShadow
        >
          <boxGeometry args={[backW, backH, BT]} />
          {backMaterial}
        </mesh>

        {/* دیواره وسط (پارتیشن) */}
        {hasPartition && (
          <mesh position={[0, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[T, innerUsableH, D - 0.02]} />
            {carcassMaterial}
          </mesh>
        )}

        {/* طبقات متحرک داخلی */}
        {shelfYPositions.map((sy, sIdx) => {
          if (hasPartition) {
            const halfW = (W - 2 * T - T) / 2;
            return (
              <group key={sIdx} position={[0, sy, shelfZ]}>
                {/* طبقه چپ */}
                <mesh position={[-halfW / 2 - T / 2, 0, 0]} castShadow receiveShadow>
                  <boxGeometry args={[halfW - 0.004, T, shelfD]} />
                  {carcassMaterial}
                </mesh>
                {/* طبقه راست */}
                <mesh position={[halfW / 2 + T / 2, 0, 0]} castShadow receiveShadow>
                  <boxGeometry args={[halfW - 0.004, T, shelfD]} />
                  {carcassMaterial}
                </mesh>
              </group>
            );
          }
          return (
            <mesh key={sIdx} position={[0, sy, shelfZ]} castShadow receiveShadow>
              <boxGeometry args={[W - 2 * T - 0.004, T, shelfD]} />
              {carcassMaterial}
            </mesh>
          );
        })}

        {/* ۳. نمای جلو: درب تک‌لنگه، دولنگه یا کشوهای متحرک */}
        <group position={[0, frontCenterY, exp * 1.8]}>
          {/* ۳-الف: درب تک‌لنگه */}
          {frontType === 'door_single' && (
            <group
              position={[
                hingeSide === 'left' ? frontLeftEdgeX : frontRightEdgeX,
                0,
                doorZ,
              ]}
              rotation={[0, hingeSide === 'left' ? -rad : rad, 0]}
            >
              <group
                position={[
                  hingeSide === 'left' ? totalFrontW / 2 : -totalFrontW / 2,
                  0,
                  0,
                ]}
              >
                <Door3D
                  customWidth={frontDims.totalFrontW}
                  customHeight={frontDims.totalFrontH}
                  isMountedOnCabinet={true}
                  customHingeSide={hingeSide}
                  customHandleSide={hideHandles ? 'none' : (hingeSide === 'left' ? 'right' : 'left')}
                  customHandlePos={handlePos || (isBase ? 'top' : 'bottom')}
                />
              </group>
            </group>
          )}

          {/* ۳-ب: درب دو لنگه (دستگیره‌ها روبروی هم در مرکز + باز شدن قرینه به طرفین) */}
          {frontType === 'door_double' && (
            <group position={[0, 0, doorZ]}>
              {/* لنگه چپ (لولا چپ، دستگیره سمت راست نزدیک درز وسط) */}
              <group
                position={[frontLeftEdgeX, 0, 0]}
                rotation={[0, -rad, 0]}
              >
                <group position={[(frontDims.singleDoorW * S) / 2, 0, 0]}>
                  <Door3D
                    customWidth={frontDims.singleDoorW}
                    customHeight={frontDims.totalFrontH}
                    isMountedOnCabinet={true}
                    customHingeSide="left"
                    customHandleSide={hideHandles ? 'none' : 'right'}
                    customHandlePos={handlePos || (isBase ? 'top' : 'bottom')}
                  />
                </group>
              </group>

              {/* لنگه راست (لولا راست، دستگیره سمت چپ روبروی لنگه اول) */}
              <group
                position={[frontRightEdgeX, 0, 0]}
                rotation={[0, rad, 0]}
              >
                <group position={[-(frontDims.singleDoorW * S) / 2, 0, 0]}>
                  <Door3D
                    customWidth={frontDims.singleDoorW}
                    customHeight={frontDims.totalFrontH}
                    isMountedOnCabinet={true}
                    customHingeSide="right"
                    customHandleSide={hideHandles ? 'none' : 'left'}
                    customHandlePos={handlePos || (isBase ? 'top' : 'bottom')}
                  />
                </group>
              </group>
            </group>
          )}

          {/* ۳-ج: یونیت کشودار با باکس داخلی و حرکت ریلی */}
          {frontType === 'drawers' && (
            <group position={[frontCenterX, 0, doorZ]}>
              {Array.from({ length: drawerCount }).map((_, dIdx) => {
                const singleDrawerH = (totalFrontH - (drawerCount - 1) * CG) / drawerCount;
                const dY =
                  totalFrontH / 2 -
                  singleDrawerH / 2 -
                  dIdx * (singleDrawerH + CG);

                const boxW = W - 2 * T - 0.026;
                const boxD = Math.min(0.5, D - 0.06);
                const boxH = singleDrawerH * 0.65;

                // کشش کشوها (کشو بالا بیشتر بیرون می‌آید)
                const currentSlide = drawerSlideZ * (1 - dIdx * 0.15);

                return (
                  <group key={dIdx} position={[0, dY, currentSlide]}>
                    {/* نمای جلوی کشو با مدل انتخابی (Shaker / Double Frame / etc.) */}
                    <Door3D
                      customWidth={totalFrontW * 1000}
                      customHeight={singleDrawerH * 1000}
                      isMountedOnCabinet={true}
                      customHandleSide={hideHandles ? 'none' : 'center'}
                    />

                    {/* باکس داخلی کشو */}
                    <group position={[0, -singleDrawerH * 0.1, -boxD / 2 - T / 2]}>
                      {/* دیواره چپ باکس */}
                      <mesh position={[-boxW / 2 + 0.008, 0, 0]} castShadow>
                        <boxGeometry args={[0.016, boxH, boxD]} />
                        <meshStandardMaterial color={resolvedDrawerSideHex} roughness={0.6} />
                      </mesh>

                      {/* دیواره راست باکس */}
                      <mesh position={[boxW / 2 - 0.008, 0, 0]} castShadow>
                        <boxGeometry args={[0.016, boxH, boxD]} />
                        <meshStandardMaterial color={resolvedDrawerSideHex} roughness={0.6} />
                      </mesh>

                      {/* پشت باکس */}
                      <mesh position={[0, 0, -boxD / 2 + 0.008]} castShadow>
                        <boxGeometry args={[boxW - 0.032, boxH, 0.016]} />
                        <meshStandardMaterial color={resolvedDrawerSideHex} roughness={0.6} />
                      </mesh>

                      {/* کف باکس کشو */}
                      <mesh position={[0, -boxH / 2 + 0.008, 0]} receiveShadow>
                        <boxGeometry args={[boxW - 0.01, 0.016, boxD]} />
                        <meshStandardMaterial color={resolvedBackHex} roughness={0.7} />
                      </mesh>

                      {/* ریل‌های فلزی تاندم/ساچمه‌ای کناره */}
                      {[-1, 1].map((sideX) => (
                        <mesh
                          key={sideX}
                          position={[sideX * (boxW / 2 + 0.004), -boxH * 0.35, 0]}
                        >
                          <boxGeometry args={[0.008, 0.024, boxD * 0.95]} />
                          <meshStandardMaterial color={resolvedRailHex} metalness={0.9} roughness={0.2} />
                        </mesh>
                      ))}
                    </group>
                  </group>
                );
              })}
            </group>
          )}
        </group>
      </group>
    </group>
  );
}
