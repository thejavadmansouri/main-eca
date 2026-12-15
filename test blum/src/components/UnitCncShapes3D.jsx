import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { buildCncShapeGeometry } from '../utils/cncShapeBuilderEngine';

const MM_TO_M = 0.001;

function getFaceDimensionsMm(unit, face) {
  const w = Math.max(150, Number(unit?.width) || 600);
  const h = Math.max(200, Number(unit?.height) || 850);
  const d = Math.max(150, Number(unit?.depth) || 560);
  if (face === 'left_side' || face === 'right_side') return { fw: d, fh: h };
  if (face === 'top' || face === 'bottom' || face === 'countertop') return { fw: w, fh: d };
  return { fw: w, fh: h };
}

function buildExtrudedShapeGeometry(shapeSpec, faceW, faceH, depthM) {
  const geom = buildCncShapeGeometry(shapeSpec);
  const pts = geom.points || [];
  if (pts.length < 3) return null;

  const shape = new THREE.Shape();
  pts.forEach((pt, idx) => {
    const lx = (pt.x - faceW / 2) * MM_TO_M;
    const ly = (faceH / 2 - pt.y) * MM_TO_M;
    if (idx === 0) shape.moveTo(lx, ly);
    else shape.lineTo(lx, ly);
  });
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, depthM),
    bevelEnabled: false,
    curveSegments: 16,
  });
  return extrude;
}

function getFaceTransform(face, W, carcassH, D, doorThicknessM = 0.018) {
  switch (face) {
    case 'door':
      return {
        position: [0, 0, D / 2 + doorThicknessM + 0.002],
        rotation: [0, 0, 0],
      };
    case 'back':
      return {
        position: [0, 0, -D / 2 - 0.001],
        rotation: [0, Math.PI, 0],
      };
    case 'left_side':
      return {
        position: [-W / 2 - 0.001, 0, 0],
        rotation: [0, -Math.PI / 2, 0],
      };
    case 'right_side':
      return {
        position: [W / 2 + 0.001, 0, 0],
        rotation: [0, Math.PI / 2, 0],
      };
    case 'top':
      return {
        position: [0, carcassH / 2 + 0.001, 0],
        rotation: [-Math.PI / 2, 0, 0],
      };
    case 'countertop':
      return {
        position: [0, carcassH / 2 + 0.033, 0],
        rotation: [-Math.PI / 2, 0, 0],
      };
    case 'bottom':
      return {
        position: [0, -carcassH / 2 - 0.001, 0],
        rotation: [Math.PI / 2, 0, 0],
      };
    default:
      return {
        position: [0, 0, D / 2 + doorThicknessM + 0.002],
        rotation: [0, 0, 0],
      };
  }
}

function SingleCncShapeMesh({ shape, unit, carcassH, doorThicknessM, isDraft = false }) {
  const face = shape?.targetFace || 'door';
  const W = Math.max(0.15, (Number(unit?.width) || 600) * MM_TO_M);
  const D = Math.max(0.15, (Number(unit?.depth) || 560) * MM_TO_M);
  const { fw, fh } = getFaceDimensionsMm(unit, face);
  const isPositive = shape?.operation === 'positive';
  const depthM = isPositive
    ? Math.max(0.003, (Number(shape?.depthMm) || 16) * MM_TO_M)
    : 0.003;

  const geometry = useMemo(
    () => buildExtrudedShapeGeometry(shape, fw, fh, depthM),
    [shape, fw, fh, depthM],
  );

  useEffect(() => () => {
    geometry?.dispose?.();
  }, [geometry]);

  if (!geometry) return null;

  const tf = getFaceTransform(face, W, carcassH, D, doorThicknessM);
  const color = isDraft
    ? (isPositive ? '#34d399' : '#f59e0b')
    : (isPositive ? '#10b981' : '#dc2626');

  return (
    <group position={tf.position} rotation={tf.rotation}>
      <mesh geometry={geometry} castShadow={isPositive} receiveShadow>
        <meshStandardMaterial
          color={color}
          roughness={isPositive ? 0.35 : 0.65}
          metalness={isPositive ? 0.08 : 0.15}
          transparent={isDraft}
          opacity={isDraft ? 0.68 : 1}
        />
      </mesh>
    </group>
  );
}

/**
 * Renders committed CNC positive/negative geometric shapes (and optional live draft shape)
 * directly on any of the unit's 6 faces or countertop in Three.js.
 */
export function UnitCncShapes3D({
  unit,
  draftShape = null,
  carcassCenterY = null,
  carcassHeightM = null,
  doorThicknessM = 0.018,
}) {
  const shapes = Array.isArray(unit?.cncShapes) ? unit.cncShapes : [];
  if (shapes.length === 0 && !draftShape) return null;

  const H = Math.max(0.2, (Number(unit?.height) || 850) * MM_TO_M);
  const plinthM = unit?.category === 'wall' ? 0 : Math.max(0, Number(unit?.plinthHeightMm ?? unit?.plinthHeight ?? 100) * MM_TO_M);
  const carcassH = carcassHeightM ?? Math.max(0.15, H - plinthM);
  const centerY = carcassCenterY ?? (plinthM + carcassH / 2);

  return (
    <group position={[0, centerY, 0]}>
      {shapes.map((sh) => (
        <SingleCncShapeMesh
          key={sh.id}
          shape={sh}
          unit={unit}
          carcassH={carcassH}
          doorThicknessM={doorThicknessM}
          isDraft={false}
        />
      ))}
      {draftShape && (
        <SingleCncShapeMesh
          key="draft_cnc_shape"
          shape={draftShape}
          unit={unit}
          carcassH={carcassH}
          doorThicknessM={doorThicknessM}
          isDraft
        />
      )}
    </group>
  );
}
