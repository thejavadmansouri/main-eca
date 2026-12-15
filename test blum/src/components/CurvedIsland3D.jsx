import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { generateCurvedContour } from '../utils/curvedIslandEngine';
import { buildRoundedRectGeometry, hasAnyCornerCurve } from '../utils/cornerCurveEngine';
import { resolveHex } from '../utils/materialsConfig';

const S = 0.001;

function createExtrudedShapeGeometry(pointsMm, scaleXY = 1, heightM = 0.76, bevel = 0.003) {
  if (!pointsMm || pointsMm.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(pointsMm[0].x * S * scaleXY, -pointsMm[0].y * S * scaleXY);
  for (let i = 1; i < pointsMm.length; i++) {
    shape.lineTo(pointsMm[i].x * S * scaleXY, -pointsMm[i].y * S * scaleXY);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, heightM),
    bevelEnabled: bevel > 0,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  // چرخش تا اکستروژن رو به بالا (محور Y) باشد
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * رندر سه‌بعدی جزیره هلالی و فرم آزاد (Curved & Free-form Island 3D)
 * استفاده از ExtrudeGeometry برای پاخور، بدنه قوس‌دار، لاینر LED و صفحه رویه هلالی
 */
export function CurvedIsland3D({ unit }) {
  const rawCfg = unit?.curvedConfig;
  const length = unit?.width || rawCfg?.length || 2200;
  const depth = unit?.depth || rawCfg?.depth || 950;
  const height = unit?.height || rawCfg?.height || 900;
  const plinthH = (unit?.plinthHeight ?? rawCfg?.plinthHeight ?? 100) * S;
  const topH = 0.032;
  const bodyH = Math.max(0.4, height * S - plinthH - topH);
  const skinMethod = rawCfg?.skinMethod || 'kerf_mdf';

  const customCorners = unit?.islandCorners || rawCfg?.corners;
  const contour = useMemo(() => {
    if (hasAnyCornerCurve(customCorners)) {
      const geom = buildRoundedRectGeometry(length, depth, customCorners, {
        originX: -length / 2,
        originY: -depth / 2,
        segmentsPerArc: 20,
      });
      return { points: geom.points };
    }
    return generateCurvedContour({
      ...(rawCfg || {}),
      length,
      depth,
    });
  }, [rawCfg, customCorners, length, depth]);

  const geometries = useMemo(() => {
    const plinthGeo = createExtrudedShapeGeometry(contour.points, 0.88, plinthH, 0.001);
    const bodyGeo = createExtrudedShapeGeometry(contour.points, 0.93, bodyH, 0.002);
    const topGeo = createExtrudedShapeGeometry(contour.points, 1.0, topH, 0.004);
    return { plinthGeo, bodyGeo, topGeo };
  }, [contour.points, plinthH, bodyH, topH]);

  useEffect(() => {
    return () => {
      geometries.plinthGeo?.dispose();
      geometries.bodyGeo?.dispose();
      geometries.topGeo?.dispose();
    };
  }, [geometries]);

  const bodyHex = resolveHex(unit?.doorMaterialId || rawCfg?.skinMaterialId, '#e2e8f0');
  const slatHex = resolveHex(rawCfg?.slatMaterialId, '#c88d55');
  const countertopMaterialId = rawCfg?.countertopMaterialId || unit?.countertopMaterialId || '';
  const hasWaterfallSide = Boolean(rawCfg?.hasWaterfallSide ?? unit?.hasWaterfallSide);
  const topHex =
    countertopMaterialId === 'marble_black'
      ? resolveHex('marble_black', '#1e2229')
      : countertopMaterialId === 'quartz_white'
        ? resolveHex('quartz_white', '#f3f1ec')
        : countertopMaterialId
          ? resolveHex(countertopMaterialId, '#f8fafc')
          : rawCfg?.countertopType === 'stone_dxf'
            ? '#f8fafc'
            : '#e2e8f0';
  const isBlackMarble = countertopMaterialId === 'marble_black';
  const waterfallDepthM =
    rawCfg?.shapeType === 'single_arc'
      ? Math.max(0.32, depth * S * 0.88)
      : Math.max(0.28, depth * S * 0.56);
  const waterfallH = plinthH + bodyH;
  const waterfallX = -(length * S) / 2 + 0.016;

  // پروفیل‌های عمودی کرکره‌ای روی کانتور در حالت fluted_slats
  const flutedMarkers = useMemo(() => {
    if (skinMethod !== 'fluted_slats') return [];
    const pts = contour.points || [];
    return pts.filter((_, i) => i % 2 === 0).map((p) => ({
      x: p.x * S * 0.935,
      z: p.y * S * 0.935,
    }));
  }, [contour.points, skinMethod]);

  return (
    <group position={[0, 0, 0]}>
      {/* ۱. پاخور تورفته هلالی */}
      {geometries.plinthGeo && (
        <mesh geometry={geometries.plinthGeo} position={[0, 0, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </mesh>
      )}

      {/* ۲. لاینر نوری LED زیر پاخور */}
      {rawCfg?.hasToeKickLed && geometries.plinthGeo && (
        <mesh geometry={geometries.plinthGeo} position={[0, plinthH - 0.012, 0]} scale={[1.01, 0.15, 1.01]}>
          <meshBasicMaterial color="#fde68a" />
        </mesh>
      )}

      {/* ۳. بدنه قوس‌دار اصلی */}
      {geometries.bodyGeo && (
        <mesh geometry={geometries.bodyGeo} position={[0, plinthH, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={bodyHex} roughness={0.42} metalness={0.05} />
        </mesh>
      )}

      {/* ۴. اسلت‌های کرکره‌ای روی کانتور قوس (در روش Fluted Slats) */}
      {flutedMarkers.map((m, idx) => (
        <mesh key={idx} position={[m.x, plinthH + bodyH / 2, m.z]} castShadow>
          <boxGeometry args={[0.022, bodyH - 0.008, 0.022]} />
          <meshStandardMaterial color={slatHex} roughness={0.5} />
        </mesh>
      ))}

      {/* ۵. صفحه رویه هلالی (با اوورهنگ صندلی) */}
      {geometries.topGeo && (
        <mesh geometry={geometries.topGeo} position={[0, plinthH + bodyH, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={topHex} roughness={0.22} metalness={0.08} />
        </mesh>
      )}

      {/* ۶. نوار طلایی/برنزی ظریف زیر صفحه سنگ مرمر مشکی */}
      {isBlackMarble && geometries.topGeo && (
        <mesh geometry={geometries.topGeo} position={[0, plinthH + bodyH - 0.005, 0]} scale={[1.004, 0.18, 1.004]}>
          <meshStandardMaterial color="#b48b57" roughness={0.3} metalness={0.78} />
        </mesh>
      )}

      {/* ۷. پنل آبشاری سه‌بعدی بغل تا کف (فارسی ۴۵ درجه) */}
      {hasWaterfallSide && (
        <group position={[waterfallX, waterfallH / 2, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.032, waterfallH, waterfallDepthM]} />
            <meshStandardMaterial color={topHex} roughness={0.2} metalness={0.08} />
          </mesh>
          {isBlackMarble && (
            <mesh position={[-0.017, waterfallH / 2 - 0.014, 0]}>
              <boxGeometry args={[0.003, 0.028, waterfallDepthM]} />
              <meshStandardMaterial color="#b48b57" roughness={0.3} metalness={0.78} />
            </mesh>
          )}
        </group>
      )}
    </group>
  );
}

export default CurvedIsland3D;
