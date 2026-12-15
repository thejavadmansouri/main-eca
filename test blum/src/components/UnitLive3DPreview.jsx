import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { PbrMaterial } from './PbrMaterial';
import { ErrorBoundary } from './ErrorBoundary';
import { UnitCncShapes3D } from './UnitCncShapes3D';
import { ClassicRaisedPanel3D } from './ClassicJoinery3D';
import { HoodUnit3D, IslandUnit3D } from './ZoneUnit3D';
import { createStudioGlFactory } from '../utils/renderer3dFactory';
import { resolveHex } from '../utils/materialsConfig';
import { buildRoundedRectGeometry, hasAnyCornerCurve } from '../utils/cornerCurveEngine';

const MM_TO_M = 0.001;

function UnitLiveDemandInvalidator({ signature }) {
  const { invalidate } = useThree();
  useEffect(() => {
    invalidate();
  }, [signature, invalidate]);
  return null;
}

function CameraPresetHelper({ preset, unitHeightM, controlsRef }) {
  const { camera, invalidate } = useThree();
  useEffect(() => {
    const cy = Math.max(0.3, unitHeightM / 2);
    const map = {
      iso: { pos: [1.35, cy + 0.55, 1.75], target: [0, cy, 0] },
      front: { pos: [0, cy + 0.08, 2.05], target: [0, cy, 0] },
      back: { pos: [0, cy + 0.08, -2.05], target: [0, cy, 0] },
      left: { pos: [-2.05, cy + 0.12, 0], target: [0, cy, 0] },
      right: { pos: [2.05, cy + 0.12, 0], target: [0, cy, 0] },
      top: { pos: [0, cy + 2.1, 0.05], target: [0, cy, 0] },
    };
    const cfg = map[preset] || map.iso;
    camera.position.set(...cfg.pos);
    if (controlsRef.current) {
      controlsRef.current.target.set(...cfg.target);
      controlsRef.current.update();
    }
    invalidate();
  }, [preset, unitHeightM, camera, controlsRef, invalidate]);
  return null;
}

function DoorPanelMesh({
  widthM,
  heightM,
  thicknessM,
  doorMaterialId,
  doorColorHex,
  grainDirection,
  doorStyle,
  doorCorners,
  handleStyle,
  handleOnRight,
}) {
  const hasCurve = useMemo(() => hasAnyCornerCurve(doorCorners), [doorCorners]);
  const curvedGeo = useMemo(() => {
    if (!hasCurve) return null;
    const wMm = widthM / MM_TO_M;
    const hMm = heightM / MM_TO_M;
    const geom = buildRoundedRectGeometry(wMm, hMm, doorCorners);
    const shape = new THREE.Shape();
    const pts = geom.points || [];
    if (pts.length < 3) return null;
    pts.forEach((pt, idx) => {
      const lx = (pt.x - wMm / 2) * MM_TO_M;
      const ly = (hMm / 2 - pt.y) * MM_TO_M;
      if (idx === 0) shape.moveTo(lx, ly);
      else shape.lineTo(lx, ly);
    });
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thicknessM, bevelEnabled: false, curveSegments: 14 });
    geo.translate(0, 0, -thicknessM / 2);
    return geo;
  }, [hasCurve, widthM, heightM, thicknessM, doorCorners]);

  useEffect(() => () => curvedGeo?.dispose?.(), [curvedGeo]);

  const isShaker = doorStyle === 'shaker' || doorStyle === 'double_frame' || doorStyle === 'arch';
  const isClassicRaised =
    doorStyle === 'raised_panel' || doorStyle === 'roman_vacuum' || doorStyle === 'double_frame';
  const isFluted = doorStyle === 'fluted';
  const isGlass = doorStyle === 'glass';
  const showHandle = handleStyle !== 'none' && handleStyle !== 'push' && handleStyle !== 'gola';
  const handleX = handleOnRight ? widthM / 2 - 0.036 : -widthM / 2 + 0.036;

  if (!curvedGeo && (isClassicRaised || (isGlass && doorStyle !== 'flat'))) {
    return (
      <ClassicRaisedPanel3D
        widthM={widthM}
        heightM={heightM}
        thicknessM={thicknessM}
        doorHex={doorColorHex || '#e4d8c4'}
        patinaHex="#c6a25c"
        isGlass={isGlass}
        knobSide={handleOnRight ? 'right' : 'left'}
        showKnob={showHandle}
      />
    );
  }

  return (
    <group>
      {curvedGeo ? (
        <mesh geometry={curvedGeo} castShadow receiveShadow>
          <PbrMaterial
            id={doorColorHex ? null : doorMaterialId}
            fallbackHex={doorColorHex || '#c88d55'}
            grainDirection={grainDirection}
          />
        </mesh>
      ) : (
        <mesh castShadow receiveShadow>
          <boxGeometry args={[widthM, heightM, thicknessM]} />
          {isGlass ? (
            <meshStandardMaterial color="#bae6fd" transparent opacity={0.48} roughness={0.12} metalness={0.1} />
          ) : (
            <PbrMaterial
              id={doorColorHex ? null : doorMaterialId}
              fallbackHex={doorColorHex || '#c88d55'}
              grainDirection={grainDirection}
            />
          )}
        </mesh>
      )}

      {isShaker && !isGlass && (
        <mesh position={[0, 0, thicknessM / 2 + 0.002]}>
          <boxGeometry args={[Math.max(0.05, widthM - 0.08), Math.max(0.05, heightM - 0.08), 0.004]} />
          <PbrMaterial
            id={doorColorHex ? null : doorMaterialId}
            fallbackHex={doorColorHex || '#b67d47'}
            grainDirection={grainDirection}
          />
        </mesh>
      )}

      {isFluted && !isGlass && (
        <group position={[0, 0, thicknessM / 2 + 0.002]}>
          {Array.from({ length: Math.max(3, Math.min(18, Math.floor((widthM - 0.04) / 0.03))) }).map((_, i, arr) => {
            const span = widthM - 0.06;
            const x = -span / 2 + (span * i) / Math.max(1, arr.length - 1);
            return (
              <mesh key={i} position={[x, 0, 0]}>
                <boxGeometry args={[0.008, Math.max(0.06, heightM - 0.04), 0.004]} />
                <meshStandardMaterial color="#78350f" roughness={0.65} />
              </mesh>
            );
          })}
        </group>
      )}

      {(handleStyle === 'gola' || handleStyle === 'j_pull') && (
        <mesh position={[0, heightM / 2 - 0.012, thicknessM / 2 + 0.003]}>
          <boxGeometry args={[widthM - 0.008, 0.022, 0.006]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
        </mesh>
      )}

      {showHandle && (
        <mesh position={[handleX, 0, thicknessM / 2 + 0.01]}>
          <boxGeometry
            args={[
              handleStyle === 'knob' ? 0.022 : 0.012,
              handleStyle === 'knob' ? 0.022 : 0.13,
              0.016,
            ]}
          />
          <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
        </mesh>
      )}
    </group>
  );
}

function LiveUnitModel({ unit, doorOpenAngle = 0, draftShape = null }) {
  const po = unit?.panelOverrides || {};
  const W = Math.max(0.15, (Number(unit?.width) || 600) * MM_TO_M);
  const H = Math.max(0.2, (Number(unit?.height) || 850) * MM_TO_M);
  const D = Math.max(0.15, (Number(unit?.depth) || 560) * MM_TO_M);
  const isWall = unit?.category === 'wall';
  const plinthM = isWall ? 0 : Math.max(0, (Number(unit?.plinthHeightMm ?? unit?.plinthHeight ?? 100)) * MM_TO_M);
  const carcassH = Math.max(0.15, H - plinthM);

  const tLeft = (po.left_side?.thicknessMm || unit?.thickness || 16) * MM_TO_M;
  const tRight = (po.right_side?.thicknessMm || unit?.thickness || 16) * MM_TO_M;
  const tTop = (po.top?.thicknessMm || unit?.thickness || 16) * MM_TO_M;
  const tBottom = (po.bottom?.thicknessMm || unit?.thickness || 16) * MM_TO_M;
  const tDoor = (po.door?.thicknessMm || 18) * MM_TO_M;

  const backType = unit?.backType || 'fiber_4';
  const backMode = unit?.backConstruction || 'grooved';
  const tBack = (po.back?.thicknessMm ?? unit?.backThicknessMm ?? (backType === 'mdf_20' ? 20 : backType === 'mdf_16' ? 16 : 4)) * MM_TO_M;
  const serviceVoidM = Math.max(0, (Number(unit?.serviceVoidMm) || 0) * MM_TO_M);
  const backZ =
    backMode === 'overlay' || backMode === 'overlay_nailed'
      ? -D / 2 - tBack / 2 + serviceVoidM
      : backMode === 'inset' || backMode === 'rebated'
        ? -D / 2 + tBack / 2 + serviceVoidM
        : -D / 2 + 0.016 + tBack / 2 + serviceVoidM;

  const carcassMatId = unit?.carcassMaterialId || 'white_16';
  const carcassHex = unit?.carcassColorHex || resolveHex(carcassMatId, '#f1f5f9');
  const doorMatId = po.door?.materialId || unit?.doorMaterialId || 'oak_18';
  const doorHex = unit?.doorColorHex || (unit?.color && unit.color !== '#e2e8f0' ? unit.color : null) || resolveHex(doorMatId, '#c88d55');
  const backMatId = po.back?.materialId || unit?.backMaterialId || null;
  const backHex = backMatId ? resolveHex(backMatId, '#cbd5e1') : (tBack >= 0.015 ? carcassHex : '#94a3b8');

  const rotY = ((Number(unit?.rotationDeg) || 0) * Math.PI) / 180;
  const rad = (Math.max(0, Math.min(110, Number(doorOpenAngle) || 0)) * Math.PI) / 180;
  const swing = unit?.doorSwing || unit?.hingeSide || (W >= 600 ? 'double' : 'left');
  const shelvesCount = Math.max(0, Math.min(8, Number(unit?.shelvesCount ?? 1)));
  const innerW = Math.max(0.05, W - tLeft - tRight);
  const innerH = Math.max(0.05, carcassH - tTop - tBottom);

  if (unit?.islandStyle === 'royal_classic' || unit?.templateId === 'ut_island_royal_classic') {
    return (
      <group rotation={[0, rotY, 0]}>
        <IslandUnit3D unit={unit} openAngle={doorOpenAngle} />
        <UnitCncShapes3D unit={unit} carcassCenterY={plinthM + carcassH / 2} carcassHeightM={carcassH} doorThicknessM={tDoor} draftShape={draftShape} />
      </group>
    );
  }
  if (unit?.hoodStyle === 'classic_mantle' || unit?.templateId === 'ut_classic_mantle_hood') {
    return (
      <group position={[0, H / 2, 0]} rotation={[0, rotY, 0]}>
        <HoodUnit3D unit={unit} openAngle={doorOpenAngle} />
        <UnitCncShapes3D unit={unit} carcassCenterY={0} carcassHeightM={H} doorThicknessM={tDoor} draftShape={draftShape} />
      </group>
    );
  }

  return (
    <group rotation={[0, rotY, 0]}>
      {/* Base Plinth / Legs */}
      {plinthM > 0 && (
        <group position={[0, plinthM / 2, 0]}>
          <mesh position={[0, 0, D / 2 - 0.035]} castShadow receiveShadow>
            <boxGeometry args={[W - 0.01, plinthM, 0.016]} />
            <meshStandardMaterial color="#1e293b" roughness={0.65} />
          </mesh>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh key={`${sx}_${sz}`} position={[sx * (W / 2 - 0.05), 0, sz * (D / 2 - 0.06)]}>
                <cylinderGeometry args={[0.02, 0.02, plinthM, 12]} />
                <meshStandardMaterial color="#334155" metalness={0.4} roughness={0.5} />
              </mesh>
            )),
          )}
        </group>
      )}

      {/* Carcass 6 Faces */}
      <group position={[0, plinthM + carcassH / 2, 0]}>
        {/* Left Side */}
        <mesh position={[-W / 2 + tLeft / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[tLeft, carcassH, D]} />
          <PbrMaterial id={po.left_side?.materialId || carcassMatId} fallbackHex={carcassHex} />
        </mesh>
        {/* Right Side */}
        <mesh position={[W / 2 - tRight / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[tRight, carcassH, D]} />
          <PbrMaterial id={po.right_side?.materialId || carcassMatId} fallbackHex={carcassHex} />
        </mesh>
        {/* Bottom */}
        <mesh position={[0, -carcassH / 2 + tBottom / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[innerW, tBottom, D]} />
          <PbrMaterial id={po.bottom?.materialId || carcassMatId} fallbackHex={carcassHex} />
        </mesh>
        {/* Top */}
        <mesh position={[0, carcassH / 2 - tTop / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[innerW, tTop, D]} />
          <PbrMaterial id={po.top?.materialId || carcassMatId} fallbackHex={carcassHex} />
        </mesh>
        {/* Back Panel */}
        {backType !== 'open' && (
          <mesh position={[0, 0, backZ]} receiveShadow>
            <boxGeometry
              args={[
                backMode === 'overlay' || backMode === 'overlay_nailed' ? W - 0.004 : innerW + 0.008,
                backMode === 'overlay' || backMode === 'overlay_nailed' ? carcassH - 0.004 : innerH + 0.008,
                tBack,
              ]}
            />
            <PbrMaterial id={backMatId} fallbackHex={backHex} />
          </mesh>
        )}

        {/* Shelves */}
        {Array.from({ length: shelvesCount }).map((_, idx) => {
          const sy = -innerH / 2 + ((idx + 1) * innerH) / (shelvesCount + 1);
          return (
            <mesh key={`sh_${idx}`} position={[0, sy, 0.01]} castShadow receiveShadow>
              <boxGeometry args={[innerW - 0.004, 0.016, Math.max(0.08, D - 0.04)]} />
              <PbrMaterial id={carcassMatId} fallbackHex={carcassHex} />
            </mesh>
          );
        })}

        {/* Doors Animated by `doorOpenAngle` */}
        <group position={[0, 0, D / 2 + tDoor / 2 + 0.002]}>
          {swing === 'double' ? (
            <>
              <group position={[-W / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
                <group position={[(W - 0.006) / 4, 0, 0]}>
                  <DoorPanelMesh
                    widthM={(W - 0.006) / 2}
                    heightM={carcassH - 0.004}
                    thicknessM={tDoor}
                    doorMaterialId={doorMatId}
                    doorColorHex={doorHex}
                    grainDirection={unit?.grainDirection || 'vertical'}
                    doorStyle={unit?.doorStyle || 'flat'}
                    doorCorners={unit?.doorCorners}
                    handleStyle={unit?.handleStyle || 'modern'}
                    handleOnRight
                  />
                </group>
              </group>
              <group position={[W / 2 - 0.002, 0, 0]} rotation={[0, rad, 0]}>
                <group position={[-(W - 0.006) / 4, 0, 0]}>
                  <DoorPanelMesh
                    widthM={(W - 0.006) / 2}
                    heightM={carcassH - 0.004}
                    thicknessM={tDoor}
                    doorMaterialId={doorMatId}
                    doorColorHex={doorHex}
                    grainDirection={unit?.grainDirection || 'vertical'}
                    doorStyle={unit?.doorStyle || 'flat'}
                    doorCorners={unit?.doorCorners}
                    handleStyle={unit?.handleStyle || 'modern'}
                    handleOnRight={false}
                  />
                </group>
              </group>
            </>
          ) : swing === 'lift_blum' || swing === 'lift_gas' ? (
            <group position={[0, carcassH / 2 - 0.002, 0]} rotation={[-rad * 0.85, 0, 0]}>
              <group position={[0, -(carcassH - 0.004) / 2, 0]}>
                <DoorPanelMesh
                  widthM={W - 0.004}
                  heightM={carcassH - 0.004}
                  thicknessM={tDoor}
                  doorMaterialId={doorMatId}
                  doorColorHex={doorHex}
                  grainDirection={unit?.grainDirection || 'vertical'}
                  doorStyle={unit?.doorStyle || 'flat'}
                  doorCorners={unit?.doorCorners}
                  handleStyle={unit?.handleStyle || 'modern'}
                  handleOnRight={false}
                />
              </group>
            </group>
          ) : swing === 'right' ? (
            <group position={[W / 2 - 0.002, 0, 0]} rotation={[0, rad, 0]}>
              <group position={[-(W - 0.004) / 2, 0, 0]}>
                <DoorPanelMesh
                  widthM={W - 0.004}
                  heightM={carcassH - 0.004}
                  thicknessM={tDoor}
                  doorMaterialId={doorMatId}
                  doorColorHex={doorHex}
                  grainDirection={unit?.grainDirection || 'vertical'}
                  doorStyle={unit?.doorStyle || 'flat'}
                  doorCorners={unit?.doorCorners}
                  handleStyle={unit?.handleStyle || 'modern'}
                  handleOnRight={false}
                />
              </group>
            </group>
          ) : (
            <group position={[-W / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
              <group position={[(W - 0.004) / 2, 0, 0]}>
                <DoorPanelMesh
                  widthM={W - 0.004}
                  heightM={carcassH - 0.004}
                  thicknessM={tDoor}
                  doorMaterialId={doorMatId}
                  doorColorHex={doorHex}
                  grainDirection={unit?.grainDirection || 'vertical'}
                  doorStyle={unit?.doorStyle || 'flat'}
                  doorCorners={unit?.doorCorners}
                  handleStyle={unit?.handleStyle || 'modern'}
                  handleOnRight
                />
              </group>
            </group>
          )}
        </group>
      </group>

      {/* Positive & Negative CNC Geometric Shapes (Live 3D) */}
      <UnitCncShapes3D
        unit={unit}
        draftShape={draftShape}
        carcassCenterY={plinthM + carcassH / 2}
        carcassHeightM={carcassH}
        doorThicknessM={tDoor}
      />
    </group>
  );
}

/**
 * Live interactive 3D preview canvas for a single unit inside `UnitPopupEditorModal`.
 */
export function UnitLive3DPreview({
  unit,
  doorOpenAngle = 0,
  draftShape = null,
  cameraPreset = 'iso',
}) {
  const controlsRef = useRef(null);
  const [backend, setBackend] = useState(null);
  const glFactory = useMemo(
    () => createStudioGlFactory({ preserveDrawingBuffer: false, onBackendSelected: setBackend }),
    [],
  );

  const unitH = Math.max(0.2, (Number(unit?.height) || 850) * MM_TO_M);
  const sig = JSON.stringify({
    w: unit?.width,
    h: unit?.height,
    d: unit?.depth,
    rot: unit?.rotationDeg,
    plinth: unit?.plinthHeightMm,
    backT: unit?.backType,
    backC: unit?.backConstruction,
    backThk: unit?.backThicknessMm,
    backM: unit?.backMaterialId,
    sv: unit?.serviceVoidMm,
    ds: unit?.doorStyle,
    dm: unit?.doorModelCode,
    dmat: unit?.doorMaterialId,
    dc: unit?.doorColorHex || unit?.color,
    gd: unit?.grainDirection,
    sw: unit?.doorSwing,
    hs: unit?.handleStyle,
    dcorn: unit?.doorCorners,
    po: unit?.panelOverrides,
    sh: unit?.shelvesCount,
    cnc: unit?.cncShapes,
    open: doorOpenAngle,
    draft: draftShape,
    cam: cameraPreset,
  });

  if (!unit) return null;

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 280 }}>
      <ErrorBoundary title="خطا در پیش‌نمایش زنده ۳D یونیت">
        <Canvas
          frameloop="demand"
          shadows
          dpr={[1, 2]}
          gl={glFactory}
          camera={{ position: [1.35, unitH / 2 + 0.55, 1.75], fov: 38 }}
        >
          <color attach="background" args={['#0b1220']} />
          <ambientLight intensity={0.75} />
          <hemisphereLight args={['#f8fafc', '#1e293b', 0.45]} />
          <directionalLight position={[2.5, 4, 3]} intensity={1.2} castShadow />
          <directionalLight position={[-2, 2.5, -2.5]} intensity={0.45} />

          <UnitLiveDemandInvalidator signature={sig} />
          <CameraPresetHelper preset={cameraPreset} unitHeightM={unitH} controlsRef={controlsRef} />
          <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.08} minDistance={0.6} maxDistance={6} />

          <gridHelper args={[3.6, 18, '#334155', '#1e293b']} position={[0, 0, 0]} />
          <LiveUnitModel unit={unit} doorOpenAngle={doorOpenAngle} draftShape={draftShape} />
        </Canvas>
      </ErrorBoundary>
      {backend && (
        <span
          className="tabular-nums"
          style={{
            position: 'absolute',
            bottom: 8,
            left: 10,
            fontSize: 10,
            padding: '2px 7px',
            borderRadius: 999,
            background: 'rgba(15, 23, 42, 0.78)',
            color: '#94a3b8',
            border: '0.5px solid rgba(148, 163, 184, 0.25)',
            pointerEvents: 'none',
          }}
        >
          {backend.toUpperCase()} · {Math.round(unit.rotationDeg || 0)}°
        </span>
      )}
    </div>
  );
}
