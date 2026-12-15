import React, { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useDoorStore } from '../store/useDoorStore';
import { getWoodTextures } from '../utils/woodTexture';
import { getDoorPattern } from '../utils/doorPatterns';
import { CabinetHandle3D } from './CabinetHandle3D';
import { resolveThemeHex } from '../utils/themeColors';

const S = 0.001; // ضریب تبدیل میلیمتر به متر در Three.js

function createRectShape(w, h) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();
  return shape;
}

function createRectHole(w, h) {
  const hole = new THREE.Path();
  hole.moveTo(-w / 2, -h / 2);
  hole.lineTo(w / 2, -h / 2);
  hole.lineTo(w / 2, h / 2);
  hole.lineTo(-w / 2, h / 2);
  hole.closePath();
  return hole;
}

/** ادغام پارامترهای پیش‌فرض طرح با مقادیر ذخیره‌شده کاربر */
function currentPatternParams(patternDef, savedParams) {
  const out = {};
  if (!patternDef) return out;
  (patternDef.params || []).forEach((p) => {
    out[p.key] = savedParams?.[patternDef.id]?.[p.key] ?? p.default;
  });
  return out;
}

export function Door3D({
  customWidth,
  customHeight,
  isMountedOnCabinet = false,
  customHingeSide,
  customHandleSide,
  customHandlePos,
}) {
  const s = useDoorStore();

  // در صورتی که ابعاد کاستوم فرستاده شود (مثلاً در یونیت کابینت) از آن استفاده می‌شود
  const wMm = customWidth ?? s.width;
  const hMm = customHeight ?? s.height;

  const W = Math.max(0.1, wMm * S);
  const H = Math.max(0.1, hMm * S);
  const T = Math.max(0.012, s.thickness * S);
  const FW = Math.min(s.frameWidth * S, W / 3, H / 3);
  const IFW = Math.min(s.innerFrameWidth * S, (W - 2 * FW) / 3);
  const B = Math.min(s.bevelSize * S, 0.008);

  // تولید تکسچرهای چوب بدون کشیدگی
  const { boxMap, extrudeMap } = useMemo(
    () => getWoodTextures(s.materialType, s.grainDirection, W, H),
    [s.materialType, s.grainDirection, W, H]
  );

  const isWood = s.materialType !== 'solid';
  const resolvedDoorColor = resolveThemeHex(s.color || '#ffffff', '#ffffff');
  const hingeCupHex = resolveThemeHex('--t-border-strong', '#334155');
  const hingeRingHex = resolveThemeHex('--t-text-faint', '#64748b');
  const roughness = s.finish === 'gloss' ? 0.08 : s.finish === 'semi_gloss' ? 0.35 : isWood ? 0.65 : 0.8;
  const clearcoat = s.finish === 'gloss' ? 1.0 : s.finish === 'semi_gloss' ? 0.4 : isWood ? 0.15 : 0.0;
  const metalness = isWood ? 0.02 : 0.05;

  // متریال اصلی برای قطعات BoxGeometry
  const doorMaterial = useMemo(
    () => (
      <meshPhysicalMaterial
        color={isWood ? '#ffffff' : resolvedDoorColor}
        map={boxMap}
        roughness={roughness}
        metalness={metalness}
        clearcoat={clearcoat}
        clearcoatRoughness={0.12}
      />
    ),
    [isWood, resolvedDoorColor, boxMap, roughness, metalness, clearcoat]
  );

  // متریال مخصوص ExtrudeGeometry
  const extrudeMaterial = useMemo(
    () => (
      <meshPhysicalMaterial
        color={isWood ? '#ffffff' : resolvedDoorColor}
        map={extrudeMap}
        roughness={roughness}
        metalness={metalness}
        clearcoat={clearcoat}
        clearcoatRoughness={0.12}
      />
    ),
    [isWood, resolvedDoorColor, extrudeMap, roughness, metalness, clearcoat]
  );

  // هندسه قاب دوبل CNC (Double Frame)
  const doubleFrameGeos = useMemo(() => {
    if (s.style !== 'double_frame') return null;

    // پله بیرونی
    const outerShape = createRectShape(W, H);
    const outerHoleW = Math.max(0.04, W - 2 * FW);
    const outerHoleH = Math.max(0.04, H - 2 * FW);
    outerShape.holes.push(createRectHole(outerHoleW, outerHoleH));

    const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: T * 0.38,
      bevelEnabled: true,
      bevelThickness: B * 0.6,
      bevelSize: B,
      bevelSegments: 3,
    });

    // پله داخلی
    const innerShape = createRectShape(outerHoleW + 0.002, outerHoleH + 0.002);
    const innerHoleW = Math.max(0.02, outerHoleW - 2 * IFW);
    const innerHoleH = Math.max(0.02, outerHoleH - 2 * IFW);
    innerShape.holes.push(createRectHole(innerHoleW, innerHoleH));

    const innerGeo = new THREE.ExtrudeGeometry(innerShape, {
      depth: T * 0.22,
      bevelEnabled: true,
      bevelThickness: B * 0.4,
      bevelSize: B * 0.7,
      bevelSegments: 3,
    });

    return { outerGeo, innerGeo };
  }, [s.style, W, H, T, FW, IFW, B]);

  // هندسه مدل قوس‌دار CNC (Arch)
  const archGeo = useMemo(() => {
    if (s.style !== 'arch') return null;

    const outerShape = createRectShape(W, H);
    const innerW = Math.max(0.05, W - 2 * FW);
    const innerH = Math.max(0.08, H - 2 * FW);
    const r = Math.min(innerW / 2, innerH / 2 - 0.01);

    const archHole = new THREE.Path();
    archHole.moveTo(-innerW / 2, -innerH / 2);
    archHole.lineTo(innerW / 2, -innerH / 2);
    archHole.lineTo(innerW / 2, innerH / 2 - r);
    archHole.absarc(0, innerH / 2 - r, r, 0, Math.PI, false);
    archHole.lineTo(-innerW / 2, -innerH / 2);
    archHole.closePath();

    outerShape.holes.push(archHole);

    return new THREE.ExtrudeGeometry(outerShape, {
      depth: T * 0.42,
      bevelEnabled: true,
      bevelThickness: B * 0.6,
      bevelSize: B,
      bevelSegments: 4,
      curveSegments: 36,
    });
  }, [s.style, W, H, T, FW, B]);

  // ═══ هندسه طرح‌های ریجستری پارامتریک — شیارها به‌صورت یک مش ادغام‌شده ═══
  const patternGeo = useMemo(() => {
    const pattern = getDoorPattern(s.style);
    if (!pattern) return null;

    const mergedParams = {};
    (pattern.params || []).forEach((p) => {
      mergedParams[p.key] = s.patternParams?.[s.style]?.[p.key] ?? p.default;
    });
    const { ops, groove } = pattern.build2d(wMm, hMm, mergedParams);

    const geos = [];
    const gw = Math.max(2, groove?.width || 6) * S;      // عرض بصری شیار
    const gd = Math.min(0.004, (groove?.depth || 4) * S); // عمق بصری

    (ops || []).forEach((op) => {
      const toLocal = (xMm, yMm) => ({ x: xMm * S - W / 2, y: yMm * S - H / 2 });
      const z = T / 2 - gd / 2;

      const addBox = (p1, p2) => {
        const a = toLocal(p1.x, p1.y);
        const b = toLocal(p2.x, p2.y);
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.0005) return;
        const box = new THREE.BoxGeometry(len, gw, gd);
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const m = new THREE.Matrix4()
          .makeRotationZ(angle)
          .setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, z);
        box.applyMatrix4(m);
        geos.push(box);
      };

      if (op.type === 'line') {
        addBox({ x: op.x1, y: op.y1 }, { x: op.x2, y: op.y2 });
      } else if (op.type === 'poly') {
        const pts = op.points || [];
        for (let i = 0; i + 1 < pts.length; i++) addBox(pts[i], pts[i + 1]);
      } else if (op.type === 'arc') {
        const segs = 14;
        const a0 = (op.start * Math.PI) / 180, a1 = (op.end * Math.PI) / 180;
        let prev = {
          x: op.cx + op.r * Math.cos(a0),
          y: op.cy + op.r * Math.sin(a0),
        };
        for (let i = 1; i <= segs; i++) {
          const a = a0 + ((a1 - a0) * i) / segs;
          const cur = { x: op.cx + op.r * Math.cos(a), y: op.cy + op.r * Math.sin(a) };
          addBox(prev, cur);
          prev = cur;
        }
      } else if (op.type === 'circle') {
        const segs = 16;
        let prev = { x: op.cx + op.r, y: op.cy };
        for (let i = 1; i <= segs; i++) {
          const a = (2 * Math.PI * i) / segs;
          const cur = { x: op.cx + op.r * Math.cos(a), y: op.cy + op.r * Math.sin(a) };
          addBox(prev, cur);
          prev = cur;
        }
      }
    });

    if (!geos.length) return null;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    return merged;
  }, [s.style, s.patternParams, wMm, hMm, W, H, T]);

  // موقعیت سوراخ‌های گازور ۳۵ میلیمتری
  const hingeYPositions = useMemo(() => {
    const margin = 100 * S;
    const count = hMm <= 900 ? 2 : hMm <= 1600 ? 3 : hMm <= 2100 ? 4 : 5;
    if (count === 2) return [H / 2 - margin, -H / 2 + margin];
    const positions = [];
    const span = H - 2 * margin;
    for (let i = 0; i < count; i++) {
      positions.push(H / 2 - margin - (span / (count - 1)) * i);
    }
    return positions;
  }, [hMm, H]);

  // موقعیت شیارهای فلوت
  const flutePositions = useMemo(() => {
    if (s.style !== 'fluted') return [];
    const spacingM = Math.max(0.01, s.fluteSpacing * S);
    const count = Math.floor((W - 0.02) / spacingM);
    const arr = [];
    const startX = -((count - 1) * spacingM) / 2;
    for (let i = 0; i < count; i++) {
      arr.push(startX + i * spacingM);
    }
    return arr;
  }, [s.style, W, s.fluteSpacing]);

  // موقعیت محور گازور و دستگیره (با پشتیبانی از قرینه‌سازی درب دولنگه)
  const activeHingeSide = customHingeSide ?? s.hingeSide;
  const isLeft = activeHingeSide === 'left';
  const hingeX = isLeft ? -W / 2 + 22.5 * S : W / 2 - 22.5 * S;

  const activeHandleSide = customHandleSide ?? (isLeft ? 'right' : 'left');
  const handleX = activeHandleSide === 'right' ? W / 2 - 38 * S : -W / 2 + 38 * S;

  const activeHandlePos = customHandlePos ?? s.handlePos;
  let handleY = 0;
  if (activeHandlePos === 'bottom') handleY = -H / 2 + 100 * S;
  if (activeHandlePos === 'top') handleY = H / 2 - 100 * S;

  const showBackRotation = !isMountedOnCabinet && s.showBack ? Math.PI : 0;

  /* ═══ Dispatcher یکپارچه — همه طرح‌ها از ریجستری، بدون if/else ═══ */
  const activePatternDef = getDoorPattern(s.style);
  const render3d = activePatternDef?.render3d || { kind: 'flat' };
  const patParams = currentPatternParams(activePatternDef, s.patternParams);
  // عرض فریم مؤثر برای طرح‌های قاب‌دار (از پارامتر طرح یا استور قدیمی)
  const frameW = (patParams.frameWidth ?? s.frameWidth) * S;

  /** فریم چهارضلعی (شیکر / شیشه) */
  const renderFrame = () => {
    const FWx = Math.min(frameW, W / 3, H / 3);
    const isGlass = render3d.glass;
    const mullionCount = patParams.mullions ?? s.mullions ?? 0;
    return (
      <group>
        {/* کلاف‌های چپ/راست/بالا/پایین */}
        <mesh position={[-W / 2 + FWx / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[FWx, H, T]} />
          {doorMaterial}
        </mesh>
        <mesh position={[W / 2 - FWx / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[FWx, H, T]} />
          {doorMaterial}
        </mesh>
        <mesh position={[0, H / 2 - FWx / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * FWx, FWx, T]} />
          {doorMaterial}
        </mesh>
        <mesh position={[0, -H / 2 + FWx / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * FWx, FWx, T]} />
          {doorMaterial}
        </mesh>

        {isGlass ? (
          <group>
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[Math.max(0.01, W - 2 * FWx), Math.max(0.01, H - 2 * FWx), 0.004]} />
              <meshPhysicalMaterial
                color="#a8c8dd" transparent opacity={0.3}
                roughness={0.05} metalness={0.1} transmission={0.85} ior={1.5}
              />
            </mesh>
            {Array.from({ length: mullionCount }).map((_, i) => {
              const innerH = H - 2 * FWx;
              const y = innerH / 2 - (innerH / (mullionCount + 1)) * (i + 1);
              return (
                <mesh key={`mh${i}`} position={[0, y, 0]} castShadow>
                  <boxGeometry args={[W - 2 * FWx, 0.018, T * 0.6]} />
                  {doorMaterial}
                </mesh>
              );
            })}
            {render3d.cols > 1 &&
              Array.from({ length: render3d.cols - 1 }).map((_, i) => {
                const innerW = W - 2 * FWx;
                const x = -innerW / 2 + (innerW / render3d.cols) * (i + 1);
                return (
                  <mesh key={`mv${i}`} position={[x, 0, 0]} castShadow>
                    <boxGeometry args={[0.018, H - 2 * FWx, T * 0.6]} />
                    {doorMaterial}
                  </mesh>
                );
              })}
          </group>
        ) : (
          <mesh position={[0, 0, -T * 0.18]} castShadow receiveShadow>
            <boxGeometry args={[Math.max(0.01, W - 2 * FWx + 0.002), Math.max(0.01, H - 2 * FWx + 0.002), T * 0.45]} />
            {doorMaterial}
          </mesh>
        )}
      </group>
    );
  };

  /** پنل برجسته (Raised Panel / وکیوم) */
  const renderRaised = () => {
    const FWx = Math.min(frameW, W / 3, H / 3);
    const raise = Math.min(0.012, (patParams.raise || 7) * S);
    const soft = render3d.soft ? 2.5 : 1.6; // وکیوم گردتر
    return (
      <group>
        {/* کلاف دور */}
        {renderFrame()}
        {/* پنل برجسته میانی */}
        <mesh position={[0, 0, -T * 0.12]} castShadow receiveShadow>
          <boxGeometry args={[Math.max(0.01, W - 2 * FWx - T * 0.2), Math.max(0.01, H - 2 * FWx - T * 0.2), T * 0.55 + raise]} />
          {doorMaterial}
        </mesh>
        {/* لبه پروفیل گرد — چهار نوار باریک */}
        {[
          { pos: [0, (H - 2 * FWx) / 2 - 0.004, T * 0.1], size: [W - 2 * FWx, 0.008 * soft, 0.008] },
          { pos: [0, -(H - 2 * FWx) / 2 + 0.004, T * 0.1], size: [W - 2 * FWx, 0.008 * soft, 0.008] },
          { pos: [(W - 2 * FWx) / 2 - 0.004, 0, T * 0.1], size: [0.008 * soft, H - 2 * FWx, 0.008] },
          { pos: [-(W - 2 * FWx) / 2 + 0.004, 0, T * 0.1], size: [0.008 * soft, H - 2 * FWx, 0.008] },
        ].map((b, i) => (
          <mesh key={`bp${i}`} position={b.pos} castShadow>
            <boxGeometry args={b.size} />
            {doorMaterial}
          </mesh>
        ))}
      </group>
    );
  };

  /** فلت با شیارهای CNC روی سطح (طرح‌های grooves و سفارشی) */
  const renderGrooves = () => (
    <group>
      {/* بدنه پایه درب */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[W, H, T]} />
        {doorMaterial}
      </mesh>
      {/* شیارها و سوراخ‌های طرح — روی سطح جلو */}
      {patternGeo && (
        <mesh geometry={patternGeo} castShadow>
          <meshStandardMaterial color="#22262f" roughness={0.6} metalness={0.4} />
        </mesh>
      )}
    </group>
  );

  /** دستگیره یکپارچه (J-Profile / پله لبه) */
  const renderIntegratedHandle = () => {
    const depth = Math.min(0.03, (patParams.depth || 18) * S);
    const hgt = Math.min(0.025, (patParams.height || 12) * S);
    const side = render3d.side;
    return (
      <group>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[W, H, T]} />
          {doorMaterial}
        </mesh>
        {/* شیار تیره گولا */}
        {side === 'top' ? (
          <group>
            <mesh position={[0, H / 2 - depth / 2, T / 2 - 0.003]}>
              <boxGeometry args={[W, depth, 0.006]} />
              <meshStandardMaterial color="#141920" roughness={0.8} />
            </mesh>
            <mesh position={[0, H / 2 - depth - hgt / 2, T / 2 - 0.002]}>
              <boxGeometry args={[W, hgt, 0.004]} />
              <meshStandardMaterial color="#1b222c" roughness={0.7} />
            </mesh>
          </group>
        ) : (
          <group>
            <mesh position={[W / 2 - depth / 2, 0, T / 2 - 0.003]}>
              <boxGeometry args={[depth, H, 0.006]} />
              <meshStandardMaterial color="#141920" roughness={0.8} />
            </mesh>
            <mesh position={[W / 2 - depth - hgt / 2, 0, T / 2 - 0.002]}>
              <boxGeometry args={[hgt, H, 0.004]} />
              <meshStandardMaterial color="#1b222c" roughness={0.7} />
            </mesh>
          </group>
        )}
      </group>
    );
  };

  /** پله لبه (Edge Step) */
  const renderEdgeStep = () => {
    const sh = Math.min(0.02, (patParams.stepHeight || 8) * S);
    const sd = Math.min(0.04, (patParams.stepDepth || 22) * S);
    return (
      <group>
        {/* بدنه اصلی با ارتفاع کم‌تر در بالا */}
        <mesh position={[0, -sh / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W, H - sh, T]} />
          {doorMaterial}
        </mesh>
        {/* نوار بالایی عقب‌تر */}
        <mesh position={[0, H / 2 - sh / 2, -sd / 2]} castShadow receiveShadow>
          <boxGeometry args={[W, sh, T]} />
          {doorMaterial}
        </mesh>
      </group>
    );
  };

  return (
    <group rotation={[0, showBackRotation, 0]}>
      {/* ═══ رندر بر اساس نوع طرح از ریجستری ═══ */}
      {render3d.kind === 'flat' && (
        <mesh castShadow receiveShadow>
          <boxGeometry args={[W, H, T]} />
          {doorMaterial}
        </mesh>
      )}

      {render3d.kind === 'frame' && renderFrame()}

      {render3d.kind === 'stepped' && doubleFrameGeos && (
        <group>
          <mesh position={[0, 0, -T * 0.25]} castShadow receiveShadow>
            <boxGeometry args={[W, H, T * 0.5]} />
            {doorMaterial}
          </mesh>
          <mesh geometry={doubleFrameGeos.outerGeo} position={[0, 0, 0]} castShadow receiveShadow>
            {extrudeMaterial}
          </mesh>
          <mesh geometry={doubleFrameGeos.innerGeo} position={[0, 0, 0.001]} castShadow receiveShadow>
            {extrudeMaterial}
          </mesh>
        </group>
      )}

      {render3d.kind === 'arch' && archGeo && (
        <group>
          <mesh position={[0, 0, -T * 0.22]} castShadow receiveShadow>
            <boxGeometry args={[W, H, T * 0.55]} />
            {doorMaterial}
          </mesh>
          <mesh geometry={archGeo} position={[0, 0, T * 0.04]} castShadow receiveShadow>
            {extrudeMaterial}
          </mesh>
        </group>
      )}

      {render3d.kind === 'beaded' && renderFrame()}

      {render3d.kind === 'raised' && renderRaised()}

      {render3d.kind === 'grooves' && renderGrooves()}

      {render3d.kind === 'jprofile' && renderIntegratedHandle()}

      {render3d.kind === 'edgeStep' && renderEdgeStep()}

      {render3d.kind === 'fluted' && (
        <group>
          <mesh position={[0, 0, -T * 0.15]} castShadow receiveShadow>
            <boxGeometry args={[W, H, T * 0.7]} />
            {doorMaterial}
          </mesh>
          {flutePositions.map((x, idx) => (
            <mesh key={idx} position={[x, 0, T * 0.2]} castShadow receiveShadow>
              <cylinderGeometry args={[(s.fluteSpacing * S) * 0.42, (s.fluteSpacing * S) * 0.42, H, 14]} />
              {doorMaterial}
            </mesh>
          ))}
        </group>
      )}

      {/* شیارهای طرح روی انواعی که بدنه را جدا رندر می‌کنند (raised/beaded/arch/stepped) */}
      {patternGeo && ['raised', 'beaded', 'arch', 'stepped'].includes(render3d.kind) && (
        <mesh geometry={patternGeo} castShadow>
          <meshStandardMaterial color="#22262f" roughness={0.6} metalness={0.4} />
        </mesh>
      )}

      {/* دستگیره‌های مدرن و متنوع (روی سطح جلو — مخفی در حالت بدون یراق) */}
      {s.hardwareScope !== 'NONE' && customHandleSide !== 'none' && s.handleType !== 'none' && (
        <CabinetHandle3D
          type={s.handleType}
          x={activeHandleSide === 'center' ? 0 : handleX}
          y={handleY}
          z={T / 2}
          length={s.handleType === 'profile_j' ? W * 1000 - 20 : 160}
          orientation={activeHandlePos === 'top' || activeHandlePos === 'bottom' ? 'horizontal' : 'vertical'}
        />
      )}

      {/* سوراخ‌های گازور ۳۵ میلیمتری پشت درب (CNC System 32) */}
      {hingeYPositions.map((y, idx) => (
        <group key={idx} position={[hingeX, y, -T / 2]}>
          {/* کاسه سوراخ گازور */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.0175, 0.0175, 0.003, 32]} />
            <meshStandardMaterial color={hingeCupHex} roughness={0.95} metalness={0.3} />
          </mesh>
          {/* طوقه دور گازور */}
          <mesh position={[0, 0, -0.001]} rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.0175, 0.019, 32]} />
            <meshBasicMaterial color={hingeRingHex} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
