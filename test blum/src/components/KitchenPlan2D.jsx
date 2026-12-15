import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NumericInput } from './NumericInput';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Crosshair,
  Download,
  Grid,
  Layers,
  Map as MapIcon,
  Maximize2,
  MousePointer2,
  Plus,
  Ruler,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  CURVED_SHAPES,
  DEFAULT_FREEFORM_POINTS,
  downloadCurvedIslandDxf,
} from '../utils/curvedIslandEngine';
import { useDoorStore } from '../store/useDoorStore';
import { computeKitchenLayout } from '../utils/kitchenLayoutEngine';
import {
  WALL_BACK_INNER_Y_MM,
  WALL_THICKNESS_MM,
  solveCornerTriangle,
  wallSpanForSide,
} from '../utils/roomGeometry';
import { roomUtilityScenePos } from '../utils/renderer3dFactory';
import { analyzeUtilityCollisions } from '../utils/utilityCollisionEngine';
import {
  CAD_LAYERS,
  CAD_MIN_RADIUS_MM,
  applyGripDrag,
  applyOrthoConstraint,
  createCadId,
  elevToWorld,
  exportCadBlueprintDxf,
  extractSnapTargets,
  extractWallElevationSnapTargets,
  findBestSnapPoint,
  getEntityGrips,
  moveCadEntity,
  offsetCadEntity,
  parseCadCommandOrValue,
  rotateCadEntity90,
  worldToElev,
} from '../utils/cadDraftingEngine';
import {
  createCamera2D,
  hitTestCadEntities,
  hitTestCadGrips,
  hitTestElevationUnits,
  hitTestLayoutUnits,
  panByScreenDelta,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from '../utils/canvas2dCamera';
import {
  consumeLiveNumericKey,
  normalizeNumericText,
  resolveStudioShortcut,
} from '../utils/cadShortcuts';
import {
  DEFAULT_CANVAS_THEME,
  drawPlan,
  getUtilityGrips,
  getUnitFourFaceHandles,
} from '../utils/planCanvasRenderer';
import { isLayerLocked, isUnitLayerLocked, isUnitLayerVisible } from '../utils/studioLayers';
import {
  CadCommandDock,
  CadSelectedEntityBar,
  CadToolRail,
} from './CadDraftingLayer';

const DRAW_TOOLS = new Set(['line', 'wall', 'rect', 'circle', 'arc', 'polyline', 'dim']);
const NUMERIC_INPUT_TOOLS = new Set([...DRAW_TOOLS, 'offset', 'move', 'copy']);
const GRID_STEP_CYCLE = [1, 10, 50];
const PIPE_DRAW_TOOLS = new Set(['gas_pipe', 'cold_water', 'hot_water', 'drain']);
const BOX_DRAW_TOOLS = new Set(['package', 'hood_vent', 'outlet']);
const BOX_UTILITY_KINDS = new Set(['package', 'outlet', 'hood_vent']);

const UTILITY_DRAW_TOOLBAR_ITEMS = [
  { id: null, label: 'انتخاب (V)', color: '#64748b' },
  { id: 'gas_pipe', label: 'لوله گاز', color: '#eab308' },
  { id: 'cold_water', label: 'آب سرد', color: '#0284c7' },
  { id: 'hot_water', label: 'آب گرم', color: '#dc2626' },
  { id: 'drain', label: 'فاضلاب', color: '#475569' },
  { id: 'package', label: 'باکس پکیج', color: '#334155' },
  { id: 'hood_vent', label: 'خروجی هود', color: '#0f766e' },
  { id: 'outlet', label: 'پریز برق', color: '#0f172a' },
  { id: 'measure', label: 'خط‌کش اندازه (D)', color: '#d97706' },
];

const UTILITY_TOOL_SPECS = {
  gas_pipe: {
    kind: 'gas_pipe',
    subKind: 'gas_pipe',
    label: 'لوله گاز',
    diameterMm: 25,
    depthFromWallMm: 45,
    clearanceMm: 25,
    hasValve: true,
    defaultElev: 1050,
  },
  cold_water: {
    kind: 'water_pipe',
    subKind: 'cold_water',
    label: 'لوله آب سرد',
    diameterMm: 25,
    depthFromWallMm: 40,
    clearanceMm: 15,
    hasValve: false,
    defaultElev: 550,
  },
  hot_water: {
    kind: 'water_pipe',
    subKind: 'hot_water',
    label: 'لوله آب گرم',
    diameterMm: 25,
    depthFromWallMm: 40,
    clearanceMm: 15,
    hasValve: false,
    defaultElev: 550,
  },
  drain: {
    kind: 'drain',
    subKind: 'drain_pipe',
    label: 'لوله فاضلاب',
    diameterMm: 63,
    depthFromWallMm: 75,
    clearanceMm: 15,
    hasValve: false,
    defaultElev: 350,
  },
  package: {
    kind: 'package',
    subKind: 'package_boiler',
    label: 'پکیج دیواری',
    widthMm: 420,
    heightMm: 720,
    depthFromWallMm: 320,
    clearanceMm: 25,
    defaultElev: 1350,
  },
  hood_vent: {
    kind: 'hood_vent',
    label: 'خروجی هود',
    widthMm: 150,
    heightMm: 150,
    depthFromWallMm: 150,
    clearanceMm: 15,
    defaultElev: 2200,
  },
  outlet: {
    kind: 'outlet',
    label: 'پریز برق',
    widthMm: 90,
    heightMm: 90,
    depthFromWallMm: 25,
    clearanceMm: 15,
    defaultElev: 1100,
  },
};

function round01(v) {
  return Math.round(Number(v) * 10) / 10;
}

function distPtToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function detectPlanWallZone(pt, layout, innerY, maxDistMm = 140) {
  if (!pt || !layout) return null;
  const backSpan = wallSpanForSide('back', layout);
  const half = backSpan / 2;
  const candidates = [];

  if (pt.x >= -half - maxDistMm && pt.x <= half + maxDistMm) {
    const dBack = Math.abs(pt.y - innerY);
    if (dBack <= maxDistMm) {
      candidates.push({ side: 'back', dist: dBack, offsetMm: Math.max(0, Math.min(backSpan, pt.x + half)) });
    }
  }
  if (layout.wallGeometry?.left) {
    const leftSpan = wallSpanForSide('left', layout);
    if (pt.y >= innerY - maxDistMm && pt.y <= innerY + leftSpan + maxDistMm) {
      const dLeft = Math.abs(pt.x - -half);
      if (dLeft <= maxDistMm) {
        candidates.push({ side: 'left', dist: dLeft, offsetMm: Math.max(0, Math.min(leftSpan, pt.y - innerY)) });
      }
    }
  }
  if (layout.wallGeometry?.right) {
    const rightSpan = wallSpanForSide('right', layout);
    if (pt.y >= innerY - maxDistMm && pt.y <= innerY + rightSpan + maxDistMm) {
      const dRight = Math.abs(pt.x - half);
      if (dRight <= maxDistMm) {
        candidates.push({ side: 'right', dist: dRight, offsetMm: Math.max(0, Math.min(rightSpan, pt.y - innerY)) });
      }
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.dist - b.dist);
  return candidates[0];
}

const PARALLAX_STAGE_LABELS = {
  walls: 'لایه دیوار',
  utilities: 'تأسیسات (X-Ray)',
  units: 'چیدمان یونیت',
  all: 'پلان آشپزخانه',
};

function resolveCanvasTheme() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return DEFAULT_CANVAS_THEME;
  }
  const style = window.getComputedStyle(document.documentElement);
  const pick = (varName, fallback) => {
    const val = style.getPropertyValue(varName)?.trim();
    return val || fallback;
  };
  return {
    bgCanvas: pick('--t-bg-canvas', DEFAULT_CANVAS_THEME.bgCanvas),
    bgPanel: pick('--t-bg-panel', DEFAULT_CANVAS_THEME.bgPanel),
    border: pick('--t-border', DEFAULT_CANVAS_THEME.border),
    borderSoft: pick('--t-border-soft', DEFAULT_CANVAS_THEME.borderSoft),
    borderStrong: pick('--t-border-strong', DEFAULT_CANVAS_THEME.borderStrong),
    accent: pick('--t-accent', DEFAULT_CANVAS_THEME.accent),
    text: pick('--t-text', DEFAULT_CANVAS_THEME.text),
    textSoft: pick('--t-text-soft', DEFAULT_CANVAS_THEME.textSoft),
    textMute: pick('--t-text-mute', DEFAULT_CANVAS_THEME.textMute),
    textFaint: pick('--t-text-faint', DEFAULT_CANVAS_THEME.textFaint),
  };
}

/**
 * محاسبه زوم و پن لنگرشده به نقطه نشانه‌گر ماوس (Pointer-Anchored Zoom)
 * مختصات SVG زیر نشانه‌گر قبل و بعد از تغییر زوم ثابت می‌ماند.
 */
function computeAnchoredZoomPan({
  zoom,
  pan,
  factor,
  u = 0.5,
  v = 0.5,
  baseVbW,
  baseVbH,
  minZoom = 0.35,
  maxZoom = 4.5,
}) {
  const safeZoom = Math.max(minZoom, Math.min(maxZoom, Number(zoom) || 1));
  const nextZoom = Math.max(
    minZoom,
    Math.min(maxZoom, Number((safeZoom * factor).toFixed(3))),
  );
  if (nextZoom === safeZoom) {
    return { zoom: nextZoom, pan: { x: pan?.x || 0, y: pan?.y || 0 } };
  }
  const oldW = baseVbW / safeZoom;
  const oldH = baseVbH / safeZoom;
  const newW = baseVbW / nextZoom;
  const newH = baseVbH / nextZoom;

  const nextPanX = (pan?.x || 0) + (u - 0.5) * (oldW - newW);
  const nextPanY = (pan?.y || 0) + v * (oldH - newH);

  return {
    zoom: nextZoom,
    pan: {
      x: Number(nextPanX.toFixed(2)),
      y: Number(nextPanY.toFixed(2)),
    },
  };
}

/**
 * استودیو طراحی پلان معمارانه ۲D + محیط کامل ترسیم اتوکد (Canvas 2D CAD Studio)
 */
export function KitchenPlan2D({
  wallUnits = [],
  selectedUnitId,
  onSelectUnit,
  onOpenUnitPopup,
  onUpdateUnit,
  inspectorHost,
  onInspectSelection,
  onOpenContextMenu,
}) {
  const canvasHostRef = useRef(null);
  const canvasRef = useRef(null);
  const cmdInputRef = useRef(null);

  const {
    roomConfig,
    parallaxStage = 'all',
    parallaxLayers = { walls: true, utilities: true, units: true, xrayUnits: false },
    studioLayers = null,
    canvas2dView = 'plan',
    setCanvas2dView,
    activeUtilityDrawTool = null,
    setActiveUtilityDrawTool,
    addRoomUtility,
    updateRoomUtility,
    removeRoomUtility,
    addUtilityDim,
    removeUtilityDim,
    updateRoomColumn,
    addNegativeVolume,
    addChainRulerPoint,
    adjustUnitFace,
    moveWallUnit,
    moveWallUnitStep,
    nudgeWallUnitGap,
    updateWallUnitDetails,
    updateWallUnit,
    fillRemainingWallGap,
    cadEntities = [],
    studioHistoryPast = [],
    studioHistoryFuture = [],
    cadDraftMode,
    setCadDraftMode,
    addCadEntity,
    updateCadEntity,
    recordStudioSnapshot,
    removeCadEntities,
    clearCadEntities,
    undoStudio,
    redoStudio,
    convertCadEntityToUnit,
    sendCadEntitiesToNesting,
    addSkewWallFromTriangle,
  } = useDoorStore();

  const [showUpperUnits, setShowUpperUnits] = useState(true);
  const [showCncSkeleton, setShowCncSkeleton] = useState(true);
  const [dragTarget, setDragTarget] = useState(null);
  const [dragPreview, setDragPreview] = useState(null);
  const [inlineFaceEdit, setInlineFaceEdit] = useState(null);
  const dragRafRef = useRef(null);
  const pendingDragPreviewRef = useRef(null);
  const dragPreviewRef = useRef(null);
  const dragMovedRef = useRef(false);

  // اندازهٔ واقعی بوم Canvas از ResizeObserver
  const [viewportSize, setViewportSize] = useState({ width: 960, height: 640 });
  const [canvasTheme, setCanvasTheme] = useState(() => resolveCanvasTheme());

  // دوربین و ناوبری بوم اتوکد (Zoom & Pan)
  const [camZoom, setCamZoom] = useState(1);
  const [camPan, setCamPan] = useState({ x: 0, y: 0 });
  const [panDrag, setPanDrag] = useState(null);

  // وضعیت ابزارهای ترسیم اتوکد و تایپ عددی مستقیم
  const [activeTool, setActiveTool] = useState('select');
  const [lastDrawTool, setLastDrawTool] = useState('line');
  const [activeLayer, setActiveLayer] = useState('panels');
  const [selectedCadId, setSelectedCadId] = useState(null);
  const [osnapEnabled, setOsnapEnabled] = useState(true);
  const [orthoEnabled, setOrthoEnabled] = useState(false);
  const [gridSnapEnabled, setGridSnapEnabled] = useState(true);
  const [gridStepMm, setGridStepMm] = useState(10);
  const [selectedUtilityId, setSelectedUtilityId] = useState(null);
  const [selectedUtilityDimId, setSelectedUtilityDimId] = useState(null);
  const [utilityDraft, setUtilityDraft] = useState(null);
  const [offsetDistMm, setOffsetDistMm] = useState(200);
  const [draftState, setDraftState] = useState(null);
  const [cursorSnap, setCursorSnap] = useState(null);
  const [liveInputBuf, setLiveInputBuf] = useState('');
  const [cmdFeedback, setCmdFeedback] = useState('');

  // وضعیت ابزار سادهٔ قناسی (مثلث سه‌نقطه)
  const [skewOpen, setSkewOpen] = useState(false);
  const [skewA, setSkewA] = useState(1000);
  const [skewB, setSkewB] = useState(1000);
  const [skewDiag, setSkewDiag] = useState(1414);

  const skewResult = useMemo(
    () => solveCornerTriangle(skewA, skewB, skewDiag),
    [skewA, skewB, skewDiag],
  );

  const noticeTimerRef = useRef(null);
  const showNotice = useCallback((msg) => {
    setCmdFeedback(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setCmdFeedback(''), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const layout = useMemo(() => computeKitchenLayout(wallUnits, roomConfig), [wallUnits, roomConfig]);
  const utilityCollisions = useMemo(
    () => analyzeUtilityCollisions(layout, wallUnits),
    [layout, wallUnits],
  );
  const cycleGridStep = useCallback(() => {
    setGridStepMm((prev) => {
      const idx = GRID_STEP_CYCLE.indexOf(prev);
      return GRID_STEP_CYCLE[(idx + 1) % GRID_STEP_CYCLE.length];
    });
  }, []);

  const innerY = layout.wallGeometry?.innerY ?? WALL_BACK_INNER_Y_MM;
  const maxSpan = layout.backSpanMm;
  const maxSideY = Math.max(layout.leftSpanMm, layout.rightSpanMm, 2200) + innerY;
  const remainingBackWallMm = layout.remainingBackWallMm;

  const isElevationView = typeof canvas2dView === 'string' && canvas2dView.startsWith('elev_');
  const elevWallSide = isElevationView
    ? canvas2dView.slice(5) === 'left' || canvas2dView.slice(5) === 'right'
      ? canvas2dView.slice(5)
      : 'back'
    : null;
  const elevSpan = elevWallSide ? wallSpanForSide(elevWallSide, layout) : maxSpan;
  const elevCeiling = Math.max(100, Number(layout?.room?.ceilingHeightMm) || 2800);

  const planBaseVbW = Math.max(4800, maxSpan + 1400);
  const planBaseVbH = Math.max(3400, maxSideY + 1300);
  const baseVbW = isElevationView ? Math.max(2400, elevSpan + 900) : planBaseVbW;
  const baseVbH = isElevationView ? Math.max(2000, elevCeiling + 800) : planBaseVbH;
  const cameraOriginY = isElevationView ? -(elevCeiling + 450) : -900;

  const resetCameraForView = useCallback(
    (targetView = canvas2dView) => {
      setCamZoom(1);
      if (typeof targetView === 'string' && targetView.startsWith('elev_')) {
        const s = targetView.slice(5);
        const side = s === 'left' || s === 'right' ? s : 'back';
        const span = wallSpanForSide(side, layout);
        setCamPan({ x: Math.round(span / 2), y: 0 });
      } else {
        setCamPan({ x: 0, y: 0 });
      }
    },
    [canvas2dView, layout],
  );

  // همگام‌سازی خودکار کادر دوربین و پاک‌سازی ترسیم موقت هنگام تغییر نمای ۲D (پلان <-> نمای دیوار)
  const [syncedCanvasView, setSyncedCanvasView] = useState(canvas2dView);
  if (syncedCanvasView !== canvas2dView) {
    setSyncedCanvasView(canvas2dView);
    setUtilityDraft(null);
    setDraftState(null);
    setLiveInputBuf('');
    setDragTarget(null);
    setDragPreview(null);
    setSelectedUtilityDimId(null);
    setCamZoom(1);
    if (typeof canvas2dView === 'string' && canvas2dView.startsWith('elev_')) {
      setSelectedCadId(null);
      const s = canvas2dView.slice(5);
      const side = s === 'left' || s === 'right' ? s : 'back';
      setCamPan({ x: Math.round(wallSpanForSide(side, layout) / 2), y: 0 });
    } else {
      setCamPan({ x: 0, y: 0 });
    }
  }

  useEffect(() => {
    if (isElevationView && cadDraftMode) {
      setCadDraftMode(false);
    }
  }, [isElevationView, cadDraftMode, setCadDraftMode]);

  const camera = useMemo(
    () =>
      createCamera2D({
        viewportW: viewportSize.width,
        viewportH: viewportSize.height,
        baseVbW,
        baseVbH,
        zoom: camZoom,
        panX: camPan.x,
        panY: camPan.y,
        originY: cameraOriginY,
        minZoom: 0.25,
        maxZoom: 8,
      }),
    [viewportSize.width, viewportSize.height, baseVbW, baseVbH, camZoom, camPan.x, camPan.y, cameraOriginY],
  );

  const camRef = useRef(camera);
  useEffect(() => {
    camRef.current = camera;
  }, [camera]);

  // پایش اندازهٔ ظرف Canvas با ResizeObserver (قطع در unmount)
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return undefined;
    const syncSize = () => {
      const rect = host.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      setViewportSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    syncSize();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(syncSize);
      ro.observe(host);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  // همگام‌سازی رنگ‌های تم CSS با بوم Canvas هنگام تغییر تم
  useEffect(() => {
    if (typeof MutationObserver !== 'function' || typeof document === 'undefined') return undefined;
    const obs = new MutationObserver(() => setCanvasTheme(resolveCanvasTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => obs.disconnect();
  }, []);

  const previewCadEntities = useMemo(() => {
    if (!dragPreview || dragPreview.type !== 'cad_grip') return cadEntities;
    return cadEntities.map((c) => (c.id === dragPreview.entityId ? dragPreview.updated : c));
  }, [cadEntities, dragPreview]);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(dragRafRef.current);
      }
    };
  }, []);

  const activePointerIdRef = useRef(null);
  const captureCanvasPointer = useCallback((pointerId) => {
    if (pointerId == null) return;
    const canvas = canvasRef.current;
    if (canvas && typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(pointerId);
        activePointerIdRef.current = pointerId;
      } catch {
        // ignore synthetic/jsdom events
      }
    }
  }, []);

  const releaseCanvasPointer = useCallback((pointerId) => {
    const pid = pointerId ?? activePointerIdRef.current;
    activePointerIdRef.current = null;
    if (pid == null) return;
    const canvas = canvasRef.current;
    if (canvas && typeof canvas.releasePointerCapture === 'function') {
      try {
        if (typeof canvas.hasPointerCapture !== 'function' || canvas.hasPointerCapture(pid)) {
          canvas.releasePointerCapture(pid);
        }
      } catch {
        // ignore if already released
      }
    }
  }, []);

  // زمان‌بند یکتای رندر Canvas با پرچم dirty داخل یک requestAnimationFrame (بدون حلقهٔ دائمی)
  const drawRafRef = useRef(null);
  const drawDirtyRef = useRef(false);
  const renderPayloadRef = useRef(null);

  const flushCanvasDraw = useCallback(() => {
    drawRafRef.current = null;
    if (!drawDirtyRef.current) return;
    drawDirtyRef.current = false;
    const canvas = canvasRef.current;
    const payload = renderPayloadRef.current;
    if (!canvas || !payload) return;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx) return; // null-safe for jsdom

    const dpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const targetW = Math.max(1, Math.round(payload.cam.viewportW * dpr));
    const targetH = Math.max(1, Math.round(payload.cam.viewportH * dpr));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    drawPlan(ctx, payload.scene, payload.cam, { dpr, theme: payload.theme });
  }, []);

  const scheduleCanvasDraw = useCallback(() => {
    drawDirtyRef.current = true;
    if (drawRafRef.current !== null) return;
    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb) => setTimeout(cb, 0);
    drawRafRef.current = raf(flushCanvasDraw);
  }, [flushCanvasDraw]);

  useEffect(() => {
    renderPayloadRef.current = {
      cam: camera,
      theme: canvasTheme,
      scene: {
        layout,
        canvas2dView,
        activeUtilityDrawTool,
        utilityDraft,
        cadEntities: isElevationView ? [] : previewCadEntities,
        selectedUnitId,
        selectedCadId: isElevationView ? null : selectedCadId,
        selectedUtilityId,
        selectedUtilityDimId,
        showUpperUnits,
        showCncSkeleton,
        cadDraftMode: isElevationView ? false : cadDraftMode,
        activeTool,
        draftState: isElevationView ? null : draftState,
        cursorSnap: (isElevationView ? Boolean(activeUtilityDrawTool) : cadDraftMode || Boolean(activeUtilityDrawTool))
          ? cursorSnap
          : null,
        orthoLocked: orthoEnabled,
        offsetDistMm,
        dragPreview,
        liveInputBuf,
        gridStepMm,
        parallaxLayers,
        studioLayers,
        utilityCollisions,
      },
    };
    scheduleCanvasDraw();
  }, [
    camera,
    canvasTheme,
    layout,
    canvas2dView,
    isElevationView,
    activeUtilityDrawTool,
    utilityDraft,
    previewCadEntities,
    selectedUnitId,
    selectedCadId,
    selectedUtilityId,
    selectedUtilityDimId,
    showUpperUnits,
    showCncSkeleton,
    cadDraftMode,
    activeTool,
    draftState,
    cursorSnap,
    orthoEnabled,
    offsetDistMm,
    dragPreview,
    liveInputBuf,
    gridStepMm,
    parallaxLayers,
    studioLayers,
    utilityCollisions,
    scheduleCanvasDraw,
  ]);

  // بازرسم یک‌باره پس از بارگذاری فونت B Nazanin
  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts?.ready?.then) {
      document.fonts.ready.then(() => {
        if (active) scheduleCanvasDraw();
      });
    }
    return () => {
      active = false;
      if (drawRafRef.current !== null) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(drawRafRef.current);
        else clearTimeout(drawRafRef.current);
        drawRafRef.current = null;
      }
    };
  }, [scheduleCanvasDraw]);

  const selectedUnit = wallUnits.find((u) => u.id === selectedUnitId) || null;
  const activeCurvedUnit =
    selectedUnit?.unitType === 'curved_island' || selectedUnit?.curvedConfig ? selectedUnit : null;

  const performUnitMove = useCallback(
    (unit, opts = {}, historyOpts) => {
      if (!unit?.id) return;
      if (typeof updateWallUnitDetails === 'function' && typeof moveWallUnit === 'function') {
        moveWallUnit(unit.id, opts, historyOpts);
        return;
      }
      if (opts.swapWithDirection) {
        moveWallUnitStep?.(unit.id, opts.swapWithDirection === 'left' ? -1 : 1, historyOpts);
      }
      if (typeof opts.deltaMm === 'number' && opts.deltaMm !== 0) {
        if (unit.category === 'island') {
          (onUpdateUnit || updateWallUnit)?.(unit.id, { planX: (unit.planX ?? 0) + opts.deltaMm }, historyOpts);
        } else {
          nudgeWallUnitGap?.(unit.id, opts.deltaMm, historyOpts);
        }
      }
      if (opts.wall) {
        if (opts.wall === 'island') {
          (onUpdateUnit || updateWallUnit)?.(unit.id, { category: 'island', wallSide: 'island' }, historyOpts);
        } else {
          (onUpdateUnit || updateWallUnit)?.(
            unit.id,
            {
              wallSide: opts.wall,
              ...(unit.category === 'island' ? { category: 'base' } : {}),
            },
            historyOpts,
          );
        }
      }
    },
    [moveWallUnit, moveWallUnitStep, nudgeWallUnitGap, onUpdateUnit, updateWallUnit, updateWallUnitDetails],
  );

  const selectedCadEntity = useMemo(
    () => (selectedCadId ? cadEntities.find((e) => e.id === selectedCadId) || null : null),
    [cadEntities, selectedCadId],
  );

  const snapTargets = useMemo(() => {
    if (isElevationView) {
      return extractWallElevationSnapTargets(
        elevWallSide,
        layout,
        roomConfig?.utilityDims || [],
        { includeUnits: parallaxLayers?.units !== false },
      );
    }
    if (cadDraftMode || activeUtilityDrawTool || dragTarget?.type === 'room_utility_grip') {
      return extractSnapTargets(
        cadEntities,
        layout,
        dragTarget?.type === 'cad_grip' ? dragTarget.entityId : null,
      );
    }
    return [];
  }, [
    isElevationView,
    elevWallSide,
    layout,
    roomConfig?.utilityDims,
    parallaxLayers?.units,
    cadDraftMode,
    activeUtilityDrawTool,
    cadEntities,
    dragTarget,
  ]);

  const clientToWorldMm = useCallback((clientX, clientY) => {
    const canvas = canvasRef.current;
    const cam = camRef.current;
    if (!canvas || !cam) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return screenToWorld(clientX - rect.left, clientY - rect.top, cam);
  }, []);

  const resolveSnappedPoint = useCallback(
    (rawPt, shiftKey = false, customAnchor = null) => {
      const anchorPt =
        customAnchor ||
        (utilityDraft?.kind === 'pipe' && utilityDraft.points?.length
          ? utilityDraft.points[utilityDraft.points.length - 1]
          : null) ||
        utilityDraft?.p1 ||
        draftState?.p1 ||
        draftState?.points?.[draftState.points.length - 1] ||
        draftState?.basePt ||
        null;
      const scale = Math.max(1e-4, camRef.current?.scale || 0.2);
      const tolMm = Math.max(1, 10 / scale);
      const isRuler = activeTool === 'dim' || activeUtilityDrawTool === 'measure';
      let snapped = findBestSnapPoint(rawPt, snapTargets, {
        osnapEnabled,
        gridSnapEnabled: isRuler ? false : gridSnapEnabled,
        gridStepMm,
        toleranceMm: tolMm,
      });

      if (anchorPt && (orthoEnabled || shiftKey)) {
        const strictHv = Boolean(activeUtilityDrawTool && PIPE_DRAW_TOOLS.has(activeUtilityDrawTool)) || dragTarget?.type === 'room_utility_grip';
        const constrained = strictHv
          ? applyOrthoConstraint(anchorPt, snapped, true, false)
          : applyOrthoConstraint(anchorPt, snapped, orthoEnabled, shiftKey);
        if (constrained.x !== snapped.x || constrained.y !== snapped.y) {
          snapped = { ...snapped, x: constrained.x, y: constrained.y, snapType: 'ortho', snapLabel: null };
        }
      }
      return snapped;
    },
    [
      activeTool,
      activeUtilityDrawTool,
      utilityDraft,
      draftState,
      dragTarget,
      snapTargets,
      osnapEnabled,
      gridSnapEnabled,
      gridStepMm,
      orthoEnabled,
    ],
  );

  const selectUtilityDrawTool = useCallback(
    (toolId) => {
      setUtilityDraft(null);
      setLiveInputBuf('');
      setDraftState(null);
      if (toolId) {
        if (cadDraftMode) setCadDraftMode(false);
        setActiveUtilityDrawTool?.(toolId);
      } else {
        setActiveUtilityDrawTool?.(null);
      }
    },
    [cadDraftMode, setCadDraftMode, setActiveUtilityDrawTool],
  );

  const finishUtilityPipe = useCallback(() => {
    if (utilityDraft?.kind !== 'pipe' || !Array.isArray(utilityDraft.points) || utilityDraft.points.length < 2) {
      setUtilityDraft(null);
      setLiveInputBuf('');
      return;
    }
    const spec = UTILITY_TOOL_SPECS[utilityDraft.tool] || UTILITY_TOOL_SPECS.gas_pipe;
    const pts = utilityDraft.points;

    if (isElevationView && elevWallSide) {
      const wallPts = pts.map((p) => {
        const ev = worldToElev(p.x, p.y);
        return {
          offsetMm: round01(Math.max(0, Math.min(elevSpan, ev.offsetMm))),
          elevationMm: round01(Math.max(0, Math.min(elevCeiling, ev.elevationMm))),
        };
      });
      const created = addRoomUtility?.({
        kind: spec.kind,
        subKind: spec.subKind,
        label: spec.label,
        wallSide: elevWallSide,
        runMode: 'drawn_path',
        points: wallPts,
        diameterMm: spec.diameterMm,
        depthFromWallMm: spec.depthFromWallMm,
        clearanceMm: spec.clearanceMm,
        hasValve: spec.hasValve,
      });
      if (created?.id) {
        setSelectedUtilityId(created.id);
        setSelectedUtilityDimId(null);
        onInspectSelection?.();
        showNotice(`${spec.label} روی دیوار ثبت شد ✓`);
      }
    } else {
      // Plan mode: detect whether pipe lies along a wall zone or inside the floor
      const zones = pts.map((p) => detectPlanWallZone(p, layout, innerY, 150));
      const validZones = zones.filter(Boolean);
      const firstSide = validZones[0]?.side || null;
      const allSameWall =
        firstSide && validZones.length === pts.length && validZones.every((z) => z.side === firstSide);

      let created = null;
      if (allSameWall) {
        const wallPts = validZones.map((z) => ({
          offsetMm: round01(z.offsetMm),
          elevationMm: spec.defaultElev,
        }));
        created = addRoomUtility?.({
          kind: spec.kind,
          subKind: spec.subKind,
          label: spec.label,
          wallSide: firstSide,
          runMode: 'drawn_path',
          points: wallPts,
          diameterMm: spec.diameterMm,
          depthFromWallMm: spec.depthFromWallMm,
          clearanceMm: spec.clearanceMm,
          hasValve: spec.hasValve,
        });
      } else {
        const floorPts = pts.map((p) => ({ planX: round01(p.x), planY: round01(p.y) }));
        created = addRoomUtility?.({
          kind: spec.kind,
          subKind: spec.subKind,
          label: spec.label,
          wallSide: 'floor',
          runMode: 'drawn_path',
          points: floorPts,
          diameterMm: spec.diameterMm,
          depthFromWallMm: spec.depthFromWallMm,
          clearanceMm: spec.clearanceMm,
          hasValve: spec.hasValve,
        });
      }
      if (created?.id) {
        setSelectedUtilityId(created.id);
        setSelectedUtilityDimId(null);
        onInspectSelection?.();
        showNotice(`${spec.label} ثبت شد ✓`);
      }
    }

    setUtilityDraft(null);
    setLiveInputBuf('');
  }, [
    utilityDraft,
    isElevationView,
    elevWallSide,
    elevSpan,
    elevCeiling,
    layout,
    innerY,
    addRoomUtility,
    onInspectSelection,
    showNotice,
  ]);

  const createQuickSpanPipe = useCallback(
    (direction) => {
      if (!isElevationView || !elevWallSide || !PIPE_DRAW_TOOLS.has(activeUtilityDrawTool)) return;
      const spec = UTILITY_TOOL_SPECS[activeUtilityDrawTool] || UTILITY_TOOL_SPECS.gas_pipe;
      const curEv = cursorSnap ? worldToElev(cursorSnap.x, cursorSnap.y) : null;
      const anchorOff =
        curEv && curEv.offsetMm >= 0 && curEv.offsetMm <= elevSpan
          ? Math.round(curEv.offsetMm)
          : Math.round(elevSpan / 2);
      const anchorElev =
        curEv && curEv.elevationMm >= 0 && curEv.elevationMm <= elevCeiling
          ? Math.round(curEv.elevationMm)
          : spec.defaultElev;

      const created = addRoomUtility?.({
        kind: spec.kind,
        subKind: spec.subKind,
        label: spec.label,
        wallSide: elevWallSide,
        runMode: direction === 'vertical' ? 'vertical_full' : 'horizontal_full',
        offsetMm: anchorOff,
        elevationMm: anchorElev,
        diameterMm: spec.diameterMm,
        depthFromWallMm: spec.depthFromWallMm,
        clearanceMm: spec.clearanceMm,
        hasValve: spec.hasValve,
      });
      if (created?.id) {
        setSelectedUtilityId(created.id);
        setSelectedUtilityDimId(null);
        setUtilityDraft(null);
        onInspectSelection?.();
        showNotice(
          direction === 'vertical'
            ? `${spec.label} سرتاسری عمودی ثبت شد ✓`
            : `${spec.label} سرتاسری افقی ثبت شد ✓`,
        );
      }
    },
    [
      isElevationView,
      elevWallSide,
      activeUtilityDrawTool,
      cursorSnap,
      elevSpan,
      elevCeiling,
      addRoomUtility,
      onInspectSelection,
      showNotice,
    ],
  );

  const commitUtilityNumericLength = useCallback(
    (rawStr) => {
      const normalized = normalizeNumericText(rawStr).trim();
      const dist = Number(normalized);
      if (!Number.isFinite(dist) || dist <= 0) return false;
      if (utilityDraft?.kind === 'pipe' && Array.isArray(utilityDraft.points) && utilityDraft.points.length >= 1) {
        const anchor = utilityDraft.points[utilityDraft.points.length - 1];
        const target = cursorSnap || { x: anchor.x + 1, y: anchor.y };
        let dx = target.x - anchor.x;
        let dy = target.y - anchor.y;
        const rawLen = Math.hypot(dx, dy);
        if (rawLen < 1e-6) {
          dx = 1;
          dy = 0;
        } else {
          dx /= rawLen;
          dy /= rawLen;
        }
        const nextPt = {
          x: round01(anchor.x + dx * dist),
          y: round01(anchor.y + dy * dist),
        };
        setUtilityDraft({ ...utilityDraft, points: [...utilityDraft.points, nextPt] });
        showNotice(`قطعه ${dist} mm اضافه شد — Enter برای اتمام`);
        return true;
      }
      return false;
    },
    [utilityDraft, cursorSnap, showNotice],
  );

  const selectCadEntityExclusive = useCallback(
    (id) => {
      setSelectedCadId(id || null);
      if (id) onSelectUnit?.(null);
    },
    [onSelectUnit],
  );

  const selectCadTool = useCallback(
    (toolId) => {
      setCadDraftMode(true);
      setActiveTool(toolId);
      setDraftState(null);
      setLiveInputBuf('');
      if (DRAW_TOOLS.has(toolId)) setLastDrawTool(toolId);
      if (toolId === 'wall') setActiveLayer('walls');
      else if (toolId === 'dim') setActiveLayer('dims');
      else if (toolId === 'circle' || toolId === 'arc') setActiveLayer('curves');
    },
    [setCadDraftMode],
  );

  const finishPolyline = useCallback(
    (closeIt = false) => {
      if (draftState?.tool === 'polyline' && Array.isArray(draftState.points) && draftState.points.length >= 2) {
        const created = addCadEntity({
          type: 'polyline',
          points: draftState.points,
          closed: closeIt && draftState.points.length >= 3,
          layer: draftState.layer || activeLayer,
        });
        selectCadEntityExclusive(created?.id || null);
        showNotice(closeIt ? 'چندخطی بسته ثبت شد ✓' : 'چندخطی ثبت شد ✓');
      }
      setDraftState(null);
      setLiveInputBuf('');
    },
    [draftState, activeLayer, addCadEntity, selectCadEntityExclusive, showNotice],
  );

  // کامیت یک نقطه در ابزار ترسیم فعال (چه از کلیک ماوس، چه از عدد خط فرمان یا تایپ مستقیم)
  const commitDraftPoint = useCallback(
    (pt) => {
      if (!pt) return;

      if (activeTool === 'line') {
        if (!draftState?.p1) {
          setDraftState({ tool: 'line', layer: activeLayer, p1: pt });
        } else {
          const created = addCadEntity({
            type: 'line',
            x1: draftState.p1.x,
            y1: draftState.p1.y,
            x2: pt.x,
            y2: pt.y,
            layer: activeLayer,
          });
          selectCadEntityExclusive(created?.id || null);
          setDraftState({ tool: 'line', layer: activeLayer, p1: pt });
        }
        return;
      }

      if (activeTool === 'wall') {
        if (!draftState?.p1) {
          setDraftState({ tool: 'wall', layer: 'walls', p1: pt });
        } else {
          const created = addCadEntity({
            type: 'wall',
            x1: draftState.p1.x,
            y1: draftState.p1.y,
            x2: pt.x,
            y2: pt.y,
            thicknessMm: WALL_THICKNESS_MM,
            layer: 'walls',
          });
          selectCadEntityExclusive(created?.id || null);
          setDraftState({ tool: 'wall', layer: 'walls', p1: pt });
        }
        return;
      }

      if (activeTool === 'dim') {
        if (!draftState?.p1) {
          setDraftState({ tool: 'dim', layer: 'dims', p1: pt });
        } else {
          const created = addCadEntity({
            type: 'dim',
            x1: draftState.p1.x,
            y1: draftState.p1.y,
            x2: pt.x,
            y2: pt.y,
            offset: 140,
            layer: 'dims',
          });
          const lenDisp = Number(Math.hypot(pt.x - draftState.p1.x, pt.y - draftState.p1.y).toFixed(1));
          selectCadEntityExclusive(created?.id || null);
          setDraftState(null);
          showNotice(`اندازه ${lenDisp}mm ثبت شد ✓`);
        }
        return;
      }

      if (activeTool === 'rect') {
        if (!draftState?.p1) {
          setDraftState({ tool: 'rect', layer: activeLayer, p1: pt });
        } else {
          const x = Math.min(draftState.p1.x, pt.x);
          const y = Math.min(draftState.p1.y, pt.y);
          const width = Math.max(1, Number(Math.abs(pt.x - draftState.p1.x).toFixed(1)));
          const height = Math.max(1, Number(Math.abs(pt.y - draftState.p1.y).toFixed(1)));
          const created = addCadEntity({
            type: 'rect',
            x,
            y,
            width,
            height,
            thicknessMm: 18,
            layer: activeLayer,
          });
          selectCadEntityExclusive(created?.id || null);
          setDraftState(null);
          showNotice(`مستطیل ${width}×${height}mm ثبت شد ✓`);
        }
        return;
      }

      if (activeTool === 'circle') {
        const circleLayer = activeLayer === 'DRILL_35' ? 'DRILL_35' : 'curves';
        if (!draftState?.p1) {
          setDraftState({ tool: 'circle', layer: circleLayer, p1: pt });
        } else {
          const rawR = Math.hypot(pt.x - draftState.p1.x, pt.y - draftState.p1.y);
          const r = Math.max(CAD_MIN_RADIUS_MM, Number(rawR.toFixed(2)));
          const layer = draftState.layer || circleLayer;
          const created = addCadEntity({
            type: 'circle',
            cx: draftState.p1.x,
            cy: draftState.p1.y,
            r,
            ...(layer === 'DRILL_35' ? { depthMm: 12.5 } : {}),
            layer,
          });
          selectCadEntityExclusive(created?.id || null);
          setDraftState(null);
          showNotice(`دایره ⌀${Number((r * 2).toFixed(1))}mm (R=${Number(r.toFixed(1))}mm) ثبت شد ✓`);
        }
        return;
      }

      if (activeTool === 'arc') {
        if (!draftState?.p1) {
          setDraftState({ tool: 'arc', layer: 'curves', p1: pt });
        } else if (!draftState?.pm) {
          setDraftState({ ...draftState, pm: pt });
        } else {
          const created = addCadEntity({
            type: 'arc',
            x1: draftState.p1.x,
            y1: draftState.p1.y,
            mx: draftState.pm.x,
            my: draftState.pm.y,
            x2: pt.x,
            y2: pt.y,
            layer: 'curves',
          });
          selectCadEntityExclusive(created?.id || null);
          setDraftState(null);
          showNotice('کمان ۳ نقطه‌ای ثبت شد ✓');
        }
        return;
      }

      if (activeTool === 'polyline') {
        const pts = draftState?.points || [];
        setDraftState({ tool: 'polyline', layer: activeLayer, points: [...pts, { x: pt.x, y: pt.y }], p1: { x: pt.x, y: pt.y } });
        return;
      }

      if (activeTool === 'move' || activeTool === 'copy') {
        const targetEnt = draftState?.targetEntityId
          ? cadEntities.find((e) => e.id === draftState.targetEntityId)
          : selectedCadEntity;
        if (!targetEnt) {
          showNotice('ابتدا یک شیء را انتخاب کنید');
          return;
        }
        if (!draftState?.basePt) {
          setDraftState({ tool: activeTool, targetEntityId: targetEnt.id, basePt: pt, p1: pt });
        } else {
          const dx = pt.x - draftState.basePt.x;
          const dy = pt.y - draftState.basePt.y;
          const moved = moveCadEntity(targetEnt, dx, dy);
          if (activeTool === 'move') {
            updateCadEntity(targetEnt.id, moved, true);
            showNotice('شیء منتقل شد ✓');
          } else {
            const copied = addCadEntity({ ...moved, id: createCadId(targetEnt.type) });
            selectCadEntityExclusive(copied?.id || null);
            showNotice('کپی با موفقیت ساخته شد ✓');
          }
          setDraftState(null);
        }
        return;
      }

      if (activeTool === 'offset') {
        const targetEnt = draftState?.targetEntityId
          ? cadEntities.find((e) => e.id === draftState.targetEntityId)
          : selectedCadEntity;
        if (!targetEnt) {
          showNotice('روی خط، دیوار یا مستطیل موردنظر کلیک کنید');
          return;
        }
        const offsetCopy = offsetCadEntity(targetEnt, offsetDistMm, pt);
        if (offsetCopy) {
          const created = addCadEntity(offsetCopy);
          selectCadEntityExclusive(created?.id || null);
          showNotice(`آفست ${offsetDistMm}mm انجام شد ✓`);
        }
        setDraftState(null);
      }
    },
    [
      activeTool,
      activeLayer,
      draftState,
      cadEntities,
      selectedCadEntity,
      offsetDistMm,
      addCadEntity,
      updateCadEntity,
      selectCadEntityExclusive,
      showNotice,
    ],
  );

  // اجرای دستورات خط فرمان اتوکد یا مقادیر عددی
  const handleExecuteCommandText = useCallback(
    (rawStr) => {
      const anchor = draftState?.p1 || draftState?.points?.[draftState.points.length - 1] || draftState?.basePt || null;
      const parsed = parseCadCommandOrValue(rawStr, {
        activeTool,
        basePt: anchor,
        cursorPt: cursorSnap || anchor || { x: 0, y: 0 },
      });
      if (!parsed) {
        showNotice(`دستور «${rawStr}» شناخته نشد`);
        return;
      }
      if (parsed.kind === 'tool') {
        selectCadTool(parsed.tool);
        showNotice(`ابزار فعال: ${parsed.tool.toUpperCase()}`);
        return;
      }
      if (parsed.kind === 'point') {
        setCadDraftMode(true);
        commitDraftPoint({ x: parsed.x, y: parsed.y });
        return;
      }
      if (parsed.kind === 'radius' && draftState?.p1) {
        commitDraftPoint({ x: draftState.p1.x + parsed.value, y: draftState.p1.y });
        return;
      }
      if (parsed.kind === 'layer') {
        setCadDraftMode(true);
        setActiveLayer(parsed.layer);
        showNotice(`لایه فعال: ${CAD_LAYERS[parsed.layer]?.label || parsed.layer}`);
        return;
      }
      if (parsed.kind === 'diameter') {
        setCadDraftMode(true);
        const center = draftState?.p1 || cursorSnap || { x: 0, y: 0 };
        const layer = parsed.value >= 30 && parsed.value <= 40 ? 'DRILL_35' : activeLayer === 'DRILL_35' ? 'DRILL_35' : 'curves';
        const created = addCadEntity({
          type: 'circle',
          cx: Math.round(center.x),
          cy: Math.round(center.y),
          r: parsed.radius,
          depthMm: parsed.value >= 30 && parsed.value <= 40 ? 12.5 : 13,
          label: parsed.value >= 30 && parsed.value <= 40 ? 'جای لولا ۳۵ میلی‌متر' : `سوراخ ⌀${parsed.value}mm`,
          layer,
        });
        selectCadEntityExclusive(created?.id || null);
        setDraftState(null);
        showNotice(`دایره ⌀${parsed.value}mm در لایه ${layer} ثبت شد ✓`);
        return;
      }
      if (parsed.kind === 'groove_spec') {
        setCadDraftMode(true);
        setActiveLayer('GROOVE');
        if (selectedCadEntity && selectedCadEntity.type === 'rect') {
          const off = parsed.offsetMm;
          const created = addCadEntity({
            type: 'line',
            x1: Math.round(selectedCadEntity.x + off),
            y1: Math.round(selectedCadEntity.y),
            x2: Math.round(selectedCadEntity.x + off),
            y2: Math.round(selectedCadEntity.y + selectedCadEntity.height),
            layer: 'GROOVE',
            depthMm: parsed.depthMm,
            grooveWidthMm: 4,
            parentEntityId: selectedCadEntity.id,
            label: `شیار CNC (فاصله ${off}mm / عمق ${parsed.depthMm}mm)`,
          });
          selectCadEntityExclusive(selectedCadEntity.id);
          if (created) {
            showNotice(`شیار CNC در فاصله ${off}mm با عمق ${parsed.depthMm}mm روی قطعه ثبت شد ✓`);
          }
        } else {
          showNotice(`لایه شیار فعال شد (آفست ${parsed.offsetMm}mm / عمق ${parsed.depthMm}mm) — خط شیار را رسم کنید`);
        }
        return;
      }
      if (parsed.kind === 'distance') {
        setOffsetDistMm(parsed.value);
        showNotice(`فاصله آفست روی ${parsed.value}mm تنظیم شد`);
        return;
      }
      if (parsed.kind === 'action') {
        switch (parsed.action) {
          case 'close_polyline':
            finishPolyline(true);
            break;
          case 'undo':
            undoStudio();
            showNotice('برگشت انجام شد (Undo)');
            break;
          case 'redo':
            redoStudio();
            showNotice('تکرار انجام شد (Redo)');
            break;
          case 'erase':
            if (selectedCadId) {
              removeCadEntities([selectedCadId]);
              setSelectedCadId(null);
              showNotice('شیء حذف شد');
            }
            break;
          case 'rotate_90':
            if (selectedCadEntity) {
              updateCadEntity(selectedCadEntity.id, rotateCadEntity90(selectedCadEntity), true);
              showNotice('چرخش ۹۰° انجام شد');
            }
            break;
          case 'toggle_osnap':
            setOsnapEnabled((v) => !v);
            break;
          case 'toggle_ortho':
            setOrthoEnabled((v) => !v);
            break;
          case 'toggle_grid':
            setGridSnapEnabled((v) => !v);
            break;
          case 'zoom_fit':
            resetCameraForView(canvas2dView);
            showNotice('بزرگ‌نمایی به کادر کل (Zoom Fit)');
            break;
          case 'convert_to_unit':
            if (selectedCadId) {
              const u = convertCadEntityToUnit(selectedCadId, 'base_standard');
              if (u) showNotice(`به یونیت ۳D «${u.title}» تبدیل شد ✓`);
            } else {
              showNotice('ابتدا یک مستطیل یا چندخطی بسته انتخاب کنید');
            }
            break;
          case 'send_to_nesting': {
            const count = sendCadEntitiesToNesting(selectedCadId ? [selectedCadId] : null);
            if (count > 0) showNotice(`${count} قطعه به برش ورق ارسال شد ✓`);
            else showNotice('قطعه مستطیلی یا چندخطی برای برش پیدا نشد');
            break;
          }
          case 'export_dxf':
            exportCadBlueprintDxf(cadEntities, wallUnits, roomConfig);
            showNotice('فایل استاندارد AutoCAD DXF دانلود شد ✓');
            break;
          case 'clear_all':
            clearCadEntities();
            setSelectedCadId(null);
            showNotice('تمام ترسیم‌های آزاد پاک شدند');
            break;
          default:
            break;
        }
      }
    },
    [
      activeTool,
      activeLayer,
      draftState,
      cursorSnap,
      selectedCadId,
      selectedCadEntity,
      cadEntities,
      wallUnits,
      roomConfig,
      selectCadTool,
      selectCadEntityExclusive,
      setCadDraftMode,
      addCadEntity,
      commitDraftPoint,
      finishPolyline,
      undoStudio,
      redoStudio,
      removeCadEntities,
      updateCadEntity,
      convertCadEntityToUnit,
      sendCadEntitiesToNesting,
      clearCadEntities,
      resetCameraForView,
      canvas2dView,
      showNotice,
    ],
  );

  // میانبرهای یکپارچهٔ اتوکد با e.code (فارسی و انگلیسی یکسان) + تایپ مستقیم عدد طول روی بوم
  useEffect(() => {
    const onKeyDown = (e) => {
      const t = e.target;
      if (
        t?.closest?.('[role="dialog"],[aria-modal="true"]') ||
        (typeof document !== 'undefined' && document.querySelector?.('[role="dialog"],[aria-modal="true"]'))
      ) {
        return;
      }
      const onControl = Boolean(
        t?.closest?.('button,a[href],summary,[role="button"],[role="tab"],[role="menuitem"]'),
      );
      if (
        onControl &&
        !draftState &&
        !utilityDraft &&
        !liveInputBuf &&
        (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter')
      ) {
        return;
      }

      const tag = t?.tagName;
      const inInput =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(t?.isContentEditable);

      // جابه‌جایی دقیق یونیت انتخاب‌شده با جهت‌نماها (دیوار چپ/راست: ↑/↓، دیوار پشت: ←/→، جزیره: هر ۴ جهت)
      if (
        !inInput &&
        !onControl &&
        !cadDraftMode &&
        !isElevationView &&
        !activeUtilityDrawTool &&
        selectedUnit &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        if (selectedUnit.category === 'island') {
          const step = e.shiftKey ? 50 : 10;
          const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
          const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
          (onUpdateUnit || updateWallUnit)?.(selectedUnit.id, {
            planX: (selectedUnit.planX ?? 0) + dx,
            planY: Math.max(450, Math.min(2100, (selectedUnit.planY ?? 1250) + dy)),
          });
          return;
        }
        const side = selectedUnit.wallSide || 'back';
        if (side === 'left' || side === 'right') {
          if (e.key === 'ArrowDown') {
            if (e.shiftKey) performUnitMove(selectedUnit, { swapWithDirection: 'right' });
            else nudgeWallUnitGap?.(selectedUnit.id, 10);
          } else if (e.key === 'ArrowUp') {
            if (e.shiftKey) performUnitMove(selectedUnit, { swapWithDirection: 'left' });
            else nudgeWallUnitGap?.(selectedUnit.id, -10);
          }
          return;
        }
        if (e.key === 'ArrowRight') {
          if (e.shiftKey) performUnitMove(selectedUnit, { swapWithDirection: 'right' });
          else nudgeWallUnitGap?.(selectedUnit.id, 10);
        } else if (e.key === 'ArrowLeft') {
          if (e.shiftKey) performUnitMove(selectedUnit, { swapWithDirection: 'left' });
          else nudgeWallUnitGap?.(selectedUnit.id, -10);
        }
        return;
      }

      if (
        !inInput &&
        ((!isElevationView && cadDraftMode && NUMERIC_INPUT_TOOLS.has(activeTool)) ||
          utilityDraft?.kind === 'pipe')
      ) {
        const nextBuf = consumeLiveNumericKey(liveInputBuf, e);
        if (nextBuf !== null) {
          e.preventDefault();
          setLiveInputBuf(nextBuf);
          return;
        }
      }

      const cmd = resolveStudioShortcut(e, {
        inInput,
        hasDraft: Boolean(draftState || utilityDraft),
        hasSelection: Boolean(
          selectedUtilityDimId || selectedUtilityId || (!isElevationView && selectedCadId),
        ),
        hasLiveBuffer: liveInputBuf.length > 0,
        lastDrawTool,
      });
      if (!cmd) return;

      e.preventDefault();

      if (cmd.type === 'clear_live_buffer') {
        setLiveInputBuf('');
        return;
      }
      if (cmd.type === 'cancel_and_select') {
        setLiveInputBuf('');
        if (utilityDraft) {
          setUtilityDraft(null);
          setDragTarget(null);
        } else if (activeUtilityDrawTool) {
          setActiveUtilityDrawTool?.(null);
          setDragTarget(null);
        } else if (draftState) {
          setDraftState(null);
          setDragTarget(null);
        } else if (!isElevationView && activeTool !== 'select') {
          setActiveTool('select');
          setDragTarget(null);
        } else {
          setSelectedUtilityId(null);
          setSelectedUtilityDimId(null);
          setSelectedCadId(null);
          onSelectUnit?.(null);
          setDragTarget(null);
        }
        return;
      }
      if (cmd.type === 'live_buffer_backspace') {
        setLiveInputBuf((b) => b.slice(0, -1));
        return;
      }
      if (cmd.type === 'commit_live_buffer') {
        const normalized = normalizeNumericText(liveInputBuf).trim();
        setLiveInputBuf('');
        if (utilityDraft?.kind === 'pipe') {
          if (normalized) commitUtilityNumericLength(normalized);
          return;
        }
        if (normalized && !isElevationView) handleExecuteCommandText(normalized);
        return;
      }
      if (cmd.type === 'finish_draft') {
        if (utilityDraft?.kind === 'pipe') {
          finishUtilityPipe();
        } else if (utilityDraft) {
          setUtilityDraft(null);
        } else if (draftState?.tool === 'polyline') {
          finishPolyline(false);
        } else {
          setDraftState(null);
        }
        return;
      }
      if (cmd.type === 'tool') {
        if (cmd.tool === 'select') {
          setUtilityDraft(null);
          setLiveInputBuf('');
          setActiveUtilityDrawTool?.(null);
          if (!isElevationView && cadDraftMode) setActiveTool('select');
          return;
        }
        if (cmd.tool === 'dim') {
          if (isElevationView || !cadDraftMode) {
            selectUtilityDrawTool('measure');
            showNotice('خط‌کش دقیق 0.1mm فعال شد (D)');
            return;
          }
          selectCadTool('dim');
          return;
        }
        // در نمای دیوار، ابزارهای CAD پلان غیرفعال‌اند تا cadEntities تغییر نکنند
        if (isElevationView) return;
        setActiveUtilityDrawTool?.(null);
        setUtilityDraft(null);
        selectCadTool(cmd.tool);
        return;
      }
      if (cmd.type === 'repeat_last_tool') {
        if (isElevationView) return;
        selectCadTool(cmd.tool || lastDrawTool || 'line');
        return;
      }
      if (cmd.type === 'action') {
        switch (cmd.action) {
          case 'undo':
            undoStudio();
            showNotice('برگشت انجام شد (Undo)');
            break;
          case 'redo':
            redoStudio();
            showNotice('تکرار انجام شد (Redo)');
            break;
          case 'toggle_osnap':
            setOsnapEnabled((v) => !v);
            break;
          case 'toggle_ortho':
            setOrthoEnabled((v) => !v);
            break;
          case 'toggle_grid':
            setGridSnapEnabled((v) => !v);
            break;
          case 'zoom_fit':
            resetCameraForView(canvas2dView);
            showNotice('بزرگ‌نمایی به کادر کل (Zoom Fit)');
            break;
          case 'delete_selected':
            if (selectedUtilityDimId) {
              removeUtilityDim?.(selectedUtilityDimId);
              setSelectedUtilityDimId(null);
              showNotice('خط‌کش اندازه حذف شد');
            } else if (selectedUtilityId) {
              removeRoomUtility?.(selectedUtilityId);
              setSelectedUtilityId(null);
              showNotice('تأسیسات حذف شد');
            } else if (!isElevationView && selectedCadId) {
              removeCadEntities([selectedCadId]);
              setSelectedCadId(null);
              showNotice('شیء حذف شد');
            }
            break;
          default:
            break;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    cadDraftMode,
    isElevationView,
    canvas2dView,
    activeUtilityDrawTool,
    utilityDraft,
    selectedUnit,
    selectedUtilityId,
    selectedUtilityDimId,
    activeTool,
    liveInputBuf,
    draftState,
    selectedCadId,
    lastDrawTool,
    selectCadTool,
    selectUtilityDrawTool,
    setActiveUtilityDrawTool,
    finishUtilityPipe,
    commitUtilityNumericLength,
    finishPolyline,
    handleExecuteCommandText,
    resetCameraForView,
    undoStudio,
    redoStudio,
    removeCadEntities,
    removeRoomUtility,
    removeUtilityDim,
    onSelectUnit,
    onUpdateUnit,
    updateWallUnit,
    performUnitMove,
    nudgeWallUnitGap,
    showNotice,
  ]);

  // زوم چرخ ماوس لنگرشده به نشانه‌گر از طریق canvas2dCamera.zoomAtScreenPoint
  const handleWheelZoom = useCallback((e) => {
    if (e.cancelable) e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const canvas = canvasRef.current;
    const cur = camRef.current;
    if (!canvas || !cur) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const next =
      rect.width > 0 && rect.height > 0
        ? zoomAtScreenPoint(cur, sx, sy, factor, 0.25, 8)
        : (() => {
            const res = computeAnchoredZoomPan({
              zoom: cur.zoom,
              pan: { x: cur.panX, y: cur.panY },
              factor,
              baseVbW: cur.baseVbW,
              baseVbH: cur.baseVbH,
              minZoom: 0.25,
              maxZoom: 8,
            });
            return { zoom: res.zoom, panX: res.pan.x, panY: res.pan.y };
          })();
    camRef.current = createCamera2D({
      viewportW: cur.viewportW,
      viewportH: cur.viewportH,
      baseVbW: cur.baseVbW,
      baseVbH: cur.baseVbH,
      zoom: next.zoom,
      panX: next.panX,
      panY: next.panY,
      originY: cur.originY,
      minZoom: 0.25,
      maxZoom: 8,
    });
    setCamZoom(next.zoom);
    setCamPan({ x: next.panX, y: next.panY });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    canvas.addEventListener('wheel', handleWheelZoom, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheelZoom);
  }, [handleWheelZoom]);

  const scheduleDragPreview = useCallback((preview) => {
    pendingDragPreviewRef.current = preview;
    dragPreviewRef.current = preview;
    if (dragRafRef.current === null) {
      const raf =
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame
          : (cb) => setTimeout(cb, 0);
      dragRafRef.current = raf(() => {
        dragRafRef.current = null;
        if (pendingDragPreviewRef.current) {
          setDragPreview(pendingDragPreviewRef.current);
        }
      });
    }
  }, []);

  const handleCanvasPointerDown = (e) => {
    // دکمه وسط ماوس، نگه داشتن Alt، یا ابزار Pan (دستک) برای جابه‌جایی بوم
    if (e.button === 1 || e.altKey || (cadDraftMode && activeTool === 'pan' && e.button === 0)) {
      e.preventDefault();
      captureCanvasPointer(e.pointerId);
      setPanDrag({
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCam: camRef.current,
      });
      return;
    }

    if (e.button !== 0) return;

    const cam = camRef.current;
    const worldPt = clientToWorldMm(e.clientX, e.clientY);
    const hitTolMm = Math.max(12, 10 / Math.max(1e-4, cam.scale));
    const gripTolMm = Math.max(14, 12 / Math.max(1e-4, cam.scale));

    // ۱. ابزارهای مستقیم ترسیم تأسیسات و خط‌کش ۰.۱ میلی‌متری (در نمای دیوار و پلان)
    if (activeUtilityDrawTool) {
      const snapped = resolveSnappedPoint(worldPt, e.shiftKey);
      setLiveInputBuf('');

      if (activeUtilityDrawTool === 'chain_measure') {
        addChainRulerPoint?.({ x: round01(snapped.x), y: round01(snapped.y) });
        showNotice('نقطه خط‌کش زنجیره‌ای ثبت شد ✓');
        return;
      }

      if (activeUtilityDrawTool === 'negative_volume') {
        const created = addNegativeVolume?.({
          label: 'حجم منفی برش',
          shape: 'rect',
          planX: Math.round(snapped.x),
          planY: Math.round(snapped.y),
          widthMm: 240,
          depthMm: 240,
          heightMm: 720,
          elevationMm: 0,
        });
        setActiveUtilityDrawTool?.(null);
        if (created) showNotice('حجم منفی روی پلان قرار گرفت ✓');
        return;
      }

      if (activeUtilityDrawTool === 'measure') {
        if (!utilityDraft?.p1) {
          setUtilityDraft({ kind: 'measure', p1: snapped });
        } else {
          const dist = Math.hypot(snapped.x - utilityDraft.p1.x, snapped.y - utilityDraft.p1.y);
          if (dist >= 0.1) {
            const dimId = addUtilityDim?.({
              view: canvas2dView,
              x1: round01(utilityDraft.p1.x),
              y1: round01(utilityDraft.p1.y),
              x2: round01(snapped.x),
              y2: round01(snapped.y),
              offset: isElevationView ? 140 : 120,
            });
            if (dimId) setSelectedUtilityDimId(dimId);
            showNotice(`اندازه ${Number(dist.toFixed(1))}mm ثبت شد ✓`);
          }
          setUtilityDraft(null);
        }
        return;
      }

      if (PIPE_DRAW_TOOLS.has(activeUtilityDrawTool)) {
        const spec = UTILITY_TOOL_SPECS[activeUtilityDrawTool] || UTILITY_TOOL_SPECS.gas_pipe;
        const prevPts =
          utilityDraft?.kind === 'pipe' && utilityDraft.tool === activeUtilityDrawTool
            ? utilityDraft.points || []
            : [];
        const nextPt = isElevationView
          ? (() => {
              const ev = worldToElev(snapped.x, snapped.y);
              return elevToWorld(
                round01(Math.max(0, Math.min(elevSpan, ev.offsetMm))),
                round01(Math.max(0, Math.min(elevCeiling, ev.elevationMm))),
              );
            })()
          : { x: round01(snapped.x), y: round01(snapped.y) };
        setUtilityDraft({
          kind: 'pipe',
          tool: activeUtilityDrawTool,
          diameterMm: spec.diameterMm,
          points: [...prevPts, nextPt],
        });
        return;
      }

      if (BOX_DRAW_TOOLS.has(activeUtilityDrawTool)) {
        captureCanvasPointer(e.pointerId);
        setUtilityDraft({
          kind: 'box',
          tool: activeUtilityDrawTool,
          p1: snapped,
        });
        setDragTarget({
          type: 'utility_box_draw',
          tool: activeUtilityDrawTool,
          p1: snapped,
        });
        return;
      }
    }

    // ۲. ابزارهای ویرایش CAD (فقط در نمای پلان، هرگز در نمای دیوار)
    if (!isElevationView && cadDraftMode && (activeTool === 'move' || activeTool === 'copy' || activeTool === 'offset')) {
      const snapped = resolveSnappedPoint(worldPt, e.shiftKey);
      if (!draftState?.targetEntityId) {
        const hitEnt = hitTestCadEntities(worldPt, previewCadEntities, hitTolMm);
        if (hitEnt) {
          selectCadEntityExclusive(hitEnt.id);
          setDraftState({ tool: activeTool, targetEntityId: hitEnt.id });
          showNotice(
            activeTool === 'offset'
              ? `سمت آفست (${offsetDistMm}mm) را کلیک کنید`
              : 'نقطه مبنا (Base Point) را کلیک کنید',
          );
          return;
        }
        if (selectedCadEntity) {
          commitDraftPoint(snapped);
        }
        return;
      }
      commitDraftPoint(snapped);
      return;
    }

    // ۳. ابزارهای ترسیم فعال CAD (فقط در نمای پلان)
    if (!isElevationView && cadDraftMode && activeTool !== 'select') {
      const snapped = resolveSnappedPoint(worldPt, e.shiftKey);
      setLiveInputBuf('');
      commitDraftPoint(snapped);
      return;
    }

    // ۴. دستگیره‌های اشیاء CAD (فقط در نمای پلان)
    if (!isElevationView && cadDraftMode && selectedCadEntity) {
      const grips = getEntityGrips(selectedCadEntity);
      const gripIdx = hitTestCadGrips(worldPt, selectedCadEntity, grips, gripTolMm);
      if (gripIdx >= 0) {
        captureCanvasPointer(e.pointerId);
        dragMovedRef.current = false;
        onInspectSelection?.();
        setDragTarget({ type: 'cad_grip', entityId: selectedCadEntity.id, gripIdx });
        return;
      }
    }

    // ۴ب. دستگیره‌ها و اعداد ۴ وجه یونیت انتخاب‌شده (درگ برای تغییر ابعاد، کلیک روی عدد برای تایپ مستقیم mm)
    if (!isElevationView && !cadDraftMode && selectedUnitId) {
      const selPlaced =
        (layout.floorPlacements || []).find((u) => u.id === selectedUnitId) ||
        (layout.wallPlacements || []).find((u) => u.id === selectedUnitId) ||
        (layout.islandPlacements || []).find((u) => u.id === selectedUnitId);
      if (selPlaced && !isUnitLayerLocked(selPlaced, studioLayers)) {
        const handles = getUnitFourFaceHandles(selPlaced, layout);
        const rectHost = canvasHostRef.current?.getBoundingClientRect();
        const clickSx = rectHost ? e.clientX - rectHost.left : 0;
        const clickSy = rectHost ? e.clientY - rectHost.top : 0;
        for (const h of handles) {
          const sp = worldToScreen(h.wx, h.wy, cam);
          const dxOff = h.face === 'left' ? -24 : h.face === 'right' ? 24 : 0;
          const dyOff = h.face === 'top' ? -18 : h.face === 'front' ? 18 : 0;
          if (Math.abs(clickSx - (sp.x + dxOff)) <= 24 && Math.abs(clickSy - (sp.y + dyOff)) <= 12) {
            setInlineFaceEdit({
              unitId: selPlaced.id,
              face: h.face,
              value: h.valueMm,
              titleFa: h.titleFa,
              sx: sp.x + dxOff,
              sy: sp.y + dyOff,
            });
            return;
          }
          if (Math.hypot(clickSx - sp.x, clickSy - sp.y) <= 10) {
            captureCanvasPointer(e.pointerId);
            dragMovedRef.current = false;
            setInlineFaceEdit(null);
            setDragTarget({
              type: 'unit_face_grip',
              unitId: selPlaced.id,
              face: h.face,
              startX: worldPt.x,
              startY: worldPt.y,
              origWidth: Number(selPlaced.width) || 600,
              origDepth: Number(selPlaced.depth) || 560,
              origHeight: Number(selPlaced.height) || 850,
              origGap: Number(selPlaced.gapBeforeMm) || 0,
            });
            return;
          }
        }
      }
    }

    // ۵. دستگیره‌های تأسیسات انتخاب‌شده (نمای دیوار و پلان)
    if ((isElevationView || !cadDraftMode) && selectedUtilityId && parallaxLayers?.utilities !== false && !isLayerLocked(studioLayers, 'utilities')) {
      const selUt = (layout?.room?.utilities || []).find((u) => u.id === selectedUtilityId);
      if (selUt) {
        const grips = getUtilityGrips(selUt, layout, canvas2dView);
        let bestGrip = null;
        let bestDist = Infinity;
        for (const g of grips) {
          const d = Math.hypot(worldPt.x - g.x, worldPt.y - g.y);
          if (d <= gripTolMm && d < bestDist) {
            bestDist = d;
            bestGrip = g;
          }
        }
        if (bestGrip) {
          const origPos = roomUtilityScenePos(selUt, layout);
          captureCanvasPointer(e.pointerId);
          dragMovedRef.current = false;
          setSelectedUtilityDimId(null);
          setDragTarget({
            type: 'room_utility_grip',
            utilityId: selUt.id,
            grip: bestGrip,
            origUt: selUt,
            origPos,
            isElevation: isElevationView,
          });
          return;
        }
      }
    }

    // ۶. انتخاب و درگ بدنه تأسیسات اتاق (هم در نمای دیوار و هم در پلان ۲D)
    if ((isElevationView || !cadDraftMode) && parallaxLayers?.utilities !== false && !isLayerLocked(studioLayers, 'utilities')) {
      const utilities = layout?.room?.utilities || [];
      for (let i = utilities.length - 1; i >= 0; i--) {
        const ut = utilities[i];
        if (isElevationView && (ut.wallSide || 'back') !== elevWallSide) continue;
        const pos = roomUtilityScenePos(ut, layout);
        if (!pos) continue;
        const isBox = BOX_UTILITY_KINDS.has(ut.kind);
        let hitUtil = false;

        if (isElevationView) {
          const utilTol = Math.max(24, (pos.diameterMm || 30) / 2 + 12, 12 / Math.max(1e-4, cam.scale));
          if (isBox && pos.elevRect) {
            const ev = worldToElev(worldPt.x, worldPt.y);
            hitUtil =
              ev.offsetMm >= pos.elevRect.leftMm - 10 &&
              ev.offsetMm <= pos.elevRect.rightMm + 10 &&
              ev.elevationMm >= pos.elevRect.bottomMm - 10 &&
              ev.elevationMm <= pos.elevRect.topMm + 10;
          } else {
            const pts =
              pos.runMode === 'drawn_path' && pos.pathPoints.length > 0
                ? pos.pathPoints
                : pos.runMode === 'vertical_full'
                  ? [
                      { offsetMm: pos.offsetMm, elevationMm: 0 },
                      { offsetMm: pos.offsetMm, elevationMm: elevCeiling },
                    ]
                  : pos.runMode === 'vertical_segment'
                    ? [
                        { offsetMm: pos.offsetMm, elevationMm: pos.bottomMm },
                        { offsetMm: pos.offsetMm, elevationMm: pos.topMm },
                      ]
                    : pos.runMode === 'horizontal_full'
                      ? [
                          { offsetMm: 0, elevationMm: pos.elevationMm },
                          { offsetMm: elevSpan, elevationMm: pos.elevationMm },
                        ]
                      : pos.runMode === 'horizontal_segment'
                        ? [
                            { offsetMm: pos.startOffsetMm, elevationMm: pos.elevationMm },
                            { offsetMm: pos.endOffsetMm, elevationMm: pos.elevationMm },
                          ]
                        : [
                            { offsetMm: pos.offsetMm, elevationMm: pos.bottomMm },
                            { offsetMm: pos.offsetMm, elevationMm: pos.topMm },
                          ];
            if (pts.length === 1) {
              const p = elevToWorld(pts[0].offsetMm, pts[0].elevationMm);
              hitUtil = Math.hypot(worldPt.x - p.x, worldPt.y - p.y) <= utilTol;
            } else {
              for (let s = 0; s < pts.length - 1; s++) {
                const pa = elevToWorld(pts[s].offsetMm, pts[s].elevationMm);
                const pb = elevToWorld(pts[s + 1].offsetMm, pts[s + 1].elevationMm);
                if (distPtToSeg(worldPt.x, worldPt.y, pa.x, pa.y, pb.x, pb.y) <= utilTol) {
                  hitUtil = true;
                  break;
                }
              }
            }
          }
        } else {
          const utilTol = Math.max(35, (pos.diameterMm || 40) / 2 + 20, 14 / Math.max(1e-4, cam.scale));
          if (isBox && pos.planRect) {
            const pr = pos.planRect;
            hitUtil =
              worldPt.x >= pr.x - 14 &&
              worldPt.x <= pr.x + pr.width + 14 &&
              worldPt.y >= pr.y - 14 &&
              worldPt.y <= pr.y + pr.height + 14;
          } else if (pos.runMode === 'drawn_path' && pos.pathPoints.length >= 2) {
            if (pos.side === 'floor') {
              for (let s = 0; s < pos.pathPoints.length - 1; s++) {
                const a = pos.pathPoints[s];
                const b = pos.pathPoints[s + 1];
                if (distPtToSeg(worldPt.x, worldPt.y, a.planX, a.planY, b.planX, b.planY) <= utilTol) {
                  hitUtil = true;
                  break;
                }
              }
            } else {
              const backHalf = layout.backSpanMm / 2;
              const depthMid = Math.max(12, pos.depthFromWallMm / 2);
              const toPlanPt = (off) =>
                pos.side === 'back'
                  ? { x: -backHalf + off, y: innerY + depthMid }
                  : pos.side === 'left'
                    ? { x: -backHalf + depthMid, y: innerY + off }
                    : { x: backHalf - depthMid, y: innerY + off };
              for (let s = 0; s < pos.pathPoints.length - 1; s++) {
                const a = toPlanPt(pos.pathPoints[s].offsetMm);
                const b = toPlanPt(pos.pathPoints[s + 1].offsetMm);
                if (distPtToSeg(worldPt.x, worldPt.y, a.x, a.y, b.x, b.y) <= utilTol) {
                  hitUtil = true;
                  break;
                }
              }
            }
          } else {
            const distToCenter = Math.hypot(worldPt.x - pos.planX, worldPt.y - pos.planY);
            hitUtil = distToCenter <= utilTol;
            if (!hitUtil && (pos.runMode === 'horizontal_full' || pos.runMode === 'horizontal_segment') && pos.side !== 'floor') {
              const backHalf = layout.backSpanMm / 2;
              const depthMid = Math.max(12, pos.depthFromWallMm / 2);
              if (pos.side === 'back') {
                const xMin = -backHalf + pos.startOffsetMm;
                const xMax = -backHalf + pos.endOffsetMm;
                const cx = Math.max(xMin, Math.min(xMax, worldPt.x));
                hitUtil = Math.hypot(worldPt.x - cx, worldPt.y - (innerY + depthMid)) <= utilTol;
              } else {
                const wallX = pos.side === 'left' ? -backHalf + depthMid : backHalf - depthMid;
                const yMin = innerY + pos.startOffsetMm;
                const yMax = innerY + pos.endOffsetMm;
                const cy = Math.max(yMin, Math.min(yMax, worldPt.y));
                hitUtil = Math.hypot(worldPt.x - wallX, worldPt.y - cy) <= utilTol;
              }
            }
          }
        }

        if (hitUtil) {
          captureCanvasPointer(e.pointerId);
          dragMovedRef.current = false;
          setSelectedUtilityId(ut.id);
          setSelectedUtilityDimId(null);
          onSelectUnit?.(null);
          setSelectedCadId(null);
          onInspectSelection?.();
          setDragTarget({
            type: 'room_utility',
            utilityId: ut.id,
            side: pos.side,
            runMode: pos.runMode,
            isBox,
            isElevation: isElevationView,
            startX: worldPt.x,
            startY: worldPt.y,
            origUt: ut,
            origPos: pos,
            origOffsetMm: pos.offsetMm,
            origEndOffsetMm: ut.endOffsetMm,
            origPlanX: pos.planX,
            origPlanY: pos.planY,
          });
          return;
        }
      }
    }

    // ۷. انتخاب خط‌کش‌های پین‌شده (utilityDims) برای حذف با Del
    const viewDims = (layout?.room?.utilityDims || []).filter((d) => d && d.view === canvas2dView);
    for (let i = viewDims.length - 1; i >= 0; i--) {
      const dim = viewDims[i];
      const dx = dim.x2 - dim.x1;
      const dy = dim.y2 - dim.y1;
      const len = Math.hypot(dx, dy);
      const nx = len >= 0.1 ? -dy / len : 0;
      const ny = len >= 0.1 ? dx / len : -1;
      const off = Number.isFinite(Number(dim.offset)) ? Number(dim.offset) : 140;
      const d = distPtToSeg(
        worldPt.x,
        worldPt.y,
        dim.x1 + nx * off,
        dim.y1 + ny * off,
        dim.x2 + nx * off,
        dim.y2 + ny * off,
      );
      if (d <= hitTolMm * 1.4) {
        setSelectedUtilityDimId(dim.id);
        setSelectedUtilityId(null);
        setSelectedCadId(null);
        onSelectUnit?.(null);
        return;
      }
    }

    // در نمای دیوار، اشیاء پلان (جزیره، CAD و یونیت‌های پلان) دست‌نخورده می‌مانند
    if (isElevationView) {
      setSelectedUtilityId(null);
      setSelectedUtilityDimId(null);
      return;
    }

    // بررسی دستگیره‌های جزیرهٔ آزاد (Freeform)
    if (parallaxLayers?.units !== false) {
      for (const isl of layout.islandPlacements || []) {
        if ((isl.unitType === 'curved_island' || isl.curvedConfig) && isl.curvedConfig?.shapeType === 'freeform') {
          const cx = isl.planX ?? isl.centerMm ?? 0;
          const cy = isl.planY ?? 1250;
          const pts = isl.curvedConfig?.freeformPoints || DEFAULT_FREEFORM_POINTS;
          for (let idx = 0; idx < pts.length; idx++) {
            if (Math.hypot(worldPt.x - (cx + pts[idx].x), worldPt.y - (cy + pts[idx].y)) <= gripTolMm) {
              captureCanvasPointer(e.pointerId);
              dragMovedRef.current = false;
              setSelectedUtilityId(null);
              setSelectedUtilityDimId(null);
              onSelectUnit?.(isl.id);
              setSelectedCadId(null);
              setDragTarget({ type: 'vertex', unitId: isl.id, idx });
              return;
            }
          }
        }
      }
    }

    // بررسی اشیاء CAD (با احترام به قفل لایه ترسیمات آزاد)
    const hitCad = !isLayerLocked(studioLayers, 'freeDrafting')
      ? hitTestCadEntities(worldPt, previewCadEntities, hitTolMm)
      : null;
    if (hitCad) {
      onInspectSelection?.();
      setCadDraftMode(true);
      setSelectedUtilityId(null);
      setSelectedUtilityDimId(null);
      selectCadEntityExclusive(hitCad.id);
      return;
    }

    // بررسی ستون آزاد روی کف (قابل درگ آزادانه در پلان ۲D)
    if (!isLayerLocked(studioLayers, 'wallsColumns')) {
      const floorCols = (layout?.room?.columns || []).filter((c) => c.wallSide === 'floor' && c.rect);
      for (const col of floorCols) {
        const r = col.rect;
        if (worldPt.x >= r.x && worldPt.x <= r.x + r.width && worldPt.y >= r.y && worldPt.y <= r.y + r.height) {
          captureCanvasPointer(e.pointerId);
          dragMovedRef.current = false;
          setDragTarget({
            type: 'floor_column',
            columnId: col.id,
            startX: worldPt.x,
            startY: worldPt.y,
            origX: Number(col.planX) || 0,
            origY: Number(col.planY) || 1200,
          });
          return;
        }
      }
    }

    // بررسی یونیت‌های آشپزخانه با SSOT `hitTestLayoutUnits` (با رعایت دید و قفل لایه‌بندی)
    if (parallaxLayers?.units !== false) {
      const hitUnit = hitTestLayoutUnits(worldPt, layout, wallUnits, {
        includeIsland: true,
        includeWall: showUpperUnits,
        includeFloor: true,
      });
      if (hitUnit?.unit && isUnitLayerVisible(hitUnit.unit, studioLayers, parallaxLayers) && !isUnitLayerLocked(hitUnit.unit, studioLayers)) {
        const u = hitUnit.unit;
        captureCanvasPointer(e.pointerId);
        dragMovedRef.current = false;
        setSelectedUtilityId(null);
        setSelectedUtilityDimId(null);
        onSelectUnit?.(u.id);
        setSelectedCadId(null);
        if (hitUnit.kind === 'island') {
          setDragTarget({
            type: 'island',
            unitId: u.id,
            startX: worldPt.x,
            startY: worldPt.y,
            origX: u.planX ?? u.centerMm ?? 0,
            origY: u.planY ?? 1250,
          });
        } else {
          setDragTarget({
            type: 'wall_unit',
            unitId: u.id,
            wallSide: hitUnit.wallSide || u.wallSide || 'back',
            startX: worldPt.x,
            startY: worldPt.y,
            unitWidth: u.widthMm || u.width || 600,
          });
        }
        return;
      }
    }

    // کلیک در فضای خالی
    setSelectedUtilityId(null);
    setSelectedUtilityDimId(null);
    onSelectUnit?.(null);
    setSelectedCadId(null);
  };

  const handleCanvasPointerMove = (e) => {
    if (panDrag) {
      const dxPx = e.clientX - panDrag.startClientX;
      const dyPx = e.clientY - panDrag.startClientY;
      const nextPan = panByScreenDelta(panDrag.startCam, dxPx, dyPx);
      setCamPan({ x: Math.round(nextPan.panX), y: Math.round(nextPan.panY) });
      return;
    }

    const raw = clientToWorldMm(e.clientX, e.clientY);
    if (cadDraftMode || activeUtilityDrawTool || dragTarget?.type === 'room_utility_grip') {
      const gripAnchor =
        dragTarget?.type === 'room_utility_grip' &&
        (dragTarget.grip.kind === 'path_pt' || dragTarget.grip.kind === 'floor_pt') &&
        Array.isArray(dragTarget.origPos?.pathPoints) &&
        dragTarget.origPos.pathPoints.length >= 2
          ? (() => {
              const pts = dragTarget.origPos.pathPoints;
              const nIdx = dragTarget.grip.idx > 0 ? dragTarget.grip.idx - 1 : 1;
              const np = pts[nIdx];
              if (!np) return null;
              return dragTarget.grip.kind === 'floor_pt'
                ? { x: np.planX, y: np.planY }
                : elevToWorld(np.offsetMm, np.elevationMm);
            })()
          : null;
      setCursorSnap(resolveSnappedPoint(raw, e.shiftKey, gripAnchor));
    }

    if (!dragTarget) return;

    if (dragTarget.type === 'utility_box_draw') {
      const snapped = resolveSnappedPoint(raw, e.shiftKey);
      setCursorSnap(snapped);
      return;
    }

    if (dragTarget.type === 'cad_grip') {
      const ent = cadEntities.find((c) => c.id === dragTarget.entityId);
      if (!ent) return;
      dragMovedRef.current = true;
      const snappedGrip = resolveSnappedPoint(raw, e.shiftKey);
      const updated = applyGripDrag(ent, dragTarget.gripIdx, snappedGrip);
      scheduleDragPreview({ type: 'cad_grip', entityId: ent.id, updated });
      return;
    }

    if (dragTarget.type === 'room_utility_grip') {
      const { grip, origUt, origPos } = dragTarget;
      const side = origPos.side;
      const span = side === 'floor' ? 0 : wallSpanForSide(side, layout);
      const ceiling = elevCeiling;
      const gripAnchor =
        (grip.kind === 'path_pt' || grip.kind === 'floor_pt') &&
        Array.isArray(origPos.pathPoints) &&
        origPos.pathPoints.length >= 2
          ? (() => {
              const nIdx = grip.idx > 0 ? grip.idx - 1 : 1;
              const np = origPos.pathPoints[nIdx];
              if (!np) return null;
              return grip.kind === 'floor_pt'
                ? { x: np.planX, y: np.planY }
                : elevToWorld(np.offsetMm, np.elevationMm);
            })()
          : null;
      const snapped = resolveSnappedPoint(raw, e.shiftKey, gripAnchor);
      dragMovedRef.current = true;
      let patch = null;

      if (grip.kind === 'path_pt' && Array.isArray(origPos.pathPoints)) {
        const ev = worldToElev(snapped.x, snapped.y);
        const nextPts = origPos.pathPoints.map((p, idx) =>
          idx === grip.idx
            ? {
                offsetMm: round01(Math.max(0, Math.min(span, ev.offsetMm))),
                elevationMm: round01(Math.max(0, Math.min(ceiling, ev.elevationMm))),
              }
            : p,
        );
        patch = { points: nextPts };
      } else if (grip.kind === 'floor_pt' && Array.isArray(origPos.pathPoints)) {
        const nextPts = origPos.pathPoints.map((p, idx) =>
          idx === grip.idx ? { planX: round01(snapped.x), planY: round01(snapped.y) } : p,
        );
        patch = { points: nextPts };
      } else if (grip.kind === 'wall_path_pt' && Array.isArray(origPos.pathPoints)) {
        const backHalf = layout.backSpanMm / 2;
        const off =
          side === 'back'
            ? Math.max(0, Math.min(span, snapped.x + backHalf))
            : Math.max(0, Math.min(span, snapped.y - innerY));
        const nextPts = origPos.pathPoints.map((p, idx) =>
          idx === grip.idx ? { ...p, offsetMm: round01(off) } : p,
        );
        patch = { points: nextPts };
      } else if (grip.kind === 'v_start' || grip.kind === 'v_end') {
        const ev = worldToElev(snapped.x, snapped.y);
        const clampedElev = Math.round(Math.max(0, Math.min(ceiling, ev.elevationMm)));
        const other = grip.kind === 'v_start' ? origPos.topMm : origPos.bottomMm;
        const lo = Math.min(clampedElev, other);
        const hi = Math.max(clampedElev, other);
        patch = { startElevationMm: lo, endElevationMm: hi, elevationMm: lo, heightMm: Math.max(10, hi - lo) };
      } else if (grip.kind === 'h_start' || grip.kind === 'h_end') {
        const backHalf = layout.backSpanMm / 2;
        const rawOff = dragTarget.isElevation
          ? worldToElev(snapped.x, snapped.y).offsetMm
          : side === 'back'
            ? snapped.x + backHalf
            : snapped.y - innerY;
        const clampedOff = Math.round(Math.max(0, Math.min(span, rawOff)));
        const other = grip.kind === 'h_start' ? origPos.endOffsetMm : origPos.startOffsetMm;
        patch = { offsetMm: Math.min(clampedOff, other), endOffsetMm: Math.max(clampedOff, other) };
      } else if (grip.kind.startsWith('box_') && origPos.elevRect) {
        const er = origPos.elevRect;
        const ev = worldToElev(snapped.x, snapped.y);
        const cx = Math.max(0, Math.min(span, ev.offsetMm));
        const cy = Math.max(0, Math.min(ceiling, ev.elevationMm));
        let left = er.leftMm;
        let right = er.rightMm;
        let bottom = er.bottomMm;
        let top = er.topMm;
        if (grip.kind === 'box_bl' || grip.kind === 'box_tl') left = Math.min(right - 20, cx);
        if (grip.kind === 'box_br' || grip.kind === 'box_tr') right = Math.max(left + 20, cx);
        if (grip.kind === 'box_bl' || grip.kind === 'box_br') bottom = Math.min(top - 20, cy);
        if (grip.kind === 'box_tl' || grip.kind === 'box_tr') top = Math.max(bottom + 20, cy);
        const widthMm = Math.max(20, Math.round(right - left));
        const heightMm = Math.max(20, Math.round(top - bottom));
        patch = {
          offsetMm: Math.round((left + right) / 2),
          elevationMm: Math.round(bottom),
          widthMm,
          heightMm,
        };
      } else if (grip.kind === 'plan_box_start' || grip.kind === 'plan_box_end') {
        const backHalf = layout.backSpanMm / 2;
        const rawOff = side === 'back' ? snapped.x + backHalf : snapped.y - innerY;
        const cOff = Math.max(0, Math.min(span, rawOff));
        const left = grip.kind === 'plan_box_start' ? Math.min(origPos.endOffsetMm - 20, cOff) : origPos.startOffsetMm;
        const right = grip.kind === 'plan_box_end' ? Math.max(origPos.startOffsetMm + 20, cOff) : origPos.endOffsetMm;
        patch = {
          offsetMm: Math.round((left + right) / 2),
          widthMm: Math.max(20, Math.round(right - left)),
        };
      } else if (grip.kind === 'plan_box_depth') {
        const backHalf = layout.backSpanMm / 2;
        const rawDepth =
          side === 'back'
            ? snapped.y - innerY
            : side === 'left'
              ? snapped.x - -backHalf
              : backHalf - snapped.x;
        patch = { depthFromWallMm: Math.max(15, Math.min(1200, Math.round(rawDepth))) };
      }

      if (patch && origUt) {
        scheduleDragPreview({
          type: 'room_utility_grip',
          utilityId: dragTarget.utilityId,
          patch,
        });
      }
      return;
    }

    if (dragTarget.type === 'room_utility') {
      const { side, runMode, origPos, origUt, isElevation } = dragTarget;
      if (isElevation && side !== 'floor') {
        const dx = raw.x - dragTarget.startX;
        const dElev = -(raw.y - dragTarget.startY);
        if (!dragMovedRef.current && Math.hypot(dx, dElev) < 1) return;
        dragMovedRef.current = true;
        const span = wallSpanForSide(side, layout);
        const ceiling = elevCeiling;
        let patch = {};

        if (runMode === 'drawn_path' && Array.isArray(origPos.pathPoints) && origPos.pathPoints.length > 0) {
          let minO = Infinity;
          let maxO = -Infinity;
          let minE = Infinity;
          let maxE = -Infinity;
          for (const p of origPos.pathPoints) {
            minO = Math.min(minO, p.offsetMm);
            maxO = Math.max(maxO, p.offsetMm);
            minE = Math.min(minE, p.elevationMm);
            maxE = Math.max(maxE, p.elevationMm);
          }
          const clampedDx = Math.max(-minO, Math.min(span - maxO, dx));
          const clampedDe = Math.max(-minE, Math.min(ceiling - maxE, dElev));
          patch = {
            points: origPos.pathPoints.map((p) => ({
              offsetMm: round01(p.offsetMm + clampedDx),
              elevationMm: round01(p.elevationMm + clampedDe),
            })),
          };
        } else if (runMode === 'vertical_full') {
          patch = { offsetMm: Math.max(0, Math.min(span, Math.round(origPos.offsetMm + dx))) };
        } else if (runMode === 'horizontal_full') {
          patch = { elevationMm: Math.max(0, Math.min(ceiling, Math.round(origPos.elevationMm + dElev))) };
        } else if (runMode === 'vertical_segment') {
          const nextOff = Math.max(0, Math.min(span, Math.round(origPos.offsetMm + dx)));
          const segH = origPos.topMm - origPos.bottomMm;
          const nextBot = Math.max(0, Math.min(ceiling - segH, Math.round(origPos.bottomMm + dElev)));
          patch = {
            offsetMm: nextOff,
            startElevationMm: nextBot,
            endElevationMm: Math.round(nextBot + segH),
            elevationMm: nextBot,
          };
        } else if (runMode === 'horizontal_segment') {
          const segW = origPos.endOffsetMm - origPos.startOffsetMm;
          const nextStart = Math.max(0, Math.min(span - segW, Math.round(origPos.startOffsetMm + dx)));
          const nextElev = Math.max(0, Math.min(ceiling, Math.round(origPos.elevationMm + dElev)));
          patch = {
            offsetMm: nextStart,
            endOffsetMm: Math.round(nextStart + segW),
            elevationMm: nextElev,
          };
        } else {
          // Box utility or point utility
          const halfW = dragTarget.isBox ? origPos.widthMm / 2 : 0;
          const nextOff = Math.max(halfW, Math.min(span - halfW, Math.round(origPos.offsetMm + dx)));
          const maxBot = Math.max(0, ceiling - origPos.heightMm);
          const nextElev = Math.max(0, Math.min(maxBot, Math.round(origPos.bottomMm + dElev)));
          patch = { offsetMm: nextOff, elevationMm: nextElev };
        }

        scheduleDragPreview({
          type: 'room_utility',
          utilityId: dragTarget.utilityId,
          patch,
        });
        return;
      }

      if (side === 'floor') {
        const dx = raw.x - dragTarget.startX;
        const dy = raw.y - dragTarget.startY;
        if (!dragMovedRef.current && Math.hypot(dx, dy) < 1) return;
        dragMovedRef.current = true;
        if (runMode === 'drawn_path' && Array.isArray(origPos?.pathPoints) && origPos.pathPoints.length > 0) {
          scheduleDragPreview({
            type: 'room_utility',
            utilityId: dragTarget.utilityId,
            patch: {
              points: origPos.pathPoints.map((p) => ({
                planX: round01(p.planX + dx),
                planY: round01(p.planY + dy),
              })),
            },
          });
        } else {
          scheduleDragPreview({
            type: 'room_utility',
            utilityId: dragTarget.utilityId,
            patch: {
              planX: Math.round(dragTarget.origPlanX + dx),
              planY: Math.round(dragTarget.origPlanY + dy),
            },
          });
        }
      } else {
        const delta = side === 'back' ? raw.x - dragTarget.startX : raw.y - dragTarget.startY;
        if (!dragMovedRef.current && Math.abs(delta) < 1) return;
        dragMovedRef.current = true;
        const span = wallSpanForSide(side, layout);
        if (runMode === 'drawn_path' && Array.isArray(origPos?.pathPoints) && origPos.pathPoints.length > 0) {
          let minO = Infinity;
          let maxO = -Infinity;
          for (const p of origPos.pathPoints) {
            minO = Math.min(minO, p.offsetMm);
            maxO = Math.max(maxO, p.offsetMm);
          }
          const clampedDelta = Math.max(-minO, Math.min(span - maxO, delta));
          scheduleDragPreview({
            type: 'room_utility',
            utilityId: dragTarget.utilityId,
            patch: {
              points: origPos.pathPoints.map((p) => ({
                ...p,
                offsetMm: round01(p.offsetMm + clampedDelta),
              })),
            },
          });
        } else {
          const nextOffset = Math.max(0, Math.min(span, Math.round(dragTarget.origOffsetMm + delta)));
          const actualDelta = nextOffset - dragTarget.origOffsetMm;
          const patch = { offsetMm: nextOffset };
          if (
            runMode === 'horizontal_segment' &&
            origUt?.endOffsetMm !== undefined &&
            origUt?.endOffsetMm !== null &&
            Number.isFinite(Number(origUt.endOffsetMm))
          ) {
            patch.endOffsetMm = Math.max(0, Math.min(span, Math.round(Number(origUt.endOffsetMm) + actualDelta)));
          }
          scheduleDragPreview({
            type: 'room_utility',
            utilityId: dragTarget.utilityId,
            patch,
          });
        }
      }
      return;
    }

    const pt = { x: Math.round(raw.x / 10) * 10, y: Math.round(raw.y / 10) * 10 };

    if (dragTarget.type === 'vertex') {
      const unit = wallUnits.find((u) => u.id === dragTarget.unitId);
      if (!unit) return;
      dragMovedRef.current = true;
      const centerX = unit.planX ?? 0;
      const centerY = unit.planY ?? 1250;
      const basePts = unit.curvedConfig?.freeformPoints || DEFAULT_FREEFORM_POINTS;
      const nextPts = basePts.map((p, idx) =>
        idx === dragTarget.idx
          ? { ...p, x: Math.round(pt.x - centerX), y: Math.round(pt.y - centerY) }
          : p,
      );
      scheduleDragPreview({
        type: 'vertex',
        unitId: unit.id,
        curvedConfig: { ...unit.curvedConfig, freeformPoints: nextPts },
      });
    } else if (dragTarget.type === 'island') {
      const snapStep = gridSnapEnabled ? gridStepMm : 1;
      const dx = raw.x - dragTarget.startX;
      const dy = raw.y - dragTarget.startY;
      if (!dragMovedRef.current && Math.hypot(dx, dy) < 3) return;
      dragMovedRef.current = true;
      scheduleDragPreview({
        type: 'island',
        unitId: dragTarget.unitId,
        planX: Math.round((dragTarget.origX + dx) / snapStep) * snapStep,
        planY: Math.max(450, Math.min(2100, Math.round((dragTarget.origY + dy) / snapStep) * snapStep)),
      });
    } else if (dragTarget.type === 'unit_face_grip') {
      const dx = Math.round((raw.x - dragTarget.startX) / 10) * 10;
      const dy = Math.round((raw.y - dragTarget.startY) / 10) * 10;
      if (!dragMovedRef.current && Math.hypot(dx, dy) < 5) return;
      dragMovedRef.current = true;
      scheduleDragPreview({
        type: 'unit_face_grip',
        unitId: dragTarget.unitId,
        face: dragTarget.face,
        dx,
        dy,
        origWidth: dragTarget.origWidth,
        origDepth: dragTarget.origDepth,
        origHeight: dragTarget.origHeight,
        origGap: dragTarget.origGap,
      });
    } else if (dragTarget.type === 'floor_column') {
      const dx = Math.round((raw.x - dragTarget.startX) / 10) * 10;
      const dy = Math.round((raw.y - dragTarget.startY) / 10) * 10;
      if (!dragMovedRef.current && Math.hypot(dx, dy) < 5) return;
      dragMovedRef.current = true;
      scheduleDragPreview({
        type: 'floor_column',
        columnId: dragTarget.columnId,
        planX: Math.round(dragTarget.origX + dx),
        planY: Math.round(dragTarget.origY + dy),
      });
    } else if (dragTarget.type === 'wall_unit') {
      const deltaAxis =
        dragTarget.wallSide === 'left' || dragTarget.wallSide === 'right'
          ? raw.y - dragTarget.startY
          : raw.x - dragTarget.startX;
      const deltaMm = Math.round(deltaAxis / 10) * 10;
      if (!dragMovedRef.current && Math.abs(deltaMm) < 10) return;
      dragMovedRef.current = true;
      scheduleDragPreview({
        type: 'wall_unit',
        unitId: dragTarget.unitId,
        unitWidth: dragTarget.unitWidth,
        deltaMm,
      });
    }
  };

  const handleCanvasPointerUp = (e) => {
    releaseCanvasPointer(e?.pointerId);
    if (dragRafRef.current !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(dragRafRef.current);
      } else {
        clearTimeout(dragRafRef.current);
      }
      dragRafRef.current = null;
    }

    const activeBoxDraw = dragTarget?.type === 'utility_box_draw' ? dragTarget : null;
    const finalPreview = pendingDragPreviewRef.current || dragPreviewRef.current;
    pendingDragPreviewRef.current = null;
    dragPreviewRef.current = null;
    dragMovedRef.current = false;
    setDragPreview(null);
    setPanDrag(null);
    setDragTarget(null);

    if (activeBoxDraw) {
      setUtilityDraft(null);
      if (e?.type === 'pointercancel') return;
      const spec = UTILITY_TOOL_SPECS[activeBoxDraw.tool] || UTILITY_TOOL_SPECS.package;
      const endPt = resolveSnappedPoint(clientToWorldMm(e.clientX, e.clientY), e.shiftKey);
      const p1 = activeBoxDraw.p1;
      const dragW = Math.abs(endPt.x - p1.x);
      const dragH = Math.abs(endPt.y - p1.y);
      const isDragged = Math.hypot(dragW, dragH) >= 15;

      let created = null;
      if (isElevationView && elevWallSide) {
        const ev1 = worldToElev(p1.x, p1.y);
        const ev2 = worldToElev(endPt.x, endPt.y);
        const widthMm = isDragged ? Math.max(30, Math.round(Math.abs(ev2.offsetMm - ev1.offsetMm))) : spec.widthMm;
        const heightMm = isDragged ? Math.max(30, Math.round(Math.abs(ev2.elevationMm - ev1.elevationMm))) : spec.heightMm;
        const centerOff = isDragged ? (ev1.offsetMm + ev2.offsetMm) / 2 : ev1.offsetMm;
        const bottomElev = isDragged ? Math.min(ev1.elevationMm, ev2.elevationMm) : ev1.elevationMm - heightMm / 2;
        created = addRoomUtility?.({
          kind: spec.kind,
          ...(spec.subKind ? { subKind: spec.subKind } : {}),
          label: spec.label,
          wallSide: elevWallSide,
          offsetMm: Math.round(Math.max(widthMm / 2, Math.min(elevSpan - widthMm / 2, centerOff))),
          elevationMm: Math.round(Math.max(0, Math.min(elevCeiling - heightMm, bottomElev))),
          widthMm,
          heightMm,
          depthFromWallMm: spec.depthFromWallMm,
          clearanceMm: spec.clearanceMm,
        });
      } else {
        const midPt = isDragged ? { x: (p1.x + endPt.x) / 2, y: (p1.y + endPt.y) / 2 } : p1;
        const zone = detectPlanWallZone(midPt, layout, innerY, 450);
        const side = zone?.side || 'back';
        const span = wallSpanForSide(side, layout);
        const widthMm = isDragged
          ? Math.max(30, Math.round(side === 'back' ? dragW : dragH))
          : spec.widthMm;
        const depthFromWallMm = isDragged
          ? Math.max(20, Math.round(side === 'back' ? dragH : dragW))
          : spec.depthFromWallMm;
        const offsetMm = zone
          ? Math.round(Math.max(widthMm / 2, Math.min(span - widthMm / 2, zone.offsetMm)))
          : Math.round(Math.max(widthMm / 2, Math.min(span - widthMm / 2, midPt.x + maxSpan / 2)));
        created = addRoomUtility?.({
          kind: spec.kind,
          ...(spec.subKind ? { subKind: spec.subKind } : {}),
          label: spec.label,
          wallSide: side,
          offsetMm,
          elevationMm: spec.defaultElev,
          widthMm,
          heightMm: spec.heightMm,
          depthFromWallMm,
          clearanceMm: spec.clearanceMm,
        });
      }

      if (created?.id) {
        setSelectedUtilityId(created.id);
        setSelectedUtilityDimId(null);
        setActiveUtilityDrawTool?.(null);
        onInspectSelection?.();
        showNotice(`${spec.label} (${created.widthMm}×${created.heightMm}mm) ثبت شد ✓`);
      }
      return;
    }

    if (e?.type === 'pointercancel' || !finalPreview) return;

    if (finalPreview.type === 'room_utility' || finalPreview.type === 'room_utility_grip') {
      recordStudioSnapshot?.();
      updateRoomUtility?.(finalPreview.utilityId, finalPreview.patch, { recordHistory: false });
    } else if (finalPreview.type === 'cad_grip') {
      recordStudioSnapshot?.();
      updateCadEntity(finalPreview.entityId, finalPreview.updated, false);
    } else if (finalPreview.type === 'vertex') {
      recordStudioSnapshot?.();
      (onUpdateUnit || updateWallUnit)?.(
        finalPreview.unitId,
        { curvedConfig: finalPreview.curvedConfig },
        { recordHistory: false },
      );
    } else if (finalPreview.type === 'island') {
      recordStudioSnapshot?.();
      (onUpdateUnit || updateWallUnit)?.(
        finalPreview.unitId,
        {
          planX: finalPreview.planX,
          planY: finalPreview.planY,
        },
        { recordHistory: false },
      );
    } else if (finalPreview.type === 'unit_face_grip') {
      recordStudioSnapshot?.();
      if (finalPreview.face === 'right') {
        updateWallUnitDetails?.(finalPreview.unitId, { width: Math.max(150, finalPreview.origWidth + finalPreview.dx) }, { recordHistory: false });
      } else if (finalPreview.face === 'left') {
        const nextGap = Math.max(0, finalPreview.origGap + finalPreview.dx);
        updateWallUnit?.(finalPreview.unitId, { gapBeforeMm: nextGap }, { recordHistory: false });
      } else if (finalPreview.face === 'front') {
        updateWallUnitDetails?.(finalPreview.unitId, { depth: Math.max(150, finalPreview.origDepth + finalPreview.dy) }, { recordHistory: false });
      } else if (finalPreview.face === 'top') {
        updateWallUnitDetails?.(finalPreview.unitId, { height: Math.max(200, finalPreview.origHeight - finalPreview.dy) }, { recordHistory: false });
      }
    } else if (finalPreview.type === 'floor_column') {
      recordStudioSnapshot?.();
      updateRoomColumn?.(finalPreview.columnId, { planX: finalPreview.planX, planY: finalPreview.planY }, { recordHistory: false });
    } else if (finalPreview.type === 'wall_unit') {
      const targetUnit = wallUnits.find((u) => u.id === finalPreview.unitId);
      const absDelta = Math.abs(finalPreview.deltaMm || 0);
      if (targetUnit && absDelta >= 10) {
        recordStudioSnapshot?.();
        const swapThreshold = Math.max(240, (finalPreview.unitWidth || 600) * 0.55);
        if (absDelta >= swapThreshold) {
          performUnitMove(
            targetUnit,
            { swapWithDirection: finalPreview.deltaMm > 0 ? 'right' : 'left' },
            { recordHistory: false },
          );
        } else {
          performUnitMove(targetUnit, { deltaMm: finalPreview.deltaMm }, { recordHistory: false });
        }
      }
    }
  };

  const addFreeformPoint = () => {
    if (!activeCurvedUnit) return;
    const pts = activeCurvedUnit.curvedConfig?.freeformPoints || DEFAULT_FREEFORM_POINTS;
    const last = pts[pts.length - 1];
    const first = pts[0];
    const mid = { x: Math.round((last.x + first.x) / 2), y: Math.round((last.y + first.y) / 2 + 120) };
    onUpdateUnit?.(activeCurvedUnit.id, {
      curvedConfig: {
        ...activeCurvedUnit.curvedConfig,
        shapeType: 'freeform',
        freeformPoints: [...pts, mid],
      },
    });
  };

  const resetFreeformPoints = () => {
    if (!activeCurvedUnit) return;
    onUpdateUnit?.(activeCurvedUnit.id, {
      curvedConfig: {
        ...activeCurvedUnit.curvedConfig,
        shapeType: 'freeform',
        freeformPoints: DEFAULT_FREEFORM_POINTS,
      },
    });
  };

  const handleDrawSkewWall = () => {
    if (!skewResult || typeof addSkewWallFromTriangle !== 'function') return;
    const res = addSkewWallFromTriangle({
      aMm: skewA,
      bMm: skewB,
      diagMm: skewDiag,
      originX: -maxSpan / 2,
      originY: innerY,
      thicknessMm: WALL_THICKNESS_MM,
    });
    if (res?.entity) {
      setCadDraftMode(true);
      selectCadEntityExclusive(res.entity.id);
      showNotice(`دیوار قناس با زاویه ${res.angleDeg.toFixed(1)}° ثبت شد ✓`);
    } else {
      showNotice('ابعاد مثلث قناسی نامعتبر است');
    }
  };

  const convertibleCount = cadEntities.filter((e) => e.type === 'rect' || e.type === 'polyline' || e.type === 'circle').length;

  return (
    <div style={studioWrapper} dir="rtl">
      {inspectorHost && createPortal(
        <div className="studio-plan-options">
          {cadDraftMode && activeTool === 'offset' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--t-text-soft)' }}>
              <span>آفست:</span>
              <NumericInput
                allowDecimal
                min={0.01}
                value={offsetDistMm}
                onChange={setOffsetDistMm}
                style={{ width: 58, padding: '3px 6px', borderRadius: 5, border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-deep)', color: 'var(--t-text)', fontSize: 11 }}
                dir="ltr"
              />
              <span>mm</span>
            </label>
          )}

          {cadDraftMode && convertibleCount > 0 && (
            <button
              type="button"
              onClick={() => sendCadEntitiesToNesting(null)}
              style={{ ...toggleBtn, borderColor: '#16a34a', color: '#16a34a' }}
              title="ارسال تمام پنل‌ها و اشکال ترسیم‌شده به بهینه‌ساز چیدمان برش"
            >
              <Scissors size={13} />
              <span>ارسال {convertibleCount} قطعه به برش</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowUpperUnits((v) => !v)}
            style={{
              ...toggleBtn,
              borderColor: showUpperUnits ? 'var(--t-accent)' : 'var(--t-border)',
              color: showUpperUnits ? 'var(--t-accent)' : 'var(--t-text-mute)',
            }}
          >
            <Layers size={13} />
            <span>هوایی</span>
          </button>

          {remainingBackWallMm >= 50 && (
            <button
              type="button"
              onClick={() => fillRemainingWallGap(remainingBackWallMm, 'back')}
              style={{
                ...toggleBtn,
                borderColor: 'var(--t-success)',
                color: 'var(--t-success)',
              }}
              title="پر کردن فضای خالی دیوار پشت با فیلر یا یونیت مناسب"
            >
              <span>پر کردن {Math.round(remainingBackWallMm)} mm +</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSkewOpen((v) => !v)}
            aria-expanded={skewOpen}
            style={{
              ...toggleBtn,
              borderColor: skewOpen ? 'var(--t-accent)' : 'var(--t-border)',
              color: skewOpen ? 'var(--t-accent)' : 'var(--t-text-soft)',
            }}
          >
            <span>قناسی (مثلث سه‌نقطه)</span>
          </button>

          {skewOpen && (
            <div style={skewCardStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                <label style={skewFieldLbl}>
                  <span>ضلع ۱ (mm)</span>
                  <NumericInput
                    min={50}
                    max={20000}
                    value={skewA}
                    onChange={setSkewA}
                    style={skewInputStyle}
                  />
                </label>
                <label style={skewFieldLbl}>
                  <span>ضلع ۲ (mm)</span>
                  <NumericInput
                    min={50}
                    max={20000}
                    value={skewB}
                    onChange={setSkewB}
                    style={skewInputStyle}
                  />
                </label>
                <label style={skewFieldLbl}>
                  <span>قطر/وتر (mm)</span>
                  <NumericInput
                    min={50}
                    max={30000}
                    value={skewDiag}
                    onChange={setSkewDiag}
                    style={skewInputStyle}
                  />
                </label>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 6 }}>
                <span style={{ fontSize: 11, color: skewResult ? 'var(--t-text-soft)' : '#ef4444', fontVariantNumeric: 'tabular-nums' }}>
                  {skewResult
                    ? `زاویه: ${skewResult.angleDeg.toFixed(1)}° | قناسی: ${skewResult.skewDeg > 0 ? '+' : ''}${skewResult.skewDeg.toFixed(1)}°`
                    : 'ابعاد مثلث نامعتبر است'}
                </span>
                <button
                  type="button"
                  disabled={!skewResult}
                  onClick={handleDrawSkewWall}
                  style={{
                    ...toggleBtn,
                    background: skewResult ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                    borderColor: skewResult ? 'var(--t-accent)' : 'var(--t-border)',
                    color: skewResult ? '#fff' : 'var(--t-text-mute)',
                    opacity: skewResult ? 1 : 0.5,
                  }}
                >
                  رسم دیوار قناس
                </button>
              </div>
            </div>
          )}

          {activeCurvedUnit && (
            <>
              <select
                value={activeCurvedUnit.curvedConfig?.shapeType || 'capsule'}
                onChange={(e) =>
                  onUpdateUnit?.(activeCurvedUnit.id, {
                    curvedConfig: { ...activeCurvedUnit.curvedConfig, shapeType: e.target.value },
                  })
                }
                style={shapeSelect}
              >
                {CURVED_SHAPES.map((s) => (
                  <option key={s.id} value={s.id}>
                    جزیره: {s.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowCncSkeleton((v) => !v)}
                style={{
                  ...toggleBtn,
                  borderColor: showCncSkeleton ? 'var(--t-accent)' : 'var(--t-border)',
                  color: showCncSkeleton ? 'var(--t-accent)' : 'var(--t-text-mute)',
                }}
              >
                <Grid size={13} />
                <span>اسکلت</span>
              </button>

              {activeCurvedUnit.curvedConfig?.shapeType === 'freeform' && (
                <>
                  <button type="button" onClick={addFreeformPoint} style={toggleBtn}>
                    <Plus size={12} />
                    <span>نقطه</span>
                  </button>
                  <button type="button" onClick={resetFreeformPoints} style={toggleBtn}>
                    <Trash2 size={12} />
                    <span>ریست</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => downloadCurvedIslandDxf(activeCurvedUnit.curvedConfig)}
                style={dxfBtn}
              >
                <Download size={13} />
                <span>DXF قوس</span>
              </button>
            </>
          )}
        </div>,
        inspectorHost,
      )}

      {/* نوار نمای بوم ۲D (پلان / نمای دیوارها) + ابزارهای رسم مستقیم تأسیسات و خط‌کش */}
      <div className="studio-canvas-bars" dir="rtl">
      <div className="studio-canvas-topbar" style={canvasTopBarStyle} dir="rtl">
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          {[
            { id: 'plan', label: 'پلان از بالا', Icon: MapIcon, enabled: true },
            { id: 'elev_back', label: 'نمای دیوار پشت', Icon: ArrowUp, enabled: true },
            { id: 'elev_left', label: 'نمای دیوار چپ', Icon: ArrowLeft, enabled: Boolean(layout.wallGeometry?.left) },
            { id: 'elev_right', label: 'نمای دیوار راست', Icon: ArrowRight, enabled: Boolean(layout.wallGeometry?.right) },
          ].map((v) => {
            const active = canvas2dView === v.id;
            const ViewIcon = v.Icon;
            return (
              <button
                key={v.id}
                type="button"
                className="studio-canvas-view-btn"
                disabled={!v.enabled}
                aria-pressed={active}
                title={v.label}
                data-tooltip={v.label}
                onClick={() => setCanvas2dView?.(v.id)}
                style={{
                  ...viewPillBtn,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  background: active ? 'var(--t-accent)' : 'var(--t-bg-deep)',
                  borderColor: active ? 'var(--t-accent)' : 'var(--t-border)',
                  color: active ? '#fff' : 'var(--t-text-soft)',
                  opacity: v.enabled ? 1 : 0.38,
                  cursor: v.enabled ? 'pointer' : 'not-allowed',
                }}
              >
                <ViewIcon size={12} />
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>

        {(isElevationView || Boolean(activeUtilityDrawTool)) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setOsnapEnabled((v) => !v)}
              style={{
                ...miniHudBtn,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                borderColor: osnapEnabled ? '#10b981' : 'var(--t-border)',
                color: osnapEnabled ? '#10b981' : 'var(--t-text-mute)',
              }}
              title="قفل نقطه‌چسبان (F3)"
              data-tooltip="قفل نقطه‌چسبان OSNAP (F3)"
            >
              <Crosshair size={12} />
              <span>OSNAP</span>
            </button>
            <button
              type="button"
              onClick={() => setOrthoEnabled((v) => !v)}
              style={{
                ...miniHudBtn,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                borderColor: orthoEnabled ? 'var(--t-accent)' : 'var(--t-border)',
                color: orthoEnabled ? 'var(--t-accent)' : 'var(--t-text-mute)',
              }}
              title="قفل عمود/افق ۹۰ درجه (F8 یا Shift)"
              data-tooltip="قفل عمود و افق ORTHO (F8)"
            >
              <Compass size={12} />
              <span>ORTHO</span>
            </button>
            <button
              type="button"
              onClick={cycleGridStep}
              style={{
                ...miniHudBtn,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontVariantNumeric: 'tabular-nums',
              }}
              title="گام شبکه (۱ → ۱۰ → ۵۰ میلی‌متر)"
              data-tooltip={`گام شبکه (${gridStepMm}mm)`}
            >
              <Grid size={12} />
              <span>گام: {gridStepMm}mm</span>
            </button>
          </div>
        )}
      </div>

      {(parallaxStage === 'utilities' || isElevationView || Boolean(activeUtilityDrawTool)) && (
        <div style={utilityDrawStripStyle} dir="rtl">
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            {UTILITY_DRAW_TOOLBAR_ITEMS.map((item) => {
              const active = activeUtilityDrawTool === item.id;
              return (
                <button
                  key={item.id || 'select'}
                  type="button"
                  aria-pressed={active}
                  title={item.label}
                  data-tooltip={item.label}
                  onClick={() => selectUtilityDrawTool(item.id)}
                  style={{
                    ...utilToolBtn,
                    background: active ? item.color : 'var(--t-bg-deep)',
                    borderColor: active ? item.color : 'var(--t-border)',
                    color: active ? (item.id === 'gas_pipe' ? '#0f172a' : '#fff') : 'var(--t-text-soft)',
                  }}
                >
                  {item.id === null ? (
                    <MousePointer2 size={12} />
                  ) : item.id === 'measure' ? (
                    <Ruler size={12} />
                  ) : (
                    <i
                      aria-hidden="true"
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: '50%',
                        background: active ? '#fff' : item.color,
                        display: 'inline-block',
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {isElevationView && PIPE_DRAW_TOOLS.has(activeUtilityDrawTool) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => createQuickSpanPipe('vertical')}
                style={{ ...miniHudBtn, borderColor: 'var(--t-accent)', color: 'var(--t-accent)' }}
              >
                سرتاسری عمودی (کف تا سقف)
              </button>
              <button
                type="button"
                onClick={() => createQuickSpanPipe('horizontal')}
                style={{ ...miniHudBtn, borderColor: 'var(--t-accent)', color: 'var(--t-accent)' }}
              >
                سرتاسری افقی (کل دیوار)
              </button>
            </div>
          )}

          {utilityDraft?.kind === 'pipe' && (utilityDraft.points?.length || 0) >= 2 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                onClick={finishUtilityPipe}
                style={{ ...miniHudBtn, background: '#16a34a', borderColor: '#16a34a', color: '#fff' }}
              >
                ثبت مسیر (Enter) ✓
              </button>
              <button
                type="button"
                onClick={() => {
                  setUtilityDraft(null);
                  setLiveInputBuf('');
                }}
                style={{ ...miniHudBtn, borderColor: '#ef4444', color: '#ef4444' }}
              >
                لغو (Esc)
              </button>
            </div>
          )}

          {cmdFeedback && !cadDraftMode && (
            <span role="status" style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-accent)', marginRight: 'auto' }}>
              {cmdFeedback}
            </span>
          )}
        </div>
      )}
      </div>

      {/* بدنه وسط: ریل ابزار اتوکد (در صورت فعال بودن در پلان) + بوم Canvas ۲D */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        {cadDraftMode && !isElevationView && (
          <CadToolRail
            activeTool={activeTool}
            onSelectTool={selectCadTool}
            canUndo={studioHistoryPast.length > 0}
            canRedo={studioHistoryFuture.length > 0}
            onUndo={undoStudio}
            onRedo={redoStudio}
            hasSelection={Boolean(selectedCadId)}
            onDeleteSelected={() => {
              if (selectedCadId) {
                removeCadEntities([selectedCadId]);
                setSelectedCadId(null);
              }
            }}
            onRotateSelected={() => {
              if (selectedCadEntity) {
                updateCadEntity(selectedCadEntity.id, rotateCadEntity90(selectedCadEntity), true);
              }
            }}
            onExportDxf={() => exportCadBlueprintDxf(cadEntities, wallUnits, roomConfig)}
          />
        )}

        <div ref={canvasHostRef} style={canvasShell}>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={isElevationView ? 'بوم نمای روبه‌روی دیوار و رسم تأسیسات' : 'بوم پلان دوبعدی و ترسیم اتوکد'}
            style={{
              width: '100%',
              height: '100%',
              display: 'block',
              userSelect: 'none',
              touchAction: 'none',
              cursor: panDrag
                ? 'grabbing'
                : activeUtilityDrawTool
                  ? 'crosshair'
                  : cadDraftMode && !isElevationView && activeTool === 'pan'
                    ? 'grab'
                    : cadDraftMode && !isElevationView && activeTool !== 'select'
                      ? 'crosshair'
                      : dragTarget
                        ? 'grabbing'
                        : 'default',
            }}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onDoubleClick={(e) => {
              if (utilityDraft?.kind === 'pipe') {
                e.stopPropagation();
                finishUtilityPipe();
                return;
              }
              if (draftState?.tool === 'polyline') {
                e.stopPropagation();
                finishPolyline(false);
                return;
              }
              if (!activeUtilityDrawTool && (!cadDraftMode || activeTool === 'select')) {
                const worldPt = clientToWorldMm(e.clientX, e.clientY);
                const hit = isElevationView
                  ? hitTestElevationUnits(worldPt, layout, wallUnits, elevWallSide, showUpperUnits)
                  : hitTestLayoutUnits(worldPt, layout, wallUnits, {
                      includeIsland: true,
                      includeWall: showUpperUnits,
                      includeFloor: true,
                    });
                if (hit?.unit && isUnitLayerVisible(hit.unit, studioLayers, parallaxLayers)) {
                  e.stopPropagation();
                  onSelectUnit?.(hit.unit.id);
                  onOpenUnitPopup?.(hit.unit.id);
                }
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setLiveInputBuf('');
              setInlineFaceEdit(null);
              if (utilityDraft) {
                if (utilityDraft.kind === 'pipe' && (utilityDraft.points?.length || 0) >= 2) {
                  finishUtilityPipe();
                } else {
                  setUtilityDraft(null);
                }
                return;
              }
              if (activeUtilityDrawTool) {
                setActiveUtilityDrawTool?.(null);
                return;
              }
              if (cadDraftMode && !isElevationView && (draftState || activeTool !== 'select')) {
                if (draftState) {
                  if (draftState.tool === 'polyline') finishPolyline(false);
                  else setDraftState(null);
                } else {
                  setActiveTool('select');
                }
                return;
              }

              if (typeof onOpenContextMenu === 'function') {
                const worldPt = clientToWorldMm(e.clientX, e.clientY);
                if (isElevationView) {
                  const hitElevU = hitTestElevationUnits(worldPt, layout, wallUnits, elevWallSide, showUpperUnits);
                  if (hitElevU?.unit && isUnitLayerVisible(hitElevU.unit, studioLayers, parallaxLayers)) {
                    onSelectUnit?.(hitElevU.unit.id);
                    onOpenContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      targetType: 'unit',
                      targetId: hitElevU.unit.id,
                      data: hitElevU.unit,
                    });
                    return;
                  }
                } else {
                  const hitU = hitTestLayoutUnits(worldPt, layout, wallUnits, {
                    includeIsland: true,
                    includeWall: showUpperUnits,
                    includeFloor: true,
                  });
                  if (hitU?.unit && isUnitLayerVisible(hitU.unit, studioLayers, parallaxLayers)) {
                    onSelectUnit?.(hitU.unit.id);
                    onOpenContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      targetType: 'unit',
                      targetId: hitU.unit.id,
                      data: hitU.unit,
                    });
                    return;
                  }
                  const hitCol = (layout?.room?.columns || []).find(
                    (c) => c.rect && worldPt.x >= c.rect.x && worldPt.x <= c.rect.x + c.rect.width && worldPt.y >= c.rect.y && worldPt.y <= c.rect.y + c.rect.height,
                  );
                  if (hitCol) {
                    onOpenContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      targetType: 'column',
                      targetId: hitCol.id,
                      data: hitCol,
                    });
                    return;
                  }
                  const hitNv = (layout?.room?.negativeVolumes || []).find((nv) => {
                    const hw = (nv.widthMm || 200) / 2;
                    const hd = (nv.depthMm || 200) / 2;
                    return Math.abs(worldPt.x - (nv.planX || 0)) <= hw && Math.abs(worldPt.y - (nv.planY || 0)) <= hd;
                  });
                  if (hitNv) {
                    onOpenContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      targetType: 'negative_volume',
                      targetId: hitNv.id,
                      data: hitNv,
                    });
                    return;
                  }
                  const hitUt = (layout?.room?.utilities || []).find((ut) => {
                    const p = roomUtilityScenePos(ut, layout);
                    return p?.planRect && worldPt.x >= p.planRect.x - 25 && worldPt.x <= p.planRect.x + p.planRect.width + 25 && worldPt.y >= p.planRect.y - 25 && worldPt.y <= p.planRect.y + p.planRect.height + 25;
                  });
                  if (hitUt) {
                    setSelectedUtilityId(hitUt.id);
                    onOpenContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      targetType: 'utility',
                      targetId: hitUt.id,
                      data: hitUt,
                    });
                    return;
                  }
                }
                onOpenContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  targetType: isElevationView ? 'wall' : 'canvas',
                  targetId: isElevationView ? elevWallSide : null,
                  data: { worldPt, wallSide: isElevationView ? elevWallSide : 'back' },
                });
              }
            }}
          />
          {inlineFaceEdit && (
            <div
              dir="rtl"
              style={{
                position: 'absolute',
                left: Math.max(12, inlineFaceEdit.sx - 64),
                top: Math.max(12, inlineFaceEdit.sy - 20),
                zIndex: 40,
                background: 'var(--t-bg-panel)',
                border: '1.5px solid var(--t-accent)',
                borderRadius: 10,
                padding: '6px 8px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 8px 24px rgba(0,0,0,0.28)',
              }}
              onPointerDown={(ev) => ev.stopPropagation()}
            >
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text-soft)' }}>
                {inlineFaceEdit.titleFa}:
              </span>
              <NumericInput
                value={inlineFaceEdit.value}
                min={0}
                max={4000}
                step={10}
                autoFocus
                style={{ width: 68, padding: '2px 6px', fontSize: 12 }}
                onChange={(val) => {
                  setInlineFaceEdit((prev) => (prev ? { ...prev, value: val } : null));
                }}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') {
                    adjustUnitFace?.(inlineFaceEdit.unitId, inlineFaceEdit.face, inlineFaceEdit.value, 'set');
                    setInlineFaceEdit(null);
                  } else if (ev.key === 'Escape') {
                    setInlineFaceEdit(null);
                  }
                }}
              />
              <button
                type="button"
                className="studio-btn-primary"
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={() => {
                  adjustUnitFace?.(inlineFaceEdit.unitId, inlineFaceEdit.face, inlineFaceEdit.value, 'set');
                  setInlineFaceEdit(null);
                }}
              >
                ثبت
              </button>
              <button
                type="button"
                className="studio-btn-ghost"
                style={{ padding: '2px 6px', fontSize: 11 }}
                onClick={() => setInlineFaceEdit(null)}
              >
                ✕
              </button>
            </div>
          )}
        </div>
      </div>

      {/* نوار مشخصات شیء اتوکد انتخاب‌شده + پل تبدیل به یونیت ۳D / برش */}
      {inspectorHost && cadDraftMode && !isElevationView && selectedCadEntity && createPortal(
        <CadSelectedEntityBar
          entity={selectedCadEntity}
          cadEntities={cadEntities}
          onUpdate={(patch, rec = true) => updateCadEntity(selectedCadEntity.id, patch, rec)}
          onConvertToUnit={(id, kind) => {
            const unit = convertCadEntityToUnit(id, kind);
            if (unit) showNotice(`یونیت ۳D «${unit.title}» ساخته شد ✓`);
          }}
          onSendToNesting={(ids) => {
            const cnt = sendCadEntitiesToNesting(ids);
            if (cnt > 0) showNotice(`${cnt} قطعه به برش ورق ارسال شد ✓`);
          }}
          onDelete={(ids) => {
            removeCadEntities(ids);
            setSelectedCadId(null);
          }}
        />,
        inspectorHost,
      )}

      {/* خط فرمان اتوکد در پایین بوم */}
      {(!cadDraftMode || isElevationView) && (
        <div className="studio-plan-footer" dir="rtl">
          <span>
            {isElevationView
              ? canvas2dView === 'elev_left'
                ? 'نمای دیوار چپ'
                : canvas2dView === 'elev_right'
                  ? 'نمای دیوار راست'
                  : 'نمای دیوار پشت'
              : PARALLAX_STAGE_LABELS[parallaxStage] || 'پلان آشپزخانه'}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              title="خط‌کش دقیق زیر ۵۰ میلی‌متر (D)"
              onClick={() => selectUtilityDrawTool('measure')}
            >
              <Ruler size={12} /> خط‌کش (D)
            </button>
            <button
              type="button"
              title="بازگشت به کادر کامل (F)"
              onClick={() => resetCameraForView(canvas2dView)}
            >
              <Maximize2 size={13} /> {Math.round(camZoom * 100)}%
            </button>
          </div>
          <bdi>mm</bdi>
        </div>
      )}
      {cadDraftMode && !isElevationView && (
        <CadCommandDock
          activeTool={activeTool}
          activeLayer={activeLayer}
          onSelectLayer={(lyr) => {
            setActiveLayer(lyr);
            showNotice(`لایه فعال: ${CAD_LAYERS[lyr]?.label || lyr}`);
          }}
          cursorSnap={cursorSnap}
          cmdFeedback={cmdFeedback}
          liveInputBuf={liveInputBuf}
          osnapEnabled={osnapEnabled}
          orthoEnabled={orthoEnabled}
          gridSnapEnabled={gridSnapEnabled}
          gridStepMm={gridStepMm}
          onToggleOsnap={() => setOsnapEnabled((v) => !v)}
          onToggleOrtho={() => setOrthoEnabled((v) => !v)}
          onToggleGrid={() => setGridSnapEnabled((v) => !v)}
          onCycleGridStep={cycleGridStep}
          onSelectRuler={() => selectCadTool('dim')}
          onExecuteCommandText={handleExecuteCommandText}
          inputRef={cmdInputRef}
        />
      )}
    </div>
  );
}

const studioWrapper = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  minWidth: 0,
  overflow: 'hidden',
  background: 'var(--t-bg-canvas)',
};

const toggleBtn = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '5px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text-soft)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const skewCardStyle = {
  width: '100%',
  marginTop: 4,
  padding: '8px',
  borderRadius: 6,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-deep)',
  boxSizing: 'border-box',
};

const skewFieldLbl = {
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  fontSize: 10.5,
  color: 'var(--t-text-mute)',
};

const skewInputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '3px 6px',
  borderRadius: 5,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 11,
  fontVariantNumeric: 'tabular-nums',
};

const shapeSelect = {
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const dxfBtn = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  padding: '5px 10px',
  borderRadius: 6,
  border: '1px solid #7c3aed',
  background: 'rgba(124, 58, 237, 0.1)',
  color: '#7c3aed',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

const canvasTopBarStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 6,
  padding: '6px 10px',
  background: 'var(--t-bg-panel)',
  borderBottom: '1px solid var(--t-border)',
  flexShrink: 0,
};

const utilityDrawStripStyle = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 6,
  padding: '5px 10px',
  background: 'var(--t-bg-deep)',
  borderBottom: '1px solid var(--t-border)',
  flexShrink: 0,
};

const viewPillBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 10px',
  borderRadius: 6,
  border: '1px solid var(--t-border)',
  fontSize: 11.5,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const utilToolBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border)',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const miniHudBtn = {
  padding: '3px 7px',
  borderRadius: 5,
  border: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text-soft)',
  fontSize: 10.5,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const canvasShell = {
  flex: 1,
  minWidth: 0,
  position: 'relative',
  overflow: 'hidden',
  background: 'var(--t-bg-canvas)',
};

export default KitchenPlan2D;
