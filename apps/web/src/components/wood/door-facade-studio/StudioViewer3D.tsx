'use client';
import {RenderDialog} from './RenderDialog';
import { fitModel, solidBounds } from './model-framing';
import { InteriorEditor } from './InteriorEditor';
import {renderStill} from './studio-still';

import * as React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AlertTriangle,
  Box,
  Camera,
  Eye,
  EyeOff,
  Focus,
  Layers,
  Link2,
  Maximize2,
  Pencil,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CadTip } from './StudioTooltip';
import { contextHits } from './workspace/part-hit';
import { boardRef } from './piece-pair';
import { createPieceHover, findPickedPiece, outlinePickedPiece, pieceInstance, type PickedPiece } from './picked-part-outline';
import type { ParametricAssemblySpec } from '@warehouse-os/wood-engine';
import {
  countHiddenSceneItems,
  findParametricPartForKey,
  isRowHiddenInScene,
  isScenePartHidden,
} from './scene-visibility';
import {
  deriveFaceIdFrom3DPartKey,
  format3DPartLabelFa,
  isPlate3DPartKey,
} from './scene-part-labels';
import { extractLiveCollisions } from './pair-relation-helpers';
import {
  resolveAnchorPartRefFromState,
  useStudioStore,
  type StudioPartRef,
} from './studio-store';
import {
  applySceneDisplayMode,
  buildStudioScene,
  computeCameraPoseForPreset,
  disposeThreeHierarchy,
  resolveDefaultCurveOrientation,
  type BuiltStudioScene,
  type Viewer3DCameraPreset,
  type Viewer3DCurveOrientation,
  type Viewer3DDisplayMode,
  type Viewer3DRowScope,
} from './three-scene-builder';

export interface SavedCameraPose {
  manual?: boolean;
  position: [number, number, number];
  target: [number, number, number];
}

const savedCameraPoseByContext = new Map<string, SavedCameraPose>();

export function clearSavedViewer3DCameraPoses(): void {
  savedCameraPoseByContext.clear();
}

export function shouldResetCameraOnSceneUpdate(
  prevContextKey: string | null,
  nextContextKey: string,
): boolean {
  return prevContextKey !== nextContextKey;
}

export function computeFocusPoseForBox3(
  box: THREE.Box3,
  fovDeg = 45,
  aspect = 1.4,
  currentCamPos?: THREE.Vector3,
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  if (box.isEmpty()) {
    center.set(0, 0, 0);
    size.set(300, 300, 300);
  } else {
    box.getCenter(center);
    box.getSize(size);
  }

  const radius = Math.max(size.length() * 0.5, 120);
  const vFovRad = THREE.MathUtils.degToRad(Math.max(15, Math.min(90, fovDeg)));
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * Math.max(0.5, aspect));
  const limitingSin = Math.max(0.25, Math.min(Math.sin(vFovRad / 2), Math.sin(hFovRad / 2)));
  const dist = Math.max((radius / limitingSin) * 1.15, size.length() * 1.35, 350);

  let dir = new THREE.Vector3(0.72, 0.45, 0.72).normalize();
  if (currentCamPos) {
    const candidate = currentCamPos.clone().sub(center);
    if (candidate.lengthSq() > 1e-4) {
      dir = candidate.normalize();
    }
  }

  return {
    position: center.clone().addScaledVector(dir, dist),
    target: center,
  };
}

export interface StudioViewer3DProps {
  className?: string;
}

const DISPLAY_MODE_TABS: Array<{
  id: Viewer3DDisplayMode;
  labelFa: string;
  icon: React.ReactNode;
}> = [
  { id: 'finished', labelFa: 'نمای نهایی', icon: <Eye className="h-3.5 w-3.5" /> },
  { id: 'engineering', labelFa: 'نمای مهندسی', icon: <Wrench className="h-3.5 w-3.5" /> },
  { id: 'exploded', labelFa: 'نمای انفجاری', icon: <Maximize2 className="h-3.5 w-3.5" /> },
];

const CAMERA_PRESETS: Array<{
  id: Viewer3DCameraPreset;
  labelFa: string;
}> = [
  { id: 'front', labelFa: 'جلو' },
  { id: 'back', labelFa: 'پشت (گازور)' },
  { id: 'isometric', labelFa: 'ایزومتریک' },
  { id: 'top', labelFa: 'بالا' },
];

function probeWebGLSupport(canvas: HTMLCanvasElement): boolean {
  try {
    const gl =
      canvas.getContext('webgl2', { antialias: true }) ??
      canvas.getContext('webgl', { antialias: true }) ??
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function StudioViewer3D({ className }: StudioViewer3DProps): React.JSX.Element {
  const compiledPlan = useStudioStore(s => s.compiledPlan);
  const draft = useStudioStore(s => s.draft);
  const activeRowId = useStudioStore(s => s.activeRowId);
  const activeFaceId = useStudioStore(s => s.activeFaceId);
  const setActiveRow = useStudioStore(s => s.setActiveRow);
  const setActiveFace = useStudioStore(s => s.setActiveFace);
  const focusPartForEditing = useStudioStore(s => s.focusPartForEditing);

  const [displayMode, setDisplayMode] = React.useState<Viewer3DDisplayMode>('finished');
  const [explosionPct, setExplosionPct] = React.useState<number>(60);
  const [scope, setScope] = React.useState<Viewer3DRowScope>('active_row');
  const [cameraPreset, setCameraPreset] = React.useState<Viewer3DCameraPreset>('isometric');
  const [curveOrientationOverride, setCurveOrientationOverride] =
    React.useState<Viewer3DCurveOrientation | null>(null);
  const [pickedPart, setPickedPart] = React.useState<PickedPiece & {
    pairing: boolean;
    partId: string | null;
    faceId: string | null;
    isPlate: boolean;
    labelFa: string;
  } | null>(null);
  const pickedBody = pickedPart && draft.rows.find(r=>r.kind==='PARAMETRIC_ASSEMBLY' && r.studioRowId===pickedPart.rowId);
  const clearPick = React.useCallback(() => {
    const state = useStudioStore.getState();
    setPickedPart(null);
    state.clearSelectedPartPair();
    state.setSelectedRows([]);
    if (state.draft.rows.some(r => r.studioRowId === state.activeRowId && r.kind === 'FLAT_PANEL'))
      state.setActiveRow(null);
    state.setActiveFace(null);
  }, []);
  const [xrayBody, setXrayBody] = React.useState<boolean>(false);
  const [webglUnavailable, setWebglUnavailable] = React.useState<boolean>(false);

  // Eye state lives in the draft (survives 2D/3D switches, reloads and saves);
  // isolation lives in the store (survives 2D/3D switches, not saved).
  const sceneIsolation = useStudioStore(s => s.sceneIsolation);
  const setSceneIsolation = useStudioStore(s => s.setSceneIsolation);
  const toggleScenePartHidden = useStudioStore(s => s.toggleScenePartHidden);
  const showAllInScene = useStudioStore(s => s.showAllInScene);
  const setRowHiddenInScene = useStudioStore(s => s.setRowHiddenInScene);
  const isolatedPartKey = sceneIsolation?.partKey ?? null;
  const isolatedRowId = sceneIsolation?.rowId ?? null;
  const hiddenSceneCount = React.useMemo(() => countHiddenSceneItems(draft), [draft]);

  const selectedPartPair = useStudioStore(s => s.selectedPartPair);
  const selectedParts = useStudioStore(s => s.selectedParts);
  const pairAnchorPart = useStudioStore(s => s.pairAnchorPart);
  const choosingSecond = useStudioStore(s => s.activeTool === 'pair_connect');
  React.useEffect(() => {
    if (!choosingSecond || !pairAnchorPart) return;
    setSceneIsolation(null);
    if (pairAnchorPart.kind === 'STANDALONE_ROW' && draft.rows.length > 1) setScope('whole_order');
  }, [choosingSecond, pairAnchorPart, draft.rows.length, setSceneIsolation]);
  const showLiveCollisions = useStudioStore(s => s.showLiveCollisions);
  const setShowLiveCollisions = useStudioStore(s => s.setShowLiveCollisions);
  const startPairConnectFromPart = useStudioStore(s => s.startPairConnectFromPart);

  const liveCollisions = React.useMemo(
    () => extractLiveCollisions(compiledPlan, draft),
    [compiledPlan, draft],
  );
  const pairPartA = selectedParts[0] ?? selectedPartPair?.[0] ?? pairAnchorPart;
  const pairPartB = selectedParts[1] ?? selectedPartPair?.[1] ?? null;
  const pairOtherParts = React.useMemo(
    () => (selectedParts.length > 2 ? selectedParts.slice(2) : null),
    [selectedParts],
  );
  const collidingPartIds = showLiveCollisions ? liveCollisions.partIds : null;

  React.useEffect(() => {
    setCurveOrientationOverride(null);
    // A click in the whole order can change the row in the same event.
    setPickedPart(prev => prev?.rowId === activeRowId ? prev : null);
  }, [activeRowId]);

  React.useEffect(() => {
    if (sceneIsolation && activeRowId && sceneIsolation.rowId !== activeRowId) {
      setSceneIsolation(null);
    }
  }, [activeRowId, sceneIsolation, setSceneIsolation]);

  const activeCompiledRow = React.useMemo(
    () =>
      (activeRowId ? compiledPlan.rows.find(r => r.studioRowId === activeRowId) : undefined) ??
      compiledPlan.rows[0],
    [compiledPlan.rows, activeRowId],
  );

  const hasColumnInView = React.useMemo(() => {
    if (scope === 'whole_order') {
      return compiledPlan.rows.some(r => r.kind === 'COLUMN');
    }
    return activeCompiledRow?.kind === 'COLUMN';
  }, [scope, compiledPlan.rows, activeCompiledRow]);

  const hasCurveInView = React.useMemo(() => {
    if (scope === 'whole_order') {
      return compiledPlan.rows.some(r => r.kind === 'CURVE_ARCH');
    }
    return activeCompiledRow?.kind === 'CURVE_ARCH';
  }, [scope, compiledPlan.rows, activeCompiledRow]);

  const activeCurveRow = React.useMemo(
    () =>
      activeCompiledRow?.kind === 'CURVE_ARCH'
        ? activeCompiledRow
        : compiledPlan.rows.find(r => r.kind === 'CURVE_ARCH'),
    [activeCompiledRow, compiledPlan.rows],
  );

  const effectiveCurveOrientation: Viewer3DCurveOrientation = React.useMemo(
    () =>
      curveOrientationOverride ??
      (activeCurveRow ? resolveDefaultCurveOrientation(activeCurveRow, draft) : 'horizontal'),
    [curveOrientationOverride, activeCurveRow, draft],
  );

  // A horizontal board and an upright side need different framing. Keep the
  // user's camera when editing the finish or returning to the same plane.
  const panelRotation = activeCompiledRow?.kind === 'FLAT_PANEL'
    ? activeCompiledRow.placements3D.find(p => p.partKey === 'panel')?.rotationRad : undefined;
  const panelView = panelRotation?.x ? ':top' : panelRotation?.y ? (panelRotation.y < 0 ? ':left' : ':right') : '';
  const assembly = activeCompiledRow?.placements3D.find(p => p.parentAssemblyId?.startsWith('board:'))?.parentAssemblyId;
  const cameraContextKey =
    scope === 'whole_order'
      ? `whole_order:${effectiveCurveOrientation}`
      : assembly ?? `row:${activeRowId ?? '__none__'}:${effectiveCurveOrientation}${panelView}`;

  const viewerRef = React.useRef<HTMLDivElement | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const rendererRef = React.useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = React.useRef<OrbitControls | null>(null);
  const builtSceneRef = React.useRef<BuiltStudioScene | null>(null);
  const selectedPieceRef = React.useRef<THREE.Object3D | null>(null);
  const clearHoverRef = React.useRef<(() => void) | null>(null);
  const rafIdRef = React.useRef<number | null>(null);
  const cameraContextKeyRef = React.useRef<string>(cameraContextKey);
  cameraContextKeyRef.current = cameraContextKey;
  const lastFramedContextKeyRef = React.useRef<string | null>(null);
  const manualCamera = React.useRef(false);
  const frameVisible = React.useCallback(() => {
    const camera=cameraRef.current, controls=controlsRef.current, scene=builtSceneRef.current;
    if (!camera || !controls || !scene || manualCamera.current) return;
    fitModel(camera,controls.target,solidBounds(scene.rootGroup));
    controls.maxDistance=Math.max(15000,camera.position.distanceTo(controls.target)*5);
    controls.update();
  },[]);
  const displayStateRef = React.useRef({
    displayMode,
    explosionPct,
    isolatedPartKey,
    isolatedRowId,
    xrayBody,
    pairPartA,
    pairPartB,
    pairOtherParts,
    collidingPartIds,
  });
  displayStateRef.current = {
    displayMode,
    explosionPct,
    isolatedPartKey,
    isolatedRowId,
    xrayBody,
    pairPartA,
    pairPartB,
    pairOtherParts,
    collidingPartIds,
  };

  const persistCameraPose = React.useCallback((ctxKey: string) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera) return;
    const target = controls ? controls.target : new THREE.Vector3(0, 0, 0);
    savedCameraPoseByContext.set(ctxKey, {
      manual:manualCamera.current,
      position: [camera.position.x, camera.position.y, camera.position.z],
      target: [target.x, target.y, target.z],
    });
  }, []);

  const applyCameraPreset = React.useCallback(
    (preset: Viewer3DCameraPreset) => {
      manualCamera.current=false;
      setCameraPreset(preset);
      const camera = cameraRef.current;
      const built = builtSceneRef.current;
      if (!camera || !built) return;
      const pose = computeCameraPoseForPreset(preset, built.boundsCenter, built.boundsSize);
      camera.position.copy(pose.position);
      if (controlsRef.current) {
        controlsRef.current.target.copy(pose.target);
        controlsRef.current.update();
      } else {
        camera.lookAt(pose.target);
      }
      frameVisible();
      const ctxKey = cameraContextKeyRef.current;
      lastFramedContextKeyRef.current = ctxKey;
      persistCameraPose(ctxKey);
      if (rendererRef.current) {
        rendererRef.current.render(built.scene, camera);
      }
    },
    [persistCameraPose,frameVisible],
  );

  const focusPickedPart = React.useCallback(() => {
    if (!pickedPart) return;
    const camera = cameraRef.current;
    const built = builtSceneRef.current;
    if (!camera || !built) return;
    const targetObj = findPickedPiece(built.rootGroup, pickedPart);
    if (!targetObj) return;
    manualCamera.current=true;
    const box = new THREE.Box3().setFromObject(targetObj);
    const pose = computeFocusPoseForBox3(box, camera.fov, camera.aspect, camera.position);
    camera.position.copy(pose.position);
    if (controlsRef.current) {
      controlsRef.current.target.copy(pose.target);
      controlsRef.current.update();
    } else {
      camera.lookAt(pose.target);
    }
    const ctxKey = cameraContextKeyRef.current;
    lastFramedContextKeyRef.current = ctxKey;
    persistCameraPose(ctxKey);
    if (rendererRef.current) {
      rendererRef.current.render(built.scene, camera);
    }
  }, [pickedPart, persistCameraPose]);

  // Build / rebuild Three.js scene graph when compiledPlan, draft, activeRowId, activeFaceId, or scope changes
  const builtScene = React.useMemo(() => {
    return buildStudioScene(compiledPlan, {
      scope,
      activeRowId,
      activeFaceId,
      displayMode,
      explosionPct,
      draft,
      curveOrientation: effectiveCurveOrientation,
    });
    // Note: displayMode & explosionPct are applied dynamically below without recreating geometry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiledPlan, draft, activeRowId, activeFaceId, scope, effectiveCurveOrientation]);

  // Keep selection from the drawing and inspector in sync with the physical copy in 3D.
  const drawingPick = React.useMemo(()=>{
    if (!activeFaceId?.startsWith('part:') || !activeCompiledRow?.parametricAssembly) return;
    const part=activeCompiledRow.parametricAssembly.parts.find(p=>activeFaceId.startsWith('part:'+p.partId+':'));
    if (!part) return;
    const instances=activeCompiledRow.placements3D.filter(p=>p.partKey===part.partKey);
    if (instances.length===1) return {rowId:activeCompiledRow.studioRowId,partKey:part.partKey,
      instance:instances[0]!.pieceInstanceId};
  },[activeFaceId,activeCompiledRow]);
  React.useEffect(()=>{
    if (pickedPart && !pickedPart.pairing &&
        ((pickedPart.faceId?.startsWith('part:') && activeFaceId!==pickedPart.faceId) ||
          !findPickedPiece(builtScene.rootGroup,pickedPart))) setPickedPart(null);
  },[activeFaceId,builtScene,pickedPart]);

  // Detach before the scene's passive cleanup disposes its geometry.
  React.useLayoutEffect(() => {
    const focus = pickedPart && !pickedPart.pairing ? pickedPart : drawingPick;
    const piece = focus && !pairPartA ? findPickedPiece(builtScene.rootGroup,focus) : null;
    selectedPieceRef.current = piece ?? null;
    const remove = piece ? outlinePickedPiece(piece) : undefined;
    if (builtSceneRef.current === builtScene && rendererRef.current && cameraRef.current) {
      rendererRef.current.render(builtScene.scene, cameraRef.current);
    }
    return () => {
      clearHoverRef.current?.();
      selectedPieceRef.current = null;
      remove?.();
    };
  }, [builtScene, pickedPart,drawingPick,pairPartA]);

  // Keep builtSceneRef synced, preserve camera on edits within same context, and re-apply visibility/mode
  React.useEffect(() => {
    const viewer = viewerRef.current;
    builtSceneRef.current = builtScene;

    const dState = displayStateRef.current;
    applySceneDisplayMode(builtScene.rootGroup, dState.displayMode, dState.explosionPct, {
      isolatedPartKey: dState.isolatedPartKey,
      isolatedRowId: dState.isolatedRowId,
      xrayBody: dState.xrayBody,
      pairPartA: dState.pairPartA,
      pairPartB: dState.pairPartB,
      pairOtherParts: dState.pairOtherParts,
      collidingPartIds: dState.collidingPartIds,
    });

    const camera = cameraRef.current;
    if (camera) {
      const ctxKey = cameraContextKeyRef.current;
      if (shouldResetCameraOnSceneUpdate(lastFramedContextKeyRef.current, ctxKey)) {
        const saved = savedCameraPoseByContext.get(ctxKey);
        manualCamera.current=!!saved?.manual;
        if (saved) {
          camera.position.set(saved.position[0], saved.position[1], saved.position[2]);
          if (controlsRef.current) {
            controlsRef.current.target.set(saved.target[0], saved.target[1], saved.target[2]);
            controlsRef.current.update();
          } else {
            camera.lookAt(saved.target[0], saved.target[1], saved.target[2]);
          }
        } else {
          const pose = computeCameraPoseForPreset(
            cameraPreset,
            builtScene.boundsCenter,
            builtScene.boundsSize,
          );
          camera.position.copy(pose.position);
          if (controlsRef.current) {
            controlsRef.current.target.copy(pose.target);
            controlsRef.current.update();
          } else {
            camera.lookAt(pose.target);
          }
        }
        lastFramedContextKeyRef.current = ctxKey;
      }
      frameVisible();
      if (rendererRef.current) {
        rendererRef.current.render(builtScene.scene, camera);
      }
    }

    return () => {
      if (builtSceneRef.current === builtScene) {
        builtSceneRef.current = null;
        // Unmount frees GPU resources synchronously. With a connected host React
        // can still reconnect this same scene during a Strict Mode effect replay.
        if (!viewer?.isConnected) disposeThreeHierarchy(builtScene.scene);
        else queueMicrotask(()=>{
          if (builtSceneRef.current!==builtScene) disposeThreeHierarchy(builtScene.scene);
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builtScene]);

  // Apply displayMode, explosionPct & display-only visibility smoothly in place
  React.useEffect(() => {
    const built = builtSceneRef.current;
    if (!built) return;
    clearHoverRef.current?.();
    applySceneDisplayMode(built.rootGroup, displayMode, explosionPct, {
      isolatedPartKey,
      isolatedRowId,
      xrayBody,
      pairPartA,
      pairPartB,
      pairOtherParts,
      collidingPartIds,
    });
    frameVisible();
    if (rendererRef.current && cameraRef.current) {
      rendererRef.current.render(built.scene, cameraRef.current);
    }
  }, [displayMode, explosionPct, isolatedPartKey, isolatedRowId, xrayBody, pairPartA, pairPartB, pairOtherParts, collidingPartIds,frameVisible]);

  // Initialize WebGLRenderer, PerspectiveCamera, OrbitControls, ResizeObserver & RAF loop
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth || 640);
    const height = Math.max(240, container.clientHeight || 420);

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';

    if (!probeWebGLSupport(canvas)) {
      setWebglUnavailable(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'low-power',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    setWebglUnavailable(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const camera = new THREE.PerspectiveCamera(45, width / height, 1, 50_000);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2;
    controls.maxDistance = 15_000;
    controlsRef.current = controls;

    if (builtSceneRef.current) {
      const dState = displayStateRef.current;
      applySceneDisplayMode(builtSceneRef.current.rootGroup, dState.displayMode, dState.explosionPct, {
        isolatedPartKey: dState.isolatedPartKey,
        isolatedRowId: dState.isolatedRowId,
        xrayBody: dState.xrayBody,
      });
      const ctxKey = cameraContextKeyRef.current;
      const saved = savedCameraPoseByContext.get(ctxKey);
      manualCamera.current=!!saved?.manual;
      if (saved) {
        camera.position.set(saved.position[0], saved.position[1], saved.position[2]);
        controls.target.set(saved.target[0], saved.target[1], saved.target[2]);
      } else {
        const pose = computeCameraPoseForPreset(
          cameraPreset,
          builtSceneRef.current.boundsCenter,
          builtSceneRef.current.boundsSize,
        );
        camera.position.copy(pose.position);
        controls.target.copy(pose.target);
      }
      controls.update();
      frameVisible();
      lastFramedContextKeyRef.current = ctxKey;
    }

    const requestFrame = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        controls.update();
        if (builtSceneRef.current) renderer.render(builtSceneRef.current.scene, camera);
      });
    };
    let interacting=false;
    const startMove=()=>{interacting=true;};
    const endMove=()=>{interacting=false;};
    controls.addEventListener('start',startMove);
    controls.addEventListener('end',endMove);
    const onControlsChange = () => {
      if (interacting) manualCamera.current=true;
      clearHoverRef.current?.();
      requestFrame();
      const ctxKey = cameraContextKeyRef.current;
      if (lastFramedContextKeyRef.current === ctxKey) {
        persistCameraPose(ctxKey);
      }
    };
    controls.addEventListener('change', onControlsChange);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(entries => {
        const entry = entries[0];
        if (!entry || !rendererRef.current || !cameraRef.current) return;
        clearHoverRef.current?.();
        const w = Math.max(100, entry.contentRect.width);
        const h = Math.max(100, entry.contentRect.height);
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setSize(w, h, false);
        frameVisible();
        requestFrame();
      });
      resizeObserver.observe(container);
    }

    requestFrame();

    // Hover, click and context menus must resolve the same visible piece.
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pieceAt = (ev: MouseEvent) => {
      const built = builtSceneRef.current;
      if (!built || !cameraRef.current) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      ndc.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, cameraRef.current);
      const hits = raycaster.intersectObjects(built.rootGroup.children, true);
      for (const hit of hits) {
        if (!hit.object.visible) continue;
        let obj: THREE.Object3D | null = hit.object;
        while (obj && !obj.userData?.partKey) {
          obj = obj.parent;
        }
        let parent: THREE.Object3D | null = hit.object;
        while (parent?.visible) parent = parent.parent;
        if (parent) continue;
        if (obj?.userData.studioRowId && obj.userData.partKind !== 'SUB_ASSEMBLY') return obj;
      }
      return null;
    };

    const hover = createPieceHover(
      event => {
        const piece = pieceAt(event);
        return piece === selectedPieceRef.current ? null : piece;
      },
      () => {
        const built = builtSceneRef.current;
        if (built) renderer.render(built.scene, camera);
      },
    );
    clearHoverRef.current = hover.clear;

    let downX = 0;
    let downY = 0;
    const onPointerDown = (ev: PointerEvent) => {
      hover.clear();
      downX = ev.clientX;
      downY = ev.clientY;
      if (ev.button === 0) container.focus({ preventScroll: true });
    };
    const pick = (ev: MouseEvent) => {
      const context = ev.type === 'contextmenu';
      if (context) contextHits.set(ev, null);
      else if (ev.button !== 0 || Math.hypot(ev.clientX - downX, ev.clientY - downY) > 5) return;
      const obj = pieceAt(ev);
      if (!obj) {
        if (!context && !ev.ctrlKey && !ev.metaKey && useStudioStore.getState().activeTool !== 'pair_connect') {
          clearPick();
        }
        return;
      }

      const rId = String(obj.userData.studioRowId);
      const pKey = String(obj.userData.partKey);
      const partId = typeof obj.userData.partId === 'string' ? obj.userData.partId : null;
      const isPlate = Boolean(obj.userData.isColumnPlate) || isPlate3DPartKey(pKey);
      const plateZMm =
        typeof obj.userData.plateZMm === 'number' ? obj.userData.plateZMm : undefined;
      const curState = useStudioStore.getState();
      const prevAnchor = resolveAnchorPartRefFromState(curState);
      const hitRow = curState.draft.rows.find(r => r.studioRowId === rId);
      let faceId: string | null;
      let labelFa: string;
      let resolvedPartId: string | null = partId;
      let refKind: StudioPartRef['kind'] = 'STANDALONE_ROW';
      if (hitRow?.kind === 'PARAMETRIC_ASSEMBLY') {
        const pPart = findParametricPartForKey(
          hitRow.spec as unknown as ParametricAssemblySpec,
          pKey,
          partId,
        );
        faceId = pPart ? `part:${pPart.partId}:FRONT` : null;
        labelFa = pPart?.label || format3DPartLabelFa(pKey, faceId, plateZMm);
        resolvedPartId = pPart?.partId ?? partId;
        refKind = 'PARAMETRIC_PART';
      } else {
        faceId = deriveFaceIdFrom3DPartKey(pKey);
        if (hitRow?.kind === 'COMPOSITE_PROJECT') {
          const subs = hitRow.spec.subItems as {subItemId:string}[] | undefined;
          faceId = subs?.find(s => pKey === 'sub-'+s.subItemId)?.subItemId ?? pKey;
        }
        const bomItem = curState.compiledPlan.rows
          .find(r => r.studioRowId === rId)
          ?.bomItems.find(b => (partId && b.partId === partId) || b.partKey === pKey);
        labelFa = hitRow?.kind === 'FLAT_PANEL' && (hitRow.label || hitRow.spec.panelRole)
          ? boardRef(hitRow).labelFa : bomItem?.partName || format3DPartLabelFa(pKey, faceId, plateZMm);
        if (hitRow?.kind === 'COLUMN' && !isPlate) {
          refKind = 'COLUMN_STAVE';
          resolvedPartId = faceId;
        } else if (hitRow?.kind === 'COMPOSITE_PROJECT') {
          refKind = 'COMPOSITE_SUBITEM';
          resolvedPartId = faceId;
        } else {
          refKind = 'STANDALONE_ROW';
          resolvedPartId = rId;
        }
      }

      if (context) {
        contextHits.set(ev, { rowId: rId, partKey: pKey, partId: resolvedPartId ?? undefined, partLabel: labelFa, faceId: isPlate ? pKey : faceId });
        return;
      }
      const hitRef: StudioPartRef = {
        rowId: rId,
        partKey: pKey,
        partId: resolvedPartId,
        faceId,
        labelFa,
        kind: refKind,
      };

      const pairing = ev.ctrlKey || ev.metaKey || curState.activeTool === 'pair_connect';
      if (pairing) {
        curState.selectPartForPairing(hitRef, prevAnchor);
      } else {
        curState.clearSelectedPartPair();
        setActiveRow(rId);
        curState.setSelectedRows(hitRow?.kind === 'FLAT_PANEL' ? [rId] : []);
        setActiveFace(faceId);
      }
      setPickedPart({
        rowId: rId, partKey: pKey, instance: pieceInstance(obj),
        partId, faceId, isPlate, labelFa, pairing,
      });
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', hover.move);
    renderer.domElement.addEventListener('pointerleave', hover.clear);
    renderer.domElement.addEventListener('pointercancel', hover.clear);
    window.addEventListener('blur', hover.clear);
    renderer.domElement.addEventListener('pointerup', pick);
    renderer.domElement.addEventListener('contextmenu', pick);

    return () => {
      controls.removeEventListener('start',startMove);
      controls.removeEventListener('end',endMove);
      controls.removeEventListener('change', onControlsChange);
      clearHoverRef.current = null;
      hover.clear();
      renderer.domElement.removeEventListener('pointermove', hover.move);
      renderer.domElement.removeEventListener('pointerleave', hover.clear);
      renderer.domElement.removeEventListener('pointercancel', hover.clear);
      window.removeEventListener('blur', hover.clear);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', pick);
      renderer.domElement.removeEventListener('contextmenu', pick);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      controls.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasRows = compiledPlan.rows.length > 0;

  return (
    <div
      dir="rtl"
      ref={viewerRef}
      data-testid="studio-viewer-3d"
      data-display-mode={displayMode}
      data-row-scope={scope}
      data-camera-preset={cameraPreset}
      data-active-face-id={activeFaceId ?? ''}
      className={cn(
        'flex h-full min-h-[340px] flex-col overflow-hidden border border-[#141517] bg-[#18191c] text-[#e1e3e8]',
        className,
      )}
    >
      {/* 3D Viewer Monochrome CAD HUD Toolbar */}
      <div className="flex min-h-[26px] flex-wrap items-center justify-between gap-1 border-b border-[#141517] bg-[#212226] px-2 py-0.5 text-[9.5px]">
        {hasRows && !webglUnavailable && <RenderDialog capture={(light,finish,hd)=>{
          const renderer=rendererRef.current,camera=cameraRef.current,built=builtSceneRef.current;
          if(!renderer||!camera||!built) throw Error('Viewer unavailable');
          try { return renderStill(renderer,built.rootGroup,camera,light,finish,hd); }
          finally { renderer.render(built.scene,camera); }
        }}/>}
        {/* Display Modes (Icon-First + Hover Tooltip) */}
        <div
          role="tablist"
          aria-label="حالت نمایش سه‌بعدی"
          className="inline-flex flex-wrap items-center gap-0.5"
        >
          {DISPLAY_MODE_TABS.map(tab => {
            const active = displayMode === tab.id;
            return (
              <CadTip key={tab.id} label={tab.labelFa} side="bottom">
                <button
                  type="button"
                  role="tab"
                  aria-label={tab.labelFa}
                  aria-selected={active}
                  data-testid={`viewer3d-mode-${tab.id}`}
                  onClick={() => setDisplayMode(tab.id)}
                  className={cn(
                    'inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border text-[9.5px] font-medium transition-colors',
                    active
                      ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                      : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]',
                  )}
                >
                  {tab.icon}
                </button>
              </CadTip>
            );
          })}
        </div>

        {/* Scope Toggle + Quick Cameras */}
        <div className="flex flex-wrap items-center gap-1">
          <div
            role="group"
            aria-label="محدوده نمایش سه‌بعدی"
            className="inline-flex h-[22px] overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#1d1e21]"
          >
            <CadTip label={assembly ? 'مونتاژ فعال' : 'فقط ردیف فعال'} side="bottom">
              <button
                type="button"
                aria-label={assembly ? 'مونتاژ فعال' : 'ردیف فعال'}
                aria-pressed={scope === 'active_row'}
                data-testid="viewer3d-scope-active"
                onClick={() => setScope('active_row')}
                className={cn(
                  'inline-flex h-[22px] w-[22px] items-center justify-center transition-colors',
                  scope === 'active_row'
                    ? 'bg-[#114c86] text-white'
                    : 'text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]',
                )}
              >
                <Box className="h-3 w-3" />
              </button>
            </CadTip>
            <CadTip label="کل سفارش هم‌زمان" side="bottom">
              <button
                type="button"
                aria-label="کل سفارش"
                aria-pressed={scope === 'whole_order'}
                data-testid="viewer3d-scope-order"
                onClick={() => setScope('whole_order')}
                className={cn(
                  'inline-flex h-[22px] w-[22px] items-center justify-center border-r border-[#2e3036] transition-colors',
                  scope === 'whole_order'
                    ? 'bg-[#114c86] text-white'
                    : 'text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]',
                )}
              >
                <Layers className="h-3 w-3" />
              </button>
            </CadTip>
          </div>

          {hasCurveInView && (
            <div
              role="group"
              aria-label="جهت قرارگیری هلال سه‌بعدی"
              className="inline-flex h-[22px] overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#1d1e21]"
            >
              <button
                type="button"
                aria-pressed={effectiveCurveOrientation === 'vertical_arch'}
                data-testid="viewer3d-curve-orient-vertical"
                onClick={() => setCurveOrientationOverride('vertical_arch')}
                className={cn(
                  'h-[22px] px-1.5 text-[9px] font-medium transition-colors',
                  effectiveCurveOrientation === 'vertical_arch'
                    ? 'bg-[#114c86] text-white'
                    : 'text-[#9fa5b0] hover:bg-[#36383e]',
                )}
              >
                طاق عمودی
              </button>
              <button
                type="button"
                aria-pressed={effectiveCurveOrientation === 'horizontal'}
                data-testid="viewer3d-curve-orient-horizontal"
                onClick={() => setCurveOrientationOverride('horizontal')}
                className={cn(
                  'h-[22px] px-1.5 text-[9px] font-medium transition-colors',
                  effectiveCurveOrientation === 'horizontal'
                    ? 'bg-[#114c86] text-white'
                    : 'text-[#9fa5b0] hover:bg-[#36383e]',
                )}
              >
                قوس افقی
              </button>
            </div>
          )}

          <span className="h-3.5 w-px bg-[#3c3e45]" aria-hidden />

          <div
            role="group"
            aria-label="دوربین‌های سریع سه‌بعدی"
            className="inline-flex flex-wrap items-center gap-0.5"
          >
            <Camera className="h-3 w-3 text-[#8d939e]" />
            {CAMERA_PRESETS.map(preset => (
              <CadTip key={preset.id} label={`دوربین ${preset.labelFa}`} side="bottom">
                <button
                  type="button"
                  aria-pressed={cameraPreset === preset.id}
                  data-testid={`viewer3d-camera-${preset.id}`}
                  onClick={() => applyCameraPreset(preset.id)}
                  className={cn(
                    'h-[22px] rounded-[2px] border px-1.5 text-[9px] font-medium transition-colors',
                    cameraPreset === preset.id
                      ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                      : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]',
                  )}
                >
                  {preset.labelFa}
                </button>
              </CadTip>
            ))}
            <CadTip label="بازنشانی دید و فوکوس روی کل قطعه" side="bottom">
              <button
                type="button"
                data-testid="viewer3d-reset-camera"
                aria-label="بازنشانی دید کلی"
                onClick={() => applyCameraPreset(cameraPreset)}
                className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e]"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </CadTip>
          </div>

          {hasColumnInView && (
            <CadTip label="شفاف‌سازی بدنه برای دیدن قیدهای داخلی" side="bottom">
              <button
                type="button"
                aria-pressed={xrayBody}
                data-testid="viewer3d-xray-body"
                aria-label="شفافیت بدنه"
                onClick={() => setXrayBody(prev => !prev)}
                className={cn(
                  'inline-flex h-[22px] w-[22px] items-center justify-center rounded-[2px] border transition-colors',
                  xrayBody
                    ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                    : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:bg-[#36383e]',
                )}
              >
                <ScanEye className="h-3 w-3" />
              </button>
            </CadTip>
          )}

          {(hiddenSceneCount > 0 || isolatedPartKey !== null) && (
            <CadTip label="نمایش دوباره همه ردیف‌ها و قطعات مخفی" side="bottom">
              <button
                type="button"
                data-testid="viewer3d-show-all-parts"
                aria-label="نمایش همه قطعات مخفی"
                onClick={() => showAllInScene()}
                className="inline-flex h-[22px] items-center gap-1 rounded-[2px] border border-[#d89b38]/50 bg-[#d89b38]/10 px-1.5 text-[9px] font-medium text-[#d89b38] hover:bg-[#d89b38]/20"
              >
                <Eye className="h-3 w-3" />
                {hiddenSceneCount > 0 && <span className="font-mono">{hiddenSceneCount}</span>}
              </button>
            </CadTip>
          )}

          <CadTip label="نمایش یا مخفی‌سازی هشدار تداخل فیزیکی قطعات" side="bottom">
            <button
              type="button"
              data-testid="viewer3d-collisions-toggle"
              aria-label="تداخل فیزیکی قطعات"
              aria-pressed={showLiveCollisions}
              onClick={() => setShowLiveCollisions(!showLiveCollisions)}
              className={cn(
                'inline-flex h-[22px] items-center gap-1 rounded-[2px] border px-1.5 text-[9px] font-medium transition-colors',
                liveCollisions.items.length > 0 && showLiveCollisions
                  ? 'border-[#dc5b5b]/60 bg-[#dc5b5b]/15 text-[#fca5a5]'
                  : showLiveCollisions
                    ? 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:bg-[#36383e]'
                    : 'border-[#3c3e45] bg-[#1d1e21] text-[#6d737f]',
              )}
            >
              <AlertTriangle className="h-3 w-3" />
              <span className="font-mono">{liveCollisions.items.length}</span>
            </button>
          </CadTip>
        </div>
      </div>

      {/* Explosion Slider Bar */}
      {displayMode === 'exploded' && (
        <div
          data-testid="viewer3d-explosion-bar"
          className="flex items-center gap-2 border-b border-[#141517] bg-[#28292d] px-2.5 py-1 text-[10.5px]"
        >
          <SlidersHorizontal className="h-3 w-3 text-[#9fa5b0]" />
          <label htmlFor="viewer3d-explosion-slider" className="text-[#d9dde4]">
            میزان انفجار قطعات:
          </label>
          <input
            id="viewer3d-explosion-slider"
            data-testid="viewer3d-explosion-slider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={explosionPct}
            onChange={e => setExplosionPct(Number(e.target.value))}
            className="h-1 flex-1 cursor-pointer accent-[#2f7fe0]"
          />
          <span
            data-testid="viewer3d-explosion-value"
            className="w-10 text-left font-mono text-[10.5px] font-semibold text-[#e1e3e8]"
          >
            {explosionPct}%
          </span>
        </div>
      )}

      {/* 3D Viewport / Fallback */}
      <div
        data-ctx-surface="canvas-3d"
        data-ctx-row-id={pickedPart?.rowId ?? activeRowId ?? undefined}
        data-ctx-face-id={pickedPart?.faceId ?? activeFaceId ?? undefined}
        className="relative min-h-[260px] flex-1"
      >
        <div ref={containerRef} tabIndex={-1} className="h-full w-full outline-none"
          onKeyDown={event => {
            if (event.key === 'Escape' && pickedPart && !pickedPart.pairing) {
              clearPick();
            }
          }}
        />

        {/* AutoCAD Interactive Monochrome ViewCube HUD */}
        <div
          data-testid="viewer3d-viewcube"
          aria-label="مکعب جهت‌یابی دوربین سه‌بعدی"
          className="pointer-events-auto absolute top-2 left-2 z-10 select-none rounded-[2px] border border-[#3c3e45]/80 bg-[#212226]/85 p-1 backdrop-blur-xs"
        >
          <svg viewBox="0 0 84 80" className="h-[62px] w-[66px]">
            {/* Top face */}
            <polygon
              data-testid="viewcube-face-top"
              points="42,8 70,22 42,36 14,22"
              onClick={() => applyCameraPreset('top')}
              className={cn(
                'cursor-pointer transition-colors',
                cameraPreset === 'top'
                  ? 'fill-[#114c86] stroke-[#5ca7f8]'
                  : 'fill-[#303237] stroke-[#4a4d55] hover:fill-[#3b3e46]',
              )}
              strokeWidth="1"
            />
            <text x="42" y="24" textAnchor="middle" className="pointer-events-none fill-[#d9dde4] text-[7px] font-medium">
              بالا
            </text>
            {/* Front face (left prism face) */}
            <polygon
              data-testid="viewcube-face-front"
              points="14,22 42,36 42,64 14,50"
              onClick={() => applyCameraPreset('front')}
              className={cn(
                'cursor-pointer transition-colors',
                cameraPreset === 'front'
                  ? 'fill-[#114c86] stroke-[#5ca7f8]'
                  : 'fill-[#28292d] stroke-[#4a4d55] hover:fill-[#36383e]',
              )}
              strokeWidth="1"
            />
            <text x="28" y="45" textAnchor="middle" className="pointer-events-none fill-[#e1e3e8] text-[7px] font-medium">
              جلو
            </text>
            {/* Right/Back face */}
            <polygon
              data-testid="viewcube-face-back"
              points="70,22 42,36 42,64 70,50"
              onClick={() => applyCameraPreset('back')}
              className={cn(
                'cursor-pointer transition-colors',
                cameraPreset === 'back'
                  ? 'fill-[#114c86] stroke-[#5ca7f8]'
                  : 'fill-[#212226] stroke-[#4a4d55] hover:fill-[#303237]',
              )}
              strokeWidth="1"
            />
            <text x="56" y="45" textAnchor="middle" className="pointer-events-none fill-[#9fa5b0] text-[7px] font-medium">
              پشت
            </text>
            {/* Center Isometric corner dot */}
            <circle
              data-testid="viewcube-face-isometric"
              cx="42"
              cy="36"
              r="4.2"
              onClick={() => applyCameraPreset('isometric')}
              className={cn(
                'cursor-pointer transition-colors',
                cameraPreset === 'isometric'
                  ? 'fill-[#2f7fe0] stroke-white'
                  : 'fill-[#3c3e45] stroke-[#8d939e] hover:fill-[#2f7fe0]',
              )}
              strokeWidth="1"
            >
              <title>نمای ایزومتریک (ISO)</title>
            </circle>
            {/* Compass letters */}
            <text x="42" y="75" textAnchor="middle" className="pointer-events-none fill-[#6d737f] font-mono text-[6.5px]">
              ISO · X Y Z
            </text>
          </svg>
        </div>

        {pickedPart && !pickedPart.pairing && !pairPartA && (
          <div
            data-testid="viewer3d-picked-part-bar"
            className="absolute top-2 right-2 z-10 flex flex-wrap items-center gap-1.5 rounded border border-[#38bdf8]/50 bg-[#1c1e22]/90 px-2.5 py-1 text-[11px] shadow-lg backdrop-blur"
          >
            <span className="font-medium text-[#e5e7eb]">
              انتخاب‌شده: <strong className="text-[#7dd3fc]">{pickedPart.labelFa}</strong>
            </span>
            {pickedBody && <InteriorEditor key={pickedPart.partKey} row={pickedBody} partKey={pickedPart.partKey}/>}
            <button
              type="button"
              data-testid="viewer3d-edit-picked-part"
              onClick={() =>
                focusPartForEditing({
                  rowId: pickedPart.rowId,
                  faceId: pickedPart.isPlate ? pickedPart.partKey : pickedPart.faceId,
                  tab: pickedPart.isPlate
                    ? 'column_curve'
                    : pickedPart.faceId
                      ? 'face_canvas'
                      : 'column_curve',
                  ...(!pickedPart.isPlate && pickedPart.faceId
                    ? { viewMode: 'unrolled' as const, viewport: '2D' as const }
                    : {}),
                })
              }
              className="inline-flex items-center gap-1 rounded bg-[#0284c7] px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[#0ea5e9]"
            >
              <Pencil className="h-3 w-3" />
              <span>ویرایش {pickedPart.isPlate ? 'صفحه / قید' : pickedPart.faceId ? 'این ضلع' : 'این قطعه'}</span>
            </button>
            <button
              type="button"
              data-testid="viewer3d-hide-picked"
              title="مخفی کردن در نمای ۲D و ۳D (لیست برش و قیمت تغییری نمی‌کند)"
              onClick={() => toggleScenePartHidden(pickedPart.rowId, pickedPart.partKey, pickedPart.partId)}
              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-1.5 py-0.5 text-[10.5px] text-[#e5e7eb] hover:bg-[#383c45]"
            >
              <EyeOff className="h-3 w-3" />
              <span>
                {isScenePartHidden(
                  draft,
                  draft.rows.find(r => r.studioRowId === pickedPart.rowId),
                  pickedPart.partKey,
                  pickedPart.partId,
                )
                  ? 'نمایش'
                  : 'مخفی کردن'}
              </span>
            </button>
            <button
              type="button"
              data-testid="viewer3d-start-pair-btn"
              title="انتخاب قطعه دوم و تنظیم اتصال بین دو قطعه (یا Ctrl + Click)"
              onClick={() => {
                const hitRow = draft.rows.find(r => r.studioRowId === pickedPart.rowId);
                let kind: StudioPartRef['kind'] = 'STANDALONE_ROW';
                let pId: string | null = pickedPart.partId;
                if (hitRow?.kind === 'PARAMETRIC_ASSEMBLY') {
                  kind = 'PARAMETRIC_PART';
                  pId =
                    pickedPart.partId ??
                    findParametricPartForKey(
                      hitRow.spec as unknown as ParametricAssemblySpec,
                      pickedPart.partKey,
                      null,
                    )?.partId ??
                    null;
                } else if (hitRow?.kind === 'COLUMN' && !pickedPart.isPlate) {
                  kind = 'COLUMN_STAVE';
                  pId = pickedPart.faceId;
                } else if (hitRow?.kind === 'COMPOSITE_PROJECT') {
                  kind = 'COMPOSITE_SUBITEM';
                  pId = pickedPart.faceId;
                } else {
                  pId = pickedPart.rowId;
                }
                startPairConnectFromPart({
                  rowId: pickedPart.rowId,
                  partKey: pickedPart.partKey,
                  partId: pId,
                  faceId: pickedPart.faceId,
                  labelFa: pickedPart.labelFa,
                  kind,
                });
              }}
              className="inline-flex items-center gap-1 rounded border border-[#2f7fe0]/50 bg-[#114c86]/40 px-1.5 py-0.5 text-[10.5px] text-[#e1e3e8] hover:bg-[#114c86]"
            >
              <Link2 className="h-3 w-3" />
              <span>اتصال به...</span>
            </button>
            <button
              type="button"
              data-testid="viewer3d-focus-picked"
              title="زوم و تمرکز دوربین روی همین قطعه"
              onClick={focusPickedPart}
              className="inline-flex items-center gap-1 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-1.5 py-0.5 text-[10.5px] text-[#7dd3fc] hover:bg-[#0284c7]/35"
            >
              <Focus className="h-3 w-3" />
              <span>تمرکز روی قطعه</span>
            </button>
            {(() => {
              const isPickedIsolated =
                isolatedPartKey === pickedPart.partKey && isolatedRowId === pickedPart.rowId;
              return (
                <button
                  type="button"
                  data-testid="viewer3d-isolate-picked"
                  aria-pressed={isPickedIsolated}
                  title="نمایش تکی فقط این قطعه در نمای سه‌بعدی"
                  onClick={() =>
                    setSceneIsolation(
                      isPickedIsolated ? null : { rowId: pickedPart.rowId, partKey: pickedPart.partKey },
                    )
                  }
                  className={cn(
                    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px]',
                    isPickedIsolated
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-[#454a54] bg-[#2e3138] text-[#e5e7eb] hover:bg-[#383c45]',
                  )}
                >
                  <Focus className="h-3 w-3" />
                  <span>فقط همین قطعه</span>
                </button>
              );
            })()}
          </div>
        )}

        {(() => {
          const effectiveActiveDraftRow =
            (activeRowId ? draft.rows.find(r => r.studioRowId === activeRowId) : undefined) ??
            draft.rows[0];
          if (
            !hasRows ||
            scope !== 'active_row' ||
            !effectiveActiveDraftRow ||
            !isRowHiddenInScene(draft, effectiveActiveDraftRow)
          ) {
            return null;
          }
          return (
            <div
              data-testid="viewer3d-active-row-hidden"
              className="absolute inset-0 z-[5] flex flex-col items-center justify-center gap-2 bg-[#1e1f23]/85 p-6 text-center"
            >
              <EyeOff className="h-7 w-7 text-amber-300" />
              <p className="text-sm font-semibold text-[#f3f4f6]">این ردیف در نمایش مخفی است</p>
              <p className="text-xs text-[#9ca3af]">مخفی‌سازی فقط روی نما اثر دارد؛ لیست برش و قیمت تغییری نکرده است.</p>
              <button
                type="button"
                data-testid="viewer3d-unhide-active-row"
                onClick={() => setRowHiddenInScene(effectiveActiveDraftRow.studioRowId, false)}
                className="mt-1 rounded border border-[#38bdf8] bg-[#0284c7] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0ea5e9]"
              >
                نمایش این ردیف
              </button>
            </div>
          );
        })()}

        {!hasRows && (
          <div
            data-testid="viewer-3d-empty"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#1e1f23]/80 p-6 text-center"
          >
            <Box className="mb-2 h-8 w-8 text-[#9ca3af]" />
            <p className="text-sm font-semibold text-[#f3f4f6]">
              صحنه سه‌بعدی در انتظار تعریف ردیف است
            </p>
            <p className="mt-1 text-xs text-[#9ca3af]">
              یک ردیف درب، ستون یا قوس اضافه کنید تا مدل سه‌بعدی آن رندر شود.
            </p>
          </div>
        )}

        {webglUnavailable && (
          <div
            data-testid="viewer-3d-webgl-fallback"
            className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center"
          >
            <AlertTriangle className="mb-2 h-8 w-8 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">
              شتاب‌دهنده گرافیکی WebGL در این مرورگر در دسترس نیست
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              گراف مهندسی سه‌بعدی با موفقیت ساخته شد اما رندر سخت‌افزاری WebGL پشتیبانی نمی‌شود.
              می‌توانید از نمای ۲بعدی مهندسی برای بررسی دقیق ابعاد و ماشین‌کاری استفاده کنید.
            </p>
            <div
              data-testid="viewer-3d-fallback-summary"
              className="mt-4 flex flex-wrap items-center justify-center gap-3 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-[11px] text-slate-300"
            >
              <span>تعداد ردیف نمایشی: {builtScene.rowGroups.length}</span>
              <span>·</span>
              <span>تعداد قطعات سه‌بعدی: {builtScene.componentCount}</span>
              {activeFaceId && (
                <>
                  <span>·</span>
                  <span data-testid="viewer3d-active-stave-badge" className="text-[#7dd3fc]">
                    لت فعال 3D: {activeFaceId}
                  </span>
                </>
              )}
              <span>·</span>
              <span>
                ابعاد کلی (mm): {Math.round(builtScene.boundsSize.x)} ×{' '}
                {Math.round(builtScene.boundsSize.y)} × {Math.round(builtScene.boundsSize.z)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default StudioViewer3D;
