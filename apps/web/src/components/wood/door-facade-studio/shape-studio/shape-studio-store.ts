import { create } from 'zustand';
import {
  CABINET_SHAPES_LIBRARY,
  applyVertexFillet,
  clonePolyarcGeom,
  computePolyarcBounds,
  mirrorPolyarc,
  normalizePolyarc,
  scalePolyarcToBox,
  splitPolyarcSegment,
  type PolyarcGeom,
  type ShapeBooleanOp,
  type ShapeDocumentSpec,
  type ShapeHostKind,
  type ShapeLayerSpec,
  type ShapeSkinMethod,
  type StudioRow,
} from '@warehouse-os/wood-engine';

export interface ShapeClipboardItem {
  nameFa: string;
  normGeom: PolyarcGeom;
  widthMm: number;
  heightMm: number;
  sourceTabTitle: string;
}

export interface ShapeStudioTab {
  doc: ShapeDocumentSpec;
  selectedLayerId: string | null;
  selectedSegIndex: number;
  selectedVertexIndex: number;
  snapMm: number;
  showGrid: boolean;
  undoStack: ShapeDocumentSpec[];
  redoStack: ShapeDocumentSpec[];
}

export const SHAPE_HOST_DEFAULTS: Record<
  ShapeHostKind,
  { labelFa: string; viewLabelFa: string; widthMm: number; depthMm: number; heightMm: number }
> = {
  SHAPE_CANVAS: {
    labelFa: 'بوم طراحی شکل',
    viewLabelFa: 'بوم دوبعدی طراحی خط و قوس',
    widthMm: 1400,
    depthMm: 18,
    heightMm: 900,
  },
  COFFEE_BAR: {
    labelFa: 'کافی‌بار',
    viewLabelFa: 'نمای روبرو (کافی‌بار)',
    widthMm: 1600,
    depthMm: 450,
    heightMm: 2100,
  },
  ISLAND: {
    labelFa: 'جزیره آشپزخانه',
    viewLabelFa: 'نمای افقی از بالا (جزیره)',
    widthMm: 2200,
    depthMm: 900,
    heightMm: 900,
  },
  HOOD: {
    labelFa: 'باکس بالای گاز',
    viewLabelFa: 'نمای افقی از بالا (بالای گاز)',
    widthMm: 2100,
    depthMm: 360,
    heightMm: 900,
  },
  DOOR_PANEL: {
    labelFa: 'درب و نمای CNC',
    viewLabelFa: 'نمای روبرو (پنل درب CNC)',
    widthMm: 600,
    depthMm: 18,
    heightMm: 900,
  },
};

export interface SavedShapeProjectPreset {
  id: string;
  titleFa: string;
  descFa: string;
  kind: ShapeHostKind;
  shapeId: string;
  op?: ShapeBooleanOp;
}

export const SHAPE_PROJECT_PRESETS: readonly SavedShapeProjectPreset[] = [
  { id: 'prj_island', titleFa: 'پروژه آشپزخانه — جزیره کلاسیک', descFa: 'جزیره ۲۲۰×۹۰ با برش سر نیم‌دایره', kind: 'ISLAND', shapeId: 'cab_island_end', op: 'SUBTRACT' },
  { id: 'prj_coffee', titleFa: 'پروژه کافی‌بار — طاق سه‌مرکزی', descFa: 'کافی‌بار ۱۶۰×۲۱۰ با طاق سه‌مرکزی محاطی', kind: 'COFFEE_BAR', shapeId: 'arch_three_center', op: 'SUBTRACT' },
  { id: 'prj_hood', titleFa: 'پروژه هود — کاور نیم‌دایره', descFa: 'باکس بالای گاز ۲۱۰ سانت با هلال هود', kind: 'HOOD', shapeId: 'hood_semi', op: 'ADD' },
  { id: 'prj_door', titleFa: 'پروژه کمد — درب سرقوسی CNC', descFa: 'درب ۶۰×۹۰ با قاب قوسی و شیشه', kind: 'DOOR_PANEL', shapeId: 'door_arch_top', op: 'FRAME' },
  { id: 'prj_reception', titleFa: 'پروژه پذیرش — کانتر منحنی', descFa: 'بوم شکل با قوس موج‌دار S-شکل', kind: 'SHAPE_CANVAS', shapeId: 'cab_wave_s' },
  { id: 'prj_cutouts', titleFa: 'آرشیو قطعات CNC — دستگیره‌ها و برش‌ها', descFa: 'بوم شکل شامل دستگیره مخفی کپسولی', kind: 'SHAPE_CANVAS', shapeId: 'cut_handle_capsule' },
];

const MAX_UNDO = 40;
let tabCounter = 10;
let layerCounter = 20;

function cloneDoc(doc: ShapeDocumentSpec): ShapeDocumentSpec {
  return {
    ...doc,
    canvasGeom: clonePolyarcGeom(doc.canvasGeom),
    layers: doc.layers.map(l => ({ ...l, normGeom: clonePolyarcGeom(l.normGeom) })),
  };
}

function getTemplate(id: string) {
  return CABINET_SHAPES_LIBRARY.find(s => s.id === id) ?? CABINET_SHAPES_LIBRARY[0]!;
}

function makeTabSpec(params: {
  id: string;
  titleFa: string;
  kind: ShapeHostKind;
  initialShapeId?: string;
  initialLayer?: ShapeLayerSpec | null;
  sourceProjectId?: string;
}): ShapeStudioTab {
  const def = SHAPE_HOST_DEFAULTS[params.kind];
  const tpl = getTemplate(params.initialShapeId ?? 'arch_three_center');
  const layers = params.initialLayer ? [params.initialLayer] : [];
  return {
    doc: {
      id: params.id,
      titleFa: params.titleFa,
      kind: params.kind,
      widthMm: def.widthMm,
      depthMm: def.depthMm,
      heightMm: def.heightMm,
      fixedOverallWidth: true,
      lockLeftCabinet: false,
      lockRightCabinet: false,
      canvasShapeName: tpl.nameFa,
      canvasGeom: scalePolyarcToBox(tpl.geom, tpl.defaultWidthMm, tpl.defaultHeightMm),
      layers,
      ...(params.sourceProjectId ? { sourceProjectId: params.sourceProjectId } : {}),
    },
    selectedLayerId: params.initialLayer ? params.initialLayer.id : null,
    selectedSegIndex: 0,
    selectedVertexIndex: 0,
    snapMm: 10,
    showGrid: true,
    undoStack: [],
    redoStack: [],
  };
}

function createInitialTabs(): { tabs: ShapeStudioTab[]; clipboard: ShapeClipboardItem } {
  const arch = getTemplate('arch_three_center');
  const islandCut = getTemplate('cab_island_end');
  const hoodSemi = getTemplate('hood_semi');

  const tabs: ShapeStudioTab[] = [
    makeTabSpec({
      id: 'shape-tab-1',
      titleFa: 'بوم طراحی شکل',
      kind: 'SHAPE_CANVAS',
      initialShapeId: 'arch_three_center',
    }),
    makeTabSpec({
      id: 'shape-tab-2',
      titleFa: 'کافی‌بار',
      kind: 'COFFEE_BAR',
      initialLayer: {
        id: 'shape-lyr-1',
        nameFa: arch.nameFa,
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -220,
        widthMm: 1260,
        heightMm: 920,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: '5+3',
        normGeom: clonePolyarcGeom(arch.geom),
      },
    }),
    makeTabSpec({
      id: 'shape-tab-3',
      titleFa: 'جزیره آشپزخانه',
      kind: 'ISLAND',
      initialLayer: {
        id: 'shape-lyr-2',
        nameFa: islandCut.nameFa,
        op: 'SUBTRACT',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -240,
        widthMm: 900,
        heightMm: 420,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: '3+3+3',
        normGeom: clonePolyarcGeom(islandCut.geom),
      },
    }),
    makeTabSpec({
      id: 'shape-tab-4',
      titleFa: 'باکس بالای گاز',
      kind: 'HOOD',
      initialLayer: {
        id: 'shape-lyr-3',
        nameFa: hoodSemi.nameFa,
        op: 'ADD',
        visible: true,
        locked: false,
        xMm: 0,
        yMm: -280,
        widthMm: 980,
        heightMm: 340,
        rotDeg: 0,
        depthMode: 'THROUGH',
        skinMethod: 'Kerf 16+3',
        normGeom: clonePolyarcGeom(hoodSemi.geom),
      },
    }),
    makeTabSpec({
      id: 'shape-tab-5',
      titleFa: 'درب و نمای CNC',
      kind: 'DOOR_PANEL',
    }),
  ];

  const clipboard: ShapeClipboardItem = {
    nameFa: arch.nameFa,
    normGeom: clonePolyarcGeom(arch.geom),
    widthMm: arch.defaultWidthMm,
    heightMm: arch.defaultHeightMm,
    sourceTabTitle: 'بوم طراحی شکل',
  };

  return { tabs, clipboard };
}

export interface PasteShapeOptions {
  op: ShapeBooleanOp;
  placement: 'CENTER' | 'FRONT_EDGE' | 'INSCRIBED';
  depthMode: 'THROUGH' | 'BLIND';
  blindDepthMm?: number;
  skinMethod: ShapeSkinMethod;
}

export interface ShapeStudioStoreState {
  tabs: ShapeStudioTab[];
  activeTabId: string;
  clipboard: ShapeClipboardItem | null;
  viewportMode: 'SPLIT' | '2D' | '3D';
  explodePct: number;
  showRemoved: boolean;

  setViewportMode: (mode: 'SPLIT' | '2D' | '3D') => void;
  setExplodePct: (pct: number) => void;
  setShowRemoved: (show: boolean) => void;

  setActiveTab: (tabId: string) => void;
  addNewTab: (kind?: ShapeHostKind, titleFa?: string) => string;
  openProjectPresetAsTab: (presetId: string) => string;
  openExternalProjectAsTab: (params: {
    id: string;
    titleFa: string;
    kind?: ShapeHostKind;
    widthMm?: number;
    heightMm?: number;
    depthMm?: number;
  }) => string;
  openStudioRowAsTab: (row: StudioRow) => string;
  closeTab: (tabId: string) => void;
  renameActiveTab: (titleFa: string) => void;

  updateActiveDocMeta: (patch: Partial<Pick<ShapeDocumentSpec, 'widthMm' | 'depthMm' | 'heightMm' | 'fixedOverallWidth' | 'lockLeftCabinet' | 'lockRightCabinet'>>) => void;
  setSnapMm: (snapMm: number) => void;
  toggleGrid: () => void;
  setSelectedSegIndex: (idx: number) => void;
  setSelectedVertexIndex: (idx: number) => void;
  setSelectedLayerId: (layerId: string | null) => void;

  undo: () => void;
  redo: () => void;

  copyShape: (item: ShapeClipboardItem) => void;
  copyActiveSelection: () => void;
  pasteShapeToActiveTab: (opts: PasteShapeOptions) => ShapeLayerSpec | null;

  updateLayer: (layerId: string, patch: Partial<ShapeLayerSpec>, pushUndo?: boolean) => void;
  deleteLayer: (layerId: string) => void;
  duplicateLayer: (layerId: string) => void;
  toggleLayerVisibility: (layerId: string) => void;
  toggleLayerLock: (layerId: string) => void;
  reorderLayer: (layerId: string, dir: 'UP' | 'DOWN') => void;

  loadLibraryShapeToCanvas: (shapeId: string) => void;
  updateCanvasNode: (nodeIndex: number, xMm: number, yMm: number, pushUndo?: boolean) => void;
  updateCanvasSegmentBulge: (segIndex: number, bulge: number, pushUndo?: boolean) => void;
  addCanvasNode: () => void;
  splitCanvasSegment: (segIndex?: number) => void;
  deleteCanvasNode: (nodeIndex?: number) => void;
  applyCanvasVertexFillet: (radiusMm: number, concave?: boolean) => void;
  flattenCanvasArcs: () => void;
  mirrorCanvas: (axis: 'H' | 'V') => void;
  toggleCanvasClosed: () => void;
  fitCanvasToMode: (mode: 'INSCRIBED' | 'CIRCUMSCRIBED') => void;
}

function mutateActiveTab(
  state: ShapeStudioStoreState,
  updater: (tab: ShapeStudioTab) => ShapeStudioTab,
  recordUndo = true,
): Partial<ShapeStudioStoreState> {
  return {
    tabs: state.tabs.map(t => {
      if (t.doc.id !== state.activeTabId) return t;
      const before = recordUndo ? cloneDoc(t.doc) : null;
      const updated = updater(t);
      if (!recordUndo || !before) return updated;
      return {
        ...updated,
        undoStack: [...t.undoStack.slice(-(MAX_UNDO - 1)), before],
        redoStack: [],
      };
    }),
  };
}

const init = createInitialTabs();

export const useShapeStudioStore = create<ShapeStudioStoreState>((set, get) => ({
  tabs: init.tabs,
  activeTabId: init.tabs[0]!.doc.id,
  clipboard: init.clipboard,
  viewportMode: 'SPLIT',
  explodePct: 0,
  showRemoved: true,

  setViewportMode: viewportMode => set({ viewportMode }),
  setExplodePct: explodePct => set({ explodePct: Math.max(0, Math.min(100, explodePct)) }),
  setShowRemoved: showRemoved => set({ showRemoved }),

  setActiveTab: activeTabId => set({ activeTabId }),

  addNewTab: (kind = 'SHAPE_CANVAS', titleFa) => {
    const id = `shape-tab-${tabCounter++}`;
    const label = titleFa?.trim() || `طرح جدید ${tabCounter - 10}`;
    const tab = makeTabSpec({ id, titleFa: label, kind, initialShapeId: 'cab_island_end' });
    set(s => ({ tabs: [...s.tabs, tab], activeTabId: id }));
    return id;
  },

  openProjectPresetAsTab: presetId => {
    const preset = SHAPE_PROJECT_PRESETS.find(p => p.id === presetId) ?? SHAPE_PROJECT_PRESETS[0]!;
    const tpl = getTemplate(preset.shapeId);
    const id = `shape-tab-${tabCounter++}`;
    const initialLayer: ShapeLayerSpec | null =
      preset.kind === 'SHAPE_CANVAS'
        ? null
        : {
            id: `shape-lyr-${layerCounter++}`,
            nameFa: tpl.nameFa,
            op: preset.op ?? 'SUBTRACT',
            visible: true,
            locked: false,
            xMm: 0,
            yMm: preset.kind === 'ISLAND' || preset.kind === 'HOOD' ? -220 : -160,
            widthMm: tpl.defaultWidthMm,
            heightMm: tpl.defaultHeightMm,
            rotDeg: 0,
            depthMode: 'THROUGH',
            skinMethod: '5+3',
            normGeom: clonePolyarcGeom(tpl.geom),
          };
    const title = preset.titleFa.split('—')[1]?.trim() || preset.titleFa;
    const tab = makeTabSpec({
      id,
      titleFa: title,
      kind: preset.kind,
      initialShapeId: preset.shapeId,
      initialLayer,
      sourceProjectId: preset.id,
    });
    set(s => ({ tabs: [...s.tabs, tab], activeTabId: id }));
    return id;
  },

  openExternalProjectAsTab: params => {
    const id = `shape-tab-${tabCounter++}`;
    const kind = params.kind ?? 'COFFEE_BAR';
    const tab = makeTabSpec({
      id,
      titleFa: params.titleFa.trim() || 'پروژه بازشده',
      kind,
      sourceProjectId: params.id,
    });
    if (params.widthMm && params.widthMm > 100) tab.doc.widthMm = params.widthMm;
    if (params.heightMm && params.heightMm > 100) tab.doc.heightMm = params.heightMm;
    if (params.depthMm && params.depthMm > 10) tab.doc.depthMm = params.depthMm;
    set(s => ({ tabs: [...s.tabs, tab], activeTabId: id }));
    return id;
  },

  openStudioRowAsTab: row => {
    const id = `shape-tab-${tabCounter++}`;
    const sp = row.spec as Record<string, unknown>;
    let kind: ShapeHostKind = 'DOOR_PANEL';
    if (row.kind === 'CURVE_ARCH') kind = 'HOOD';
    else if (row.kind === 'COMPOSITE_PROJECT') kind = 'COFFEE_BAR';
    else if (row.kind === 'PARAMETRIC_ASSEMBLY') kind = 'ISLAND';

    const w = typeof sp.widthMm === 'number' ? sp.widthMm : SHAPE_HOST_DEFAULTS[kind].widthMm;
    const h = typeof sp.heightMm === 'number' ? sp.heightMm : SHAPE_HOST_DEFAULTS[kind].heightMm;
    const d = typeof sp.thicknessMm === 'number' ? sp.thicknessMm : SHAPE_HOST_DEFAULTS[kind].depthMm;

    const tab = makeTabSpec({
      id,
      titleFa: row.label?.trim() || SHAPE_HOST_DEFAULTS[kind].labelFa,
      kind,
      sourceProjectId: row.studioRowId,
    });
    tab.doc.widthMm = Math.max(120, w);
    tab.doc.heightMm = Math.max(120, h);
    tab.doc.depthMm = Math.max(16, d);
    set(s => ({ tabs: [...s.tabs, tab], activeTabId: id }));
    return id;
  },

  closeTab: tabId => {
    set(s => {
      if (s.tabs.length <= 1) return s;
      const nextTabs = s.tabs.filter(t => t.doc.id !== tabId);
      const nextActive = s.activeTabId === tabId ? nextTabs[0]!.doc.id : s.activeTabId;
      return { tabs: nextTabs, activeTabId: nextActive };
    });
  },

  renameActiveTab: titleFa => {
    const trimmed = titleFa.trim();
    if (!trimmed) return;
    set(s => mutateActiveTab(s, t => ({ ...t, doc: { ...t.doc, titleFa: trimmed } }), false));
  },

  updateActiveDocMeta: patch => {
    set(s => mutateActiveTab(s, t => ({ ...t, doc: { ...t.doc, ...patch } }), true));
  },

  setSnapMm: snapMm => set(s => mutateActiveTab(s, t => ({ ...t, snapMm }), false)),
  toggleGrid: () => set(s => mutateActiveTab(s, t => ({ ...t, showGrid: !t.showGrid }), false)),
  setSelectedSegIndex: selectedSegIndex =>
    set(s => mutateActiveTab(s, t => ({ ...t, selectedSegIndex }), false)),
  setSelectedVertexIndex: selectedVertexIndex =>
    set(s => mutateActiveTab(s, t => ({ ...t, selectedVertexIndex }), false)),
  setSelectedLayerId: selectedLayerId =>
    set(s => mutateActiveTab(s, t => ({ ...t, selectedLayerId }), false)),

  undo: () => {
    set(s => ({
      tabs: s.tabs.map(t => {
        if (t.doc.id !== s.activeTabId || t.undoStack.length === 0) return t;
        const prev = t.undoStack[t.undoStack.length - 1]!;
        return {
          ...t,
          doc: cloneDoc(prev),
          undoStack: t.undoStack.slice(0, -1),
          redoStack: [...t.redoStack.slice(-(MAX_UNDO - 1)), cloneDoc(t.doc)],
        };
      }),
    }));
  },

  redo: () => {
    set(s => ({
      tabs: s.tabs.map(t => {
        if (t.doc.id !== s.activeTabId || t.redoStack.length === 0) return t;
        const next = t.redoStack[t.redoStack.length - 1]!;
        return {
          ...t,
          doc: cloneDoc(next),
          redoStack: t.redoStack.slice(0, -1),
          undoStack: [...t.undoStack.slice(-(MAX_UNDO - 1)), cloneDoc(t.doc)],
        };
      }),
    }));
  },

  copyShape: clipboard => set({ clipboard: { ...clipboard, normGeom: clonePolyarcGeom(clipboard.normGeom) } }),

  copyActiveSelection: () => {
    const s = get();
    const tab = s.tabs.find(t => t.doc.id === s.activeTabId);
    if (!tab) return;
    const selLayer = tab.doc.layers.find(l => l.id === tab.selectedLayerId);
    if (selLayer) {
      set({
        clipboard: {
          nameFa: selLayer.nameFa,
          normGeom: clonePolyarcGeom(selLayer.normGeom),
          widthMm: Math.round(selLayer.widthMm),
          heightMm: Math.round(selLayer.heightMm),
          sourceTabTitle: tab.doc.titleFa,
        },
      });
      return;
    }
    if (tab.doc.kind === 'SHAPE_CANVAS') {
      const norm = normalizePolyarc(tab.doc.canvasGeom);
      set({
        clipboard: {
          nameFa: tab.doc.canvasShapeName,
          normGeom: norm.normGeom,
          widthMm: Math.round(norm.widthMm),
          heightMm: Math.round(norm.heightMm),
          sourceTabTitle: tab.doc.titleFa,
        },
      });
      return;
    }
    const tpl = getTemplate('door_rect');
    const hostH = tab.doc.kind === 'ISLAND' || tab.doc.kind === 'HOOD' ? tab.doc.depthMm : tab.doc.heightMm;
    set({
      clipboard: {
        nameFa: tab.doc.titleFa,
        normGeom: clonePolyarcGeom(tpl.geom),
        widthMm: Math.round(tab.doc.widthMm),
        heightMm: Math.round(hostH),
        sourceTabTitle: tab.doc.titleFa,
      },
    });
  },

  pasteShapeToActiveTab: opts => {
    const s = get();
    const clip = s.clipboard;
    if (!clip) return null;
    const tab = s.tabs.find(t => t.doc.id === s.activeTabId);
    if (!tab) return null;

    const hostH = tab.doc.kind === 'ISLAND' || tab.doc.kind === 'HOOD' ? tab.doc.depthMm : tab.doc.heightMm;
    let widthMm = Math.min(tab.doc.widthMm * 0.9, clip.widthMm);
    let heightMm = Math.min(hostH * 0.85, clip.heightMm);
    let yMm = 0;

    if (opts.placement === 'FRONT_EDGE') {
      yMm = -hostH / 2 + heightMm / 2 - (opts.op === 'ADD' ? heightMm * 0.45 : 0);
    } else if (opts.placement === 'INSCRIBED') {
      widthMm = Math.round(tab.doc.widthMm * 0.78);
      heightMm = Math.round(hostH * 0.56);
      yMm = 0;
    }

    const newLayer: ShapeLayerSpec = {
      id: `shape-lyr-${layerCounter++}`,
      nameFa: clip.nameFa,
      op: opts.op,
      visible: true,
      locked: false,
      xMm: 0,
      yMm: Math.round(yMm),
      widthMm: Math.round(Math.max(100, widthMm)),
      heightMm: Math.round(Math.max(80, heightMm)),
      rotDeg: 0,
      depthMode: opts.depthMode,
      ...(opts.depthMode === 'BLIND' && opts.blindDepthMm ? { blindDepthMm: opts.blindDepthMm } : {}),
      skinMethod: opts.skinMethod,
      normGeom: clonePolyarcGeom(clip.normGeom),
    };

    set(state =>
      mutateActiveTab(
        state,
        t => ({
          ...t,
          doc: { ...t.doc, layers: [...t.doc.layers, newLayer] },
          selectedLayerId: newLayer.id,
        }),
        true,
      ),
    );
    return newLayer;
  },

  updateLayer: (layerId, patch, pushUndo = true) => {
    set(s =>
      mutateActiveTab(
        s,
        t => ({
          ...t,
          doc: {
            ...t.doc,
            layers: t.doc.layers.map(l => (l.id === layerId ? { ...l, ...patch } : l)),
          },
        }),
        pushUndo,
      ),
    );
  },

  deleteLayer: layerId => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const nextLayers = t.doc.layers.filter(l => l.id !== layerId);
          return {
            ...t,
            doc: { ...t.doc, layers: nextLayers },
            selectedLayerId: t.selectedLayerId === layerId ? (nextLayers[0]?.id ?? null) : t.selectedLayerId,
          };
        },
        true,
      ),
    );
  },

  duplicateLayer: layerId => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const src = t.doc.layers.find(l => l.id === layerId);
          if (!src) return t;
          const dup: ShapeLayerSpec = {
            ...src,
            id: `shape-lyr-${layerCounter++}`,
            nameFa: `${src.nameFa} (کپی)`,
            xMm: src.xMm + 40,
            yMm: src.yMm - 40,
            normGeom: clonePolyarcGeom(src.normGeom),
          };
          return {
            ...t,
            doc: { ...t.doc, layers: [...t.doc.layers, dup] },
            selectedLayerId: dup.id,
          };
        },
        true,
      ),
    );
  },

  toggleLayerVisibility: layerId => {
    set(s =>
      mutateActiveTab(
        s,
        t => ({
          ...t,
          doc: {
            ...t.doc,
            layers: t.doc.layers.map(l => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
          },
        }),
        false,
      ),
    );
  },

  toggleLayerLock: layerId => {
    set(s =>
      mutateActiveTab(
        s,
        t => ({
          ...t,
          doc: {
            ...t.doc,
            layers: t.doc.layers.map(l => (l.id === layerId ? { ...l, locked: !l.locked } : l)),
          },
        }),
        false,
      ),
    );
  },

  reorderLayer: (layerId, dir) => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const idx = t.doc.layers.findIndex(l => l.id === layerId);
          if (idx === -1) return t;
          const swapIdx = dir === 'UP' ? idx - 1 : idx + 1;
          if (swapIdx < 0 || swapIdx >= t.doc.layers.length) return t;
          const copy = t.doc.layers.slice();
          const tmp = copy[idx]!;
          copy[idx] = copy[swapIdx]!;
          copy[swapIdx] = tmp;
          return { ...t, doc: { ...t.doc, layers: copy } };
        },
        true,
      ),
    );
  },

  loadLibraryShapeToCanvas: shapeId => {
    const tpl = getTemplate(shapeId);
    set(s => {
      let targetTab = s.tabs.find(t => t.doc.id === s.activeTabId);
      let nextActiveId = s.activeTabId;
      if (!targetTab || targetTab.doc.kind !== 'SHAPE_CANVAS') {
        targetTab = s.tabs.find(t => t.doc.kind === 'SHAPE_CANVAS');
        if (targetTab) nextActiveId = targetTab.doc.id;
      }
      if (!targetTab) return s;
      return {
        activeTabId: nextActiveId,
        tabs: s.tabs.map(t => {
          if (t.doc.id !== nextActiveId) return t;
          return {
            ...t,
            undoStack: [...t.undoStack.slice(-(MAX_UNDO - 1)), cloneDoc(t.doc)],
            redoStack: [],
            selectedSegIndex: 0,
            selectedVertexIndex: 0,
            doc: {
              ...t.doc,
              canvasShapeName: tpl.nameFa,
              canvasGeom: scalePolyarcToBox(tpl.geom, tpl.defaultWidthMm, tpl.defaultHeightMm),
            },
          };
        }),
      };
    });
  },

  updateCanvasNode: (nodeIndex, xMm, yMm, pushUndo = false) => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const g = clonePolyarcGeom(t.doc.canvasGeom);
          if (!g.nodes[nodeIndex]) return t;
          g.nodes[nodeIndex] = { xMm, yMm };
          return { ...t, selectedVertexIndex: nodeIndex, doc: { ...t.doc, canvasGeom: g } };
        },
        pushUndo,
      ),
    );
  },

  updateCanvasSegmentBulge: (segIndex, bulge, pushUndo = false) => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const g = clonePolyarcGeom(t.doc.canvasGeom);
          if (!g.segments[segIndex]) return t;
          g.segments[segIndex] = { bulge: Math.max(-2.2, Math.min(2.2, bulge)) };
          return { ...t, selectedSegIndex: segIndex, doc: { ...t.doc, canvasGeom: g } };
        },
        pushUndo,
      ),
    );
  },

  addCanvasNode: () => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const g = clonePolyarcGeom(t.doc.canvasGeom);
          const last = g.nodes[g.nodes.length - 1] ?? { xMm: 0, yMm: 0 };
          g.nodes.push({ xMm: last.xMm + 160, yMm: last.yMm + (g.nodes.length % 2 === 0 ? 110 : -110) });
          g.segments.push({ bulge: 0 });
          return { ...t, doc: { ...t.doc, canvasGeom: g } };
        },
        true,
      ),
    );
  },

  splitCanvasSegment: segIndex => {
    set(s =>
      mutateActiveTab(
        s,
        t => ({
          ...t,
          doc: {
            ...t.doc,
            canvasGeom: splitPolyarcSegment(t.doc.canvasGeom, segIndex ?? t.selectedSegIndex),
          },
        }),
        true,
      ),
    );
  },

  deleteCanvasNode: nodeIndex => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const g = clonePolyarcGeom(t.doc.canvasGeom);
          const minNodes = g.closed ? 3 : 2;
          if (g.nodes.length <= minNodes) return t;
          const idx = Math.max(0, Math.min(g.nodes.length - 1, nodeIndex ?? t.selectedVertexIndex));
          g.nodes.splice(idx, 1);
          g.segments.splice(Math.min(idx, g.segments.length - 1), 1);
          return {
            ...t,
            selectedVertexIndex: Math.max(0, idx - 1),
            selectedSegIndex: Math.max(0, Math.min(t.selectedSegIndex, g.segments.length - 1)),
            doc: { ...t.doc, canvasGeom: g },
          };
        },
        true,
      ),
    );
  },

  applyCanvasVertexFillet: (radiusMm, concave = false) => {
    set(s =>
      mutateActiveTab(
        s,
        t => ({
          ...t,
          doc: {
            ...t.doc,
            canvasGeom: applyVertexFillet(t.doc.canvasGeom, t.selectedVertexIndex, radiusMm, concave),
          },
        }),
        true,
      ),
    );
  },

  flattenCanvasArcs: () => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const g = clonePolyarcGeom(t.doc.canvasGeom);
          g.segments = g.segments.map(() => ({ bulge: 0 }));
          return { ...t, doc: { ...t.doc, canvasGeom: g } };
        },
        true,
      ),
    );
  },

  mirrorCanvas: axis => {
    set(s =>
      mutateActiveTab(
        s,
        t => ({
          ...t,
          doc: { ...t.doc, canvasGeom: mirrorPolyarc(t.doc.canvasGeom, axis) },
        }),
        true,
      ),
    );
  },

  toggleCanvasClosed: () => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const g = clonePolyarcGeom(t.doc.canvasGeom);
          g.closed = !g.closed;
          if (g.closed && g.segments.length < g.nodes.length) g.segments.push({ bulge: 0 });
          else if (!g.closed && g.segments.length >= g.nodes.length) g.segments.pop();
          return { ...t, doc: { ...t.doc, canvasGeom: g } };
        },
        true,
      ),
    );
  },

  fitCanvasToMode: mode => {
    set(s =>
      mutateActiveTab(
        s,
        t => {
          const norm = normalizePolyarc(t.doc.canvasGeom);
          const targetW = mode === 'INSCRIBED' ? 920 : 1260;
          const targetH = mode === 'INSCRIBED' ? 560 : 780;
          const next = scalePolyarcToBox(norm.normGeom, targetW, targetH, mode);
          const b = computePolyarcBounds(next);
          if (b.widthMm < 1) return t;
          return { ...t, doc: { ...t.doc, canvasGeom: next } };
        },
        true,
      ),
    );
  },
}));

export function resetShapeStudioStore(): void {
  tabCounter = 10;
  layerCounter = 20;
  const fresh = createInitialTabs();
  useShapeStudioStore.setState({
    tabs: fresh.tabs,
    activeTabId: fresh.tabs[0]!.doc.id,
    clipboard: fresh.clipboard,
    viewportMode: 'SPLIT',
    explodePct: 0,
    showRemoved: true,
  });
}
