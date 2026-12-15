/**
 * 3D Renderer Factory (WebGPURenderer with automatic WebGL2 fallback)
 * and SSOT room-utility 3D scene positioning helper (Phase 4 Step 4A).
 */

import * as THREE from 'three';
import {
  MM_TO_M,
  WALL_BACK_INNER_Y_MM,
  planToScene,
  wallSpanForSide,
} from './roomGeometry.js';

export const ROOM_UTILITY_DEFAULTS = {
  water_pipe: { sizeMm: 50, depthMm: 50, heightMm: 700, elevationMm: 0, clearanceMm: 15, collisionPolicy: 'back_notch' },
  gas_pipe: { sizeMm: 45, depthMm: 45, heightMm: 1400, elevationMm: 0, clearanceMm: 25, collisionPolicy: 'split_filler' },
  outlet: { sizeMm: 90, depthMm: 25, heightMm: 90, elevationMm: 1100, clearanceMm: 15, collisionPolicy: 'back_notch' },
  hood_vent: { sizeMm: 150, depthMm: 150, heightMm: 150, elevationMm: 2200, clearanceMm: 15, collisionPolicy: 'back_notch' },
  package: { sizeMm: 420, depthMm: 320, heightMm: 720, elevationMm: 1350, clearanceMm: 25, collisionPolicy: 'split_filler' },
  drain: { sizeMm: 75, depthMm: 75, heightMm: 500, elevationMm: 0, clearanceMm: 15, collisionPolicy: 'back_notch' },
};

const VALID_RUN_MODES = [
  'point',
  'vertical_full',
  'vertical_segment',
  'horizontal_full',
  'horizontal_segment',
  'drawn_path',
  'drawn_path_3d',
];

const BOX_UTILITY_KINDS = new Set(['package', 'outlet', 'hood_vent']);

const VALID_COLLISION_POLICIES = ['split_filler', 'back_notch', 'through_cabinet'];

/**
 * Map a wall-run offset (mm) relative to `anchorOffsetMm` into local 3D X (metres)
 * accounting for each wall's `rotY` (`left` has `rotY = +PI/2` so `worldZ = pos.z - lx`).
 */
export function wallOffsetToLocalX(side, offsetMm, anchorOffsetMm = 0) {
  const delta = (Number(offsetMm) || 0) - (Number(anchorOffsetMm) || 0);
  return side === 'left' ? -delta * MM_TO_M : delta * MM_TO_M;
}

/**
 * Detect whether the current runtime exposes WebGPU (`navigator.gpu.requestAdapter`).
 */
export function detectWebGpuSupport(nav = globalThis.navigator) {
  return Boolean(nav && nav.gpu && typeof nav.gpu.requestAdapter === 'function');
}

function defaultCreateWebGl(defaultProps, { preserveDrawingBuffer = false } = {}) {
  return new THREE.WebGLRenderer({
    canvas: defaultProps?.canvas,
    antialias: true,
    alpha: defaultProps?.alpha ?? true,
    powerPreference: 'low-power',
    preserveDrawingBuffer,
  });
}

/**
 * Build an R3F-compatible async `gl` factory that tries Three.js `WebGPURenderer`
 * (awaiting `renderer.init()`) and falls back seamlessly to `WebGLRenderer` (WebGL2)
 * when WebGPU is unavailable, returns a null adapter, fails to import, or fails init.
 */
export function createStudioGlFactory({
  preserveDrawingBuffer = false,
  onBackendSelected,
  loadWebGpu,
  createWebGl,
  navigatorObj,
} = {}) {
  const webGlFactory = createWebGl ?? defaultCreateWebGl;
  const webGpuLoader = loadWebGpu ?? (() => import('three/webgpu'));

  return async (defaultProps = {}) => {
    const nav = navigatorObj !== undefined ? navigatorObj : globalThis.navigator;
    let gpuRenderer = null;

    if (detectWebGpuSupport(nav)) {
      let candidate = null;
      try {
        const adapter = await nav.gpu.requestAdapter();
        if (adapter) {
          const mod = await webGpuLoader();
          if (mod && typeof mod.WebGPURenderer === 'function') {
            candidate = new mod.WebGPURenderer({
              canvas: defaultProps.canvas,
              antialias: true,
              alpha: defaultProps?.alpha ?? true,
              powerPreference: 'low-power',
            });
            await candidate.init();
            gpuRenderer = candidate;
          }
        }
      } catch {
        try {
          candidate?.dispose?.();
        } catch {
          // Ignore disposal errors from partially initialized WebGPU renderer
        }
      }
    }

    if (gpuRenderer) {
      onBackendSelected?.('webgpu');
      return gpuRenderer;
    }

    const webglRenderer = webGlFactory(defaultProps, { preserveDrawingBuffer });
    onBackendSelected?.('webgl2');
    return webglRenderer;
  };
}

/**
 * Pure SSOT 3D scene placement (metres) and spanning dimensions (mm) for a room-level utility
 * (`water_pipe`, `gas_pipe`, `outlet`, `hood_vent`, `package`, `drain`), matching 2D Canvas coordinates.
 */
export function roomUtilityScenePos(ut, layout) {
  if (!ut) return null;
  const rawSide = ut.wallSide;
  const side =
    rawSide === 'back' || rawSide === 'left' || rawSide === 'right' || rawSide === 'floor'
      ? rawSide
      : 'back';
  if (side !== 'floor' && layout?.wallGeometry && !layout.wallGeometry[side]) {
    return null;
  }

  const backSpan = wallSpanForSide('back', layout);
  const sideSpan = side === 'floor' ? 0 : wallSpanForSide(side, layout);
  const rawOffset = Number(ut?.offsetMm);
  const clampedOffset =
    side === 'floor'
      ? 0
      : Math.max(0, Math.min(sideSpan, Number.isFinite(rawOffset) ? rawOffset : 0));

  const defs = ROOM_UTILITY_DEFAULTS[ut?.kind] || ROOM_UTILITY_DEFAULTS.water_pipe;
  const ceilingMm = Math.max(100, Number(layout?.room?.ceilingHeightMm) || 2800);

  const defaultRunMode = ut.subKind === 'gas_riser' ? 'vertical_full' : 'point';
  const runMode = VALID_RUN_MODES.includes(ut.runMode) ? ut.runMode : defaultRunMode;
  const isBox = BOX_UTILITY_KINDS.has(ut.kind);

  const rawWidth = ut.widthMm;
  const hasExplicitWidth =
    isBox &&
    rawWidth !== undefined &&
    rawWidth !== null &&
    rawWidth !== '' &&
    Number.isFinite(Number(rawWidth));

  const rawDiameter = ut.diameterMm ?? ut.sizeMm;
  const parsedDiameter =
    rawDiameter === undefined || rawDiameter === null || rawDiameter === ''
      ? defs.sizeMm
      : Number(rawDiameter);
  const baseDiameterMm = Math.max(
    1,
    Number.isFinite(parsedDiameter) && parsedDiameter > 0 ? parsedDiameter : defs.sizeMm,
  );
  const widthMm = hasExplicitWidth ? Math.max(10, Number(rawWidth)) : baseDiameterMm;
  const diameterMm = hasExplicitWidth ? widthMm : baseDiameterMm;

  const rawDepth = ut.depthFromWallMm ?? ut.depthMm;
  const parsedDepth =
    rawDepth === undefined || rawDepth === null || rawDepth === ''
      ? defs.depthMm
      : Number(rawDepth);
  const depthFromWallMm = Math.max(
    1,
    Number.isFinite(parsedDepth) && parsedDepth > 0 ? parsedDepth : defs.depthMm,
  );

  const defaultClearance = ut.kind === 'gas_pipe' ? 25 : 15;
  const rawClearance = ut.clearanceMm;
  const parsedClearance =
    rawClearance === undefined || rawClearance === null || rawClearance === ''
      ? defaultClearance
      : Number(rawClearance);
  const clearanceMm = Math.max(
    0,
    Number.isFinite(parsedClearance) ? parsedClearance : defaultClearance,
  );

  const rawElev = ut?.elevationMm ?? ut?.offsetFromBottomMm;
  const parsedElev =
    rawElev === undefined || rawElev === null || rawElev === '' ? defs.elevationMm : Number(rawElev);
  const elevationMm = Math.max(
    0,
    Math.min(ceilingMm, Number.isFinite(parsedElev) ? parsedElev : defs.elevationMm),
  );

  // Drawn multi-segment path normalization (2D wall/floor OR full free 3D X,Y,Z with per-point depthFromWallMm)
  let pathPoints = [];
  let segments = [];
  let points3d = [];
  let segments3d = [];
  let totalLengthMm = 0;
  let maxDepthFromWallMm = depthFromWallMm;

  const isAnyDrawnPath = runMode === 'drawn_path' || runMode === 'drawn_path_3d';

  if (isAnyDrawnPath && Array.isArray(ut.points) && ut.points.length > 0) {
    if (runMode === 'drawn_path_3d') {
      // Arbitrary 3D waypoints in world room mm: { planX (or x), planY (or y), elevationMm (or z) }
      // Also supports wall-relative points { offsetMm, elevationMm, depthFromWallMm } converted to world 3D!
      const rawHalfBack = backSpan / 2;
      points3d = ut.points
        .filter((p) => p && typeof p === 'object')
        .map((p) => {
          const hasWorldXY = Number.isFinite(Number(p.planX ?? p.x)) && Number.isFinite(Number(p.planY ?? p.y));
          let px;
          let py;
          let elev = Math.max(0, Math.min(ceilingMm, Number(p.elevationMm ?? p.z ?? elevationMm) || 0));
          let dWall = Math.max(1, Number(p.depthFromWallMm ?? depthFromWallMm) || depthFromWallMm);
          if (hasWorldXY) {
            px = Number(p.planX ?? p.x);
            py = Number(p.planY ?? p.y);
            if (side === 'back') dWall = Math.max(1, py - WALL_BACK_INNER_Y_MM);
            else if (side === 'left') dWall = Math.max(1, px - (-rawHalfBack));
            else if (side === 'right') dWall = Math.max(1, rawHalfBack - px);
          } else {
            const off = Math.max(0, Math.min(sideSpan || backSpan, Number(p.offsetMm) || 0));
            if (side === 'left') {
              px = -rawHalfBack + dWall;
              py = WALL_BACK_INNER_Y_MM + off;
            } else if (side === 'right') {
              px = rawHalfBack - dWall;
              py = WALL_BACK_INNER_Y_MM + off;
            } else {
              px = -rawHalfBack + off;
              py = WALL_BACK_INNER_Y_MM + dWall;
            }
          }
          maxDepthFromWallMm = Math.max(maxDepthFromWallMm, dWall);
          const sc = planToScene(px, py);
          return {
            planX: px,
            planY: py,
            elevationMm: elev,
            depthFromWallMm: dWall,
            offsetMm: side === 'back' ? Math.max(0, Math.min(backSpan, px + rawHalfBack)) : Math.max(0, Math.min(sideSpan || backSpan, py - WALL_BACK_INNER_Y_MM)),
            sx: sc.x,
            sy: elev * MM_TO_M,
            sz: sc.z,
          };
        });
      pathPoints = points3d.map((p) =>
        side === 'floor'
          ? { planX: p.planX, planY: p.planY, elevationMm: p.elevationMm }
          : { offsetMm: p.offsetMm, elevationMm: p.elevationMm, depthFromWallMm: p.depthFromWallMm },
      );
      let rawTotal = 0;
      for (let i = 0; i < points3d.length - 1; i++) {
        const a = points3d[i];
        const b = points3d[i + 1];
        const segLen3d = Math.hypot(b.planX - a.planX, b.planY - a.planY, b.elevationMm - a.elevationMm);
        rawTotal += segLen3d;
        segments3d.push({
          p1: a,
          p2: b,
          lengthMm: Number(segLen3d.toFixed(1)),
          maxDepthFromWallMm: Math.max(a.depthFromWallMm, b.depthFromWallMm),
        });
        segments.push({
          x1: side === 'floor' ? a.planX : a.offsetMm,
          y1: side === 'floor' ? a.planY : a.elevationMm,
          x2: side === 'floor' ? b.planX : b.offsetMm,
          y2: side === 'floor' ? b.planY : b.elevationMm,
          z1: a.depthFromWallMm,
          z2: b.depthFromWallMm,
          lengthMm: Number(segLen3d.toFixed(1)),
        });
      }
      totalLengthMm = Number(rawTotal.toFixed(1));
    } else if (side === 'floor') {
      pathPoints = ut.points
        .filter((p) => p && Number.isFinite(Number(p.planX ?? p.x)) && Number.isFinite(Number(p.planY ?? p.y)))
        .map((p) => ({
          planX: Number(p.planX ?? p.x),
          planY: Number(p.planY ?? p.y),
          ...(Number.isFinite(Number(p.elevationMm ?? p.z)) ? { elevationMm: Math.max(0, Math.min(ceilingMm, Number(p.elevationMm ?? p.z))) } : {}),
        }));
      points3d = pathPoints.map((p) => {
        const elev = p.elevationMm ?? elevationMm;
        const sc = planToScene(p.planX, p.planY);
        return { planX: p.planX, planY: p.planY, elevationMm: elev, depthFromWallMm, sx: sc.x, sy: elev * MM_TO_M, sz: sc.z };
      });
      let rawTotal = 0;
      for (let i = 0; i < pathPoints.length - 1; i++) {
        const a = pathPoints[i];
        const b = pathPoints[i + 1];
        const dz = (b.elevationMm ?? elevationMm) - (a.elevationMm ?? elevationMm);
        const segLen = Math.hypot(b.planX - a.planX, b.planY - a.planY, dz);
        rawTotal += segLen;
        segments.push({
          x1: a.planX,
          y1: a.planY,
          x2: b.planX,
          y2: b.planY,
          lengthMm: Number(segLen.toFixed(1)),
        });
        segments3d.push({ p1: points3d[i], p2: points3d[i + 1], lengthMm: Number(segLen.toFixed(1)), maxDepthFromWallMm: depthFromWallMm });
      }
      totalLengthMm = Number(rawTotal.toFixed(1));
    } else {
      const rawHalfBack = backSpan / 2;
      pathPoints = ut.points
        .filter((p) => p && Number.isFinite(Number(p.offsetMm)) && Number.isFinite(Number(p.elevationMm)))
        .map((p) => {
          const hasPointDepth = p.depthFromWallMm !== undefined && p.depthFromWallMm !== null && Number.isFinite(Number(p.depthFromWallMm));
          const ptDepth = hasPointDepth ? Math.max(1, Number(p.depthFromWallMm)) : depthFromWallMm;
          if (hasPointDepth) maxDepthFromWallMm = Math.max(maxDepthFromWallMm, ptDepth);
          return {
            offsetMm: Math.max(0, Math.min(sideSpan, Number(p.offsetMm))),
            elevationMm: Math.max(0, Math.min(ceilingMm, Number(p.elevationMm))),
            ...(hasPointDepth ? { depthFromWallMm: ptDepth } : {}),
          };
        });
      points3d = pathPoints.map((p) => {
        const dWall = p.depthFromWallMm ?? depthFromWallMm;
        let px = 0;
        let py = WALL_BACK_INNER_Y_MM + dWall;
        if (side === 'back') {
          px = -rawHalfBack + p.offsetMm;
          py = WALL_BACK_INNER_Y_MM + dWall;
        } else if (side === 'left') {
          px = -rawHalfBack + dWall;
          py = WALL_BACK_INNER_Y_MM + p.offsetMm;
        } else if (side === 'right') {
          px = rawHalfBack - dWall;
          py = WALL_BACK_INNER_Y_MM + p.offsetMm;
        }
        const sc = planToScene(px, py);
        return {
          planX: px,
          planY: py,
          offsetMm: p.offsetMm,
          elevationMm: p.elevationMm,
          depthFromWallMm: dWall,
          sx: sc.x,
          sy: p.elevationMm * MM_TO_M,
          sz: sc.z,
        };
      });
      let rawTotal = 0;
      for (let i = 0; i < pathPoints.length - 1; i++) {
        const a = pathPoints[i];
        const b = pathPoints[i + 1];
        const dA = a.depthFromWallMm ?? depthFromWallMm;
        const dB = b.depthFromWallMm ?? depthFromWallMm;
        const segLen = Math.hypot(b.offsetMm - a.offsetMm, b.elevationMm - a.elevationMm, dB - dA);
        rawTotal += segLen;
        segments.push({
          x1: a.offsetMm,
          y1: a.elevationMm,
          x2: b.offsetMm,
          y2: b.elevationMm,
          z1: dA,
          z2: dB,
          lengthMm: Number(segLen.toFixed(1)),
        });
        segments3d.push({
          p1: points3d[i],
          p2: points3d[i + 1],
          lengthMm: Number(segLen.toFixed(1)),
          maxDepthFromWallMm: Math.max(dA, dB),
        });
      }
      totalLengthMm = Number(rawTotal.toFixed(1));
    }
  }

  // Vertical span [bottomMm, topMm] clamped to [0, ceilingMm]
  let bottomMm = elevationMm;
  let topMm = Math.min(ceilingMm, elevationMm + defs.heightMm);
  if (isAnyDrawnPath && points3d.length > 0 && (side !== 'floor' || runMode === 'drawn_path_3d')) {
    const minElev = points3d.reduce((m, p) => Math.min(m, p.elevationMm), Infinity);
    const maxElev = points3d.reduce((m, p) => Math.max(m, p.elevationMm), -Infinity);
    bottomMm = Math.max(0, minElev - diameterMm / 2);
    topMm = Math.min(ceilingMm, maxElev + diameterMm / 2);
  } else if (runMode === 'vertical_full') {
    bottomMm = 0;
    topMm = ceilingMm;
  } else if (runMode === 'vertical_segment') {
    const rawStart = ut.startElevationMm;
    const startElev = Math.max(
      0,
      Math.min(
        ceilingMm,
        rawStart !== undefined && rawStart !== null && rawStart !== '' && Number.isFinite(Number(rawStart))
          ? Number(rawStart)
          : elevationMm,
      ),
    );
    const rawEnd = ut.endElevationMm;
    const defaultEnd = Math.min(ceilingMm, startElev + (Number(ut.heightMm) || defs.heightMm));
    const endElev = Math.max(
      0,
      Math.min(
        ceilingMm,
        rawEnd !== undefined && rawEnd !== null && rawEnd !== '' && Number.isFinite(Number(rawEnd))
          ? Number(rawEnd)
          : defaultEnd,
      ),
    );
    bottomMm = Math.min(startElev, endElev);
    topMm = Math.max(startElev, endElev);
  } else if (runMode === 'horizontal_full' || runMode === 'horizontal_segment' || runMode === 'drawn_path') {
    bottomMm = Math.max(0, Math.min(ceilingMm, elevationMm - diameterMm / 2));
    topMm = Math.max(0, Math.min(ceilingMm, elevationMm + diameterMm / 2));
  } else if (side === 'floor' && !isBox) {
    const rawH = Number(ut?.heightMm);
    const stubTopMm = Number.isFinite(rawH) && rawH > 0
      ? rawH
      : elevationMm > 0
        ? elevationMm
        : defs.heightMm;
    bottomMm = 0;
    topMm = Math.min(ceilingMm, Math.max(50, stubTopMm));
  } else {
    const rawH = Number(ut?.heightMm);
    const pointH = Number.isFinite(rawH) && rawH > 0 ? rawH : defs.heightMm;
    bottomMm = elevationMm;
    topMm = Math.min(ceilingMm, elevationMm + pointH);
  }
  const heightMm =
    isAnyDrawnPath && side !== 'floor' && pathPoints.length > 0
      ? Math.max(diameterMm, topMm - bottomMm)
      : Math.max(1, topMm - bottomMm);

  // Horizontal span [startOffsetMm, endOffsetMm] along wall (clamped to [0, sideSpan])
  let startOffsetMm = 0;
  let endOffsetMm = 0;
  let centerOffsetMm = 0;
  let runLengthMm = diameterMm;
  if (side !== 'floor') {
    if (isAnyDrawnPath && pathPoints.length > 0) {
      const minOff = pathPoints.reduce((m, p) => Math.min(m, p.offsetMm), Infinity);
      const maxOff = pathPoints.reduce((m, p) => Math.max(m, p.offsetMm), -Infinity);
      startOffsetMm = Math.max(0, minOff - diameterMm / 2);
      endOffsetMm = Math.min(sideSpan, maxOff + diameterMm / 2);
      centerOffsetMm = (startOffsetMm + endOffsetMm) / 2;
      runLengthMm = Math.max(diameterMm, totalLengthMm);
    } else if (runMode === 'horizontal_full') {
      startOffsetMm = 0;
      endOffsetMm = sideSpan;
      centerOffsetMm = (startOffsetMm + endOffsetMm) / 2;
      runLengthMm = Math.max(diameterMm, endOffsetMm - startOffsetMm);
    } else if (runMode === 'horizontal_segment') {
      const rawEndOff = ut.endOffsetMm;
      const defaultEndOff = Math.min(sideSpan, clampedOffset + diameterMm);
      const parsedEndOff =
        rawEndOff !== undefined && rawEndOff !== null && rawEndOff !== '' && Number.isFinite(Number(rawEndOff))
          ? Number(rawEndOff)
          : defaultEndOff;
      const clampedEndOff = Math.max(0, Math.min(sideSpan, parsedEndOff));
      startOffsetMm = Math.min(clampedOffset, clampedEndOff);
      endOffsetMm = Math.max(clampedOffset, clampedEndOff);
      centerOffsetMm = (startOffsetMm + endOffsetMm) / 2;
      runLengthMm = Math.max(diameterMm, endOffsetMm - startOffsetMm);
    } else {
      const halfHoriz = (isBox ? widthMm : diameterMm) / 2;
      startOffsetMm = Math.max(0, clampedOffset - halfHoriz);
      endOffsetMm = Math.min(sideSpan, clampedOffset + halfHoriz);
      centerOffsetMm = (startOffsetMm + endOffsetMm) / 2;
      runLengthMm = Math.max(isBox ? widthMm : diameterMm, endOffsetMm - startOffsetMm);
    }
  } else if ((runMode === 'drawn_path' || runMode === 'drawn_path_3d') && pathPoints.length > 0) {
    runLengthMm = Math.max(diameterMm, totalLengthMm);
  }

  const useCenterAnchor =
    runMode === 'horizontal_full' ||
    runMode === 'horizontal_segment' ||
    (isAnyDrawnPath && side !== 'floor' && pathPoints.length > 0);
  const anchorOffset = useCenterAnchor ? centerOffsetMm : clampedOffset;

  let planX = 0;
  let planY = WALL_BACK_INNER_Y_MM + 25;
  let rotY = 0;
  let floorMinX = 0;
  let floorMaxX = 0;
  let floorMinY = 0;
  let floorMaxY = 0;

  if (side === 'back') {
    planX = -backSpan / 2 + anchorOffset;
    planY = WALL_BACK_INNER_Y_MM + 25;
    rotY = 0;
  } else if (side === 'left') {
    planX = -backSpan / 2 + 25;
    planY = WALL_BACK_INNER_Y_MM + anchorOffset;
    rotY = Math.PI / 2;
  } else if (side === 'right') {
    planX = backSpan / 2 - 25;
    planY = WALL_BACK_INNER_Y_MM + anchorOffset;
    rotY = -Math.PI / 2;
  } else if ((runMode === 'drawn_path' || runMode === 'drawn_path_3d') && pathPoints.length > 0) {
    floorMinX = pathPoints.reduce((m, p) => Math.min(m, p.planX), Infinity);
    floorMaxX = pathPoints.reduce((m, p) => Math.max(m, p.planX), -Infinity);
    floorMinY = pathPoints.reduce((m, p) => Math.min(m, p.planY), Infinity);
    floorMaxY = pathPoints.reduce((m, p) => Math.max(m, p.planY), -Infinity);
    planX = (floorMinX + floorMaxX) / 2;
    planY = (floorMinY + floorMaxY) / 2;
    rotY = 0;
  } else {
    planX = Number(ut?.planX) || 0;
    const rawPlanY = ut?.planY;
    planY =
      rawPlanY !== undefined && rawPlanY !== null && rawPlanY !== '' && Number.isFinite(Number(rawPlanY))
        ? Number(rawPlanY)
        : 1250;
    rotY = 0;
  }

  // Flush 2D top-down plan footprint & wall elevation rectangle
  let planRect;
  if (side === 'back') {
    planRect = {
      x: -backSpan / 2 + startOffsetMm,
      y: WALL_BACK_INNER_Y_MM,
      width: Math.max(1, endOffsetMm - startOffsetMm),
      height: depthFromWallMm,
    };
  } else if (side === 'left') {
    planRect = {
      x: -backSpan / 2,
      y: WALL_BACK_INNER_Y_MM + startOffsetMm,
      width: depthFromWallMm,
      height: Math.max(1, endOffsetMm - startOffsetMm),
    };
  } else if (side === 'right') {
    planRect = {
      x: backSpan / 2 - depthFromWallMm,
      y: WALL_BACK_INNER_Y_MM + startOffsetMm,
      width: depthFromWallMm,
      height: Math.max(1, endOffsetMm - startOffsetMm),
    };
  } else if ((runMode === 'drawn_path' || runMode === 'drawn_path_3d') && pathPoints.length > 0) {
    planRect = {
      x: floorMinX - diameterMm / 2,
      y: floorMinY - diameterMm / 2,
      width: Math.max(diameterMm, floorMaxX - floorMinX + diameterMm),
      height: Math.max(diameterMm, floorMaxY - floorMinY + diameterMm),
    };
  } else {
    planRect = {
      x: planX - widthMm / 2,
      y: planY - depthFromWallMm / 2,
      width: widthMm,
      height: depthFromWallMm,
    };
  }

  const elevRect = {
    leftMm: startOffsetMm,
    rightMm: endOffsetMm,
    bottomMm,
    topMm,
    widthMm: Math.max(0, endOffsetMm - startOffsetMm),
    heightMm: Math.max(0, topMm - bottomMm),
  };

  const sceneXZ = planToScene(planX, planY);
  const sizeMm = isBox ? widthMm : diameterMm;
  const depthMm = depthFromWallMm;
  const widthM = widthMm * MM_TO_M;
  const sizeM = sizeMm * MM_TO_M;
  const depthM = depthMm * MM_TO_M;
  const heightM = heightMm * MM_TO_M;
  const runLengthM = runLengthMm * MM_TO_M;
  const y = (bottomMm + heightMm / 2) * MM_TO_M;

  const hasValve = Boolean(ut.hasValve);
  const rawValve = Number(ut.valveElevationMm);
  const valveElevationMm = Math.max(
    0,
    Math.min(ceilingMm, Number.isFinite(rawValve) && rawValve > 0 ? rawValve : 1050),
  );
  const collisionPolicy = VALID_COLLISION_POLICIES.includes(ut.collisionPolicy)
    ? ut.collisionPolicy
    : ut.kind === 'gas_pipe'
      ? 'split_filler'
      : 'back_notch';

  return {
    side,
    runMode,
    offsetMm: clampedOffset,
    anchorOffsetMm: anchorOffset,
    startOffsetMm,
    endOffsetMm,
    centerOffsetMm,
    runLengthMm,
    runLengthM,
    planX,
    planY,
    x: sceneXZ.x,
    y,
    z: sceneXZ.z,
    rotY,
    wallFaceLocalZ: -0.025,
    widthMm,
    widthM,
    diameterMm,
    depthFromWallMm,
    clearanceMm,
    sizeMm,
    depthMm,
    bottomMm,
    topMm,
    heightMm,
    elevationMm,
    sizeM,
    depthM,
    heightM,
    planRect,
    elevRect,
    wallSpanMm: sideSpan,
    ceilingMm,
    leftFromCornerMm: side === 'floor' ? 0 : Math.max(0, startOffsetMm),
    rightToCornerMm: sideSpan > 0 ? Math.max(0, sideSpan - endOffsetMm) : 0,
    bottomFromFloorMm: bottomMm,
    topToCeilingMm: Math.max(0, ceilingMm - topMm),
    pathPoints,
    segments,
    points3d,
    segments3d,
    maxDepthFromWallMm,
    has3dDepthVariation: segments3d.some((s) => Math.abs((s.p1.depthFromWallMm ?? depthFromWallMm) - (s.p2.depthFromWallMm ?? depthFromWallMm)) > 1),
    totalLengthMm,
    hasValve,
    valveElevationMm,
    collisionPolicy,
  };
}
