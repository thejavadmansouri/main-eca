'use client';

import { rectangleLimit } from './rectangle';
import { ignoreStudioKey } from '../use-row-editing';
import * as React from 'react';
import {
  CABINET_SHAPES_LIBRARY,
  CABINET_SHAPE_CATEGORIES,
  HOOD_MOTOR_CLEARANCE,
  SHAPE_OP_META,
  SHAPE_SKIN_SPECS,
  computePolyarcBounds,
  convertShapeDocumentToStudioRow,
  evalPolyarcSegment,
  exportShapeDocumentDxf,
  solveShapeDocument,
  mirrorPolyarc,
  normalizePolyarc,
  scalePolyarcToBox,
  transformPolyarc,
  type CabinetShapeCategory,
  type PolyarcGeom,
  type PolyarcNode,
  type ShapeBooleanOp,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Grid,
  Lock,
  Plus,
  Redo2,
  Search,
  Send,
  Shapes,
  Trash2,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CAD_CSS_VARS, CAD_THEME } from '../cad-theme';
import { ShapeStudioCanvas3D } from './ShapeStudioCanvas3D';
import { OpenProjectTabModal, ShapePasteModal } from './ShapeStudioModals';
import {
  SHAPE_HOST_DEFAULTS,
  useShapeStudioStore,
  type ShapeStudioTab,
} from './shape-studio-store';

export interface ShapeStudioWorkspaceProps {
  onInsertRow?: (row: StudioRow) => void;
  onClose?: () => void;
  /** When true, hides internal tab strip because parent DoorFacadeStudio renders the unified StudioDocumentTabBar. */
  embedded?: boolean;
  className?: string;
}

const OP_STROKE: Record<ShapeBooleanOp, string> = {
  SUBTRACT: CAD_THEME.canvasStrokeDanger,
  ADD: CAD_THEME.canvasStrokeOk,
  INTERSECT: '#8b5cf6',
  FRAME: CAD_THEME.canvasStrokeWarn,
  INDEPENDENT: CAD_THEME.canvasStrokeAccent,
};

function polyarcToSvgD(
  geom: PolyarcGeom,
  mapPt: (p: PolyarcNode) => { x: number; y: number },
  scaleFactor: number,
): string {
  if (geom.nodes.length === 0) return '';
  const p0 = mapPt(geom.nodes[0]!);
  let d = `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}`;
  const sc = geom.closed ? geom.nodes.length : Math.max(0, geom.nodes.length - 1);
  for (let i = 0; i < sc; i++) {
    const a = geom.nodes[i]!;
    const b = geom.nodes[(i + 1) % geom.nodes.length]!;
    const info = evalPolyarcSegment(a, b, geom.segments[i]?.bulge ?? 0);
    const bp = mapPt(b);
    if (!info.isArc) {
      d += ` L ${bp.x.toFixed(2)} ${bp.y.toFixed(2)}`;
    } else {
      const r = info.radiusMm * scaleFactor;
      const largeArc = info.sweepDeg > 180 ? 1 : 0;
      const sweepFlag = info.bulge > 0 ? 1 : 0;
      d += ` A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} ${sweepFlag} ${bp.x.toFixed(2)} ${bp.y.toFixed(2)}`;
    }
  }
  if (geom.closed) d += ' Z';
  return d;
}

export function ShapeStudioWorkspace({
  onInsertRow,
  onClose,
  embedded = false,
  className,
}: ShapeStudioWorkspaceProps): React.JSX.Element {
  const tabs = useShapeStudioStore(s => s.tabs);
  const activeTabId = useShapeStudioStore(s => s.activeTabId);
  const clipboard = useShapeStudioStore(s => s.clipboard);
  const viewportMode = useShapeStudioStore(s => s.viewportMode);
  const explodePct = useShapeStudioStore(s => s.explodePct);
  const showRemoved = useShapeStudioStore(s => s.showRemoved);

  const store = useShapeStudioStore();
  const activeTab: ShapeStudioTab = React.useMemo(
    () => tabs.find(t => t.doc.id === activeTabId) ?? tabs[0]!,
    [tabs, activeTabId],
  );
  const { doc } = activeTab;

  const [panes, setPanes] = React.useState<Record<string, 'LIBRARY' | 'TOOLS'>>({});
  const sidePane = panes[doc.id] ?? (doc.kind === 'SHAPE_CANVAS' ? 'LIBRARY' : 'TOOLS');
  const setSidePane = (pane: 'LIBRARY' | 'TOOLS') => setPanes(all => ({ ...all, [doc.id]: pane }));
  const [libCategory, setLibCategory] = React.useState<CabinetShapeCategory | 'ALL'>('ALL');
  const [libSearch, setLibSearch] = React.useState('');
  const [filletRadiusMm, setFilletRadiusMm] = React.useState(60);
  const [zoomPct, setZoomPct] = React.useState(100);
  const [pasteModalOpen, setPasteModalOpen] = React.useState(false);
  const [projectModalOpen, setProjectModalOpen] = React.useState(false);
  const [cursorText, setCursorText] = React.useState('X: — Y: —');

  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const dragRef = React.useRef<{
    kind: 'NODE' | 'BULGE' | 'LAYER';
    recorded?: boolean;
    idx?: number;
    layerId?: string;
    startX?: number;
    startY?: number;
    origX?: number;
    origY?: number;
  } | null>(null);

  const solved = React.useMemo(() => solveShapeDocument(doc), [doc]);

  const filteredShapes = React.useMemo(() => {
    const q = libSearch.trim();
    return CABINET_SHAPES_LIBRARY.filter(
      s => (libCategory === 'ALL' || s.category === libCategory) && (!q || s.nameFa.includes(q)),
    );
  }, [libCategory, libSearch]);

  // 2D SVG viewport math
  const svgMetrics = React.useMemo(() => {
    const isPlan = doc.kind === 'ISLAND' || doc.kind === 'HOOD';
    const hostH = isPlan ? doc.depthMm : doc.heightMm;
    const padX = Math.max(220, doc.widthMm * 0.22);
    const padY = Math.max(180, hostH * 0.26);
    const extraBot = isPlan ? 280 : 0;
    const minX = -doc.widthMm / 2 - padX;
    const maxX = doc.widthMm / 2 + padX;
    const minY = -hostH / 2 - padY - extraBot;
    const maxY = hostH / 2 + padY;
    const baseScale = Math.min(680 / (maxX - minX), 480 / (maxY - minY));
    const scale = baseScale * (zoomPct / 100);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return { minX, maxX, minY, maxY, cx, cy, scale, hostH, isPlan, w: 680, h: 480 };
  }, [doc.kind, doc.widthMm, doc.depthMm, doc.heightMm, zoomPct]);

  const w2s = React.useCallback(
    (p: PolyarcNode) => ({
      x: (p.xMm - svgMetrics.cx) * svgMetrics.scale + svgMetrics.w / 2,
      y: svgMetrics.h / 2 - (p.yMm - svgMetrics.cy) * svgMetrics.scale,
    }),
    [svgMetrics],
  );

  const s2w = React.useCallback(
    (sx: number, sy: number): PolyarcNode => ({
      xMm: (sx - svgMetrics.w / 2) / svgMetrics.scale + svgMetrics.cx,
      yMm: (svgMetrics.h / 2 - sy) / svgMetrics.scale + svgMetrics.cy,
    }),
    [svgMetrics],
  );

  const getPointerWorld = React.useCallback(
    (e: PointerEvent | React.PointerEvent): PolyarcNode => {
      const svg = svgRef.current;
      if (!svg) return { xMm: 0, yMm: 0 };
      const r = svg.getBoundingClientRect();
      const sx = ((e.clientX - r.left) / Math.max(1, r.width)) * svgMetrics.w;
      const sy = ((e.clientY - r.top) / Math.max(1, r.height)) * svgMetrics.h;
      return s2w(sx, sy);
    },
    [svgMetrics.w, svgMetrics.h, s2w],
  );

  React.useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      let wp = getPointerWorld(e);
      const snap = activeTab.snapMm;
      if (snap > 0) {
        wp = {
          xMm: Math.round(wp.xMm / snap) * snap,
          yMm: Math.round(wp.yMm / snap) * snap,
        };
      }
      setCursorText(`X: ${Math.round(wp.xMm)}  Y: ${Math.round(wp.yMm)}`);

      if (d.kind === 'NODE' && d.idx !== undefined) {
        const node = doc.canvasGeom.nodes[d.idx];
        if (!node || (node.xMm === wp.xMm && node.yMm === wp.yMm)) return;
        store.updateCanvasNode(d.idx, wp.xMm, wp.yMm, !d.recorded);
        d.recorded = true;
      } else if (d.kind === 'BULGE' && d.idx !== undefined) {
        const g = doc.canvasGeom;
        const a = g.nodes[d.idx];
        const b = g.nodes[(d.idx + 1) % g.nodes.length];
        if (a && b) {
          const dx = b.xMm - a.xMm;
          const dy = b.yMm - a.yMm;
          const ch = Math.hypot(dx, dy);
          if (ch > 1e-3) {
            const mx = (a.xMm + b.xMm) / 2;
            const my = (a.yMm + b.yMm) / 2;
            const sag = (wp.xMm - mx) * (-dy / ch) + (wp.yMm - my) * (dx / ch);
            const bulge = Math.abs(sag) < 10 ? 0 : Math.round(((2 * sag) / ch) * 100) / 100;
            if (doc.canvasGeom.segments[d.idx]?.bulge === bulge) return;
            store.updateCanvasSegmentBulge(d.idx, bulge, !d.recorded);
            d.recorded = true;
          }
        }
      } else if (d.kind === 'LAYER' && d.layerId && d.startX !== undefined && d.startY !== undefined) {
        const grid = Math.max(1, snap);
        const xMm = Math.round(((d.origX ?? 0) + wp.xMm - d.startX) / grid) * grid;
        const yMm = Math.round(((d.origY ?? 0) + wp.yMm - d.startY) / grid) * grid;
        const layer = doc.layers.find(l => l.id === d.layerId);
        if (!layer || layer.locked || (layer.xMm === xMm && layer.yMm === yMm)) return;
        store.updateLayer(d.layerId, { xMm, yMm }, !d.recorded);
        d.recorded = true;
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [activeTab.snapMm, doc, getPointerWorld, store]);

  // Scoped keyboard shortcuts (Ctrl+C, Ctrl+V, Ctrl+Z, Ctrl+Y, Escape)
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignoreStudioKey(e) || pasteModalOpen || projectModalOpen || dragRef.current) return;
      if (!e.ctrlKey && !e.metaKey && (e.code === 'KeyG' || ['1','2','3'].includes(e.key))) {
        e.preventDefault();
        if (e.code === 'KeyG') store.toggleGrid();
        else store.setViewportMode(e.key === '1' ? 'SPLIT' : e.key === '2' ? '2D' : '3D');
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (e.repeat) return;
        const layer = doc.layers.find(l => l.id === activeTab.selectedLayerId);
        if (layer && !layer.locked) store.deleteLayer(layer.id);
        else if (!layer && doc.kind === 'SHAPE_CANVAS') store.deleteCanvasNode();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyC' || e.key.toLowerCase() === 'c')) {
        e.preventDefault();
        store.copyActiveSelection();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyV' || e.key.toLowerCase() === 'v')) {
        if (clipboard) {
          e.preventDefault();
          setPasteModalOpen(true);
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.key.toLowerCase() === 'z') && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if ((e.ctrlKey || e.metaKey) && ((e.code === 'KeyY' || e.key.toLowerCase() === 'y') || (e.shiftKey && (e.code === 'KeyZ' || e.key.toLowerCase() === 'z')))) {
        e.preventDefault();
        store.redo();
      } else if (e.key === 'Escape') {
        setPasteModalOpen(false);
        setProjectModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, clipboard, doc, pasteModalOpen, projectModalOpen, store]);

  const handleDownloadDxf = () => {
    const dxf = exportShapeDocumentDxf(doc);
    const blob = new Blob([dxf], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kardo-${doc.kind.toLowerCase()}.dxf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const selectedLayer = doc.layers.find(l => l.id === activeTab.selectedLayerId) ?? null;
  const segCount = doc.canvasGeom.closed ? doc.canvasGeom.nodes.length : Math.max(0, doc.canvasGeom.nodes.length - 1);
  const clampedSegIdx = Math.max(0, Math.min(Math.max(0, segCount - 1), activeTab.selectedSegIndex));
  const segInfo =
    segCount > 0
      ? evalPolyarcSegment(
          doc.canvasGeom.nodes[clampedSegIdx]!,
          doc.canvasGeom.nodes[(clampedSegIdx + 1) % doc.canvasGeom.nodes.length]!,
          doc.canvasGeom.segments[clampedSegIdx]?.bulge ?? 0,
        )
      : null;

  const visibleLayers = doc.layers.filter(l => l.visible);
  const subtractLayers = visibleLayers.filter(l => l.op === 'SUBTRACT');
  const intersectLayers = visibleLayers.filter(l => l.op === 'INTERSECT');
  const maskId = `shape-mask-${doc.id}`;
  const clipId = `shape-clip-${doc.id}`;

  const radiusLimit = doc.kind === 'SHAPE_CANVAS' && !activeTab.selectedLayerId
    ? rectangleLimit(doc.canvasGeom) : 0;
  const validRadius = filletRadiusMm > 0 && filletRadiusMm < radiusLimit;
  const canvasBounds = computePolyarcBounds(doc.canvasGeom);

  return (
    <div
      dir="rtl"
      data-testid="shape-studio-workspace"
      style={CAD_CSS_VARS}
      className={cn(
        'flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#18191c] text-[#e8e9ec]',
        className,
      )}
    >
      {/* Photoshop-style Multi-Tab Strip (hidden when embedded under unified StudioDocumentTabBar) */}
      {!embedded && (
      <div
        data-testid="shape-studio-tab-strip"
        className="flex shrink-0 items-end justify-between gap-2 border-b border-[#141517] bg-[#202125] px-2 pt-1.5"
      >
        <div className="flex min-w-0 items-end gap-0.5 overflow-x-auto">
          {tabs.map(t => {
            const active = t.doc.id === activeTabId;
            return (
              <div
                key={t.doc.id}
                role="tab"
                aria-selected={active}
                data-testid={`shape-tab-${t.doc.id}`}
                onClick={() => store.setActiveTab(t.doc.id)}
                className={cn(
                  'group flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-t-[2px] border-x border-t px-2.5 text-[10.5px] transition',
                  active
                    ? 'border-[#3c3e45] bg-[#28292d] font-semibold text-white'
                    : 'border-transparent bg-[#1b1c20] text-[#9ca3af] hover:bg-[#25262a] hover:text-[#e8e9ec]',
                )}
              >
                <Shapes className={cn('h-3 w-3 shrink-0', active ? 'text-[#5ca7f8]' : 'text-[#7d818b]')} />
                <span className="truncate">{t.doc.titleFa}</span>
                {t.doc.layers.length > 0 && (
                  <span className="rounded-[2px] bg-[#114c86] px-1 font-mono text-[9px] text-white">
                    {t.doc.layers.length}
                  </span>
                )}
                {tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`بستن تب ${t.doc.titleFa}`}
                    onClick={e => {
                      e.stopPropagation();
                      store.closeTab(t.doc.id);
                    }}
                    className="rounded-[2px] p-0.5 text-[#7d818b] hover:bg-[#3d4047] hover:text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            data-testid="shape-new-tab-btn"
            onClick={() => store.addNewTab('SHAPE_CANVAS')}
            className="mb-1 mr-1 inline-flex h-5 shrink-0 items-center gap-0.5 rounded-[2px] border border-dashed border-[#4a4d55] px-1.5 text-[10px] text-[#b2b5bd] hover:border-[#2f7fe0] hover:text-white"
          >
            <Plus className="h-3 w-3" />
            <span>تب جدید</span>
          </button>
        </div>

        <div className="mb-1 flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="shape-open-project-btn"
            onClick={() => setProjectModalOpen(true)}
            className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 text-[10px] ${CAD_THEME.pillIdle}`}
          >
            <FolderOpen className="h-3 w-3" />
            <span>باز کردن از پروژه دیگر</span>
          </button>
          {onClose && (
            <button
              type="button"
              data-testid="shape-studio-close-btn"
              onClick={onClose}
              className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 text-[10px] ${CAD_THEME.pillIdle}`}
            >
              <span>بازگشت به نمای اصلی</span>
            </button>
          )}
        </div>
      </div>
      )}

      {/* CAD Option Ribbon */}
      <div className={`cad-shape-options flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-2 py-1 text-[10px] ${CAD_THEME.optionBarBg}`}>
        {!embedded && <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            data-testid="shape-undo-btn"
            disabled={activeTab.undoStack.length === 0}
            onClick={() => store.undo()}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-[2px] border disabled:opacity-40 ${CAD_THEME.pillIdle}`}
            title="بازگشت (Ctrl+Z)"
          >
            <Undo2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            data-testid="shape-redo-btn"
            disabled={activeTab.redoStack.length === 0}
            onClick={() => store.redo()}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-[2px] border disabled:opacity-40 ${CAD_THEME.pillIdle}`}
            title="تکرار (Ctrl+Y)"
          >
            <Redo2 className="h-3 w-3" />
          </button>
          <div className="mx-1 h-4 w-px bg-[#3c3e45]" />
          <button
            type="button"
            data-testid="shape-copy-btn"
            onClick={() => store.copyActiveSelection()}
            className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 ${CAD_THEME.pillIdle}`}
          >
            <ClipboardCopy className="h-3 w-3" />
            <span>کپی شکل</span>
          </button>
          <button
            type="button"
            data-testid="shape-paste-btn"
            disabled={!clipboard}
            onClick={() => setPasteModalOpen(true)}
            className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 disabled:opacity-40 ${CAD_THEME.primaryCta}`}
          >
            <ClipboardPaste className="h-3 w-3" />
            <span>چسباندن</span>
          </button>
          <span
            data-testid="shape-clipboard-badge"
            className="rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-2 py-0.5 text-[10px] text-[#b2b5bd]"
          >
            {clipboard?.nameFa}
          </span>
        </div>}

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex h-6 items-center overflow-hidden rounded-[2px] border border-[#4a4d55] bg-[#1d1e21]">
            {(['SPLIT', '2D', '3D'] as const).map(m => (
              <button
                key={m}
                type="button"
                onClick={() => store.setViewportMode(m)}
                className={cn(
                  'h-6 border-l border-[#2e3036] px-2 text-[10px] last:border-l-0',
                  viewportMode === m ? 'bg-[#114c86] font-semibold text-white' : 'text-[#b2b5bd] hover:text-white',
                )}
              >
                {m === 'SPLIT' ? '2D+3D' : m}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => store.toggleGrid()}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-[2px] border ${activeTab.showGrid ? CAD_THEME.toolBtnActive : CAD_THEME.pillIdle}`}
            title="شبکه"
          >
            <Grid className="h-3 w-3" />
          </button>
          {radiusLimit > 0 && <form className="cad-radius" onSubmit={e=>{
            e.preventDefault();
            if (validRadius) store.roundCanvasRectangle(filletRadiusMm);
          }}>
            <label>شعاع <input type="number" dir="ltr" step="any" aria-label="شعاع چهار گوشه"
              aria-invalid={!validRadius} value={filletRadiusMm || ''}
              onChange={e=>setFilletRadiusMm(Number(e.target.value))}/> mm</label>
            <button type="submit" disabled={!validRadius}>گردکردن چهار گوشه</button>
            {!validRadius && <span role="alert">بیشتر از صفر و کمتر از {radiusLimit} میلی‌متر</span>}
          </form>}
          <select
            aria-label="دقت اسنپ"
            value={activeTab.snapMm}
            onChange={e => store.setSnapMm(Number(e.target.value))}
            className={`h-6 rounded-[2px] border px-1 font-mono text-[10px] ${CAD_THEME.inputBg}`}
          >
            <option value={1}>1mm</option>
            <option value={5}>5mm</option>
            <option value={10}>10mm</option>
          </select>
          {onInsertRow && (
            <button
              type="button"
              data-testid="shape-insert-to-project-btn"
              onClick={() => onInsertRow(convertShapeDocumentToStudioRow(doc))}
              className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 ${CAD_THEME.primaryCta}`}
            >
              <Send className="h-3 w-3" />
              <span>ارسال به پروژه استودیو</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 3-Column CAD Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[276px_minmax(0,1fr)_292px]">
        {/* Right Panel (in RTL): 60-Shape Library / CAD Drawing Tools */}
        <aside className={`flex min-h-0 flex-col border-l border-[#141517] ${CAD_THEME.panelBg}`}>
          <div className="grid shrink-0 grid-cols-2 border-b border-[#141517] bg-[#303237] text-[10.5px]">
            <button
              type="button"
              data-testid="shape-side-tab-library"
              onClick={() => setSidePane('LIBRARY')}
              className={cn(
                'border-b-2 py-1.5 font-semibold transition',
                sidePane === 'LIBRARY' ? 'border-[#2f7fe0] bg-[#28292d] text-white' : 'border-transparent text-[#9ca3af]',
              )}
            >
              بانک اشکال (۶۰)
            </button>
            <button
              type="button"
              data-testid="shape-side-tab-tools"
              onClick={() => setSidePane('TOOLS')}
              className={cn(
                'border-b-2 py-1.5 font-semibold transition',
                sidePane === 'TOOLS' ? 'border-[#2f7fe0] bg-[#28292d] text-white' : 'border-transparent text-[#9ca3af]',
              )}
            >
              ابزار طراحی
            </button>
          </div>

          {sidePane === 'LIBRARY' ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
              <div className="relative shrink-0">
                <Search className="pointer-events-none absolute right-2 top-2 h-3 w-3 text-[#7d818b]" />
                <input
                  type="search"
                  data-testid="shape-library-search"
                  value={libSearch}
                  onChange={e => setLibSearch(e.target.value)}
                  placeholder="جست‌وجوی شکل"
                  className={`h-7 w-full rounded-[2px] border pr-7 pl-2 text-[10.5px] focus:outline-none ${CAD_THEME.inputBg}`}
                />
              </div>

              <div className="flex shrink-0 flex-wrap gap-1">
                {CABINET_SHAPE_CATEGORIES.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    data-testid={`shape-cat-${c.id}`}
                    onClick={() => setLibCategory(c.id)}
                    className={cn(
                      'rounded-[2px] border px-1.5 py-0.5 text-[9.5px] transition',
                      libCategory === c.id ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
                    )}
                  >
                    {c.labelFa}
                  </button>
                ))}
              </div>

              <div data-testid="shape-library-grid" className="grid min-h-0 flex-1 grid-cols-2 content-start gap-1.5 overflow-y-auto pl-0.5">
                {filteredShapes.map(s => (
                  <div
                    key={s.id}
                    data-testid={`shape-card-${s.id}`}
                    className="flex flex-col gap-1 rounded-[2px] border border-[#3c3e45] bg-[#1f2024] p-1.5 transition hover:border-[#2f7fe0]"
                  >
                    <svg viewBox="0 0 80 50" className="h-10 w-full rounded-[1px] bg-[#18191c]">
                      <path
                        d={polyarcToSvgD(s.geom, p => ({ x: 40 + p.xMm * 56, y: 25 - p.yMm * 40 }), 48)}
                        fill="rgba(47,127,224,0.22)"
                        stroke="#5ca7f8"
                        strokeWidth={1.6}
                      />
                    </svg>
                    <div className="truncate text-[9.5px] font-medium text-[#e8e9ec]" title={s.nameFa}>
                      {s.nameFa}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => store.loadLibraryShapeToCanvas(s.id)}
                        className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] py-0.5 text-[9.5px] text-[#d4d6dc] hover:border-[#2f7fe0] hover:text-white"
                      >
                        در بوم
                      </button>
                      <button
                        type="button"
                        data-testid={`shape-copy-lib-${s.id}`}
                        onClick={() =>
                          store.copyShape({
                            nameFa: s.nameFa,
                            ...normalizePolyarc(scalePolyarcToBox(s.geom, s.defaultWidthMm, s.defaultHeightMm)),
                            sourceTabTitle: 'بانک اشکال',
                          })
                        }
                        className="rounded-[2px] border border-[#2f7fe0]/50 bg-[#114c86]/50 py-0.5 text-[9.5px] text-white hover:bg-[#114c86]"
                      >
                        کپی
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5 text-[10.5px]">
              {doc.kind === 'SHAPE_CANVAS' ? <>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">ویرایش مسیر</h3>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => store.addCanvasNode()} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>+ افزودن نقطه</button>
                  <button type="button" onClick={() => store.splitCanvasSegment()} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>تقسیم ضلع</button>
                  <button type="button" onClick={() => store.deleteCanvasNode()} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>حذف گره</button>
                  <button type="button" onClick={() => store.flattenCanvasArcs()} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>صاف کردن قوس‌ها</button>
                  <button type="button" onClick={() => store.mirrorCanvas('H')} className={`inline-flex h-6 items-center justify-center gap-1 rounded-[2px] border ${CAD_THEME.pillIdle}`}>
                    <FlipHorizontal2 className="h-3 w-3" /><span>قرینه افقی</span>
                  </button>
                  <button type="button" onClick={() => store.mirrorCanvas('V')} className={`inline-flex h-6 items-center justify-center gap-1 rounded-[2px] border ${CAD_THEME.pillIdle}`}>
                    <FlipVertical2 className="h-3 w-3" /><span>قرینه عمودی</span>
                  </button>
                  <button type="button" onClick={() => store.fitCanvasToMode('INSCRIBED')} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>مقیاس محاطی</button>
                  <button type="button" onClick={() => store.fitCanvasToMode('CIRCUMSCRIBED')} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>مقیاس محیطی</button>
                </div>
                <label className="flex cursor-pointer items-center gap-2 pt-1 text-[#b2b5bd]">
                  <input type="checkbox" checked={doc.canvasGeom.closed} onChange={() => store.toggleCanvasClosed()} className="accent-[#2f7fe0]" />
                  <span>مسیر بسته</span>
                </label>
              </section>

              <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
                <h3 className="font-semibold text-white">گردی گوشه</h3>
                <label className="flex items-center justify-between gap-2 text-[#b2b5bd]">
                  <span>شعاع (mm)</span>
                  <input
                    type="number"
                    min={10}
                    max={400}
                    value={filletRadiusMm}
                    onChange={e => setFilletRadiusMm(Math.max(10, Number(e.target.value) || 60))}
                    className={`h-6 w-20 rounded-[2px] border px-1.5 font-mono text-[10px] ${CAD_THEME.inputBg}`}
                    dir="ltr"
                  />
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => store.applyCanvasVertexFillet(filletRadiusMm, false)} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>گوشه محدب</button>
                  <button type="button" onClick={() => store.applyCanvasVertexFillet(filletRadiusMm, true)} className={`h-6 rounded-[2px] border ${CAD_THEME.pillIdle}`}>گوشه مقعر</button>
                </div>
              </section>

              {segInfo && (
                <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-white">ضلع انتخاب‌شده</h3>
                    <span dir="ltr" className="rounded-[2px] bg-[#114c86] px-1.5 py-0.5 font-mono text-[9.5px] text-white">
                      S{clampedSegIdx + 1}
                    </span>
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[#b2b5bd]">
                      <span>خیز</span>
                      <span dir="ltr" className="font-mono text-[#e8e9ec]">{segInfo.bulge.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-1.8}
                      max={1.8}
                      step={0.05}
                      value={segInfo.bulge}
                      onChange={e => store.updateCanvasSegmentBulge(clampedSegIdx, Number(e.target.value), false)}
                      className="w-full accent-[#2f7fe0]"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    <div className="rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] p-1.5">
                      <div className="text-[#7d818b]">شعاع</div>
                      <div dir="ltr" className="font-mono font-semibold text-white">
                        {segInfo.isArc ? `${Math.round(segInfo.radiusMm)} mm` : '∞'}
                      </div>
                    </div>
                    <div className="rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] p-1.5">
                      <div className="text-[#7d818b]">طول</div>
                      <div dir="ltr" className="font-mono font-semibold text-white">{Math.round(segInfo.lengthMm)} mm</div>
                    </div>
                  </div>
                </section>
              )}

              </> : <section className="space-y-3" data-testid="shape-host-properties">
                <h3 className="font-semibold text-white">{SHAPE_HOST_DEFAULTS[doc.kind].labelFa}</h3>
                {(['widthMm','heightMm','depthMm'] as const).map(field => <label key={doc.id + field + doc[field]}
                  className="flex items-center justify-between gap-2 text-xs">
                  {{widthMm:'عرض', heightMm:'ارتفاع', depthMm:'عمق'}[field]}
                  <input type="number" dir="ltr" min={1} defaultValue={doc[field]} className={`h-8 w-20 rounded border px-2 ${CAD_THEME.inputBg}`}
                    onKeyDown={e => {
                      if (e.key === 'Escape') e.currentTarget.value = String(doc[field]);
                      if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
                    }}
                    onBlur={e => {
                      const value = e.currentTarget.valueAsNumber;
                      if (Number.isFinite(value) && value >= 1 && value !== doc[field]) store.updateActiveDocMeta({[field]:value});
                      else e.currentTarget.value = String(doc[field]);
                    }}/>
                </label>)}
              </section>}
              {doc.kind === 'HOOD' && (
                <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
                  <h3 className="font-semibold text-white">قفل کابینت‌های کناری هود</h3>
                  <label className="flex cursor-pointer items-center justify-between text-[#b2b5bd]">
                    <span>قفل عرض کل مجموعه</span>
                    <input type="checkbox" checked={doc.fixedOverallWidth} onChange={e => store.updateActiveDocMeta({ fixedOverallWidth: e.target.checked })} className="accent-[#2f7fe0]" />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between text-[#b2b5bd]">
                    <span>قفل کابینت دیواری چپ</span>
                    <input type="checkbox" checked={doc.lockLeftCabinet} onChange={e => store.updateActiveDocMeta({ lockLeftCabinet: e.target.checked })} className="accent-[#2f7fe0]" />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between text-[#b2b5bd]">
                    <span>قفل کابینت دیواری راست</span>
                    <input type="checkbox" checked={doc.lockRightCabinet} onChange={e => store.updateActiveDocMeta({ lockRightCabinet: e.target.checked })} className="accent-[#2f7fe0]" />
                  </label>
                </section>
              )}
            </div>
          )}
        </aside>

        {/* Center Stage: 2D CAD SVG + 3D Canvas */}
        <main className={cn('grid min-h-0 min-w-0 gap-1 bg-[#141517] p-1', viewportMode === 'SPLIT' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1')}>
          {viewportMode !== '3D' && (
            <div className="flex min-h-0 min-w-0 flex-col border border-[#141517] bg-[#18191c]">
              <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#141517] bg-[#28292d] px-2 text-[10.5px]">
                <span className="font-semibold text-[#e8e9ec]">{SHAPE_HOST_DEFAULTS[doc.kind].viewLabelFa}</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setZoomPct(z => Math.max(40, z - 15))} className="rounded-[2px] p-0.5 text-[#b2b5bd] hover:bg-[#3d4047] hover:text-white" aria-label="کوچک‌نمایی"><ZoomOut className="h-3 w-3" /></button>
                  <span dir="ltr" className="w-9 text-center font-mono text-[10px] text-[#e8e9ec]">{zoomPct}%</span>
                  <button type="button" onClick={() => setZoomPct(z => Math.min(240, z + 15))} className="rounded-[2px] p-0.5 text-[#b2b5bd] hover:bg-[#3d4047] hover:text-white" aria-label="بزرگ‌نمایی"><ZoomIn className="h-3 w-3" /></button>
                </div>
              </div>

              <div className="relative min-h-[240px] flex-1 bg-[#18191c]">
                <svg ref={svgRef} viewBox="0 0 680 480" preserveAspectRatio="xMidYMid meet" className="block h-full w-full">
                  <defs>
                    <mask id={maskId}>
                      <rect x={0} y={0} width={680} height={480} fill="white" />
                      {subtractLayers.map(l => (
                        <path
                          key={l.id}
                          d={polyarcToSvgD(transformPolyarc(l.normGeom, l), w2s, svgMetrics.scale)}
                          fill="black"
                        />
                      ))}
                    </mask>
                    {intersectLayers.length > 0 && (
                      <clipPath id={clipId}>
                        {intersectLayers.map(l => (
                          <path
                            key={l.id}
                            d={polyarcToSvgD(transformPolyarc(l.normGeom, l), w2s, svgMetrics.scale)}
                          />
                        ))}
                      </clipPath>
                    )}
                  </defs>

                  {/* CAD Grid */}
                  {activeTab.showGrid && (
                    <g stroke={CAD_THEME.canvasGridMajor} strokeWidth={0.75} opacity={0.75}>
                      {Array.from({ length: 13 }, (_, idx) => {
                        const x = -2400 + idx * 400;
                        const a = w2s({ xMm: x, yMm: svgMetrics.minY });
                        const b = w2s({ xMm: x, yMm: svgMetrics.maxY });
                        return <line key={`gx-${x}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
                      })}
                      {Array.from({ length: 11 }, (_, idx) => {
                        const y = -1600 + idx * 400;
                        const a = w2s({ xMm: svgMetrics.minX, yMm: y });
                        const b = w2s({ xMm: svgMetrics.maxX, yMm: y });
                        return <line key={`gy-${y}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
                      })}
                    </g>
                  )}

                  {/* Masked Host Geometry */}
                  <g mask={`url(#${maskId})`} clipPath={intersectLayers.length > 0 ? `url(#${clipId})` : undefined}>
                    {doc.kind === 'SHAPE_CANVAS' ? (
                      <path
                        d={polyarcToSvgD(doc.canvasGeom, w2s, svgMetrics.scale)}
                        fill="rgba(47,127,224,0.22)"
                        stroke="#5ca7f8"
                        strokeWidth={2.2}
                      />
                    ) : (
                      (() => {
                        const tl = w2s({ xMm: -doc.widthMm / 2, yMm: svgMetrics.hostH / 2 });
                        const br = w2s({ xMm: doc.widthMm / 2, yMm: -svgMetrics.hostH / 2 });
                        return (
                          <g>
                            <rect
                              x={tl.x}
                              y={tl.y}
                              width={Math.max(2, br.x - tl.x)}
                              height={Math.max(2, br.y - tl.y)}
                              fill="rgba(47,127,224,0.20)"
                              stroke="#5ca7f8"
                              strokeWidth={2}
                            />
                            {doc.kind === 'COFFEE_BAR' && solved.coffeeBarShelves?.map(sh => {
                              if (sh.removed) return null;
                              const yS = w2s({ xMm: 0, yMm: sh.elevationMm - doc.heightMm / 2 }).y;
                              return (
                                <line key={sh.index} x1={tl.x + 8} y1={yS} x2={br.x - 8} y2={yS} stroke="#d89b38" strokeWidth={1.6} strokeDasharray="5 3" />
                              );
                            })}
                            {doc.kind === 'ISLAND' && solved.islandUnits?.map(u => {
                              const x0 = w2s({ xMm: u.xMinMm, yMm: 0 }).x;
                              return (
                                <line key={u.id} x1={x0} y1={tl.y + 4} x2={x0} y2={br.y - 4} stroke="#8a8e99" strokeWidth={1.2} strokeDasharray="4 3" />
                              );
                            })}
                            {doc.kind === 'HOOD' && (() => {
                              const mtl = w2s({ xMm: -HOOD_MOTOR_CLEARANCE.widthMm / 2, yMm: svgMetrics.hostH / 2 - 20 });
                              const mbr = w2s({ xMm: HOOD_MOTOR_CLEARANCE.widthMm / 2, yMm: svgMetrics.hostH / 2 - 20 - HOOD_MOTOR_CLEARANCE.depthMm });
                              return (
                                <rect
                                  x={mtl.x}
                                  y={mtl.y}
                                  width={Math.max(2, mbr.x - mtl.x)}
                                  height={Math.max(2, mbr.y - mtl.y)}
                                  fill="rgba(216,155,56,0.20)"
                                  stroke="#d89b38"
                                  strokeWidth={1.4}
                                  strokeDasharray="4 3"
                                />
                              );
                            })()}
                          </g>
                        );
                      })()
                    )}
                  </g>

                  {/* Interactive Layers */}
                  {visibleLayers.map(l => {
                    const wg = transformPolyarc(l.normGeom, l);
                    const stroke = OP_STROKE[l.op];
                    const selected = l.id === activeTab.selectedLayerId;
                    const ctr = w2s({ xMm: l.xMm, yMm: l.yMm });
                    return (
                      <g key={l.id}>
                        <path
                          d={polyarcToSvgD(wg, w2s, svgMetrics.scale)}
                          fill={l.op === 'ADD' || l.op === 'SUBTRACT' || l.op === 'INDEPENDENT' ? stroke : 'none'}
                          fillOpacity={l.op === 'SUBTRACT' ? 0.16 : l.op === 'ADD' ? 0.28 : 0.18}
                          stroke={stroke}
                          strokeWidth={selected ? 2.6 : 1.8}
                          strokeDasharray={l.op === 'SUBTRACT' ? '6 4' : l.op === 'INTERSECT' ? '3 3' : undefined}
                          style={{ cursor: l.locked ? 'not-allowed' : 'move' }}
                          onPointerDown={e => {
                            e.stopPropagation();
                            store.setSelectedLayerId(l.id);
                            if (l.locked) return;
                            const wp = getPointerWorld(e);
                            dragRef.current = { kind: 'LAYER', layerId: l.id, startX: wp.xMm, startY: wp.yMm, origX: l.xMm, origY: l.yMm };
                          }}
                        />
                        <text x={ctr.x} y={ctr.y - 10} textAnchor="middle" fill={stroke} fontSize={12} fontWeight={700}>
                          {SHAPE_OP_META[l.op].shortFa}
                        </text>
                      </g>
                    );
                  })}

                  {/* Canvas Polyarc Vertex Nodes & Bulge Handles */}
                  {doc.kind === 'SHAPE_CANVAS' && (
                    <g>
                      {Array.from({ length: segCount }, (_, i) => {
                        const a = doc.canvasGeom.nodes[i]!;
                        const b = doc.canvasGeom.nodes[(i + 1) % doc.canvasGeom.nodes.length]!;
                        const info = evalPolyarcSegment(a, b, doc.canvasGeom.segments[i]?.bulge ?? 0);
                        const h = w2s(info.midPt);
                        return (
                          <rect
                            key={`bulge-${i}`}
                            x={h.x - 5.5}
                            y={h.y - 5.5}
                            width={11}
                            height={11}
                            rx={1}
                            transform={`rotate(45 ${h.x} ${h.y})`}
                            fill={i === clampedSegIdx ? '#d89b38' : '#28292d'}
                            stroke="#d89b38"
                            strokeWidth={1.8}
                            style={{ cursor: 'move' }}
                            onPointerDown={e => {
                              e.stopPropagation();
                              store.setSelectedLayerId(null);
                              store.setSelectedSegIndex(i);
                              dragRef.current = { kind: 'BULGE', idx: i };
                            }}
                          />
                        );
                      })}
                      {doc.canvasGeom.nodes.map((n, ni) => {
                        const p = w2s(n);
                        return (
                          <circle
                            key={`node-${ni}`}
                            cx={p.x}
                            cy={p.y}
                            r={6}
                            fill={ni === activeTab.selectedVertexIndex ? '#2f7fe0' : '#28292d'}
                            stroke="#5ca7f8"
                            strokeWidth={1.8}
                            style={{ cursor: 'grab' }}
                            onPointerDown={e => {
                              e.stopPropagation();
                              store.setSelectedLayerId(null);
                              store.setSelectedVertexIndex(ni);
                              dragRef.current = { kind: 'NODE', idx: ni };
                            }}
                          />
                        );
                      })}
                    </g>
                  )}
                </svg>
              </div>

              <div className="flex h-8 shrink-0 items-center justify-between border-t border-[#141517] bg-[#28292d] px-2.5 text-[10px] text-[#b2b5bd]">
                <span>{doc.kind === 'SHAPE_CANVAS' ? `${Math.round(canvasBounds.widthMm)}×${Math.round(canvasBounds.heightMm)} mm` : `${doc.widthMm}×${svgMetrics.hostH} mm`}</span>
                <span dir="ltr" className="font-mono text-[#e8e9ec]">{cursorText}</span>
              </div>
            </div>
          )}

          {viewportMode !== '2D' && (
            <ShapeStudioCanvas3D
              doc={doc}
              explodePct={explodePct}
              showRemoved={showRemoved}
              onExplodeChange={store.setExplodePct}
              onShowRemovedChange={store.setShowRemoved}
            />
          )}
        </main>

        {/* Left Panel (in RTL): Layers + BOM + DFM + DXF */}
        <aside className={`flex min-h-0 flex-col border-r border-[#141517] ${CAD_THEME.panelBg}`}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5 text-[10.5px]">
            {/* Non-destructive Layers Stack */}
            <section className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-white">لایه‌ها</h3>
                <span dir="ltr" className="rounded-[2px] bg-[#36383e] px-1.5 py-0.5 font-mono text-[9.5px] text-[#d4d6dc]">
                  {1 + doc.layers.length}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-[2px] border border-[#3c3e45] bg-[#1f2024] px-2 py-1.5">
                <span className="font-semibold text-[#e8e9ec]">{SHAPE_HOST_DEFAULTS[doc.kind].labelFa} (پایه)</span>
                <span className="rounded-[2px] bg-[#36383e] px-1.5 py-0.5 text-[9px] text-[#b2b5bd]">اصلی</span>
              </div>

              <div data-testid="shape-layers-list" className="space-y-1">
                {doc.layers.map((l, idx) => {
                  const sel = l.id === activeTab.selectedLayerId;
                  return (
                    <div
                      key={l.id}
                      onClick={() => store.setSelectedLayerId(l.id)}
                      className={cn(
                        'cursor-pointer rounded-[2px] border p-1.5 transition',
                        sel ? 'border-[#2f7fe0] bg-[#114c86]/35' : 'border-[#3c3e45] bg-[#1f2024] hover:border-[#4a4d55]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-white">{l.nameFa}</div>
                          <div className="text-[9.5px] text-[#b2b5bd]">
                            {SHAPE_OP_META[l.op].labelFa} · <span dir="ltr" className="font-mono">{Math.round(l.widthMm)}×{Math.round(l.heightMm)}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button type="button" onClick={e => { e.stopPropagation(); store.reorderLayer(l.id, 'UP'); }} disabled={idx === 0} className="rounded-[2px] p-0.5 text-[#9ca3af] hover:bg-[#36383e] disabled:opacity-30" aria-label="بالا"><ArrowUp className="h-3 w-3" /></button>
                          <button type="button" onClick={e => { e.stopPropagation(); store.reorderLayer(l.id, 'DOWN'); }} disabled={idx === doc.layers.length - 1} className="rounded-[2px] p-0.5 text-[#9ca3af] hover:bg-[#36383e] disabled:opacity-30" aria-label="پایین"><ArrowDown className="h-3 w-3" /></button>
                          <button type="button" onClick={e => { e.stopPropagation(); store.duplicateLayer(l.id); }} className="rounded-[2px] p-0.5 text-[#9ca3af] hover:bg-[#36383e]" aria-label="کپی لایه"><Copy className="h-3 w-3" /></button>
                          <button type="button" onClick={e => { e.stopPropagation(); store.toggleLayerLock(l.id); }} className="rounded-[2px] p-0.5 text-[#9ca3af] hover:bg-[#36383e]" aria-label="قفل">{l.locked ? <Lock className="h-3 w-3 text-[#d89b38]" /> : <Unlock className="h-3 w-3" />}</button>
                          <button type="button" onClick={e => { e.stopPropagation(); store.toggleLayerVisibility(l.id); }} className="rounded-[2px] p-0.5 text-[#9ca3af] hover:bg-[#36383e]" aria-label="نمایش">{l.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}</button>
                          <button type="button" onClick={e => { e.stopPropagation(); store.deleteLayer(l.id); }} className="rounded-[2px] p-0.5 text-[#dc5b5b] hover:bg-[#36383e]" aria-label="حذف"><Trash2 className="h-3 w-3" /></button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Selected Layer Properties */}
            {selectedLayer && (
              <section className="space-y-2 border-t border-[#3c3e45] pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="truncate font-semibold text-white">{selectedLayer.nameFa}</h4>
                  <select
                    value={selectedLayer.op}
                    onChange={e => store.updateLayer(selectedLayer.id, { op: e.target.value as ShapeBooleanOp }, true)}
                    className={`h-6 rounded-[2px] border px-1 text-[10px] ${CAD_THEME.inputBg}`}
                  >
                    {(Object.keys(SHAPE_OP_META) as ShapeBooleanOp[]).map(op => (
                      <option key={op} value={op}>{SHAPE_OP_META[op].labelFa}</option>
                    ))}
                  </select>
                </div>
                <fieldset disabled={selectedLayer.locked} className="space-y-2 disabled:opacity-50">
                    <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                      {([
                        ['عرض (mm)', 'widthMm', 0.01],
                        ['ارتفاع (mm)', 'heightMm', 0.01],
                        ['X (mm)', 'xMm', undefined],
                        ['Y (mm)', 'yMm', undefined],
                        ['زاویه (°)', 'rotDeg', undefined],
                      ] as const).map(([label, key, min]) => {
                        const value = selectedLayer[key] ?? 0;
                        return (
                          <label key={key} className="space-y-0.5 text-[#b2b5bd]">
                            <span>{label}</span>
                            <input
                              key={[selectedLayer.id, key, value].join(':')}
                              type="number" dir="ltr" step="any" min={min}
                              defaultValue={value}
                              onKeyDown={e => {
                                if (e.key === 'Escape') e.currentTarget.value = String(value);
                                if (e.key === 'Enter' || e.key === 'Escape') {
                                  e.preventDefault();
                                  e.currentTarget.blur();
                                }
                              }}
                              onBlur={e => {
                                const next = e.currentTarget.valueAsNumber;
                                if (!Number.isFinite(next) || !e.currentTarget.validity.valid) {
                                  e.currentTarget.value = String(value);
                                } else if (next !== value) {
                                  store.updateLayer(selectedLayer.id, { [key]: next }, true);
                                }
                              }}
                              className="h-7 w-full rounded border border-[#535965] bg-[#202329] px-1 font-mono text-white"
                            />
                          </label>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] text-white">
                      {[-90, 90].map(delta => (
                        <button key={delta} type="button" dir="ltr" className="rounded bg-[#414650] py-1 hover:bg-[#53647b]"
                          onClick={() => store.updateLayer(selectedLayer.id, { rotDeg: ((selectedLayer.rotDeg ?? 0) + delta) % 360 }, true)}>
                          چرخش {delta}°
                        </button>
                      ))}
                      {(['H', 'V'] as const).map(axis => (
                        <button key={axis} type="button" className="rounded bg-[#414650] py-1 hover:bg-[#53647b]"
                          onClick={() => store.updateLayer(selectedLayer.id, { normGeom: mirrorPolyarc(selectedLayer.normGeom, axis) }, true)}>
                          {axis === 'H' ? 'قرینه افقی' : 'قرینه عمودی'}
                        </button>
                      ))}
                      <button type="button" className="col-span-2 rounded bg-[#32547a] py-1 hover:bg-[#416999]"
                        onClick={() => store.duplicateLayer(selectedLayer.id)}>کپی با جابه‌جایی ۴۰ میلی‌متر در X و Y</button>
                    </div>
                  </fieldset>
                </section>
            )}

            {/* DFM Validation */}
            <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-white">بررسی فنی (DFM)</h3>
                <span
                  data-testid="shape-dfm-status"
                  className={cn(
                    'inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[9.5px] font-semibold',
                    solved.status === 'OK'
                      ? 'bg-[#193822] text-[#5bb872]'
                      : solved.status === 'WARNING'
                        ? 'bg-[#3d2e14] text-[#d89b38]'
                        : 'bg-[#421f22] text-[#dc5b5b]',
                  )}
                >
                  {solved.status === 'OK' ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                  <span>{solved.status === 'OK' ? 'تأیید فنی' : solved.status === 'WARNING' ? 'هشدار' : 'خطا'}</span>
                </span>
              </div>
              {solved.issues.length > 0 && (
                solved.issues.map((iss, idx) => (
                  <div
                    key={`${iss.code}-${idx}`}
                    className={cn(
                      'rounded-[2px] border p-2 text-[10px]',
                      iss.severity === 'BLOCKED'
                        ? 'border-[#dc5b5b]/60 bg-[#421f22]/40 text-[#f3a6a6]'
                        : 'border-[#d89b38]/60 bg-[#3d2e14]/40 text-[#f5d08a]',
                    )}
                  >
                    {iss.message}
                  </div>
                ))
              )}
            </section>

            {/* Part Impact & BOM */}
            <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
              <h3 className="font-bold text-white">لیست برش و تغییرات قطعات</h3>
              <div data-testid="shape-bom-list" className="space-y-1">
                {solved.impacts.map((it, idx) => (
                  <div key={idx} className="rounded-[2px] border border-[#3c3e45] bg-[#1f2024] p-1.5 text-[10px]">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-semibold text-[#e8e9ec]">{it.partName}</span>
                      <span
                        className={cn(
                          'shrink-0 rounded-[2px] px-1 py-0.5 text-[9px] font-semibold',
                          it.kind === 'SUBTRACT'
                            ? 'bg-[#421f22] text-[#dc5b5b]'
                            : it.kind === 'ADD'
                              ? 'bg-[#193822] text-[#5bb872]'
                              : 'bg-[#36383e] text-[#d4d6dc]',
                        )}
                      >
                        {it.badge}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[#9ca3af]">{it.beforeText} → {it.afterText}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* DXF Export */}
            <section className="space-y-1.5 border-t border-[#3c3e45] pt-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-white">خروجی</h3>
                <button
                  type="button"
                  data-testid="shape-download-dxf-btn"
                  onClick={handleDownloadDxf}
                  className={`inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 text-[10px] ${CAD_THEME.primaryCta}`}
                >
                  <Download className="h-3 w-3" />
                  <span>دانلود DXF</span>
                </button>
              </div>

            </section>
          </div>
        </aside>
      </div>

      <ShapePasteModal
        open={pasteModalOpen}
        clipboard={clipboard}
        targetTabTitle={doc.titleFa}
        onConfirm={opts => {
          store.pasteShapeToActiveTab(opts);
          setPasteModalOpen(false);
        }}
        onClose={() => setPasteModalOpen(false)}
      />

      <OpenProjectTabModal
        open={projectModalOpen}
        onSelectPreset={presetId => {
          store.openProjectPresetAsTab(presetId);
          setProjectModalOpen(false);
        }}
        onSelectLocalProject={rec => {
          store.openExternalProjectAsTab({
            id: rec.id,
            titleFa: rec.projectTitle || rec.title,
            kind: 'COFFEE_BAR',
          });
          setProjectModalOpen(false);
        }}
        onSelectBuiltInSample={(sampleId, titleFa) => {
          store.openExternalProjectAsTab({
            id: sampleId,
            titleFa,
            kind: 'COFFEE_BAR',
          });
          setProjectModalOpen(false);
        }}
        onClose={() => setProjectModalOpen(false)}
      />
    </div>
  );
}
