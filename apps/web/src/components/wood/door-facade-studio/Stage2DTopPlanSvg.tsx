'use client';

import * as React from 'react';
import {
  solveRedesignedColumn,
  type ColumnChainSpecInput,
  type ColumnGeometrySnapshot,
  type CompiledStudioRow,
  type StudioColumnRowSpec,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';
import type { StudioDisplayUnit } from './studio-store';

export interface Stage2DTopPlanSvgProps {
  row: StudioRow | null;
  compiledRow: CompiledStudioRow | null;
  activeFaceId: string | null;
  onSelectFace: (faceId: string, opts?: { ctrlKey?: boolean }) => void;
  pairedFaceIds?: { a: string | null; b: string | null; others?: ReadonlyArray<string> };
  displayUnit: StudioDisplayUnit;
  className?: string;
}

function fmtDim(mm: number, unit: StudioDisplayUnit): string {
  if (unit === 'cm') {
    const cm = Math.round((mm / 10) * 100) / 100;
    return `${cm}cm`;
  }
  return `${Math.round(mm * 10) / 10}mm`;
}

export function Stage2DTopPlanSvg({
  row,
  compiledRow,
  activeFaceId,
  onSelectFace,
  pairedFaceIds,
  displayUnit,
  className,
}: Stage2DTopPlanSvgProps): React.JSX.Element {
  const viewW = 280;
  const viewH = 220;
  const pad = 34;

  const chainSolved = React.useMemo(() => {
    if (!row || row.kind !== 'COLUMN') return null;
    const sp = row.spec as StudioColumnRowSpec;
    const cs = (sp.columnSpec ?? {}) as Record<string, unknown>;
    if (cs.kind !== 'STAVE_CHAIN' && !Array.isArray(cs.staves)) return null;
    const res = solveRedesignedColumn(cs as ColumnChainSpecInput);
    return res.status === 'BLOCKED' ? null : res;
  }, [row]);

  if (!row || !compiledRow) {
    return (
      <div
        data-testid="stage2d-top-plan-empty"
        className={cn(
          'flex h-48 items-center justify-center rounded border border-dashed border-[#3a3d45] bg-[#181a1f] text-[11px] text-[#9ca3af]',
          className,
        )}
      >
        پلان افقی از بالا
      </div>
    );
  }

  // 1. Stave-chain synchronized cross-section plan
  if (chainSolved && chainSolved.staves.length > 0) {
    const snapPlates = compiledRow.columnGeometries[0]?.bulkheads ?? [];
    const bhInset =
      snapPlates.find(b => b.plateKind !== 'TOP_CAP' && b.plateKind !== 'BOTTOM_CAP' && (b.vertices?.length ?? 0) >= 3) ??
      snapPlates.find(b => b.fitMode === 'INSET' && (b.vertices?.length ?? 0) >= 3);
    const overhangCap = snapPlates.find(
      b => b.fitMode === 'OVERLAY' && (b.overhangMm ?? 0) > 0 && (b.vertices?.length ?? 0) >= 3,
    );

    const allPts: Array<{ xMm: number; yMm: number }> = [
      ...chainSolved.outerVertices,
      ...chainSolved.innerVertices,
      ...(overhangCap?.vertices ?? []),
    ];
    for (const st of chainSolved.staves) {
      allPts.push(st.startPoint2D, st.endPoint2D);
    }
    const xs = allPts.map(p => p.xMm);
    const ys = allPts.map(p => p.yMm);
    const minX = Math.min(...xs, 0);
    const maxX = Math.max(...xs, 100);
    const minY = Math.min(...ys, -50);
    const maxY = Math.max(...ys, 50);
    const spanX = Math.max(40, maxX - minX);
    const spanY = Math.max(40, maxY - minY);
    const scale = Math.min((viewW - pad * 2) / spanX, (viewH - pad * 2) / spanY);
    const offX = (viewW - spanX * scale) / 2 - minX * scale;
    const offY = (viewH - spanY * scale) / 2 - minY * scale;

    const toSvg = (p: { xMm: number; yMm: number }) => ({
      x: offX + p.xMm * scale,
      y: viewH - (offY + p.yMm * scale),
    });

    return (
      <div
        data-testid="stage2d-top-plan"
        className={cn('rounded border border-[#3a3d45] bg-[#1c1e22] p-2', className)}
      >
        <div className="mb-1 flex items-center justify-between text-[10.5px]" dir="rtl">
          <span className="font-bold text-[#7dd3fc]">پلان مقطع افقی از بالا</span>
          <span className="font-mono text-[#9ca3af]">
            {fmtDim(chainSolved.boundingDims.widthMm, displayUnit)} ×{' '}
            {fmtDim(chainSolved.boundingDims.depthMm, displayUnit)}
          </span>
        </div>

        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full rounded border border-[#2d3038] bg-[#14161b]"
          role="img"
          aria-label="Top-Down Column Cross-Section Plan"
        >
          {/* Back wall reference line for open chains */}
          {!chainSolved.isClosedLoop && chainSolved.innerVertices.length >= 2 && (
            <line
              x1={toSvg(chainSolved.innerVertices[0]!).x}
              y1={toSvg(chainSolved.innerVertices[0]!).y}
              x2={toSvg(chainSolved.innerVertices[chainSolved.innerVertices.length - 1]!).x}
              y2={toSvg(chainSolved.innerVertices[chainSolved.innerVertices.length - 1]!).y}
              stroke="#4b5563"
              strokeWidth={1}
              strokeDasharray="4 3"
            />
          )}

          {bhInset?.vertices && bhInset.vertices.length >= 3 && (
            <polygon
              data-testid="top-plan-bulkhead-contour"
              points={bhInset.vertices
                .map(p => {
                  const pt = toSvg(p);
                  return `${pt.x},${pt.y}`;
                })
                .join(' ')}
              fill="rgba(56, 189, 248, 0.08)"
              stroke={activeFaceId === bhInset.bulkheadId ? '#38bdf8' : '#94a3b8'}
              strokeWidth={activeFaceId === bhInset.bulkheadId ? 2 : 1.1}
              strokeDasharray="3 2"
              data-ctx-face-id={bhInset.bulkheadId}
              onClick={() => onSelectFace(bhInset.bulkheadId)}
              className="cursor-pointer"
            />
          )}
          {overhangCap?.vertices && overhangCap.vertices.length >= 3 && (
            <polygon
              data-testid="top-plan-cap-overhang-contour"
              points={overhangCap.vertices
                .map(p => {
                  const pt = toSvg(p);
                  return `${pt.x},${pt.y}`;
                })
                .join(' ')}
              fill="none"
              stroke={activeFaceId === overhangCap.bulkheadId ? '#fbbf24' : '#f59e0b'}
              strokeWidth={activeFaceId === overhangCap.bulkheadId ? 2.2 : 1.3}
              strokeDasharray="4 2"
              data-ctx-face-id={overhangCap.bulkheadId}
              onClick={() => onSelectFace(overhangCap.bulkheadId)}
              className="cursor-pointer"
            />
          )}
          {chainSolved.staves.map((st, idx) => {
            const faceLabel = `F${idx + 1}`;
            const isActive =
              activeFaceId === st.id ||
              activeFaceId === `face-${idx}` ||
              activeFaceId === faceLabel;
            const otherPairIdx = pairedFaceIds?.others ? pairedFaceIds.others.indexOf(st.id) : -1;
            const pairRole: string | null =
              pairedFaceIds?.a === st.id
                ? 'A'
                : pairedFaceIds?.b === st.id
                  ? 'B'
                  : otherPairIdx >= 0
                    ? String.fromCharCode(67 + otherPairIdx)
                    : null;

            const sOut = st.startPoint2D;
            const eOut = st.endPoint2D;
            const sIn = {
              xMm: sOut.xMm - st.thicknessMm * st.normal2D.x,
              yMm: sOut.yMm - st.thicknessMm * st.normal2D.y,
            };
            const eIn = {
              xMm: eOut.xMm - st.thicknessMm * st.normal2D.x,
              yMm: eOut.yMm - st.thicknessMm * st.normal2D.y,
            };

            const p1 = toSvg(sOut);
            const p2 = toSvg(eOut);
            const p3 = toSvg(eIn);
            const p4 = toSvg(sIn);
            const lblPt = toSvg({
              xMm: st.outerMidpoint2D.xMm + st.normal2D.x * 22,
              yMm: st.outerMidpoint2D.yMm + st.normal2D.y * 22,
            });

            return (
              <g
                key={st.id}
                data-testid={`top-plan-stave-${faceLabel}`}
                data-face-id={st.id}
                data-active={isActive ? 'true' : 'false'}
                onClick={e =>
                  e.ctrlKey || e.metaKey
                    ? onSelectFace(st.id, { ctrlKey: true })
                    : onSelectFace(st.id)
                }
                className="cursor-pointer"
              >
                <polygon
                  points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`}
                  fill={
                    pairRole === 'A'
                      ? 'rgba(47, 127, 224, 0.45)'
                      : pairRole === 'B'
                        ? 'rgba(45, 212, 191, 0.42)'
                        : pairRole
                          ? 'rgba(99, 102, 241, 0.42)'
                          : isActive
                            ? 'rgba(56, 189, 248, 0.38)'
                            : 'rgba(214, 184, 141, 0.28)'
                  }
                  stroke={
                    pairRole === 'A'
                      ? '#5ca7f8'
                      : pairRole === 'B'
                        ? '#2dd4bf'
                        : pairRole
                          ? '#818cf8'
                          : isActive
                            ? '#38bdf8'
                            : '#cbd5e1'
                  }
                  strokeWidth={pairRole || isActive ? 2.2 : 1.1}
                />
                {st.leftBevelDeg > 0.1 && (
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p4.x}
                    y2={p4.y}
                    stroke="#f59e0b"
                    strokeWidth={2}
                  />
                )}
                {st.rightBevelDeg > 0.1 && (
                  <line
                    x1={p2.x}
                    y1={p2.y}
                    x2={p3.x}
                    y2={p3.y}
                    stroke="#f59e0b"
                    strokeWidth={2}
                  />
                )}
                <text
                  x={lblPt.x}
                  y={lblPt.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={9.5}
                  fontWeight={isActive || pairRole ? 800 : 600}
                  fill={
                    pairRole === 'B'
                      ? '#2dd4bf'
                      : pairRole === 'A' || isActive
                        ? '#7dd3fc'
                        : pairRole
                          ? '#a5b4fc'
                          : '#e5e7eb'
                  }
                >
                  {pairRole ? `${faceLabel} (${pairRole})` : faceLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  // 2. Fallback for REGULAR / RECT_CHAMFERED / CUSTOM_POLYGON / RECT_FILLETED
  const colGeom: ColumnGeometrySnapshot | undefined = compiledRow.columnGeometries[0];
  if (colGeom && colGeom.outerVertices.length >= 3) {
    const snapPlates = colGeom.bulkheads ?? [];
    const bhInset =
      snapPlates.find(b => b.plateKind !== 'TOP_CAP' && b.plateKind !== 'BOTTOM_CAP' && (b.vertices?.length ?? 0) >= 3) ??
      snapPlates.find(b => b.fitMode === 'INSET' && (b.vertices?.length ?? 0) >= 3);
    const overhangCap = snapPlates.find(
      b => b.fitMode === 'OVERLAY' && (b.overhangMm ?? 0) > 0 && (b.vertices?.length ?? 0) >= 3,
    );
    const boundsPts = [
      ...colGeom.outerVertices,
      ...(overhangCap?.vertices ?? []),
    ];
    const xs = boundsPts.map(v => v.xMm);
    const ys = boundsPts.map(v => v.yMm);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(40, maxX - minX);
    const spanY = Math.max(40, maxY - minY);
    const scale = Math.min((viewW - pad * 2) / spanX, (viewH - pad * 2) / spanY);
    const offX = (viewW - spanX * scale) / 2 - minX * scale;
    const offY = (viewH - spanY * scale) / 2 - minY * scale;

    const toSvg = (p: { xMm: number; yMm: number }) => ({
      x: offX + p.xMm * scale,
      y: viewH - (offY + p.yMm * scale),
    });

    const innerPts = (colGeom.innerVertices ?? []).map(toSvg);
    const innerPath =
      innerPts.length >= 3
        ? innerPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z'
        : '';

    return (
      <div
        data-testid="stage2d-top-plan"
        className={cn('rounded border border-[#3a3d45] bg-[#1c1e22] p-2', className)}
      >
        <div className="mb-1 flex items-center justify-between text-[10.5px]" dir="rtl">
          <span className="font-bold text-[#7dd3fc]">پلان مقطع افقی از بالا</span>
          <span className="font-mono text-[#9ca3af]">{colGeom.kind}</span>
        </div>

        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full rounded border border-[#2d3038] bg-[#14161b]"
          role="img"
          aria-label="Top-Down Column Cross-Section Plan"
        >
          {innerPath && (
            <path d={innerPath} fill="rgba(51, 65, 85, 0.25)" stroke="#64748b" strokeWidth={1} />
          )}
          {bhInset?.vertices && bhInset.vertices.length >= 3 && (
            <polygon
              data-testid="top-plan-bulkhead-contour"
              points={bhInset.vertices
                .map(p => {
                  const pt = toSvg(p);
                  return `${pt.x},${pt.y}`;
                })
                .join(' ')}
              fill="rgba(56, 189, 248, 0.08)"
              stroke={activeFaceId === bhInset.bulkheadId ? '#38bdf8' : '#94a3b8'}
              strokeWidth={activeFaceId === bhInset.bulkheadId ? 2 : 1.1}
              strokeDasharray="3 2"
              data-ctx-face-id={bhInset.bulkheadId}
              onClick={() => onSelectFace(bhInset.bulkheadId)}
              className="cursor-pointer"
            />
          )}
          {overhangCap?.vertices && overhangCap.vertices.length >= 3 && (
            <polygon
              data-testid="top-plan-cap-overhang-contour"
              points={overhangCap.vertices
                .map(p => {
                  const pt = toSvg(p);
                  return `${pt.x},${pt.y}`;
                })
                .join(' ')}
              fill="none"
              stroke={activeFaceId === overhangCap.bulkheadId ? '#fbbf24' : '#f59e0b'}
              strokeWidth={activeFaceId === overhangCap.bulkheadId ? 2.2 : 1.3}
              strokeDasharray="4 2"
              data-ctx-face-id={overhangCap.bulkheadId}
              onClick={() => onSelectFace(overhangCap.bulkheadId)}
              className="cursor-pointer"
            />
          )}
          {colGeom.outerVertices.map((pt, idx) => {
            const nextPt = colGeom.outerVertices[(idx + 1) % colGeom.outerVertices.length]!;
            const edge = colGeom.edges[idx];
            const faceId = edge?.faceId ?? `face-${idx}`;
            const faceLabel = `F${idx + 1}`;
            const isActive =
              activeFaceId === faceId ||
              activeFaceId === `face-${idx}` ||
              activeFaceId === faceLabel;
            const a = toSvg(pt);
            const b = toSvg(nextPt);
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;

            return (
              <g
                key={`${faceId}-${idx}`}
                data-testid={`top-plan-stave-${faceLabel}`}
                data-face-id={faceId}
                data-active={isActive ? 'true' : 'false'}
                onClick={() => onSelectFace(faceId)}
                className="cursor-pointer"
              >
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={isActive ? '#38bdf8' : '#cbd5e1'}
                  strokeWidth={isActive ? 4 : 2}
                  strokeLinecap="round"
                />
                <text
                  x={midX}
                  y={midY - 6}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={isActive ? 800 : 600}
                  fill={isActive ? '#7dd3fc' : '#e5e7eb'}
                >
                  {faceLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  // 3. Fallback for FLAT_PANEL / CURVE_ARCH
  return (
    <div
      data-testid="stage2d-top-plan"
      className={cn('rounded border border-[#3a3d45] bg-[#1c1e22] p-2', className)}
    >
      <div className="mb-1 flex items-center justify-between text-[10.5px]" dir="rtl">
        <span className="font-bold text-[#7dd3fc]">مقطع افقی از بالا</span>
        <span className="font-mono text-[#9ca3af]">{row.kind}</span>
      </div>
      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="w-full rounded border border-[#2d3038] bg-[#14161b]"
        role="img"
        aria-label="Top-Down Panel Plan"
      >
        <rect x={40} y={98} width={200} height={24} rx={2} fill="#334155" stroke="#38bdf8" strokeWidth={1.5} />
        <text x={140} y={114} textAnchor="middle" fontSize={10} fill="#e5e7eb">
          {compiledRow.bomItems[0]
            ? fmtDim(compiledRow.bomItems[0].finishedDims.widthMm, displayUnit)
            : 'Panel'}
        </text>
      </svg>
    </div>
  );
}
