import { cutPanelSolid, profileSolid, validProfile } from './profile-solid';
import { guideLoops } from './offset-profile';
import {bendGeometry} from './room-motion';
import * as THREE from 'three';
import type {
  AssemblyPlacement3D,
  CanonicalBomItem,
  CanonicalOrderPlan,
  CompiledStudioRow,
  CurveDevelopmentSnapshot,
  FaceFeatureOp,
  GrainAxis3D,
  IndependentAccessory,
  JointAnchor3D,
  JointKind3D,
  ParametricAssemblySpec,
  RectFilletedSolveResult,
  RectFilletedSpec,
  ResolvedFaceCanvas,
  ResolvedFaceZone,
  SolvedFaceFeaturesResult,
  StaveSurfaceSpec,
  StudioColumnRowSpec,
  StudioCompositeProjectSpec,
  StudioDraft,
  StudioFlatPanelSpec,
  StudioRow,
} from '@warehouse-os/wood-engine';
import {
  buildRectFilletedColumnPlacements3D,
  solveFaceCanvas,
  solveFaceFeatures,
  solvePositiveVolumes,
  solveRectFilleted,
  solveSurfaceSpec,
} from '@warehouse-os/wood-engine';
import type { NormalizedPanelDoubling } from '@warehouse-os/wood-engine';
import {
  resolveEffectiveDoorVisuals,
  resolveRowDoublingVisuals,
  resolveRowOrFaceMiterVisuals,
  type EffectiveMiterVisuals,
} from './catalog-model-canvas';
import { findStandardColor } from '@/lib/ral-colors';
import { isRowHiddenInScene, isScenePartHidden } from './scene-visibility';
import { ROW_ISOLATION_PART_KEY } from './scene-part-labels';

export type Viewer3DDisplayMode = 'finished' | 'engineering' | 'exploded';
export type Viewer3DRowScope = 'active_row' | 'whole_order';
export type Viewer3DCameraPreset = 'front' | 'back' | 'isometric' | 'top';
export type Viewer3DCurveOrientation = 'horizontal' | 'vertical_arch';

export interface ScenePairPartMatch {
  rowId: string;
  partKey: string;
  partId: string | null;
  faceId: string | null;
}

export interface SceneVisibilityOptions {
  hiddenPartKeys?: ReadonlySet<string>;
  isolatedPartKey?: string | null;
  /** When set, isolation only keeps `isolatedPartKey` inside this row (other rows hidden). */
  isolatedRowId?: string | null;
  xrayBody?: boolean;
  pairPartA?: ScenePairPartMatch | null;
  pairPartB?: ScenePairPartMatch | null;
  pairOtherParts?: ReadonlyArray<ScenePairPartMatch> | null;
  collidingPartIds?: ReadonlySet<string> | null;
}

export interface StudioSceneBuildOptions {
  scope?: Viewer3DRowScope;
  activeRowId?: string | null;
  activeFaceId?: string | null;
  displayMode?: Viewer3DDisplayMode;
  explosionPct?: number;
  rowGapMm?: number;
  draft?: StudioDraft;
  curveOrientation?: Viewer3DCurveOrientation;
}

export function resolveDefaultCurveOrientation(
  compiledRow: CompiledStudioRow,
  draft?: StudioDraft,
): Viewer3DCurveOrientation {
  if (compiledRow.kind !== 'CURVE_ARCH') return 'horizontal';
  const draftRow = draft?.rows.find(r => r.studioRowId === compiledRow.studioRowId);
  if (draftRow?.kind === 'CURVE_ARCH') {
    const spec = (draftRow.spec as { curveArchSpec?: { kind?: string } } | undefined)?.curveArchSpec;
    if (spec?.kind === 'CONCAVE_ARCH' || spec?.kind === 'ARCHED_PANEL') {
      return 'vertical_arch';
    }
  }
  const label = `${compiledRow.label ?? ''}`.toUpperCase();
  if (/طاق|کافی|هود|ARCH|HOOD/.test(label)) {
    return 'vertical_arch';
  }
  return 'horizontal';
}

export interface BuiltStudioScene {
  scene: THREE.Scene;
  rootGroup: THREE.Group;
  rowGroups: THREE.Group[];
  placementCount: number;
  componentCount: number;
  bounds: THREE.Box3;
  boundsCenter: THREE.Vector3;
  boundsSize: THREE.Vector3;
}

const JOINT_COLORS: Record<JointKind3D, number> = {
  HINGE_CUP: 0xf59e0b,
  MITER: 0xef4444,
  BUTT: 0x3b82f6,
  BULKHEAD: 0x10b981,
  RIB: 0x06b6d4,
  STUD: 0x8b5cf6,
  SEAM: 0xec4899,
};

const TEXTURE_MAP_KEYS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'specularMap',
] as const;

function disposeMaterialAndTextures(material: THREE.Material): void {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_MAP_KEYS) {
    const tex = matRecord[key];
    if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
      (tex as THREE.Texture).dispose();
    }
  }
  material.dispose();
}

export function disposeThreeHierarchy(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse(obj => {
    const meshLike = obj as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (meshLike.geometry && typeof meshLike.geometry.dispose === 'function') {
      geometries.add(meshLike.geometry);
    }
    if (meshLike.material) {
      if (Array.isArray(meshLike.material)) {
        for (const m of meshLike.material) {
          if (m && typeof m.dispose === 'function') materials.add(m);
        }
      } else if (typeof meshLike.material.dispose === 'function') {
        materials.add(meshLike.material);
      }
    }
  });

  for (const geom of geometries) {
    geom.dispose();
  }
  for (const mat of materials) {
    disposeMaterialAndTextures(mat);
  }

  while (root.children.length > 0) {
    root.remove(root.children[0]!);
  }
}

let canvas2dSupported: boolean | null = null;

function createGrainTexture(grainAxis: GrainAxis3D): THREE.CanvasTexture | null {
  if (grainAxis === 'NONE' || typeof document === 'undefined' || canvas2dSupported === false) {
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas2dSupported = false;
      return null;
    }
    canvas2dSupported = true;

    ctx.fillStyle = '#d9be94';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = 'rgba(130, 92, 46, 0.25)';
    ctx.lineWidth = 1;

    for (let i = 4; i < 64; i += 6) {
      ctx.beginPath();
      if (grainAxis === 'X') {
        ctx.moveTo(0, i);
        ctx.lineTo(64, i + ((i % 12 === 4) ? 1 : -1));
      } else {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + ((i % 12 === 4) ? 1 : -1), 64);
      }
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return null;
  }
}

function resolveBaseColor(placement: AssemblyPlacement3D, bomItem?: CanonicalBomItem): number {
  if (placement.materialRole === 'HIDDEN_SUBSTRUCTURE') {
    return 0x64748b;
  }
  if (placement.materialRole === 'LAMINATION_CORE') {
    return 0xa16207;
  }
  const finish = bomItem?.finish?.trim() ?? '';
  if (finish) {
    if (/^#[0-9a-f]{6}$/i.test(finish)) {
      return parseInt(finish.slice(1), 16);
    }
    const matchedRal = findStandardColor(finish);
    if (matchedRal?.hex) {
      return parseInt(matchedRal.hex.replace('#', ''), 16);
    }
    const lower = finish.toLowerCase();
    if (lower.includes('walnut')) return 0x6b4423;
    if (lower.includes('ral') || lower.includes('lacquer') || lower.includes('poly')) {
      return 0xe2e8f0;
    }
  }
  return 0xd6b88d;
}

export function buildPolygonPlateGeometry(
  vertices: ReadonlyArray<{ xMm: number; yMm: number }>,
  thicknessMm: number,
): THREE.ExtrudeGeometry {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of vertices) {
    if (v.xMm < minX) minX = v.xMm;
    if (v.xMm > maxX) maxX = v.xMm;
    if (v.yMm < minY) minY = v.yMm;
    if (v.yMm > maxY) maxY = v.yMm;
  }
  const plateCx = (minX + maxX) / 2;
  const plateCy = (minY + maxY) / 2;
  const shape = new THREE.Shape();
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i]!;
    const lx = v.xMm - plateCx;
    const ly = v.yMm - plateCy;
    if (i === 0) shape.moveTo(lx, ly);
    else shape.lineTo(lx, ly);
  }
  shape.closePath();

  const safeDepth = Math.max(0.5, thicknessMm);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: safeDepth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geom.translate(0, 0, -safeDepth / 2);
  geom.computeVertexNormals();
  return geom;
}

function sampleArchCurvePoints(opts: {
  chordMm: number;
  sagittaMm: number;
  archShape?: string;
  segments?: number;
}): Array<{ x: number; y: number }> {
  const segs = Math.max(12, opts.segments ?? 24);
  const chord = Math.max(40, opts.chordMm);
  const sag = Math.max(10, opts.sagittaMm);
  const pts: Array<{ x: number; y: number }> = [];
  if (opts.archShape === 'LEFT_ASYMMETRIC' || opts.archShape === 'RIGHT_ASYMMETRIC') {
    const peakBias = opts.archShape === 'LEFT_ASYMMETRIC' ? 0.34 : 0.66;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = -chord / 2 + t * chord;
      const shifted = t <= peakBias
        ? (t / peakBias) * 0.5
        : 0.5 + ((t - peakBias) / (1 - peakBias)) * 0.5;
      const y = sag * Math.sin(shifted * Math.PI);
      pts.push({ x, y });
    }
    return pts;
  }
  const r = (chord * chord) / (8 * sag) + sag / 2;
  const halfAngle = Math.asin(Math.min(1, chord / (2 * r)));
  const yCenter = sag - r;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const theta = -halfAngle + t * (2 * halfAngle);
    const x = r * Math.sin(theta);
    const y = yCenter + r * Math.cos(theta);
    pts.push({ x, y: Math.max(0, y) });
  }
  return pts;
}

function buildArchFasciaGeometry(opts: {
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  chordMm: number;
  sagittaMm: number;
  archShape?: string;
}): THREE.BufferGeometry {
  const halfW = opts.widthMm / 2;
  const halfH = opts.heightMm / 2;
  const chord = Math.min(opts.widthMm - 4, Math.max(40, opts.chordMm));
  const sag = Math.min(opts.heightMm - 20, Math.max(10, opts.sagittaMm));
  const archPts = sampleArchCurvePoints({ chordMm: chord, sagittaMm: sag, archShape: opts.archShape, segments: 24 });

  const shape = new THREE.Shape();
  shape.moveTo(-halfW, -halfH);
  if (chord / 2 < halfW - 1) {
    shape.lineTo(-chord / 2, -halfH);
  }
  for (const pt of archPts) {
    shape.lineTo(pt.x, -halfH + pt.y);
  }
  if (chord / 2 < halfW - 1) {
    shape.lineTo(halfW, -halfH);
  }
  shape.lineTo(halfW, halfH);
  shape.lineTo(-halfW, halfH);
  shape.closePath();

  const safeDepth = Math.max(1, opts.thicknessMm);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: safeDepth,
    bevelEnabled: false,
    curveSegments: 16,
  });
  geom.translate(0, 0, -safeDepth / 2);
  geom.computeVertexNormals();
  return geom;
}

function buildArchSoffitGeometry(opts: {
  chordMm: number;
  sagittaMm: number;
  depthMm: number;
  thicknessMm: number;
  archShape?: string;
}): THREE.BufferGeometry {
  const pts = sampleArchCurvePoints({
    chordMm: opts.chordMm,
    sagittaMm: opts.sagittaMm,
    archShape: opts.archShape,
    segments: 24,
  });
  const halfD = opts.depthMm / 2;
  const t = Math.max(2, opts.thicknessMm);
  const yOffset = -opts.sagittaMm / 2;

  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    // Outward normal (upward into fascia)
    const nx = -ty / len;
    const ny = tx / len;
    const xIn = p.x;
    const yIn = p.y + yOffset;
    const xOut = p.x + nx * t;
    const yOut = p.y + ny * t + yOffset;
    positions.push(xIn, yIn, halfD, xIn, yIn, -halfD, xOut, yOut, halfD, xOut, yOut, -halfD);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
    indices.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);
    indices.push(a, a + 2, b, b, a + 2, b + 2);
    indices.push(a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
  }
  indices.push(0, 1, 2, 2, 1, 3);
  const last = (pts.length - 1) * 4;
  indices.push(last, last + 2, last + 1, last + 2, last + 3, last + 1);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildParametricCurvedWallGeometry(opts: {
  radiusMm: number;
  sweepDeg: number;
  heightMm: number;
  thicknessMm: number;
  depthMm: number;
  side: 'LEFT' | 'RIGHT';
}): THREE.BufferGeometry {
  const segCount = 20;
  const rOuter = Math.max(20, opts.radiusMm);
  const t = Math.max(4, Math.min(rOuter - 4, opts.thicknessMm));
  const rInner = rOuter - t;
  const sweepRad = (Math.min(180, Math.max(30, opts.sweepDeg)) * Math.PI) / 180;
  const halfH = opts.heightMm / 2;
  const halfD = opts.depthMm / 2;
  const isLeft = opts.side === 'LEFT';
  const signX = isLeft ? 1 : -1;

  // Build plan profile in XZ around local center (0, 0), height along Y:
  // Front-outer edge starts at rear (z = -halfD, x = -signX * rOuter/2), goes straight forward to z = halfD - rOuter,
  // then sweeps an arc curving inward to (x = +signX * rOuter/2, z = halfD)
  const centerArcX = signX * (rOuter / 2);
  const centerArcZ = halfD - rOuter;
  const outerPts: Array<{ x: number; z: number }> = [{ x: -signX * (rOuter / 2), z: -halfD }];
  const innerPts: Array<{ x: number; z: number }> = [{ x: -signX * (rOuter / 2) + signX * t, z: -halfD }];

  for (let i = 0; i <= segCount; i++) {
    const theta = (i / segCount) * sweepRad;
    const ox = centerArcX - signX * rOuter * Math.cos(theta);
    const oz = centerArcZ + rOuter * Math.sin(theta);
    const ix = centerArcX - signX * rInner * Math.cos(theta);
    const iz = centerArcZ + rInner * Math.sin(theta);
    outerPts.push({ x: ox, z: oz });
    innerPts.push({ x: ix, z: iz });
  }

  const shape = new THREE.Shape();
  shape.moveTo(outerPts[0]!.x, -outerPts[0]!.z);
  for (let i = 1; i < outerPts.length; i++) {
    shape.lineTo(outerPts[i]!.x, -outerPts[i]!.z);
  }
  for (let i = innerPts.length - 1; i >= 0; i--) {
    shape.lineTo(innerPts[i]!.x, -innerPts[i]!.z);
  }
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(10, opts.heightMm),
    bevelEnabled: false,
    curveSegments: 1,
  });
  geom.translate(0, 0, -halfH);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function buildCurvedSkinGeometry(opts: {
  radiusMm: number;
  sweepDeg: number;
  startFrac: number;
  endFrac: number;
  heightMm: number;
  thicknessMm: number;
  segments?: number;
}): THREE.BufferGeometry {
  const segCount = Math.max(8, opts.segments ?? 24);
  const fullSweepRad = (Math.max(1, opts.sweepDeg) * Math.PI) / 180;
  const startTheta = (opts.startFrac - 0.5) * fullSweepRad;
  const endTheta = (opts.endFrac - 0.5) * fullSweepRad;
  const halfH = opts.heightMm / 2;
  const halfT = opts.thicknessMm / 2;
  const rInner = Math.max(1, opts.radiusMm - halfT);
  const rOuter = opts.radiusMm + halfT;

  const positions: number[] = [];
  const indices: number[] = [];

  // Local origin sits at the arc center point (theta=0 on neutral radius) => (x=0, z=0)
  // World point on circle centered at (0, -radiusMm) in local XZ:
  // x = r * sin(theta), z = r * cos(theta) - radiusMm
  for (let i = 0; i <= segCount; i++) {
    const t = i / segCount;
    const theta = startTheta + t * (endTheta - startTheta);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // 4 vertices per ring: outer-top, outer-bottom, inner-top, inner-bottom
    positions.push(rOuter * sinT, halfH, rOuter * cosT - opts.radiusMm);
    positions.push(rOuter * sinT, -halfH, rOuter * cosT - opts.radiusMm);
    positions.push(rInner * sinT, halfH, rInner * cosT - opts.radiusMm);
    positions.push(rInner * sinT, -halfH, rInner * cosT - opts.radiusMm);
  }

  for (let i = 0; i < segCount; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Outer face
    indices.push(a, a + 1, b);
    indices.push(b, a + 1, b + 1);
    // Inner face
    indices.push(a + 2, b + 2, a + 3);
    indices.push(b + 2, b + 3, a + 3);
    // Top cap
    indices.push(a, b, a + 2);
    indices.push(b, b + 2, a + 2);
    // Bottom cap
    indices.push(a + 1, a + 3, b + 1);
    indices.push(b + 1, a + 3, b + 3);
  }

  // Start cap
  indices.push(0, 2, 1);
  indices.push(2, 3, 1);
  // End cap
  const last = segCount * 4;
  indices.push(last, last + 1, last + 2);
  indices.push(last + 2, last + 1, last + 3);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildCurvedRibGeometry(opts: {
  ribRadiusMm: number;
  sweepDeg: number;
  thicknessMm: number;
  curvatureDirection: 'CONCAVE' | 'CONVEX';
  arcSign: 1 | -1;
}): THREE.BufferGeometry {
  const halfSweep = ((Math.max(5, Math.min(350, opts.sweepDeg)) * Math.PI) / 180) / 2;
  const rBase = Math.max(10, opts.ribRadiusMm);
  const ribDepth = Math.max(45, Math.min(90, rBase * 0.22));
  const rInner = opts.curvatureDirection === 'CONCAVE' ? rBase : Math.max(8, rBase - ribDepth);
  const rOuter = opts.curvatureDirection === 'CONCAVE' ? rBase + ribDepth : rBase;
  const shape = new THREE.Shape();
  const steps = 24;

  // Under placement position.z = arcSign * 0.5 * rBase and rotation.x = -PI/2:
  // world_z = z_pos - local_y. Setting local_y = arcSign * (0.5 * rBase - r * cos(theta))
  // yields world_z = arcSign * r * cos(theta), matching curved skins and vertical studs identically.
  for (let i = 0; i <= steps; i++) {
    const theta = -halfSweep + (i / steps) * (2 * halfSweep);
    const x = rOuter * Math.sin(theta);
    const y = opts.arcSign * (0.5 * rBase - rOuter * Math.cos(theta));
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const theta = -halfSweep + (i / steps) * (2 * halfSweep);
    const x = rInner * Math.sin(theta);
    const y = opts.arcSign * (0.5 * rBase - rInner * Math.cos(theta));
    shape.lineTo(x, y);
  }
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: opts.thicknessMm,
    bevelEnabled: false,
    curveSegments: 16,
  });
  extrude.translate(0, 0, -opts.thicknessMm / 2);
  extrude.computeVertexNormals();
  return extrude;
}

function addMiterBevelGraphicsToGroup(
  parent: THREE.Group,
  dimsMm: { widthMm: number; heightMm: number; depthMm: number },
  originOffset: THREE.Vector3,
  miter: EffectiveMiterVisuals,
): void {
  if (!miter.enabled) return;
  const bevelGroup = new THREE.Group();
  bevelGroup.name = 'miter-bevel-graphics';
  bevelGroup.userData = { isMiterBevelGraphic: true };

  const bevelDepth = Math.min(dimsMm.depthMm * 0.9, 14);
  const bevelBand = Math.min(Math.max(8, bevelDepth * 0.8), dimsMm.widthMm * 0.25, dimsMm.heightMm * 0.25);
  const frontMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.4,
    metalness: 0.12,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.4,
    metalness: 0.12,
  });
  const frontLineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24 });
  const backLineMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc });
  const zFace = originOffset.z + dimsMm.depthMm / 2 + 0.5;
  const zBack = originOffset.z - dimsMm.depthMm / 2 - 0.5;

  const addBevelEdge = (w: number, h: number, x: number, y: number, isBack: boolean) => {
    const stripGeom = new THREE.BoxGeometry(w, h, 2.5);
    const stripMesh = new THREE.Mesh(stripGeom, isBack ? backMat : frontMat);
    stripMesh.position.set(x, y, isBack ? zBack : zFace);
    bevelGroup.add(stripMesh);

    const zStart = isBack ? zFace : zBack;
    const zEnd = isBack ? zBack : zFace;
    const pts = [
      new THREE.Vector3(x - w / 2, y - h / 2, zStart),
      new THREE.Vector3(x - w / 2, y - h / 2, zEnd),
      new THREE.Vector3(x + w / 2, y + h / 2, zEnd),
      new THREE.Vector3(x + w / 2, y + h / 2, zStart),
    ];
    bevelGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), isBack ? backLineMat : frontLineMat));
  };

  if (miter.front.left) {
    addBevelEdge(bevelBand, dimsMm.heightMm, originOffset.x - dimsMm.widthMm / 2 + bevelBand / 2, originOffset.y, false);
  }
  if (miter.front.right) {
    addBevelEdge(bevelBand, dimsMm.heightMm, originOffset.x + dimsMm.widthMm / 2 - bevelBand / 2, originOffset.y, false);
  }
  if (miter.front.top) {
    addBevelEdge(dimsMm.widthMm, bevelBand, originOffset.x, originOffset.y + dimsMm.heightMm / 2 - bevelBand / 2, false);
  }
  if (miter.front.bottom) {
    addBevelEdge(dimsMm.widthMm, bevelBand, originOffset.x, originOffset.y - dimsMm.heightMm / 2 + bevelBand / 2, false);
  }

  if (miter.back.left) {
    addBevelEdge(bevelBand, dimsMm.heightMm, originOffset.x - dimsMm.widthMm / 2 + bevelBand / 2, originOffset.y, true);
  }
  if (miter.back.right) {
    addBevelEdge(bevelBand, dimsMm.heightMm, originOffset.x + dimsMm.widthMm / 2 - bevelBand / 2, originOffset.y, true);
  }
  if (miter.back.top) {
    addBevelEdge(dimsMm.widthMm, bevelBand, originOffset.x, originOffset.y + dimsMm.heightMm / 2 - bevelBand / 2, true);
  }
  if (miter.back.bottom) {
    addBevelEdge(dimsMm.widthMm, bevelBand, originOffset.x, originOffset.y - dimsMm.heightMm / 2 + bevelBand / 2, true);
  }

  parent.add(bevelGroup);
}

function addDoublingSubLayersToGroup(
  parent: THREE.Group,
  dimsMm: { widthMm: number; heightMm: number; depthMm: number },
  originOffset: THREE.Vector3,
  dbl: NormalizedPanelDoubling,
): void {
  if (dbl.mode === 'NONE') return;
  const dblGroup = new THREE.Group();
  dblGroup.name = 'doubling-sub-layers';
  dblGroup.userData = { isDoublingSubLayerGroup: true };

  const matDouble = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    roughness: 0.65,
    metalness: 0.05,
    transparent: true,
    opacity: 0.85,
  });
  const matTriple = new THREE.MeshStandardMaterial({
    color: 0x8b5cf6,
    roughness: 0.65,
    metalness: 0.05,
    transparent: true,
    opacity: 0.85,
  });

  const baseBackZ = originOffset.z - dimsMm.depthMm / 2;

  if (dbl.mode === 'FULL_LAMINATION') {
    let cursorZ = baseBackZ;
    for (let i = 0; i < dbl.defaultLayerThicknessesMm.length; i++) {
      const tMm = dbl.defaultLayerThicknessesMm[i]!;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(dimsMm.widthMm, dimsMm.heightMm, tMm),
        i >= 1 ? matTriple : matDouble,
      );
      mesh.position.set(originOffset.x, originOffset.y, cursorZ - tMm / 2);
      mesh.userData = { isDoublingSubLayer: true, layerIndex: i + 2, thicknessMm: tMm };
      dblGroup.add(mesh);
      cursorZ -= tMm;
    }
    parent.add(dblGroup);
    return;
  }

  // EDGE_STRIP mode
  const horizDeduct =
    dbl.cornerJoint === 'BUTT'
      ? (dbl.edges.L1.enabled ? dbl.edges.L1.depthMm : 0) +
        (dbl.edges.L2.enabled ? dbl.edges.L2.depthMm : 0)
      : 0;
  const leftOffset =
    dbl.cornerJoint === 'BUTT' && dbl.edges.L1.enabled ? dbl.edges.L1.depthMm : 0;
  const rightOffset =
    dbl.cornerJoint === 'BUTT' && dbl.edges.L2.enabled ? dbl.edges.L2.depthMm : 0;

  for (const edgeKey of ['L1', 'L2', 'W1', 'W2'] as const) {
    const edge = dbl.edges[edgeKey];
    if (!edge.enabled) continue;
    let cursorZ = baseBackZ;
    for (let i = 0; i < edge.layerThicknessesMm.length; i++) {
      const tMm = edge.layerThicknessesMm[i]!;
      let boxW = edge.depthMm;
      let boxH = dimsMm.heightMm;
      let posX = originOffset.x;
      let posY = originOffset.y;

      if (edgeKey === 'L1') {
        boxW = Math.min(dimsMm.widthMm, edge.depthMm);
        boxH = dimsMm.heightMm;
        posX = originOffset.x - dimsMm.widthMm / 2 + boxW / 2;
      } else if (edgeKey === 'L2') {
        boxW = Math.min(dimsMm.widthMm, edge.depthMm);
        boxH = dimsMm.heightMm;
        posX = originOffset.x + dimsMm.widthMm / 2 - boxW / 2;
      } else if (edgeKey === 'W1') {
        boxW = Math.max(10, dimsMm.widthMm - horizDeduct);
        boxH = Math.min(dimsMm.heightMm, edge.depthMm);
        posX = originOffset.x + (leftOffset - rightOffset) / 2;
        posY = originOffset.y + dimsMm.heightMm / 2 - boxH / 2;
      } else {
        boxW = Math.max(10, dimsMm.widthMm - horizDeduct);
        boxH = Math.min(dimsMm.heightMm, edge.depthMm);
        posX = originOffset.x + (leftOffset - rightOffset) / 2;
        posY = originOffset.y - dimsMm.heightMm / 2 + boxH / 2;
      }

      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(boxW, boxH, tMm),
        i >= 1 ? matTriple : matDouble,
      );
      mesh.position.set(posX, posY, cursorZ - tMm / 2);
      mesh.userData = {
        isDoublingSubLayer: true,
        edge: edgeKey,
        layerIndex: i + 2,
        thicknessMm: tMm,
        depthMm: edge.depthMm,
      };
      dblGroup.add(mesh);
      cursorZ -= tMm;
    }
  }

  parent.add(dblGroup);
}

function addCanvasOutlinesToGroup(
  parent: THREE.Group,
  canvas: ResolvedFaceCanvas,
  dimsMm: { widthMm: number; heightMm: number; depthMm: number },
  glassPattern: string = 'none',
): void {
  const canvasGroup = new THREE.Group();
  canvasGroup.name = `face-canvas-${canvas.faceId}`;
  canvasGroup.userData = {
    canvasOutline: true,
    faceId: canvas.faceId,
  };

  const zFront = dimsMm.depthMm / 2 + 0.6;
  const faceW = canvas.faceWidthMm;
  const faceH = canvas.faceHeightMm;

  const addRectOutline = (
    xMm: number,
    yMm: number,
    wMm: number,
    hMm: number,
    color: number,
    zOffset = zFront,
    tag?: string,
  ) => {
    const x0 = xMm - faceW / 2;
    const x1 = xMm + wMm - faceW / 2;
    const yTop = faceH / 2 - yMm;
    const yBot = faceH / 2 - (yMm + hMm);
    const pts = [
      new THREE.Vector3(x0, yTop, zOffset),
      new THREE.Vector3(x1, yTop, zOffset),
      new THREE.Vector3(x1, yBot, zOffset),
      new THREE.Vector3(x0, yBot, zOffset),
      new THREE.Vector3(x0, yTop, zOffset),
    ];
    const lineGeom = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({ color });
    const line = new THREE.Line(lineGeom, lineMat);
    if (tag) line.userData.zoneTag = tag;
    canvasGroup.add(line);
  };

  // Inner CNC frame
  addRectOutline(
    canvas.innerFrame.xMm,
    canvas.innerFrame.yMm,
    canvas.innerFrame.widthMm,
    canvas.innerFrame.heightMm,
    0x38bdf8,
    zFront,
    'innerFrame',
  );

  // Dividers
  for (let i = 0; i < canvas.dividers.length; i++) {
    const d = canvas.dividers[i]!;
    if (d.widthMm > 0 && d.heightMm > 0) {
      addRectOutline(d.xMm, d.yMm, d.widthMm, d.heightMm, 0x38bdf8, zFront + 0.2, `divider-${i}`);
    }
  }

  // Zones (recursive) — real 3D relief & architectural profile meshes/lines
  const walkZones = (zones: readonly ResolvedFaceZone[]) => {
    for (const z of zones) {
      const color =
        z.profile === 'FLAT' ? 0x64748b : z.profile === 'GLASS' ? 0x38bdf8 : 0xf97316;
      addRectOutline(z.xMm, z.yMm, z.widthMm, z.heightMm, color, zFront + 0.4, z.id);

      const cx = z.xMm + z.widthMm / 2 - faceW / 2;
      const cy = faceH / 2 - (z.yMm + z.heightMm / 2);

      if (z.profile === 'GLASS') {
        const glassMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.max(4, z.widthMm - 4), Math.max(4, z.heightMm - 4)),
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.32,
            roughness: 0.15,
            metalness: 0.25,
            side: THREE.DoubleSide,
          }),
        );
        glassMesh.position.set(cx, cy, zFront + 0.3);
        canvasGroup.add(glassMesh);

        const gp = glassPattern !== 'none' ? glassPattern : '1x1';
        const [rS, cS] = gp.split('x');
        const rN = Math.max(1, Number(rS ?? 1));
        const cN = Math.max(1, Number(cS ?? 1));
        for (let ci = 1; ci < cN; ci++) {
          const barX = z.xMm + (ci * z.widthMm) / cN - faceW / 2;
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(10, Math.max(4, z.heightMm), 2),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 }),
          );
          bar.position.set(barX, cy, zFront + 0.6);
          canvasGroup.add(bar);
        }
        for (let ri = 1; ri < rN; ri++) {
          const barY = faceH / 2 - (z.yMm + (ri * z.heightMm) / rN);
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(4, z.widthMm), 10, 2),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 }),
          );
          bar.position.set(cx, barY, zFront + 0.6);
          canvasGroup.add(bar);
        }
      } else if (z.profile === 'FLUTED' || z.profile === 'HORIZONTAL_GROOVE') {
        const isHoriz = z.profile === 'HORIZONTAL_GROOVE';
        const span = isHoriz ? z.heightMm : z.widthMm;
        const count = Math.max(4, Math.min(20, Math.floor(span / 28)));
        for (let i = 1; i <= count; i++) {
          const offset = (i * span) / (count + 1);
          const pts = isHoriz
            ? [
                new THREE.Vector3(z.xMm - faceW / 2 + 2, faceH / 2 - (z.yMm + offset), zFront + 0.3),
                new THREE.Vector3(z.xMm + z.widthMm - faceW / 2 - 2, faceH / 2 - (z.yMm + offset), zFront + 0.3),
              ]
            : [
                new THREE.Vector3(z.xMm + offset - faceW / 2, faceH / 2 - z.yMm - 2, zFront + 0.3),
                new THREE.Vector3(z.xMm + offset - faceW / 2, faceH / 2 - (z.yMm + z.heightMm) + 2, zFront + 0.3),
              ];
          canvasGroup.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(pts),
              new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
            ),
          );
        }
      } else if (z.profile === 'SHAKER' || z.profile === 'DOUBLE_FRAME') {
        const inset = Math.min(z.widthMm * 0.16, z.heightMm * 0.16, 16);
        addRectOutline(
          z.xMm + inset,
          z.yMm + inset,
          Math.max(2, z.widthMm - inset * 2),
          Math.max(2, z.heightMm - inset * 2),
          0xfbbf24,
          zFront + 0.25,
          `${z.id}-inner-step`,
        );
        if (z.profile === 'DOUBLE_FRAME') {
          const inset2 = Math.min(z.widthMm * 0.28, z.heightMm * 0.28, 30);
          addRectOutline(
            z.xMm + inset2,
            z.yMm + inset2,
            Math.max(2, z.widthMm - inset2 * 2),
            Math.max(2, z.heightMm - inset2 * 2),
            0xfde047,
            zFront + 0.35,
            `${z.id}-double-step`,
          );
        }
      } else if (z.profile === 'LIGHT_LINER') {
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(8, Math.max(8, z.heightMm - 6), 2),
          new THREE.MeshBasicMaterial({ color: 0xfef08a }),
        );
        led.position.set(z.xMm - faceW / 2 + 8, cy, zFront + 0.5);
        canvasGroup.add(led);
      } else if (z.profile === 'STEEL_STRIP') {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(8, Math.max(8, z.heightMm - 6), 2),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 }),
        );
        strip.position.set(cx, cy, zFront + 0.5);
        canvasGroup.add(strip);
      }

      if (z.profile !== 'FLAT' && z.profile !== 'GLASS' && (z.depthMm ?? 0) > 0) {
        const recessedPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.max(1, z.widthMm - 4), Math.max(1, z.heightMm - 4)),
          new THREE.MeshBasicMaterial({
            color: 0x1e1b18,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
          }),
        );
        recessedPlane.position.set(cx, cy, zFront - 0.1);
        recessedPlane.userData = { cncRecess: true, zoneId: z.id, depthMm: z.depthMm };
        canvasGroup.add(recessedPlane);
      }
      if (z.zones && z.zones.length > 0) {
        walkZones(z.zones);
      }
    }
  };
  walkZones(canvas.zones);

  parent.add(canvasGroup);
}

function addJointAnchorsToGroup(
  parent: THREE.Group,
  anchors: readonly JointAnchor3D[],
  operations: CanonicalBomItem['cncOps'],
  dimsMm: { widthMm: number; heightMm: number; depthMm: number },
  originOffset: THREE.Vector3,
): void {
  const upVec = new THREE.Vector3(0, 1, 0);

  for (const anchor of anchors) {
    const normalVec = new THREE.Vector3(anchor.normal.x, anchor.normal.y, anchor.normal.z);
    if (normalVec.lengthSq() < 1e-6) {
      normalVec.set(0, 0, 1);
    } else {
      normalVec.normalize();
    }

    if (anchor.jointKind === 'HINGE_CUP') {
      const bore = operations.find(op => op.hardware === 'hinge' && op.type === 'CIRCULAR_HOLE');
      const cupDepth = bore ? Number(bore.depthMm) : Math.min(12.5, Math.max(4, dimsMm.depthMm * 0.72));
      const diameterMm = bore ? Number(bore.diameterMm) : 35;
      const cupGeom = new THREE.CylinderGeometry(diameterMm/2, diameterMm/2, cupDepth, 32);
      const cupMat = new THREE.MeshStandardMaterial({
        color: JOINT_COLORS.HINGE_CUP,
        roughness: 0.35,
        metalness: 0.7,
      });
      const cupMesh = new THREE.Mesh(cupGeom, cupMat);
      cupMesh.name = anchor.anchorId;
      cupMesh.quaternion.setFromUnitVectors(upVec, normalVec);
      cupMesh.position.set(
        anchor.localPosMm.x + originOffset.x - normalVec.x * (cupDepth * 0.3),
        anchor.localPosMm.y + originOffset.y - normalVec.y * (cupDepth * 0.3),
        anchor.localPosMm.z + originOffset.z - normalVec.z * (cupDepth * 0.3),
      );
      cupMesh.userData = {
        engineeringOnly: !!bore,
        jointKind: 'HINGE_CUP',
        anchorId: anchor.anchorId,
        diameterMm,
        cupDepthMm: cupDepth,
      };
      parent.add(cupMesh);
      continue;
    }

    if (anchor.jointKind === 'MITER' || anchor.jointKind === 'BUTT') {
      const lineLen = Math.max(20, dimsMm.heightMm);
      const xPos = anchor.localPosMm.x + originOffset.x;
      const zPos = anchor.localPosMm.z + originOffset.z;
      const pts = [
        new THREE.Vector3(xPos, -lineLen / 2 + originOffset.y, zPos + dimsMm.depthMm / 2 + 0.5),
        new THREE.Vector3(xPos, lineLen / 2 + originOffset.y, zPos + dimsMm.depthMm / 2 + 0.5),
      ];
      const lineGeom = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({ color: JOINT_COLORS[anchor.jointKind] });
      const marker = new THREE.Line(lineGeom, lineMat);
      marker.name = anchor.anchorId;
      marker.userData = {
        engineeringOnly: true,
        jointKind: anchor.jointKind,
        anchorId: anchor.anchorId,
      };
      parent.add(marker);
      continue;
    }

    // SEAM, BULKHEAD, RIB, STUD engineering marker
    const markerRadius = anchor.jointKind === 'SEAM' ? 12 : 10;
    const markerGeom = new THREE.SphereGeometry(markerRadius, 10, 10);
    const markerMat = new THREE.MeshBasicMaterial({ color: JOINT_COLORS[anchor.jointKind] });
    const marker = new THREE.Mesh(markerGeom, markerMat);
    marker.name = anchor.anchorId;
    marker.position.set(
      anchor.localPosMm.x + originOffset.x,
      anchor.localPosMm.y + originOffset.y,
      anchor.localPosMm.z + originOffset.z,
    );
    marker.userData = {
      engineeringOnly: true,
      jointKind: anchor.jointKind,
      anchorId: anchor.anchorId,
    };
    parent.add(marker);
  }
}

function addEngineeringGuides(
  parent: THREE.Group,
  placement: AssemblyPlacement3D,
  originOffset: THREE.Vector3,
  bomItem?: CanonicalBomItem,
): void {
  // Front-face normal arrow indicator
  const n = placement.frontFaceNormal;
  const nLen = Math.hypot(n.x, n.y, n.z) || 1;
  const nx = (n.x / nLen) * 35;
  const ny = (n.y / nLen) * 35;
  const nz = (n.z / nLen) * 35;
  const zStart = originOffset.z + placement.dimsMm.depthMm / 2;
  const normalPts = [
    new THREE.Vector3(originOffset.x, originOffset.y, zStart),
    new THREE.Vector3(originOffset.x + nx, originOffset.y + ny, zStart + nz),
  ];
  const normalLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(normalPts),
    new THREE.LineBasicMaterial({ color: 0x22c55e }),
  );
  normalLine.userData = { engineeringOnly: true, markerKind: 'FRONT_NORMAL' };
  parent.add(normalLine);

  // Grain direction line indicator
  if (placement.grainAxis !== 'NONE') {
    const span = Math.min(80, Math.min(placement.dimsMm.widthMm, placement.dimsMm.heightMm) * 0.45);
    const half = Math.max(10, span / 2);
    const p1 = new THREE.Vector3(originOffset.x, originOffset.y, zStart + 1);
    const p2 = new THREE.Vector3(originOffset.x, originOffset.y, zStart + 1);
    if (placement.grainAxis === 'X') {
      p1.x -= half;
      p2.x += half;
    } else if (placement.grainAxis === 'Y') {
      p1.y -= half;
      p2.y += half;
    } else {
      p1.z -= half;
      p2.z += half;
    }
    const grainLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([p1, p2]),
      new THREE.LineBasicMaterial({ color: 0xeab308 }),
    );
    grainLine.userData = {
      engineeringOnly: true,
      markerKind: 'GRAIN_AXIS',
      grainAxis: placement.grainAxis,
    };
    parent.add(grainLine);
  }

  // Handle CNC marker if present on BOM item
  const hasHandleOp = bomItem?.cncOps?.some(op =>
    String(op.type ?? '').toLowerCase().includes('handle'),
  );
  if (hasHandleOp) {
    const handleMarker = new THREE.Mesh(
      new THREE.BoxGeometry(14, 90, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    handleMarker.position.set(
      originOffset.x + placement.dimsMm.widthMm * 0.38,
      originOffset.y,
      originOffset.z + placement.dimsMm.depthMm / 2 + 4,
    );
    handleMarker.userData = { engineeringOnly: true, markerKind: 'HANDLE_MARKER' };
    parent.add(handleMarker);
  }
}

function buildPlacementNode(
  placement: AssemblyPlacement3D,
  compiledRow: CompiledStudioRow,
  bomByPartId: Map<string, CanonicalBomItem>,
  canvasByPartId: Map<string, ResolvedFaceCanvas>,
  draft?: StudioDraft,
  activeFaceId?: string | null,
): THREE.Group {
  // The mesh and its guides inherit the node's rotation. Convert world axes
  // back to the local cut face before drawing a mounted board's markings.
  const mounted = compiledRow.kind === 'FLAT_PANEL' && placement.partKey === 'panel' &&
    (placement.rotationRad.x !== 0 || placement.rotationRad.y !== 0);
  const localGrain = mounted && placement.grainAxis === 'Z'
    ? (placement.rotationRad.x ? 'Y' : 'X') : placement.grainAxis;
  const group = new THREE.Group();
  group.name = placement.pieceInstanceId;
  // Strictly honor rotationOrder 'XYZ' and RIGHT_HANDED_Y_UP_MM
  group.rotation.order = placement.rotationOrder;
  group.rotation.set(placement.rotationRad.x, placement.rotationRad.y, placement.rotationRad.z);
  group.position.set(placement.positionMm.x, placement.positionMm.y, placement.positionMm.z);

  group.userData = {
    studioRowId: placement.studioRowId,
    partId: placement.partId,
    pieceInstanceId: placement.pieceInstanceId,
    partKey: placement.partKey,
    partKind: placement.partKind,
    materialRole: placement.materialRole,
    placementMode: placement.placementMode,
    axisConvention: placement.axisConvention,
    originConvention: placement.originConvention,
    grainAxis: placement.grainAxis,
    frontFaceNormal: { ...placement.frontFaceNormal },
    basePosition: { ...placement.positionMm },
    explosionVector: { ...placement.explosionVector },
  };

  const bomItem = bomByPartId.get(placement.partId);
  const { widthMm, heightMm, depthMm } = placement.dimsMm;
  const originOffset =
    placement.originConvention === 'BOTTOM_LEFT_BACK'
      ? new THREE.Vector3(widthMm / 2, heightMm / 2, depthMm / 2)
      : new THREE.Vector3(0, 0, 0);

  if (placement.partKind === 'SUB_ASSEMBLY') {
    const boxGeom = new THREE.BoxGeometry(widthMm, heightMm, depthMm);
    const edgesGeom = new THREE.EdgesGeometry(boxGeom);
    boxGeom.dispose();
    const wire = new THREE.LineSegments(
      edgesGeom,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.4 }),
    );
    wire.position.copy(originOffset);
    wire.userData = { engineeringOnly: true, subAssemblyBounds: true };
    group.add(wire);
    return group;
  }

  let geometry: THREE.BufferGeometry;
  const seamMeta = bomItem?.seamPartitionMeta;
  const curveSnap: CurveDevelopmentSnapshot | undefined = compiledRow.curveDevelopments[0];
  const draftRow = draft?.rows.find(r => r.studioRowId === compiledRow.studioRowId) ?? null;
  const matchedParametricPartPre = resolveParametricPartForPlacement(
    draftRow,
    placement.partId,
    placement.partKey,
  );
  group.userData.faceOrientation = matchedParametricPartPre?.orientation;
  const partMeta = (matchedParametricPartPre?.metadata ?? {}) as Record<string, unknown>;
  if(typeof partMeta.roomYaw==='number') group.rotation.y=partMeta.roomYaw*Math.PI/180;
  const archContourMeta = partMeta.archContour as
    | { chordMm?: number; sagittaMm?: number; archShape?: string }
    | undefined;
  const archGeomMeta = partMeta.archGeometry as
    | { chordMm?: number; sagittaMm?: number; archShape?: string }
    | undefined;
  const rectFilletedSolved = resolveRectFilletedForRow(draftRow, placement.partId);
  const matchedFilletedArc =
    rectFilletedSolved?.curvedArcs.find(a => a.arcId === placement.partKey) ?? null;
  const matchedSnapshotPlate =
    compiledRow.kind === 'COLUMN'
      ? compiledRow.columnGeometries
          .flatMap(g => g.bulkheads)
          .find(
            b =>
              (b.partId && b.partId === placement.partId) ||
              b.bulkheadId === placement.partKey,
          )
      : undefined;
  const isColumnPlate = Boolean(
    compiledRow.kind === 'COLUMN' &&
      (matchedSnapshotPlate ||
        bomItem?.plateKind ||
        placement.partKey === 'bulkhead' ||
        placement.partKey === 'top-cap' ||
        placement.partKey === 'bottom-cap' ||
        placement.partKey.startsWith('bulkhead-') ||
        placement.partKey.startsWith('bh-')),
  );
  const isColumnBodyStave = Boolean(
    compiledRow.kind === 'COLUMN' && placement.partKind === 'COMPONENT' && !isColumnPlate,
  );
  if (isColumnPlate) {
    group.userData.isColumnPlate = true;
    group.userData.plateKind = bomItem?.plateKind ?? matchedSnapshotPlate?.plateKind ?? 'BULKHEAD';
    if (matchedSnapshotPlate) {
      group.userData.plateZMm = matchedSnapshotPlate.zMm;
    }
  }
  if (isColumnBodyStave) {
    group.userData.isColumnBodyStave = true;
  }

  if(partMeta.doorBend && matchedParametricPartPre?.semanticRole==='DOOR'){
    geometry=bendGeometry(matchedParametricPartPre.dimsMm.widthMm,heightMm,depthMm,partMeta.doorBend);
  }else if (matchedSnapshotPlate?.vertices && matchedSnapshotPlate.vertices.length >= 3) {
    geometry = buildPolygonPlateGeometry(matchedSnapshotPlate.vertices, depthMm);
  } else if (matchedFilletedArc) {
    const arcRadius =
      matchedFilletedArc.skinDevelopment?.layers?.[0]?.neutralAxisRadiusMm ??
      matchedFilletedArc.finishedRadiusMm;
    geometry = buildCurvedSkinGeometry({
      radiusMm: arcRadius,
      sweepDeg: matchedFilletedArc.sweepDeg,
      startFrac: 0,
      endFrac: 1,
      heightMm,
      thicknessMm: depthMm,
      segments: 20,
    });
  } else if (seamMeta && curveSnap) {
    const arcSnap =
      curveSnap.arcs?.find(a => a.arcIndex === seamMeta.arcIndex) ?? curveSnap.arcs?.[0] ?? curveSnap;
    const layerSnap =
      arcSnap.layers.find(l => l.layerIndex === seamMeta.layerIndex) ?? arcSnap.layers[0];
    const startFrac = seamMeta.pieceIndex / Math.max(1, seamMeta.pieceCount);
    const endFrac = (seamMeta.pieceIndex + 1) / Math.max(1, seamMeta.pieceCount);
    geometry = buildCurvedSkinGeometry({
      radiusMm: layerSnap?.neutralAxisRadiusMm ?? arcSnap.finishedRadiusMm,
      sweepDeg: arcSnap.sweepDeg,
      startFrac,
      endFrac,
      heightMm,
      thicknessMm: depthMm,
    });
  } else if (
    compiledRow.kind === 'CURVE_ARCH' &&
    placement.partKey.includes('-layer-') &&
    curveSnap
  ) {
    const arcMatch = /^arc(\d+)-layer-(\d+)-/.exec(placement.partKey);
    const arcIdx = arcMatch ? Number(arcMatch[1]) : 0;
    const layerIdx = arcMatch ? Number(arcMatch[2]) : 0;
    const arcSnap =
      curveSnap.arcs?.find(a => a.arcIndex === arcIdx) ?? curveSnap.arcs?.[0] ?? curveSnap;
    const layerSnap = arcSnap.layers.find(l => l.layerIndex === layerIdx) ?? arcSnap.layers[0];
    geometry = buildCurvedSkinGeometry({
      radiusMm: layerSnap?.neutralAxisRadiusMm ?? arcSnap.finishedRadiusMm,
      sweepDeg: arcSnap.sweepDeg,
      startFrac: 0,
      endFrac: 1,
      heightMm,
      thicknessMm: depthMm,
    });
  } else if (
    compiledRow.kind === 'CURVE_ARCH' &&
    placement.partKey.includes('rib') &&
    curveSnap
  ) {
    const arcMatch = /^arc(\d+)-/.exec(placement.partKey);
    const arcIdx = arcMatch ? Number(arcMatch[1]) : 0;
    const arcSnap =
      curveSnap.arcs?.find(a => a.arcIndex === arcIdx) ?? curveSnap.arcs?.[0] ?? curveSnap;
    const ribRadiusMm = arcSnap.ribRadiusMm ?? widthMm;
    const curvatureDirection: 'CONCAVE' | 'CONVEX' =
      ribRadiusMm > arcSnap.finishedRadiusMm ? 'CONCAVE' : 'CONVEX';
    const arcSign: 1 | -1 = placement.positionMm.z < 0 ? -1 : 1;
    geometry = buildCurvedRibGeometry({
      ribRadiusMm,
      sweepDeg: arcSnap.sweepDeg,
      thicknessMm: depthMm,
      curvatureDirection,
      arcSign,
    });
  } else if (draftRow?.kind === 'FLAT_PANEL' && placement.partKey === 'panel' && validProfile(draftRow.spec.panelOutlineMm)) {
    const features = extractRowOrFaceFeatures(draftRow, 'front', placement.partId, placement.partKey);
    const solved = solveFaceFeatures({ panelWidthMm:widthMm, panelHeightMm:heightMm, panelThicknessMm:depthMm, features });
    geometry = buildExtrudedPanelGeometryWithFeatures(widthMm,heightMm,depthMm,solved,[],draftRow.spec.panelOutlineMm);
    group.userData.solvedFaceFeatures = solved;
  } else if (validProfile(partMeta.reliefContourMm)) {
    geometry = profileSolid(partMeta.reliefContourMm, widthMm, heightMm, depthMm);
  } else if (archContourMeta && archContourMeta.chordMm && archContourMeta.sagittaMm) {
    geometry = buildArchFasciaGeometry({
      widthMm,
      heightMm,
      thicknessMm: depthMm,
      chordMm: archContourMeta.chordMm,
      sagittaMm: archContourMeta.sagittaMm,
      archShape: archContourMeta.archShape,
    });
  } else if (partMeta.archSoffit === true && archGeomMeta?.chordMm && archGeomMeta?.sagittaMm) {
    geometry = buildArchSoffitGeometry({
      chordMm: archGeomMeta.chordMm,
      sagittaMm: archGeomMeta.sagittaMm,
      depthMm: Number(partMeta.soffitDepthMm ?? depthMm),
      thicknessMm: heightMm,
      archShape: archGeomMeta.archShape,
    });
  } else if (
    partMeta.wallKind === 'CURVED' &&
    matchedParametricPartPre?.orientation === 'VERTICAL_SIDE' &&
    typeof partMeta.radiusMm === 'number'
  ) {
    geometry = buildParametricCurvedWallGeometry({
      radiusMm: partMeta.radiusMm,
      sweepDeg: typeof partMeta.curveSweepDeg === 'number' ? partMeta.curveSweepDeg : 90,
      heightMm,
      thicknessMm: widthMm,
      depthMm,
      side: partMeta.side === 'RIGHT' ? 'RIGHT' : 'LEFT',
    });
  } else {
    const derivedFeatFaceId =
      bomItem?.faceId ??
      (placement.partKey.startsWith('stave-')
        ? placement.partKey.slice('stave-'.length)
        : placement.partKey.startsWith('strip-')
          ? placement.partKey.slice('strip-'.length)
          : 'face-main');
    const baseFeatures = extractRowOrFaceFeatures(
      draftRow,
      derivedFeatFaceId,
      placement.partId,
      placement.partKey,
    );
    const faceFeaturesList=[...baseFeatures];
    for(const op of bomItem?.cncOps??[]){
      if(op.utility && op.type==="CUSTOM_POLYGON" && validProfile(op.vertices))
        faceFeaturesList.push({kind:"CUSTOM_POLYGON",id:String(op.opId),face:"FRONT",through:true,vertices:op.vertices});
    }
    const drills=(bomItem?.cncOps??[]).filter(op=>op.type==='CIRCULAR_HOLE' &&
      (op.hardware==='slide'||op.hardware==='hinge'||op.hardware==='fitting'));
    const profile=validProfile(partMeta.roomOutline)?partMeta.roomOutline:undefined;
    if ((profile || faceFeaturesList.length || drills.length) && placement.partKind==='COMPONENT' && !isColumnPlate) {
      const horizontal=matchedParametricPartPre?.orientation==='HORIZONTAL_BOARD';
      const side=matchedParametricPartPre?.orientation==='VERTICAL_SIDE';
      const w=side?heightMm:widthMm;
      const h=horizontal||side?depthMm:heightMm;
      const t=horizontal?heightMm:side?widthMm:depthMm;
      const solved=solveFaceFeatures({panelWidthMm:w,panelHeightMm:h,panelThicknessMm:t,features:faceFeaturesList});
      geometry=buildExtrudedPanelGeometryWithFeatures(w,h,t,solved,drills,profile);
      if (horizontal) geometry.rotateX(-Math.PI/2);
      // Local U points up, V points from the drawer front to the rear.
      if (side) geometry.rotateZ(Math.PI/2).rotateY(-Math.PI/2);
      group.userData.solvedFaceFeatures=solved;
      group.userData.solvedFeaturesHorizontal=horizontal;
      group.userData.solvedFeaturesSide=side;
    } else {
      geometry = new THREE.BoxGeometry(widthMm, heightMm, depthMm);
    }
  }

  const doorVisuals = resolveEffectiveDoorVisuals(draftRow, draft?.projectDefaults);
  const derivedFaceIdForHighlight =
    bomItem?.faceId ??
    (placement.partKey.startsWith('stave-')
      ? placement.partKey.slice('stave-'.length)
      : placement.partKey.startsWith('strip-')
        ? placement.partKey.slice('strip-'.length)
        : null);
  const isActiveStave = Boolean(
    activeFaceId &&
      placement.partKind === 'COMPONENT' &&
      (derivedFaceIdForHighlight === activeFaceId ||
        placement.partKey === activeFaceId ||
        matchedSnapshotPlate?.bulkheadId === activeFaceId ||
        placement.partKey === `stave-${activeFaceId}` ||
        (/^F(\d+)$/.test(activeFaceId) &&
          (derivedFaceIdForHighlight === `face-${Number(activeFaceId.slice(1)) - 1}` ||
            placement.partKey === `stave-${Number(activeFaceId.slice(1)) - 1}`))),
  );
  if (isActiveStave) {
    group.userData.isActiveStave = true;
    group.userData.activeFaceId = derivedFaceIdForHighlight ?? activeFaceId;
  }

  const baseColor =
    placement.materialRole === 'VISIBLE_FACADE' && bomItem?.finish
      ? resolveBaseColor(placement, bomItem)
      : placement.materialRole === 'VISIBLE_FACADE' && doorVisuals.ralColorHex
        ? parseInt(doorVisuals.ralColorHex.replace('#', ''), 16)
        : resolveBaseColor(placement, bomItem);
  const isGlass = matchedParametricPartPre?.isGlass || matchedParametricPartPre?.semanticRole === 'GLASS_INFILL';
  const grainTex =
    !isGlass && placement.materialRole === 'VISIBLE_FACADE' ? createGrainTexture(localGrain) : null;

  const material = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: placement.materialRole === 'HIDDEN_SUBSTRUCTURE' ? 0.8 : 0.55,
    metalness: 0.06,
    ...(isActiveStave ? { emissive: 0x0284c7, emissiveIntensity: 0.4 } : {}),
    ...(grainTex ? { map: grainTex } : {}),
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${placement.partKey}-mesh`;
  mesh.position.copy(originOffset);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = {
    isPrimaryMesh: true,
    isActiveStave,
    isColumnPlate,
    isColumnBodyStave,
    baseColor,
    baseOpacity: isGlass ? 0.22 : 1,
    materialRole: placement.materialRole,
  };
  group.add(mesh);
  for(const op of bomItem?.cncOps??[]){
   if(op.type!=="AXIS_BORE")continue;
   const hor=matchedParametricPartPre?.orientation==="HORIZONTAL_BOARD",side=matchedParametricPartPre?.orientation==="VERTICAL_SIDE";
   const w=side?heightMm:widthMm,h=hor||side?depthMm:heightMm,t=hor?heightMm:side?widthMm:depthMm;
   const point=(x:unknown,y:unknown,z:unknown)=>{
    const u=Number(x)-w/2,v=Number(y)-h/2,d=Number(z)-t/2;
    return (side?new THREE.Vector3(-d,u,-v):hor?new THREE.Vector3(u,d,-v):new THREE.Vector3(u,v,d)).add(originOffset);
   };
   const a=point(op.centerXMm,op.centerYMm,op.entryZMm),b=point(op.endXMm,op.endYMm,op.endZMm);
   const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,b]),new THREE.LineBasicMaterial({color:0x00668a,depthTest:false,transparent:true}));
   line.renderOrder=8;line.userData.axisGuide=true;group.add(line);
  }

  // Guides use the same local U/V axes as the machined face above.
  const guideData = draftRow?.kind==='FLAT_PANEL' && placement.partKey==='panel' ? draftRow.spec : partMeta;
  if (guideData.boardOffsets) {
    const horizontal=matchedParametricPartPre?.orientation==='HORIZONTAL_BOARD';
    const side=matchedParametricPartPre?.orientation==='VERTICAL_SIDE';
    const w=side?heightMm:widthMm, h=horizontal||side?depthMm:heightMm;
    const t=horizontal?heightMm:side?widthMm:depthMm;
    for (const loop of guideLoops(guideData,w,h,guideData.panelOutlineMm ?? guideData.roomOutline)) {
      const path=new THREE.BufferGeometry().setFromPoints(loop.map(p=>
        new THREE.Vector3(p.xMm-w/2,p.yMm-h/2,t/2+0.15)));
      if (horizontal) path.rotateX(-Math.PI/2);
      if (side) path.rotateZ(Math.PI/2).rotateY(-Math.PI/2);
      const guide=new THREE.LineLoop(path,new THREE.LineBasicMaterial({color:0xffc643,depthWrite:false}));
      guide.position.copy(originOffset);
      guide.userData.isOffsetGuide=true;
      guide.raycast=()=>{};
      group.add(guide);
    }
  }

  // Subtle edge outline (enhanced in engineering mode or when active stave is selected)
  const edgesGeom = new THREE.EdgesGeometry(geometry, partMeta.doorBend ? 22 : 1);
  const edgeColor = isActiveStave
    ? 0x38bdf8
    : placement.materialRole === 'HIDDEN_SUBSTRUCTURE'
      ? 0x475569
      : 0x334155;
  const edgesLine = new THREE.LineSegments(
    edgesGeom,
    new THREE.LineBasicMaterial({
      color: edgeColor,
      transparent: true,
      opacity: isActiveStave ? 0.95 : 0.45,
    }),
  );
  edgesLine.position.copy(originOffset);
  edgesLine.userData = { isEdgeOutline: true, isActiveStave };
  group.add(edgesLine);

  // CNC frame / groove outlines from ResolvedFaceCanvas (or synthesized fallback from catalog model/options)
  let resolvedCanvas =
    canvasByPartId.get(placement.partId) ??
    (compiledRow.kind === 'FLAT_PANEL' ? compiledRow.resolvedFaceCanvases[0] : undefined);
  if (!resolvedCanvas && compiledRow.kind === 'FLAT_PANEL' && doorVisuals.fallbackCanvas) {
    const solved = solveFaceCanvas(doorVisuals.fallbackCanvas, {
      widthMm: placement.dimsMm.widthMm,
      heightMm: placement.dimsMm.heightMm,
    });
    if (solved.status !== 'BLOCKED') {
      resolvedCanvas = solved;
    }
  }
  if (resolvedCanvas) {
    addCanvasOutlinesToGroup(group, resolvedCanvas, placement.dimsMm, doorVisuals.glassPattern);
  }

  // Miter Bevel 45° Edge Graphics (per-piece / per-face, excluded for horizontal column plates)
  if (
    placement.partKind === 'COMPONENT' &&
    !isColumnPlate &&
    (compiledRow.kind === 'FLAT_PANEL' || compiledRow.kind === 'COLUMN')
  ) {
    const staveFaceMatch = /^(?:stave|face)-(\d+)$/.exec(placement.partKey);
    const stripFaceMatch = /^strip-(.+)$/.exec(placement.partKey);
    const derivedFaceId =
      bomItem?.faceId ??
      (staveFaceMatch
        ? `face-${staveFaceMatch[1]}`
        : stripFaceMatch
          ? stripFaceMatch[1]!
          : null);
    const miterVisuals = resolveRowOrFaceMiterVisuals(
      draftRow,
      derivedFaceId,
      draft?.projectDefaults,
    );
    const isBevelOn = draftRow
      ? miterVisuals.enabled
      : Boolean(bomItem?.hasMiter45);
    if (isBevelOn) {
      addMiterBevelGraphicsToGroup(
        group,
        placement.dimsMm,
        originOffset,
        draftRow
          ? miterVisuals
          : {
              enabled: true,
              mode: '2',
              top: false,
              bottom: false,
              left: true,
              right: true,
              front: { top: false, bottom: false, left: true, right: true },
              back: { top: false, bottom: false, left: false, right: false },
              explicitOverride: false,
              labelFa: 'فارسی‌بر ۲ لبه',
            },
      );
    }
  }

  if (
    placement.partKey === 'panel' &&
    draftRow &&
    compiledRow.kind === 'FLAT_PANEL'
  ) {
    const doublingVisuals = resolveRowDoublingVisuals(draftRow, draft?.projectDefaults);
    if (doublingVisuals.mode !== 'NONE') {
      addDoublingSubLayersToGroup(group, placement.dimsMm, originOffset, doublingVisuals);
    }
  }

  // Joint anchors (35mm HINGE_CUP cylinders, MITER, BUTT, BULKHEAD, RIB, STUD, SEAM)
  if (placement.jointAnchors.length > 0) {
    addJointAnchorsToGroup(group, placement.jointAnchors, bomItem?.cncOps ?? [], placement.dimsMm, originOffset);
  }
  for (const op of bomItem?.cncOps ?? []) {
    if (op.hardware !== 'slide' || op.type !== 'CIRCULAR_HOLE') continue;
    const side = op.side === 'left' ? -1 : 1;
    const mark = new THREE.Mesh(new THREE.CircleGeometry(Number(op.diameterMm)/2,24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }));
    mark.rotation.y = side*Math.PI/2;
    mark.position.set(side*(placement.dimsMm.widthMm/2 + 0.1),
      Number(op.centerXMm)-placement.dimsMm.heightMm/2, placement.dimsMm.depthMm/2-Number(op.centerYMm));
    mark.position.add(originOffset);
    mark.userData = { hardware: 'slide', depthMm: op.depthMm, engineeringOnly: true };
    group.add(mark);
  }

  // Phase 5: 3D Surface Elements (LIGHT_LINER / STEEL_STRIP / FLUTED / KAF_TARASH / CNC_GROOVE) & Independent Accessories
  const matchedParametricAssembly = resolveParametricAssemblyForPlacement(
    draftRow,
    placement.partId,
  );
  const matchedParametricPart = matchedParametricPartPre;

  if (matchedParametricPart?.semanticRole === 'STEMWARE_RACK' && matchedParametricAssembly) {
    const asm = matchedParametricAssembly;
    const rackId = matchedParametricPart.partKey.replace(/^stemware-/, '');
    const rawRacks = (
      asm.furnitureConfig as
        | {
            stemwareRacks?: Array<{
              id: string;
              railCount?: number;
              pitchMm?: number;
              slotWidthMm?: number;
            }>;
          }
        | undefined
    )?.stemwareRacks;
    const rackCfg = Array.isArray(rawRacks) ? rawRacks.find(r => r.id === rackId) : undefined;
    addStemwareRailsToGroup(
      group,
      widthMm,
      heightMm,
      depthMm,
      {
        railCount: rackCfg?.railCount,
        pitchMm: rackCfg?.pitchMm,
        slotWidthMm: rackCfg?.slotWidthMm,
      },
      originOffset,
    );
  }

  const faceIdForSurface =
    bomItem?.faceId ??
    (placement.partKey.startsWith('stave-')
      ? placement.partKey.slice('stave-'.length)
      : placement.partKey.startsWith('strip-')
        ? placement.partKey.slice('strip-'.length)
        : derivedFaceIdForHighlight ?? 'face-main');
  const surfaceEntries = extractRowOrFaceSurfaceEntries(
    draftRow,
    faceIdForSurface,
    placement.partId,
    placement.partKey,
  );
  if (surfaceEntries.length > 0 && placement.partKind === 'COMPONENT' && !isColumnPlate) {
    for (const entry of surfaceEntries) {
      if (matchedParametricPart?.orientation === 'HORIZONTAL_BOARD') {
        const boardFaceGroup = new THREE.Group();
        boardFaceGroup.name = `face-surface-${entry.faceKey.toLowerCase()}`;
        boardFaceGroup.position.copy(originOffset);
        boardFaceGroup.rotation.x = entry.faceKey === 'BOTTOM' ? Math.PI / 2 : -Math.PI / 2;
        addSurfaceFeatures3D(
          boardFaceGroup,
          entry.surface,
          { widthMm, heightMm: depthMm, depthMm: heightMm },
          new THREE.Vector3(0, 0, 0),
          entry.faceId,
          'FRONT',
        );
        group.add(boardFaceGroup);
      } else if (matchedParametricPart?.orientation === 'VERTICAL_SIDE') {
        const sideFaceGroup = new THREE.Group();
        sideFaceGroup.name = `face-surface-${entry.faceKey.toLowerCase()}`;
        sideFaceGroup.position.copy(originOffset);
        sideFaceGroup.rotation.order = 'XYZ';
        sideFaceGroup.rotation.set(0, Math.PI / 2, Math.PI / 2);
        addSurfaceFeatures3D(
          sideFaceGroup,
          entry.surface,
          { widthMm: heightMm, heightMm: depthMm, depthMm: widthMm },
          new THREE.Vector3(0, 0, 0),
          entry.faceId,
          entry.faceKey,
        );
        group.add(sideFaceGroup);
      } else {
        addSurfaceFeatures3D(
          group,
          entry.surface,
          placement.dimsMm,
          originOffset,
          entry.faceId,
          entry.faceKey,
        );
      }
    }
  }

  const solvedFeat = group.userData.solvedFaceFeatures as SolvedFaceFeaturesResult | undefined;
  if (solvedFeat) {
    if (group.userData.solvedFeaturesSide) {
      const side=new THREE.Group();
      side.position.copy(originOffset);
      side.rotation.set(0,-Math.PI/2,Math.PI/2);
      addFaceFeatureOverlays3D(side,solvedFeat,{widthMm:heightMm,heightMm:depthMm,depthMm:widthMm},new THREE.Vector3());
      group.add(side);
    } else if (group.userData.solvedFeaturesHorizontal) {
      const horizOverlayGroup = new THREE.Group();
      horizOverlayGroup.position.copy(originOffset);
      horizOverlayGroup.rotation.x = -Math.PI / 2;
      addFaceFeatureOverlays3D(
        horizOverlayGroup,
        solvedFeat,
        { widthMm, heightMm: depthMm, depthMm: heightMm },
        new THREE.Vector3(0, 0, 0),
      );
      group.add(horizOverlayGroup);
    } else {
      addFaceFeatureOverlays3D(group, solvedFeat, placement.dimsMm, originOffset);
    }
  }

  // Engineering normal & grain indicators
  addEngineeringGuides(group, mounted ? {
    ...placement, grainAxis: localGrain, frontFaceNormal: { x: 0, y: 0, z: 1 },
  } : placement, originOffset, bomItem);

  return group;
}

function resolveRectFilletedForRow(
  draftRow: StudioRow | null,
  placementPartId?: string,
): RectFilletedSolveResult | null {
  if (!draftRow) return null;
  if (draftRow.kind === 'COLUMN') {
    const colSpec = (draftRow.spec as StudioColumnRowSpec)?.columnSpec as { kind?: string } | undefined;
    if (colSpec?.kind === 'RECT_FILLETED') {
      return solveRectFilleted(colSpec as unknown as RectFilletedSpec);
    }
  }
  if (draftRow.kind === 'COMPOSITE_PROJECT' && placementPartId) {
    const compSpec = draftRow.spec as StudioCompositeProjectSpec;
    const rowSegment = placementPartId.split('/')[1];
    for (const sub of compSpec.subItems ?? []) {
      if (sub.kind !== 'COLUMN') continue;
      if (rowSegment !== encodeURIComponent(`${draftRow.studioRowId}__${sub.subItemId}`)) {
        continue;
      }
      const colSpec = (sub.spec as { columnSpec?: { kind?: string } })?.columnSpec;
      if (colSpec?.kind === 'RECT_FILLETED') {
        return solveRectFilleted(colSpec as unknown as RectFilletedSpec);
      }
    }
  }
  return null;
}

type SurfaceFaceKey3D = 'FRONT' | 'BACK' | 'BOTTOM' | 'INNER';

interface SurfaceEntry3D {
  faceKey: SurfaceFaceKey3D;
  faceId: string;
  surface: StaveSurfaceSpec;
}

function resolveParametricPart(
  asm: ParametricAssemblySpec,
  faceId: string,
  placementPartId?: string,
  placementPartKey?: string,
) {
  // A face name can be shared by several cabinet parts.
  if (placementPartKey || placementPartId) {
    const match=asm.parts?.find(p=>p.partKey===placementPartKey || placementPartId?.endsWith('/'+p.partId));
    if (match) return match;
  }
  return asm.parts?.find(
    p =>
      p.partId === faceId ||
      p.partKey === faceId ||
      Object.values(p.faces ?? {}).some(f => f?.faceId === faceId),
  );
}

function resolveParametricAssemblyForPlacement(
  draftRow: StudioRow | null,
  placementPartId?: string,
): ParametricAssemblySpec | null {
  if (!draftRow) return null;
  if (draftRow.kind === 'PARAMETRIC_ASSEMBLY') {
    return draftRow.spec as unknown as ParametricAssemblySpec;
  }
  if (draftRow.kind === 'COMPOSITE_PROJECT' && placementPartId) {
    const proj = draftRow.spec as StudioCompositeProjectSpec;
    const seg = placementPartId.split('/')[1] ?? '';
    for (const sub of proj.subItems ?? []) {
      if (sub.kind === 'PARAMETRIC_ASSEMBLY' && seg === encodeURIComponent(`${draftRow.studioRowId}__${sub.subItemId}`)) {
        return sub.spec as unknown as ParametricAssemblySpec;
      }
    }
  }
  return null;
}

function resolveParametricPartForPlacement(
  draftRow: StudioRow | null,
  placementPartId?: string,
  placementPartKey?: string,
) {
  const asm = resolveParametricAssemblyForPlacement(draftRow, placementPartId);
  if (!asm) return undefined;
  return asm.parts?.find(
    p =>
      (placementPartKey ? p.partKey === placementPartKey : false) ||
      (placementPartId ? placementPartId.endsWith(`/${p.partId}`) : false),
  );
}

function extractRowOrFaceSurfaceEntries(
  draftRow: StudioRow | null,
  faceId: string,
  placementPartId?: string,
  placementPartKey?: string,
): SurfaceEntry3D[] {
  if (!draftRow) return [];
  if (draftRow.kind === 'FLAT_PANEL') {
    const surf = (draftRow.spec as StudioFlatPanelSpec)?.surface ?? null;
    return surf ? [{ faceKey: 'FRONT', faceId, surface: surf }] : [];
  }
  if (draftRow.kind === 'COLUMN') {
    const sp = draftRow.spec as StudioColumnRowSpec & {
      staveOverrides?: Record<string, { surface?: StaveSurfaceSpec }>;
    };
    if (sp.staveOverrides?.[faceId]?.surface) {
      return [{ faceKey: 'FRONT', faceId, surface: sp.staveOverrides[faceId]!.surface! }];
    }
    const cs = sp.columnSpec as {
      staves?: Array<{ id: string; surface?: StaveSurfaceSpec }>;
    } | undefined;
    const matched = cs?.staves?.find(s => s.id === faceId);
    return matched?.surface ? [{ faceKey: 'FRONT', faceId, surface: matched.surface }] : [];
  }
  if (draftRow.kind === 'COMPOSITE_PROJECT' && placementPartId) {
    const proj = draftRow.spec as StudioCompositeProjectSpec;
    const seg = placementPartId.split('/')[1] ?? '';
    for (const sub of proj.subItems ?? []) {
      if (seg === encodeURIComponent(`${draftRow.studioRowId}__${sub.subItemId}`)) {
        if (sub.kind === 'PARAMETRIC_ASSEMBLY') {
          const asm = sub.spec as unknown as ParametricAssemblySpec;
          const part = resolveParametricPart(asm, faceId, placementPartId, placementPartKey);
          if (!part?.faces) return [];
          const entries: SurfaceEntry3D[] = [];
          for (const fk of ['FRONT', 'BACK', 'BOTTOM', 'TOP', 'INNER'] as const) {
            const f = part.faces[fk];
            if (f?.surface) {
              entries.push({
                faceKey: fk === 'TOP' ? 'FRONT' : fk,
                faceId: f.faceId ?? `${part.partId}-${fk.toLowerCase()}`,
                surface: f.surface as StaveSurfaceSpec,
              });
            }
          }
          return entries;
        }
        const subSurface = (sub.spec as { surface?: StaveSurfaceSpec })?.surface;
        if (subSurface) {
          return [{ faceKey: 'FRONT', faceId, surface: subSurface }];
        }
        const subColSpec = (
          sub.spec as {
            staveOverrides?: Record<string, { surface?: StaveSurfaceSpec }>;
            columnSpec?: { staves?: Array<{ id: string; surface?: StaveSurfaceSpec }> };
          }
        );
        if (subColSpec?.staveOverrides?.[faceId]?.surface) {
          return [{ faceKey: 'FRONT', faceId, surface: subColSpec.staveOverrides[faceId]!.surface! }];
        }
        const matchedStave = subColSpec?.columnSpec?.staves?.find(s => s.id === faceId);
        if (matchedStave?.surface) {
          return [{ faceKey: 'FRONT', faceId, surface: matchedStave.surface }];
        }
      }
    }
    return [];
  }
  if (draftRow.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = draftRow.spec as unknown as ParametricAssemblySpec;
    const part = resolveParametricPart(asm, faceId, placementPartId, placementPartKey);
    if (!part?.faces) return [];
    const entries: SurfaceEntry3D[] = [];
    for (const fk of ['FRONT', 'BACK', 'BOTTOM', 'TOP', 'INNER'] as const) {
      const f = part.faces[fk];
      if (f?.surface) {
        entries.push({
          faceKey: fk === 'TOP' ? 'FRONT' : fk,
          faceId: f.faceId ?? `${part.partId}-${fk.toLowerCase()}`,
          surface: f.surface as StaveSurfaceSpec,
        });
      }
    }
    return entries;
  }
  return [];
}

function extractRowOrFaceFeatures(
  draftRow: StudioRow | null,
  faceId: string,
  placementPartId?: string,
  placementPartKey?: string,
): FaceFeatureOp[] {
  const onlyVisible = (list: readonly FaceFeatureOp[]): FaceFeatureOp[] =>
    list.filter(f => !(f as { hidden?: boolean }).hidden);
  if (!draftRow) return [];
  if (draftRow.kind === 'FLAT_PANEL') {
    const surf = (draftRow.spec as StudioFlatPanelSpec)?.surface as
      | (StaveSurfaceSpec & { faceFeatures?: FaceFeatureOp[] })
      | undefined;
    return Array.isArray(surf?.faceFeatures) ? onlyVisible(surf.faceFeatures) : [];
  }
  if (draftRow.kind === 'COLUMN') {
    const entries = extractRowOrFaceSurfaceEntries(draftRow, faceId, placementPartId, placementPartKey);
    const surf = entries[0]?.surface as (StaveSurfaceSpec & { faceFeatures?: FaceFeatureOp[] }) | undefined;
    return Array.isArray(surf?.faceFeatures) ? onlyVisible(surf.faceFeatures) : [];
  }
  if (draftRow.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = draftRow.spec as unknown as ParametricAssemblySpec;
    const part = resolveParametricPart(asm, faceId, placementPartId, placementPartKey);
    if (!part) return [];
    const collected: FaceFeatureOp[] = [];
    for (const fk of ['FRONT', 'BACK', 'BOTTOM', 'TOP', 'INNER'] as const) {
      const faceSpec = part.faces?.[fk];
      if (!faceSpec) continue;
      if (Array.isArray(faceSpec.features) && faceSpec.features.length > 0) {
        collected.push(...onlyVisible(faceSpec.features as unknown as FaceFeatureOp[]));
      } else {
        const surfF = (faceSpec.surface as { faceFeatures?: FaceFeatureOp[] } | undefined)?.faceFeatures;
        if (Array.isArray(surfF) && surfF.length > 0) {
          collected.push(...onlyVisible(surfF));
        }
      }
    }
    return collected;
  }
  if (draftRow.kind === 'COMPOSITE_PROJECT' && placementPartId) {
    const proj = draftRow.spec as StudioCompositeProjectSpec;
    const seg = placementPartId.split('/')[1] ?? '';
    for (const sub of proj.subItems ?? []) {
      if (seg === encodeURIComponent(`${draftRow.studioRowId}__${sub.subItemId}`)) {
        if (sub.kind === 'PARAMETRIC_ASSEMBLY') {
          const asm = sub.spec as unknown as ParametricAssemblySpec;
          const part = resolveParametricPart(asm, faceId, placementPartId, placementPartKey);
          if (!part) return [];
          const collected: FaceFeatureOp[] = [];
          for (const fk of ['FRONT', 'BACK', 'BOTTOM', 'TOP', 'INNER'] as const) {
            const faceSpec = part.faces?.[fk];
            if (!faceSpec) continue;
            if (Array.isArray(faceSpec.features) && faceSpec.features.length > 0) {
              collected.push(...onlyVisible(faceSpec.features as unknown as FaceFeatureOp[]));
            } else {
              const surfF = (faceSpec.surface as { faceFeatures?: FaceFeatureOp[] } | undefined)?.faceFeatures;
              if (Array.isArray(surfF) && surfF.length > 0) {
                collected.push(...onlyVisible(surfF));
              }
            }
          }
          return collected;
        }
        const surf = (sub.spec as { surface?: { faceFeatures?: FaceFeatureOp[] } })?.surface;
        if (Array.isArray(surf?.faceFeatures)) return onlyVisible(surf.faceFeatures);
      }
    }
  }
  return [];
}

function createRoundedRectHolePath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cornerRadiusMm = 0,
): THREE.Path {
  const path = new THREE.Path();
  const w = Math.abs(x1 - x0);
  const h = Math.abs(y1 - y0);
  const r = Math.max(0, Math.min(cornerRadiusMm, w / 2 - 0.01, h / 2 - 0.01));
  if (r <= 0.05) {
    path.moveTo(x0, y0);
    path.lineTo(x0, y1);
    path.lineTo(x1, y1);
    path.lineTo(x1, y0);
    path.closePath();
    return path;
  }
  // Clockwise winding to match THREE.Shape.holes convention
  path.moveTo(x0, y0 + r);
  path.lineTo(x0, y1 - r);
  path.absarc(x0 + r, y1 - r, r, Math.PI, Math.PI / 2, true);
  path.lineTo(x1 - r, y1);
  path.absarc(x1 - r, y1 - r, r, Math.PI / 2, 0, true);
  path.lineTo(x1, y0 + r);
  path.absarc(x1 - r, y0 + r, r, 0, -Math.PI / 2, true);
  path.lineTo(x0 + r, y0);
  path.absarc(x0 + r, y0 + r, r, -Math.PI / 2, -Math.PI, true);
  path.closePath();
  return path;
}

function createRoundedRectShape(
  widthMm: number,
  heightMm: number,
  cornerRadiusMm = 0,
): THREE.Shape {
  const shape = new THREE.Shape();
  const halfW = widthMm / 2;
  const halfH = heightMm / 2;
  const r = Math.max(0, Math.min(cornerRadiusMm, widthMm / 2 - 0.01, heightMm / 2 - 0.01));
  if (r <= 0.05) {
    shape.moveTo(-halfW, -halfH);
    shape.lineTo(halfW, -halfH);
    shape.lineTo(halfW, halfH);
    shape.lineTo(-halfW, halfH);
    shape.closePath();
    return shape;
  }
  // Counter-clockwise outer shape centered at (0, 0)
  shape.moveTo(-halfW + r, -halfH);
  shape.lineTo(halfW - r, -halfH);
  shape.absarc(halfW - r, -halfH + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(halfW, halfH - r);
  shape.absarc(halfW - r, halfH - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-halfW + r, halfH);
  shape.absarc(-halfW + r, halfH - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-halfW, -halfH + r);
  shape.absarc(-halfW + r, -halfH + r, r, Math.PI, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

function buildExtrudedPanelGeometryWithFeatures(
  widthMm: number,
  heightMm: number,
  depthMm: number,
  solved: SolvedFaceFeaturesResult,
  drills:CanonicalBomItem['cncOps']=[],
  boundary?:Array<{xMm:number;yMm:number}>,
): THREE.BufferGeometry {
  const cuts:Parameters<typeof cutPanelSolid>[0]=[];
  for (const poly of solved.polygons) {
    if (!poly.hidden && validProfile(poly.vertices)) cuts.push(poly);
  }
  for (const r of solved.rectOpenings) {
    if (r.hidden) continue;
    const path=createRoundedRectHolePath(r.minXMm,r.minYMm,r.maxXMm,r.maxYMm,r.cornerRadiusMm);
    const points=path.getPoints(24);
    const vertices=points.filter((p,i)=>!i || p.distanceToSquared(points[i-1]!)>1e-14)
      .map(p=>({xMm:p.x,yMm:p.y}));
    if (vertices.length>2 && points[0]!.distanceToSquared(points[points.length-1]!)<1e-14) vertices.pop();
    cuts.push({...r,vertices});
  }
  function circle(x:number,y:number,r:number,depth:number,through:boolean,face:string) {
    if (![x,y,r,depth].every(Number.isFinite) || r<=0) return;
    // Chord error <= 0.02 mm for ordinary hardware, with cardinal points exact.
    const count=Math.min(1024,Math.max(64,4*Math.ceil(Math.PI/(4*Math.acos(1-Math.min(1,0.02/r))))));
    const vertices=Array.from({length:count},(_,i)=>{
      const angle=2*Math.PI*i/count;
      return {xMm:x+r*Math.cos(angle),yMm:y+r*Math.sin(angle)};
    });
    cuts.push({vertices,face,depthMm:depth,through});
  }
  for (const h of solved.holes) if (!h.hidden)
    circle(h.centerXMm,h.centerYMm,h.radiusMm,h.depthMm,h.through,h.face);
  for (const op of drills)
    circle(Number(op.centerXMm),Number(op.centerYMm),Number(op.diameterMm)/2,Number(op.depthMm),op.through===true,String(op.face));
  const outer=boundary ?? (solved.outerContour.length>=3?solved.outerContour:undefined);
  return cutPanelSolid(cuts.filter(c=>c.through || (c.depthMm>0 && c.depthMm<depthMm)),
    widthMm,heightMm,depthMm,false,outer);
}

function addFaceFeatureOverlays3D(
  group: THREE.Group,
  solved: SolvedFaceFeaturesResult,
  dimsMm: { widthMm: number; heightMm: number; depthMm: number },
  originOffset: THREE.Vector3,
): void {
  const halfW = dimsMm.widthMm / 2;
  const halfH = dimsMm.heightMm / 2;
  const frontZ = originOffset.z + dimsMm.depthMm / 2;
  const backZ = originOffset.z - dimsMm.depthMm / 2;

  // Translucent glass pane inside WINDOW_OPENING (supports cornerRadiusMm)
  for (const ro of solved.rectOpenings) {
    const rMm = ro.cornerRadiusMm ?? 0;
    if (ro.hidden) continue;
    if (ro.kind === 'WINDOW_OPENING' && ro.through) {
      const glassW = Math.max(4, ro.widthMm - 4);
      const glassH = Math.max(4, ro.heightMm - 4);
      const glassR = Math.max(0, rMm - 2);
      const glassGeom =
        glassR > 0.05
          ? new THREE.ExtrudeGeometry(createRoundedRectShape(glassW, glassH, glassR), {
              depth: 4,
              bevelEnabled: false,
              curveSegments: 12,
            }).translate(0, 0, -2)
          : new THREE.BoxGeometry(glassW, glassH, 4);
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.38,
        roughness: 0.15,
        metalness: 0.1,
      });
      const glassMesh = new THREE.Mesh(glassGeom, glassMat);
      glassMesh.name = `window-glass-${ro.id}`;
      glassMesh.userData = { featureId: ro.id, kind: 'WINDOW_OPENING', cornerRadiusMm: rMm };
      glassMesh.position.set(
        originOffset.x + (ro.minXMm + ro.widthMm / 2 - halfW),
        originOffset.y + (ro.minYMm + ro.heightMm / 2 - halfH),
        originOffset.z,
      );
      group.add(glassMesh);
    } else if (!ro.through && !ro.hidden) {
      // Only tint the floor. The opening and side walls belong to the part mesh.
      const back=ro.face==='BACK';
      const floor=new THREE.Mesh(new THREE.ShapeGeometry(createRoundedRectShape(ro.widthMm,ro.heightMm,rMm),24),
        new THREE.MeshStandardMaterial({color:0x665242,roughness:0.9,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
      floor.name='rect-pocket-'+ro.id;
      floor.userData={featureId:ro.id,kind:ro.kind,cornerRadiusMm:rMm};
      if (back) floor.rotation.y=Math.PI;
      floor.position.set(originOffset.x+ro.minXMm+ro.widthMm/2-halfW,originOffset.y+ro.minYMm+ro.heightMm/2-halfH,
        back?backZ+ro.depthMm:frontZ-ro.depthMm);
      group.add(floor);
    }
  }
}

function addStemwareRailsToGroup(
  targetGroup: THREE.Group,
  accW: number,
  accH: number,
  accD: number,
  opts: { railCount?: number; pitchMm?: number; slotWidthMm?: number },
  originOffset: THREE.Vector3 = new THREE.Vector3(0, 0, 0),
): number {
  const railCount = Math.max(1, Math.round(opts.railCount ?? 4));
  const rawSlotW = typeof opts.slotWidthMm === 'number' && opts.slotWidthMm > 0 ? opts.slotWidthMm : 22;
  const railW = Math.max(6, Math.min(28, rawSlotW * 0.55));
  const usableSpan = Math.max(0, accW - railW - 8);
  const desiredSpan =
    typeof opts.pitchMm === 'number' && opts.pitchMm > 0
      ? (railCount - 1) * opts.pitchMm
      : accW * ((railCount - 1) / (railCount + 1));
  const effectiveSpan = railCount === 1 ? 0 : Math.min(desiredSpan, usableSpan);
  const startX = -effectiveSpan / 2;
  const stepX = railCount === 1 ? 0 : effectiveSpan / (railCount - 1);
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.8 });
  const railH = Math.max(12, accH * 0.55);
  const railD = Math.max(20, accD * 0.85);
  for (let i = 0; i < railCount; i++) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(railW, railH, railD), railMat);
    rail.name = `stemware-rail-${i + 1}`;
    rail.userData = {
      isStemwareRail: true,
      railIndex: i,
      railCount,
      pitchMm: opts.pitchMm ?? stepX,
      slotWidthMm: rawSlotW,
    };
    rail.position.set(
      originOffset.x + (railCount === 1 ? 0 : startX + i * stepX),
      originOffset.y - accH * 0.35,
      originOffset.z,
    );
    targetGroup.add(rail);
  }
  return railCount;
}

function buildAccessoryMeshGroup3D(acc: IndependentAccessory): THREE.Group {
  const accGroup = new THREE.Group();
  accGroup.name = `accessory-${acc.id}`;
  accGroup.userData = {
    accessoryId: acc.id,
    accessoryKind: acc.kind,
    mode: acc.mode,
    ...(acc.kind === 'STEMWARE_RACK' ? { railCount: Math.max(1, Math.round(acc.railCount ?? 4)) } : {}),
  };

  const accW = acc.widthMm ?? 320;
  const accH = acc.heightMm ?? 32;
  const accD = acc.depthMm ?? 200;

  if (acc.kind === 'STEMWARE_RACK') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(accW, Math.max(8, accH * 0.35), accD),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 }),
    );
    accGroup.add(base);
    addStemwareRailsToGroup(accGroup, accW, accH, accD, {
      railCount: acc.railCount,
      pitchMm: acc.pitchMm,
      slotWidthMm: acc.slotWidthMm,
    });
  } else if (acc.kind === 'CAPITAL') {
    const lowerCrown = new THREE.Mesh(
      new THREE.BoxGeometry(accW, accH * 0.5, accD),
      new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.55 }),
    );
    lowerCrown.position.y = -accH * 0.25;
    const upperCrown = new THREE.Mesh(
      new THREE.BoxGeometry(accW + 36, accH * 0.5, accD + 24),
      new THREE.MeshStandardMaterial({ color: 0xc4a478, roughness: 0.5 }),
    );
    upperCrown.position.y = accH * 0.25;
    accGroup.add(lowerCrown, upperCrown);
  } else {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(accW, accH, accD),
      new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.55 }),
    );
    accGroup.add(shelf);
  }
  return accGroup;
}

function addSurfaceFeatures3D(
  group: THREE.Group,
  surface: StaveSurfaceSpec,
  dimsMm: { widthMm: number; heightMm: number; depthMm: number },
  originOffset: THREE.Vector3,
  faceId: string,
  faceKey: SurfaceFaceKey3D = 'FRONT',
): void {
  const visibleSurface: StaveSurfaceSpec = {
    ...surface,
    ...(surface.machiningOperations
      ? {
          machiningOperations: surface.machiningOperations.filter(
            op => !(op as { hidden?: boolean }).hidden,
          ),
        }
      : {}),
    ...(surface.surfaceElements
      ? {
          surfaceElements: surface.surfaceElements.filter(
            el => !(el as { hidden?: boolean }).hidden,
          ),
        }
      : {}),
  };

  const solved = solveSurfaceSpec({
    faceId,
    panelWidthMm: dimsMm.widthMm,
    panelHeightMm: dimsMm.heightMm,
    panelThicknessMm: dimsMm.depthMm,
    surface: visibleSurface,
  });

  const isBackFace = faceKey === 'BACK';
  const surfaceDir = isBackFace ? -1 : 1;
  const surfaceZ = originOffset.z + surfaceDir * (dimsMm.depthMm / 2);
  const stripZ = surfaceZ + surfaceDir * 0.8;
  const reliefZ = surfaceZ + surfaceDir * 0.3;
  const elementMetaById = new Map(
    (visibleSurface.surfaceElements ?? []).map(el => [el.id, el]),
  );

  for (const strip of solved.linearStrips) {
    const rawEl = elementMetaById.get(strip.id);
    if (!rawEl) continue;
    const isLight = rawEl.kind === 'LIGHT_LINER';
    const w = Math.max(2, strip.rect.widthMm);
    const h = Math.max(2, strip.rect.heightMm);
    const mat = isLight
      ? new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xfacc15,
          emissiveIntensity: 0.8,
          roughness: 0.2,
        })
      : new THREE.MeshStandardMaterial({
          color:
            rawEl.variant === 'gold'
              ? 0xfacc15
              : rawEl.variant === 'black'
                ? 0x1e293b
                : 0xe2e8f0,
          metalness: 0.85,
          roughness: 0.25,
        });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3), mat);
    mesh.position.set(
      originOffset.x - dimsMm.widthMm / 2 + strip.rect.xMm + w / 2,
      originOffset.y + dimsMm.heightMm / 2 - (strip.rect.yMm + h / 2),
      stripZ,
    );
    mesh.userData = { surfaceElementId: strip.id, surfaceKind: rawEl.kind, faceKey };
    group.add(mesh);
  }

  let fluteMat: THREE.MeshStandardMaterial | null = null;
  let kafMat: THREE.MeshStandardMaterial | null = null;
  let kafEdgeMat: THREE.LineBasicMaterial | null = null;
  let grooveMat: THREE.MeshStandardMaterial | null = null;
  let slotMat: THREE.MeshStandardMaterial | null = null;

  for (const op of solved.cncOps) {
    const positions = Array.isArray(op.grooveOffsetsMm)
      ? (op.grooveOffsetsMm as number[])
      : Array.isArray(op.groovePositionsMm)
        ? (op.groovePositionsMm as number[])
        : null;
    if ((op.type === 'FLUTED_GROOVES' || op.kind === 'FLUTED') && positions && positions.length > 0) {
      fluteMat ??= new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.05 });
      const opId = String(op.opId ?? op.id ?? 'fluted');
      const isHoriz = op.orientation === 'HORIZONTAL';
      const gLen =
        typeof op.grooveLengthMm === 'number'
          ? op.grooveLengthMm
          : isHoriz
            ? typeof op.widthMm === 'number'
              ? op.widthMm
              : dimsMm.widthMm * 0.7
            : typeof op.heightMm === 'number'
              ? op.heightMm
              : dimsMm.heightMm * 0.7;
      const gWidth = typeof op.grooveWidthMm === 'number' ? Math.max(1.5, op.grooveWidthMm) : 6;
      const gDepth = typeof op.depthMm === 'number' ? Math.max(1, op.depthMm) : 2;
      const spanStart = isHoriz
        ? typeof op.xMm === 'number'
          ? op.xMm
          : typeof op.grooveSpanStartMm === 'number'
            ? op.grooveSpanStartMm
            : 40
        : typeof op.yMm === 'number'
          ? op.yMm
          : typeof op.grooveSpanStartMm === 'number'
            ? op.grooveSpanStartMm
            : 40;
      const gw = isHoriz ? Math.max(2, gLen) : gWidth;
      const gh = isHoriz ? gWidth : Math.max(2, gLen);
      for (let idx = 0; idx < positions.length; idx++) {
        const pos = positions[idx]!;
        const fluteMesh = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 1.5), fluteMat);
        fluteMesh.name = `fluted-${opId}-${idx}`;
        fluteMesh.position.set(
          isHoriz
            ? originOffset.x - dimsMm.widthMm / 2 + spanStart + gw / 2
            : originOffset.x - dimsMm.widthMm / 2 + pos,
          isHoriz
            ? originOffset.y + dimsMm.heightMm / 2 - pos
            : originOffset.y + dimsMm.heightMm / 2 - (spanStart + gh / 2),
          reliefZ,
        );
        fluteMesh.userData = {
          machiningOpId: opId,
          kind: 'FLUTED',
          grooveIndex: idx,
          grooveOffsetMm: pos,
          depthMm: gDepth,
          faceKey,
        };
        group.add(fluteMesh);
      }
    } else if (
      op.type === 'FLUTED_PERIMETER_FRAME' &&
      typeof op.xMm === 'number' &&
      typeof op.yMm === 'number' &&
      typeof op.widthMm === 'number' &&
      typeof op.heightMm === 'number' &&
      op.widthMm > 0 &&
      op.heightMm > 0
    ) {
      const x0 = originOffset.x - dimsMm.widthMm / 2 + op.xMm;
      const x1 = x0 + op.widthMm;
      const y0 = originOffset.y + dimsMm.heightMm / 2 - op.yMm;
      const y1 = y0 - op.heightMm;
      const framePts = [
        new THREE.Vector3(x0, y0, reliefZ + surfaceDir * 0.2),
        new THREE.Vector3(x1, y0, reliefZ + surfaceDir * 0.2),
        new THREE.Vector3(x1, y1, reliefZ + surfaceDir * 0.2),
        new THREE.Vector3(x0, y1, reliefZ + surfaceDir * 0.2),
      ];
      const frameLoop = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(framePts),
        new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.75 }),
      );
      const frameOpId = String(op.opId ?? 'fluted-frame');
      frameLoop.name = `fluted-frame-${frameOpId}`;
      frameLoop.userData = { machiningOpId: frameOpId, kind: 'FLUTED_PERIMETER_FRAME', faceKey };
      group.add(frameLoop);
    } else if (op.type === 'KAF_TARASH_POCKETS' && Array.isArray(op.pockets)) {
      kafMat ??= new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88, metalness: 0.04 });
      kafEdgeMat ??= new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.7 });
      const opId = String(op.opId ?? 'kaf-tarash');
      const depthMm = typeof op.depthMm === 'number' ? op.depthMm : 4;
      const pocketZThick = Math.min(2, Math.max(0.8, depthMm * 0.25));
      const pockets = op.pockets as Array<{ xMm: number; yMm: number; widthMm: number; heightMm: number }>;
      for (let idx = 0; idx < pockets.length; idx++) {
        const p = pockets[idx]!;
        if (!(p.widthMm > 0 && p.heightMm > 0)) continue;
        const pocketGeom = new THREE.BoxGeometry(p.widthMm, p.heightMm, pocketZThick);
        const pocketMesh = new THREE.Mesh(pocketGeom, kafMat);
        pocketMesh.name = `kaf-tarash-${opId}-${idx}`;
        const cx = originOffset.x - dimsMm.widthMm / 2 + p.xMm + p.widthMm / 2;
        const cy = originOffset.y + dimsMm.heightMm / 2 - (p.yMm + p.heightMm / 2);
        pocketMesh.position.set(cx, cy, surfaceZ + surfaceDir * (pocketZThick * 0.25));
        pocketMesh.userData = {
          machiningOpId: opId,
          kind: 'KAF_TARASH',
          pocketIndex: idx,
          depthMm,
          rect: { xMm: p.xMm, yMm: p.yMm, widthMm: p.widthMm, heightMm: p.heightMm },
          faceKey,
        };
        const edgeOutline = new THREE.LineSegments(new THREE.EdgesGeometry(pocketGeom), kafEdgeMat);
        edgeOutline.position.copy(pocketMesh.position);
        group.add(pocketMesh, edgeOutline);
      }
    } else if (
      op.type === 'CNC_GROOVE' &&
      typeof op.xMm === 'number' &&
      typeof op.yMm === 'number' &&
      typeof op.widthMm === 'number' &&
      typeof op.heightMm === 'number' &&
      op.widthMm > 0 &&
      op.heightMm > 0
    ) {
      grooveMat ??= new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.05 });
      const opId = String(op.opId ?? 'cnc-groove');
      const depthMm = typeof op.depthMm === 'number' ? op.depthMm : 5;
      const gw = Math.max(1.5, op.widthMm);
      const gh = Math.max(1.5, op.heightMm);
      const grooveMesh = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 1.6), grooveMat);
      grooveMesh.name = `cnc-groove-${opId}`;
      grooveMesh.position.set(
        originOffset.x - dimsMm.widthMm / 2 + op.xMm + op.widthMm / 2,
        originOffset.y + dimsMm.heightMm / 2 - (op.yMm + op.heightMm / 2),
        reliefZ,
      );
      grooveMesh.userData = {
        machiningOpId: opId,
        kind: 'CNC_GROOVE',
        depthMm,
        rect: { xMm: op.xMm, yMm: op.yMm, widthMm: op.widthMm, heightMm: op.heightMm },
        faceKey,
      };
      group.add(grooveMesh);
    } else if (op.type === 'STEMWARE_RACK_SLOTS') {
      slotMat ??= new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.1 });
      const accId = String(op.accessoryId ?? 'stemware');
      const railCount = Math.max(1, Math.round(typeof op.railCount === 'number' ? op.railCount : 1));
      const pitchMm = typeof op.pitchMm === 'number' ? op.pitchMm : 60;
      const slotW = Math.min(dimsMm.widthMm, typeof op.slotWidthMm === 'number' ? op.slotWidthMm : dimsMm.widthMm);
      const slotH = 18;
      const slotX = typeof op.xMm === 'number' ? op.xMm : 0;
      const slotY =
        typeof op.yMm === 'number'
          ? op.yMm
          : typeof op.offsetYMm === 'number'
            ? op.offsetYMm
            : op.position === 'BOTTOM'
              ? Math.max(0, dimsMm.heightMm - slotH)
              : 0;
      const clampedY = Math.max(0, Math.min(dimsMm.heightMm - slotH, slotY));
      for (let r = 0; r < railCount; r++) {
        const clampedX = Math.max(0, Math.min(dimsMm.widthMm - slotW, slotX + r * pitchMm));
        const slotMesh = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(4, slotW), Math.min(dimsMm.heightMm, slotH), 1.6),
          slotMat,
        );
        slotMesh.name = `stemware-slot-${accId}-${r}`;
        slotMesh.position.set(
          originOffset.x - dimsMm.widthMm / 2 + clampedX + slotW / 2,
          originOffset.y + dimsMm.heightMm / 2 - (clampedY + slotH / 2),
          reliefZ,
        );
        slotMesh.userData = {
          machiningOpId: accId,
          kind: 'STEMWARE_RACK_SLOTS',
          railIndex: r,
          railCount,
          faceKey,
        };
        group.add(slotMesh);
      }
    }
  }

  for (const acc of surface.independentAccessories ?? []) {
    if (acc.mode === 'MACHINING_ONLY') continue;
    const accGroup = buildAccessoryMeshGroup3D(acc);
    const accH = acc.heightMm ?? 32;
    const accD = acc.depthMm ?? 180;
    const offsetYMm =
      typeof acc.offsetYMm === 'number'
        ? acc.offsetYMm
        : acc.position === 'TOP'
          ? Math.max(0, dimsMm.heightMm - accH)
          : 0;
    accGroup.position.set(
      originOffset.x,
      originOffset.y - dimsMm.heightMm / 2 + offsetYMm + accH / 2,
      surfaceZ + surfaceDir * (accD / 2),
    );
    group.add(accGroup);
  }

  // Positive Volumes (+Z Protrusions: RAISED_PAD, APPLIED_MOLDING, POSITIVE_SLATS)
  const visiblePositiveVols = (surface.positiveVolumes ?? []).filter(pv => !pv.hidden);
  if (visiblePositiveVols.length > 0) {
    const solvedPos = solvePositiveVolumes({
      panelWidthMm: dimsMm.widthMm,
      panelHeightMm: dimsMm.heightMm,
      panelThicknessMm: dimsMm.depthMm,
      volumes: visiblePositiveVols,
    });
    const posMat = new THREE.MeshStandardMaterial({
      color: 0xd9b98b,
      roughness: 0.45,
      metalness: 0.05,
    });
    const posEdgeMat = new THREE.LineBasicMaterial({ color: 0x10b981 });
    for (const reg of solvedPos.regions) {
      if (reg.hidden) continue;
      const pvDir = reg.face === 'BACK' ? -surfaceDir : surfaceDir;
      const pvBaseZ = originOffset.z + pvDir * (dimsMm.depthMm / 2);
      const pvZ = pvBaseZ + pvDir * (reg.thicknessMm / 2);
      const geom =
        reg.cornerRadiusMm > 0.05
          ? new THREE.ExtrudeGeometry(
              createRoundedRectShape(reg.widthMm, reg.heightMm, reg.cornerRadiusMm),
              { depth: reg.thicknessMm, bevelEnabled: false, curveSegments: 12 },
            ).translate(0, 0, -reg.thicknessMm / 2)
          : new THREE.BoxGeometry(reg.widthMm, reg.heightMm, reg.thicknessMm);
      const pvMesh = new THREE.Mesh(geom, posMat);
      pvMesh.name = `positive-vol-${reg.opId}-${reg.subKey}`;
      pvMesh.position.set(
        originOffset.x + (reg.minXMm + reg.widthMm / 2 - dimsMm.widthMm / 2),
        originOffset.y + (reg.minYMm + reg.heightMm / 2 - dimsMm.heightMm / 2),
        pvZ,
      );
      pvMesh.userData = {
        positiveVolumeId: reg.opId,
        positiveVolumeKind: reg.kind,
        thicknessMm: reg.thicknessMm,
        face: reg.face,
        ...(reg.mountMethod ? { mountMethod: reg.mountMethod } : {}),
      };
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(geom), posEdgeMat);
      pvMesh.add(outline);
      group.add(pvMesh);
    }
  }
}

export function buildRowGroup3D(
  compiledRow: CompiledStudioRow,
  draft?: StudioDraft,
  activeFaceId?: string | null,
): THREE.Group {
  const rowGroup = new THREE.Group();
  rowGroup.name = `row-${compiledRow.studioRowId}`;
  rowGroup.userData = {
    studioRowId: compiledRow.studioRowId,
    kind: compiledRow.kind,
    label: compiledRow.label ?? compiledRow.studioRowId,
  };

  const bomByPartId = new Map<string, CanonicalBomItem>();
  for (const item of compiledRow.bomItems) {
    bomByPartId.set(item.partId, item);
  }
  const canvasByPartId = new Map<string, ResolvedFaceCanvas>();
  for (const rc of compiledRow.resolvedFaceCanvases) {
    if (rc.partId) canvasByPartId.set(rc.partId, rc);
  }

  const draftRow = draft?.rows.find(r => r.studioRowId === compiledRow.studioRowId) ?? null;

  // Phase 13: Extrude real 2D cross-section profiles into 3D sticks with semantic explosion vectors
  if (draftRow?.kind === 'LINEAR_TRIM' && compiledRow.linearTrim) {
    const solvedTrim = compiledRow.linearTrim;
    const secParts = solvedTrim.crossSection2D.parts;
    const sticks = solvedTrim.sticks.length > 0 ? solvedTrim.sticks : [];
    const totalLen = Math.max(
      10,
      sticks.reduce((sum, s) => sum + s.finishedLengthMm * s.quantity, 0),
    );
    let cursorX = -totalLen / 2;

    const ROLE_HEX: Record<string, number> = {
      VISIBLE_FACADE: 0xd99e5c,
      LAMINATION_CORE: 0xb46630,
      HIDDEN_SUBSTRUCTURE: 0x64748b,
      LINER: 0x38bdf8,
    };

    const EXPLOSION_BY_SEC_KEY: Record<string, { dx: number; dy: number; dz: number }> = {
      'top-cap': { dx: 0, dy: 80, dz: 30 },
      'under-crown': { dx: 0, dy: -60, dz: 15 },
      backer: { dx: 0, dy: 0, dz: -70 },
      'liner-channel': { dx: 0, dy: -45, dz: 20 },
      'front-return-lip': { dx: 0, dy: -35, dz: 55 },
      'main-body': { dx: 0, dy: 0, dz: 0 },
      'cover-panel': { dx: 0, dy: 0, dz: 0 },
    };

    for (const stick of sticks) {
      for (let q = 0; q < stick.quantity; q++) {
        const stickLen = Math.max(10, stick.finishedLengthMm);
        const stickCenterX = cursorX + stickLen / 2;
        cursorX += stickLen + 8;

        for (const secPart of secParts) {
          if (secPart.polygon.length < 3) continue;
          const bomRole =
            secPart.partKey === 'top-cap'
              ? `${stick.stickKey}-topcap`
              : secPart.partKey === 'backer'
                ? `${stick.stickKey}-backer`
                : secPart.partKey === 'under-crown'
                  ? `${stick.stickKey}-undercrown`
                  : secPart.partKey === 'front-return-lip'
                    ? `${stick.stickKey}-front-return`
                    : `${stick.stickKey}-body`;
          const matchingPl = compiledRow.placements3D.find(
            p => p.partKind === 'COMPONENT' && p.partKey.startsWith(bomRole),
          );
          const partKey = matchingPl?.partKey ?? `${stick.stickKey}-${secPart.partKey}`;
          const partIdStr = matchingPl?.partId ?? `${compiledRow.studioRowId}/${partKey}`;

          if (isScenePartHidden(draft, draftRow, partKey, partIdStr)) {
            continue;
          }

          const shape = new THREE.Shape();
          shape.moveTo(secPart.polygon[0]!.xMm, secPart.polygon[0]!.yMm);
          for (let i = 1; i < secPart.polygon.length; i++) {
            shape.lineTo(secPart.polygon[i]!.xMm, secPart.polygon[i]!.yMm);
          }
          shape.closePath();

          const geom = new THREE.ExtrudeGeometry(shape, {
            depth: stickLen,
            bevelEnabled: false,
            curveSegments: 6,
          });
          geom.translate(0, 0, -stickLen / 2);

          const isLiner = secPart.role === 'LINER';
          const mat = new THREE.MeshStandardMaterial({
            color: ROLE_HEX[secPart.role] ?? 0xd99e5c,
            roughness: isLiner ? 0.25 : 0.65,
            metalness: isLiner ? 0.35 : 0.05,
            ...(isLiner ? { emissive: 0x0284c7, emissiveIntensity: 0.45 } : {}),
          });

          const mesh = new THREE.Mesh(geom, mat);
          mesh.rotation.y = -Math.PI / 2;
          mesh.position.set(stickCenterX, 0, 0);
          mesh.name = `trim-${partKey}-${q}`;
          const ev = EXPLOSION_BY_SEC_KEY[secPart.partKey] ?? { dx: 0, dy: 0, dz: 0 };
          mesh.userData = {
            studioRowId: compiledRow.studioRowId,
            partKey,
            partId: partIdStr,
            partKind: 'COMPONENT',
            isPrimaryMesh: true,
            basePosition: { x: stickCenterX, y: 0, z: 0 },
            explosionVector: ev,
          };

          const edgeGeom = new THREE.EdgesGeometry(geom, 24);
          const edgeMat = new THREE.LineBasicMaterial({
            color: 0x334155,
            transparent: true,
            opacity: 0.4,
          });
          const edges = new THREE.LineSegments(edgeGeom, edgeMat);
          edges.userData = { isEdgeOutline: true };
          mesh.add(edges);

          rowGroup.add(mesh);
        }
      }
    }

    return rowGroup;
  }

  // Fallback for RECT_FILLETED COLUMN rows if studio-draft hasn't produced placements3D yet
  let placements = compiledRow.placements3D;
  const rectFilletedSolved = resolveRectFilletedForRow(draftRow);
  if (placements.length === 0 && rectFilletedSolved && draftRow) {
    placements = buildRectFilletedColumnPlacements3D({
      studioRowId: draftRow.studioRowId,
      subPartId: `${draftRow.studioRowId}-sub`,
      subPieceIds: [`${draftRow.studioRowId}-piece-0`],
      solvedFilleted: rectFilletedSolved,
    });
  }

  const excludedFilletedRowSegments = new Set<string>();
  const excludedAccessoryPartKeys = new Set<string>();
  const compositeRowSegment = encodeURIComponent(compiledRow.studioRowId);
  if (draftRow?.kind === 'COMPOSITE_PROJECT') {
    const compSpec = draftRow.spec as StudioCompositeProjectSpec;
    for (const sub of compSpec.subItems ?? []) {
      if (sub.kind === 'COLUMN') {
        const subColSpec = (sub.spec as { columnSpec?: { kind?: string } })?.columnSpec;
        if (subColSpec?.kind === 'RECT_FILLETED') {
          excludedFilletedRowSegments.add(
            encodeURIComponent(`${compiledRow.studioRowId}__${sub.subItemId}`),
          );
        }
      } else if (sub.kind === 'ACCESSORY') {
        excludedAccessoryPartKeys.add(`sub-${sub.subItemId}`);
      }
    }
  }

  for (const placement of placements) {
    // Eye (display-only): parametric part / layer eye, or `row.hiddenPartKeys` for other rows.
    if (
      draftRow &&
      placement.partKind !== 'SUB_ASSEMBLY' &&
      isScenePartHidden(draft, draftRow, placement.partKey, placement.partId)
    ) {
      continue;
    }
    if (draftRow?.kind === 'COMPOSITE_PROJECT') {
      const partRowSegment = placement.partId.split('/')[1];
      if (partRowSegment && excludedFilletedRowSegments.has(partRowSegment)) {
        continue;
      }
      if (
        placement.partKind === 'COMPONENT' &&
        partRowSegment === compositeRowSegment &&
        excludedAccessoryPartKeys.has(placement.partKey)
      ) {
        continue;
      }
    }
    const node = buildPlacementNode(
      placement,
      compiledRow,
      bomByPartId,
      canvasByPartId,
      draft,
      activeFaceId,
    );
    rowGroup.add(node);
  }

  // Phase 8 COMPOSITE_PROJECT sub-items: render RECT_FILLETED & ACCESSORY sub-items shifted by transform3D
  if (draftRow?.kind === 'COMPOSITE_PROJECT') {
    const compSpec = draftRow.spec as StudioCompositeProjectSpec;
    const parentUnitPlacements = placements.filter(
      p => p.partKind === 'SUB_ASSEMBLY' && p.partKey === 'composite-project',
    );
    const unitCount = Math.max(1, draftRow.quantity ?? 1, parentUnitPlacements.length);
    const unitOffsetsX = Array.from({ length: unitCount }, (_, q) =>
      parentUnitPlacements[q]?.positionMm.x ?? q * 2200,
    );

    for (let q = 0; q < unitCount; q++) {
      const unitOffsetX = unitOffsetsX[q]!;
      const unitSuffix = q === 0 ? '' : `-u${q + 1}`;

      for (const sub of compSpec.subItems ?? []) {
        const tx = (sub.transform3D?.xMm ?? 0) + unitOffsetX;
        const ty = sub.transform3D?.yMm ?? 0;
        const tz = sub.transform3D?.zMm ?? 0;
        const ry = ((sub.transform3D?.rotYDeg ?? 0) * Math.PI) / 180;

        if (sub.kind === 'COLUMN') {
          const subColSpec = (sub.spec as { columnSpec?: { kind?: string } })?.columnSpec;
          if (subColSpec?.kind === 'RECT_FILLETED') {
            const solved = solveRectFilleted(subColSpec as unknown as RectFilletedSpec);
            const subPlacements = buildRectFilletedColumnPlacements3D({
              studioRowId: `${draftRow.studioRowId}-${sub.subItemId}`,
              subPartId: `${sub.subItemId}-sub`,
              subPieceIds: [`${sub.subItemId}-piece-${q}`],
              solvedFilleted: solved,
            });
            const subGroup = new THREE.Group();
            subGroup.name = `composite-sub-${sub.subItemId}${unitSuffix}`;
            subGroup.userData = {
              subItemId: sub.subItemId,
              subKind: 'RECT_FILLETED',
              unitIndex: q,
            };
            subGroup.position.set(tx, ty, tz);
            subGroup.rotation.y = ry;
            for (const p of subPlacements) {
              if (
                p.partKind !== 'SUB_ASSEMBLY' &&
                isScenePartHidden(draft, draftRow, p.partKey, p.partId)
              ) {
                continue;
              }
              const matchedArc = solved.curvedArcs.find(a => a.arcId === p.partKey);
              if (matchedArc) {
                const arcMesh = new THREE.Mesh(
                  buildCurvedSkinGeometry({
                    radiusMm:
                      matchedArc.skinDevelopment?.layers?.[0]?.neutralAxisRadiusMm ??
                      matchedArc.finishedRadiusMm,
                    sweepDeg: matchedArc.sweepDeg,
                    startFrac: 0,
                    endFrac: 1,
                    heightMm: p.dimsMm.heightMm,
                    thicknessMm: p.dimsMm.depthMm,
                    segments: 20,
                  }),
                  new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.55 }),
                );
                arcMesh.name = `${p.partKey}-mesh`;
                arcMesh.userData = {
                  studioRowId: draftRow.studioRowId,
                  pieceInstanceId: p.pieceInstanceId,
                  partKind: 'COMPONENT',
                  isPrimaryMesh: true,
                  isCurvedArc: true,
                  partKey: p.partKey,
                  materialRole: p.materialRole,
                  basePosition: { ...p.positionMm },
                  explosionVector: { ...p.explosionVector },
                };
                arcMesh.position.set(p.positionMm.x, p.positionMm.y, p.positionMm.z);
                arcMesh.rotation.set(p.rotationRad.x, p.rotationRad.y, p.rotationRad.z);
                subGroup.add(arcMesh);
              } else if (p.partKind === 'COMPONENT') {
                const boxMesh = new THREE.Mesh(
                  new THREE.BoxGeometry(p.dimsMm.widthMm, p.dimsMm.heightMm, p.dimsMm.depthMm),
                  new THREE.MeshStandardMaterial({
                    color: p.materialRole === 'HIDDEN_SUBSTRUCTURE' ? 0x64748b : 0xd6b88d,
                    roughness: 0.55,
                  }),
                );
                boxMesh.name = `${p.partKey}-mesh`;
                boxMesh.userData = {
                  studioRowId: draftRow.studioRowId,
                  pieceInstanceId: p.pieceInstanceId,
                  partKind: 'COMPONENT',
                  isPrimaryMesh: true,
                  partKey: p.partKey,
                  materialRole: p.materialRole,
                  basePosition: { ...p.positionMm },
                  explosionVector: { ...p.explosionVector },
                };
                boxMesh.position.set(p.positionMm.x, p.positionMm.y, p.positionMm.z);
                boxMesh.rotation.set(p.rotationRad.x, p.rotationRad.y, p.rotationRad.z);
                subGroup.add(boxMesh);
              }
            }
            rowGroup.add(subGroup);
          }
        } else if (sub.kind === 'ACCESSORY') {
          const rawAcc = sub.spec as Partial<IndependentAccessory>;
          const accH = rawAcc.heightMm ?? 28;
          const acc: IndependentAccessory = {
            id: rawAcc.id ?? sub.subItemId,
            kind: rawAcc.kind ?? 'SHELF',
            mode: rawAcc.mode ?? 'INDEPENDENT_PART',
            quantity: rawAcc.quantity ?? 1,
            label: rawAcc.label ?? sub.label,
            widthMm: rawAcc.widthMm ?? 400,
            depthMm: rawAcc.depthMm ?? 200,
            heightMm: accH,
            offsetYMm: rawAcc.offsetYMm ?? 0,
            ...(rawAcc.railCount !== undefined ? { railCount: rawAcc.railCount } : {}),
            ...(rawAcc.pitchMm !== undefined ? { pitchMm: rawAcc.pitchMm } : {}),
            ...(rawAcc.slotWidthMm !== undefined ? { slotWidthMm: rawAcc.slotWidthMm } : {}),
            ...(rawAcc.slotDepthMm !== undefined ? { slotDepthMm: rawAcc.slotDepthMm } : {}),
          };
          const accPlacementKey = `sub-${sub.subItemId}`;
          const accNodeKey = `accessory-${acc.id}`;
          if (
            isScenePartHidden(draft, draftRow, accPlacementKey) ||
            isScenePartHidden(draft, draftRow, accNodeKey)
          ) {
            continue;
          }
          const accMesh = buildAccessoryMeshGroup3D(acc);
          accMesh.name = `accessory-${acc.id}${unitSuffix}`;
          accMesh.userData = {
            ...accMesh.userData,
            studioRowId: draftRow.studioRowId,
            partKind: 'COMPONENT',
            partKey: accNodeKey,
            unitIndex: q,
          };
          accMesh.position.set(tx, ty + accH / 2, tz);
          accMesh.rotation.y = ry;
          rowGroup.add(accMesh);
        }
      }
    }
  }

  return rowGroup;
}

function matchesPairRef(
  compUd: Record<string, unknown>,
  ref: ScenePairPartMatch | null | undefined,
): boolean {
  if (!ref) return false;
  if (compUd.studioRowId !== ref.rowId) return false;
  if (ref.partId && compUd.partId === ref.partId) return true;
  if (typeof compUd.partKey === 'string' && compUd.partKey === ref.partKey) return true;
  if (ref.faceId) {
    if (compUd.activeFaceId === ref.faceId) return true;
    if (compUd.partKey === `stave-${ref.faceId}` || compUd.partKey === `strip-${ref.faceId}`) {
      return true;
    }
  }
  return false;
}

function resolveComponentHighlightRole(
  compUd: Record<string, unknown>,
  visibility?: SceneVisibilityOptions,
): 'collision' | 'pairA' | 'pairB' | 'pairOther' | null {
  if (typeof compUd.partId === 'string' && visibility?.collidingPartIds?.has(compUd.partId)) {
    return 'collision';
  }
  if (matchesPairRef(compUd, visibility?.pairPartA)) return 'pairA';
  if (matchesPairRef(compUd, visibility?.pairPartB)) return 'pairB';
  if (visibility?.pairOtherParts?.some(other => matchesPairRef(compUd, other))) return 'pairOther';
  return null;
}

export function applySceneDisplayMode(
  root: THREE.Object3D,
  displayMode: Viewer3DDisplayMode,
  explosionPct = 0,
  visibility?: SceneVisibilityOptions,
): void {
  const clampedPct = Math.max(0, Math.min(100, explosionPct));
  const factor = displayMode === 'exploded' ? clampedPct / 100 : 0;
  const isEngineering = displayMode === 'engineering';
  const hiddenSet = visibility?.hiddenPartKeys;
  const isolatedKey = visibility?.isolatedPartKey ?? null;
  const isolatedRowId = visibility?.isolatedRowId ?? null;
  const xrayBody = Boolean(visibility?.xrayBody);

  const componentRoleMap = new Map<
    THREE.Object3D,
    'collision' | 'pairA' | 'pairB' | 'pairOther' | null
  >();

  root.traverse(obj => {
    const ud = obj.userData;
    if (!ud) return;

    if (ud.partKind === 'COMPONENT' && typeof ud.partKey === 'string') {
      // ROW_ISOLATION_PART_KEY ('*') keeps every part of `isolatedRowId`.
      const outsideIsolation = Boolean(
        isolatedKey &&
          ((isolatedKey !== ROW_ISOLATION_PART_KEY && ud.partKey !== isolatedKey) ||
            (isolatedRowId !== null &&
              typeof ud.studioRowId === 'string' &&
              ud.studioRowId !== isolatedRowId)),
      );
      const hiddenByFilter = outsideIsolation || Boolean(hiddenSet?.has(ud.partKey));
      obj.visible = !hiddenByFilter;
      componentRoleMap.set(obj, resolveComponentHighlightRole(ud, visibility));
    }

    if (ud.basePosition && ud.explosionVector) {
      const bp = ud.basePosition as { x: number; y: number; z: number };
      const ev = ud.explosionVector as { dx: number; dy: number; dz: number };
      obj.position.set(
        bp.x + ev.dx * factor,
        bp.y + ev.dy * factor,
        bp.z + ev.dz * factor,
      );
    }

    if (ud.engineeringOnly) {
      obj.visible = isEngineering;
    }

    if (ud.isPrimaryMesh && (obj as THREE.Mesh).material) {
      const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (ud.baseEmissiveHex === undefined) {
        ud.baseEmissiveHex = mat.emissive.getHex();
        ud.baseEmissiveIntensity = mat.emissiveIntensity;
      }
      let role: 'collision' | 'pairA' | 'pairB' | 'pairOther' | null = null;
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (componentRoleMap.has(cur)) {
          role = componentRoleMap.get(cur) ?? null;
          break;
        }
        cur = cur.parent;
      }
      if (role === 'collision') {
        mat.emissive.setHex(0xdc5b5b);
        mat.emissiveIntensity = 0.45;
      } else if (role === 'pairA') {
        mat.emissive.setHex(0x2f7fe0);
        mat.emissiveIntensity = 0.42;
      } else if (role === 'pairB') {
        mat.emissive.setHex(0x0d9488);
        mat.emissiveIntensity = 0.42;
      } else if (role === 'pairOther') {
        mat.emissive.setHex(0x6366f1);
        mat.emissiveIntensity = 0.36;
      } else {
        mat.emissive.setHex(Number(ud.baseEmissiveHex) || 0x000000);
        mat.emissiveIntensity = Number(ud.baseEmissiveIntensity) || 0;
      }
      const xrayThisMesh = xrayBody && Boolean(ud.isColumnBodyStave) && !isEngineering;
      mat.wireframe = isEngineering;
      const baseOpacity = ud.baseOpacity ?? 1;
      mat.transparent = isEngineering || xrayThisMesh || baseOpacity < 1;
      mat.opacity = isEngineering ? 0.35 : xrayThisMesh ? 0.2 : baseOpacity;
      mat.depthWrite = !xrayThisMesh && (isEngineering || baseOpacity === 1);
      mat.needsUpdate = true;
    }

    if (ud.isEdgeOutline && (obj as THREE.LineSegments).material) {
      const mat = (obj as THREE.LineSegments).material as THREE.LineBasicMaterial;
      let role: 'collision' | 'pairA' | 'pairB' | 'pairOther' | null = null;
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (componentRoleMap.has(cur)) {
          role = componentRoleMap.get(cur) ?? null;
          break;
        }
        cur = cur.parent;
      }
      const activeSt = Boolean(ud.isActiveStave);
      if (role === 'collision') {
        mat.opacity = 0.95;
        mat.color.setHex(0xdc5b5b);
      } else if (role === 'pairA') {
        mat.opacity = 0.95;
        mat.color.setHex(0x5ca7f8);
      } else if (role === 'pairB') {
        mat.opacity = 0.95;
        mat.color.setHex(0x2dd4bf);
      } else if (role === 'pairOther') {
        mat.opacity = 0.95;
        mat.color.setHex(0x818cf8);
      } else {
        mat.opacity = isEngineering || activeSt ? 0.95 : 0.4;
        mat.color.setHex(isEngineering || activeSt ? 0x38bdf8 : 0x334155);
      }
      mat.needsUpdate = true;
    }
  });
}

export function buildStudioScene(
  plan: CanonicalOrderPlan,
  options: StudioSceneBuildOptions = {},
): BuiltStudioScene {
  const scope = options.scope ?? 'active_row';
  const displayMode = options.displayMode ?? 'finished';
  const explosionPct = options.explosionPct ?? (displayMode === 'exploded' ? 60 : 0);
  const rowGapMm = options.rowGapMm ?? 220;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1e2024);

  const ambient = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
  keyLight.position.set(1400, 2200, 1800);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
  fillLight.position.set(-1200, 800, -1400);
  scene.add(fillLight);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'studio-root';
  scene.add(rootGroup);

  const assemblyId = (r: CompiledStudioRow) =>
    r.placements3D.find(p => p.parentAssemblyId?.startsWith('board:'))?.parentAssemblyId;
  let targetRows: CompiledStudioRow[];
  if (scope === 'whole_order') {
    targetRows = plan.rows;
  } else {
    const active =
      (options.activeRowId
        ? plan.rows.find(r => r.studioRowId === options.activeRowId)
        : undefined) ?? plan.rows[0];
    const group = active && assemblyId(active);
    targetRows = group ? plan.rows.filter(r => assemblyId(r) === group) : active ? [active] : [];
  }

  const rowGroups: THREE.Group[] = [];
  let placementCount = 0;
  let componentCount = 0;
  const units = new Map<string, THREE.Group[]>();

  for (let i = 0; i < targetRows.length; i++) {
    const compiledRow = targetRows[i]!;
    // Row eye / row layer eye hides the whole row in 3D (display only).
    const draftRowForEye = options.draft?.rows.find(r => r.studioRowId === compiledRow.studioRowId);
    if (draftRowForEye && isRowHiddenInScene(options.draft, draftRowForEye)) {
      continue;
    }
    const rowGroup = buildRowGroup3D(compiledRow, options.draft, options.activeFaceId);
    const synthesizedCount =
      compiledRow.placements3D.length > 0 ? compiledRow.placements3D.length : rowGroup.children.length;
    const synthesizedComponents =
      compiledRow.placements3D.length > 0
        ? compiledRow.placements3D.filter(p => p.partKind === 'COMPONENT').length
        : Math.max(0, rowGroup.children.length);
    placementCount += synthesizedCount;
    componentCount += synthesizedComponents;

    if (compiledRow.kind === 'CURVE_ARCH' && options.curveOrientation === 'vertical_arch') {
      rowGroup.rotation.x = -Math.PI / 2;
      rowGroup.updateMatrixWorld(true);
      const orientedBox = new THREE.Box3().setFromObject(rowGroup);
      if (!orientedBox.isEmpty()) {
        rowGroup.position.y -= orientedBox.min.y;
      }
    }

    if (scope === 'whole_order') {
      const key = assemblyId(compiledRow) ?? 'row:' + compiledRow.studioRowId;
      if (!units.has(key)) units.set(key, []);
      units.get(key)!.push(rowGroup);
    }

    rootGroup.add(rowGroup);
    rowGroups.push(rowGroup);
  }

  // A mounted set occupies a single slot even if its rows are interleaved.
  let cursorX: number | undefined;
  for (const unit of units.values()) {
    const box = new THREE.Box3();
    for (const group of unit) box.expandByObject(group);
    if (box.isEmpty()) continue;
    const offset = cursorX === undefined ? 0 : cursorX - box.min.x;
    for (const group of unit) group.position.x += offset;
    cursorX = box.max.x + offset + rowGapMm;
  }
  applySceneDisplayMode(rootGroup, displayMode, explosionPct);

  const bounds = new THREE.Box3().setFromObject(rootGroup);
  const boundsCenter = new THREE.Vector3();
  const boundsSize = new THREE.Vector3();
  if (!bounds.isEmpty()) {
    bounds.getCenter(boundsCenter);
    bounds.getSize(boundsSize);
  } else {
    boundsCenter.set(0, 400, 0);
    boundsSize.set(600, 800, 200);
  }

  // Subtle floor grid aligned to Y=0
  const maxSpan = Math.max(1200, boundsSize.x * 1.8, boundsSize.z * 1.8);
  const grid = new THREE.GridHelper(maxSpan, 24, 0x3d414a, 0x2a2d34);
  grid.position.set(boundsCenter.x, 0, boundsCenter.z);
  // Grid lines at Y=0 must not mask the lower selection edge in front view.
  grid.material.depthWrite = false;
  grid.renderOrder = -1;
  scene.add(grid);

  return {
    scene,
    rootGroup,
    rowGroups,
    placementCount,
    componentCount,
    bounds,
    boundsCenter,
    boundsSize,
  };
}

export function computeCameraPoseForPreset(
  preset: Viewer3DCameraPreset,
  center: THREE.Vector3,
  size: THREE.Vector3,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const maxDim = Math.max(300, size.x, size.y, size.z);
  const dist = maxDim * 1.75;
  const target = center.clone();

  switch (preset) {
    case 'front':
      return {
        position: new THREE.Vector3(center.x, center.y, center.z + dist),
        target,
      };
    case 'back':
      return {
        position: new THREE.Vector3(center.x, center.y, center.z - dist),
        target,
      };
    case 'top':
      return {
        position: new THREE.Vector3(center.x, center.y + dist, center.z + 1),
        target,
      };
    case 'isometric':
    default:
      return {
        position: new THREE.Vector3(
          center.x + dist * 0.72,
          center.y + dist * 0.45,
          center.z + dist * 0.72,
        ),
        target,
      };
  }
}
