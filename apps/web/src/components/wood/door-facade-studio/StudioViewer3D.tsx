'use client';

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
  Maximize2,
  Pencil,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStudioStore } from './studio-store';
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

function isPlate3DPartKey(partKey: string): boolean {
  return (
    partKey === 'top-cap' ||
    partKey === 'bottom-cap' ||
    partKey === 'bulkhead' ||
    partKey.startsWith('bulkhead-') ||
    partKey.startsWith('bh-')
  );
}

function deriveFaceIdFrom3DPartKey(partKey: string): string | null {
  if (isPlate3DPartKey(partKey)) return partKey;
  const numMatch = /^(?:stave|face)-(\d+)$/.exec(partKey);
  if (numMatch) return `face-${numMatch[1]}`;
  if (partKey.startsWith('stave-')) return partKey.slice('stave-'.length);
  if (partKey.startsWith('flat-')) return partKey.slice('flat-'.length);
  const sm = /^strip-(.+)$/.exec(partKey);
  if (sm) return sm[1]!;
  return null;
}

function format3DPartLabelFa(partKey: string, faceId: string | null, zMm?: number): string {
  if (partKey === 'top-cap') return 'سقف / درپوش بالای ستون';
  if (partKey === 'bottom-cap') return 'کف / درپوش پایین ستون';
  if (isPlate3DPartKey(partKey)) {
    return typeof zMm === 'number'
      ? `قید داخلی (${partKey}) — ارتفاع ${Math.round(zMm)}mm`
      : `قید داخلی (${partKey})`;
  }
  const faceIdxMatch = /^face-(\d+)$/.exec(faceId ?? '');
  if (faceIdxMatch) return `ضلع ${Number(faceIdxMatch[1]) + 1} (${faceId})`;
  if (faceId) return `بخش ${faceId}`;
  return `قطعه ${partKey}`;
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
  const [pickedPart, setPickedPart] = React.useState<{
    rowId: string;
    partKey: string;
    faceId: string | null;
    isPlate: boolean;
    labelFa: string;
  } | null>(null);
  const [hiddenPartKeys, setHiddenPartKeys] = React.useState<Set<string>>(() => new Set());
  const [isolatedPartKey, setIsolatedPartKey] = React.useState<string | null>(null);
  const [xrayBody, setXrayBody] = React.useState<boolean>(false);
  const [webglUnavailable, setWebglUnavailable] = React.useState<boolean>(false);

  React.useEffect(() => {
    setCurveOrientationOverride(null);
    setPickedPart(null);
    setHiddenPartKeys(new Set());
    setIsolatedPartKey(null);
  }, [activeRowId]);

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

  const cameraContextKey =
    scope === 'whole_order'
      ? `whole_order:${effectiveCurveOrientation}`
      : `row:${activeRowId ?? '__none__'}:${effectiveCurveOrientation}`;

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const rendererRef = React.useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = React.useRef<OrbitControls | null>(null);
  const builtSceneRef = React.useRef<BuiltStudioScene | null>(null);
  const rafIdRef = React.useRef<number | null>(null);
  const cameraContextKeyRef = React.useRef<string>(cameraContextKey);
  cameraContextKeyRef.current = cameraContextKey;
  const lastFramedContextKeyRef = React.useRef<string | null>(null);
  const displayStateRef = React.useRef({
    displayMode,
    explosionPct,
    hiddenPartKeys,
    isolatedPartKey,
    xrayBody,
  });
  displayStateRef.current = {
    displayMode,
    explosionPct,
    hiddenPartKeys,
    isolatedPartKey,
    xrayBody,
  };

  const persistCameraPose = React.useCallback((ctxKey: string) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera) return;
    const target = controls ? controls.target : new THREE.Vector3(0, 0, 0);
    savedCameraPoseByContext.set(ctxKey, {
      position: [camera.position.x, camera.position.y, camera.position.z],
      target: [target.x, target.y, target.z],
    });
  }, []);

  const applyCameraPreset = React.useCallback(
    (preset: Viewer3DCameraPreset) => {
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
      const ctxKey = cameraContextKeyRef.current;
      lastFramedContextKeyRef.current = ctxKey;
      persistCameraPose(ctxKey);
      if (rendererRef.current) {
        rendererRef.current.render(built.scene, camera);
      }
    },
    [persistCameraPose],
  );

  const focusPickedPart = React.useCallback(() => {
    if (!pickedPart) return;
    const camera = cameraRef.current;
    const built = builtSceneRef.current;
    if (!camera || !built) return;
    let targetObj: THREE.Object3D | null = null;
    built.rootGroup.traverse(obj => {
      if (targetObj) return;
      if (obj.userData?.partKey === pickedPart.partKey) {
        targetObj = obj;
      }
    });
    if (!targetObj) return;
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

  // Keep builtSceneRef synced, preserve camera on edits within same context, and re-apply visibility/mode
  React.useEffect(() => {
    const prev = builtSceneRef.current;
    builtSceneRef.current = builtScene;

    if (prev && prev.scene !== builtScene.scene) {
      disposeThreeHierarchy(prev.scene);
    }

    const dState = displayStateRef.current;
    applySceneDisplayMode(builtScene.rootGroup, dState.displayMode, dState.explosionPct, {
      hiddenPartKeys: dState.hiddenPartKeys,
      isolatedPartKey: dState.isolatedPartKey,
      xrayBody: dState.xrayBody,
    });

    const camera = cameraRef.current;
    if (camera) {
      const ctxKey = cameraContextKeyRef.current;
      if (shouldResetCameraOnSceneUpdate(lastFramedContextKeyRef.current, ctxKey)) {
        const saved = savedCameraPoseByContext.get(ctxKey);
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
      if (rendererRef.current) {
        rendererRef.current.render(builtScene.scene, camera);
      }
    }

    return () => {
      if (builtSceneRef.current === builtScene) {
        disposeThreeHierarchy(builtScene.scene);
        builtSceneRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builtScene]);

  // Apply displayMode, explosionPct & display-only visibility smoothly in place
  React.useEffect(() => {
    const built = builtSceneRef.current;
    if (!built) return;
    applySceneDisplayMode(built.rootGroup, displayMode, explosionPct, {
      hiddenPartKeys,
      isolatedPartKey,
      xrayBody,
    });
    if (rendererRef.current && cameraRef.current) {
      rendererRef.current.render(built.scene, cameraRef.current);
    }
  }, [displayMode, explosionPct, hiddenPartKeys, isolatedPartKey, xrayBody]);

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
        powerPreference: 'high-performance',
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
    controls.minDistance = 80;
    controls.maxDistance = 15_000;
    controlsRef.current = controls;

    if (builtSceneRef.current) {
      const dState = displayStateRef.current;
      applySceneDisplayMode(builtSceneRef.current.rootGroup, dState.displayMode, dState.explosionPct, {
        hiddenPartKeys: dState.hiddenPartKeys,
        isolatedPartKey: dState.isolatedPartKey,
        xrayBody: dState.xrayBody,
      });
      const ctxKey = cameraContextKeyRef.current;
      const saved = savedCameraPoseByContext.get(ctxKey);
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
      lastFramedContextKeyRef.current = ctxKey;
    }

    const onControlsChange = () => {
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
        const w = Math.max(100, entry.contentRect.width);
        const h = Math.max(100, entry.contentRect.height);
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setSize(w, h, false);
      });
      resizeObserver.observe(container);
    }

    const animate = () => {
      rafIdRef.current = window.requestAnimationFrame(animate);
      controls.update();
      if (builtSceneRef.current) {
        renderer.render(builtSceneRef.current.scene, camera);
      }
    };
    rafIdRef.current = window.requestAnimationFrame(animate);

    // 3D click raycasting (distinguishes click vs orbit drag via <5px travel)
    const raycaster = new THREE.Raycaster();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.button !== 2) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 5) return;
      const built = builtSceneRef.current;
      if (!built || !cameraRef.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const ndc = new THREE.Vector2(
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
        if (obj && !obj.visible) continue;
        if (obj?.userData?.studioRowId && obj.userData?.partKey) {
          const rId = String(obj.userData.studioRowId);
          const pKey = String(obj.userData.partKey);
          if (obj.userData.partKind === 'SUB_ASSEMBLY') continue;
          const isPlate = Boolean(obj.userData.isColumnPlate) || isPlate3DPartKey(pKey);
          const faceId = deriveFaceIdFrom3DPartKey(pKey);
          const plateZMm =
            typeof obj.userData.plateZMm === 'number' ? obj.userData.plateZMm : undefined;
          const labelFa = format3DPartLabelFa(pKey, faceId, plateZMm);
          setActiveRow(rId);
          if (faceId) setActiveFace(faceId);
          setPickedPart({ rowId: rId, partKey: pKey, faceId, isPlate, labelFa });
          break;
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    return () => {
      controls.removeEventListener('change', onControlsChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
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
      if (builtSceneRef.current) {
        disposeThreeHierarchy(builtSceneRef.current.scene);
      }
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
      data-testid="studio-viewer-3d"
      data-display-mode={displayMode}
      data-row-scope={scope}
      data-camera-preset={cameraPreset}
      data-active-face-id={activeFaceId ?? ''}
      className={cn(
        'flex h-full min-h-[380px] flex-col overflow-hidden rounded-lg border border-[#3a3d45] bg-[#1e1f23] text-[#f3f4f6]',
        className,
      )}
    >
      {/* 3D Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3d45] bg-[#25272c] px-3 py-1.5">
        {/* Display Modes */}
        <div
          role="tablist"
          aria-label="حالت نمایش سه‌بعدی"
          className="inline-flex flex-wrap items-center gap-1"
        >
          {DISPLAY_MODE_TABS.map(tab => {
            const active = displayMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`viewer3d-mode-${tab.id}`}
                onClick={() => setDisplayMode(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  active
                    ? 'border-[#38bdf8] bg-[#0284c7] text-white shadow-xs'
                    : 'border-[#454a54] bg-[#2e3138] text-[#d1d5db] hover:bg-[#383c45] hover:text-white',
                )}
              >
                {tab.icon}
                <span>{tab.labelFa}</span>
              </button>
            );
          })}
        </div>

        {/* Scope Toggle + Quick Cameras */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="محدوده نمایش سه‌بعدی"
            className="inline-flex overflow-hidden rounded border border-[#454a54] bg-[#1c1e22]"
          >
            <button
              type="button"
              aria-pressed={scope === 'active_row'}
              data-testid="viewer3d-scope-active"
              onClick={() => setScope('active_row')}
              className={cn(
                'px-2 py-1 text-[11px] font-medium transition-colors',
                scope === 'active_row'
                  ? 'bg-[#0284c7] text-white'
                  : 'text-[#d1d5db] hover:bg-[#343841]',
              )}
            >
              ردیف فعال
            </button>
            <button
              type="button"
              aria-pressed={scope === 'whole_order'}
              data-testid="viewer3d-scope-order"
              onClick={() => setScope('whole_order')}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors',
                scope === 'whole_order'
                  ? 'bg-[#0284c7] text-white'
                  : 'text-[#d1d5db] hover:bg-[#343841]',
              )}
            >
              <Layers className="h-3 w-3" />
              کل سفارش
            </button>
          </div>

          {hasCurveInView && (
            <div
              role="group"
              aria-label="جهت قرارگیری هلال سه‌بعدی"
              className="inline-flex overflow-hidden rounded border border-[#454a54] bg-[#1c1e22]"
            >
              <button
                type="button"
                aria-pressed={effectiveCurveOrientation === 'vertical_arch'}
                data-testid="viewer3d-curve-orient-vertical"
                onClick={() => setCurveOrientationOverride('vertical_arch')}
                className={cn(
                  'px-2 py-1 text-[11px] font-medium transition-colors',
                  effectiveCurveOrientation === 'vertical_arch'
                    ? 'bg-[#0284c7] text-white'
                    : 'text-[#d1d5db] hover:bg-[#343841]',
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
                  'px-2 py-1 text-[11px] font-medium transition-colors',
                  effectiveCurveOrientation === 'horizontal'
                    ? 'bg-[#0284c7] text-white'
                    : 'text-[#d1d5db] hover:bg-[#343841]',
                )}
              >
                قوس افقی
              </button>
            </div>
          )}

          <div
            role="group"
            aria-label="دوربین‌های سریع سه‌بعدی"
            className="inline-flex flex-wrap items-center gap-1"
          >
            <Camera className="h-3.5 w-3.5 text-[#9ca3af]" />
            {CAMERA_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={cameraPreset === preset.id}
                data-testid={`viewer3d-camera-${preset.id}`}
                onClick={() => applyCameraPreset(preset.id)}
                className={cn(
                  'rounded border px-2 py-1 text-[11px] font-medium transition-colors',
                  cameraPreset === preset.id
                    ? 'border-emerald-500 bg-emerald-600/25 text-emerald-300'
                    : 'border-[#454a54] bg-[#2e3138] text-[#d1d5db] hover:bg-[#383c45]',
                )}
              >
                {preset.labelFa}
              </button>
            ))}
            <button
              type="button"
              data-testid="viewer3d-reset-camera"
              title="بازنشانی دید و فوکوس روی کل قطعه"
              onClick={() => applyCameraPreset(cameraPreset)}
              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-2 py-1 text-[11px] font-medium text-[#7dd3fc] hover:border-[#38bdf8] hover:bg-[#2e3138]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>دید کلی</span>
            </button>
          </div>

          {hasColumnInView && (
            <button
              type="button"
              aria-pressed={xrayBody}
              data-testid="viewer3d-xray-body"
              onClick={() => setXrayBody(prev => !prev)}
              title="شفاف‌سازی بدنه برای دیدن قیدها و اتصالات داخلی (فقط نمایشی)"
              className={cn(
                'inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors',
                xrayBody
                  ? 'border-[#38bdf8] bg-[#0284c7]/25 text-[#7dd3fc]'
                  : 'border-[#454a54] bg-[#2e3138] text-[#d1d5db] hover:bg-[#383c45]',
              )}
            >
              <ScanEye className="h-3.5 w-3.5" />
              <span>شفافیت بدنه</span>
            </button>
          )}

          {(hiddenPartKeys.size > 0 || isolatedPartKey !== null) && (
            <button
              type="button"
              data-testid="viewer3d-show-all-parts"
              onClick={() => {
                setHiddenPartKeys(new Set());
                setIsolatedPartKey(null);
              }}
              className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25"
            >
              <RotateCcw className="h-3 w-3" />
              <span>نمایش همه (فقط نمایشی)</span>
            </button>
          )}
        </div>
      </div>

      {/* Explosion Slider Bar */}
      {displayMode === 'exploded' && (
        <div
          data-testid="viewer3d-explosion-bar"
          className="flex items-center gap-3 border-b border-[#3a3d45] bg-[#24262b] px-3 py-1.5 text-xs"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
          <label htmlFor="viewer3d-explosion-slider" className="text-[#e5e7eb]">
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
            className="h-1.5 flex-1 cursor-pointer accent-amber-500"
          />
          <span
            data-testid="viewer3d-explosion-value"
            className="w-11 text-left font-mono text-[11px] font-semibold text-amber-300"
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
        className="relative min-h-[280px] flex-1"
      >
        <div ref={containerRef} className="h-full w-full" />

        {pickedPart && (
          <div
            data-testid="viewer3d-picked-part-bar"
            className="absolute top-2 right-2 z-10 flex flex-wrap items-center gap-1.5 rounded border border-[#38bdf8]/50 bg-[#1c1e22]/90 px-2.5 py-1 text-[11px] shadow-lg backdrop-blur"
          >
            <span className="font-medium text-[#e5e7eb]">
              انتخاب‌شده: <strong className="text-[#7dd3fc]">{pickedPart.labelFa}</strong>
            </span>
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
              title="مخفی کردن فقط در پیش‌نمایش (بدون حذف از تولید)"
              onClick={() => {
                setHiddenPartKeys(prev => {
                  const next = new Set(prev);
                  if (next.has(pickedPart.partKey)) next.delete(pickedPart.partKey);
                  else next.add(pickedPart.partKey);
                  return next;
                });
              }}
              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-1.5 py-0.5 text-[10.5px] text-[#e5e7eb] hover:bg-[#383c45]"
            >
              <EyeOff className="h-3 w-3" />
              <span>{hiddenPartKeys.has(pickedPart.partKey) ? 'نمایش' : 'مخفی نمایشی'}</span>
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
            <button
              type="button"
              data-testid="viewer3d-isolate-picked"
              aria-pressed={isolatedPartKey === pickedPart.partKey}
              title="نمایش تکی فقط این قطعه در نمای سه‌بعدی"
              onClick={() =>
                setIsolatedPartKey(prev =>
                  prev === pickedPart.partKey ? null : pickedPart.partKey,
                )
              }
              className={cn(
                'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px]',
                isolatedPartKey === pickedPart.partKey
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-[#454a54] bg-[#2e3138] text-[#e5e7eb] hover:bg-[#383c45]',
              )}
            >
              <Focus className="h-3 w-3" />
              <span>فقط همین قطعه</span>
            </button>
          </div>
        )}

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
