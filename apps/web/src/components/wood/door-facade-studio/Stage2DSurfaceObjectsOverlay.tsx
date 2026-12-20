'use client';

import * as React from 'react';
import {
  type CncGrooveMachiningOp,
  type LightLinerElement,
  type ParametricAssemblySpec,
  type SolvedSurfacePlan,
  solveSurfaceSpec,
  type StaveSpec,
  type StaveSurfaceSpec,
  type SteelStripElement,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioFlatPanelSpec,
  type StudioRow,
  type SurfaceElement,
  type SurfaceOrientation,
  type SurfaceRefEdge,
  type SurfaceSpanMode,
} from '@warehouse-os/wood-engine';
import { Lightbulb, Minus, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDfmIssueFa } from './dfm-messages-fa';
import {
  isPartOrLayerLocked,
  parseSubPartFaceAddress,
  resolveRowOrStaveSurface,
  type StudioDisplayUnit,
  useStudioStore,
} from './studio-store';
import { StudioNumberInput } from './StudioNumberInput';

export interface SurfaceOverlayItem {
  id: string;
  source: 'ELEMENT' | 'CNC_GROOVE';
  kind: 'LIGHT_LINER' | 'STEEL_STRIP' | 'CNC_GROOVE';
  variant?: string;
  orientation: SurfaceOrientation;
  refEdge: SurfaceRefEdge;
  offsetMm: number;
  widthMm: number;
  depthMm: number;
  spanMode: SurfaceSpanMode;
  startMarginMm: number;
  endMarginMm: number;
  label?: string;
}

export function extractSurfaceOverlayItems(surface: StaveSurfaceSpec | null): SurfaceOverlayItem[] {
  if (!surface) return [];
  const items: SurfaceOverlayItem[] = [];
  for (const el of surface.surfaceElements ?? []) {
    if ((el as { hidden?: boolean }).hidden) continue;
    items.push({
      id: el.id,
      source: 'ELEMENT',
      kind: el.kind,
      variant: el.variant,
      orientation:
        el.orientation ?? (el.refEdge === 'LEFT' || el.refEdge === 'RIGHT' ? 'VERTICAL' : 'HORIZONTAL'),
      refEdge: el.refEdge,
      offsetMm: el.offsetMm,
      widthMm: el.widthMm,
      depthMm: el.depthMm,
      spanMode: el.spanMode ?? 'FULL_LENGTH',
      startMarginMm: el.startMarginMm ?? 0,
      endMarginMm: el.endMarginMm ?? 0,
      ...(el.label ? { label: el.label } : {}),
    });
  }
  for (const op of surface.machiningOperations ?? []) {
    if ((op as { hidden?: boolean }).hidden) continue;
    if (op.kind === 'CNC_GROOVE') {
      items.push({
        id: op.id,
        source: 'CNC_GROOVE',
        kind: 'CNC_GROOVE',
        orientation:
          op.orientation ?? (op.refEdge === 'LEFT' || op.refEdge === 'RIGHT' ? 'VERTICAL' : 'HORIZONTAL'),
        refEdge: op.refEdge,
        offsetMm: op.offsetMm,
        widthMm: op.widthMm,
        depthMm: op.depthMm,
        spanMode: op.spanMode ?? 'FULL_LENGTH',
        startMarginMm: op.startMarginMm ?? 0,
        endMarginMm: op.endMarginMm ?? 0,
        ...(op.label ? { label: op.label } : {}),
      });
    }
  }
  return items;
}

export function resolvePanelThicknessForRow(row: StudioRow, faceId: string | null, defaultThickness = 18): number {
  if (row.kind === 'FLAT_PANEL') {
    return (row.spec as StudioFlatPanelSpec).thicknessMm ?? defaultThickness;
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const cs = sp.columnSpec as { staves?: StaveSpec[]; thicknessMm?: number } | undefined;
    if (Array.isArray(cs?.staves)) {
      const st = cs.staves.find(s => s.id === faceId) ?? cs.staves[0];
      if (st?.thicknessMm) return st.thicknessMm;
    }
    if (typeof cs?.thicknessMm === 'number') return cs.thicknessMm;
  }
  if (row.kind === 'COMPOSITE_PROJECT') {
    const proj = row.spec as unknown as StudioCompositeProjectSpec;
    const addr = parseSubPartFaceAddress(faceId);
    const sub = proj.subItems?.find(s => s.subItemId === (addr.subItemId ?? faceId)) ?? proj.subItems?.[0];
    if (sub?.kind === 'FLAT_PANEL') {
      return (sub.spec as unknown as StudioFlatPanelSpec).thicknessMm ?? defaultThickness;
    }
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const addr = parseSubPartFaceAddress(faceId);
    const part = asm.parts?.find(p => p.partId === (addr.partId ?? faceId)) ?? asm.parts?.[0];
    if (part?.dimsMm?.thicknessMm) return part.dimsMm.thicknessMm;
  }
  return defaultThickness;
}

export function computeLiveSurfacePlan(params: {
  row: StudioRow;
  faceId: string | null;
  panelWidthMm: number;
  panelHeightMm: number;
  defaultThicknessMm: number;
  minRemainingWebMm?: number;
}): SolvedSurfacePlan {
  const { row, faceId, panelWidthMm, panelHeightMm, defaultThicknessMm, minRemainingWebMm } = params;
  const surface = resolveRowOrStaveSurface(row, faceId);
  const thicknessMm = resolvePanelThicknessForRow(row, faceId, defaultThicknessMm);
  return solveSurfaceSpec({
    faceId: faceId ?? 'face-main',
    panelWidthMm,
    panelHeightMm,
    panelThicknessMm: thicknessMm,
    minRemainingWebMm: minRemainingWebMm ?? 4,
    surface: surface ?? undefined,
  });
}

/**
 * Snaps a dragged offset to the studio snap grid (`snapToMm`) and clamps it to
 * the allowed span `[0, maxOffsetMm]`. A snap step of `<= 0` falls back to 0.1mm.
 * Result is rounded to 0.1mm to avoid floating point noise (e.g. 0.30000000004).
 */
export function snapDragOffsetMm(rawOffsetMm: number, snapStepMm: number, maxOffsetMm: number): number {
  const step = Number.isFinite(snapStepMm) && snapStepMm > 0 ? snapStepMm : 0.1;
  const max = Math.max(0, Number.isFinite(maxOffsetMm) ? maxOffsetMm : 0);
  const raw = Number.isFinite(rawOffsetMm) ? rawOffsetMm : 0;
  const snapped = Math.round(raw / step) * step;
  const clamped = Math.max(0, Math.min(max, snapped));
  return Math.round(clamped * 10) / 10;
}

export interface Stage2DSurfaceObjectsSvgLayerProps {
  row: StudioRow;
  faceId: string | null;
  panelWidthMm: number;
  panelHeightMm: number;
  finX: number;
  finY: number;
  scale: number;
  svgRef: React.RefObject<SVGSVGElement | null>;
  viewW: number;
  viewH: number;
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
}

export function Stage2DSurfaceObjectsSvgLayer({
  row,
  faceId,
  panelWidthMm,
  panelHeightMm,
  finX,
  finY,
  scale,
  svgRef,
  viewW,
  viewH,
  selectedObjectId,
  onSelectObject,
}: Stage2DSurfaceObjectsSvgLayerProps): React.JSX.Element {
  const updateSurfaceElement = useStudioStore(s => s.updateSurfaceElement);
  const upsertMachiningOperation = useStudioStore(s => s.upsertMachiningOperation);
  const snapToMm = useStudioStore(s => s.snapToMm);
  const draft = useStudioStore(s => s.draft);
  const notifyLockBlocked = useStudioStore(s => s.notifyLockBlocked);
  const defaultThicknessMm = useStudioStore(s => s.draft.projectDefaults.thicknessMm ?? 18);
  const minRemainingWebMm = useStudioStore(s => s.draft.workshopStandards?.minRemainingWebMm ?? 4);
  const isLocked = React.useMemo(
    () => isPartOrLayerLocked(draft, row.studioRowId, faceId),
    [draft, row.studioRowId, faceId],
  );

  const surface = React.useMemo(() => resolveRowOrStaveSurface(row, faceId), [row, faceId]);
  const items = React.useMemo(() => extractSurfaceOverlayItems(surface), [surface]);

  const surfacePlan = React.useMemo(
    () =>
      computeLiveSurfacePlan({
        row,
        faceId,
        panelWidthMm,
        panelHeightMm,
        defaultThicknessMm,
        minRemainingWebMm,
      }),
    [row, faceId, panelWidthMm, panelHeightMm, defaultThicknessMm, minRemainingWebMm],
  );

  const [dragState, setDragState] = React.useState<{
    item: SurfaceOverlayItem;
    startClientX: number;
    startClientY: number;
    initialOffsetMm: number;
    previewOffsetMm: number;
  } | null>(null);
  const dragStateRef = React.useRef(dragState);
  dragStateRef.current = dragState;

  const isDraggingActive = Boolean(dragState);

  React.useEffect(() => {
    if (!isDraggingActive) return;
    const onMove = (ev: PointerEvent) => {
      const cur = dragStateRef.current;
      if (!cur) return;
      const svgEl = svgRef.current;
      const rect = svgEl?.getBoundingClientRect();
      const pxToViewX = rect && rect.width > 0 ? viewW / rect.width : 1;
      const pxToViewY = rect && rect.height > 0 ? viewH / rect.height : 1;
      const dxSvg = (ev.clientX - cur.startClientX) * pxToViewX;
      const dySvg = (ev.clientY - cur.startClientY) * pxToViewY;
      const dxMm = dxSvg / Math.max(0.001, scale);
      const dyMm = dySvg / Math.max(0.001, scale);

      const it = cur.item;
      let deltaOffset = 0;
      if (it.orientation === 'VERTICAL') {
        deltaOffset = it.refEdge === 'RIGHT' ? -dxMm : dxMm;
      } else {
        deltaOffset = it.refEdge === 'BOTTOM' ? -dyMm : dyMm;
      }
      const crossSpan = it.orientation === 'VERTICAL' ? panelWidthMm : panelHeightMm;
      const maxOff = Math.max(0, crossSpan - it.widthMm);
      const nextOffset = snapDragOffsetMm(cur.initialOffsetMm + deltaOffset, snapToMm, maxOff);
      setDragState(prev => (prev ? { ...prev, previewOffsetMm: nextOffset } : null));
    };

    const onUp = () => {
      const cur = dragStateRef.current;
      setDragState(null);
      if (!cur) return;
      if (cur.item.source === 'ELEMENT') {
        updateSurfaceElement(row.studioRowId, faceId, cur.item.id, {
          offsetMm: cur.previewOffsetMm,
        });
      } else {
        const origOp = surface?.machiningOperations?.find(
          o => o.id === cur.item.id && o.kind === 'CNC_GROOVE',
        ) as CncGrooveMachiningOp | undefined;
        if (origOp) {
          upsertMachiningOperation(row.studioRowId, faceId, {
            ...origOp,
            offsetMm: cur.previewOffsetMm,
          });
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [
    isDraggingActive,
    svgRef,
    viewW,
    viewH,
    scale,
    panelWidthMm,
    panelHeightMm,
    row.studioRowId,
    faceId,
    surface,
    updateSurfaceElement,
    upsertMachiningOperation,
    snapToMm,
  ]);

  // Render FLUTED / KAF_TARASH parametric machining regions if present
  const flutedOps = (surface?.machiningOperations ?? []).filter(op => op.kind === 'FLUTED');

  return (
    <g data-testid="stage2d-surface-objects-svg-layer">
      {/* Parametric FLUTED preview lines */}
      {flutedOps.map(op => {
        if (op.kind !== 'FLUTED') return null;
        const fx = finX + op.margins.left * scale;
        const fy = finY + op.margins.top * scale;
        const fw = Math.max(2, (panelWidthMm - op.margins.left - op.margins.right) * scale);
        const fh = Math.max(2, (panelHeightMm - op.margins.top - op.margins.bottom) * scale);
        const isHoriz = op.orientation === 'HORIZONTAL';
        const count = op.lineCount ?? Math.max(3, Math.floor((isHoriz ? fh : fw) / 8));
        return (
          <g key={op.id} data-testid={`surface-fluted-op-${op.id}`} pointerEvents="none">
            {op.withFrame && (
              <rect
                x={fx}
                y={fy}
                width={fw}
                height={fh}
                fill="none"
                stroke="#38bdf8"
                strokeWidth={1}
                strokeDasharray="3 2"
              />
            )}
            {Array.from({ length: Math.min(40, count) }).map((_, idx) => {
              const frac = (idx + 1) / (Math.min(40, count) + 1);
              return isHoriz ? (
                <line
                  key={idx}
                  x1={fx}
                  y1={fy + frac * fh}
                  x2={fx + fw}
                  y2={fy + frac * fh}
                  stroke="#38bdf8"
                  strokeWidth={0.9}
                  opacity={0.65}
                />
              ) : (
                <line
                  key={idx}
                  x1={fx + frac * fw}
                  y1={fy}
                  x2={fx + frac * fw}
                  y2={fy + fh}
                  stroke="#38bdf8"
                  strokeWidth={0.9}
                  opacity={0.65}
                />
              );
            })}
          </g>
        );
      })}

      {/* Draggable Surface Objects & CNC Grooves */}
      {items.map(item => {
        const isDragging = dragState?.item.id === item.id;
        const effectiveOffset = isDragging ? dragState.previewOffsetMm : item.offsetMm;
        const isSelected = selectedObjectId === item.id;
        const isMargined = item.spanMode === 'MARGINED' || item.spanMode === 'CUSTOM_SPAN';
        const startM = isMargined ? item.startMarginMm : 0;
        const endM = isMargined ? item.endMarginMm : 0;

        let xMm = 0;
        let yMm = 0;
        let wMm = item.widthMm;
        let hMm = item.widthMm;
        let dimX1 = 0;
        let dimY1 = 0;
        let dimX2 = 0;
        let dimY2 = 0;

        if (item.orientation === 'VERTICAL') {
          xMm =
            item.refEdge === 'RIGHT'
              ? panelWidthMm - effectiveOffset - item.widthMm
              : effectiveOffset;
          yMm = startM;
          wMm = item.widthMm;
          hMm = Math.max(10, panelHeightMm - startM - endM);

          const edgeX = item.refEdge === 'RIGHT' ? finX + panelWidthMm * scale : finX;
          const objEdgeX =
            item.refEdge === 'RIGHT' ? finX + (xMm + wMm) * scale : finX + xMm * scale;
          const midY = finY + (yMm + hMm * 0.25) * scale;
          dimX1 = edgeX;
          dimX2 = objEdgeX;
          dimY1 = midY;
          dimY2 = midY;
        } else {
          xMm = startM;
          yMm =
            item.refEdge === 'BOTTOM'
              ? panelHeightMm - effectiveOffset - item.widthMm
              : effectiveOffset;
          wMm = Math.max(10, panelWidthMm - startM - endM);
          hMm = item.widthMm;

          const edgeY = item.refEdge === 'BOTTOM' ? finY + panelHeightMm * scale : finY;
          const objEdgeY =
            item.refEdge === 'BOTTOM' ? finY + (yMm + hMm) * scale : finY + yMm * scale;
          const midX = finX + (xMm + wMm * 0.25) * scale;
          dimX1 = midX;
          dimX2 = midX;
          dimY1 = edgeY;
          dimY2 = objEdgeY;
        }

        const sx = finX + xMm * scale;
        const sy = finY + yMm * scale;
        const sw = Math.max(4, wMm * scale);
        const sh = Math.max(4, hMm * scale);

        const fill =
          item.kind === 'LIGHT_LINER'
            ? '#fde047'
            : item.kind === 'STEEL_STRIP'
              ? item.variant === 'black'
                ? '#334155'
                : item.variant === 'silver'
                  ? '#e2e8f0'
                  : '#f59e0b'
              : '#0ea5e9';

        const isBlocked = surfacePlan.status === 'BLOCKED';

        return (
          <g
            key={item.id}
            data-testid={`surface-obj-${item.id}`}
            data-offset-mm={effectiveOffset}
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={e => {
              e.stopPropagation();
              onSelectObject(item.id);
              if (isLocked) {
                notifyLockBlocked();
                return;
              }
              setDragState({
                item,
                startClientX: e.clientX,
                startClientY: e.clientY,
                initialOffsetMm: item.offsetMm,
                previewOffsetMm: item.offsetMm,
              });
            }}
            onClick={e => {
              e.stopPropagation();
              onSelectObject(item.id);
            }}
          >
            <rect
              x={sx}
              y={sy}
              width={sw}
              height={sh}
              rx={1.5}
              fill={fill}
              fillOpacity={item.kind === 'CNC_GROOVE' ? 0.45 : 0.9}
              stroke={isBlocked ? '#fb7185' : isSelected ? '#38bdf8' : '#111827'}
              strokeWidth={isSelected ? 2 : 1}
            />

            {/* Exact Edge-Offset Dimension Callout Line */}
            <g data-testid={`surface-obj-dim-line-${item.id}`} pointerEvents="none">
              <line
                x1={dimX1}
                y1={dimY1}
                x2={dimX2}
                y2={dimY2}
                stroke="#38bdf8"
                strokeWidth={1.1}
                strokeDasharray="2 1"
              />
              <text
                x={(dimX1 + dimX2) / 2}
                y={(dimY1 + dimY2) / 2 - 4}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight={700}
                fill="#7dd3fc"
              >
                {Math.round(effectiveOffset * 10) / 10}mm
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

export interface Stage2DSurfaceObjectsBarProps {
  row: StudioRow;
  faceId: string | null;
  panelWidthMm: number;
  panelHeightMm: number;
  displayUnit: StudioDisplayUnit;
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
}

export function Stage2DSurfaceObjectsBar({
  row,
  faceId,
  panelWidthMm,
  panelHeightMm,
  selectedObjectId,
  onSelectObject,
}: Stage2DSurfaceObjectsBarProps): React.JSX.Element {
  const addSurfaceElement = useStudioStore(s => s.addSurfaceElement);
  const updateSurfaceElement = useStudioStore(s => s.updateSurfaceElement);
  const removeSurfaceElement = useStudioStore(s => s.removeSurfaceElement);
  const upsertMachiningOperation = useStudioStore(s => s.upsertMachiningOperation);
  const removeMachiningOperation = useStudioStore(s => s.removeMachiningOperation);
  const draft = useStudioStore(s => s.draft);
  const lockBlockedMessage = useStudioStore(s => s.lockBlockedMessage);
  const notifyLockBlocked = useStudioStore(s => s.notifyLockBlocked);
  const defaultThicknessMm = useStudioStore(s => s.draft.projectDefaults.thicknessMm ?? 18);
  const minRemainingWebMm = useStudioStore(s => s.draft.workshopStandards?.minRemainingWebMm ?? 4);
  const isLocked = React.useMemo(
    () => isPartOrLayerLocked(draft, row.studioRowId, faceId),
    [draft, row.studioRowId, faceId],
  );

  const surface = React.useMemo(() => resolveRowOrStaveSurface(row, faceId), [row, faceId]);
  const items = React.useMemo(() => extractSurfaceOverlayItems(surface), [surface]);

  const surfacePlan = React.useMemo(
    () =>
      computeLiveSurfacePlan({
        row,
        faceId,
        panelWidthMm,
        panelHeightMm,
        defaultThicknessMm,
        minRemainingWebMm,
      }),
    [row, faceId, panelWidthMm, panelHeightMm, defaultThicknessMm, minRemainingWebMm],
  );

  const selectedItem =
    items.find(i => i.id === selectedObjectId) ?? items[items.length - 1] ?? null;

  const makeUniqueId = (prefix: string): string => {
    const used = new Set(items.map(i => i.id));
    let n = 1;
    while (used.has(`${prefix}-${n}`)) n += 1;
    return `${prefix}-${n}`;
  };

  const handleAddLiner = () => {
    if (isLocked) {
      notifyLockBlocked();
      return;
    }
    const id = makeUniqueId('liner');
    const el: LightLinerElement = {
      id,
      kind: 'LIGHT_LINER',
      variant: 'recessed',
      orientation: 'VERTICAL',
      refEdge: 'LEFT',
      offsetMm: 10,
      widthMm: 18,
      depthMm: 8,
      spanMode: 'FULL_LENGTH',
      startMarginMm: 0,
      endMarginMm: 0,
    };
    addSurfaceElement(row.studioRowId, faceId, el);
    onSelectObject(id);
  };

  const handleAddSteelStrip = () => {
    if (isLocked) {
      notifyLockBlocked();
      return;
    }
    const id = makeUniqueId('steel');
    const el: SteelStripElement = {
      id,
      kind: 'STEEL_STRIP',
      variant: 'gold',
      mountMode: 'recessed',
      orientation: 'VERTICAL',
      refEdge: 'RIGHT',
      offsetMm: 20,
      widthMm: 10,
      depthMm: 3,
      spanMode: 'FULL_LENGTH',
      startMarginMm: 0,
      endMarginMm: 0,
    };
    addSurfaceElement(row.studioRowId, faceId, el);
    onSelectObject(id);
  };

  const handleAddCncGroove = () => {
    if (isLocked) {
      notifyLockBlocked();
      return;
    }
    const id = makeUniqueId('groove');
    const op: CncGrooveMachiningOp = {
      id,
      kind: 'CNC_GROOVE',
      orientation: 'VERTICAL',
      refEdge: 'LEFT',
      offsetMm: 30,
      widthMm: 10,
      depthMm: 5,
      spanMode: 'FULL_LENGTH',
      startMarginMm: 0,
      endMarginMm: 0,
    };
    upsertMachiningOperation(row.studioRowId, faceId, op);
    onSelectObject(id);
  };

  const updateActiveItem = (patch: Partial<SurfaceOverlayItem>) => {
    if (!selectedItem) return;
    if (isLocked) {
      notifyLockBlocked();
      return;
    }
    if (selectedItem.source === 'ELEMENT') {
      const nextOrientation = patch.orientation ?? selectedItem.orientation;
      let nextRefEdge = patch.refEdge ?? selectedItem.refEdge;
      if (patch.orientation && !patch.refEdge) {
        if (nextOrientation === 'VERTICAL' && (nextRefEdge === 'TOP' || nextRefEdge === 'BOTTOM')) {
          nextRefEdge = 'LEFT';
        } else if (nextOrientation === 'HORIZONTAL' && (nextRefEdge === 'LEFT' || nextRefEdge === 'RIGHT')) {
          nextRefEdge = 'TOP';
        }
      }
      updateSurfaceElement(row.studioRowId, faceId, selectedItem.id, {
        ...patch,
        orientation: nextOrientation,
        refEdge: nextRefEdge,
      } as Partial<SurfaceElement>);
    } else {
      const orig = surface?.machiningOperations?.find(
        o => o.id === selectedItem.id && o.kind === 'CNC_GROOVE',
      ) as CncGrooveMachiningOp | undefined;
      if (!orig) return;
      const nextOrientation = patch.orientation ?? selectedItem.orientation;
      let nextRefEdge = patch.refEdge ?? selectedItem.refEdge;
      if (patch.orientation && !patch.refEdge) {
        if (nextOrientation === 'VERTICAL' && (nextRefEdge === 'TOP' || nextRefEdge === 'BOTTOM')) {
          nextRefEdge = 'LEFT';
        } else if (nextOrientation === 'HORIZONTAL' && (nextRefEdge === 'LEFT' || nextRefEdge === 'RIGHT')) {
          nextRefEdge = 'TOP';
        }
      }
      upsertMachiningOperation(row.studioRowId, faceId, {
        ...orig,
        orientation: nextOrientation,
        refEdge: nextRefEdge,
        offsetMm: patch.offsetMm ?? orig.offsetMm,
        widthMm: patch.widthMm ?? orig.widthMm,
        depthMm: patch.depthMm ?? orig.depthMm,
        spanMode: patch.spanMode ?? orig.spanMode,
        startMarginMm: patch.startMarginMm ?? orig.startMarginMm,
        endMarginMm: patch.endMarginMm ?? orig.endMarginMm,
      });
    }
  };

  const deleteActiveItem = () => {
    if (!selectedItem) return;
    if (isLocked) {
      notifyLockBlocked();
      return;
    }
    if (selectedItem.source === 'ELEMENT') {
      removeSurfaceElement(row.studioRowId, faceId, selectedItem.id);
    } else {
      removeMachiningOperation(row.studioRowId, faceId, selectedItem.id);
    }
    onSelectObject(null);
  };

  const blockedIssues = surfacePlan.issues.filter(i => i.severity === 'BLOCKED');

  return (
    <div
      data-testid="surface-objects-palette"
      dir="rtl"
      className="space-y-1.5 rounded border border-[#3a3d45] bg-[#181a1f] p-2 text-[10.5px]"
    >
      {/* Palette Buttons + Live Remaining Web Status */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[#9ca3af]">عناصر سطحی (کشیدن و رهاکردن):</span>
          <button
            type="button"
            data-testid="palette-add-light-liner"
            onClick={handleAddLiner}
            className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-medium text-amber-200 hover:bg-amber-500/25"
          >
            <Lightbulb className="h-3 w-3" />
            <span>+ لاینر نوری</span>
          </button>
          <button
            type="button"
            data-testid="palette-add-steel-strip"
            onClick={handleAddSteelStrip}
            className="inline-flex items-center gap-1 rounded border border-slate-400/50 bg-slate-500/15 px-2 py-0.5 font-medium text-slate-200 hover:bg-slate-500/25"
          >
            <Sparkles className="h-3 w-3" />
            <span>+ نوار استیل</span>
          </button>
          <button
            type="button"
            data-testid="palette-add-cnc-groove"
            onClick={handleAddCncGroove}
            className="inline-flex items-center gap-1 rounded border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 font-medium text-sky-200 hover:bg-sky-500/25"
          >
            <Minus className="h-3 w-3" />
            <span>+ شیار CNC</span>
          </button>
        </div>

        {/* Remaining Web DFM Live Indicator */}
        <span
          data-testid="surface-remaining-web-status"
          data-status={surfacePlan.status}
          className={cn(
            'inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold',
            blockedIssues.length > 0
              ? 'border-rose-500/50 bg-rose-950/50 text-rose-300'
              : 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300',
          )}
        >
          {blockedIssues.length > 0 && <ShieldAlert className="h-3 w-3" />}
          <span>
            گوشت باقی‌مانده: {surfacePlan.remainingWebMm}mm (حداقل {minRemainingWebMm}mm) ·{' '}
            {surfacePlan.status === 'BLOCKED'
              ? 'خطای ساخت'
              : surfacePlan.status === 'WARNING'
                ? 'هشدار'
                : 'تأیید مهندسی'}
          </span>
        </span>
      </div>

      {lockBlockedMessage && (
        <div
          data-testid="surface-lock-blocked-banner"
          className="rounded border border-amber-500/45 bg-amber-950/40 px-2 py-1 text-[10px] text-amber-200"
        >
          {lockBlockedMessage}
        </div>
      )}

      {blockedIssues.length > 0 && (
        <div
          data-testid="surface-objects-dfm-error"
          className="rounded border border-rose-500/45 bg-rose-950/40 px-2 py-1 text-[10px] text-rose-200"
        >
          {blockedIssues.map((iss, idx) => (
            <div key={idx} data-issue-code={iss.code}>
              {formatDfmIssueFa(iss).detailFa}
            </div>
          ))}
        </div>
      )}

      {/* Quick selector chips for existing objects */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {items.map(it => (
            <button
              key={it.id}
              type="button"
              data-testid={`surface-obj-chip-${it.id}`}
              onClick={() => onSelectObject(it.id)}
              className={cn(
                'rounded border px-1.5 py-0.5 font-mono text-[10px] transition',
                selectedItem?.id === it.id
                  ? 'border-[#38bdf8] bg-[#0284c7]/30 text-white'
                  : 'border-[#3a3d45] bg-[#22252b] text-[#c4c9d4] hover:border-[#38bdf8]/50',
              )}
            >
              {it.kind === 'LIGHT_LINER'
                ? 'لاینر'
                : it.kind === 'STEEL_STRIP'
                  ? 'استیل'
                  : 'شیار'}{' '}
              ({it.id}: {it.widthMm}×{it.depthMm}mm @ {it.offsetMm}mm)
            </button>
          ))}
        </div>
      )}

      {/* Selected Object Inline Numeric Controls */}
      {selectedItem && (
        <div
          data-testid="surface-obj-inspector"
          className="grid grid-cols-2 gap-1.5 rounded border border-[#323640] bg-[#21242b] p-2 sm:grid-cols-6"
        >
          <div className="space-y-0.5">
            <label className="text-[9.5px] text-[#9ca3af]">جهت</label>
            <select
              aria-label="جهت عنصر سطحی"
              data-testid="surface-obj-orientation-select"
              value={selectedItem.orientation}
              onChange={e =>
                updateActiveItem({ orientation: e.target.value as SurfaceOrientation })
              }
              className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1 text-[10px] text-[#f3f4f6]"
            >
              <option value="VERTICAL">عمودی</option>
              <option value="HORIZONTAL">افقی</option>
            </select>
          </div>

          <div className="space-y-0.5">
            <label className="text-[9.5px] text-[#9ca3af]">لبه مرجع</label>
            <select
              aria-label="لبه مرجع عنصر سطحی"
              data-testid="surface-obj-refedge-select"
              value={selectedItem.refEdge}
              onChange={e => updateActiveItem({ refEdge: e.target.value as SurfaceRefEdge })}
              className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1 text-[10px] text-[#f3f4f6]"
            >
              {selectedItem.orientation === 'VERTICAL' ? (
                <>
                  <option value="LEFT">چپ</option>
                  <option value="RIGHT">راست</option>
                </>
              ) : (
                <>
                  <option value="TOP">بالا</option>
                  <option value="BOTTOM">پایین</option>
                </>
              )}
            </select>
          </div>

          <div className="space-y-0.5">
            <label className="text-[9.5px] text-[#9ca3af]">فاصله از لبه (mm)</label>
            <StudioNumberInput
              variant="raw"
              min={0}
              aria-label="فاصله از لبه"
              data-testid="surface-obj-offset-input"
              value={selectedItem.offsetMm}
              onCommit={n => updateActiveItem({ offsetMm: n })}
              className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1.5 font-mono text-[10.5px] text-[#f3f4f6]"
            />
          </div>

          <div className="space-y-0.5">
            <label className="text-[9.5px] text-[#9ca3af]">پهنا (mm)</label>
            <StudioNumberInput
              variant="raw"
              minExclusive={0}
              aria-label="پهنای عنصر"
              data-testid="surface-obj-width-input"
              value={selectedItem.widthMm}
              onCommit={n => updateActiveItem({ widthMm: n })}
              className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1.5 font-mono text-[10.5px] text-[#f3f4f6]"
            />
          </div>

          <div className="space-y-0.5">
            <label className="text-[9.5px] text-[#9ca3af]">عمق (mm)</label>
            <StudioNumberInput
              variant="raw"
              min={0}
              aria-label="عمق عنصر"
              data-testid="surface-obj-depth-input"
              value={selectedItem.depthMm}
              onCommit={n => updateActiveItem({ depthMm: n })}
              className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1.5 font-mono text-[10.5px] text-[#f3f4f6]"
            />
          </div>

          <div className="flex items-end gap-1">
            <select
              aria-label="حالت طولی عنصر"
              data-testid="surface-obj-spanmode-select"
              value={selectedItem.spanMode}
              onChange={e =>
                updateActiveItem({ spanMode: e.target.value as SurfaceSpanMode })
              }
              className="h-6 flex-1 rounded border border-[#454a54] bg-[#16181d] px-1 text-[10px] text-[#f3f4f6]"
            >
              <option value="FULL_LENGTH">سراسری</option>
              <option value="CUSTOM_SPAN">با حاشیه</option>
            </select>
            <button
              type="button"
              data-testid="surface-obj-delete-btn"
              title="حذف عنصر"
              onClick={deleteActiveItem}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/30"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>

          {selectedItem.kind !== 'CNC_GROOVE' && (
            <div className="space-y-0.5">
              <label className="text-[9.5px] text-[#9ca3af]">نوع / رنگ</label>
              <select
                aria-label="نوع یا رنگ عنصر"
                data-testid="surface-obj-variant-select"
                value={selectedItem.variant ?? (selectedItem.kind === 'LIGHT_LINER' ? 'recessed' : 'gold')}
                onChange={e => updateActiveItem({ variant: e.target.value })}
                className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1 text-[10px] text-[#f3f4f6]"
              >
                {selectedItem.kind === 'LIGHT_LINER' ? (
                  <>
                    <option value="recessed">توکار</option>
                    <option value="surface">روکار</option>
                  </>
                ) : (
                  <>
                    <option value="gold">طلایی</option>
                    <option value="silver">نقره‌ای</option>
                    <option value="black">مشکی</option>
                  </>
                )}
              </select>
            </div>
          )}

          {(selectedItem.spanMode === 'CUSTOM_SPAN' || selectedItem.spanMode === 'MARGINED') && (
            <>
              <div className="space-y-0.5">
                <label className="text-[9.5px] text-[#9ca3af]">حاشیه شروع (mm)</label>
                <StudioNumberInput
                  variant="raw"
                  min={0}
                  aria-label="حاشیه شروع"
                  data-testid="surface-obj-startmargin-input"
                  value={selectedItem.startMarginMm}
                  onCommit={n => updateActiveItem({ startMarginMm: n })}
                  className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1.5 font-mono text-[10.5px] text-[#f3f4f6]"
                />
              </div>
              <div className="space-y-0.5">
                <label className="text-[9.5px] text-[#9ca3af]">حاشیه پایان (mm)</label>
                <StudioNumberInput
                  variant="raw"
                  min={0}
                  aria-label="حاشیه پایان"
                  data-testid="surface-obj-endmargin-input"
                  value={selectedItem.endMarginMm}
                  onCommit={n => updateActiveItem({ endMarginMm: n })}
                  className="h-6 w-full rounded border border-[#454a54] bg-[#16181d] px-1.5 font-mono text-[10.5px] text-[#f3f4f6]"
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
