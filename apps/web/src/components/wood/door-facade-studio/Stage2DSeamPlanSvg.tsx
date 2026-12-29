'use client';

import * as React from 'react';
import {
  type ColumnGeometrySnapshot,
  type ColumnSpec,
  type CompiledStudioRow,
  type CurveArchSpec,
  type DfmIssue,
  type PolygonColumn,
  type RectFilletedSpec,
  type SeamPlacementSnapshot,
  solveCurveArch,
  solvePolygonColumn,
  solveRectFilleted,
  type StudioColumnRowSpec,
  type StudioCurveArchRowSpec,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';
import { type StudioDisplayUnit, useStudioStore } from './studio-store';

export interface Stage2DSeamPlanSvgProps {
  row: StudioRow | null;
  compiledRow: CompiledStudioRow | null;
  activeFaceId: string | null;
  onSelectFace: (faceId: string) => void;
  displayUnit: StudioDisplayUnit;
  className?: string;
}

function fmtUnit(mm: number, unit: StudioDisplayUnit): string {
  if (unit === 'cm') {
    const cm = Math.round((mm / 10) * 100) / 100;
    return `${cm}cm`;
  }
  const r = Math.round(mm * 10) / 10;
  return `${r}mm`;
}

function getSvgPoint(
  svg: SVGSVGElement | null,
  clientX: number,
  clientY: number,
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  if (!svg) return { x: 0, y: 0 };
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * viewW,
    y: ((clientY - rect.top) / rect.height) * viewH,
  };
}

function PolygonCrossSectionView({
  row,
  compiledRow,
  activeFaceId,
  onSelectFace,
  displayUnit,
}: {
  row: StudioRow;
  compiledRow: CompiledStudioRow;
  activeFaceId: string | null;
  onSelectFace: (faceId: string) => void;
  displayUnit: StudioDisplayUnit;
}) {
  const updatePolygonVertices = useStudioStore(s => s.updatePolygonVertices);
  const showGrid = useStudioStore(s => s.showGrid);
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  const colSpec = (row.spec as StudioColumnRowSpec).columnSpec as ColumnSpec | undefined;
  const isCustomPoly = colSpec?.kind === 'CUSTOM_POLYGON';
  const rawVertices = isCustomPoly ? (colSpec as Extract<PolygonColumn, { kind: 'CUSTOM_POLYGON' }>).vertices : [];

  const [dragState, setDragState] = React.useState<{
    vertexIndex: number;
    previewVertices: Array<{ xMm: number; yMm: number }>;
  } | null>(null);

  const liveSolve = React.useMemo(() => {
    if (!dragState || !isCustomPoly) return null;
    const nextSpec: PolygonColumn = {
      ...(colSpec as Extract<PolygonColumn, { kind: 'CUSTOM_POLYGON' }>),
      vertices: dragState.previewVertices,
    };
    return solvePolygonColumn(nextSpec);
  }, [dragState, isCustomPoly, colSpec]);

  // Composite CUSTOMER_CUTLIST fallback when no closed polygon geometry exists
  const colGeom: ColumnGeometrySnapshot | undefined = compiledRow.columnGeometries[0];
  if (!colGeom) {
    const stripBoms = compiledRow.bomItems.filter(
      b => b.partKind === 'COMPONENT' && b.partKey.startsWith('strip-'),
    );
    return (
      <div data-testid="stage2d-seam-plan-composite-detached" className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[#c4c9d4]" dir="rtl">
          <span>نمای قطعات مجزا (COMPOSITE_STRIPS — DETACHED_PARTS)</span>
          <span className="rounded border border-[#454a54] bg-[#2a2d34] px-2 py-0.5 font-mono text-[10px] text-[#7dd3fc]">
            {stripBoms.length} قطعه
          </span>
        </div>
        <svg viewBox="0 0 640 300" className="w-full rounded border border-[#3a3d45] bg-[#1c1e22]">
          {stripBoms.map((b, idx) => {
            const x = 30 + idx * 95;
            const faceId = b.faceId ?? b.partKey.replace(/^strip-/, '');
            const isActive = activeFaceId === faceId;
            return (
              <g
                key={b.partId}
                data-testid={`seam-face-F${idx + 1}`}
                data-ctx-face-id={faceId}
                onClick={() => onSelectFace(faceId)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={90}
                  width={Math.min(75, Math.max(24, b.finishedDims.widthMm * 0.25))}
                  height={Math.max(12, b.thicknessMm * 0.9)}
                  fill={b.materialRole === 'HIDDEN_SUBSTRUCTURE' ? '#333741' : '#3b3322'}
                  stroke={isActive ? '#38bdf8' : '#f59e0b'}
                  strokeWidth={isActive ? 2.4 : 1.3}
                />
                <text x={x + 16} y={78} fontSize={10} fontWeight={700} fill="#f3f4f6">
                  F{idx + 1}
                </text>
                <text x={x + 16} y={132} fontSize={9} fill="#c4c9d4">
                  {fmtUnit(b.finishedDims.widthMm, displayUnit)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  const effectiveOuter =
    liveSolve && liveSolve.status !== 'BLOCKED'
      ? liveSolve.outerVertices
      : dragState
        ? dragState.previewVertices
        : colGeom.outerVertices;
  const effectiveInner =
    liveSolve && liveSolve.status !== 'BLOCKED'
      ? liveSolve.innerVertices
      : dragState
        ? []
        : (colGeom.innerVertices ?? []);
  const effectiveEdges =
    liveSolve && liveSolve.status !== 'BLOCKED' ? liveSolve.edges : colGeom.edges;
  const effectiveBulkhead =
    liveSolve && liveSolve.status !== 'BLOCKED' ? liveSolve.bulkheads[0] : colGeom.bulkheads[0];
  const liveIssues: DfmIssue[] = liveSolve ? liveSolve.issues : compiledRow.dfmIssues;

  const allPts = [...effectiveOuter, ...(dragState ? [] : rawVertices)];
  const xs = allPts.map(p => p.xMm);
  const ys = allPts.map(p => p.yMm);
  const minX = Math.min(...xs, 0);
  const maxX = Math.max(...xs, 100);
  const minY = Math.min(...ys, 0);
  const maxY = Math.max(...ys, 100);

  const spanX = Math.max(40, maxX - minX);
  const spanY = Math.max(40, maxY - minY);
  const viewW = 640;
  const viewH = 380;
  const pad = 64;
  const scale = Math.min((viewW - pad * 2) / spanX, (viewH - pad * 2) / spanY);
  const offsetX = (viewW - spanX * scale) / 2 - minX * scale;
  const offsetY = (viewH - spanY * scale) / 2 - minY * scale;

  const toSvg = (p: { xMm: number; yMm: number }) => ({
    x: offsetX + p.xMm * scale,
    y: viewH - (offsetY + p.yMm * scale),
  });
  const toMm = (sx: number, sy: number) => ({
    xMm: Math.round(((sx - offsetX) / scale) * 10) / 10,
    yMm: Math.round(((viewH - sy - offsetY) / scale) * 10) / 10,
  });

  const outerPath =
    effectiveOuter.length >= 2
      ? effectiveOuter
          .map((p, idx) => {
            const sp = toSvg(p);
            return `${idx === 0 ? 'M' : 'L'} ${sp.x} ${sp.y}`;
          })
          .join(' ') + (liveSolve?.status === 'BLOCKED' ? '' : ' Z')
      : '';

  const innerPath =
    effectiveInner.length >= 3
      ? effectiveInner
          .map((p, idx) => {
            const sp = toSvg(p);
            return `${idx === 0 ? 'M' : 'L'} ${sp.x} ${sp.y}`;
          })
          .join(' ') + ' Z'
      : '';

  const bhPath =
    effectiveBulkhead?.vertices && effectiveBulkhead.vertices.length >= 3
      ? effectiveBulkhead.vertices
          .map((p, idx) => {
            const sp = toSvg(p);
            return `${idx === 0 ? 'M' : 'L'} ${sp.x} ${sp.y}`;
          })
          .join(' ') + ' Z'
      : '';

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
    const mm = toMm(pt.x, pt.y);
    const next = dragState.previewVertices.map((v, idx) =>
      idx === dragState.vertexIndex ? mm : v,
    );
    setDragState({ ...dragState, previewVertices: next });
  };

  const handlePointerUp = () => {
    if (!dragState) return;
    updatePolygonVertices(row.studioRowId, dragState.previewVertices);
    setDragState(null);
  };

  const activeVerticesForHandles = dragState ? dragState.previewVertices : rawVertices;

  return (
    <div data-testid="stage2d-seam-plan-column" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c4c9d4]" dir="rtl">
        <span>
          مقطع عرضی ستون ({colGeom.kind}) — زاویه فارسی‌بر، بک‌هد داخلی و وجوه قابل انتخاب
          {isCustomPoly ? ' (رئوس قابل کشیدن)' : ''}
        </span>
        {liveIssues.length > 0 && (
          <span
            data-testid="polygon-live-feedback"
            className={cn(
              'rounded px-2 py-0.5 font-medium',
              liveIssues.some(i => i.severity === 'BLOCKED')
                ? 'bg-rose-950/60 text-rose-300'
                : 'bg-amber-950/60 text-amber-300',
            )}
          >
            {liveIssues[0]!.code}: {liveIssues[0]!.message}
          </span>
        )}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="w-full touch-none rounded border border-[#3a3d45] bg-[#1c1e22]"
        role="img"
        aria-label="Column Cross-Section Plan"
      >
        <defs>
          <pattern id="cadGridPoly" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#262930" strokeWidth="0.8" />
          </pattern>
        </defs>
        {showGrid && <rect x={0} y={0} width={viewW} height={viewH} fill="url(#cadGridPoly)" />}

        {/* Outer & Inner polygon cavity fill */}
        {outerPath && (
          <path
            d={outerPath}
            fill={liveSolve?.status === 'BLOCKED' ? 'rgba(136,19,55,0.35)' : '#2f333c'}
            stroke={liveSolve?.status === 'BLOCKED' ? '#fb7185' : '#f59e0b'}
            strokeWidth={1.5}
          />
        )}
        {innerPath && (
          <path d={innerPath} fill="#1c1e22" stroke="#9ca3af" strokeWidth={1.2} strokeDasharray="3 2" />
        )}

        {/* Bulkhead interior plate */}
        {bhPath && (
          <path
            data-testid="column-bulkhead-polygon"
            d={bhPath}
            fill="#0c4a6e"
            fillOpacity={0.35}
            stroke="#38bdf8"
            strokeWidth={1.2}
            strokeDasharray="4 2"
          />
        )}
        {!bhPath && effectiveBulkhead?.widthMm && effectiveBulkhead?.depthMm && (
          <rect
            data-testid="column-bulkhead-rect"
            x={viewW / 2 - (effectiveBulkhead.widthMm * scale) / 2}
            y={viewH / 2 - (effectiveBulkhead.depthMm * scale) / 2}
            width={effectiveBulkhead.widthMm * scale}
            height={effectiveBulkhead.depthMm * scale}
            fill="#0c4a6e"
            fillOpacity={0.35}
            stroke="#38bdf8"
            strokeWidth={1.2}
            strokeDasharray="4 2"
          />
        )}

        {/* Clickable edges F1..FN + bevel angle callouts */}
        {effectiveEdges.map((edge, idx) => {
          const a = effectiveOuter[idx];
          const b = effectiveOuter[(idx + 1) % effectiveOuter.length];
          if (!a || !b) return null;
          const sa = toSvg(a);
          const sb = toSvg(b);
          const mx = (sa.x + sb.x) / 2;
          const my = (sa.y + sb.y) / 2;
          const faceId = edge.faceId ?? `face-${edge.edgeIndex}`;
          const isActive = activeFaceId === faceId || activeFaceId === `F${idx + 1}`;
          const isHidden = edge.role === 'HIDDEN_WALL';

          // Outward label offset from centroid
          const cx = viewW / 2;
          const cy = viewH / 2;
          const dx = mx - cx;
          const dy = my - cy;
          const dist = Math.hypot(dx, dy) || 1;
          const lx = mx + (dx / dist) * 20;
          const ly = my + (dy / dist) * 20;

          return (
            <g
              key={`${faceId}-${idx}`}
              data-testid={`seam-face-F${idx + 1}`}
              data-ctx-face-id={faceId}
              onClick={() => onSelectFace(faceId)}
              className="cursor-pointer"
            >
              <line
                x1={sa.x}
                y1={sa.y}
                x2={sb.x}
                y2={sb.y}
                stroke={isActive ? '#38bdf8' : isHidden ? '#6b7280' : '#f59e0b'}
                strokeWidth={isActive ? 4.5 : 3}
                strokeLinecap="round"
              />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill={isActive ? '#7dd3fc' : '#f3f4f6'}
              >
                F{idx + 1} ({fmtUnit(edge.lengthMm, displayUnit)})
              </text>
              <text
                x={sa.x + (sa.x - cx) * 0.12}
                y={sa.y + (sa.y - cy) * 0.12}
                textAnchor="middle"
                fontSize={8.5}
                fill="#7dd3fc"
              >
                ∠{edge.edgeBevelDeg.toFixed(1)}°
              </text>
            </g>
          );
        })}

        {/* Draggable CUSTOM_POLYGON vertex handles */}
        {isCustomPoly &&
          activeVerticesForHandles.map((v, vIdx) => {
            const sp = toSvg(v);
            return (
              <circle
                key={`vertex-handle-${vIdx}`}
                data-testid={`polygon-vertex-handle-${vIdx}`}
                cx={sp.x}
                cy={sp.y}
                r={6}
                fill={dragState?.vertexIndex === vIdx ? '#4f46e5' : '#ffffff'}
                stroke="#4f46e5"
                strokeWidth={2}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={e => {
                  e.stopPropagation();
                  setDragState({
                    vertexIndex: vIdx,
                    previewVertices: rawVertices.map(p => ({ ...p })),
                  });
                }}
              />
            );
          })}
      </svg>
    </div>
  );
}

function CurveSeamPlanView({
  row,
  compiledRow,
  displayUnit,
}: {
  row: StudioRow;
  compiledRow: CompiledStudioRow;
  displayUnit: StudioDisplayUnit;
}) {
  const updateCurveGeometry = useStudioStore(s => s.updateCurveGeometry);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const sp = row.spec as StudioCurveArchRowSpec;
  const curveSpec = sp.curveArchSpec as CurveArchSpec | undefined;

  const [dragInfo, setDragInfo] = React.useState<{
    kind: 'radius' | 'end_angle' | 'start_offset';
    arcIndex: number;
    finishedRadiusMm: number;
    sweepDeg: number;
    curveStartMm: number;
    curveEndMm: number;
  } | null>(null);

  const liveSolve = React.useMemo(() => {
    if (!dragInfo || !curveSpec) return null;
    const patchedSpec: CurveArchSpec = JSON.parse(JSON.stringify(curveSpec)) as CurveArchSpec;
    const targetArc =
      dragInfo.arcIndex === 1 && patchedSpec.kind === 'DOUBLE_EDGE'
        ? (patchedSpec.secondArc ?? patchedSpec.arc)
        : patchedSpec.arc;
    targetArc.geometryMode = 'RADIUS_ANGLE';
    targetArc.finishedRadiusMm = dragInfo.finishedRadiusMm;
    targetArc.sweepDeg = dragInfo.sweepDeg;
    targetArc.curveStartMm = dragInfo.curveStartMm;
    targetArc.curveEndMm = Math.max(dragInfo.curveStartMm + 10, dragInfo.curveEndMm);
    if (dragInfo.arcIndex === 1 && patchedSpec.kind === 'DOUBLE_EDGE') {
      patchedSpec.secondArc = targetArc;
    }
    return solveCurveArch(patchedSpec);
  }, [dragInfo, curveSpec]);

  const curveDev = compiledRow.curveDevelopments[0];
  if (!curveDev) {
    return (
      <div
        data-testid="stage2d-seam-plan-empty"
        className="flex h-72 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500"
      >
        داده‌های توسعه قوس برای این ردیف در دسترس نیست.
      </div>
    );
  }

  const arcs =
    liveSolve && liveSolve.status !== 'BLOCKED'
      ? liveSolve.arcs
      : curveDev.arcs && curveDev.arcs.length > 0
        ? curveDev.arcs
        : [
            {
              arcIndex: 0,
              method: curveDev.method,
              curvatureDirection: curveDev.curvatureDirection,
              finishedRadiusMm: curveDev.finishedRadiusMm,
              sweepDeg: curveDev.sweepDeg,
              ribRadiusMm: curveDev.ribRadiusMm,
              layers: curveDev.layers,
              kerf: curveDev.kerf,
              segmented: curveDev.segmented,
              ribs: curveDev.ribs ?? [],
              studs: curveDev.studs ?? [],
            },
          ];

  const viewW = 700;
  const viewH = arcs.length > 1 ? 420 : 380;
  const panelW = arcs.length > 1 ? viewW / 2 : viewW;

  const seamByArcAndLayer = (arcIndex: number): SeamPlacementSnapshot[] =>
    compiledRow.seamPlacements.filter(s => (s.arcIndex ?? 0) === arcIndex);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragInfo) return;
    const pt = getSvgPoint(svgRef.current, e.clientX, e.clientY, viewW, viewH);
    const arc = arcs[dragInfo.arcIndex] ?? arcs[0]!;
    const cx = dragInfo.arcIndex * panelW + panelW / 2;
    const cy = viewH * 0.78;
    const maxR = Math.max(arc.finishedRadiusMm, arc.ribRadiusMm ?? arc.finishedRadiusMm) + 30;
    const scale = Math.min((panelW - 80) / (maxR * 2), (viewH * 0.65) / maxR);
    const dx = pt.x - cx;
    const dy = cy - pt.y; // up is positive
    const distMm = Math.max(30, Math.round(Math.hypot(dx, dy) / Math.max(0.01, scale)));

    if (dragInfo.kind === 'radius') {
      setDragInfo({ ...dragInfo, finishedRadiusMm: distMm });
    } else if (dragInfo.kind === 'end_angle') {
      const angRad = Math.atan2(Math.max(1, dy), dx);
      const deg = Math.min(350, Math.max(15, Math.round(180 - (angRad * 180) / Math.PI)));
      setDragInfo({ ...dragInfo, sweepDeg: deg });
    } else {
      const shift = Math.max(0, Math.round(dragInfo.curveStartMm + (dx / Math.max(0.01, scale)) * 0.1));
      setDragInfo({ ...dragInfo, curveStartMm: shift });
    }
  };

  const handlePointerUp = () => {
    if (!dragInfo) return;
    updateCurveGeometry(
      row.studioRowId,
      {
        geometryMode: 'RADIUS_ANGLE',
        finishedRadiusMm: dragInfo.finishedRadiusMm,
        sweepDeg: dragInfo.sweepDeg,
        curveStartMm: dragInfo.curveStartMm,
      },
      dragInfo.arcIndex,
    );
    setDragInfo(null);
  };

  return (
    <div data-testid="stage2d-seam-plan-curve" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c4c9d4]" dir="rtl">
        <span>
          پلان مهندسی قوس و درزها ({curveDev.kind} · {curveDev.method} ·{' '}
          {curveDev.curvatureDirection === 'CONCAVE' ? 'مقعر' : 'محدب'})
          {arcs.length > 1 ? ' — نمای همزمان هر دو لبه (DOUBLE_EDGE)' : ''}
        </span>
        {liveSolve?.status === 'BLOCKED' && (
          <span data-testid="curve-live-feedback" className="rounded bg-rose-950/60 px-2 py-0.5 font-medium text-rose-300">
            {liveSolve.issues[0]?.code}: {liveSolve.issues[0]?.message}
          </span>
        )}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="w-full touch-none rounded border border-[#3a3d45] bg-[#1c1e22]"
        role="img"
        aria-label="Curve Seam and Substructure Plan"
      >
        <defs>
          <pattern id="cadGridCurve" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#262930" strokeWidth="0.8" />
          </pattern>
        </defs>
        <rect x={0} y={0} width={viewW} height={viewH} fill="url(#cadGridCurve)" />
        {arcs.map((arc, idx) => {
          const cx = idx * panelW + panelW / 2;
          const cy = viewH * 0.78;
          const ribR = arc.ribRadiusMm ?? arc.finishedRadiusMm;
          const maxLayerR = Math.max(
            arc.finishedRadiusMm,
            ribR,
            ...arc.layers.map(l => l.neutralAxisRadiusMm + l.thicknessMm),
          );
          const scale = Math.min((panelW - 90) / (maxLayerR * 2), (viewH * 0.6) / maxLayerR);
          const sweepRad = (arc.sweepDeg * Math.PI) / 180;
          const startAngle = Math.PI / 2 + sweepRad / 2;
          const endAngle = Math.PI / 2 - sweepRad / 2;

          const polar = (rMm: number, frac: number) => {
            const ang = startAngle - frac * sweepRad;
            return {
              x: cx + rMm * scale * Math.cos(ang),
              y: cy - rMm * scale * Math.sin(ang),
              ang,
            };
          };

          const arcPath = (rMm: number) => {
            const p0 = polar(rMm, 0);
            const p1 = polar(rMm, 1);
            const largeArc = arc.sweepDeg > 180 ? 1 : 0;
            return `M ${p0.x} ${p0.y} A ${rMm * scale} ${rMm * scale} 0 ${largeArc} 1 ${p1.x} ${p1.y}`;
          };

          const arcSeams = seamByArcAndLayer(arc.arcIndex);
          const minStagger = arcSeams.find(s => s.minAchievedStaggerMm !== undefined)?.minAchievedStaggerMm;

          // Collect all seam points for stagger ruler between layer 0 and layer 1
          const seamPoints: Array<{ layerIndex: number; x: number; y: number; arcPosMm: number; aux: boolean }> = [];
          for (const spItem of arcSeams) {
            const layer = arc.layers.find(l => l.layerIndex === spItem.layerIndex);
            const layerR = layer?.neutralAxisRadiusMm ?? arc.finishedRadiusMm;
            for (const sm of spItem.seams) {
              const frac = sweepRad > 0 ? sm.thetaRad / sweepRad : 0.5;
              const pt = polar(layerR, Math.min(1, Math.max(0, frac)));
              seamPoints.push({
                layerIndex: spItem.layerIndex,
                x: pt.x,
                y: pt.y,
                arcPosMm: sm.arcPositionMm,
                aux: sm.auxiliaryDoubleStudInserted,
              });
            }
          }

          const radiusHandle = polar(arc.finishedRadiusMm, 0.5);
          const startHandle = polar(arc.finishedRadiusMm, 0);
          const endHandle = polar(arc.finishedRadiusMm, 1);

          return (
            <g key={`arc-plan-${arc.arcIndex}`} data-testid={`curve-arc-plan-${arc.arcIndex}`}>
              {arcs.length > 1 && idx > 0 && (
                <line x1={idx * panelW} y1={16} x2={idx * panelW} y2={viewH - 16} stroke="#3a3d45" strokeDasharray="4 3" />
              )}

              <text x={cx} y={24} textAnchor="middle" fontSize={11} fontWeight={700} fill="#f3f4f6">
                {arcs.length > 1 ? `قوس ${idx + 1} (Arc ${idx + 1})` : 'پلان قوس و زیرساخت'} — R={fmtUnit(arc.finishedRadiusMm, displayUnit)}, ∠{arc.sweepDeg.toFixed(1)}°
              </text>

              {/* Rib arc */}
              <path
                data-testid={`curve-rib-arc-${arc.arcIndex}`}
                d={arcPath(ribR)}
                fill="none"
                stroke="#38bdf8"
                strokeWidth={2.5}
                strokeDasharray="6 3"
              />

              {/* Stacked skin layers */}
              {arc.layers.map((layer, lIdx) => (
                <path
                  key={`layer-${layer.layerIndex}`}
                  data-testid={`curve-skin-layer-${arc.arcIndex}-${layer.layerIndex}`}
                  d={arcPath(layer.neutralAxisRadiusMm)}
                  fill="none"
                  stroke={lIdx === 0 ? '#fbbf24' : lIdx === 1 ? '#818cf8' : '#2dd4bf'}
                  strokeWidth={Math.max(2, layer.thicknessMm * scale * 0.85)}
                  opacity={0.85}
                />
              ))}

              {/* Segmented faceted polygon overlay when method === SEGMENTED_FACETED */}
              {arc.segmented && arc.segmented.vertices.length >= 2 && (
                <path
                  data-testid={`curve-segmented-facets-${arc.arcIndex}`}
                  d={arc.segmented.vertices
                    .map((_, vIdx) => {
                      const frac = vIdx / Math.max(1, arc.segmented!.vertices.length - 1);
                      const pt = polar(arc.finishedRadiusMm, frac);
                      return `${vIdx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke="#7c3aed"
                  strokeWidth={1.6}
                />
              )}

              {/* Vertical angular studs */}
              {(arc.studs ?? []).map(st => {
                const frac = sweepRad > 0 ? st.thetaRad / sweepRad : 0;
                const pt = polar(ribR, Math.min(1, Math.max(0, frac)));
                const ux = Math.cos(pt.ang);
                const uy = -Math.sin(pt.ang);
                return (
                  <g key={st.studId} data-testid={`curve-stud-${st.studId}`}>
                    <line
                      x1={pt.x - ux * 6}
                      y1={pt.y - uy * 6}
                      x2={pt.x + ux * 6}
                      y2={pt.y + uy * 6}
                      stroke="#e5e7eb"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}

              {/* Auxiliary double studs */}
              {arcSeams.flatMap(spItem => spItem.auxiliaryStuds ?? []).map((aux, aIdx) => {
                const frac = sweepRad > 0 ? aux.thetaRad / sweepRad : 0;
                const pt = polar(ribR, Math.min(1, Math.max(0, frac)));
                return (
                  <g key={`${aux.studId}-${aIdx}`} data-testid={`curve-aux-double-stud-${aux.studId}`}>
                    <rect
                      x={pt.x - 5}
                      y={pt.y - 5}
                      width={10}
                      height={10}
                      fill="#fef08a"
                      stroke="#ca8a04"
                      strokeWidth={1.6}
                    />
                  </g>
                );
              })}

              {/* Staggered seam markers */}
              {seamPoints.map((sm, sIdx) => (
                <g key={`seam-marker-${sIdx}`} data-testid={`curve-seam-marker-${arc.arcIndex}-${sm.layerIndex}-${sIdx}`}>
                  <circle
                    cx={sm.x}
                    cy={sm.y}
                    r={5}
                    fill={sm.aux ? '#f59e0b' : '#e11d48'}
                    stroke="#ffffff"
                    strokeWidth={1.4}
                  />
                </g>
              ))}

              {/* Stagger distance ruler */}
              {minStagger !== undefined && seamPoints.length >= 2 && (
                <g data-testid={`curve-stagger-ruler-${arc.arcIndex}`}>
                  <line
                    x1={seamPoints[0]!.x}
                    y1={seamPoints[0]!.y - 16}
                    x2={seamPoints[1]!.x}
                    y2={seamPoints[1]!.y - 16}
                    stroke="#059669"
                    strokeWidth={1.5}
                    strokeDasharray="3 2"
                  />
                  <rect
                    x={(seamPoints[0]!.x + seamPoints[1]!.x) / 2 - 28}
                    y={(seamPoints[0]!.y + seamPoints[1]!.y) / 2 - 28}
                    width={56}
                    height={16}
                    rx={3}
                    fill="#ecfdf5"
                    stroke="#059669"
                  />
                  <text
                    x={(seamPoints[0]!.x + seamPoints[1]!.x) / 2}
                    y={(seamPoints[0]!.y + seamPoints[1]!.y) / 2 - 17}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={700}
                    fill="#047857"
                  >
                    {fmtUnit(minStagger, displayUnit)}
                  </text>
                </g>
              )}

              {/* Radius line & draggable handles (radius, start, end) */}
              <line
                x1={cx}
                y1={cy}
                x2={radiusHandle.x}
                y2={radiusHandle.y}
                stroke="#94a3b8"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <circle
                data-testid={`curve-radius-handle-${arc.arcIndex}`}
                cx={radiusHandle.x}
                cy={radiusHandle.y}
                r={6}
                fill="#ffffff"
                stroke="#0284c7"
                strokeWidth={2.2}
                className="cursor-ns-resize"
                onPointerDown={e => {
                  e.stopPropagation();
                  const arcInput =
                    idx === 1 && curveSpec?.kind === 'DOUBLE_EDGE'
                      ? (curveSpec.secondArc ?? curveSpec.arc)
                      : curveSpec?.arc;
                  setDragInfo({
                    kind: 'radius',
                    arcIndex: idx,
                    finishedRadiusMm: arc.finishedRadiusMm,
                    sweepDeg: arc.sweepDeg,
                    curveStartMm: arcInput?.curveStartMm ?? 0,
                    curveEndMm: arcInput?.curveEndMm ?? 400,
                  });
                }}
              />
              <circle
                data-testid={`curve-start-handle-${arc.arcIndex}`}
                cx={startHandle.x}
                cy={startHandle.y}
                r={5}
                fill="#ffffff"
                stroke="#10b981"
                strokeWidth={2}
                className="cursor-ew-resize"
                onPointerDown={e => {
                  e.stopPropagation();
                  const arcInput =
                    idx === 1 && curveSpec?.kind === 'DOUBLE_EDGE'
                      ? (curveSpec.secondArc ?? curveSpec.arc)
                      : curveSpec?.arc;
                  setDragInfo({
                    kind: 'start_offset',
                    arcIndex: idx,
                    finishedRadiusMm: arc.finishedRadiusMm,
                    sweepDeg: arc.sweepDeg,
                    curveStartMm: arcInput?.curveStartMm ?? 0,
                    curveEndMm: arcInput?.curveEndMm ?? 400,
                  });
                }}
              />
              <circle
                data-testid={`curve-end-handle-${arc.arcIndex}`}
                cx={endHandle.x}
                cy={endHandle.y}
                r={5}
                fill="#ffffff"
                stroke="#f59e0b"
                strokeWidth={2}
                className="cursor-grab"
                onPointerDown={e => {
                  e.stopPropagation();
                  const arcInput =
                    idx === 1 && curveSpec?.kind === 'DOUBLE_EDGE'
                      ? (curveSpec.secondArc ?? curveSpec.arc)
                      : curveSpec?.arc;
                  setDragInfo({
                    kind: 'end_angle',
                    arcIndex: idx,
                    finishedRadiusMm: arc.finishedRadiusMm,
                    sweepDeg: arc.sweepDeg,
                    curveStartMm: arcInput?.curveStartMm ?? 0,
                    curveEndMm: arcInput?.curveEndMm ?? 400,
                  });
                }}
              />

              {/* Legend footer */}
              <text x={cx} y={viewH - 16} textAnchor="middle" fontSize={9.5} fill="#c4c9d4">
                دنده: {arc.ribs?.length ?? 0} | استاد: {arc.studs?.length ?? 0} | لایه پوسته: {arc.layers.length}
                {minStagger !== undefined ? ` | حداقل فاصله درز: ${fmtUnit(minStagger, displayUnit)}` : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function RectFilletedCrossSectionView({
  row,
  activeFaceId,
  onSelectFace,
  displayUnit,
}: {
  row: StudioRow;
  activeFaceId: string | null;
  onSelectFace: (faceId: string) => void;
  displayUnit: StudioDisplayUnit;
}) {
  const showGrid = useStudioStore(s => s.showGrid);
  const workshopStandards = useStudioStore(s => s.draft.workshopStandards);
  const sp = row.spec as StudioColumnRowSpec;
  const colSpec = sp.columnSpec as RectFilletedSpec;

  const solved = React.useMemo(
    () =>
      solveRectFilleted(colSpec, {
        workshopStandards,
        materialId: sp.materialId ?? colSpec.materialId,
      }),
    [colSpec, workshopStandards, sp.materialId],
  );

  const hasSemicircle =
    solved.semicircles.front ||
    solved.semicircles.back ||
    solved.semicircles.left ||
    solved.semicircles.right;

  const viewW = 660;
  const viewH = 400;
  const pad = 74;
  const w = Math.max(40, solved.widthMm);
  const d = Math.max(40, solved.depthMm);
  const scale = Math.min((viewW - pad * 2) / w, (viewH - pad * 2) / d);
  const offX = (viewW - w * scale) / 2;
  const offY = (viewH - d * scale) / 2;

  // Map rectangle coordinates (y=0 front -> bottom in plan or top? Keep consistent with polygon: y=0 front at bottom, y=depth back at top; or y=0 top -> standard CAD top-down where front faces viewer at bottom: let's place front (y=0) at bottom so it matches TopPlan!)
  const toSvg = (p: { xMm: number; yMm: number }) => ({
    x: offX + p.xMm * scale,
    y: viewH - (offY + p.yMm * scale),
  });

  const outerPath =
    solved.outerVertices.length >= 2
      ? solved.outerVertices
          .map((p, idx) => {
            const pt = toSvg(p);
            return `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
          })
          .join(' ') + (solved.openBack ? '' : ' Z')
      : '';

  const innerPath =
    solved.innerVertices.length >= 2
      ? solved.innerVertices
          .map((p, idx) => {
            const pt = toSvg(p);
            return `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
          })
          .join(' ') + (solved.openBack ? '' : ' Z')
      : '';

  const bh = solved.bulkheads[0];
  const bhPath =
    bh?.vertices && bh.vertices.length >= 3
      ? bh.vertices
          .map((p, idx) => {
            const pt = toSvg(p);
            return `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
          })
          .join(' ') + ' Z'
      : '';

  const rectTopLeft = toSvg({ xMm: 0, yMm: d });
  const rectBotRight = toSvg({ xMm: w, yMm: 0 });
  const rectX = rectTopLeft.x;
  const rectY = rectTopLeft.y;
  const rectW = rectBotRight.x - rectTopLeft.x;
  const rectH = rectBotRight.y - rectTopLeft.y;

  const blockedIssues = solved.issues.filter(i => i.severity === 'BLOCKED');

  return (
    <div data-testid="stage2d-seam-plan-rect-filleted" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c4c9d4]" dir="rtl">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            مقطع مستطیل فیلت‌دار (RECT_FILLETED · {solved.shellMode === 'CONTINUOUS_SHELL' ? 'پوسته پیوسته' : 'قطعات مجزا'}
            {solved.resolvedMethod ? ` · ${solved.resolvedMethod}` : ''})
          </span>
          {hasSemicircle && (
            <span
              data-testid="seam-plan-semicircle-badge"
              className="rounded border border-cyan-500/50 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-200"
            >
              نیم‌دایره ۱۸۰°
            </span>
          )}
        </div>
        {blockedIssues.length > 0 && (
          <span
            data-testid="rect-filleted-seam-dfm-alert"
            className="rounded bg-rose-950/60 px-2 py-0.5 font-medium text-rose-300"
          >
            {blockedIssues[0]!.code}: {blockedIssues[0]!.message}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="w-full rounded border border-[#3a3d45] bg-[#1c1e22]"
        role="img"
        aria-label="RECT_FILLETED Cross-Section Plan"
      >
        <defs>
          <pattern id="cadGridFilleted" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#262930" strokeWidth="0.8" />
          </pattern>
        </defs>
        {showGrid && <rect x={0} y={0} width={viewW} height={viewH} fill="url(#cadGridFilleted)" />}

        {/* Dashed reference bounding rectangle */}
        <rect
          data-testid="rect-filleted-ref-box"
          x={rectX}
          y={rectY}
          width={rectW}
          height={rectH}
          fill="none"
          stroke="#4b5563"
          strokeWidth={1}
          strokeDasharray="5 4"
        />

        {/* Bulkhead interior plate */}
        {bhPath && (
          <path
            data-testid="rect-filleted-bulkhead"
            d={bhPath}
            fill="#0c4a6e"
            fillOpacity={0.3}
            stroke="#38bdf8"
            strokeWidth={1.1}
            strokeDasharray="4 2"
          />
        )}

        {/* Outer and Inner contours */}
        {outerPath && (
          <path
            data-testid="rect-filleted-outer-path"
            d={outerPath}
            fill="none"
            stroke={blockedIssues.length > 0 ? '#fb7185' : '#f59e0b'}
            strokeWidth={2.2}
          />
        )}
        {innerPath && (
          <path
            data-testid="rect-filleted-inner-path"
            d={innerPath}
            fill="none"
            stroke="#9ca3af"
            strokeWidth={1.2}
            strokeDasharray="3 2"
          />
        )}

        {/* Clickable flat staves */}
        {solved.flatStaves.map((st, idx) => {
          const sa = toSvg(st.startPoint2D);
          const sb = toSvg(st.endPoint2D);
          const isActive = activeFaceId === st.faceId || activeFaceId === `F${idx + 1}`;
          const mx = (sa.x + sb.x) / 2;
          const my = (sa.y + sb.y) / 2;
          return (
            <g
              key={st.id}
              data-testid={`rect-filleted-flat-${st.id}`}
              data-ctx-face-id={st.faceId}
              onClick={() => onSelectFace(st.faceId)}
              className="cursor-pointer"
            >
              <line
                x1={sa.x}
                y1={sa.y}
                x2={sb.x}
                y2={sb.y}
                stroke={isActive ? '#38bdf8' : '#f59e0b'}
                strokeWidth={isActive ? 4.5 : 2.8}
                strokeLinecap="round"
              />
              <text
                x={mx}
                y={my - 8}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={700}
                fill={isActive ? '#7dd3fc' : '#f3f4f6'}
              >
                {st.id} ({fmtUnit(st.widthMm, displayUnit)})
              </text>
            </g>
          );
        })}

        {/* Radius Callouts & Seam Markers for curvedArcs */}
        {solved.curvedArcs.map((arc, aIdx) => {
          const centerSvg = toSvg(arc.center2D);
          const midDeg = (arc.startAngleDeg + arc.endAngleDeg) / 2;
          const midRad = (midDeg * Math.PI) / 180;
          const arcMidSvg = toSvg({
            xMm: arc.center2D.xMm + arc.finishedRadiusMm * Math.cos(midRad),
            yMm: arc.center2D.yMm + arc.finishedRadiusMm * Math.sin(midRad),
          });
          const seamCount =
            arc.seamPlacement?.layerPlacements.reduce((sum, lp) => sum + lp.seams.length, 0) ?? 0;

          return (
            <g key={arc.arcId} data-testid={`rect-filleted-arc-callout-${aIdx}`}>
              <line
                x1={centerSvg.x}
                y1={centerSvg.y}
                x2={arcMidSvg.x}
                y2={arcMidSvg.y}
                stroke="#38bdf8"
                strokeWidth={1}
                strokeDasharray="3 2"
              />
              <circle cx={centerSvg.x} cy={centerSvg.y} r={2.5} fill="#38bdf8" />
              <text
                x={arcMidSvg.x + (arcMidSvg.x >= viewW / 2 ? 18 : -18)}
                y={arcMidSvg.y + (arcMidSvg.y >= viewH / 2 ? 12 : -8)}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={700}
                fill="#7dd3fc"
              >
                R{Math.round(arc.finishedRadiusMm)}
                {arc.isSemicircle ? ' (180°)' : ''}
                {seamCount > 0 ? ` · ${seamCount} درز` : ''}
              </text>
            </g>
          );
        })}

        {/* Overall Width / Depth Dimensions */}
        <text x={viewW / 2} y={rectY - 14} textAnchor="middle" fontSize={10} fill="#e5e7eb">
          عرض: {fmtUnit(w, displayUnit)} × عمق: {fmtUnit(d, displayUnit)}
        </text>
      </svg>
    </div>
  );
}

export function Stage2DSeamPlanSvg({
  row,
  compiledRow,
  activeFaceId,
  onSelectFace,
  displayUnit,
  className,
}: Stage2DSeamPlanSvgProps): React.JSX.Element {
  if (!row || !compiledRow) {
    return (
      <div
        data-testid="stage2d-seam-plan-empty"
        className={cn(
          'flex h-72 items-center justify-center rounded-lg border border-dashed border-[#3a3d45] bg-[#1c1e22] text-xs text-[#9ca3af]',
          className,
        )}
      >
        ردیفی برای نمایش پلان مقطع و درز انتخاب نشده است.
      </div>
    );
  }

  if (row.kind === 'COLUMN') {
    const colSp = (row.spec as StudioColumnRowSpec).columnSpec as { kind?: string } | undefined;
    if (colSp?.kind === 'RECT_FILLETED') {
      return (
        <div className={className}>
          <RectFilletedCrossSectionView
            row={row}
            activeFaceId={activeFaceId}
            onSelectFace={onSelectFace}
            displayUnit={displayUnit}
          />
        </div>
      );
    }
    return (
      <div className={className}>
        <PolygonCrossSectionView
          row={row}
          compiledRow={compiledRow}
          activeFaceId={activeFaceId}
          onSelectFace={onSelectFace}
          displayUnit={displayUnit}
        />
      </div>
    );
  }

  if (row.kind === 'CURVE_ARCH') {
    return (
      <div className={className}>
        <CurveSeamPlanView
          row={row}
          compiledRow={compiledRow}
          displayUnit={displayUnit}
        />
      </div>
    );
  }

  return (
    <div
      data-testid="stage2d-seam-plan-empty"
      className={cn(
        'flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-[#3a3d45] bg-[#1c1e22] p-6 text-center text-xs text-[#c4c9d4]',
        className,
      )}
    >
      <p className="font-medium text-[#f3f4f6]">پلان مقطع و درز مختص ردیف‌های ستون و قوس منحنی است.</p>
      <p className="mt-1 text-[11px] text-[#9ca3af]">برای مشاهده ابعاد برش و قاب‌های درب/نما از تب «نقشه ۲بعدی» استفاده کنید.</p>
    </div>
  );
}
