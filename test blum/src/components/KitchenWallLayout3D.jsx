import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { PbrMaterial } from './PbrMaterial';
import { SinkUnit3D, ComboUnit3D } from './SpecializedUnits3D';
import { TallOvenUnit3D } from './TallOvenUnit3D';
import { WallLiftDoors3D } from './WallLiftDoors3D';
import { CabinetBaseExtras } from './CabinetBaseExtras';
import {
  CoffeeBarUnit3D,
  FridgeBoxUnit3D,
  HoodUnit3D,
  IslandUnit3D,
  WallDrainerUnit3D,
  WallTwoTier3D,
  WallCurvedCorner3D,
  BaseGolaUnit3D,
  WallAluGlass3D,
} from './ZoneUnit3D';
import { CurvedIsland3D } from './CurvedIsland3D';
import { FurnitureUnitDispatcher3D } from './FurnitureUnits3D';
import { UnitCncShapes3D } from './UnitCncShapes3D';
import {
  ClassicChandelier3D,
  ClassicCrownCornice3D,
  ClassicGasHob3D,
  ClassicPilaster3D,
  ClassicRaisedPanel3D,
} from './ClassicJoinery3D';
import { isFurnitureUnitType } from '../utils/unitPresets';
import { resolveHex } from '../utils/materialsConfig';
import { useDoorStore } from '../store/useDoorStore';
import { THEMES } from '../utils/theme';
import { computeKitchenLayout } from '../utils/kitchenLayoutEngine';
import {
  MM_TO_M,
  WALL_BACK_INNER_Y_MM,
  WALL_THICKNESS_MM,
  COUNTERTOP_FRONT_OVERHANG_MM,
  planToScene,
  wallMountBottomMm,
  freeWallPolygon,
  extrudeRectMeters,
} from '../utils/roomGeometry';
import {
  createStudioGlFactory,
  roomUtilityScenePos,
  wallOffsetToLocalX,
} from '../utils/renderer3dFactory';
import { arcThrough, curveSegments } from '../utils/cadKernel';
import { CAD_LAYERS } from '../utils/cadDraftingEngine';
import { isLayerVisible, isLayerLocked } from '../utils/studioLayers';
import { hasAnyCornerCurve } from '../utils/cornerCurveEngine';
import { Box, BoxSelect, Eye, Ruler, Grid2X2, PanelTop, PanelLeft, PanelRight } from 'lucide-react';

const CAD_FLOOR_OUTLINE_Y = 0.002;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

function rectToSceneBox(rect, bottomMm = 0, heightMm = 2800) {
  if (!rect) return null;
  const box = extrudeRectMeters(rect, bottomMm, heightMm);
  if (!box) return null;
  return {
    cx: box.cx,
    cy: box.cy,
    cz: box.cz,
    sx: Math.max(0.001, box.sx),
    sy: Math.max(0.001, box.sy),
    sz: Math.max(0.001, box.sz),
  };
}

function CadFloorLine({ points, color }) {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    if (Array.isArray(points) && points.length >= 2) {
      const positions = new Float32Array(points.length * 3);
      for (let i = 0; i < points.length; i++) {
        positions[i * 3] = points[i][0];
        positions[i * 3 + 1] = points[i][1];
        positions[i * 3 + 2] = points[i][2];
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    }
    return geo;
  }, [points]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  if (!Array.isArray(points) || points.length < 2) return null;
  return (
    <line geometry={geometry}>
      <lineBasicMaterial color={color} />
    </line>
  );
}

function CadExtrudedPolygon({ points, thicknessMm = 18, color }) {
  const geometry = useMemo(() => {
    if (!Array.isArray(points) || points.length < 3) return null;
    const shape = new THREE.Shape();
    points.forEach((pt, idx) => {
      const p = planToScene(pt.x, pt.y);
      if (idx === 0) shape.moveTo(p.x, -p.z);
      else shape.lineTo(p.x, -p.z);
    });
    shape.closePath();
    const depthM = Math.max(4, Number(thicknessMm) || 18) * MM_TO_M;
    return new THREE.ExtrudeGeometry(shape, { depth: depthM, bevelEnabled: false });
  }, [points, thicknessMm]);

  useEffect(() => () => geometry?.dispose?.(), [geometry]);

  if (!geometry) return null;
  return (
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]}>
      <meshStandardMaterial color={color} transparent opacity={0.45} roughness={0.65} />
    </mesh>
  );
}

function buildCadOutlinePoints(ent) {
  const toPt3 = (xMm, yMm) => {
    const p = planToScene(xMm, yMm);
    return [p.x, CAD_FLOOR_OUTLINE_Y, p.z];
  };

  if (ent.type === 'line') {
    const len = Math.hypot((ent.x2 || 0) - (ent.x1 || 0), (ent.y2 || 0) - (ent.y1 || 0));
    if (len < 0.5) return null;
    return [toPt3(ent.x1, ent.y1), toPt3(ent.x2, ent.y2)];
  }

  if (ent.type === 'rect') {
    if (Math.abs(ent.width || 0) < 0.5 || Math.abs(ent.height || 0) < 0.5) return null;
    return [
      toPt3(ent.x, ent.y),
      toPt3(ent.x + ent.width, ent.y),
      toPt3(ent.x + ent.width, ent.y + ent.height),
      toPt3(ent.x, ent.y + ent.height),
      toPt3(ent.x, ent.y),
    ];
  }

  if (ent.type === 'polyline' && Array.isArray(ent.points) && ent.points.length >= 2) {
    const pts = ent.points.map((p) => toPt3(p.x, p.y));
    if (ent.closed && ent.points.length >= 3) {
      pts.push(pts[0]);
    }
    return pts;
  }

  if (ent.type === 'circle' && Number.isFinite(ent.r) && ent.r > 0) {
    const segs = Math.max(32, Math.min(128, Number(curveSegments(ent.r, Math.PI * 2, 0.5)) || 48));
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = (2 * Math.PI * i) / segs;
      pts.push(toPt3(ent.cx + ent.r * Math.cos(a), ent.cy + ent.r * Math.sin(a)));
    }
    return pts;
  }

  if (ent.type === 'arc') {
    const arc = arcThrough(
      { x: ent.x1, y: ent.y1 },
      { x: ent.mx, y: ent.my },
      { x: ent.x2, y: ent.y2 },
    );
    if (!arc) {
      return [toPt3(ent.x1, ent.y1), toPt3(ent.x2, ent.y2)];
    }
    const segs = Math.max(12, Math.min(128, Number(curveSegments(arc.r, Math.abs(arc.sweep), 0.5)) || 32));
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = arc.start + (arc.sweep * i) / segs;
      pts.push(toPt3(arc.cx + arc.r * Math.cos(a), arc.cy + arc.r * Math.sin(a)));
    }
    return pts;
  }

  return null;
}

function CadEntities3D({
  cadEntities = [],
  roomCeilingM,
  wallHex,
  isLight,
  showWalls = true,
  showFreeDrafting = true,
}) {
  if (!Array.isArray(cadEntities) || cadEntities.length === 0) return null;
  const fallbackOutlineHex = isLight ? '#0284c7' : '#38bdf8';

  return (
    <group>
      {cadEntities.map((ent, idx) => {
        if (!ent) return null;

        if (ent.type === 'wall') {
          if (!showWalls && !showFreeDrafting) return null;
          const poly = freeWallPolygon(ent);
          if (!Array.isArray(poly) || poly.length < 4) return null;
          const cx = (poly[0].x + poly[1].x + poly[2].x + poly[3].x) / 4;
          const cy = (poly[0].y + poly[1].y + poly[2].y + poly[3].y) / 4;
          const dx = poly[1].x - poly[0].x;
          const dy = poly[1].y - poly[0].y;
          const lenMm = Math.hypot(dx, dy);
          if (lenMm < 1) return null;
          const polyThkMm = Math.hypot(poly[2].x - poly[1].x, poly[2].y - poly[1].y);
          const thkMm = polyThkMm > 0 ? polyThkMm : Number(ent.thicknessMm) || WALL_THICKNESS_MM;
          const hM = ent.heightMm > 0 ? Math.min(roomCeilingM, ent.heightMm * MM_TO_M) : roomCeilingM;
          const pos = planToScene(cx, cy);
          const rotY = -Math.atan2(dy, dx);
          const jx = (poly[0].x + poly[3].x) / 2;
          const jy = (poly[0].y + poly[3].y) / 2;
          const jPos = planToScene(jx, jy);
          return (
            <group key={`cad_wall_${ent.id || idx}`}>
              <mesh
                position={[pos.x, hM / 2, pos.z]}
                rotation={[0, rotY, 0]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[lenMm * MM_TO_M, hM, thkMm * MM_TO_M]} />
                <meshStandardMaterial color={wallHex} roughness={0.85} />
              </mesh>
              {ent.isMultiWallChain && (
                <mesh position={[jPos.x, hM / 2, jPos.z]} castShadow receiveShadow>
                  <cylinderGeometry args={[(thkMm * MM_TO_M) / 2, (thkMm * MM_TO_M) / 2, hM, 12]} />
                  <meshStandardMaterial color={wallHex} roughness={0.85} />
                </mesh>
              )}
            </group>
          );
        }

        if (!showFreeDrafting) return null;

        if (ent.type === 'dim' || ent.layer === 'dims' || ent.layer === 'walls') {
          return null;
        }

        const pts = buildCadOutlinePoints(ent);
        if (!pts || pts.length < 2) return null;
        const isDrill35 = ent.type === 'circle' && ent.layer === 'DRILL_35';
        const layerHex = CAD_LAYERS[ent.layer]?.color || fallbackOutlineHex;
        const color = isDrill35
          ? CAD_LAYERS.DRILL_35.color
          : typeof ent.color === 'string' && ent.color.startsWith('#')
            ? ent.color
            : layerHex;

        if (ent.type === 'rect') {
          const normRect = {
            x: ent.width >= 0 ? ent.x : ent.x + ent.width,
            y: ent.height >= 0 ? ent.y : ent.y + ent.height,
            width: Math.abs(ent.width),
            height: Math.abs(ent.height),
          };
          const panelThicknessMm = Math.max(4, Number(ent.thicknessMm) || 18);
          const panelBox = rectToSceneBox(normRect, 0, panelThicknessMm);
          return (
            <group key={`cad_rect_${ent.id || idx}`}>
              <CadFloorLine points={pts} color={color} />
              {panelBox && (
                <mesh position={[panelBox.cx, panelBox.cy, panelBox.cz]}>
                  <boxGeometry args={[panelBox.sx, panelBox.sy, panelBox.sz]} />
                  <meshStandardMaterial color={color} transparent opacity={0.45} roughness={0.65} />
                </mesh>
              )}
            </group>
          );
        }

        if (ent.type === 'polyline' && ent.closed && Array.isArray(ent.points) && ent.points.length >= 3) {
          return (
            <group key={`cad_poly_${ent.id || idx}`}>
              <CadFloorLine points={pts} color={color} />
              <CadExtrudedPolygon
                points={ent.points}
                thicknessMm={ent.thicknessMm || 18}
                color={color}
              />
            </group>
          );
        }

        if (isDrill35 && Number.isFinite(ent.r) && ent.r > 0) {
          const drillCenter = planToScene(ent.cx, ent.cy);
          const drillR = Math.max(0.005, ent.r * MM_TO_M);
          return (
            <group key={`cad_drill_${ent.id || idx}`}>
              <CadFloorLine points={pts} color={color} />
              <mesh position={[drillCenter.x, 0.003, drillCenter.z]}>
                <cylinderGeometry args={[drillR, drillR, 0.004, 24]} />
                <meshStandardMaterial color={color} transparent opacity={0.55} roughness={0.4} />
              </mesh>
            </group>
          );
        }

        return <CadFloorLine key={`cad_outline_${ent.id || idx}`} points={pts} color={color} />;
      })}
    </group>
  );
}

function PipeShutoffValve3D({ position = [0, 0, 0], radius = 0.015 }) {
  const stemLen = Math.max(0.028, radius + 0.018);
  return (
    <group position={position}>
      {/* بدنه برنجی شیر */}
      <mesh>
        <cylinderGeometry args={[radius * 1.45, radius * 1.45, 0.044, 14]} />
        <meshStandardMaterial color="#b45309" metalness={0.75} roughness={0.3} />
      </mesh>
      {/* محور شیر به سمت کاربر */}
      <mesh position={[0, 0, stemLen / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.007, 0.007, stemLen, 10]} />
        <meshStandardMaterial color="#d97706" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* اهرم T قرمز شیر قطع‌کن */}
      <mesh position={[0, 0, stemLen + 0.006]}>
        <boxGeometry args={[0.068, 0.014, 0.014]} />
        <meshStandardMaterial color="#dc2626" roughness={0.4} metalness={0.15} />
      </mesh>
    </group>
  );
}

function findDrawnPathValvePosition(segmentPairs, targetLocalY, isFloor) {
  if (!segmentPairs.length) return [0, 0, 0];
  if (isFloor) {
    const first = segmentPairs[0];
    return [first.mid.x, first.mid.y, first.mid.z];
  }
  let bestPt = null;
  let bestDist = Infinity;
  for (const seg of segmentPairs) {
    const dy = seg.pB.y - seg.pA.y;
    const t = Math.abs(dy) > 1e-5 ? Math.max(0, Math.min(1, (targetLocalY - seg.pA.y) / dy)) : 0.5;
    const candidate = seg.pA.clone().lerp(seg.pB, t);
    const dist = Math.abs(candidate.y - targetLocalY);
    if (dist < bestDist) {
      bestDist = dist;
      bestPt = candidate;
    }
  }
  return bestPt ? [bestPt.x, bestPt.y, bestPt.z] : [0, 0, 0];
}

function RoomUtilities3D({ utilities = [], layout, visible = true }) {
  if (!visible || !Array.isArray(utilities) || utilities.length === 0) return null;

  return (
    <group>
      {utilities.map((ut, idx) => {
        const pos = roomUtilityScenePos(ut, layout);
        if (!pos) return null;
        const kind = ut.kind || 'water_pipe';
        const key = `room_ut_${ut.id || idx}`;
        const pipeColor =
          kind === 'gas_pipe'
            ? '#eab308'
            : ut.subKind === 'hot_water'
              ? '#ef4444'
              : kind === 'drain'
                ? '#475569'
                : '#0ea5e9';
        const wallFaceLocalZ = pos.side === 'floor' ? 0 : (pos.wallFaceLocalZ ?? -0.025);
        const boxLocalZ = pos.side === 'floor' ? 0 : wallFaceLocalZ + pos.depthM / 2;
        const boxWidthM = pos.widthM ?? pos.sizeM;
        const radius = Math.max(0.006, pos.sizeM / 2);
        const centerFromWallM = Math.max(radius, pos.depthM - radius);
        const pipeLocalZ = pos.side === 'floor' ? 0 : wallFaceLocalZ + centerFromWallM;
        const clearRadius = pos.clearanceMm > 0 ? radius + pos.clearanceMm * MM_TO_M : 0;
        const isDrawnPath =
          (pos.runMode === 'drawn_path' || pos.runMode === 'drawn_path_3d') &&
          ((Array.isArray(pos.segments3d) && pos.segments3d.length > 0) ||
            (Array.isArray(pos.segments) && pos.segments.length > 0));
        const isVerticalSpan = pos.runMode === 'vertical_full' || pos.runMode === 'vertical_segment';
        const isHorizontalSpan =
          pos.runMode === 'horizontal_full' || pos.runMode === 'horizontal_segment';

        if (isDrawnPath && (pos.runMode === 'drawn_path_3d' || pos.has3dDepthVariation) && Array.isArray(pos.segments3d) && pos.segments3d.length > 0) {
          // True 3D multi-segment pipe path (X, Y, Z + arbitrary depth protrusion from wall + L/U/any angles)
          const segs3 = pos.segments3d
            .map((seg, sIdx) => {
              const pA = new THREE.Vector3(seg.p1.sx, seg.p1.sy, seg.p1.sz);
              const pB = new THREE.Vector3(seg.p2.sx, seg.p2.sy, seg.p2.sz);
              const dir = pB.clone().sub(pA);
              const len = dir.length();
              if (len <= 1e-4) return null;
              const mid = pA.clone().add(pB).multiplyScalar(0.5);
              const quat = new THREE.Quaternion().setFromUnitVectors(UP_AXIS, dir.normalize());
              return { sIdx, pA, pB, mid, len, quat };
            })
            .filter(Boolean);
          const verts3 = (pos.points3d || []).map((pt) => new THREE.Vector3(pt.sx, pt.sy, pt.sz));
          return (
            <group key={key}>
              {segs3.map(({ sIdx, mid, len, quat }) => (
                <group key={`${key}_seg3d_${sIdx}`}>
                  <mesh position={[mid.x, mid.y, mid.z]} quaternion={quat}>
                    <cylinderGeometry args={[radius, radius, len, 16]} />
                    <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
                  </mesh>
                  {clearRadius > radius && (
                    <mesh position={[mid.x, mid.y, mid.z]} quaternion={quat}>
                      <cylinderGeometry args={[clearRadius, clearRadius, len, 16]} />
                      <meshStandardMaterial color={pipeColor} transparent opacity={0.14} depthWrite={false} roughness={0.6} />
                    </mesh>
                  )}
                </group>
              ))}
              {verts3.map((v, vIdx) => (
                <mesh key={`${key}_elbow3d_${vIdx}`} position={[v.x, v.y, v.z]}>
                  <sphereGeometry args={[radius * 1.2, 12, 12]} />
                  <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
                </mesh>
              ))}
              {pos.hasValve && verts3.length > 0 && (
                <PipeShutoffValve3D position={[verts3[0].x, verts3[0].y, verts3[0].z]} radius={radius} />
              )}
            </group>
          );
        }

        if (isDrawnPath) {
          const isFloor = pos.side === 'floor';
          const toLocalVec = (px, py) => {
            if (isFloor) {
              const p3 = planToScene(px, py);
              return new THREE.Vector3(p3.x - pos.x, 0, p3.z - pos.z);
            }
            return new THREE.Vector3(
              wallOffsetToLocalX(pos.side, px, pos.centerOffsetMm),
              py * MM_TO_M - pos.y,
              pipeLocalZ,
            );
          };

          const segmentPairs = [];
          pos.segments.forEach((seg, sIdx) => {
            const pA = toLocalVec(seg.x1, seg.y1);
            const pB = toLocalVec(seg.x2, seg.y2);
            const dir = pB.clone().sub(pA);
            const len = dir.length();
            if (len <= 1e-4) return;
            const mid = pA.clone().add(pB).multiplyScalar(0.5);
            const quat = new THREE.Quaternion().setFromUnitVectors(UP_AXIS, dir.normalize());
            segmentPairs.push({ sIdx, pA, pB, mid, len, quat });
          });

          if (segmentPairs.length === 0) return null;

          const vertices = (Array.isArray(pos.pathPoints) ? pos.pathPoints : []).map((pt) =>
            isFloor ? toLocalVec(pt.planX, pt.planY) : toLocalVec(pt.offsetMm, pt.elevationMm),
          );
          const stemLen = Math.max(0.01, centerFromWallM);
          const valvePos = pos.hasValve
            ? findDrawnPathValvePosition(segmentPairs, pos.valveElevationMm * MM_TO_M - pos.y, isFloor)
            : null;

          return (
            <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
              {segmentPairs.map(({ sIdx, mid, len, quat }) => (
                <group key={`${key}_seg_${sIdx}`}>
                  <mesh position={[mid.x, mid.y, mid.z]} quaternion={quat}>
                    <cylinderGeometry args={[radius, radius, len, 16]} />
                    <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
                  </mesh>
                  {clearRadius > radius && (
                    <mesh position={[mid.x, mid.y, mid.z]} quaternion={quat}>
                      <cylinderGeometry args={[clearRadius, clearRadius, len, 16]} />
                      <meshStandardMaterial
                        color={pipeColor}
                        transparent
                        opacity={0.14}
                        depthWrite={false}
                        roughness={0.6}
                      />
                    </mesh>
                  )}
                  {!isFloor && len >= 0.25 && (
                    <group>
                      <mesh position={[mid.x, mid.y, mid.z]} quaternion={quat}>
                        <cylinderGeometry args={[radius * 1.35, radius * 1.35, 0.022, 14]} />
                        <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.35} />
                      </mesh>
                      <mesh position={[mid.x, mid.y, wallFaceLocalZ + stemLen / 2]}>
                        <boxGeometry args={[0.02, 0.02, stemLen]} />
                        <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
                      </mesh>
                    </group>
                  )}
                </group>
              ))}
              {vertices.map((v, vIdx) => (
                <mesh key={`${key}_elbow_${vIdx}`} position={[v.x, v.y, v.z]}>
                  <sphereGeometry args={[radius * 1.18, 12, 12]} />
                  <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
                </mesh>
              ))}
              {valvePos && <PipeShutoffValve3D position={valvePos} radius={radius} />}
            </group>
          );
        }

        if (isVerticalSpan) {
          const halfH = pos.heightM / 2;
          const bracketCount = pos.heightM >= 1.6 ? 3 : 2;
          const bracketOffsets = Array.from({ length: bracketCount }, (_, bi) =>
            bracketCount === 1
              ? 0
              : -halfH + 0.18 + ((pos.heightM - 0.36) * bi) / Math.max(1, bracketCount - 1),
          );
          const rawValveLocalY = pos.valveElevationMm * MM_TO_M - pos.y;
          const valveLocalY = Math.max(-halfH + 0.04, Math.min(halfH - 0.04, rawValveLocalY));
          const stemLen = Math.max(0.01, centerFromWallM);
          return (
            <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
              <mesh position={[0, 0, pipeLocalZ]}>
                <cylinderGeometry args={[radius, radius, pos.heightM, 16]} />
                <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
              </mesh>
              {clearRadius > radius && (
                <mesh position={[0, 0, pipeLocalZ]}>
                  <cylinderGeometry args={[clearRadius, clearRadius, pos.heightM, 16]} />
                  <meshStandardMaterial
                    color={pipeColor}
                    transparent
                    opacity={0.14}
                    depthWrite={false}
                    roughness={0.6}
                  />
                </mesh>
              )}
              {pos.side !== 'floor' &&
                bracketOffsets.map((by, bi) => (
                  <group key={`${key}_br_${bi}`} position={[0, by, 0]}>
                    <mesh position={[0, 0, pipeLocalZ]}>
                      <cylinderGeometry args={[radius * 1.35, radius * 1.35, 0.022, 14]} />
                      <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.35} />
                    </mesh>
                    <mesh position={[0, 0, wallFaceLocalZ + stemLen / 2]}>
                      <boxGeometry args={[0.018, 0.022, stemLen]} />
                      <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
                    </mesh>
                  </group>
                ))}
              {pos.hasValve && (
                <PipeShutoffValve3D position={[0, valveLocalY, pipeLocalZ]} radius={radius} />
              )}
            </group>
          );
        }

        if (isHorizontalSpan) {
          const runLenM = Math.max(pos.sizeM, pos.runLengthM || pos.sizeM);
          const halfRun = runLenM / 2;
          const bracketCount = runLenM >= 1.5 ? 3 : 2;
          const bracketOffsets = Array.from({ length: bracketCount }, (_, bi) =>
            runLenM <= 0.25
              ? 0
              : -halfRun + 0.12 + ((runLenM - 0.24) * bi) / Math.max(1, bracketCount - 1),
          );
          const stemLen = Math.max(0.01, centerFromWallM);
          return (
            <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
              <mesh position={[0, 0, pipeLocalZ]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[radius, radius, runLenM, 16]} />
                <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
              </mesh>
              {clearRadius > radius && (
                <mesh position={[0, 0, pipeLocalZ]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[clearRadius, clearRadius, runLenM, 16]} />
                  <meshStandardMaterial
                    color={pipeColor}
                    transparent
                    opacity={0.14}
                    depthWrite={false}
                    roughness={0.6}
                  />
                </mesh>
              )}
              {pos.side !== 'floor' &&
                bracketOffsets.map((bx, bi) => (
                  <group key={`${key}_hbr_${bi}`} position={[bx, 0, 0]}>
                    <mesh position={[0, 0, pipeLocalZ]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[radius * 1.35, radius * 1.35, 0.022, 14]} />
                      <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.35} />
                    </mesh>
                    <mesh position={[0, 0, wallFaceLocalZ + stemLen / 2]}>
                      <boxGeometry args={[0.022, 0.018, stemLen]} />
                      <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
                    </mesh>
                  </group>
                ))}
              {pos.hasValve && <PipeShutoffValve3D position={[0, 0, pipeLocalZ]} radius={radius} />}
            </group>
          );
        }

        if (kind === 'outlet') {
          const isFloorConduit = pos.side === 'floor' || Boolean(ut.isIslandUtility);
          const riserHeight = Math.max(0.05, pos.y);
          return (
            <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
              {isFloorConduit && (
                <mesh position={[0, -riserHeight / 2, boxLocalZ]}>
                  <cylinderGeometry args={[0.012, 0.014, riserHeight, 12]} />
                  <meshStandardMaterial color="#64748b" metalness={0.55} roughness={0.4} />
                </mesh>
              )}
              <mesh position={[0, 0, boxLocalZ]}>
                <boxGeometry args={[boxWidthM, pos.heightM, pos.depthM]} />
                <meshStandardMaterial color="#f8fafc" metalness={0.2} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, boxLocalZ + pos.depthM / 2 + 0.002]}>
                <boxGeometry args={[boxWidthM * 0.55, pos.heightM * 0.55, 0.004]} />
                <meshStandardMaterial color="#334155" roughness={0.5} />
              </mesh>
            </group>
          );
        }

        if (kind === 'hood_vent' || kind === 'hood') {
          const ductRadius = Math.max(0.03, Math.min(boxWidthM, pos.heightM) / 2);
          return (
            <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
              <mesh position={[0, 0, boxLocalZ]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[ductRadius, ductRadius, pos.depthM, 18]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.75} roughness={0.28} />
              </mesh>
              <mesh position={[0, 0, wallFaceLocalZ + 0.008]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[ductRadius * 1.18, ductRadius * 1.18, 0.016, 18]} />
                <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.35} />
              </mesh>
            </group>
          );
        }

        if (kind === 'package') {
          const clearanceM = Math.max(0, (pos.clearanceMm || 0) * MM_TO_M);
          const envLocalZ = pos.side === 'floor' ? 0 : wallFaceLocalZ + (pos.depthM + clearanceM) / 2;
          const flueH = 0.1;
          const flueZ = boxLocalZ - pos.depthM * 0.12;
          const panelH = Math.min(0.11, pos.heightM * 0.16);
          const screenH = Math.min(0.045, pos.heightM * 0.07);
          const stubH = 0.22;
          const stubOffsets = [
            { x: -boxWidthM * 0.3, color: '#0ea5e9' },
            { x: -boxWidthM * 0.1, color: '#ef4444' },
            { x: boxWidthM * 0.1, color: '#eab308' },
            { x: boxWidthM * 0.3, color: '#64748b' },
          ];
          return (
            <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
              {/* بدنه پکیج لب‌به‌لب دیوار */}
              <mesh position={[0, 0, boxLocalZ]} castShadow receiveShadow>
                <boxGeometry args={[boxWidthM, pos.heightM, pos.depthM]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.45} metalness={0.1} />
              </mesh>
              {/* پنل کنترل دیجیتال و نمایشگر */}
              <mesh position={[0, -pos.heightM * 0.24, boxLocalZ + pos.depthM / 2 + 0.004]}>
                <boxGeometry args={[boxWidthM * 0.52, panelH, 0.008]} />
                <meshStandardMaterial color="#1e293b" roughness={0.35} />
              </mesh>
              <mesh position={[0, -pos.heightM * 0.24, boxLocalZ + pos.depthM / 2 + 0.009]}>
                <boxGeometry args={[boxWidthM * 0.22, screenH, 0.003]} />
                <meshStandardMaterial color="#38bdf8" roughness={0.25} metalness={0.1} />
              </mesh>
              {/* دودکش دوجداره بالای پکیج */}
              <mesh position={[0, pos.heightM / 2 + flueH / 2, flueZ]}>
                <cylinderGeometry args={[0.05, 0.05, flueH, 16]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.3} />
              </mesh>
              <mesh position={[0, pos.heightM / 2 + flueH / 2, flueZ]}>
                <cylinderGeometry args={[0.032, 0.032, flueH + 0.004, 14]} />
                <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
              </mesh>
              {/* ۴ انشعاب زیر پکیج (آب سرد، آب گرم، گاز، برگشت) */}
              {stubOffsets.map((stub, sIdx) => (
                <mesh
                  key={`${key}_stub_${sIdx}`}
                  position={[stub.x, -pos.heightM / 2 - stubH / 2, boxLocalZ]}
                >
                  <cylinderGeometry args={[0.012, 0.012, stubH, 12]} />
                  <meshStandardMaterial color={stub.color} metalness={0.6} roughness={0.3} />
                </mesh>
              ))}
              {/* حریم ایمنی اطراف پکیج */}
              {clearanceM > 0 && (
                <mesh position={[0, 0, envLocalZ]}>
                  <boxGeometry
                    args={[boxWidthM + clearanceM * 2, pos.heightM + clearanceM * 2, pos.depthM + clearanceM]}
                  />
                  <meshStandardMaterial
                    color="#334155"
                    transparent
                    opacity={0.1}
                    depthWrite={false}
                    roughness={0.6}
                  />
                </mesh>
              )}
            </group>
          );
        }

        if (kind === 'drain') {
          const drainRadius = Math.max(0.014, pos.sizeM / 2);
          return (
            <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
              <mesh position={[0, 0, pipeLocalZ]}>
                <cylinderGeometry args={[drainRadius, drainRadius, pos.heightM, 14]} />
                <meshStandardMaterial color={pipeColor} metalness={0.15} roughness={0.55} />
              </mesh>
              {clearRadius > drainRadius && (
                <mesh position={[0, 0, pipeLocalZ]}>
                  <cylinderGeometry args={[clearRadius, clearRadius, pos.heightM, 14]} />
                  <meshStandardMaterial
                    color={pipeColor}
                    transparent
                    opacity={0.14}
                    depthWrite={false}
                    roughness={0.6}
                  />
                </mesh>
              )}
            </group>
          );
        }

        return (
          <group key={key} position={[pos.x, pos.y, pos.z]} rotation={[0, pos.rotY, 0]}>
            <mesh position={[0, 0, pipeLocalZ]}>
              <cylinderGeometry args={[radius, radius, pos.heightM, 14]} />
              <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
            </mesh>
            {clearRadius > radius && (
              <mesh position={[0, 0, pipeLocalZ]}>
                <cylinderGeometry args={[clearRadius, clearRadius, pos.heightM, 14]} />
                <meshStandardMaterial
                  color={pipeColor}
                  transparent
                  opacity={0.14}
                  depthWrite={false}
                  roughness={0.6}
                />
              </mesh>
            )}
            <mesh position={[0, pos.heightM / 2 - 0.03, pipeLocalZ]}>
              <cylinderGeometry args={[radius * 1.45, radius * 1.45, 0.025, 14]} />
              <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.35} />
            </mesh>
            {pos.hasValve && <PipeShutoffValve3D position={[0, 0, pipeLocalZ]} radius={radius} />}
          </group>
        );
      })}
    </group>
  );
}

function UtilityPolicyOverlays3D({ floorPlacements = [], wallPlacements = [], layout }) {
  const backSpanMm = layout?.backSpanMm || 4200;
  const halfBack = backSpanMm / 2;
  const allPlaced = [...floorPlacements, ...wallPlacements];

  const items = [];
  allPlaced.forEach((u, idx) => {
    const side = u.wallSide || 'back';
    if (u.utilitySeamFiller && Number(u.utilitySeamFiller.widthMm) > 0) {
      const filler = u.utilitySeamFiller;
      const fwMm = Math.max(10, Number(filler.widthMm) || 50);
      const uH = u.height || (u.category === 'wall' ? 720 : 850);
      const uD = u.depthMm || u.depth || (u.category === 'wall' ? 340 : 560);
      const uBottomMm = u.category === 'wall' ? wallMountBottomMm(u, layout.room) : 0;
      const runCenterMm = u.startMm - fwMm / 2;
      const depthPosMm = Math.max(10, uD - 9);
      let posXZ = planToScene(runCenterMm, WALL_BACK_INNER_Y_MM + depthPosMm);
      let rotY = 0;
      if (side === 'left') {
        posXZ = planToScene(-halfBack + depthPosMm, WALL_BACK_INNER_Y_MM + runCenterMm);
        rotY = Math.PI / 2;
      } else if (side === 'right') {
        posXZ = planToScene(halfBack - depthPosMm, WALL_BACK_INNER_Y_MM + runCenterMm);
        rotY = -Math.PI / 2;
      }
      const fillerHex = u.doorColorHex || resolveHex(u.doorMaterialId, '#c88d55');
      items.push(
        <group
          key={`seam_filler_${u.id || idx}`}
          position={[posXZ.x, (uBottomMm + uH / 2) * MM_TO_M, posXZ.z]}
          rotation={[0, rotY, 0]}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[fwMm * MM_TO_M, uH * MM_TO_M, 0.018]} />
            <meshStandardMaterial color={fillerHex} roughness={0.55} />
          </mesh>
          {filler.hasAccessPanel && (
            <mesh position={[0, 0, 0.011]}>
              <boxGeometry args={[Math.max(0.02, fwMm * MM_TO_M - 0.012), Math.min(0.28, uH * MM_TO_M * 0.4), 0.004]} />
              <meshStandardMaterial color="#f59e0b" metalness={0.35} roughness={0.45} />
            </mesh>
          )}
        </group>,
      );
    }

    if (u.category !== 'wall' && u.countertopPipeNotch) {
      const notch = u.countertopPipeNotch;
      const nSide = notch.wallSide || side;
      if (layout?.wallGeometry && !layout.wallGeometry[nSide]) return;
      const nwM = Math.max(0.02, (Number(notch.widthMm) || 75) * MM_TO_M);
      const ndM = Math.max(0.02, (Number(notch.depthMm) || 70) * MM_TO_M);
      const offsetMm = Number(notch.offsetMm) || 0;
      const ctTopY = (u.height || 850) * MM_TO_M + 0.032;
      const rim = 0.008;
      let posXZ = planToScene(-halfBack + offsetMm, WALL_BACK_INNER_Y_MM + (ndM / MM_TO_M) / 2);
      let rotY = 0;
      if (nSide === 'left') {
        posXZ = planToScene(-halfBack + (ndM / MM_TO_M) / 2, WALL_BACK_INNER_Y_MM + offsetMm);
        rotY = Math.PI / 2;
      } else if (nSide === 'right') {
        posXZ = planToScene(halfBack - (ndM / MM_TO_M) / 2, WALL_BACK_INNER_Y_MM + offsetMm);
        rotY = -Math.PI / 2;
      }
      items.push(
        <group
          key={`ct_notch_${u.id || idx}`}
          position={[posXZ.x, ctTopY + 0.002, posXZ.z]}
          rotation={[0, rotY, 0]}
        >
          {/* محل برش U روی صفحه کانترتاپ */}
          <mesh>
            <boxGeometry args={[nwM, 0.004, ndM]} />
            <meshStandardMaterial color="#0f172a" roughness={0.9} />
          </mesh>
          {/* طوقه U شکل لبه برش (چپ، راست، جلو) */}
          <mesh position={[-nwM / 2 - rim / 2, 0.003, 0]}>
            <boxGeometry args={[rim, 0.006, ndM + rim]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[nwM / 2 + rim / 2, 0.003, 0]}>
            <boxGeometry args={[rim, 0.006, ndM + rim]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.003, ndM / 2 + rim / 2]}>
            <boxGeometry args={[nwM + rim * 2, 0.006, rim]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>,
      );
    }
  });

  if (items.length === 0) return null;
  return <group>{items}</group>;
}

function CameraPresetController({ viewPreset, trigger, hasIsland, backRunSpan = 4.2, controlsRef }) {
  const { camera, invalidate } = useThree();

  useEffect(() => {
    const zOffset = hasIsland ? 0.55 : 0;
    const spanScale = Math.max(1, (backRunSpan || 4.2) / 4.2);
    const map = {
      iso: { pos: [0.45 * spanScale, 1.85, (hasIsland ? 4.9 : 3.9) * spanScale], target: [0, 1.05, zOffset] },
      top: { pos: [0, 6.2 * spanScale, 0.01], target: [0, 0, zOffset] },
      front: { pos: [0, 1.2, (hasIsland ? 5.3 : 4.2) * spanScale], target: [0, 1.05, zOffset] },
      left: { pos: [-4.6 * spanScale, 1.45, zOffset], target: [0, 0.95, zOffset] },
      right: { pos: [4.6 * spanScale, 1.45, zOffset], target: [0, 0.95, zOffset] },
    };
    const cfg = map[viewPreset] || map.iso;
    camera.position.set(...cfg.pos);
    if (controlsRef.current) {
      controlsRef.current.target.set(...cfg.target);
      controlsRef.current.update();
    }
    invalidate();
  }, [viewPreset, trigger, hasIsland, backRunSpan, camera, controlsRef, invalidate]);

  return null;
}

function DemandRenderTrigger({
  wallUnits,
  selectedUnitId,
  openAngle,
  hardwareScope,
  roomConfig,
  cadEntities,
  parallaxStage,
  parallaxLayers,
}) {
  const { invalidate } = useThree();
  useEffect(() => {
    invalidate();
  }, [
    wallUnits,
    selectedUnitId,
    openAngle,
    hardwareScope,
    roomConfig,
    cadEntities,
    parallaxStage,
    parallaxLayers,
    invalidate,
  ]);
  return null;
}

function SceneWireframeSync({ enabled }) {
  const { scene, invalidate } = useThree();

  useEffect(() => {
    const touched = [];
    scene.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.type === 'MeshStandardMaterial') {
        touched.push({ mat: obj.material, prev: obj.material.wireframe });
        obj.material.wireframe = Boolean(enabled);
        obj.material.needsUpdate = true;
      }
    });
    invalidate();
    return () => {
      touched.forEach(({ mat, prev }) => {
        mat.wireframe = prev;
        mat.needsUpdate = true;
      });
      invalidate();
    };
  }, [scene, enabled, invalidate]);

  return null;
}

function SceneXRaySync({ enabled, groupRef, depsKey }) {
  const { invalidate } = useThree();

  useEffect(() => {
    const root = groupRef?.current;
    if (!root || !enabled) {
      invalidate();
      return undefined;
    }
    const touched = new Map();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (!mat || touched.has(mat)) return;
        touched.set(mat, {
          transparent: mat.transparent,
          opacity: mat.opacity,
          depthWrite: mat.depthWrite,
        });
        mat.transparent = true;
        mat.opacity = 0.24;
        mat.depthWrite = false;
        mat.needsUpdate = true;
      });
    });
    invalidate();
    return () => {
      touched.forEach((prev, mat) => {
        mat.transparent = prev.transparent;
        mat.opacity = prev.opacity;
        mat.depthWrite = prev.depthWrite;
        mat.needsUpdate = true;
      });
      invalidate();
    };
  }, [enabled, groupRef, depsKey, invalidate]);

  return null;
}

export function KitchenWallLayout3D({
  wallUnits = [],
  selectedUnitId,
  onSelectUnit,
  onOpenUnitPopup,
  onOpenContextMenu,
  openAngle = 0,
  viewPreset = 'iso',
  onViewPresetChange,
  wireframeMode = false,
  onToggleWireframe,
  showDimensions = true,
  onToggleDimensions,
  isLight: isLightProp,
}) {
  const controlsRef = useRef();
  const unitsGroupRef = useRef();
  const [localView, setLocalView] = useState(viewPreset);
  const [viewTrigger, setViewTrigger] = useState(0);
  const [renderBackend, setRenderBackend] = useState(null);
  const glFactory = useMemo(
    () =>
      createStudioGlFactory({
        preserveDrawingBuffer: false,
        onBackendSelected: setRenderBackend,
      }),
    [],
  );
  const effectiveView = onViewPresetChange ? viewPreset : localView;
  const storeTheme = useDoorStore((s) => s.theme);
  const roomConfig = useDoorStore((s) => s.roomConfig);
  const hardwareScope = useDoorStore((s) => s.hardwareScope);
  const cadEntities = useDoorStore((s) => s.cadEntities);
  const parallaxStage = useDoorStore((s) => s.parallaxStage);
  const parallaxLayers = useDoorStore((s) => s.parallaxLayers);
  const studioLayers = useDoorStore((s) => s.studioLayers);
  const toggleParallaxLayer = useDoorStore((s) => s.toggleParallaxLayer);
  const showWalls = isLayerVisible(studioLayers, parallaxLayers, 'wallsColumns');
  const showUtilities = isLayerVisible(studioLayers, parallaxLayers, 'utilities');
  const showBaseCabinets = isLayerVisible(studioLayers, parallaxLayers, 'baseCabinets');
  const showWallCabinets = isLayerVisible(studioLayers, parallaxLayers, 'wallCabinets');
  const showSurfacesTrim = isLayerVisible(studioLayers, parallaxLayers, 'surfacesTrim');
  const showFreeDrafting = isLayerVisible(studioLayers, parallaxLayers, 'freeDrafting');
  const showUnits = showBaseCabinets || showWallCabinets || showSurfacesTrim;
  const xrayUnits = Boolean(parallaxLayers?.xrayUnits);
  const baseLocked = isLayerLocked(studioLayers, 'baseCabinets');
  const wallCabLocked = isLayerLocked(studioLayers, 'wallCabinets');
  const wallsLocked = isLayerLocked(studioLayers, 'wallsColumns');
  const hideHardware = hardwareScope === 'NONE';
  const isLight =
    isLightProp ??
    (THEMES[storeTheme?.paletteId]?.isLight ??
      (typeof document !== 'undefined' && document.documentElement?.dataset?.isLight === 'true'));

  const selectView = (preset) => {
    if (onViewPresetChange) onViewPresetChange(preset);
    else setLocalView(preset);
    setViewTrigger((n) => n + 1);
  };

  // محاسبه یکسان پلان با ۲D از موتور مشترک kitchenLayoutEngine و roomGeometry
  const layout = computeKitchenLayout(wallUnits, roomConfig);
  const backRunSpan = layout.backSpanMm * MM_TO_M;
  const ceilingHeightMm = layout.room.ceilingHeightMm || 2800;
  const roomCeilingM = ceilingHeightMm * MM_TO_M;

  const backWallInnerZ = WALL_BACK_INNER_Y_MM * MM_TO_M;
  const leftWallInnerX = -backRunSpan / 2;
  const rightWallInnerX = backRunSpan / 2;

  const to3dPlacement = (u, isWallMount = false) => {
    const wMm = u.widthMm || u.width || 600;
    const dMm = u.depthMm || u.depth || (isWallMount ? 340 : 560);
    const wM = wMm * MM_TO_M;
    if (u.wallSide === 'back') {
      const pos = planToScene(u.centerMm, WALL_BACK_INNER_Y_MM + dMm / 2);
      return {
        ...u,
        posX: pos.x,
        posZ: pos.z,
        rotY: 0,
        wM,
      };
    }
    const isLeft = u.wallSide === 'left';
    const sideXMm = isLeft ? -layout.backSpanMm / 2 + dMm / 2 : layout.backSpanMm / 2 - dMm / 2;
    const pos = planToScene(sideXMm, WALL_BACK_INNER_Y_MM + u.centerMm);
    return {
      ...u,
      posX: pos.x,
      posZ: pos.z,
      rotY: isLeft ? Math.PI / 2 : -Math.PI / 2,
      wM,
    };
  };

  const floorPlacements = layout.floorPlacements.map((u) => to3dPlacement(u, false));
  const wallPlacements = layout.wallPlacements.map((u) => to3dPlacement(u, true));
  const islandPlacements = layout.islandPlacements.map((u) => {
    const planX = u.planX != null ? u.planX : u.centerMm;
    const planY = u.planY != null ? u.planY : 1250;
    const pos = planToScene(planX, planY);
    return {
      ...u,
      posX: pos.x,
      posZ: pos.z,
      wM: (u.widthMm || u.width || 1600) * MM_TO_M,
    };
  });

  const roomWallMountM = wallMountBottomMm(null, layout.room) * MM_TO_M;

  const selectedUnit = wallUnits.find((u) => u.id === selectedUnitId) || null;
  const sceneBg = isLight ? '#f1f5f9' : '#0a0f1c';
  const wallHex = isLight ? '#e2e8f0' : '#1e293b';
  const backsplashHex = layout.room.backsplashColorHex || resolveHex(layout.room.backsplashMaterialId, isLight ? '#cbd5e1' : '#334155');
  const unifiedCounterHex = layout.room.countertopColorHex || resolveHex(layout.room.countertopMaterialId, isLight ? '#f3f1ec' : '#1f2937');
  const showBacksplash = layout.room.backsplashEnabled !== false;
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: sceneBg }}>
      <aside className="studio-view-rail" aria-label="دوربین سه‌بعدی">
        {[
          ['iso', 'نمای ایزومتریک', Box],
          ['top', 'دید از بالا', Grid2X2],
          ['front', 'دید از روبرو', PanelTop],
          ['left', 'دید از چپ', PanelLeft],
          ['right', 'دید از راست', PanelRight],
        ].map(([preset, label, Icon]) => (
          <button key={preset} type="button" aria-label={label} title={label}
            aria-pressed={effectiveView === preset} onClick={() => selectView(preset)}>
            <Icon size={16} />
          </button>
        ))}
        <button type="button" aria-label="نمایش ابعاد" title="نمایش ابعاد" aria-pressed={showDimensions} onClick={onToggleDimensions}><Ruler size={16} /></button>
        <button type="button" aria-label="نمایش سیمی" title="نمایش سیمی" aria-pressed={wireframeMode} onClick={onToggleWireframe}><BoxSelect size={16} /></button>
        <button
          type="button"
          aria-label="حالت ایکس‌ری یونیت‌ها"
          title="حالت ایکس‌ری (شفاف‌سازی یونیت‌ها برای دیدن تأسیسات)"
          aria-pressed={xrayUnits}
          onClick={() => toggleParallaxLayer?.('xrayUnits')}
        >
          <Eye size={16} />
        </button>
      </aside>

      <div className="studio-view-footer" dir="rtl" role="status">
        <span>نمای سه‌بعدی</span>
        {renderBackend && (
          <span
            data-render-backend={renderBackend}
            title={renderBackend === 'webgpu' ? 'موتور رندر WebGPU' : 'موتور رندر WebGL2'}
          >
            {renderBackend === 'webgpu' ? 'WebGPU' : 'WebGL2'}
          </span>
        )}
        {selectedUnit && showDimensions && <span>{selectedUnit.title} <bdi>{selectedUnit.width} × {selectedUnit.height} × {selectedUnit.depth} mm</bdi></span>}
        {layout.collisionWarnings.length > 0 && <span>{layout.collisionWarnings[0].message}</span>}
      </div>

      <div className="studio-scene">
      <Canvas
        frameloop="demand"
        dpr={[1, 1.25]}
        shadows={false}
        gl={glFactory}
        camera={{
          position: [
            0.45 * Math.max(1, (backRunSpan || 4.2) / 4.2),
            1.85,
            (islandPlacements.length ? 4.9 : 3.9) * Math.max(1, (backRunSpan || 4.2) / 4.2),
          ],
          fov: 45,
        }}
        style={{ width: '100%', height: '100%' }}
        onPointerMissed={() => onSelectUnit?.(null)}
      >
        <color attach="background" args={[sceneBg]} />
        <DemandRenderTrigger
          wallUnits={wallUnits}
          selectedUnitId={selectedUnitId}
          openAngle={openAngle}
          hardwareScope={hardwareScope}
          roomConfig={roomConfig}
          cadEntities={cadEntities}
          parallaxStage={parallaxStage}
          parallaxLayers={parallaxLayers}
        />
        <CameraPresetController
          viewPreset={effectiveView}
          trigger={viewTrigger}
          hasIsland={islandPlacements.length > 0}
          backRunSpan={backRunSpan}
          controlsRef={controlsRef}
        />
        <SceneWireframeSync enabled={wireframeMode} />
        <SceneXRaySync
          enabled={xrayUnits && showUnits}
          groupRef={unitsGroupRef}
          depsKey={`${wallUnits.length}:${showUnits ? 1 : 0}:${wireframeMode ? 1 : 0}:${openAngle}`}
        />
        <ambientLight intensity={isLight ? 1.05 : 0.85} />
        <hemisphereLight args={[isLight ? '#ffffff' : '#cbd5e1', isLight ? '#cbd5e1' : '#1e293b', 0.45]} />
        <directionalLight
          position={[5, 8, 5]}
          intensity={isLight ? 1.25 : 1.15}
        />
        <pointLight position={[-4, 3, 2]} intensity={0.45} color={isLight ? '#ffffff' : '#93c5fd'} />
        <pointLight position={[3, 1.5, 3]} intensity={0.35} color={isLight ? '#fef3c7' : '#fde047'} />

        <OrbitControls
          ref={controlsRef}
          makeDefault
          target={[0, 0.9, islandPlacements.length ? 0.5 : 0]}
          minDistance={1.2}
          maxDistance={10}
          maxPolarAngle={Math.PI / 2 + 0.05}
        />

        {/* کف اتاق و خطوط کاشی (سازگار با WebGPU و WebGL2) */}
        <gridHelper
          position={[0, -0.001, 0]}
          args={[16, 40, isLight ? '#94a3b8' : '#475569', isLight ? '#cbd5e1' : '#334155']}
        />

        {/* دیوارهای اتاق (اکسترود مستقیم از ۲D rect از طریق extrudeRectMeters بدون تداخل کنج و بیرون‌زدگی) */}
        {showWalls &&
          ['back', 'left', 'right'].map((side) => {
            const wall = layout.wallGeometry?.[side];
            const box = rectToSceneBox(wall?.rect, 0, ceilingHeightMm);
            if (!box) return null;
            return (
              <mesh
                key={`room_wall_${side}`}
                position={[box.cx, box.cy, box.cz]}
                receiveShadow
              >
                <boxGeometry args={[box.sx, box.sy, box.sz]} />
                <meshStandardMaterial color={wallHex} roughness={0.85} />
              </mesh>
            );
          })}

        {/* پنجره‌ها و درب‌های اتاق در فضای ۳D (اکسترود مستقیم از ۲D rect درون ضخامت دیوار) */}
        {showWalls &&
          (layout.room.openings || []).map((op) => {
            const side = op.wallSide || 'back';
            if (!layout.wallGeometry?.[side]) return null;
            const isWin = op.kind === 'window';
            const opHeightMm = op.heightMm || (isWin ? 1100 : 2100);
            const opBottomMm = op.bottomMm ?? (isWin ? op.sillMm ?? 1100 : 0);
            const box = rectToSceneBox(op.rect, opBottomMm, opHeightMm);
            if (!box) return null;
            const isBack = side === 'back';
            const innerArgs = isBack
              ? [Math.max(0.02, box.sx - 0.08), Math.max(0.02, box.sy - 0.08), box.sz]
              : [box.sx, Math.max(0.02, box.sy - 0.08), Math.max(0.02, box.sz - 0.08)];

            return (
              <group key={op.id} position={[box.cx, box.cy, box.cz]}>
                <mesh>
                  <boxGeometry args={[box.sx, box.sy, box.sz]} />
                  <meshStandardMaterial
                    color={isWin ? '#475569' : '#78350f'}
                    roughness={0.5}
                    polygonOffset
                    polygonOffsetFactor={-1}
                    polygonOffsetUnits={-1}
                  />
                </mesh>
                <mesh>
                  <boxGeometry args={innerArgs} />
                  <meshStandardMaterial
                    color={isWin ? '#bae6fd' : '#c88d55'}
                    transparent={isWin}
                    opacity={isWin ? 0.62 : 1}
                    roughness={isWin ? 0.15 : 0.6}
                    polygonOffset
                    polygonOffsetFactor={-2}
                    polygonOffsetUnits={-2}
                  />
                </mesh>
              </group>
            );
          })}

        {/* ستون‌های معماری دیواری و ستون آزاد وسط آشپزخانه در فضای ۳D */}
        {showWalls &&
          (layout.room.columns || []).map((col) => {
            const side = col.wallSide || 'back';
            if (side !== 'floor' && !layout.wallGeometry?.[side]) return null;
            const colHeightMm = col.heightMm || ceilingHeightMm;
            const box = rectToSceneBox(col.rect, 0, colHeightMm);
            if (!box) return null;
            return (
              <mesh
                key={col.id}
                position={[box.cx, box.cy, box.cz]}
                castShadow
                receiveShadow
                onContextMenu={(e) => {
                  e.stopPropagation();
                  if (wallsLocked) return;
                  onOpenContextMenu?.({
                    x: e.nativeEvent?.clientX ?? 200,
                    y: e.nativeEvent?.clientY ?? 200,
                    targetType: 'column',
                    targetId: col.id,
                    data: col,
                  });
                }}
              >
                <boxGeometry args={[box.sx, box.sy, box.sz]} />
                <meshStandardMaterial color={side === 'floor' ? (isLight ? '#94a3b8' : '#475569') : (isLight ? '#cbd5e1' : '#64748b')} roughness={0.78} metalness={0.05} />
              </mesh>
            );
          })}

        {/* حجم‌های منفی فضایی (Boolean Negative Volumes — برش هود، داکت و فرم‌های خاص) */}
        {(layout.room.negativeVolumes || []).map((nv) => {
          const pos3 = planToScene(nv.planX || 0, nv.planY || 0);
          const wM = Math.max(0.02, (nv.widthMm || 200) * MM_TO_M);
          const dM = Math.max(0.02, (nv.depthMm || 200) * MM_TO_M);
          const hM = Math.max(0.02, (nv.heightMm || 720) * MM_TO_M);
          const cy = ((nv.elevationMm || 0) + (nv.heightMm || 720) / 2) * MM_TO_M;
          return (
            <group
              key={`nvol3d_${nv.id}`}
              position={[pos3.x, cy, pos3.z]}
              onContextMenu={(e) => {
                e.stopPropagation();
                onOpenContextMenu?.({
                  x: e.nativeEvent?.clientX ?? 200,
                  y: e.nativeEvent?.clientY ?? 200,
                  targetType: 'negative_volume',
                  targetId: nv.id,
                  data: nv,
                });
              }}
            >
              {nv.shape === 'circle' ? (
                <mesh>
                  <cylinderGeometry args={[wM / 2, wM / 2, hM, 20]} />
                  <meshStandardMaterial color="#f59e0b" transparent opacity={0.28} depthWrite={false} />
                </mesh>
              ) : (
                <mesh>
                  <boxGeometry args={[wM, hM, dM]} />
                  <meshStandardMaterial color="#ef4444" transparent opacity={0.24} depthWrite={false} />
                </mesh>
              )}
              <mesh>
                <boxGeometry args={[wM, hM, dM]} />
                <meshBasicMaterial color="#ef4444" wireframe />
              </mesh>
            </group>
          );
        })}

        {/* تأسیسات سطح اتاق همگام با پلان ۲D (مسیر آزاد ۳D، لوله عمودی/افقی، شیر قطع‌کن، حریم ایمنی، پریز، دودکش، پکیج، فاضلاب) */}
        <RoomUtilities3D utilities={layout.room.utilities} layout={layout} visible={showUtilities} />

        {/* اشیاء ترسیم CAD همگام با پلان ۲D (دیوارهای آزاد ۳D + پنل‌های اکسترودشده + خطوط کانتور روی کف) */}
        {(showFreeDrafting || showWalls) && (
          <CadEntities3D
            cadEntities={cadEntities}
            roomCeilingM={roomCeilingM}
            wallHex={wallHex}
            isLight={isLight}
            showWalls={showWalls}
            showFreeDrafting={showFreeDrafting}
          />
        )}

        {/* لایه یونیت‌ها، کانترتاپ، بین‌کابینتی، فیلر درز و برش صفحه (قابل مخفی‌سازی و X-Ray در لایه‌بندی) */}
        {showUnits && (
          <group ref={unitsGroupRef}>
        {/* لوستر کریستالی آویز سقف در چیدمان کلاسیک */}
        {showUnits && layout.room.classicDecorEnabled && (
          <ClassicChandelier3D
            position={[
              islandPlacements[0]?.posX ?? 0,
              Math.min(roomCeilingM - 0.44, 2.48),
              islandPlacements[0]?.posZ ?? (backWallInnerZ + 1.45),
            ]}
          />
        )}

        {/* اسلب سنگ / کاشی بین‌کابینتی به تفکیک هر سگمنت کانترتاپ (بدون عبور از ستون یا یونیت قدی) */}
        {showSurfacesTrim && showBacksplash &&
          layout.countertopSegments.map((seg, idx) => {
            const segW = (seg.endMm - seg.startMm) * MM_TO_M;
            if (segW <= 0) return null;
            const centerLocal = ((seg.startMm + seg.endMm) / 2) * MM_TO_M;
            const ctTopM = (seg.height || 850) * MM_TO_M + 0.032;
            const bsH = Math.max(0.15, roomWallMountM - ctTopM);
            const bsCenterY = ctTopM + bsH / 2;
            const isBack = seg.wallSide === 'back';
            const isLeft = seg.wallSide === 'left';
            const pos = isBack
              ? [centerLocal, bsCenterY, backWallInnerZ + 0.003]
              : [
                  isLeft ? leftWallInnerX + 0.003 : rightWallInnerX - 0.003,
                  bsCenterY,
                  backWallInnerZ + centerLocal,
                ];
            const args = isBack ? [segW, bsH, 0.006] : [0.006, bsH, segW];
            return (
              <mesh key={`bs_run_${seg.wallSide}_${idx}`} position={pos} receiveShadow>
                <boxGeometry args={args} />
                <PbrMaterial
                  id={layout.room.backsplashColorHex ? null : layout.room.backsplashMaterialId}
                  fallbackHex={backsplashHex}
                />
              </mesh>
            );
          })}

        {/* ۱. صفحه کانترتاپ یک‌پارچه (لبه‌پشتی مماس با دیوار، ۲۰mm پیش‌آمدگی جلو) + پاخور پیوسته + تاج بالای هوایی */}
        {showSurfacesTrim && layout.countertopSegments.map((seg, idx) => {
          const segW = (seg.endMm - seg.startMm) * MM_TO_M;
          const segD = seg.maxDepth * MM_TO_M;
          const ctDepth = segD + COUNTERTOP_FRONT_OVERHANG_MM * MM_TO_M;
          const centerLocal = ((seg.startMm + seg.endMm) / 2) * MM_TO_M;
          const isBack = seg.wallSide === 'back';
          const isLeft = seg.wallSide === 'left';
          const pos = isBack
            ? [centerLocal, (seg.height || 850) * MM_TO_M + 0.016, backWallInnerZ + ctDepth / 2]
            : [
                isLeft ? leftWallInnerX + ctDepth / 2 : rightWallInnerX - ctDepth / 2,
                (seg.height || 850) * MM_TO_M + 0.016,
                backWallInnerZ + centerLocal,
              ];
          const rotY = isBack ? 0 : isLeft ? Math.PI / 2 : -Math.PI / 2;
          return (
            <mesh key={`ct_run_${idx}`} position={pos} rotation={[0, rotY, 0]} castShadow receiveShadow>
              <boxGeometry args={[segW + 0.008, 0.032, ctDepth]} />
              <PbrMaterial id={layout.room.countertopColorHex ? null : layout.room.countertopMaterialId} fallbackHex={unifiedCounterHex} kindOverride="stone" />
            </mesh>
          );
        })}

        {showSurfacesTrim && layout.plinthSegments.map((seg, idx) => {
          const segW = (seg.endMm - seg.startMm) * MM_TO_M;
          const segD = seg.maxDepth * MM_TO_M;
          const centerLocal = ((seg.startMm + seg.endMm) / 2) * MM_TO_M;
          const isBack = seg.wallSide === 'back';
          const isLeft = seg.wallSide === 'left';
          const pos = isBack
            ? [centerLocal, 0.05, backWallInnerZ + segD / 2 - 0.025]
            : [
                isLeft ? leftWallInnerX + segD / 2 - 0.025 : rightWallInnerX - segD / 2 + 0.025,
                0.05,
                backWallInnerZ + centerLocal,
              ];
          const rotY = isBack ? 0 : isLeft ? Math.PI / 2 : -Math.PI / 2;
          return (
            <mesh key={`pl_run_${idx}`} position={pos} rotation={[0, rotY, 0]} receiveShadow>
              <boxGeometry args={[segW, 0.1, segD - 0.05]} />
              <meshStandardMaterial color={layout.room.plinthColorHex || '#1e293b'} roughness={0.62} />
            </mesh>
          );
        })}

        {showSurfacesTrim && layout.crownSegments.map((seg, idx) => {
          const segW = (seg.endMm - seg.startMm) * MM_TO_M;
          const segD = seg.maxDepth * MM_TO_M;
          const centerLocal = ((seg.startMm + seg.endMm) / 2) * MM_TO_M;
          const segMountBottomM = wallMountBottomMm(seg.units?.[0], layout.room) * MM_TO_M;
          const crownY = segMountBottomM + (seg.height || 720) * MM_TO_M + 0.032;
          const isBack = seg.wallSide === 'back';
          const isLeft = seg.wallSide === 'left';
          const pos = isBack
            ? [centerLocal, crownY, backWallInnerZ + segD / 2 + 0.005]
            : [
                isLeft ? leftWallInnerX + segD / 2 + 0.005 : rightWallInnerX - segD / 2 - 0.005,
                crownY,
                backWallInnerZ + centerLocal,
              ];
          const rotY = isBack ? 0 : isLeft ? Math.PI / 2 : -Math.PI / 2;
          const crownColor = layout.room.crownColorHex || (layout.room.crownStyle === 'classic' ? '#e4d8c4' : unifiedCounterHex);
          return layout.room.crownStyle === 'classic' || layout.room.crownColorHex ? (
            <group key={`cr_run_${idx}`} position={pos} rotation={[0, rotY, 0]}>
              <ClassicCrownCornice3D
                widthM={segW + 0.01}
                depthM={segD + 0.01}
                colorHex={crownColor}
                patinaHex="#c6a25c"
              />
            </group>
          ) : (
            <mesh key={`cr_run_${idx}`} position={pos} rotation={[0, rotY, 0]} castShadow>
              <boxGeometry args={[segW + 0.01, 0.06, segD + 0.01]} />
              <meshStandardMaterial color={crownColor} roughness={0.4} />
            </mesh>
          );
        })}

        {/* ۲. رندر یونیت‌های ردیف دیوار (زمینی، گولا، کافی‌بار، یخچال، قدی فر و پنتری) */}
        {showBaseCabinets && floorPlacements.map((unit) => {
          const isSelected = unit.id === selectedUnitId;
          const uW = unit.width || 600;
          const uH = unit.height || 850;
          const uD = unit.depth || 560;
          const uType = unit.unitType || 'base_standard';
          const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#c88d55');
          const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
          const accentHex = unit.accentColorHex || doorHex;

          return (
            <group
              key={unit.id}
              position={[unit.posX, 0, unit.posZ]}
              rotation={[0, unit.rotY + ((Number(unit.rotationDeg) || 0) * Math.PI) / 180, 0]}
              onClick={(e) => {
                e.stopPropagation();
                if (!baseLocked) onSelectUnit?.(unit.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (baseLocked) return;
                onSelectUnit?.(unit.id);
                onOpenUnitPopup?.(unit.id);
              }}
              onContextMenu={(e) => {
                e.stopPropagation();
                if (baseLocked) return;
                onSelectUnit?.(unit.id);
                onOpenContextMenu?.({
                  x: e.nativeEvent?.clientX ?? 200,
                  y: e.nativeEvent?.clientY ?? 200,
                  targetType: 'unit',
                  targetId: unit.id,
                  data: unit,
                });
              }}
            >
              {isSelected && (
                <mesh position={[0, (uH * MM_TO_M) / 2, 0]}>
                  <boxGeometry args={[unit.wM + 0.025, uH * MM_TO_M + 0.025, uD * MM_TO_M + 0.05]} />
                  <meshBasicMaterial color="#38bdf8" wireframe />
                </mesh>
              )}

              {uType === 'coffee_bar_arched' || unit.templateId === 'ut_coffee_bar_arched' ? (
                <FurnitureUnitDispatcher3D unit={unit} openAngle={openAngle} />
              ) : uType === 'coffee_bar' ? (
                <CoffeeBarUnit3D unit={unit} openAngle={openAngle} />
              ) : uType === 'fridge_box' ? (
                <FridgeBoxUnit3D unit={unit} openAngle={openAngle} />
              ) : uType === 'tall_oven' ? (
                <TallOvenUnit3D width={uW} height={uH} depth={uD} openAngle={openAngle} />
              ) : uType === 'base_sink' ? (
                <SinkUnit3D width={uW} height={uH} depth={uD} openAngle={openAngle} carcassColor={carcassHex} />
              ) : (uType === 'base_combo' && !unit.doorColorHex && (!unit.doorStyle || unit.doorStyle === 'flat') && !unit.hasSidePilasters && !unit.pilasterLeft && !unit.pilasterRight) ? (
                <ComboUnit3D width={uW} height={uH} depth={uD} openAngle={openAngle} />
              ) : uType === 'base_gola' ? (
                <BaseGolaUnit3D unit={unit} openAngle={openAngle} />
              ) : isFurnitureUnitType(uType) ? (
                <FurnitureUnitDispatcher3D unit={unit} openAngle={openAngle} />
              ) : (
                <group position={[0, 0, 0]}>
                  {(unit.baseMode || 'legs_plinth') === 'exposed_legs' ? (
                    <group>
                      {[
                        [-((uW * MM_TO_M) / 2) + 0.05, (uD * MM_TO_M) / 2 - 0.05],
                        [(uW * MM_TO_M) / 2 - 0.05, (uD * MM_TO_M) / 2 - 0.05],
                        [-((uW * MM_TO_M) / 2) + 0.05, -(uD * MM_TO_M) / 2 + 0.05],
                        [(uW * MM_TO_M) / 2 - 0.05, -(uD * MM_TO_M) / 2 + 0.05],
                      ].map(([lx, lz], lIdx) => (
                        <mesh key={lIdx} position={[lx, 0.07, lz]} castShadow>
                          <cylinderGeometry args={[0.014, 0.01, 0.14, 12]} />
                          <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.25} />
                        </mesh>
                      ))}
                    </group>
                  ) : (unit.baseMode || 'legs_plinth') !== 'full_floor' && (unit.baseMode || 'legs_plinth') !== 'floating' ? (
                    <>
                      <CabinetBaseExtras
                        width={uW}
                        depth={uD}
                        plinthHeight={
                          layout.room.plinthEnabled && unit.category === 'base'
                            ? 0
                            : layout.room.plinthEnabled
                              ? (unit.plinthHeight ?? 100)
                              : 0
                        }
                        showCountertop={false}
                        plinthColor={
                          unit.category === 'tall'
                            ? (layout.room.plinthColorHex || doorHex)
                            : unit.baseMode === 'flush_plinth'
                              ? doorHex
                              : '#1e293b'
                        }
                        countertopColor="#e2e8f0"
                      />
                      {unit.baseMode === 'led_plinth' && (
                        <mesh position={[0, 0.092, (uD * MM_TO_M) / 2 - 0.05]}>
                          <boxGeometry args={[uW * MM_TO_M - 0.04, 0.008, 0.014]} />
                          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.6} />
                        </mesh>
                      )}
                    </>
                  ) : null}
                  <CabinetCustomRender
                    width={uW}
                    height={uH}
                    depth={uD}
                    frontType={unit.frontType || (uType === 'base_drawers' ? 'drawers' : uW < 550 ? 'door_single' : 'door_double')}
                    drawerCount={unit.drawerCount || 3}
                    openAngle={openAngle}
                    carcassColor={carcassHex}
                    doorColor={doorHex}
                    accentColor={accentHex}
                    hasCustomDoorColor={Boolean(unit.doorColorHex)}
                    hasCustomCarcassColor={Boolean(unit.carcassColorHex)}
                    carcassMaterialId={unit.carcassMaterialId || null}
                    doorMaterialId={unit.doorMaterialId || null}
                    grainDirection={unit.grainDirection || 'vertical'}
                    baseMode={unit.baseMode || 'legs_plinth'}
                    plinthHeightMm={layout.room.plinthEnabled ? (unit.plinthHeightMm ?? unit.plinthHeight ?? 100) : 0}
                    backType={unit.backType || 'fiber_4'}
                    backConstruction={unit.backConstruction || 'grooved'}
                    backThicknessMm={unit.backThicknessMm ?? null}
                    backMaterialId={unit.backMaterialId || null}
                    serviceVoidMm={unit.serviceVoidMm ?? 0}
                    doorSwing={unit.doorSwing || null}
                    doorStyle={unit.doorStyle || 'flat'}
                    handleStyle={unit.handleStyle || 'bar'}
                    hideHardware={hideHardware}
                    hasSidePilasters={Boolean(unit.hasSidePilasters)}
                    pilasterLeft={unit.pilasterLeft}
                    pilasterRight={unit.pilasterRight}
                    hasGasHob={Boolean(unit.hasGasHob)}
                    roomCrownEnabled={Boolean(layout.room.crownEnabled)}
                    roomCrownColorHex={layout.room.crownColorHex || null}
                    visualTraits={unit.visualTraits || null}
                    panelOverrides={unit.panelOverrides || null}
                  />
                </group>
              )}

              <UnitCncShapes3D unit={unit} />

              {/* رندر سه‌بعدی لوله‌های گاز، آب، ستون یا کلید و پریز پشت یونیت */}
              {Array.isArray(unit.utilities) && unit.utilities.length > 0 && (
                <UnitUtilityPipes3D unit={unit} width={uW} height={uH} depth={uD} />
              )}
            </group>
          );
        })}

        {/* ۳. رندر یونیت‌های دیواری (هوایی، دوطبقه، کنج قوس‌دار، ویترین برنز، هود، آبچکان، جک) */}
        {showWallCabinets && wallPlacements.map((unit) => {
          const isSelected = unit.id === selectedUnitId;
          const uW = unit.width || 600;
          const uH = unit.height || 720;
          const uD = unit.depth || 340;
          const uType = unit.unitType || 'wall_standard';
          const mountBottomM = wallMountBottomMm(unit, layout.room) * MM_TO_M;
          const centerY =
            uType === 'wall_curved_corner' && uH > 1000
              ? 2.4 - (uH * MM_TO_M) / 2
              : mountBottomM + (uH * MM_TO_M) / 2;
          const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#c88d55');
          const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
          const accentHex = unit.accentColorHex || doorHex;

          return (
            <group
              key={unit.id}
              position={[unit.posX, centerY, unit.posZ]}
              rotation={[0, unit.rotY + ((Number(unit.rotationDeg) || 0) * Math.PI) / 180, 0]}
              onClick={(e) => {
                e.stopPropagation();
                if (!wallCabLocked) onSelectUnit?.(unit.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (wallCabLocked) return;
                onSelectUnit?.(unit.id);
                onOpenUnitPopup?.(unit.id);
              }}
              onContextMenu={(e) => {
                e.stopPropagation();
                if (wallCabLocked) return;
                onSelectUnit?.(unit.id);
                onOpenContextMenu?.({
                  x: e.nativeEvent?.clientX ?? 200,
                  y: e.nativeEvent?.clientY ?? 200,
                  targetType: 'unit',
                  targetId: unit.id,
                  data: unit,
                });
              }}
            >
              {isSelected && (
                <mesh position={[0, 0, 0]}>
                  <boxGeometry args={[unit.wM + 0.025, uH * MM_TO_M + 0.025, uD * MM_TO_M + 0.04]} />
                  <meshBasicMaterial color="#38bdf8" wireframe />
                </mesh>
              )}

              {uType === 'hood_unit' ? (
                <HoodUnit3D unit={unit} openAngle={openAngle} />
              ) : uType === 'wall_drainer' ? (
                <WallDrainerUnit3D unit={unit} openAngle={openAngle} />
              ) : uType === 'wall_twotier' ? (
                <WallTwoTier3D unit={unit} openAngle={openAngle} />
              ) : uType === 'wall_curved_corner' ? (
                <WallCurvedCorner3D unit={unit} openAngle={openAngle} />
              ) : uType === 'wall_alu_glass' ? (
                <WallAluGlass3D unit={unit} openAngle={openAngle} />
              ) : uType === 'wall_lift' ? (
                <group>
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[uW * MM_TO_M, uH * MM_TO_M, uD * MM_TO_M]} />
                    <PbrMaterial id={unit.carcassColorHex ? null : unit.carcassMaterialId} fallbackHex={carcassHex} />
                  </mesh>
                  <WallLiftDoors3D
                    width={uW}
                    height={uH}
                    depth={uD}
                    openAngle={openAngle}
                    liftType="aventos_hf"
                  />
                </group>
              ) : (
                <group position={[0, -(uH * MM_TO_M) / 2, 0]}>
                  <CabinetCustomRender
                    width={uW}
                    height={uH}
                    depth={uD}
                    isWall={true}
                    frontType={uType === 'wall_glass' ? 'glass' : uW >= 600 ? 'door_double' : 'door_single'}
                    openAngle={openAngle}
                    carcassColor={carcassHex}
                    doorColor={doorHex}
                    accentColor={accentHex}
                    hasCustomDoorColor={Boolean(unit.doorColorHex)}
                    hasCustomCarcassColor={Boolean(unit.carcassColorHex)}
                    carcassMaterialId={unit.carcassMaterialId || null}
                    doorMaterialId={unit.doorMaterialId || null}
                    grainDirection={unit.grainDirection || 'vertical'}
                    backType={unit.backType || 'fiber_4'}
                    backConstruction={unit.backConstruction || 'grooved'}
                    backThicknessMm={unit.backThicknessMm ?? null}
                    backMaterialId={unit.backMaterialId || null}
                    serviceVoidMm={unit.serviceVoidMm ?? 0}
                    doorSwing={unit.doorSwing || null}
                    doorStyle={unit.doorStyle || 'flat'}
                    handleStyle={unit.handleStyle || 'bar'}
                    hideHardware={hideHardware}
                    hasSidePilasters={Boolean(unit.hasSidePilasters)}
                    pilasterLeft={unit.pilasterLeft}
                    pilasterRight={unit.pilasterRight}
                    hasUnderCabinetLed={Boolean(unit.hasUnderCabinetLed || unit.visualTraits?.hasLed)}
                    roomCrownEnabled={Boolean(layout.room.crownEnabled)}
                    roomCrownColorHex={layout.room.crownColorHex || null}
                    visualTraits={unit.visualTraits || null}
                    panelOverrides={unit.panelOverrides || null}
                  />
                </group>
              )}

              <UnitCncShapes3D unit={unit} carcassCenterY={0} carcassHeightM={uH * MM_TO_M} />

              {/* رندر سه‌بعدی تأسیسات پشت یونیت هوایی (دودکش هود، پکیج، پریز، لوله گاز/آب) */}
              {Array.isArray(unit.utilities) && unit.utilities.length > 0 && (
                <group position={[0, -(uH * MM_TO_M) / 2, 0]}>
                  <UnitUtilityPipes3D unit={unit} width={uW} height={uH} depth={uD} />
                </group>
              )}
            </group>
          );
        })}

        {/* ۴. رندر جزیره‌ها (مستطیلی، آبشاری، هلالی، کنج کِرو و فرم آزاد هم‌مختصات با پلان ۲D از planToScene) */}
        {showBaseCabinets && islandPlacements.map((unit) => {
          const isSelected = unit.id === selectedUnitId;
          const uH = unit.height || 900;
          const uD = unit.depth || 950;
          const isCurved = unit.unitType === 'curved_island' || Boolean(unit.curvedConfig) || hasAnyCornerCurve(unit.islandCorners);

          return (
            <group
              key={unit.id}
              position={[unit.posX, 0, unit.posZ]}
              rotation={[0, ((Number(unit.rotationDeg) || 0) * Math.PI) / 180, 0]}
              onClick={(e) => {
                e.stopPropagation();
                if (!baseLocked) onSelectUnit?.(unit.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (baseLocked) return;
                onSelectUnit?.(unit.id);
                onOpenUnitPopup?.(unit.id);
              }}
              onContextMenu={(e) => {
                e.stopPropagation();
                if (baseLocked) return;
                onSelectUnit?.(unit.id);
                onOpenContextMenu?.({
                  x: e.nativeEvent?.clientX ?? 200,
                  y: e.nativeEvent?.clientY ?? 200,
                  targetType: 'unit',
                  targetId: unit.id,
                  data: unit,
                });
              }}
            >
              {isSelected && (
                <mesh position={[0, (uH * MM_TO_M) / 2, 0]}>
                  <boxGeometry args={[unit.wM + 0.03, uH * MM_TO_M + 0.03, uD * MM_TO_M + 0.05]} />
                  <meshBasicMaterial color="#38bdf8" wireframe />
                </mesh>
              )}

              {isCurved ? (
                <CurvedIsland3D unit={unit} />
              ) : isFurnitureUnitType(unit.unitType) ? (
                <FurnitureUnitDispatcher3D unit={unit} openAngle={openAngle} />
              ) : (
                <IslandUnit3D unit={unit} openAngle={openAngle} />
              )}

              <UnitCncShapes3D unit={unit} />
            </group>
          );
        })}

        {/* فیلر درز تأسیسات و طوقه U برش کانترتاپ (پس از اعمال سیاست برخورد) */}
        <UtilityPolicyOverlays3D
          floorPlacements={floorPlacements}
          wallPlacements={wallPlacements}
          layout={layout}
        />
          </group>
        )}
      </Canvas>
      </div>
    </div>
  );
}

function UnitUtilityPipes3D({ unit, width, height, depth }) {
  const W = width * MM_TO_M;
  const H = height * MM_TO_M;
  const D = depth * MM_TO_M;
  return (
    <group>
      {(unit.utilities || []).map((ut, idx) => {
        const key = ut.id || `ut_${idx}`;
        const xLocal = -W / 2 + ((ut.offsetFromLeftMm || 60) + (ut.sizeMm || 50) / 2) * MM_TO_M;
        const zBack = -D / 2 + ((ut.depthMm || 50) / 2) * MM_TO_M;
        const sizeM = Math.max(0.02, (ut.sizeMm || 50) * MM_TO_M);
        const depthM = Math.max(0.02, (ut.depthMm || 50) * MM_TO_M);
        if (ut.kind === 'pillar') {
          return (
            <mesh key={key} position={[xLocal, H / 2, zBack]}>
              <boxGeometry args={[sizeM, H, depthM]} />
              <meshStandardMaterial color="#64748b" roughness={0.85} />
            </mesh>
          );
        }
        if (ut.kind === 'outlet') {
          const yOff = Math.min(H - 0.1, Math.max(0.15, (ut.offsetFromBottomMm || 1050) * MM_TO_M));
          return (
            <group key={key} position={[xLocal, yOff, -D / 2 + 0.02]}>
              <mesh>
                <boxGeometry args={[0.08, 0.08, 0.02]} />
                <meshStandardMaterial color="#f8fafc" metalness={0.2} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, 0.012]}>
                <boxGeometry args={[0.044, 0.044, 0.004]} />
                <meshStandardMaterial color="#334155" roughness={0.5} />
              </mesh>
            </group>
          );
        }
        if (ut.kind === 'hood' || ut.kind === 'hood_vent') {
          const radius = Math.max(0.04, (ut.sizeMm || 150) * 0.5 * MM_TO_M);
          const ductLen = Math.max(0.08, depthM);
          const yOff = Math.min(H - radius, Math.max(radius, (ut.offsetFromBottomMm ?? Math.round(height * 0.8)) * MM_TO_M));
          return (
            <group key={key} position={[xLocal, yOff, -D / 2 + ductLen / 2]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[radius, radius, ductLen, 16]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.75} roughness={0.28} />
              </mesh>
              <mesh position={[0, 0, -ductLen / 2 + 0.008]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[radius * 1.18, radius * 1.18, 0.016, 16]} />
                <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.35} />
              </mesh>
            </group>
          );
        }
        if (ut.kind === 'package') {
          const pkgW = Math.min(W, Math.max(0.28, (ut.sizeMm || 420) * MM_TO_M));
          const pkgH = Math.min(H, Math.max(0.4, (ut.heightMm || 720) * MM_TO_M));
          const pkgD = Math.min(D, Math.max(0.2, (ut.depthMm || 320) * MM_TO_M));
          const yOff = Math.min(H - pkgH / 2, Math.max(pkgH / 2, (ut.offsetFromBottomMm ?? Math.round(height / 2)) * MM_TO_M));
          return (
            <group key={key} position={[xLocal, yOff, -D / 2 + pkgD / 2]}>
              <mesh>
                <boxGeometry args={[pkgW, pkgH, pkgD]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.45} metalness={0.1} />
              </mesh>
              <mesh position={[0, -pkgH * 0.2, pkgD / 2 + 0.004]}>
                <boxGeometry args={[pkgW * 0.45, 0.08, 0.008]} />
                <meshStandardMaterial color="#1e293b" roughness={0.35} />
              </mesh>
              <mesh position={[-pkgW * 0.22, -pkgH / 2 - 0.1, 0]}>
                <cylinderGeometry args={[0.012, 0.012, 0.2, 10]} />
                <meshStandardMaterial color="#0ea5e9" metalness={0.6} roughness={0.3} />
              </mesh>
              <mesh position={[pkgW * 0.22, -pkgH / 2 - 0.1, 0]}>
                <cylinderGeometry args={[0.012, 0.012, 0.2, 10]} />
                <meshStandardMaterial color="#eab308" metalness={0.6} roughness={0.3} />
              </mesh>
            </group>
          );
        }
        if (ut.kind === 'drain') {
          const isHoriz = ut.orient === 'horizontal';
          const yOff = isHoriz ? Math.min(H - 0.08, Math.max(0.1, (ut.offsetFromBottomMm || 300) * MM_TO_M)) : H / 2;
          return (
            <mesh
              key={key}
              position={[isHoriz ? 0 : xLocal, yOff, zBack]}
              rotation={isHoriz ? [0, 0, Math.PI / 2] : [0, 0, 0]}
            >
              <cylinderGeometry args={[sizeM / 2, sizeM / 2, isHoriz ? W : H, 14]} />
              <meshStandardMaterial color="#334155" metalness={0.15} roughness={0.55} />
            </mesh>
          );
        }
        const pipeColor = ut.kind === 'gas_pipe' ? '#eab308' : '#0ea5e9';
        const isHoriz = ut.orient === 'horizontal';
        const yOff = isHoriz ? Math.min(H - 0.08, Math.max(0.1, (ut.offsetFromBottomMm || 400) * MM_TO_M)) : H / 2;
        return (
          <mesh
            key={key}
            position={[isHoriz ? 0 : xLocal, yOff, zBack]}
            rotation={isHoriz ? [0, 0, Math.PI / 2] : [0, 0, 0]}
          >
            <cylinderGeometry args={[sizeM / 2, sizeM / 2, isHoriz ? W : H, 14]} />
            <meshStandardMaterial color={pipeColor} metalness={0.6} roughness={0.3} />
          </mesh>
        );
      })}
    </group>
  );
}

/**
 * رندر کننده کمکی بدنه، پشت، پایه، دستگیره و ظاهر درب یونیت در ردیف چیدمان
 */
function CabinetCustomRender({
  width = 600,
  height = 850,
  depth = 560,
  isWall = false,
  frontType = 'door_double',
  drawerCount = 3,
  openAngle = 0,
  carcassColor = '#f1f5f9',
  doorColor = '#c88d55',
  accentColor = null,
  hasCustomDoorColor = false,
  hasCustomCarcassColor = false,
  carcassMaterialId = null,
  doorMaterialId = null,
  grainDirection = 'vertical',
  baseMode = 'legs_plinth',
  plinthHeightMm = null,
  backType = 'fiber_4',
  backConstruction = 'grooved',
  backThicknessMm = null,
  backMaterialId = null,
  serviceVoidMm = 0,
  doorSwing = null,
  doorStyle = 'flat',
  handleStyle = 'bar',
  hideHardware = false,
  hasUnderCabinetLed = false,
  hasSidePilasters = false,
  pilasterLeft = undefined,
  pilasterRight = undefined,
  hasGasHob = false,
  roomCrownEnabled = false,
  roomCrownColorHex = null,
  visualTraits = null,
  panelOverrides = null,
}) {
  const W = width * MM_TO_M;
  const H = height * MM_TO_M;
  const D = depth * MM_TO_M;
  const T = 0.016;
  const po = panelOverrides && typeof panelOverrides === 'object' ? panelOverrides : {};
  const leftT = (Number(po.left_side?.thicknessMm) || 16) * MM_TO_M;
  const rightT = (Number(po.right_side?.thicknessMm) || 16) * MM_TO_M;
  const botT = (Number(po.bottom?.thicknessMm) || 16) * MM_TO_M;
  const topT = (Number(po.top?.thicknessMm) || 16) * MM_TO_M;
  const doorT = (Number(po.door?.thicknessMm) || 18) * MM_TO_M;
  const plinthH = isWall || baseMode === 'full_floor' || baseMode === 'floating'
    ? 0
    : plinthHeightMm !== null && plinthHeightMm !== undefined
      ? Math.max(0, Number(plinthHeightMm)) * MM_TO_M
      : baseMode === 'exposed_legs'
        ? 0.14
        : 0.1;
  const carcassH = Math.max(0.12, H - plinthH);
  const rad = (openAngle * Math.PI) / 180;
  const slideZ = (openAngle / 110) * (D * 0.7);
  const isGlass = frontType === 'glass';
  const showPilLeft = pilasterLeft !== undefined ? Boolean(pilasterLeft) : Boolean(hasSidePilasters);
  const showPilRight = pilasterRight !== undefined ? Boolean(pilasterRight) : Boolean(hasSidePilasters);
  const pilW = 0.068;
  const pilLeftInset = showPilLeft ? pilW : 0;
  const pilRightInset = showPilRight ? pilW : 0;
  const doorZoneW = Math.max(0.08, W - pilLeftInset - pilRightInset);
  const doorZoneCenterX = (pilLeftInset - pilRightInset) / 2;
  const glassTintHex =
    visualTraits?.glassTint === 'bronze'
      ? '#926c4c'
      : visualTraits?.glassTint === 'smoked'
        ? '#475569'
        : '#bae6fd';
  const showHandles = !hideHardware && !isGlass && handleStyle !== 'gola' && handleStyle !== 'push' && handleStyle !== 'j_pull';
  const isGolaTop = handleStyle === 'gola' || handleStyle === 'j_pull';
  const isFluted = doorStyle === 'fluted';
  const isShaker = doorStyle === 'shaker' || doorStyle === 'double_frame' || doorStyle === 'arch';
  const isClassicRaised =
    doorStyle === 'raised_panel' || doorStyle === 'roman_vacuum' || doorStyle === 'double_frame';
  const explicitBackMm = Number(po.back?.thicknessMm || backThicknessMm);
  const backThk = explicitBackMm > 0
    ? explicitBackMm * MM_TO_M
    : backType === 'mdf_20' ? 0.02 : backType === 'mdf_16' ? 0.016 : 0.004;
  const backCol = po.back?.colorHex || (backType === 'mdf_16' || backType === 'mdf_20' || explicitBackMm >= 8 ? carcassColor : backType === 'glass_mirror' ? '#334155' : '#94a3b8');
  const effBackMatId = po.back?.materialId || backMaterialId || null;
  const voidM = Math.max(0, Number(serviceVoidMm) || 0) * MM_TO_M;
  const normBackConn = backConstruction === 'overlay_nailed' ? 'overlay' : backConstruction;
  const backZ = normBackConn === 'overlay'
    ? -D / 2 - backThk / 2
    : normBackConn === 'inset' || normBackConn === 'rebated'
      ? -D / 2 + backThk / 2 + voidM
      : -D / 2 + 0.012 + voidM;
  const backW = normBackConn === 'overlay' ? W : Math.max(0.06, W - leftT - rightT + 0.01);
  const backH = normBackConn === 'overlay' ? carcassH : Math.max(0.06, carcassH - botT - topT + 0.01);
  const effDoorMatId = hasCustomDoorColor ? null : (po.door?.materialId || doorMaterialId);
  const effDoorKind = hasCustomDoorColor
    ? doorMaterialId === 'highgloss_16'
      ? 'gloss'
      : doorMaterialId === 'white_16' || doorMaterialId === 'raw_18' || doorMaterialId === 'pvc_16'
        ? 'matte'
        : 'satin'
    : null;
  const effCarcassMatId = hasCustomCarcassColor ? null : carcassMaterialId;
  const effCarcassKind = hasCustomCarcassColor ? 'matte' : null;
  const accentHex = accentColor || doorColor;
  const isTwoTone = Boolean(visualTraits?.isTwoTone && accentColor && accentColor !== doorColor);

  return (
    <group position={[0, plinthH + carcassH / 2, 0]}>
      {/* بدنه کارکاس */}
      <mesh position={[-W / 2 + leftT / 2, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[leftT, carcassH, D]} />
        <PbrMaterial id={po.left_side?.materialId || effCarcassMatId} fallbackHex={po.left_side?.colorHex || carcassColor} kindOverride={effCarcassKind} />
      </mesh>
      <mesh position={[W / 2 - rightT / 2, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[rightT, carcassH, D]} />
        <PbrMaterial id={po.right_side?.materialId || effCarcassMatId} fallbackHex={po.right_side?.colorHex || carcassColor} kindOverride={effCarcassKind} />
      </mesh>
      <mesh position={[0, -carcassH / 2 + botT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[Math.max(0.05, W - leftT - rightT), botT, D]} />
        <PbrMaterial id={po.bottom?.materialId || effCarcassMatId} fallbackHex={po.bottom?.colorHex || carcassColor} kindOverride={effCarcassKind} />
      </mesh>
      <mesh position={[0, carcassH / 2 - topT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[Math.max(0.05, W - leftT - rightT), topT, D]} />
        <PbrMaterial id={po.top?.materialId || effCarcassMatId} fallbackHex={po.top?.colorHex || carcassColor} kindOverride={effCarcassKind} />
      </mesh>

      {/* تاج کلاسیک روی یونیت قدی هم‌تراز اتاق یا تک‌یونیت هوایی بدون تاج اتاق */}
      {height >= 1800 && roomCrownEnabled ? (
        <group position={[0, carcassH / 2 + 0.032, 0.005]}>
          <ClassicCrownCornice3D
            widthM={W + 0.01}
            depthM={D + 0.01}
            colorHex={roomCrownColorHex || doorColor}
            patinaHex={accentHex}
          />
        </group>
      ) : isWall && !roomCrownEnabled && visualTraits?.hasCrown ? (
        <mesh position={[0, carcassH / 2 + 0.025, 0.01]} castShadow>
          <boxGeometry args={[W + 0.028, 0.05, D + 0.024]} />
          <PbrMaterial id={effDoorMatId} fallbackHex={isTwoTone ? accentHex : doorColor} kindOverride={effDoorKind} />
        </mesh>
      ) : null}

      {/* نورپردازی و طبقات شیشه‌ای داخل ویترین */}
      {isGlass && (
        <group>
          <mesh position={[0, -carcassH * 0.16, 0]}>
            <boxGeometry args={[Math.max(0.06, W - leftT - rightT - 0.01), 0.008, Math.max(0.08, D - 0.04)]} />
            <meshStandardMaterial color="#e0f2fe" transparent opacity={0.55} roughness={0.1} />
          </mesh>
          <mesh position={[0, carcassH * 0.14, 0]}>
            <boxGeometry args={[Math.max(0.06, W - leftT - rightT - 0.01), 0.008, Math.max(0.08, D - 0.04)]} />
            <meshStandardMaterial color="#e0f2fe" transparent opacity={0.55} roughness={0.1} />
          </mesh>
          <mesh position={[0, carcassH / 2 - topT - 0.006, 0]}>
            <boxGeometry args={[Math.max(0.06, W - leftT - rightT - 0.04), 0.006, 0.04]} />
            <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={1.6} />
          </mesh>
        </group>
      )}

      {/* ستون‌های شیاردار کلاسیک بدون هم‌پوشانی با درب‌ها */}
      {(showPilLeft || showPilRight) && (
        <group>
          {showPilLeft && (
            <ClassicPilaster3D
              position={[-W / 2 + pilW / 2, 0, D / 2 - 0.004]}
              heightM={carcassH}
              widthM={pilW}
              depthM={0.036}
              colorHex={doorColor}
              patinaHex={accentHex}
              hasPlinthBase={!isWall}
            />
          )}
          {showPilRight && (
            <ClassicPilaster3D
              position={[W / 2 - pilW / 2, 0, D / 2 - 0.004]}
              heightM={carcassH}
              widthM={pilW}
              depthM={0.036}
              colorHex={doorColor}
              patinaHex={accentHex}
              hasPlinthBase={!isWall}
            />
          )}
        </group>
      )}

      {/* اجاق گاز صفحه‌ای ۵ شعله روی کانترتاپ */}
      {hasGasHob && !isWall && (
        <ClassicGasHob3D
          position={[0, carcassH / 2 + 0.034, 0.01]}
          widthM={Math.min(0.92, W * 0.85)}
          depthM={Math.min(0.5, D * 0.84)}
        />
      )}

      {/* لاینر LED زیر کابینت هوایی */}
      {hasUnderCabinetLed && (
        <mesh position={[0, -carcassH / 2 - 0.005, D / 2 - 0.05]}>
          <boxGeometry args={[W - 0.04, 0.008, 0.014]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.6} />
        </mesh>
      )}

      {/* پشت‌بند (فیبر ۴/۸ میل، MDF ۱۶/۱۸/۲۰ میل، شیار/فیت/نصب داخل/روکار) */}
      {backType !== 'open' && (
        <mesh position={[0, 0, backZ]} receiveShadow>
          <boxGeometry args={[backW, backH, backThk]} />
          {effBackMatId ? (
            <PbrMaterial id={effBackMatId} fallbackHex={backCol} />
          ) : (
            <meshStandardMaterial
              color={backCol}
              metalness={backType === 'glass_mirror' ? 0.85 : 0.05}
              roughness={backType === 'glass_mirror' ? 0.12 : 0.78}
            />
          )}
        </mesh>
      )}

      {/* درب‌ها یا کشوها با دستگیره و استایل نما (تراز بین ستون‌های جانبی) */}
      <group position={[doorZoneCenterX, 0, D / 2 + doorT / 2 + 0.002]}>
        {(frontType === 'door_double' || frontType === 'glass') && (
          <group>
            <group position={[-doorZoneW / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
              {isClassicRaised || (isGlass && doorStyle !== 'flat') ? (
                <group position={[(doorZoneW - 0.004) / 4, 0, 0]}>
                  <ClassicRaisedPanel3D
                    widthM={(doorZoneW - 0.006) / 2}
                    heightM={carcassH - 0.004}
                    thicknessM={doorT}
                    doorHex={doorColor}
                    patinaHex={accentHex}
                    isGlass={isGlass}
                    glassTintHex={glassTintHex}
                    knobSide="right"
                    knobYRatio={isWall ? -0.34 : 0.32}
                    showKnob={!hideHardware && handleStyle !== 'push' && handleStyle !== 'gola'}
                  />
                </group>
              ) : (
                <>
                  <mesh position={[(doorZoneW - 0.004) / 4, 0, 0]} castShadow>
                    <boxGeometry args={[(doorZoneW - 0.006) / 2, carcassH - 0.004, T]} />
                    {isGlass ? (
                      <meshStandardMaterial
                        color={glassTintHex}
                        transparent
                        opacity={0.52}
                        roughness={0.15}
                      />
                    ) : (
                      <PbrMaterial id={effDoorMatId} fallbackHex={doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                    )}
                  </mesh>
                  {isShaker && !isGlass && (
                    <mesh position={[(doorZoneW - 0.004) / 4, 0, T / 2 + 0.002]}>
                      <boxGeometry args={[(doorZoneW - 0.08) / 2, carcassH - 0.08, 0.004]} />
                      <PbrMaterial id={effDoorMatId} fallbackHex={isTwoTone ? accentHex : doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                    </mesh>
                  )}
                  {isFluted && !isGlass && (
                    <mesh position={[(doorZoneW - 0.004) / 4, 0, T / 2 + 0.002]}>
                      <boxGeometry args={[(doorZoneW - 0.04) / 2, carcassH - 0.03, 0.003]} />
                      <meshStandardMaterial color={accentColor || '#451a03'} roughness={0.75} />
                    </mesh>
                  )}
                  {isGolaTop && !isWall && (
                    <mesh position={[(doorZoneW - 0.004) / 4, carcassH / 2 - 0.012, T / 2 + 0.002]}>
                      <boxGeometry args={[(doorZoneW - 0.01) / 2, 0.022, 0.006]} />
                      <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
                    </mesh>
                  )}
                  {showHandles && (
                    <mesh position={[(doorZoneW - 0.004) / 2 - 0.04, isWall ? -carcassH * 0.35 : carcassH * 0.32, T / 2 + 0.009]}>
                      <boxGeometry args={[0.012, handleStyle === 'knob' ? 0.022 : 0.13, 0.014]} />
                      <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                    </mesh>
                  )}
                </>
              )}
            </group>
            <group position={[doorZoneW / 2 - 0.002, 0, 0]} rotation={[0, rad, 0]}>
              {isClassicRaised || (isGlass && doorStyle !== 'flat') ? (
                <group position={[-(doorZoneW - 0.004) / 4, 0, 0]}>
                  <ClassicRaisedPanel3D
                    widthM={(doorZoneW - 0.006) / 2}
                    heightM={carcassH - 0.004}
                    thicknessM={doorT}
                    doorHex={doorColor}
                    patinaHex={accentHex}
                    isGlass={isGlass}
                    glassTintHex={glassTintHex}
                    knobSide="left"
                    knobYRatio={isWall ? -0.34 : 0.32}
                    showKnob={!hideHardware && handleStyle !== 'push' && handleStyle !== 'gola'}
                  />
                </group>
              ) : (
                <>
                  <mesh position={[-(doorZoneW - 0.004) / 4, 0, 0]} castShadow>
                    <boxGeometry args={[(doorZoneW - 0.006) / 2, carcassH - 0.004, T]} />
                    {isGlass ? (
                      <meshStandardMaterial
                        color={glassTintHex}
                        transparent
                        opacity={0.52}
                        roughness={0.15}
                      />
                    ) : (
                      <PbrMaterial id={effDoorMatId} fallbackHex={doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                    )}
                  </mesh>
                  {isShaker && !isGlass && (
                    <mesh position={[-(doorZoneW - 0.004) / 4, 0, T / 2 + 0.002]}>
                      <boxGeometry args={[(doorZoneW - 0.08) / 2, carcassH - 0.08, 0.004]} />
                      <PbrMaterial id={effDoorMatId} fallbackHex={isTwoTone ? accentHex : doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                    </mesh>
                  )}
                  {isGolaTop && !isWall && (
                    <mesh position={[-(doorZoneW - 0.004) / 4, carcassH / 2 - 0.012, T / 2 + 0.002]}>
                      <boxGeometry args={[(doorZoneW - 0.01) / 2, 0.022, 0.006]} />
                      <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
                    </mesh>
                  )}
                  {showHandles && (
                    <mesh position={[-(doorZoneW - 0.004) / 2 + 0.04, isWall ? -carcassH * 0.35 : carcassH * 0.32, T / 2 + 0.009]}>
                      <boxGeometry args={[0.012, handleStyle === 'knob' ? 0.022 : 0.13, 0.014]} />
                      <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                    </mesh>
                  )}
                </>
              )}
            </group>
          </group>
        )}

        {frontType === 'combo' && (
          <group>
            <group position={[0, carcassH / 2 - (carcassH * 0.24) / 2 - 0.002, slideZ * 0.7]}>
              {isClassicRaised ? (
                <ClassicRaisedPanel3D
                  widthM={doorZoneW - 0.004}
                  heightM={carcassH * 0.24}
                  thicknessM={doorT}
                  doorHex={doorColor}
                  patinaHex={accentHex}
                  knobSide="center"
                  showKnob={showHandles}
                />
              ) : (
                <mesh castShadow>
                  <boxGeometry args={[doorZoneW - 0.004, carcassH * 0.24, doorT]} />
                  <PbrMaterial id={effDoorMatId} fallbackHex={doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                </mesh>
              )}
            </group>
            <group position={[-doorZoneW / 2 + 0.002, -(carcassH * 0.24) / 2 - 0.002, 0]} rotation={[0, -rad, 0]}>
              <group position={[(doorZoneW - 0.004) / 2, 0, 0]}>
                {isClassicRaised ? (
                  <ClassicRaisedPanel3D
                    widthM={doorZoneW - 0.004}
                    heightM={carcassH * 0.75}
                    thicknessM={doorT}
                    doorHex={doorColor}
                    patinaHex={accentHex}
                    knobSide="right"
                    showKnob={showHandles}
                  />
                ) : (
                  <mesh castShadow>
                    <boxGeometry args={[doorZoneW - 0.004, carcassH * 0.75, doorT]} />
                    <PbrMaterial id={effDoorMatId} fallbackHex={doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                  </mesh>
                )}
              </group>
            </group>
          </group>
        )}

        {frontType === 'door_single' && doorSwing === 'right' && (
          <group position={[doorZoneW / 2 - 0.002, 0, 0]} rotation={[0, rad, 0]}>
            {isClassicRaised ? (
              <group position={[-(doorZoneW - 0.004) / 2, 0, 0]}>
                <ClassicRaisedPanel3D
                  widthM={doorZoneW - 0.004}
                  heightM={carcassH - 0.004}
                  thicknessM={doorT}
                  doorHex={po.door?.colorHex || doorColor}
                  patinaHex={accentHex}
                  knobSide="left"
                  knobYRatio={isWall ? -0.34 : 0.32}
                  showKnob={showHandles}
                />
              </group>
            ) : (
              <>
                <mesh position={[-(doorZoneW - 0.004) / 2, 0, 0]} castShadow>
                  <boxGeometry args={[doorZoneW - 0.004, carcassH - 0.004, doorT]} />
                  <PbrMaterial id={effDoorMatId} fallbackHex={po.door?.colorHex || doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                </mesh>
                {showHandles && (
                  <mesh position={[-(doorZoneW - 0.045), isWall ? -carcassH * 0.35 : carcassH * 0.32, doorT / 2 + 0.009]}>
                    <boxGeometry args={[0.012, handleStyle === 'knob' ? 0.022 : 0.13, 0.014]} />
                    <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                  </mesh>
                )}
              </>
            )}
          </group>
        )}

        {frontType === 'door_single' && (doorSwing === 'lift_blum' || doorSwing === 'lift_gas') && (
          <group position={[0, carcassH / 2 - 0.002, 0]} rotation={[-rad, 0, 0]}>
            {isClassicRaised ? (
              <group position={[0, -(carcassH - 0.004) / 2, 0]}>
                <ClassicRaisedPanel3D
                  widthM={doorZoneW - 0.004}
                  heightM={carcassH - 0.004}
                  thicknessM={doorT}
                  doorHex={po.door?.colorHex || doorColor}
                  patinaHex={accentHex}
                  knobSide="center"
                  showKnob={showHandles}
                />
              </group>
            ) : (
              <>
                <mesh position={[0, -(carcassH - 0.004) / 2, 0]} castShadow>
                  <boxGeometry args={[doorZoneW - 0.004, carcassH - 0.004, doorT]} />
                  <PbrMaterial id={effDoorMatId} fallbackHex={po.door?.colorHex || doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                </mesh>
                {showHandles && (
                  <mesh position={[0, -(carcassH - 0.045), doorT / 2 + 0.009]}>
                    <boxGeometry args={[handleStyle === 'knob' ? 0.022 : Math.min(0.22, doorZoneW * 0.3), 0.012, 0.014]} />
                    <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                  </mesh>
                )}
              </>
            )}
          </group>
        )}

        {frontType === 'door_single' && doorSwing !== 'right' && doorSwing !== 'lift_blum' && doorSwing !== 'lift_gas' && (
          <group position={[-doorZoneW / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
            {isClassicRaised ? (
              <group position={[(doorZoneW - 0.004) / 2, 0, 0]}>
                <ClassicRaisedPanel3D
                  widthM={doorZoneW - 0.004}
                  heightM={carcassH - 0.004}
                  thicknessM={doorT}
                  doorHex={po.door?.colorHex || doorColor}
                  patinaHex={accentHex}
                  knobSide="right"
                  knobYRatio={isWall ? -0.34 : 0.32}
                  showKnob={showHandles}
                />
              </group>
            ) : (
              <>
                <mesh position={[(doorZoneW - 0.004) / 2, 0, 0]} castShadow>
                  <boxGeometry args={[doorZoneW - 0.004, carcassH - 0.004, doorT]} />
                  <PbrMaterial id={effDoorMatId} fallbackHex={po.door?.colorHex || doorColor} kindOverride={effDoorKind} grainDirection={grainDirection} />
                </mesh>
                {showHandles && (
                  <mesh position={[doorZoneW - 0.045, isWall ? -carcassH * 0.35 : carcassH * 0.32, doorT / 2 + 0.009]}>
                    <boxGeometry args={[0.012, handleStyle === 'knob' ? 0.022 : 0.13, 0.014]} />
                    <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                  </mesh>
                )}
              </>
            )}
          </group>
        )}

        {frontType === 'drawers' && (
          <group>
            {Array.from({ length: drawerCount }).map((_, dIdx) => {
              const singleH = (carcassH - (drawerCount - 1) * 0.004) / drawerCount;
              const dY = carcassH / 2 - singleH / 2 - dIdx * (singleH + 0.004);
              const drwHex = isTwoTone && dIdx === 0 ? accentHex : doorColor;
              return (
                <group key={dIdx} position={[0, dY, slideZ * (1 - dIdx * 0.2)]}>
                  {isClassicRaised ? (
                    <ClassicRaisedPanel3D
                      widthM={doorZoneW - 0.004}
                      heightM={singleH}
                      thicknessM={doorT}
                      doorHex={doorColor}
                      patinaHex={accentHex}
                      knobSide="center"
                      showKnob={showHandles}
                    />
                  ) : (
                    <>
                      <mesh castShadow>
                        <boxGeometry args={[doorZoneW - 0.004, singleH, T]} />
                        <PbrMaterial id={isTwoTone && dIdx === 0 ? null : effDoorMatId} fallbackHex={drwHex} kindOverride={effDoorKind} grainDirection={grainDirection} />
                      </mesh>
                      {isGolaTop && (
                        <mesh position={[0, singleH / 2 - 0.01, T / 2 + 0.002]}>
                          <boxGeometry args={[doorZoneW - 0.01, 0.016, 0.005]} />
                          <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
                        </mesh>
                      )}
                      {showHandles && (
                        <mesh position={[0, singleH * 0.22, T / 2 + 0.009]}>
                          <boxGeometry args={[handleStyle === 'knob' ? 0.022 : Math.min(0.22, doorZoneW * 0.3), 0.012, 0.014]} />
                          <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                        </mesh>
                      )}
                    </>
                  )}
                </group>
              );
            })}
          </group>
        )}
      </group>
    </group>
  );
}

export default KitchenWallLayout3D;
