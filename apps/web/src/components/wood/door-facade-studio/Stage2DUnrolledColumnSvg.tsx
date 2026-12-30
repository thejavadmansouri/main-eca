'use client';

import * as React from 'react';
import type {
  CanonicalBomItem,
  CompiledStudioRow,
  ResolvedFaceCanvas,
  ResolvedFaceZone,
  StaveSpec,
  StudioColumnRowSpec,
  StudioProjectDefaults,
  StudioRow,
} from '@warehouse-os/wood-engine';
import { cn } from '@/lib/utils';
import { resolveRowOrFaceMiterVisuals } from './catalog-model-canvas';
import type { StudioDisplayUnit } from './studio-store';

export interface Stage2DUnrolledColumnSvgProps {
  compiledRow: CompiledStudioRow | null;
  row?: StudioRow | null;
  projectDefaults?: StudioProjectDefaults;
  activeFaceId: string | null;
  onSelectFace: (faceId: string, opts?: { ctrlKey?: boolean }) => void;
  pairedFaceIds?: { a: string | null; b: string | null; others?: ReadonlyArray<string> };
  onEditFace?: (faceId: string) => void;
  displayUnit: StudioDisplayUnit;
  className?: string;
}

interface UnrolledFaceItem {
  index: number;
  label: string; // F1, F2...
  faceId: string;
  widthMm: number;
  heightMm: number;
  role: 'VISIBLE_FACADE' | 'HIDDEN_WALL';
  leftBevelDeg?: number;
  rightBevelDeg?: number;
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
  bookmatchGroup?: string;
  grainSequence?: number;
  canvas?: ResolvedFaceCanvas;
}

function fmtDim(mm: number, unit: StudioDisplayUnit): string {
  if (unit === 'cm') {
    const cm = Math.round((mm / 10) * 100) / 100;
    return `${cm}cm`;
  }
  const r = Math.round(mm * 10) / 10;
  return `${r}mm`;
}

function renderZoneLeaves(
  zones: readonly ResolvedFaceZone[],
  ox: number,
  oy: number,
  scale: number,
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  for (const z of zones) {
    nodes.push(
      <rect
        key={z.id}
        x={ox + z.xMm * scale}
        y={oy + z.yMm * scale}
        width={z.widthMm * scale}
        height={z.heightMm * scale}
        fill={z.profile === 'FLAT' ? 'none' : 'rgba(79, 70, 229, 0.12)'}
        stroke="#4f46e5"
        strokeWidth={1}
      />,
    );
    if (z.zones && z.zones.length > 0) {
      nodes.push(...renderZoneLeaves(z.zones, ox, oy, scale));
    }
  }
  return nodes;
}

export function Stage2DUnrolledColumnSvg({
  compiledRow,
  row,
  projectDefaults,
  activeFaceId,
  onSelectFace,
  pairedFaceIds,
  onEditFace,
  displayUnit,
  className,
}: Stage2DUnrolledColumnSvgProps): React.JSX.Element {
  const faces: UnrolledFaceItem[] = React.useMemo(() => {
    if (!compiledRow || compiledRow.kind !== 'COLUMN') return [];

    const canvasByPartId = new Map<string, ResolvedFaceCanvas>();
    const canvasByFaceId = new Map<string, ResolvedFaceCanvas>();
    for (const c of compiledRow.resolvedFaceCanvases) {
      if (c.partId) canvasByPartId.set(c.partId, c);
      canvasByFaceId.set(c.faceId, c);
    }

    const bomByKey = new Map<string, CanonicalBomItem>();
    const bomByFaceId = new Map<string, CanonicalBomItem>();
    for (const b of compiledRow.bomItems) {
      bomByKey.set(b.partKey, b);
      if (b.faceId && b.partKind === 'COMPONENT') bomByFaceId.set(b.faceId, b);
    }

    const colGeom = compiledRow.columnGeometries[0];
    if (colGeom && colGeom.edges.length > 0) {
      return colGeom.edges.map((edge, idx) => {
        const faceIdCandidate = edge.faceId ?? `face-${edge.edgeIndex}`;
        const bom =
          bomByFaceId.get(faceIdCandidate) ??
          bomByKey.get(`stave-${faceIdCandidate}`) ??
          bomByKey.get(`stave-${edge.edgeIndex}`);
        const faceId = edge.faceId ?? bom?.faceId ?? `face-${edge.edgeIndex}`;
        const canvas =
          (bom ? canvasByPartId.get(bom.partId) : undefined) ?? canvasByFaceId.get(faceId);
        const role: 'VISIBLE_FACADE' | 'HIDDEN_WALL' =
          edge.role === 'HIDDEN_WALL' || bom?.materialRole === 'HIDDEN_SUBSTRUCTURE'
            ? 'HIDDEN_WALL'
            : 'VISIBLE_FACADE';
        return {
          index: idx,
          label: `F${idx + 1}`,
          faceId,
          widthMm: edge.lengthMm,
          heightMm: bom?.finishedDims.heightMm ?? colGeom.heightMm,
          role,
          leftBevelDeg: edge.edgeBevelDeg,
          rightBevelDeg: colGeom.edges[(idx + 1) % colGeom.edges.length]?.edgeBevelDeg,
          grainDirection: bom?.grainDirection ?? canvas?.grainDirection,
          bookmatchGroup: bom?.bookmatchGroup ?? canvas?.bookmatchGroup,
          grainSequence: bom?.grainSequence ?? canvas?.grainSequence,
          canvas,
        };
      });
    }

    // Fallback for COMPOSITE_STRIPS (including CUSTOMER_CUTLIST)
    const stripBoms = compiledRow.bomItems.filter(
      b => b.partKind === 'COMPONENT' && b.partKey.startsWith('strip-'),
    );
    return stripBoms.map((bom, idx) => {
      const faceId = bom.faceId ?? bom.partKey.replace(/^strip-/, '');
      const canvas = canvasByPartId.get(bom.partId) ?? canvasByFaceId.get(faceId);
      const role: 'VISIBLE_FACADE' | 'HIDDEN_WALL' =
        bom.materialRole === 'HIDDEN_SUBSTRUCTURE' ? 'HIDDEN_WALL' : 'VISIBLE_FACADE';
      return {
        index: idx,
        label: `F${idx + 1}`,
        faceId,
        widthMm: bom.finishedDims.widthMm,
        heightMm: bom.finishedDims.heightMm,
        role,
        grainDirection: bom.grainDirection ?? canvas?.grainDirection,
        bookmatchGroup: bom.bookmatchGroup ?? canvas?.bookmatchGroup,
        grainSequence: bom.grainSequence ?? canvas?.grainSequence,
        canvas,
      };
    });
  }, [compiledRow]);

  if (!compiledRow || compiledRow.kind !== 'COLUMN') {
    return (
      <div
        data-testid="stage2d-unrolled-empty"
        className={cn(
          'flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500',
          className,
        )}
      >
        <p className="font-medium text-slate-700">نمای گسترده وجوه ستون فقط برای ردیف‌های ستون فعال است.</p>
      </div>
    );
  }

  if (faces.length === 0) {
    return (
      <div
        data-testid="stage2d-unrolled-empty"
        className="flex h-72 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500"
      >
        وجهی برای نمایش گسترده ستون یافت نشد.
      </div>
    );
  }

  const totalWidthMm = faces.reduce((sum, f) => sum + f.widthMm, 0);
  const maxHeightMm = Math.max(...faces.map(f => f.heightMm));
  const gapPx = 6;
  const padX = 36;
  const padTop = 48;
  const padBottom = 56;
  const availW = 760 - padX * 2 - gapPx * Math.max(0, faces.length - 1);
  const availH = 380 - padTop - padBottom;
  const scale = Math.min(availW / Math.max(1, totalWidthMm), availH / Math.max(1, maxHeightMm));

  const drawnTotalW = totalWidthMm * scale + gapPx * Math.max(0, faces.length - 1);
  const startX = (760 - drawnTotalW) / 2;
  const baseBottomY = padTop + maxHeightMm * scale;

  // Collect horizontal alignment datum Y positions from resolved innerFrames across faces
  const frameTopYs = Array.from(
    new Set(
      faces
        .filter(f => f.canvas)
        .map(f => Math.round((baseBottomY - f.heightMm * scale + f.canvas!.innerFrame.yMm * scale) * 10) / 10),
    ),
  );
  const frameBottomYs = Array.from(
    new Set(
      faces
        .filter(f => f.canvas)
        .map(
          f =>
            Math.round(
              (baseBottomY -
                f.heightMm * scale +
                (f.canvas!.innerFrame.yMm + f.canvas!.innerFrame.heightMm) * scale) *
                10,
            ) / 10,
        ),
    ),
  );

  let cursorX = startX;

  const selectedFace = faces.find(f => f.faceId === activeFaceId || f.label === activeFaceId) ?? faces[0] ?? null;

  return (
    <div
      data-testid="stage2d-unrolled-column"
      data-ctx-row-id={compiledRow?.studioRowId}
      className={cn('space-y-2', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c4c9d4]" dir="rtl">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            نمای گسترده وجوه ستون ({faces.length} وجه به تناسب واقعی ابعاد) — دابل‌کلیک برای ویرایش
          </span>
          {selectedFace && onEditFace && (
            <button
              type="button"
              data-testid={`unrolled-edit-face-${selectedFace.faceId}`}
              onClick={() => onEditFace(selectedFace.faceId)}
              className="inline-flex items-center gap-1 rounded border border-[#38bdf8]/50 bg-[#0284c7]/25 px-2 py-0.5 text-[10.5px] font-semibold text-[#7dd3fc] hover:bg-[#0284c7]/40"
            >
              <span>ویرایش ضلع {selectedFace.label} ({fmtDim(selectedFace.widthMm, displayUnit)})</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-amber-400 bg-amber-950/60" />
            نمای قابل دید (VISIBLE_FACADE)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[#6b7280] bg-[#2a2d34]" />
            دیوار مخفی (HIDDEN_WALL)
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 760 380"
        className="w-full rounded border border-[#3a3d45] bg-[#1c1e22]"
        role="img"
        aria-label="Unrolled Multi-Face Column Elevation"
      >
        <defs>
          <pattern id="hiddenWallHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="#6b7280" strokeWidth="1.2" />
          </pattern>
        </defs>

        {/* Alignment datum guide lines across faces */}
        {[...frameTopYs, ...frameBottomYs].map((yPos, idx) => (
          <line
            key={`align-${idx}`}
            x1={startX - 12}
            y1={yPos}
            x2={startX + drawnTotalW + 12}
            y2={yPos}
            stroke="#06b6d4"
            strokeWidth={0.8}
            strokeDasharray="4 3"
            opacity={0.7}
          />
        ))}

        {/* Assembly Group Bracket Bars for STAVE_CHAIN */}
        {(() => {
          const stavesList =
            row?.kind === 'COLUMN'
              ? (((row.spec as StudioColumnRowSpec)?.columnSpec as { staves?: StaveSpec[] } | undefined)
                  ?.staves ?? [])
              : [];
          if (stavesList.length === 0) return null;
          const spans: Array<{
            groupId: string;
            label: string;
            x1: number;
            x2: number;
            afterCoating: boolean;
          }> = [];
          let runX = startX;
          let cur: (typeof spans)[number] | null = null;
          for (let i = 0; i < faces.length; i++) {
            const f = faces[i]!;
            const wPx = Math.max(16, f.widthMm * scale);
            const st = stavesList[i];
            const gid = st?.assemblyGroupId && st.integrityMode !== 'SEPARATE' ? st.assemblyGroupId : null;
            if (gid) {
              if (cur && cur.groupId === gid) {
                cur.x2 = runX + wPx;
              } else {
                if (cur) spans.push(cur);
                cur = {
                  groupId: gid,
                  label:
                    st?.miterTiming === 'AFTER_COATING'
                      ? `${gid} · فارسی بعد از روکش`
                      : `${gid} · متصل تا آخر`,
                  x1: runX,
                  x2: runX + wPx,
                  afterCoating: st?.miterTiming === 'AFTER_COATING',
                };
              }
            } else if (cur) {
              spans.push(cur);
              cur = null;
            }
            runX += wPx + gapPx;
          }
          if (cur) spans.push(cur);
          const barY = Math.max(8, padTop - 38);
          return spans.map((sp, sIdx) => (
            <g key={`${sp.groupId}-${sIdx}`} data-testid={`unrolled-group-bracket-${sp.groupId}`}>
              <path
                d={`M ${sp.x1} ${barY + 6} L ${sp.x1} ${barY} L ${sp.x2} ${barY} L ${sp.x2} ${barY + 6}`}
                fill="none"
                stroke={sp.afterCoating ? '#f59e0b' : '#10b981'}
                strokeWidth={1.5}
              />
              <text
                x={(sp.x1 + sp.x2) / 2}
                y={barY - 3}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight={600}
                fill={sp.afterCoating ? '#fbbf24' : '#34d399'}
              >
                {sp.label}
              </text>
            </g>
          ));
        })()}

        {faces.map(face => {
          const wPx = Math.max(16, face.widthMm * scale);
          const hPx = Math.max(20, face.heightMm * scale);
          const x = cursorX;
          const y = baseBottomY - hPx;
          cursorX += wPx + gapPx;

          const isActive =
            activeFaceId === face.faceId ||
            activeFaceId === face.label ||
            activeFaceId === `face-${face.index}`;
          const otherPairIdx = pairedFaceIds?.others ? pairedFaceIds.others.indexOf(face.faceId) : -1;
          const pairRole: string | null =
            pairedFaceIds?.a === face.faceId
              ? 'A'
              : pairedFaceIds?.b === face.faceId
                ? 'B'
                : otherPairIdx >= 0
                  ? String.fromCharCode(67 + otherPairIdx)
                  : null;
          const isHidden = face.role === 'HIDDEN_WALL';
          const bomForFace = compiledRow?.bomItems.find(
            b =>
              b.faceId === face.faceId ||
              b.partKey === `stave-${face.faceId}` ||
              b.partKey === `stave-${face.index}`,
          );
          const faceMiter = row
            ? resolveRowOrFaceMiterVisuals(row, face.faceId, projectDefaults)
            : resolveRowOrFaceMiterVisuals(
                null,
                face.faceId,
                projectDefaults,
              );
          const isMiterEnabled = row
            ? faceMiter.enabled
            : (bomForFace?.hasMiter45 ?? (face.leftBevelDeg !== undefined && face.leftBevelDeg > 0.1));
          const miterLeft = row ? faceMiter.left : isMiterEnabled;
          const miterRight = row ? faceMiter.right : isMiterEnabled;
          const miterTop = row ? faceMiter.top : false;
          const miterBottom = row ? faceMiter.bottom : false;
          const bevPx = Math.min(7, wPx * 0.18, hPx * 0.12);

          // Continuous bookmatch grain chevron direction alternates on even/odd grainSequence
          const bookmatchFlip = (face.grainSequence ?? face.index) % 2 === 1;

          return (
            <g
              key={`${face.label}-${face.faceId}`}
              data-testid={`unrolled-face-${face.label}`}
              data-face-id={face.faceId}
              data-face-role={face.role}
              data-face-miter={isMiterEnabled ? 'on' : 'off'}
              data-active={isActive ? 'true' : 'false'}
              data-ctx-row-id={compiledRow?.studioRowId}
              data-ctx-face-id={face.faceId}
              onDoubleClick={e => {
                if (!e.ctrlKey && !e.metaKey) onEditFace?.(face.faceId);
              }}
              onClick={e => {
                if (e.ctrlKey || e.metaKey) {
                  onSelectFace(face.faceId, { ctrlKey: true });
                } else {
                  onSelectFace(face.faceId);
                }
              }}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={wPx}
                height={hPx}
                fill={
                  pairRole === 'A'
                    ? 'rgba(47, 127, 224, 0.25)'
                    : pairRole === 'B'
                      ? 'rgba(45, 212, 191, 0.22)'
                      : pairRole
                        ? 'rgba(99, 102, 241, 0.22)'
                        : isHidden
                          ? '#22242a'
                          : '#2d3038'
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
                          : isHidden
                            ? '#6b7280'
                          : isMiterEnabled
                            ? '#f59e0b'
                            : '#cbd5e1'
                }
                strokeWidth={pairRole || isActive ? 2.5 : 1.3}
                rx={2}
              />
              {isMiterEnabled && (
                <g data-testid={`unrolled-face-miter-${face.label}`} pointerEvents="none">
                  {miterLeft && (
                    <polygon
                      points={`${x},${y} ${x + bevPx},${y + bevPx} ${x + bevPx},${y + hPx - bevPx} ${x},${y + hPx}`}
                      fill="rgba(245, 158, 11, 0.34)"
                      stroke="#f59e0b"
                      strokeWidth={0.9}
                    />
                  )}
                  {miterRight && (
                    <polygon
                      points={`${x + wPx},${y} ${x + wPx - bevPx},${y + bevPx} ${x + wPx - bevPx},${y + hPx - bevPx} ${x + wPx},${y + hPx}`}
                      fill="rgba(245, 158, 11, 0.34)"
                      stroke="#f59e0b"
                      strokeWidth={0.9}
                    />
                  )}
                  {miterTop && (
                    <polygon
                      points={`${x},${y} ${x + wPx},${y} ${x + wPx - bevPx},${y + bevPx} ${x + bevPx},${y + bevPx}`}
                      fill="rgba(245, 158, 11, 0.34)"
                      stroke="#f59e0b"
                      strokeWidth={0.9}
                    />
                  )}
                  {miterBottom && (
                    <polygon
                      points={`${x},${y + hPx} ${x + wPx},${y + hPx} ${x + wPx - bevPx},${y + hPx - bevPx} ${x + bevPx},${y + hPx - bevPx}`}
                      fill="rgba(245, 158, 11, 0.34)"
                      stroke="#f59e0b"
                      strokeWidth={0.9}
                    />
                  )}
                </g>
              )}
              {isHidden && (
                <rect x={x} y={y} width={wPx} height={hPx} fill="url(#hiddenWallHatch)" opacity={0.6} />
              )}

              {/* Bookmatch continuous grain indicator */}
              {face.bookmatchGroup && (
                <g data-testid={`bookmatch-indicator-${face.label}`} opacity={0.55}>
                  {[0.25, 0.5, 0.75].map((frac, gi) => {
                    const gy = y + hPx * frac;
                    const dy = Math.min(24, wPx * 0.45);
                    return (
                      <line
                        key={gi}
                        x1={x + 3}
                        y1={bookmatchFlip ? gy + dy : gy - dy}
                        x2={x + wPx - 3}
                        y2={bookmatchFlip ? gy - dy : gy + dy}
                        stroke="#d97706"
                        strokeWidth={1.1}
                        strokeDasharray="3 2"
                      />
                    );
                  })}
                  <text
                    x={x + wPx / 2}
                    y={y + hPx - 8}
                    textAnchor="middle"
                    fontSize={8}
                    fontWeight={600}
                    fill="#92400e"
                  >
                    BM:{face.bookmatchGroup}
                    {face.grainSequence !== undefined ? `#${face.grainSequence}` : ''}
                  </text>
                </g>
              )}

              {/* Grain direction indicator (when no bookmatch or alongside) */}
              {face.grainDirection && face.grainDirection !== 'NONE' && (
                <g opacity={0.65}>
                  {face.grainDirection === 'LENGTHWISE' ? (
                    <line
                      x1={x + wPx - 7}
                      y1={y + 16}
                      x2={x + wPx - 7}
                      y2={y + Math.min(46, hPx - 16)}
                      stroke="#78350f"
                      strokeWidth={1.2}
                    />
                  ) : (
                    <line
                      x1={x + 6}
                      y1={y + 14}
                      x2={x + wPx - 6}
                      y2={y + 14}
                      stroke="#78350f"
                      strokeWidth={1.2}
                    />
                  )}
                </g>
              )}

              {/* FaceCanvas resolved innerFrame & zones */}
              {face.canvas && (
                <g data-testid={`unrolled-face-canvas-${face.label}`}>
                  <rect
                    x={x + face.canvas.innerFrame.xMm * scale}
                    y={y + face.canvas.innerFrame.yMm * scale}
                    width={face.canvas.innerFrame.widthMm * scale}
                    height={face.canvas.innerFrame.heightMm * scale}
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth={1.1}
                    strokeDasharray="3 2"
                  />
                  {renderZoneLeaves(face.canvas.zones, x, y, scale)}
                  {face.canvas.dividers.map((div, dIdx) => (
                    <rect
                      key={dIdx}
                      x={x + div.xMm * scale}
                      y={y + div.yMm * scale}
                      width={Math.max(1, div.widthMm * scale)}
                      height={Math.max(1, div.heightMm * scale)}
                      fill="#4f46e5"
                      opacity={0.5}
                    />
                  ))}
                </g>
              )}

              {/* Top label F1..FN + Role badge */}
              <text
                x={x + wPx / 2}
                y={y - 22}
                textAnchor="middle"
                fontSize={11}
                fontWeight={700}
                fill={isActive ? '#7dd3fc' : pairRole ? '#a5b4fc' : '#f3f4f6'}
              >
                {pairRole ? `${face.label} (${pairRole})` : face.label}
              </text>
              <text
                x={x + wPx / 2}
                y={y - 9}
                textAnchor="middle"
                fontSize={8.5}
                fill={isHidden ? '#9ca3af' : '#fbbf24'}
              >
                {isHidden ? 'HIDDEN_WALL' : 'VISIBLE_FACADE'}
              </text>

              {/* Bottom width + bevel dimensions */}
              <text
                x={x + wPx / 2}
                y={baseBottomY + 16}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={600}
                fill="#e5e7eb"
              >
                {fmtDim(face.widthMm, displayUnit)}
              </text>
              {face.leftBevelDeg !== undefined && (() => {
                const faceMiterCheck = row
                  ? resolveRowOrFaceMiterVisuals(row, face.faceId, projectDefaults).enabled
                  : true;
                return (
                  <text
                    x={x + wPx / 2}
                    y={baseBottomY + 30}
                    textAnchor="middle"
                    fontSize={8.5}
                    fill={faceMiterCheck ? '#fbbf24' : '#9ca3af'}
                  >
                    {faceMiterCheck ? `∠${face.leftBevelDeg.toFixed(1)}°` : '۹۰° ساده'}
                  </text>
                );
              })()}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
