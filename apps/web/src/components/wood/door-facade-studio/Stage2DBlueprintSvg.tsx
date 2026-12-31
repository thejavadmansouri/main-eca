'use client';

import * as React from 'react';
import { BlueprintMeasure } from './BlueprintMeasure';
import {
  type CompiledStudioRow,
  type DfmIssue,
  type EdgeCode,
  type FaceCanvas,
  type FaceZone,
  type ParametricAssemblySpec,
  type ResolvedFaceCanvas,
  type ResolvedFaceZone,
  resolveZoneLock,
  solveFaceCanvas,
  solveFaceFeatures,
  solvePositiveVolumes,
  type StaveSpec,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioCurveArchRowSpec,
  type StudioFlatPanelSpec,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';
import { formatDfmIssueFa } from './dfm-messages-fa';
import {
  isParametricPartHiddenInScene,
  isRowHiddenInScene,
  isScenePartHidden,
} from './scene-visibility';
import { normalizeNumericText } from './StudioNumberInput';
import {
  resolveEffectiveDoorVisuals,
  resolveRowDoublingVisuals,
  resolveRowOrFaceMiterVisuals,
} from './catalog-model-canvas';
import { formatDoublingSummary } from './DoublingPicker';
import {
  Stage2DSurfaceObjectsBar,
  Stage2DSurfaceObjectsSvgLayer,
} from './Stage2DSurfaceObjectsOverlay';
import {
  PARAMETRIC_FACE_KEYS,
  resolveParametricFaceKey,
} from './scene-part-labels';
import {
  isPartOrLayerLocked,
  parseSubPartFaceAddress,
  resolveRowFaceCanvas,
  resolveRowFaceFeatures,
  resolveRowPositiveVolumes,
  type StudioDisplayUnit,
  useStudioStore,
} from './studio-store';

export interface Stage2DBlueprintSvgProps {
  row: StudioRow | null;
  compiledRow: CompiledStudioRow | null;
  activeFaceId: string | null;
  activeZoneId: string | null;
  onSelectZone: (zoneId: string | null) => void;
  displayUnit: StudioDisplayUnit;
  className?: string;
  fitViewport?: boolean;
  /** The host already provides dimensions, edge settings and surface controls. */
  compact?: boolean;
}

function fmtDim(mm: number, unit: StudioDisplayUnit, fixedTenths = false): string {
  if (unit === 'cm') {
    const cm = Math.round((mm / 10) * 100) / 100;
    return `${cm} cm`;
  }
  const rounded = Math.round(mm * 10) / 10;
  if (fixedTenths) {
    return `${rounded.toFixed(1)} mm`;
  }
  return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)} mm`;
}

function toInputValue(mm: number, unit: StudioDisplayUnit): string {
  if (unit === 'cm') {
    return String(Math.round((mm / 10) * 100) / 100);
  }
  return String(Math.round(mm * 10) / 10);
}

export function extractRawFaceCanvas(row: StudioRow, activeFaceId: string | null | undefined): FaceCanvas | null {
  if (row.kind === 'FLAT_PANEL') {
    return (row.spec as StudioFlatPanelSpec).canvas ?? null;
  }
  if (row.kind === 'CURVE_ARCH') {
    const curveSpec = (row.spec as StudioCurveArchRowSpec).curveArchSpec as
      | { canvas?: FaceCanvas }
      | undefined;
    return curveSpec?.canvas ?? null;
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const colSpec = sp.columnSpec as
      | {
          faces?: FaceCanvas[];
          strips?: Array<{ id: string; canvas?: FaceCanvas }>;
          staves?: StaveSpec[];
        }
      | undefined;
    if (activeFaceId) {
      if (sp.faceOverrides?.[activeFaceId]?.canvas) {
        return sp.faceOverrides[activeFaceId]!.canvas!;
      }
      if (sp.faceOverrides) {
        const byOverrideFaceId = Object.values(sp.faceOverrides).find(
          ov => ov.faceId === activeFaceId && ov.canvas,
        );
        if (byOverrideFaceId?.canvas) return byOverrideFaceId.canvas;
      }
      const idxMatch = /^face-(\d+)$/.exec(activeFaceId) ?? /^F(\d+)$/.exec(activeFaceId);
      const idx = idxMatch ? Number(idxMatch[1]) - (activeFaceId.startsWith('F') ? 1 : 0) : -1;
      if (colSpec?.staves) {
        const byId = colSpec.staves.find(s => s.id === activeFaceId);
        if (byId) {
          const surfCanvas = (byId.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas;
          return byId.canvas ?? surfCanvas ?? null;
        }
        if (idx >= 0 && colSpec.staves[idx]) {
          const cand = colSpec.staves[idx]!;
          const surfCanvas = (cand.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas;
          return cand.canvas ?? surfCanvas ?? null;
        }
      }
      if (idx >= 0 && sp.faceOverrides) {
        for (const altKey of [`face-${idx}`, `F${idx + 1}`]) {
          const ov = sp.faceOverrides[altKey];
          if (
            ov?.canvas &&
            (!ov.faceId || ov.faceId === activeFaceId || ov.faceId === `face-${idx}` || ov.faceId === `F${idx + 1}`)
          ) {
            return ov.canvas;
          }
        }
      }
      if (colSpec?.faces) {
        const found = colSpec.faces.find(f => f.faceId === activeFaceId);
        if (found) return found;
        if (idx >= 0 && colSpec.faces[idx]) {
          const candidate = colSpec.faces[idx]!;
          if (
            !candidate.faceId ||
            candidate.faceId === activeFaceId ||
            candidate.faceId === `face-${idx}` ||
            candidate.faceId === `F${idx + 1}`
          ) {
            return candidate;
          }
        }
      }
      if (colSpec?.strips) {
        const strip = colSpec.strips.find(s => s.id === activeFaceId);
        if (strip?.canvas) return strip.canvas;
      }
      return null;
    }
    if (colSpec?.staves?.[0]) {
      const first = colSpec.staves[0];
      const surfCanvas = (first.surface as { faceCanvas?: FaceCanvas } | undefined)?.faceCanvas;
      return first.canvas ?? surfCanvas ?? null;
    }
    return colSpec?.faces?.[0] ?? null;
  }
  if (row.kind === 'COMPOSITE_PROJECT' || row.kind === 'PARAMETRIC_ASSEMBLY') {
    return resolveRowFaceCanvas(row, activeFaceId);
  }
  return null;
}

function getSvgPoint(
  svg: SVGSVGElement | null,
  clientX: number,
  clientY: number,
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  if (!svg) return { x: 0, y: 0 };
  // Account for letterboxing and the stage zoom transform during pointer edits.
  const matrix = svg.getScreenCTM?.();
  if (matrix) {
    return new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  }
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * viewW,
    y: ((clientY - rect.top) / rect.height) * viewH,
  };
}

function cloneCanvas(c: FaceCanvas): FaceCanvas {
  return JSON.parse(JSON.stringify(c)) as FaceCanvas;
}

function adjustCanvasDivider(
  canvas: FaceCanvas,
  solvedZones: readonly ResolvedFaceZone[],
  innerSpanMm: number,
  dividerIdx: number,
  deltaMm: number,
): FaceCanvas {
  const next = cloneCanvas(canvas);
  const zA = next.zones[dividerIdx];
  const zB = next.zones[dividerIdx + 1];
  if (!zA || !zB) return next;

  const lockA = resolveZoneLock(zA.size).lockMode;
  const lockB = resolveZoneLock(zB.size).lockMode;
  if (lockA !== 'UNLOCKED' || lockB !== 'UNLOCKED') {
    return next;
  }

  const usableSpan = Math.max(20, innerSpanMm - Math.max(0, next.zones.length - 1) * next.dividerMm);
  const sA = solvedZones[dividerIdx];
  const sB = solvedZones[dividerIdx + 1];
  const curSpanA = next.split === 'VERTICAL' ? (sA?.heightMm ?? usableSpan / 2) : (sA?.widthMm ?? usableSpan / 2);
  const curSpanB = next.split === 'VERTICAL' ? (sB?.heightMm ?? usableSpan / 2) : (sB?.widthMm ?? usableSpan / 2);

  const minZoneMm = 10;
  const clampedDelta = Math.max(-(curSpanA - minZoneMm), Math.min(curSpanB - minZoneMm, deltaMm));

  if (zA.size.unit === 'MM' && zB.size.unit === 'MM') {
    zA.size.value = Math.round((curSpanA + clampedDelta) * 10) / 10;
    zB.size.value = Math.round((curSpanB - clampedDelta) * 10) / 10;
  } else if (zA.size.unit === 'PERCENT' && zB.size.unit === 'PERCENT') {
    const pctA = ((curSpanA + clampedDelta) / usableSpan) * 100;
    const pctB = ((curSpanB - clampedDelta) / usableSpan) * 100;
    zA.size.value = Math.round(pctA * 100) / 100;
    zB.size.value = Math.round(pctB * 100) / 100;
  } else if (zA.size.unit === 'FLEX' && zB.size.unit === 'FLEX') {
    const totalWeight = zA.size.weight + zB.size.weight;
    const totalSpan = Math.max(1, curSpanA + curSpanB);
    const newFracA = Math.min(0.95, Math.max(0.05, (curSpanA + clampedDelta) / totalSpan));
    zA.size.weight = Math.round(totalWeight * newFracA * 1000) / 1000;
    zB.size.weight = Math.round(totalWeight * (1 - newFracA) * 1000) / 1000;
  } else if (zA.size.unit === 'MM') {
    zA.size.value = Math.round((curSpanA + clampedDelta) * 10) / 10;
  } else if (zB.size.unit === 'MM') {
    zB.size.value = Math.round((curSpanB - clampedDelta) * 10) / 10;
  }
  return next;
}

export function Stage2DBlueprintSvg({
  row: rowProp,
  compiledRow: compiledRowProp,
  activeFaceId,
  activeZoneId,
  onSelectZone,
  displayUnit,
  className,
  fitViewport = false,
  compact = false,
}: Stage2DBlueprintSvgProps): React.JSX.Element {
  const storeRow = useStudioStore(s =>
    rowProp ? s.draft.rows.find(r => r.studioRowId === rowProp.studioRowId) : undefined,
  );
  const storeCompiledRow = useStudioStore(s =>
    compiledRowProp
      ? s.compiledPlan.rows.find(r => r.studioRowId === compiledRowProp.studioRowId)
      : undefined,
  );
  const row = storeRow ?? rowProp;
  const compiledRow = storeCompiledRow ?? compiledRowProp;
  const draft = useStudioStore(s => s.draft);
  const updateRow = useStudioStore(s => s.updateRow);
  const updateFaceCanvas = useStudioStore(s => s.updateFaceCanvas);
  const updateDirectMargins = useStudioStore(s => s.updateDirectMargins);
  const notifyLockBlocked = useStudioStore(s => s.notifyLockBlocked);
  const activeEdgeCode = useStudioStore(s => s.activeEdgeCode);
  const setActiveEdge = useStudioStore(s => s.setActiveEdge);
  const showGrid = useStudioStore(s => s.showGrid);
  const snapStep = useStudioStore(s => s.snapToMm);
  const projectDefaults = useStudioStore(s => s.draft.projectDefaults);
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  const [editingField, setEditingField] = React.useState<'width' | 'height' | null>(null);
  const [editDraftValue, setEditDraftValue] = React.useState('');
  const [editingMarginSide, setEditingMarginSide] = React.useState<
    'top' | 'bottom' | 'left' | 'right' | null
  >(null);
  const [marginDraftCm, setMarginDraftCm] = React.useState('');
  const [selectedSurfaceObjId, setSelectedSurfaceObjId] = React.useState<string | null>(null);

  const [dragCanvasState, setDragCanvasState] = React.useState<{
    kind: 'margin-top' | 'margin-bottom' | 'margin-left' | 'margin-right' | 'divider';
    dividerIndex?: number;
    startSvgX: number;
    startSvgY: number;
    initialCanvas: FaceCanvas;
    previewCanvas: FaceCanvas;
    initialSolvedZones: ResolvedFaceZone[];
    innerSpanMm: number;
  } | null>(null);

  // Pick primary BOM component (matching activeFaceId / composite subItem / parametric part)
  const targetBom = React.useMemo(() => {
    if (!compiledRow) return null;
    const components = compiledRow.bomItems.filter(b => b.partKind === 'COMPONENT');
    if (activeFaceId) {
      const addr = parseSubPartFaceAddress(activeFaceId);
      const byFace = components.find(b => b.faceId === activeFaceId);
      if (byFace) return byFace;
      if (addr.subItemId) {
        const bySub = components.find(
          b =>
            b.partKey === `sub-${addr.subItemId}` ||
            b.partKey.startsWith(`${addr.subItemId}-`) ||
            (addr.faceKey ? b.faceId === addr.faceKey && b.partKey.startsWith(`${addr.subItemId}-`) : false),
        );
        if (bySub) return bySub;
      }
      if (addr.partId) {
        const byPart = components.find(
          b => b.partId.includes(addr.partId!) || b.partKey === addr.partId,
        );
        if (byPart) return byPart;
      }
    }
    return components[0] ?? compiledRow.bomItems[0] ?? null;
  }, [compiledRow, activeFaceId]);

  const resolvedCanvasFromEngine: ResolvedFaceCanvas | null = React.useMemo(() => {
    if (!compiledRow) return null;
    if (activeFaceId) {
      const matched = compiledRow.resolvedFaceCanvases.find(c => c.faceId === activeFaceId);
      if (matched) return matched;
      if (row?.kind === 'COMPOSITE_PROJECT' || row?.kind === 'PARAMETRIC_ASSEMBLY') {
        const addr = parseSubPartFaceAddress(activeFaceId);
        if (addr.subItemId) {
          const bySub = compiledRow.resolvedFaceCanvases.find(
            c =>
              c.faceId === addr.subItemId ||
              (addr.faceKey ? c.faceId === addr.faceKey && Boolean(c.partId?.includes(addr.subItemId!)) : false) ||
              Boolean(c.partId?.includes(addr.subItemId!)),
          );
          if (bySub) return bySub;
        }
        if (addr.partId) {
          const byPart = compiledRow.resolvedFaceCanvases.find(
            c => Boolean(c.partId?.includes(addr.partId!)) && (!addr.faceKey || c.faceId === addr.faceKey),
          );
          if (byPart) return byPart;
        }
        if (targetBom) {
          const byBomPart = compiledRow.resolvedFaceCanvases.find(c => c.partId === targetBom.partId);
          if (byBomPart) return byBomPart;
        }
      } else if (targetBom && targetBom.faceId === activeFaceId) {
        const byBomPart = compiledRow.resolvedFaceCanvases.find(c => c.partId === targetBom.partId);
        if (byBomPart) return byBomPart;
      }
      return null;
    }
    if (targetBom) {
      const matched = compiledRow.resolvedFaceCanvases.find(c => c.partId === targetBom.partId);
      if (matched) return matched;
    }
    return compiledRow.resolvedFaceCanvases[0] ?? null;
  }, [compiledRow, activeFaceId, targetBom, row?.kind]);

  const rawCanvas = React.useMemo(
    () => (row ? extractRawFaceCanvas(row, activeFaceId ?? resolvedCanvasFromEngine?.faceId ?? null) : null),
    [row, activeFaceId, resolvedCanvasFromEngine],
  );

  const visualRow = React.useMemo(() => {
    if (row?.kind !== 'COLUMN' || !targetBom?.faceId) return row;
    const face = (row.spec as StudioColumnRowSpec).faceOverrides?.[targetBom.faceId];
    return { ...row, options: { ...row.options, ...face?.panelOptions, ...rawCanvas?.options } };
  }, [row, targetBom, rawCanvas]);
  const doorVisuals = React.useMemo(
    () => resolveEffectiveDoorVisuals(visualRow, projectDefaults),
    [visualRow, projectDefaults],
  );

  const finishedDims = React.useMemo(() => {
    if (targetBom) return targetBom.finishedDims;
    if (resolvedCanvasFromEngine) {
      return {
        widthMm: resolvedCanvasFromEngine.faceWidthMm,
        heightMm: resolvedCanvasFromEngine.faceHeightMm,
      };
    }
    if (row?.kind === 'FLAT_PANEL') {
      const sp = row.spec as StudioFlatPanelSpec;
      return { widthMm: sp.widthMm ?? 400, heightMm: sp.heightMm ?? 700 };
    }
    if (row?.kind === 'COMPOSITE_PROJECT') {
      const proj = row.spec as unknown as StudioCompositeProjectSpec;
      const addr = parseSubPartFaceAddress(activeFaceId);
      const sub = proj.subItems?.find(s => s.subItemId === (addr.subItemId ?? activeFaceId)) ?? proj.subItems?.[0];
      if (sub?.kind === 'FLAT_PANEL') {
        const sp = sub.spec as unknown as StudioFlatPanelSpec;
        return { widthMm: sp.widthMm ?? 400, heightMm: sp.heightMm ?? 700 };
      }
    }
    if (row?.kind === 'PARAMETRIC_ASSEMBLY') {
      const asm = row.spec as unknown as ParametricAssemblySpec;
      const addr = parseSubPartFaceAddress(activeFaceId);
      const part = asm.parts?.find(p => p.partId === (addr.partId ?? activeFaceId)) ?? asm.parts?.[0];
      if (part) {
        return { widthMm: part.dimsMm.widthMm, heightMm: part.dimsMm.heightMm };
      }
    }
    if (row?.kind === 'COLUMN') {
      const colSp = (row.spec as StudioColumnRowSpec).columnSpec as
        | { kind?: string; widthMm?: number; heightMm?: number; staves?: StaveSpec[] }
        | undefined;
      if (colSp?.staves?.length) {
        const st = colSp.staves.find(s => s.id === activeFaceId) ?? colSp.staves[0]!;
        return { widthMm: st.widthMm, heightMm: st.heightMm };
      }
      if (colSp?.kind === 'RECT_FILLETED' && colSp.widthMm && colSp.heightMm) {
        return { widthMm: colSp.widthMm, heightMm: colSp.heightMm };
      }
    }
    return { widthMm: 400, heightMm: 700 };
  }, [targetBom, resolvedCanvasFromEngine, row, activeFaceId]);

  const cutDims = targetBom?.cutDims ?? finishedDims;

  const liveCanvasSolve = React.useMemo(() => {
    if (!dragCanvasState) return null;
    return solveFaceCanvas(dragCanvasState.previewCanvas, finishedDims);
  }, [dragCanvasState, finishedDims]);

  const fallbackCanvasSolve = React.useMemo(() => {
    if (resolvedCanvasFromEngine || !doorVisuals.fallbackCanvas) return null;
    const solved = solveFaceCanvas(doorVisuals.fallbackCanvas, finishedDims);
    return solved.status !== 'BLOCKED' ? solved : null;
  }, [resolvedCanvasFromEngine, doorVisuals.fallbackCanvas, finishedDims]);

  const faceFeaturesList = React.useMemo(
    () =>
      row
        ? resolveRowFaceFeatures(row, activeFaceId ?? resolvedCanvasFromEngine?.faceId ?? null).filter(
            f => !(f as { hidden?: boolean }).hidden,
          )
        : [],
    [row, activeFaceId, resolvedCanvasFromEngine],
  );

  const solvedFaceFeatures = React.useMemo(() => {
    if (faceFeaturesList.length === 0) return null;
    const thicknessMm = targetBom?.thicknessMm ?? projectDefaults.thicknessMm ?? 18;
    return solveFaceFeatures({
      panelWidthMm: finishedDims.widthMm,
      panelHeightMm: finishedDims.heightMm,
      panelThicknessMm: thicknessMm,
      features: faceFeaturesList,
    });
  }, [faceFeaturesList, finishedDims, targetBom?.thicknessMm, projectDefaults.thicknessMm]);

  const positiveVolumesList = React.useMemo(
    () =>
      row
        ? resolveRowPositiveVolumes(row, activeFaceId ?? resolvedCanvasFromEngine?.faceId ?? null).filter(
            v => !v.hidden,
          )
        : [],
    [row, activeFaceId, resolvedCanvasFromEngine],
  );

  const solvedPositiveVolumes = React.useMemo(() => {
    if (positiveVolumesList.length === 0) return null;
    const thicknessMm = targetBom?.thicknessMm ?? projectDefaults.thicknessMm ?? 18;
    return solvePositiveVolumes({
      panelWidthMm: finishedDims.widthMm,
      panelHeightMm: finishedDims.heightMm,
      panelThicknessMm: thicknessMm,
      volumes: positiveVolumesList,
    });
  }, [positiveVolumesList, finishedDims, targetBom?.thicknessMm, projectDefaults.thicknessMm]);

  // Eye (display only): hide the drawn part when its row, layer or own eye is off.
  const isDrawnPartHiddenInScene = React.useMemo(() => {
    if (!row) return false;
    if (isRowHiddenInScene(draft, row)) return true;
    if (row.kind === 'PARAMETRIC_ASSEMBLY') {
      const asm = row.spec as unknown as ParametricAssemblySpec;
      const addr = parseSubPartFaceAddress(activeFaceId);
      const part = asm.parts?.find(p => p.partId === addr.partId) ?? asm.parts?.[0];
      return isParametricPartHiddenInScene(draft, row, part);
    }
    return isScenePartHidden(draft, row, targetBom?.partKey ?? null, targetBom?.partId ?? null);
  }, [draft, row, activeFaceId, targetBom?.partKey, targetBom?.partId]);

  const effectiveCanvas =
    liveCanvasSolve && liveCanvasSolve.status !== 'BLOCKED'
      ? liveCanvasSolve
      : (resolvedCanvasFromEngine ?? fallbackCanvasSolve);
  const isTargetFaceLocked = React.useMemo(
    () => !!row && isPartOrLayerLocked(draft, row.studioRowId, activeFaceId ?? effectiveCanvas?.faceId ?? null),
    [draft, row, activeFaceId, effectiveCanvas?.faceId],
  );
  if (!row || !compiledRow) {
    return (
      <div
        data-testid="stage2d-blueprint-empty"
        className={cn(
          'flex h-72 items-center justify-center rounded-lg border border-dashed border-[#3a3d45] bg-[#1c1e22] text-xs text-[#9ca3af]',
          className,
        )}
      >
        ردیفی برای نمایش نقشه ۲بعدی انتخاب نشده است.
      </div>
    );
  }

  const effectiveRawCanvas = dragCanvasState
    ? dragCanvasState.previewCanvas
    : (rawCanvas ?? doorVisuals.fallbackCanvas);

  if (isDrawnPartHiddenInScene) {
    return (
      <div
        data-testid="stage2d-blueprint-hidden"
        className={cn(
          'flex h-72 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-amber-500/40 bg-[#1c1e22] text-xs text-[#c4c9d4]',
          className,
        )}
      >
        <span className="font-semibold text-amber-200">این قطعه در نمایش مخفی است</span>
        <span className="text-[#9ca3af]">برای دیدن دوباره، چشم همین قطعه یا لایه‌اش را روشن کنید.</span>
      </div>
    );
  }

  // SVG layout math (pure viewport scaling of engine-computed mm rects)
  const viewW = 680;
  const viewH = 440;
  const padX = 110;
  const padY = 72;
  const maxBoxW = Math.max(finishedDims.widthMm, cutDims.widthMm);
  const maxBoxH = Math.max(finishedDims.heightMm, cutDims.heightMm);
  const scale = Math.min((viewW - padX * 2) / Math.max(1, maxBoxW), (viewH - padY * 2) / Math.max(1, maxBoxH));

  const finPxW = finishedDims.widthMm * scale;
  const finPxH = finishedDims.heightMm * scale;
  const cutPxW = cutDims.widthMm * scale;
  const cutPxH = cutDims.heightMm * scale;

  const finX = (viewW - finPxW) / 2;
  const finY = (viewH - finPxH) / 2;
  const cutX = (viewW - cutPxW) / 2;
  const cutY = (viewH - cutPxH) / 2;

  const showCutOutline =
    Math.abs(cutDims.widthMm - finishedDims.widthMm) > 0.05 ||
    Math.abs(cutDims.heightMm - finishedDims.heightMm) > 0.05;

  // DFM Anchor Inspection
  const rowIssues: DfmIssue[] = [
    ...compiledRow.dfmIssues,
    ...(liveCanvasSolve?.issues ?? []),
  ];
  const hasCutDfmBlock = rowIssues.some(
    i =>
      i.severity === 'BLOCKED' &&
      (i.anchor.field === 'cutDims' || i.anchor.field === 'widthMm' || i.anchor.field === 'heightMm'),
  );
  const hasCanvasMarginBlock = rowIssues.some(
    i =>
      i.severity === 'BLOCKED' &&
      (i.anchor.field === 'margins' || i.anchor.field === 'offsetX' || i.anchor.field === 'offsetY'),
  );
  const hasHingeGrooveIssue = rowIssues.find(i => i.code === 'HINGE_GROOVE_INTERFERENCE');

  // Hinge cup positions from Placement3D anchors or FLAT_PANEL spec/options
  const hingeAnchors = (compiledRow.placements3D[0]?.jointAnchors ?? []).filter(
    a => a.jointKind === 'HINGE_CUP',
  );
  const spFlat = row.kind === 'FLAT_PANEL' ? (row.spec as StudioFlatPanelSpec) : null;
  const options = visualRow?.options;
  const optHingeSide = options?.['hardware.hingeSide']?.state === 'VALUE'
    ? String(options['hardware.hingeSide'].value)
    : undefined;
  const hingeSide = spFlat?.hingeSide ?? optHingeSide;
  const optHingeCount = options?.['hardware.hingeCount']?.state === 'VALUE'
    ? Number(options['hardware.hingeCount'].value)
    : undefined;
  const hingeCount = spFlat?.hingeCount ?? optHingeCount ?? (hingeAnchors.length || 2);
  const hasHinges =
    hingeAnchors.length > 0 ||
    spFlat?.hasHingeCup === true ||
    (hingeSide !== undefined && hingeSide !== 'none');

  const computedHingeCircles: Array<{ id: string; cx: number; cy: number }> = [];
  if (hasHinges) {
    if (hingeAnchors.length > 0) {
      hingeAnchors.forEach((a, idx) => {
        const cx = finX + (finishedDims.widthMm / 2 + a.localPosMm.x) * scale;
        const cy = finY + (finishedDims.heightMm / 2 - a.localPosMm.y) * scale;
        computedHingeCircles.push({ id: a.anchorId || `hinge-${idx}`, cx, cy });
      });
    } else {
      const count = Math.max(2, Math.min(6, hingeCount));
      const side = hingeSide ?? 'left';
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0.5 : 0.14 + (i / (count - 1)) * 0.72;
        if (side === 'top') {
          computedHingeCircles.push({
            id: `hinge-${i}`,
            cx: finX + finPxW * frac,
            cy: finY + Math.min(22 * scale, finPxH * 0.15),
          });
        } else if (side === 'right') {
          computedHingeCircles.push({
            id: `hinge-${i}`,
            cx: finX + finPxW - Math.min(22 * scale, finPxW * 0.15),
            cy: finY + finPxH * frac,
          });
        } else {
          computedHingeCircles.push({
            id: `hinge-${i}`,
            cx: finX + Math.min(22 * scale, finPxW * 0.15),
            cy: finY + finPxH * frac,
          });
        }
      }
    }
  }

  const commitInlineDimension = (axis: 'width' | 'height') => {
    const cleaned = normalizeNumericText(editDraftValue);
    const parsed = cleaned ? Number(cleaned) : NaN;
    setEditingField(null);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    if (isTargetFaceLocked) {
      notifyLockBlocked();
      return;
    }
    const nextMm = displayUnit === 'cm' ? Math.round(parsed * 10 * 10) / 10 : Math.round(parsed * 10) / 10;

    if (row.kind === 'FLAT_PANEL') {
      updateRow(row.studioRowId, {
        spec: axis === 'width' ? { widthMm: nextMm } : { heightMm: nextMm },
      });
    } else if (row.kind === 'COLUMN') {
      const sp = row.spec as StudioColumnRowSpec;
      const colSpec = (sp.columnSpec ?? {}) as Record<string, unknown>;
      if (axis === 'height') {
        if (Array.isArray(colSpec.staves)) {
          const updatedStaves = (colSpec.staves as StaveSpec[]).map(st => ({
            ...st,
            heightMm: nextMm,
          }));
          updateRow(row.studioRowId, {
            spec: { columnSpec: { ...colSpec, heightMm: nextMm, staves: updatedStaves } },
          });
        } else {
          updateRow(row.studioRowId, {
            spec: { columnSpec: { ...colSpec, heightMm: nextMm } },
          });
        }
      } else if (colSpec.kind === 'RECT_CHAMFERED' || colSpec.kind === 'RECT_FILLETED') {
        updateRow(row.studioRowId, {
          spec: { columnSpec: { ...colSpec, widthMm: nextMm } },
        });
      } else if (colSpec.kind === 'REGULAR') {
        updateRow(row.studioRowId, {
          spec: { columnSpec: { ...colSpec, diameterMm: nextMm } },
        });
      } else if (Array.isArray(colSpec.staves)) {
        const targetId = activeFaceId ?? (colSpec.staves as StaveSpec[])[0]?.id;
        const updatedStaves = (colSpec.staves as StaveSpec[]).map((st, idx) =>
          st.id === targetId || `face-${idx}` === targetId || `F${idx + 1}` === targetId
            ? { ...st, widthMm: nextMm }
            : st,
        );
        updateRow(row.studioRowId, {
          spec: { columnSpec: { ...colSpec, staves: updatedStaves } },
        });
      }
    } else if (row.kind === 'CURVE_ARCH') {
      const sp = row.spec as StudioCurveArchRowSpec;
      const curveSpec = (sp.curveArchSpec ?? {}) as Record<string, unknown>;
      if (axis === 'height') {
        updateRow(row.studioRowId, {
          spec: { curveArchSpec: { ...curveSpec, heightMm: nextMm } },
        });
      }
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragCanvasState) return;
    const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
    const dxMm = Math.round(((pt.x - dragCanvasState.startSvgX) / scale) * 10) / 10;
    const dyMm = Math.round(((pt.y - dragCanvasState.startSvgY) / scale) * 10) / 10;

    const init = dragCanvasState.initialCanvas;
    if (dragCanvasState.kind === 'divider' && dragCanvasState.dividerIndex !== undefined) {
      const delta = init.split === 'VERTICAL' ? dyMm : dxMm;
      const updated = adjustCanvasDivider(
        init,
        dragCanvasState.initialSolvedZones,
        dragCanvasState.innerSpanMm,
        dragCanvasState.dividerIndex,
        delta,
      );
      setDragCanvasState({ ...dragCanvasState, previewCanvas: updated });
      return;
    }

    const next = cloneCanvas(init);
    if (dragCanvasState.kind === 'margin-top') {
      next.margins.top = Math.max(0, Math.round((init.margins.top + dyMm) * 10) / 10);
    } else if (dragCanvasState.kind === 'margin-bottom') {
      next.margins.bottom = Math.max(0, Math.round((init.margins.bottom - dyMm) * 10) / 10);
    } else if (dragCanvasState.kind === 'margin-left') {
      next.margins.left = Math.max(0, Math.round((init.margins.left + dxMm) * 10) / 10);
    } else if (dragCanvasState.kind === 'margin-right') {
      next.margins.right = Math.max(0, Math.round((init.margins.right - dxMm) * 10) / 10);
    }
    setDragCanvasState({ ...dragCanvasState, previewCanvas: next });
  };

  const handleSvgPointerUp = () => {
    if (!dragCanvasState) return;
    if (isTargetFaceLocked) {
      notifyLockBlocked();
      setDragCanvasState(null);
      return;
    }
    const solved = solveFaceCanvas(dragCanvasState.previewCanvas, finishedDims);
    if (solved.status !== 'BLOCKED') {
      updateFaceCanvas(
        row.studioRowId,
        dragCanvasState.previewCanvas,
        activeFaceId ?? effectiveCanvas?.faceId ?? undefined,
      );
    }
    setDragCanvasState(null);
  };

  const currentMargins = effectiveRawCanvas?.margins ?? { top: 0, bottom: 0, left: 0, right: 0 };

  const openMarginPopover = (side: 'top' | 'bottom' | 'left' | 'right') => {
    setEditingMarginSide(side);
    const cmVal = Math.round((currentMargins[side] / 10) * 100) / 100;
    setMarginDraftCm(String(cmVal));
  };

  const commitDirectMargin = () => {
    if (!editingMarginSide) return;
    const cleaned = normalizeNumericText(marginDraftCm);
    const parsedCm = cleaned ? Number(cleaned) : NaN;
    const side = editingMarginSide;
    setEditingMarginSide(null);
    if (!Number.isFinite(parsedCm) || parsedCm < 0) return;
    const nextMm = Math.round(parsedCm * 10 * 10) / 10;
    const targetFaceId = activeFaceId ?? effectiveCanvas?.faceId ?? null;
    updateDirectMargins(
      row.studioRowId,
      { [side]: nextMm },
      targetFaceId,
    );
  };

  const renderZoneTree = (zones: readonly ResolvedFaceZone[]) => {
    const elements: React.ReactNode[] = [];
    for (const z of zones) {
      const zx = finX + z.xMm * scale;
      const zy = finY + z.yMm * scale;
      const zw = z.widthMm * scale;
      const zh = z.heightMm * scale;
      const isSelected = activeZoneId === z.id;
      const zoneIssue = rowIssues.find(i => i.anchor.zoneId === z.id);
      const isBlocked = zoneIssue?.severity === 'BLOCKED';
      const isWarning = zoneIssue?.severity === 'WARNING';

      const strokeColor = isBlocked
        ? '#fb7185'
        : isWarning
          ? '#fbbf24'
          : isSelected
            ? '#38bdf8'
            : z.profile === 'GLASS'
              ? '#7dd3fc'
              : '#94a3b8';

      const renderProfileDetail = () => {
        if (zw < 8 || zh < 8) return null;
        if (z.profile === 'SHAKER') {
          const inset = Math.min(zw * 0.16, zh * 0.16, 7);
          return (
            <g data-testid={`zone-profile-SHAKER-${z.id}`} opacity={0.9}>
              <rect
                x={zx + inset}
                y={zy + inset}
                width={Math.max(2, zw - inset * 2)}
                height={Math.max(2, zh - inset * 2)}
                fill="rgba(17, 24, 39, 0.25)"
                stroke="#cbd5e1"
                strokeWidth={0.9}
              />
              <line x1={zx} y1={zy} x2={zx + inset} y2={zy + inset} stroke="#94a3b8" strokeWidth={0.8} />
              <line x1={zx + zw} y1={zy} x2={zx + zw - inset} y2={zy + inset} stroke="#94a3b8" strokeWidth={0.8} />
              <line x1={zx} y1={zy + zh} x2={zx + inset} y2={zy + zh - inset} stroke="#94a3b8" strokeWidth={0.8} />
              <line x1={zx + zw} y1={zy + zh} x2={zx + zw - inset} y2={zy + zh - inset} stroke="#94a3b8" strokeWidth={0.8} />
            </g>
          );
        }
        if (z.profile === 'DOUBLE_FRAME') {
          const i1 = Math.min(zw * 0.12, zh * 0.12, 5);
          const i2 = Math.min(zw * 0.24, zh * 0.24, 11);
          return (
            <g data-testid={`zone-profile-DOUBLE_FRAME-${z.id}`} opacity={0.95}>
              <rect
                x={zx + i1}
                y={zy + i1}
                width={Math.max(2, zw - i1 * 2)}
                height={Math.max(2, zh - i1 * 2)}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth={0.9}
              />
              <rect
                x={zx + i2}
                y={zy + i2}
                width={Math.max(2, zw - i2 * 2)}
                height={Math.max(2, zh - i2 * 2)}
                fill="rgba(15, 23, 42, 0.3)"
                stroke="#7dd3fc"
                strokeWidth={0.9}
              />
              <line x1={zx} y1={zy} x2={zx + i2} y2={zy + i2} stroke="#94a3b8" strokeWidth={0.75} />
              <line x1={zx + zw} y1={zy} x2={zx + zw - i2} y2={zy + i2} stroke="#94a3b8" strokeWidth={0.75} />
              <line x1={zx} y1={zy + zh} x2={zx + i2} y2={zy + zh - i2} stroke="#94a3b8" strokeWidth={0.75} />
              <line x1={zx + zw} y1={zy + zh} x2={zx + zw - i2} y2={zy + zh - i2} stroke="#94a3b8" strokeWidth={0.75} />
            </g>
          );
        }
        if (z.profile === 'FLUTED') {
          const count = Math.max(4, Math.min(18, Math.floor(zw / 9)));
          const step = zw / (count + 1);
          return (
            <g data-testid={`zone-profile-FLUTED-${z.id}`}>
              {Array.from({ length: count }).map((_, idx) => {
                const gx = zx + (idx + 1) * step;
                return (
                  <line
                    key={idx}
                    x1={gx}
                    y1={zy + 2}
                    x2={gx}
                    y2={zy + zh - 2}
                    stroke="#38bdf8"
                    strokeWidth={1}
                    opacity={0.75}
                  />
                );
              })}
            </g>
          );
        }
        if (z.profile === 'HORIZONTAL_GROOVE') {
          const count = Math.max(4, Math.min(20, Math.floor(zh / 10)));
          const step = zh / (count + 1);
          return (
            <g data-testid={`zone-profile-HORIZONTAL_GROOVE-${z.id}`}>
              {Array.from({ length: count }).map((_, idx) => {
                const gy = zy + (idx + 1) * step;
                return (
                  <line
                    key={idx}
                    x1={zx + 2}
                    y1={gy}
                    x2={zx + zw - 2}
                    y2={gy}
                    stroke="#38bdf8"
                    strokeWidth={1}
                    opacity={0.75}
                  />
                );
              })}
            </g>
          );
        }
        if (z.profile === 'GLASS') {
          const gp = doorVisuals.glassPattern !== 'none' ? doorVisuals.glassPattern : '1x1';
          const [rowsStr, colsStr] = gp.split('x');
          const rowsN = Math.max(1, Number(rowsStr ?? 1));
          const colsN = Math.max(1, Number(colsStr ?? 1));
          return (
            <g data-testid={`zone-profile-GLASS-${z.id}`}>
              <rect x={zx + 1} y={zy + 1} width={Math.max(1, zw - 2)} height={Math.max(1, zh - 2)} fill="rgba(56, 189, 248, 0.16)" />
              {/* Reflection sheen */}
              <line x1={zx + zw * 0.18} y1={zy + zh * 0.25} x2={zx + zw * 0.35} y2={zy + zh * 0.08} stroke="#bae6fd" strokeWidth={1.1} opacity={0.55} />
              <line x1={zx + zw * 0.25} y1={zy + zh * 0.34} x2={zx + zw * 0.45} y2={zy + zh * 0.14} stroke="#bae6fd" strokeWidth={0.8} opacity={0.4} />
              {/* Muntin grid */}
              {Array.from({ length: colsN - 1 }).map((_, cIdx) => {
                const mx = zx + ((cIdx + 1) * zw) / colsN;
                return <line key={`c-${cIdx}`} x1={mx} y1={zy} x2={mx} y2={zy + zh} stroke="#e2e8f0" strokeWidth={1.6} />;
              })}
              {Array.from({ length: rowsN - 1 }).map((_, rIdx) => {
                const my = zy + ((rIdx + 1) * zh) / rowsN;
                return <line key={`r-${rIdx}`} x1={zx} y1={my} x2={zx + zw} y2={my} stroke="#e2e8f0" strokeWidth={1.6} />;
              })}
            </g>
          );
        }
        if (z.profile === 'ARCH') {
          const r = Math.min(zw / 2, zh * 0.48);
          return (
            <path
              data-testid={`zone-profile-ARCH-${z.id}`}
              d={`M ${zx + 3} ${zy + zh - 3} L ${zx + 3} ${zy + r + 3} A ${Math.max(2, zw / 2 - 3)} ${Math.max(2, r)} 0 0 1 ${zx + zw - 3} ${zy + r + 3} L ${zx + zw - 3} ${zy + zh - 3} Z`}
              fill="rgba(56, 189, 248, 0.1)"
              stroke="#fbbf24"
              strokeWidth={1.3}
            />
          );
        }
        if (z.profile === 'STEEL_STRIP') {
          return (
            <g data-testid={`zone-profile-STEEL_STRIP-${z.id}`}>
              <rect x={zx + zw / 2 - 2} y={zy + 2} width={4} height={Math.max(2, zh - 4)} fill="#e2e8f0" opacity={0.85} />
            </g>
          );
        }
        if (z.profile === 'LIGHT_LINER') {
          return (
            <g data-testid={`zone-profile-LIGHT_LINER-${z.id}`}>
              <rect x={zx + 2} y={zy + 2} width={4} height={Math.max(2, zh - 4)} fill="#fde047" opacity={0.9} />
            </g>
          );
        }
        return null;
      };

      elements.push(
        <g
          key={z.id}
          data-testid={`blueprint-zone-${z.id}`}
          data-dfm-severity={zoneIssue?.severity ?? 'OK'}
          onClick={e => {
            e.stopPropagation();
            onSelectZone(z.id);
          }}
          className="cursor-pointer"
        >
          <rect
            x={zx}
            y={zy}
            width={zw}
            height={zh}
            fill={
              isBlocked
                ? 'rgba(225, 29, 72, 0.18)'
                : isWarning
                  ? 'rgba(245, 158, 11, 0.16)'
                  : z.profile === 'FLAT'
                    ? 'rgba(55, 65, 81, 0.25)'
                    : 'rgba(56, 189, 248, 0.08)'
            }
            stroke={strokeColor}
            strokeWidth={isSelected || isBlocked || isWarning ? 2.2 : 1.3}
          />
          {renderProfileDetail()}
          {/* Zone profile label pill */}
          {(() => {
            const profileLabelsFa: Record<string, string> = {
              FLAT: 'تخت',
              SHAKER: 'شیکر',
              GLASS: 'شیشه‌خور',
              DOUBLE_FRAME: 'دوقاب',
              FLUTED: 'شیاردار',
              HORIZONTAL_GROOVE: 'شیار افقی',
              ARCH: 'قوس‌دار',
              STEEL_STRIP: 'نوار استیل',
              LIGHT_LINER: 'لاینر نوری',
            };
            const profileLabelFa = profileLabelsFa[z.profile] ?? z.profile;
            const pillText = `${profileLabelFa}${z.depthMm !== undefined && z.depthMm > 0 ? ` (${z.depthMm}mm)` : ''}`;
            const pillW = Math.min(zw - 10, Math.max(58, pillText.length * 4.8 + 12));
            const pillY = zh <= 58 ? zy + zh / 2 - 6.5 : zy + zh - 17;
            if (zw <= 76 || zh <= 36) return null;
            return (
              <g pointerEvents="none">
                <rect
                  x={zx + zw / 2 - pillW / 2}
                  y={pillY}
                  width={pillW}
                  height={13}
                  rx={2.5}
                  fill="rgba(17, 19, 23, 0.82)"
                />
                <text
                  x={zx + zw / 2}
                  y={pillY + 9}
                  textAnchor="middle"
                  fontSize={8}
                  fontWeight={600}
                  fill="#e5e7eb"
                >
                  {pillText}
                </text>
              </g>
            );
          })()}
          {/* Lock badge for FIXED_MM / FIXED_PERCENT */}
          {(z.lockMode === 'FIXED_MM' || z.lockMode === 'FIXED_PERCENT') && (
            <g data-testid={`zone-lock-badge-${z.id}`}>
              <rect
                x={zx + 4}
                y={zy + 4}
                width={54}
                height={15}
                rx={3}
                fill="#111317"
                stroke="#454a54"
                opacity={0.92}
              />
              <text x={zx + 31} y={zy + 14.5} textAnchor="middle" fontSize={8.5} fill="#7dd3fc">
                🔒 {z.lockMode === 'FIXED_MM' ? 'قفل mm' : 'قفل ٪'}
              </text>
              <text display="none">{z.lockMode}</text>
            </g>
          )}
        </g>,
      );

      if (z.zones && z.zones.length > 0) {
        elements.push(...renderZoneTree(z.zones));
      }
    }
    return elements;
  };

  return (
    <div data-testid="stage2d-blueprint" className={cn('relative space-y-2', fitViewport && 'flex h-full flex-col', className)}>
      {!compact && <>
      {/* Top readout strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c4c9d4]" dir="rtl">
        <div className="flex flex-wrap items-center gap-3">
          <span data-testid="blueprint-finished-readout" className="font-medium text-[#f3f4f6]">
            ابعاد نهایی: {fmtDim(finishedDims.widthMm, displayUnit, true)} × {fmtDim(finishedDims.heightMm, displayUnit, true)}
          </span>
          <span data-testid="blueprint-cut-readout" className="font-mono font-semibold text-[#7dd3fc]">
            ابعاد برش (۰.۱mm): {fmtDim(cutDims.widthMm, displayUnit, true)} × {fmtDim(cutDims.heightMm, displayUnit, true)}
          </span>
          {doorVisuals.matchedDoor && (
            <span
              data-testid="blueprint-door-model-badge"
              className="rounded border border-[#38bdf8]/40 bg-[#0284c7]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#7dd3fc]"
            >
              مدل: {doorVisuals.matchedDoor.code} — {doorVisuals.matchedDoor.titleFa}
            </span>
          )}
          {row.kind === 'PARAMETRIC_ASSEMBLY' &&
            (() => {
              const fKey = resolveParametricFaceKey(parseSubPartFaceAddress(activeFaceId).faceKey);
              const meta = PARAMETRIC_FACE_KEYS.find(f => f.key === fKey) ?? PARAMETRIC_FACE_KEYS[0]!;
              return (
                <span
                  data-testid="blueprint-parametric-face-badge"
                  className="rounded border border-[#2dd4bf]/40 bg-[#0f766e]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#5eead4]"
                >
                  وجه: {meta.labelFa} ({meta.shortFa})
                </span>
              );
            })()}
          {(() => {
            const miterVis = resolveRowOrFaceMiterVisuals(visualRow ?? row, activeFaceId, projectDefaults);
            if (!miterVis.enabled) return null;
            return (
              <span
                data-testid="blueprint-miter-badge"
                className="rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
              >
                {miterVis.labelFa}
              </span>
            );
          })()}
          {(() => {
            const dbl = resolveRowDoublingVisuals(visualRow ?? row, projectDefaults);
            if (dbl.mode === 'NONE') return null;
            const sum = formatDoublingSummary(
              row.options?.['edge.doubling']?.state === 'VALUE'
                ? row.options['edge.doubling'].value
                : projectDefaults?.options?.['edge.doubling']?.state === 'VALUE'
                  ? projectDefaults.options['edge.doubling'].value
                  : 'none',
              dbl.baseThicknessMm,
            );
            if (!sum.active) return null;
            return (
              <span
                data-testid="blueprint-doubling-badge"
                className={
                  dbl.maxTotalLayersCount >= 3
                    ? 'rounded border border-violet-500/45 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300'
                    : 'rounded border border-emerald-500/45 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300'
                }
              >
                {sum.text}
              </span>
            );
          })()}
        </div>
        {liveCanvasSolve?.status === 'BLOCKED' && liveCanvasSolve.issues[0] && (
          <span
            data-testid="blueprint-live-drag-error"
            data-issue-code={liveCanvasSolve.issues[0].code}
            className="rounded bg-rose-950/60 px-2 py-0.5 font-medium text-rose-300"
          >
            {(() => {
              const fa = formatDfmIssueFa(liveCanvasSolve.issues[0]);
              return `${fa.titleFa}: ${fa.detailFa}`;
            })()}
          </span>
        )}
      </div>

      {/* Direct 4-Margin Clickable Badges (cm) */}
      <div
        data-testid="blueprint-direct-margins-bar"
        className="flex flex-wrap items-center gap-1.5 text-[10.5px]"
        dir="rtl"
      >
        <span className="text-[#9ca3af]">حاشیه‌ها (کلیک برای ویرایش مستقیم):</span>
        {(
          [
            ['top', 'بالا'],
            ['bottom', 'پایین'],
            ['left', 'چپ'],
            ['right', 'راست'],
          ] as const
        ).map(([side, label]) => {
          const cmVal = Math.round((currentMargins[side] / 10) * 100) / 100;
          const isEditing = editingMarginSide === side;
          return (
            <button
              key={side}
              type="button"
              data-testid={`blueprint-margin-badge-${side}`}
              onClick={() => openMarginPopover(side)}
              className={cn(
                'inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono transition',
                isEditing
                  ? 'border-[#38bdf8] bg-[#0284c7] text-white'
                  : 'border-[#454a54] bg-[#25272c] text-[#e5e7eb] hover:border-[#38bdf8]',
              )}
            >
              <span className="font-sans">{label}:</span>
              <span>{cmVal} cm</span>
            </button>
          );
        })}
      </div>

      {/* Shared Edge Selector Bar (L1 / L2 / W1 / W2) */}
      <div
        data-testid="blueprint-edge-bar"
        className="flex flex-wrap items-center gap-1.5 text-[10.5px]"
        dir="rtl"
      >
        <span className="text-[#9ca3af]">لبه‌ها (کلیک برای تنظیم نوار/ویژگی):</span>
        {(
          [
            ['L1', 'L1 (چپ)'],
            ['L2', 'L2 (راست)'],
            ['W1', 'W1 (بالا)'],
            ['W2', 'W2 (پایین)'],
          ] as const
        ).map(([code, label]) => {
          const isSelected = activeEdgeCode === code;
          const bandMm = targetBom?.edgeBandsMm?.[code];
          return (
            <button
              key={code}
              type="button"
              data-testid={`blueprint-edge-btn-${code}`}
              aria-pressed={isSelected}
              onClick={() => setActiveEdge(isSelected ? null : code)}
              className={cn(
                'inline-flex items-center gap-1 rounded border px-2 py-0.5 transition',
                isSelected
                  ? 'border-[#38bdf8] bg-[#0284c7] text-white'
                  : 'border-[#454a54] bg-[#25272c] text-[#e5e7eb] hover:border-[#38bdf8]',
              )}
            >
              <span>{label}</span>
              {typeof bandMm === 'number' && bandMm > 0 && (
                <span className="font-mono text-[9.5px] opacity-85">{bandMm}mm</span>
              )}
            </button>
          );
        })}
      </div>

      </>}
      <div className={cn('relative', fitViewport && 'flex min-h-0 flex-1 flex-col', compact && '[&>div:last-child]:min-h-0 max-md:[&>div:first-child]:hidden')}>
        <BlueprintMeasure
          fitViewport={fitViewport}
          key={[row.studioRowId, activeFaceId, targetBom?.partId, finPxW, finPxH, scale].join(':')}
          width={finishedDims.widthMm} height={finishedDims.heightMm}
          viewBox={`0 0 ${viewW} ${viewH}`} scale={scale} left={finX} top={finY}
          step={snapStep} cm={displayUnit === 'cm'} disabled={!!editingField || !!editingMarginSide}
        >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${viewW} ${viewH}`}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerLeave={handleSvgPointerUp}
          className={cn('w-full touch-none rounded border border-[#3a3d45] bg-[#1c1e22]', fitViewport && 'absolute inset-0 h-full')}
          role="img"
          aria-label="2D CAD Blueprint"
        >
          <defs>
            <pattern id="cadGridBlueprint" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#262930" strokeWidth="0.8" />
            </pattern>
          </defs>
          {showGrid && <rect x={0} y={0} width={viewW} height={viewH} fill="url(#cadGridBlueprint)" />}

          {/* Cut Dimensions Outer Envelope */}
          <rect
            data-testid="blueprint-cut-rect"
            x={cutX}
            y={cutY}
            width={cutPxW}
            height={cutPxH}
            fill={hasCutDfmBlock ? 'rgba(251, 113, 133, 0.08)' : 'rgba(56, 189, 248, 0.06)'}
            stroke={hasCutDfmBlock ? '#fb7185' : '#38bdf8'}
            strokeWidth={showCutOutline ? 1.4 : 0.8}
            strokeDasharray="6 3"
          />

          {/* Finished Dimensions Main Panel (supports RAL tint & cornerRadiusMm) */}
          <rect
            data-testid="blueprint-finished-rect"
            x={finX}
            y={finY}
            width={finPxW}
            height={finPxH}
            rx={
              doorVisuals.cornerRadiusMm > 0
                ? Math.min(finPxW / 4, finPxH / 4, doorVisuals.cornerRadiusMm * scale)
                : 0
            }
            fill={
              hasHingeGrooveIssue?.severity === 'BLOCKED'
                ? 'rgba(136, 19, 55, 0.35)'
                : (doorVisuals.ralColorHex ?? '#2b2e35')
            }
            fillOpacity={doorVisuals.ralColorHex && hasHingeGrooveIssue?.severity !== 'BLOCKED' ? 0.55 : 1}
            stroke={hasHingeGrooveIssue?.severity === 'BLOCKED' ? '#fb7185' : '#cbd5e1'}
            strokeWidth={2}
          />

          {/* Clickable 4-Edge Hit Lines (rendered before margin handles so handles stay on top) */}
          {(
            [
              { code: 'L1' as EdgeCode, x1: finX, y1: finY, x2: finX, y2: finY + finPxH },
              { code: 'L2' as EdgeCode, x1: finX + finPxW, y1: finY, x2: finX + finPxW, y2: finY + finPxH },
              { code: 'W1' as EdgeCode, x1: finX, y1: finY, x2: finX + finPxW, y2: finY },
              { code: 'W2' as EdgeCode, x1: finX, y1: finY + finPxH, x2: finX + finPxW, y2: finY + finPxH },
            ] as const
          ).map(edge => {
            const isSelected = activeEdgeCode === edge.code;
            return (
              <line
                key={edge.code}
                data-testid={`blueprint-edge-${edge.code}`}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke={isSelected ? '#38bdf8' : 'transparent'}
                strokeWidth={isSelected ? 4 : 8}
                strokeLinecap="round"
                onClick={e => {
                  e.stopPropagation();
                  setActiveEdge(isSelected ? null : edge.code);
                }}
                className="cursor-pointer"
              />
            );
          })}

          {/* Miter Bevel 45° Edge Graphics */}
          {(() => {
            const miterVis = resolveRowOrFaceMiterVisuals(visualRow ?? row, activeFaceId, projectDefaults);
            if (!miterVis.enabled) return null;
            const bev = Math.max(7, Math.min(14, finPxW * 0.08, finPxH * 0.08));
            return (
              <g data-testid="blueprint-miter-graphic" pointerEvents="none">
                {/* Front face bevels (amber solid) */}
                {miterVis.front.left && (
                  <>
                    <polygon
                      points={`${finX},${finY} ${finX + bev},${finY + bev} ${finX + bev},${finY + finPxH - bev} ${finX},${finY + finPxH}`}
                      fill="rgba(245, 158, 11, 0.28)"
                      stroke="#f59e0b"
                      strokeWidth={1.1}
                    />
                    <line
                      x1={finX + bev * 0.55}
                      y1={finY + bev}
                      x2={finX + bev * 0.55}
                      y2={finY + finPxH - bev}
                      stroke="#fbbf24"
                      strokeDasharray="3 2"
                      strokeWidth={0.9}
                    />
                  </>
                )}
                {miterVis.front.right && (
                  <>
                    <polygon
                      points={`${finX + finPxW},${finY} ${finX + finPxW - bev},${finY + bev} ${finX + finPxW - bev},${finY + finPxH - bev} ${finX + finPxW},${finY + finPxH}`}
                      fill="rgba(245, 158, 11, 0.28)"
                      stroke="#f59e0b"
                      strokeWidth={1.1}
                    />
                    <line
                      x1={finX + finPxW - bev * 0.55}
                      y1={finY + bev}
                      x2={finX + finPxW - bev * 0.55}
                      y2={finY + finPxH - bev}
                      stroke="#fbbf24"
                      strokeDasharray="3 2"
                      strokeWidth={0.9}
                    />
                  </>
                )}
                {miterVis.front.top && (
                  <polygon
                    points={`${finX},${finY} ${finX + finPxW},${finY} ${finX + finPxW - bev},${finY + bev} ${finX + bev},${finY + bev}`}
                    fill="rgba(245, 158, 11, 0.28)"
                    stroke="#f59e0b"
                    strokeWidth={1.1}
                  />
                )}
                {miterVis.front.bottom && (
                  <polygon
                    points={`${finX},${finY + finPxH} ${finX + finPxW},${finY + finPxH} ${finX + finPxW - bev},${finY + finPxH - bev} ${finX + bev},${finY + finPxH - bev}`}
                    fill="rgba(245, 158, 11, 0.28)"
                    stroke="#f59e0b"
                    strokeWidth={1.1}
                  />
                )}
                {/* Back face bevels (sky/cyan dashed) */}
                {miterVis.back.left && (
                  <polygon
                    points={`${finX + 2},${finY + 2} ${finX + bev * 0.8 + 2},${finY + bev * 0.8 + 2} ${finX + bev * 0.8 + 2},${finY + finPxH - bev * 0.8 - 2} ${finX + 2},${finY + finPxH - 2}`}
                    fill="rgba(56, 189, 248, 0.18)"
                    stroke="#38bdf8"
                    strokeWidth={1.1}
                    strokeDasharray="4 2"
                  />
                )}
                {miterVis.back.right && (
                  <polygon
                    points={`${finX + finPxW - 2},${finY + 2} ${finX + finPxW - bev * 0.8 - 2},${finY + bev * 0.8 + 2} ${finX + finPxW - bev * 0.8 - 2},${finY + finPxH - bev * 0.8 - 2} ${finX + finPxW - 2},${finY + finPxH - 2}`}
                    fill="rgba(56, 189, 248, 0.18)"
                    stroke="#38bdf8"
                    strokeWidth={1.1}
                    strokeDasharray="4 2"
                  />
                )}
                {miterVis.back.top && (
                  <polygon
                    points={`${finX + 2},${finY + 2} ${finX + finPxW - 2},${finY + 2} ${finX + finPxW - bev * 0.8 - 2},${finY + bev * 0.8 + 2} ${finX + bev * 0.8 + 2},${finY + bev * 0.8 + 2}`}
                    fill="rgba(56, 189, 248, 0.18)"
                    stroke="#38bdf8"
                    strokeWidth={1.1}
                    strokeDasharray="4 2"
                  />
                )}
                {miterVis.back.bottom && (
                  <polygon
                    points={`${finX + 2},${finY + finPxH - 2} ${finX + finPxW - 2},${finY + finPxH - 2} ${finX + finPxW - bev * 0.8 - 2},${finY + finPxH - bev * 0.8 - 2} ${finX + bev * 0.8 + 2},${finY + finPxH - bev * 0.8 - 2}`}
                    fill="rgba(56, 189, 248, 0.18)"
                    stroke="#38bdf8"
                    strokeWidth={1.1}
                    strokeDasharray="4 2"
                  />
                )}
              </g>
            );
          })()}

          {/* Doubling / Tripling Underside Overlay Graphics */}
          {(() => {
            const dbl = resolveRowDoublingVisuals(visualRow ?? row, projectDefaults);
            if (dbl.mode === 'NONE') return null;
            if (dbl.mode === 'FULL_LAMINATION') {
              const isTriple = dbl.maxTotalLayersCount >= 3;
              return (
                <g data-testid="blueprint-doubling-graphic" pointerEvents="none">
                  <rect
                    x={finX + 3}
                    y={finY + 3}
                    width={Math.max(4, finPxW - 6)}
                    height={Math.max(4, finPxH - 6)}
                    fill={isTriple ? 'rgba(167, 139, 250, 0.10)' : 'rgba(16, 185, 129, 0.10)'}
                    stroke={isTriple ? '#a78bfa' : '#10b981'}
                    strokeWidth={1.4}
                    strokeDasharray="6 3"
                  />
                </g>
              );
            }
            if (dbl.activeEdgeKeys.length === 0) return null;
            const stripColor = (layers: number) => (layers >= 3 ? '#a78bfa' : '#10b981');
            const stripFill = (layers: number) =>
              layers >= 3 ? 'rgba(167, 139, 250, 0.24)' : 'rgba(16, 185, 129, 0.22)';
            return (
              <g data-testid="blueprint-doubling-graphic" pointerEvents="none">
                {dbl.edges.W1.enabled && (() => {
                  const h = Math.min(finPxH * 0.45, Math.max(8, dbl.edges.W1.depthMm * scale));
                  const l = 1 + dbl.edges.W1.layerThicknessesMm.length;
                  return (
                    <rect
                      x={finX}
                      y={finY}
                      width={finPxW}
                      height={h}
                      fill={stripFill(l)}
                      stroke={stripColor(l)}
                      strokeWidth={1.1}
                      strokeDasharray="4 2"
                    />
                  );
                })()}
                {dbl.edges.W2.enabled && (() => {
                  const h = Math.min(finPxH * 0.45, Math.max(8, dbl.edges.W2.depthMm * scale));
                  const l = 1 + dbl.edges.W2.layerThicknessesMm.length;
                  return (
                    <rect
                      x={finX}
                      y={finY + finPxH - h}
                      width={finPxW}
                      height={h}
                      fill={stripFill(l)}
                      stroke={stripColor(l)}
                      strokeWidth={1.1}
                      strokeDasharray="4 2"
                    />
                  );
                })()}
                {dbl.edges.L1.enabled && (() => {
                  const w = Math.min(finPxW * 0.45, Math.max(8, dbl.edges.L1.depthMm * scale));
                  const l = 1 + dbl.edges.L1.layerThicknessesMm.length;
                  return (
                    <rect
                      x={finX}
                      y={finY}
                      width={w}
                      height={finPxH}
                      fill={stripFill(l)}
                      stroke={stripColor(l)}
                      strokeWidth={1.1}
                      strokeDasharray="4 2"
                    />
                  );
                })()}
                {dbl.edges.L2.enabled && (() => {
                  const w = Math.min(finPxW * 0.45, Math.max(8, dbl.edges.L2.depthMm * scale));
                  const l = 1 + dbl.edges.L2.layerThicknessesMm.length;
                  return (
                    <rect
                      x={finX + finPxW - w}
                      y={finY}
                      width={w}
                      height={finPxH}
                      fill={stripFill(l)}
                      stroke={stripColor(l)}
                      strokeWidth={1.1}
                      strokeDasharray="4 2"
                    />
                  );
                })()}
              </g>
            );
          })()}

          {/* OptionRegistry Facade Visual Overlays (Glass muntins, Slats/Stripes, LED Liner) */}
          {row.kind !== 'CURVE_ARCH' &&
            (doorVisuals.glassPattern !== 'none' ||
              doorVisuals.slatPattern !== 'none' ||
              doorVisuals.stripedPattern !== 'none' ||
              doorVisuals.linerPattern !== 'none') && (
              <g data-testid="blueprint-facade-overlays" pointerEvents="none">
                {(() => {
                  const frameX = effectiveCanvas
                    ? finX + effectiveCanvas.innerFrame.xMm * scale
                    : finX + Math.min(finPxW * 0.14, 18);
                  const frameY = effectiveCanvas
                    ? finY + effectiveCanvas.innerFrame.yMm * scale
                    : finY + Math.min(finPxH * 0.14, 18);
                  const frameW = effectiveCanvas
                    ? effectiveCanvas.innerFrame.widthMm * scale
                    : Math.max(10, finPxW - 2 * Math.min(finPxW * 0.14, 18));
                  const frameH = effectiveCanvas
                    ? effectiveCanvas.innerFrame.heightMm * scale
                    : Math.max(10, finPxH - 2 * Math.min(finPxH * 0.14, 18));

                  const hasExplicitGlassZone = effectiveCanvas?.zones.some(z => z.profile === 'GLASS');
                  const hasExplicitGrooveZone = effectiveCanvas?.zones.some(
                    z => z.profile === 'FLUTED' || z.profile === 'HORIZONTAL_GROOVE',
                  );

                  const nodes: React.ReactNode[] = [];
                  if (doorVisuals.glassPattern !== 'none' && !hasExplicitGlassZone) {
                    const [rS, cS] = doorVisuals.glassPattern.split('x');
                    const rN = Math.max(1, Number(rS ?? 1));
                    const cN = Math.max(1, Number(cS ?? 1));
                    nodes.push(
                      <g key="overlay-glass" data-testid={`overlay-glass-${doorVisuals.glassPattern}`}>
                        <rect
                          x={frameX}
                          y={frameY}
                          width={frameW}
                          height={frameH}
                          fill="rgba(56, 189, 248, 0.16)"
                          stroke="#7dd3fc"
                          strokeWidth={1.2}
                        />
                        {Array.from({ length: cN - 1 }).map((_, idx) => {
                          const x = frameX + ((idx + 1) * frameW) / cN;
                          return <line key={`gc-${idx}`} x1={x} y1={frameY} x2={x} y2={frameY + frameH} stroke="#e2e8f0" strokeWidth={1.5} />;
                        })}
                        {Array.from({ length: rN - 1 }).map((_, idx) => {
                          const y = frameY + ((idx + 1) * frameH) / rN;
                          return <line key={`gr-${idx}`} x1={frameX} y1={y} x2={frameX + frameW} y2={y} stroke="#e2e8f0" strokeWidth={1.5} />;
                        })}
                      </g>,
                    );
                  }
                  const activeOrient =
                    doorVisuals.slatPattern !== 'none'
                      ? doorVisuals.slatPattern
                      : doorVisuals.stripedPattern;
                  if (activeOrient !== 'none' && !hasExplicitGrooveZone) {
                    const isHoriz = activeOrient === 'horizontal';
                    const count = isHoriz
                      ? Math.max(4, Math.min(18, Math.floor(frameH / 10)))
                      : Math.max(4, Math.min(18, Math.floor(frameW / 10)));
                    nodes.push(
                      <g key="overlay-slats" data-testid={`overlay-slat-${activeOrient}`} opacity={0.75}>
                        {Array.from({ length: count }).map((_, idx) =>
                          isHoriz ? (
                            <line
                              key={idx}
                              x1={frameX + 2}
                              y1={frameY + ((idx + 1) * frameH) / (count + 1)}
                              x2={frameX + frameW - 2}
                              y2={frameY + ((idx + 1) * frameH) / (count + 1)}
                              stroke="#38bdf8"
                              strokeWidth={1}
                            />
                          ) : (
                            <line
                              key={idx}
                              x1={frameX + ((idx + 1) * frameW) / (count + 1)}
                              y1={frameY + 2}
                              x2={frameX + ((idx + 1) * frameW) / (count + 1)}
                              y2={frameY + frameH - 2}
                              stroke="#38bdf8"
                              strokeWidth={1}
                            />
                          ),
                        )}
                      </g>,
                    );
                  }
                  if (doorVisuals.linerPattern !== 'none') {
                    const isHoriz = doorVisuals.linerPattern === 'horizontal';
                    nodes.push(
                      <rect
                        key="overlay-liner"
                        data-testid={`overlay-liner-${doorVisuals.linerPattern}`}
                        x={isHoriz ? finX + 6 : finX + finPxW - 10}
                        y={isHoriz ? finY + finPxH - 10 : finY + 6}
                        width={isHoriz ? Math.max(8, finPxW - 12) : 3.5}
                        height={isHoriz ? 3.5 : Math.max(8, finPxH - 12)}
                        rx={1.5}
                        fill="#fde047"
                      />,
                    );
                  }
                  return nodes;
                })()}
              </g>
            )}

          {/* Resolved FaceCanvas innerFrame, asymmetric margins, zones, dividers */}
          {effectiveCanvas && (
            <g data-testid="blueprint-face-canvas">
              <rect
                data-testid="blueprint-inner-frame"
                x={finX + effectiveCanvas.innerFrame.xMm * scale}
                y={finY + effectiveCanvas.innerFrame.yMm * scale}
                width={effectiveCanvas.innerFrame.widthMm * scale}
                height={effectiveCanvas.innerFrame.heightMm * scale}
                fill="none"
                stroke={hasCanvasMarginBlock ? '#e11d48' : '#4f46e5'}
                strokeWidth={1.4}
                strokeDasharray="3 2"
              />

              {renderZoneTree(effectiveCanvas.zones)}

              {/* Dividers (draggable) */}
              {effectiveCanvas.dividers.map((div, dIdx) => {
                const dx = finX + div.xMm * scale;
                const dy = finY + div.yMm * scale;
                const dw = Math.max(4, div.widthMm * scale);
                const dh = Math.max(4, div.heightMm * scale);
                return (
                  <rect
                    key={`divider-${dIdx}`}
                    data-testid={`canvas-divider-handle-${dIdx}`}
                    x={div.axis === 'HORIZONTAL' ? dx : dx - 2}
                    y={div.axis === 'HORIZONTAL' ? dy - 2 : dy}
                    width={dw}
                    height={dh}
                    fill="#4f46e5"
                    opacity={0.7}
                    className={div.axis === 'HORIZONTAL' ? 'cursor-ns-resize' : 'cursor-ew-resize'}
                    onPointerDown={e => {
                      if (!effectiveRawCanvas) return;
                      e.stopPropagation();
                      if (isTargetFaceLocked) {
                        notifyLockBlocked();
                        return;
                      }
                      const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
                      setDragCanvasState({
                        kind: 'divider',
                        dividerIndex: dIdx,
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        initialCanvas: cloneCanvas(effectiveRawCanvas),
                        previewCanvas: cloneCanvas(effectiveRawCanvas),
                        initialSolvedZones: effectiveCanvas.zones,
                        innerSpanMm:
                          effectiveRawCanvas.split === 'VERTICAL'
                            ? effectiveCanvas.innerFrame.heightMm
                            : effectiveCanvas.innerFrame.widthMm,
                      });
                    }}
                  />
                );
              })}

              {/* Asymmetric Margin Labels & Draggable Margin Handles */}
              {effectiveRawCanvas && (
                <g data-testid="blueprint-margin-handles">
                  {/* Top Margin */}
                  <text
                    x={finX + finPxW / 2}
                    y={finY + (effectiveCanvas.innerFrame.yMm * scale) / 2 + 3}
                    textAnchor="middle"
                    fontSize={8.5}
                    fill="#c4c9d4"
                  >
                    بالا: {effectiveRawCanvas.margins.top}mm
                  </text>
                  <rect
                    data-testid="canvas-margin-handle-top"
                    x={finX + effectiveCanvas.innerFrame.xMm * scale + (effectiveCanvas.innerFrame.widthMm * scale) / 2 - 14}
                    y={finY + effectiveCanvas.innerFrame.yMm * scale - 4}
                    width={28}
                    height={8}
                    rx={3}
                    fill="#4f46e5"
                    className="cursor-ns-resize"
                    onPointerDown={e => {
                      e.stopPropagation();
                      if (isTargetFaceLocked) {
                        notifyLockBlocked();
                        return;
                      }
                      const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
                      setDragCanvasState({
                        kind: 'margin-top',
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        initialCanvas: cloneCanvas(effectiveRawCanvas),
                        previewCanvas: cloneCanvas(effectiveRawCanvas),
                        initialSolvedZones: effectiveCanvas.zones,
                        innerSpanMm: effectiveCanvas.innerFrame.heightMm,
                      });
                    }}
                  />

                  {/* Bottom Margin */}
                  <text
                    x={finX + finPxW / 2}
                    y={
                      finY +
                      (effectiveCanvas.innerFrame.yMm + effectiveCanvas.innerFrame.heightMm) * scale +
                      (finPxH - (effectiveCanvas.innerFrame.yMm + effectiveCanvas.innerFrame.heightMm) * scale) / 2 +
                      3
                    }
                    textAnchor="middle"
                    fontSize={8.5}
                    fill="#c4c9d4"
                  >
                    پایین: {effectiveRawCanvas.margins.bottom}mm
                  </text>
                  <rect
                    data-testid="canvas-margin-handle-bottom"
                    x={finX + effectiveCanvas.innerFrame.xMm * scale + (effectiveCanvas.innerFrame.widthMm * scale) / 2 - 14}
                    y={finY + (effectiveCanvas.innerFrame.yMm + effectiveCanvas.innerFrame.heightMm) * scale - 4}
                    width={28}
                    height={8}
                    rx={3}
                    fill="#4f46e5"
                    className="cursor-ns-resize"
                    onPointerDown={e => {
                      e.stopPropagation();
                      if (isTargetFaceLocked) {
                        notifyLockBlocked();
                        return;
                      }
                      const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
                      setDragCanvasState({
                        kind: 'margin-bottom',
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        initialCanvas: cloneCanvas(effectiveRawCanvas),
                        previewCanvas: cloneCanvas(effectiveRawCanvas),
                        initialSolvedZones: effectiveCanvas.zones,
                        innerSpanMm: effectiveCanvas.innerFrame.heightMm,
                      });
                    }}
                  />

                  {/* Left Margin */}
                  <rect
                    data-testid="canvas-margin-handle-left"
                    x={finX + effectiveCanvas.innerFrame.xMm * scale - 4}
                    y={finY + effectiveCanvas.innerFrame.yMm * scale + (effectiveCanvas.innerFrame.heightMm * scale) / 2 - 14}
                    width={8}
                    height={28}
                    rx={3}
                    fill="#4f46e5"
                    className="cursor-ew-resize"
                    onPointerDown={e => {
                      e.stopPropagation();
                      if (isTargetFaceLocked) {
                        notifyLockBlocked();
                        return;
                      }
                      const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
                      setDragCanvasState({
                        kind: 'margin-left',
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        initialCanvas: cloneCanvas(effectiveRawCanvas),
                        previewCanvas: cloneCanvas(effectiveRawCanvas),
                        initialSolvedZones: effectiveCanvas.zones,
                        innerSpanMm: effectiveCanvas.innerFrame.widthMm,
                      });
                    }}
                  />

                  {/* Right Margin */}
                  <rect
                    data-testid="canvas-margin-handle-right"
                    x={finX + (effectiveCanvas.innerFrame.xMm + effectiveCanvas.innerFrame.widthMm) * scale - 4}
                    y={finY + effectiveCanvas.innerFrame.yMm * scale + (effectiveCanvas.innerFrame.heightMm * scale) / 2 - 14}
                    width={8}
                    height={28}
                    rx={3}
                    fill="#4f46e5"
                    className="cursor-ew-resize"
                    onPointerDown={e => {
                      e.stopPropagation();
                      if (isTargetFaceLocked) {
                        notifyLockBlocked();
                        return;
                      }
                      const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
                      setDragCanvasState({
                        kind: 'margin-right',
                        startSvgX: pt.x,
                        startSvgY: pt.y,
                        initialCanvas: cloneCanvas(effectiveRawCanvas),
                        previewCanvas: cloneCanvas(effectiveRawCanvas),
                        initialSolvedZones: effectiveCanvas.zones,
                        innerSpanMm: effectiveCanvas.innerFrame.widthMm,
                      });
                    }}
                  />
                </g>
              )}
            </g>
          )}

          {/* Drag & Drop Surface Objects Overlay (LIGHT_LINER, STEEL_STRIP, CNC_GROOVE, FLUTED) */}
          {(row.kind === 'FLAT_PANEL' ||
            row.kind === 'COLUMN' ||
            row.kind === 'COMPOSITE_PROJECT' ||
            row.kind === 'PARAMETRIC_ASSEMBLY') && (
            <Stage2DSurfaceObjectsSvgLayer
              row={row}
              faceId={activeFaceId ?? resolvedCanvasFromEngine?.faceId ?? null}
              panelWidthMm={finishedDims.widthMm}
              panelHeightMm={finishedDims.heightMm}
              finX={finX}
              finY={finY}
              scale={scale}
              svgRef={svgRef}
              viewW={viewW}
              viewH={viewH}
              selectedObjectId={selectedSurfaceObjId}
              onSelectObject={setSelectedSurfaceObjId}
            />
          )}

          {/* Face Features (Holes, Rect Cutouts, Windows, Corner Modifiers, Polygons) */}
          {solvedFaceFeatures && (
            <g data-testid="blueprint-face-features-layer">
              {solvedFaceFeatures.outerContour.length >= 3 && (
                <polygon
                  data-testid="blueprint-features-outer-contour"
                  points={solvedFaceFeatures.outerContour
                    .map(
                      pt =>
                        `${finX + pt.xMm * scale},${finY + (finishedDims.heightMm - pt.yMm) * scale}`,
                    )
                    .join(' ')}
                  fill="none"
                  stroke="#2dd4bf"
                  strokeWidth={1.6}
                />
              )}
              {solvedFaceFeatures.rectOpenings.map(ro => {
                const rx = finX + ro.minXMm * scale;
                const ry = finY + (finishedDims.heightMm - ro.maxYMm) * scale;
                const rw = ro.widthMm * scale;
                const rh = ro.heightMm * scale;
                const isWin = ro.kind === 'WINDOW_OPENING';
                return (
                  <g key={ro.id} data-testid={`blueprint-feature-rect-${ro.id}`}>
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      rx={ro.cornerRadiusMm * scale}
                      fill={isWin ? 'rgba(56, 189, 248, 0.22)' : 'rgba(15, 23, 42, 0.88)'}
                      stroke={isWin ? '#38bdf8' : '#f43f5e'}
                      strokeWidth={1.4}
                      strokeDasharray={ro.through ? undefined : '4 2'}
                    />
                    {isWin && (
                      <line
                        x1={rx + 4}
                        y1={ry + rh - 4}
                        x2={rx + rw - 4}
                        y2={ry + 4}
                        stroke="#7dd3fc"
                        strokeOpacity={0.5}
                        strokeWidth={1}
                      />
                    )}
                  </g>
                );
              })}
              {solvedFaceFeatures.holes.map(h => {
                const cx = finX + h.centerXMm * scale;
                const cy = finY + (finishedDims.heightMm - h.centerYMm) * scale;
                const r = Math.max(2, h.radiusMm * scale);
                return (
                  <circle
                    key={h.id}
                    data-testid={`blueprint-feature-hole-${h.id}`}
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="rgba(15, 23, 42, 0.9)"
                    stroke="#f43f5e"
                    strokeWidth={1.4}
                    strokeDasharray={h.through ? undefined : '3 2'}
                  />
                );
              })}
              {solvedFaceFeatures.polygons.map(poly => (
                <polygon
                  key={poly.id}
                  data-testid={`blueprint-feature-poly-${poly.id}`}
                  points={poly.vertices
                    .map(
                      pt =>
                        `${finX + pt.xMm * scale},${finY + (finishedDims.heightMm - pt.yMm) * scale}`,
                    )
                    .join(' ')}
                  fill="rgba(15, 23, 42, 0.85)"
                  stroke="#fbbf24"
                  strokeWidth={1.4}
                />
              ))}
            </g>
          )}

          {/* Positive Volumes (+Z Raised Pads, Applied Moldings, Positive Slats) */}
          {solvedPositiveVolumes && solvedPositiveVolumes.regions.length > 0 && (
            <g data-testid="stage2d-positive-volumes">
              {solvedPositiveVolumes.regions.map(reg => {
                if (reg.hidden) return null;
                const rx = finX + reg.minXMm * scale;
                const ry = finY + (finishedDims.heightMm - reg.maxYMm) * scale;
                const rw = Math.max(2, reg.widthMm * scale);
                const rh = Math.max(2, reg.heightMm * scale);
                const showLabel = rw >= 34 && rh >= 18 && reg.subKey !== 'left' && reg.subKey !== 'right';
                return (
                  <g
                    key={`${reg.opId}-${reg.subKey}`}
                    data-testid={`blueprint-positive-${reg.opId}-${reg.subKey}`}
                  >
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      rx={reg.cornerRadiusMm * scale}
                      fill="rgba(16, 185, 129, 0.16)"
                      stroke="#10b981"
                      strokeWidth={1.5}
                      strokeDasharray={reg.face === 'BACK' ? '4 2' : undefined}
                    />
                    {reg.mountMethod === 'MITER_BOX' && rw >= 16 && rh >= 16 && (
                      <g stroke="#34d399" strokeOpacity={0.65} strokeWidth={1}>
                        <line x1={rx} y1={ry} x2={rx + 6} y2={ry + 6} />
                        <line x1={rx + rw} y1={ry} x2={rx + rw - 6} y2={ry + 6} />
                        <line x1={rx} y1={ry + rh} x2={rx + 6} y2={ry + rh - 6} />
                        <line x1={rx + rw} y1={ry + rh} x2={rx + rw - 6} y2={ry + rh - 6} />
                      </g>
                    )}
                    {showLabel && (
                      <text
                        x={rx + rw / 2}
                        y={ry + rh / 2 + 3}
                        textAnchor="middle"
                        fontSize={9}
                        fontWeight={600}
                        fill="#6ee7b7"
                      >
                        +{reg.thicknessMm}mm
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* Hinge Cups (35mm circles) */}
          {computedHingeCircles.map((hc, idx) => (
            <g key={hc.id} data-testid={`blueprint-hinge-${idx + 1}`}>
              <circle
                cx={hc.cx}
                cy={hc.cy}
                r={Math.max(5, Math.min(14, 17.5 * scale))}
                fill={
                  hasHingeGrooveIssue?.severity === 'BLOCKED'
                    ? 'rgba(225, 29, 72, 0.25)'
                    : hasHingeGrooveIssue?.severity === 'WARNING'
                      ? 'rgba(217, 119, 6, 0.25)'
                      : 'rgba(100, 116, 139, 0.2)'
                }
                stroke={
                  hasHingeGrooveIssue?.severity === 'BLOCKED'
                    ? '#e11d48'
                    : hasHingeGrooveIssue?.severity === 'WARNING'
                      ? '#d97706'
                      : '#475569'
                }
                strokeWidth={1.5}
              />
              <circle cx={hc.cx} cy={hc.cy} r={2} fill="#334155" />
            </g>
          ))}

          {/* Top Cut Dimension Ruler */}
          {showCutOutline && (
            <g data-testid="blueprint-cut-width-ruler">
              <line x1={cutX} y1={cutY - 34} x2={cutX + cutPxW} y2={cutY - 34} stroke="#38bdf8" strokeWidth={1.1} />
              <line x1={cutX} y1={cutY - 38} x2={cutX} y2={cutY - 30} stroke="#38bdf8" strokeWidth={1.1} />
              <line x1={cutX + cutPxW} y1={cutY - 38} x2={cutX + cutPxW} y2={cutY - 30} stroke="#38bdf8" strokeWidth={1.1} />
              <text x={cutX + cutPxW / 2} y={cutY - 40} textAnchor="middle" fontSize={10} fontWeight={600} fill="#7dd3fc">
                برش عرض: {fmtDim(cutDims.widthMm, displayUnit, true)}
              </text>
            </g>
          )}

          {/* Bottom Finished Width Ruler (Clickable for Inline Edit) */}
          <g
            data-testid="blueprint-edit-width"
            onClick={compact ? undefined : () => {
              setEditingField('width');
              setEditDraftValue(toInputValue(finishedDims.widthMm, displayUnit));
            }}
            className={compact ? undefined : 'cursor-pointer'}
          >
            <line x1={finX} y1={finY + finPxH + 22} x2={finX + finPxW} y2={finY + finPxH + 22} stroke="#e5e7eb" strokeWidth={1.3} />
            <line x1={finX} y1={finY + finPxH + 17} x2={finX} y2={finY + finPxH + 27} stroke="#e5e7eb" strokeWidth={1.3} />
            <line x1={finX + finPxW} y1={finY + finPxH + 17} x2={finX + finPxW} y2={finY + finPxH + 27} stroke="#e5e7eb" strokeWidth={1.3} />
            <rect
              x={finX + finPxW / 2 - 48}
              y={finY + finPxH + 26}
              width={96}
              height={19}
              rx={4}
              fill="#25272c"
              stroke="#454a54"
            />
            <text
              x={finX + finPxW / 2}
              y={finY + finPxH + 39}
              textAnchor="middle"
              fontSize={10.5}
              fontWeight={700}
              fill="#f3f4f6"
            >
              {fmtDim(finishedDims.widthMm, displayUnit, true)}
            </text>
          </g>

          {/* Left Finished Height Ruler (Clickable for Inline Edit) */}
          <g
            data-testid="blueprint-edit-height"
            onClick={compact ? undefined : () => {
              setEditingField('height');
              setEditDraftValue(toInputValue(finishedDims.heightMm, displayUnit));
            }}
            className={compact ? undefined : 'cursor-pointer'}
          >
            <line x1={finX - 24} y1={finY} x2={finX - 24} y2={finY + finPxH} stroke="#e5e7eb" strokeWidth={1.3} />
            <line x1={finX - 29} y1={finY} x2={finX - 19} y2={finY} stroke="#e5e7eb" strokeWidth={1.3} />
            <line x1={finX - 29} y1={finY + finPxH} x2={finX - 19} y2={finY + finPxH} stroke="#e5e7eb" strokeWidth={1.3} />
            <rect
              x={finX - 102}
              y={finY + finPxH / 2 - 10}
              width={72}
              height={20}
              rx={4}
              fill="#25272c"
              stroke="#454a54"
            />
            <text
              x={finX - 66}
              y={finY + finPxH / 2 + 4}
              textAnchor="middle"
              fontSize={10.5}
              fontWeight={700}
              fill="#f3f4f6"
            >
              {fmtDim(finishedDims.heightMm, displayUnit, true)}
            </text>
          </g>

          {/* Right Cut Height Ruler */}
          {showCutOutline && (
            <g data-testid="blueprint-cut-height-ruler">
              <line x1={cutX + cutPxW + 20} y1={cutY} x2={cutX + cutPxW + 20} y2={cutY + cutPxH} stroke="#38bdf8" strokeWidth={1.1} />
              <text
                x={cutX + cutPxW + 26}
                y={cutY + cutPxH / 2 + 4}
                textAnchor="start"
                fontSize={10}
                fontWeight={600}
                fill="#7dd3fc"
              >
                برش: {fmtDim(cutDims.heightMm, displayUnit, true)}
              </text>
            </g>
          )}
        </svg>
        </BlueprintMeasure>

        {/* Inline Dimension Edit Overlay */}
        {editingField && (
          <div
            data-testid={`blueprint-inline-editor-${editingField}`}
            className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded border border-[#38bdf8] bg-[#24262b] px-2.5 py-1.5 shadow-xl"
            dir="rtl"
          >
            <span className="text-[11px] font-medium text-[#e5e7eb]">
              {editingField === 'width' ? 'عرض نهایی' : 'ارتفاع نهایی'} ({displayUnit}):
            </span>
            <input
              data-testid={`blueprint-inline-input-${editingField}`}
              type="text"
              autoFocus
              value={editDraftValue}
              onChange={e => setEditDraftValue(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitInlineDimension(editingField);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingField(null);
                }
              }}
              onBlur={() => commitInlineDimension(editingField)}
              className="h-7 w-24 rounded border border-[#454a54] bg-[#1c1e22] px-2 text-center font-mono text-xs text-[#f3f4f6] focus:border-[#38bdf8] focus:outline-none"
            />
          </div>
        )}

        {/* Direct On-Canvas 4-Margin Numeric Popover (cm) */}
        {editingMarginSide && (
          <div
            data-testid="blueprint-margin-popover"
            className="absolute top-3 left-3 z-20 w-56 space-y-2 rounded-lg border-2 border-[#38bdf8] bg-[#24262b] p-2.5 shadow-2xl"
            dir="rtl"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#f3f4f6]">
              <span>
                ویرایش حاشیه{' '}
                {editingMarginSide === 'top'
                  ? 'بالا'
                  : editingMarginSide === 'bottom'
                    ? 'پایین'
                    : editingMarginSide === 'left'
                      ? 'چپ'
                      : 'راست'}{' '}
                (cm)
              </span>
              <button
                type="button"
                onClick={() => setEditingMarginSide(null)}
                className="text-[#9ca3af] hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                data-testid="blueprint-margin-popover-input"
                type="text"
                inputMode="decimal"
                autoFocus
                value={marginDraftCm}
                onChange={e => setMarginDraftCm(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitDirectMargin();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setEditingMarginSide(null);
                  }
                }}
                dir="ltr"
                className="h-7 flex-1 rounded border border-[#454a54] bg-[#1c1e22] px-2 text-center font-mono text-xs text-[#f3f4f6] focus:border-[#38bdf8] focus:outline-none"
              />
              <button
                type="button"
                data-testid="blueprint-margin-popover-apply"
                onClick={commitDirectMargin}
                className="h-7 rounded bg-[#0284c7] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0ea5e9]"
              >
                ثبت
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Surface Objects Palette & Coordinate Inspector */}
      {!compact && (row.kind === 'FLAT_PANEL' ||
        row.kind === 'COLUMN' ||
        row.kind === 'COMPOSITE_PROJECT' ||
        row.kind === 'PARAMETRIC_ASSEMBLY') && (
        <Stage2DSurfaceObjectsBar
          row={row}
          faceId={activeFaceId ?? resolvedCanvasFromEngine?.faceId ?? null}
          panelWidthMm={finishedDims.widthMm}
          panelHeightMm={finishedDims.heightMm}
          displayUnit={displayUnit}
          selectedObjectId={selectedSurfaceObjId}
          onSelectObject={setSelectedSurfaceObjId}
        />
      )}
    </div>
  );
}
