import * as THREE from 'three';
import type {
  AssemblyPlacement3D,
  CanonicalBomItem,
  CanonicalOrderPlan,
  CompiledStudioRow,
  CurveDevelopmentSnapshot,
  GrainAxis3D,
  IndependentAccessory,
  JointAnchor3D,
  JointKind3D,
  RectFilletedSolveResult,
  RectFilletedSpec,
  ResolvedFaceCanvas,
  ResolvedFaceZone,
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
  solveRectFilleted,
  solveSurfaceSpec,
} from '@warehouse-os/wood-engine';
import {
  resolveEffectiveDoorVisuals,
  resolveRowOrFaceMiterVisuals,
  type EffectiveMiterVisuals,
} from './catalog-model-canvas';
import { findStandardColor } from '@/lib/ral-colors';

export type Viewer3DDisplayMode = 'finished' | 'engineering' | 'exploded';
export type Viewer3DRowScope = 'active_row' | 'whole_order';
export type Viewer3DCameraPreset = 'front' | 'back' | 'isometric' | 'top';
export type Viewer3DCurveOrientation = 'horizontal' | 'vertical_arch';

export interface SceneVisibilityOptions {
  hiddenPartKeys?: ReadonlySet<string>;
  isolatedPartKey?: string | null;
  xrayBody?: boolean;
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
  const bevelMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.4,
    metalness: 0.12,
  });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24 });
  const zFace = originOffset.z + dimsMm.depthMm / 2 + 0.5;
  const zBack = originOffset.z - dimsMm.depthMm / 2 - 0.5;

  const addBevelEdge = (w: number, h: number, x: number, y: number) => {
    const stripGeom = new THREE.BoxGeometry(w, h, 2.5);
    const stripMesh = new THREE.Mesh(stripGeom, bevelMat);
    stripMesh.position.set(x, y, zFace);
    bevelGroup.add(stripMesh);

    const pts = [
      new THREE.Vector3(x - w / 2, y - h / 2, zBack),
      new THREE.Vector3(x - w / 2, y - h / 2, zFace),
      new THREE.Vector3(x + w / 2, y + h / 2, zFace),
      new THREE.Vector3(x + w / 2, y + h / 2, zBack),
    ];
    bevelGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
  };

  if (miter.left) {
    addBevelEdge(bevelBand, dimsMm.heightMm, originOffset.x - dimsMm.widthMm / 2 + bevelBand / 2, originOffset.y);
  }
  if (miter.right) {
    addBevelEdge(bevelBand, dimsMm.heightMm, originOffset.x + dimsMm.widthMm / 2 - bevelBand / 2, originOffset.y);
  }
  if (miter.top) {
    addBevelEdge(dimsMm.widthMm, bevelBand, originOffset.x, originOffset.y + dimsMm.heightMm / 2 - bevelBand / 2);
  }
  if (miter.bottom) {
    addBevelEdge(dimsMm.widthMm, bevelBand, originOffset.x, originOffset.y - dimsMm.heightMm / 2 + bevelBand / 2);
  }

  parent.add(bevelGroup);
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
      // Standard 35mm hinge cup (radius 17.5mm, depth 12.5mm) on the back face
      const cupDepth = Math.min(12.5, Math.max(4, dimsMm.depthMm * 0.72));
      const cupGeom = new THREE.CylinderGeometry(17.5, 17.5, cupDepth, 24);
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
        jointKind: 'HINGE_CUP',
        anchorId: anchor.anchorId,
        diameterMm: 35,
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

  if (matchedSnapshotPlate?.vertices && matchedSnapshotPlate.vertices.length >= 3) {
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
  } else {
    geometry = new THREE.BoxGeometry(widthMm, heightMm, depthMm);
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
  const grainTex =
    placement.materialRole === 'VISIBLE_FACADE' ? createGrainTexture(placement.grainAxis) : null;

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
    baseOpacity: 1,
    materialRole: placement.materialRole,
  };
  group.add(mesh);

  // Subtle edge outline (enhanced in engineering mode or when active stave is selected)
  const edgesGeom = new THREE.EdgesGeometry(geometry);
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
              explicitOverride: false,
              labelFa: 'فارسی‌بر ۲ لبه',
            },
      );
    }
  }

  // Joint anchors (35mm HINGE_CUP cylinders, MITER, BUTT, BULKHEAD, RIB, STUD, SEAM)
  if (placement.jointAnchors.length > 0) {
    addJointAnchorsToGroup(group, placement.jointAnchors, placement.dimsMm, originOffset);
  }

  // Phase 5: 3D Surface Elements (LIGHT_LINER / STEEL_STRIP / FLUTED / CNC_GROOVE) & Independent Accessories
  const faceIdForSurface =
    bomItem?.faceId ??
    (placement.partKey.startsWith('stave-')
      ? placement.partKey.slice('stave-'.length)
      : placement.partKey.startsWith('strip-')
        ? placement.partKey.slice('strip-'.length)
        : derivedFaceIdForHighlight ?? 'face-main');
  const surfaceSpec = extractRowOrFaceSurface(draftRow, faceIdForSurface);
  if (surfaceSpec && placement.partKind === 'COMPONENT' && !isColumnPlate) {
    addSurfaceFeatures3D(group, surfaceSpec, placement.dimsMm, originOffset, faceIdForSurface);
  }

  // Engineering normal & grain indicators
  addEngineeringGuides(group, placement, originOffset, bomItem);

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

function extractRowOrFaceSurface(
  draftRow: StudioRow | null,
  faceId: string,
): StaveSurfaceSpec | null {
  if (!draftRow) return null;
  if (draftRow.kind === 'FLAT_PANEL') {
    return (draftRow.spec as StudioFlatPanelSpec)?.surface ?? null;
  }
  if (draftRow.kind === 'COLUMN') {
    const sp = draftRow.spec as StudioColumnRowSpec & {
      staveOverrides?: Record<string, { surface?: StaveSurfaceSpec }>;
    };
    if (sp.staveOverrides?.[faceId]?.surface) {
      return sp.staveOverrides[faceId]!.surface!;
    }
    const cs = sp.columnSpec as {
      staves?: Array<{ id: string; surface?: StaveSurfaceSpec }>;
    } | undefined;
    const matched = cs?.staves?.find(s => s.id === faceId);
    if (matched?.surface) return matched.surface;
  }
  return null;
}

function buildAccessoryMeshGroup3D(acc: IndependentAccessory): THREE.Group {
  const accGroup = new THREE.Group();
  accGroup.name = `accessory-${acc.id}`;
  accGroup.userData = { accessoryId: acc.id, accessoryKind: acc.kind, mode: acc.mode };

  const accW = acc.widthMm ?? 320;
  const accH = acc.heightMm ?? 32;
  const accD = acc.depthMm ?? 200;

  if (acc.kind === 'STEMWARE_RACK') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(accW, Math.max(8, accH * 0.35), accD),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 }),
    );
    accGroup.add(base);
    const slotCount = 4;
    const stepX = accW / (slotCount + 1);
    for (let i = 1; i <= slotCount; i++) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(10, Math.max(12, accH * 0.55), accD * 0.85),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.8 }),
      );
      rail.position.set(-accW / 2 + i * stepX, -accH * 0.35, 0);
      accGroup.add(rail);
    }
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
): void {
  const solved = solveSurfaceSpec({
    faceId,
    panelWidthMm: dimsMm.widthMm,
    panelHeightMm: dimsMm.heightMm,
    panelThicknessMm: dimsMm.depthMm,
    surface,
  });

  const frontZ = originOffset.z + dimsMm.depthMm / 2;
  const elementMetaById = new Map(
    (surface.surfaceElements ?? []).map(el => [el.id, el]),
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
      frontZ + 0.8,
    );
    mesh.userData = { surfaceElementId: strip.id, surfaceKind: rawEl.kind };
    group.add(mesh);
  }

  for (const op of solved.cncOps) {
    const positions = Array.isArray(op.groovePositionsMm)
      ? (op.groovePositionsMm as number[])
      : null;
    if (op.kind === 'FLUTED' && positions && positions.length > 0) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x334155 });
      const isHoriz = op.orientation === 'HORIZONTAL';
      const gLen = typeof op.grooveLengthMm === 'number' ? op.grooveLengthMm : dimsMm.heightMm * 0.7;
      const gWidth = typeof op.grooveWidthMm === 'number' ? op.grooveWidthMm : 6;
      const spanStart = typeof op.grooveSpanStartMm === 'number' ? op.grooveSpanStartMm : 40;
      for (const pos of positions) {
        const gw = isHoriz ? gLen : Math.max(2, gWidth);
        const gh = isHoriz ? Math.max(2, gWidth) : gLen;
        const fluteMesh = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 1.5), mat);
        fluteMesh.position.set(
          isHoriz
            ? originOffset.x - dimsMm.widthMm / 2 + spanStart + gw / 2
            : originOffset.x - dimsMm.widthMm / 2 + pos,
          isHoriz
            ? originOffset.y + dimsMm.heightMm / 2 - pos
            : originOffset.y + dimsMm.heightMm / 2 - (spanStart + gh / 2),
          frontZ + 0.3,
        );
        fluteMesh.userData = { machiningOpId: String(op.id ?? 'fluted'), kind: 'FLUTED' };
        group.add(fluteMesh);
      }
    }
  }

  for (const acc of surface.independentAccessories ?? []) {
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
      frontZ + accD / 2,
    );
    group.add(accGroup);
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
          };
          const accMesh = buildAccessoryMeshGroup3D(acc);
          accMesh.name = `accessory-${acc.id}${unitSuffix}`;
          accMesh.userData = {
            ...accMesh.userData,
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
  const xrayBody = Boolean(visibility?.xrayBody);

  root.traverse(obj => {
    const ud = obj.userData;
    if (!ud) return;

    if (ud.partKind === 'COMPONENT' && typeof ud.partKey === 'string') {
      const hiddenByFilter = Boolean(
        (isolatedKey && ud.partKey !== isolatedKey) ||
          hiddenSet?.has(ud.partKey),
      );
      obj.visible = !hiddenByFilter;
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
      const xrayThisMesh = xrayBody && Boolean(ud.isColumnBodyStave) && !isEngineering;
      mat.wireframe = isEngineering;
      mat.transparent = isEngineering || xrayThisMesh;
      mat.opacity = isEngineering ? 0.35 : xrayThisMesh ? 0.2 : 1;
      mat.depthWrite = !xrayThisMesh;
      mat.needsUpdate = true;
    }

    if (ud.isEdgeOutline && (obj as THREE.LineSegments).material) {
      const mat = (obj as THREE.LineSegments).material as THREE.LineBasicMaterial;
      const activeSt = Boolean(ud.isActiveStave);
      mat.opacity = isEngineering || activeSt ? 0.95 : 0.4;
      mat.color.setHex(isEngineering || activeSt ? 0x38bdf8 : 0x334155);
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

  let targetRows: CompiledStudioRow[];
  if (scope === 'whole_order') {
    targetRows = plan.rows;
  } else {
    const active =
      (options.activeRowId
        ? plan.rows.find(r => r.studioRowId === options.activeRowId)
        : undefined) ?? plan.rows[0];
    targetRows = active ? [active] : [];
  }

  const rowGroups: THREE.Group[] = [];
  let placementCount = 0;
  let componentCount = 0;
  let cursorX = 0;

  for (let i = 0; i < targetRows.length; i++) {
    const compiledRow = targetRows[i]!;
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

    if (scope === 'whole_order' && targetRows.length > 1) {
      const localBox = new THREE.Box3().setFromObject(rowGroup);
      if (!localBox.isEmpty()) {
        const minX = localBox.min.x;
        if (i > 0) {
          rowGroup.position.x = cursorX - minX;
        }
        cursorX = rowGroup.position.x + localBox.max.x + rowGapMm;
      }
    }

    rootGroup.add(rowGroup);
    rowGroups.push(rowGroup);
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
