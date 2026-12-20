'use client';

import * as React from 'react';
import {
  solveSurfaceSpec,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import { SlidersHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { resolveTargetPanelInfo } from './InspectorVolumeStackPanel';
import {
  resolveRowFaceFeatures,
  resolveRowOrStaveSurface,
  resolveRowPositiveVolumes,
  useStudioStore,
} from './studio-store';

export interface Stage2DLiveZSectionBarProps {
  row: StudioRow;
  activeFaceId: string | null;
  className?: string;
}

export function Stage2DLiveZSectionBar({
  row,
  activeFaceId,
  className,
}: Stage2DLiveZSectionBarProps): React.JSX.Element | null {
  const draft = useStudioStore(s => s.draft);
  const focusPartForEditing = useStudioStore(s => s.focusPartForEditing);
  const defaultThicknessMm = draft.projectDefaults?.thicknessMm ?? 18;
  const minWeb = draft.workshopStandards?.minRemainingWebMm ?? 4;

  const target = React.useMemo(
    () => resolveTargetPanelInfo(row, activeFaceId, defaultThicknessMm),
    [row, activeFaceId, defaultThicknessMm],
  );

  const surface = React.useMemo(
    () => (target.supported ? resolveRowOrStaveSurface(row, target.effectiveFaceId) : null),
    [row, target.supported, target.effectiveFaceId],
  );

  const positiveVolumes = React.useMemo(
    () => (target.supported ? resolveRowPositiveVolumes(row, target.effectiveFaceId) : []),
    [row, target.supported, target.effectiveFaceId],
  );

  const faceFeatures = React.useMemo(
    () => (target.supported ? resolveRowFaceFeatures(row, target.effectiveFaceId) : []),
    [row, target.supported, target.effectiveFaceId],
  );

  const livePlan = React.useMemo(() => {
    if (!target.supported) return null;
    return solveSurfaceSpec({
      faceId: target.effectiveFaceId ?? 'front',
      panelWidthMm: target.widthMm,
      panelHeightMm: target.heightMm,
      panelThicknessMm: target.thicknessMm,
      minRemainingWebMm: minWeb,
      surface: surface ?? undefined,
      faceFeatures,
      positiveVolumes,
    });
  }, [target, minWeb, surface, faceFeatures, positiveVolumes]);

  if (!target.supported || !livePlan) return null;

  const tMm = target.thicknessMm;
  const maxFrontPos = livePlan.maxFrontProtrusionMm;
  const maxBackPos = livePlan.maxBackProtrusionMm;
  const maxFrontNeg = livePlan.maxFrontDepthMm;
  const maxBackNeg = livePlan.maxBackDepthMm;
  const remWeb = livePlan.remainingWebMm;
  const hasThrough = Boolean(
    livePlan.featuresPlan?.rectOpenings.some(r => r.through) ||
      livePlan.featuresPlan?.holes.some(h => h.through),
  );
  const webSeverity =
    remWeb <= 0 || livePlan.issues.some(i => i.severity === 'BLOCKED')
      ? 'BLOCKED'
      : remWeb < minWeb || livePlan.issues.length > 0
        ? 'WARNING'
        : 'OK';

  // Compact Z-section SVG geometry
  const svgW = 230;
  const svgH = 34;
  const boardX = 8;
  const boardW = svgW - 16;
  const maxSpanMm = Math.max(24, tMm + maxFrontPos + maxBackPos);
  const pxPerMm = 24 / maxSpanMm;
  const boardH = Math.max(8, tMm * pxPerMm);
  const frontPosH = Math.min(8, maxFrontPos * pxPerMm);
  const backPosH = Math.min(8, maxBackPos * pxPerMm);
  const boardY = (svgH - boardH) / 2;
  const frontDepthH = Math.min(boardH, maxFrontNeg * pxPerMm);
  const backDepthH = Math.min(boardH, maxBackNeg * pxPerMm);

  return (
    <div
      data-testid="live-z-section-bar"
      data-web-status={webSeverity}
      dir="rtl"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#141517] bg-[#212226] px-2 py-1 text-[10px]',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <span className="font-semibold text-[#9fa5b0]">مقطع زنده عمق (Z):</span>
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="rounded-[2px] border border-[#3c3e45] bg-[#18191c]"
          role="img"
          aria-label="Live Z-Section Cross-Section"
        >
          {/* Base board */}
          <rect
            x={boardX}
            y={boardY}
            width={boardW}
            height={boardH}
            fill="#334155"
            stroke="#94a3b8"
            strokeWidth={1}
          />
          {/* Through cutout gap */}
          {hasThrough && (
            <rect
              x={boardX + boardW * 0.42}
              y={boardY - 1}
              width={boardW * 0.16}
              height={boardH + 2}
              fill="#0f1115"
              stroke="#f43f5e"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
          )}
          {/* Front (+Z top edge) positive protrusion */}
          {maxFrontPos > 0 && (
            <rect
              x={boardX + boardW * 0.22}
              y={Math.max(1, boardY - frontPosH)}
              width={boardW * 0.56}
              height={frontPosH}
              fill="#10b981"
              fillOpacity={0.75}
              stroke="#34d399"
              strokeWidth={1}
            />
          )}
          {/* Back (+Z bottom edge) positive protrusion */}
          {maxBackPos > 0 && (
            <rect
              x={boardX + boardW * 0.22}
              y={boardY + boardH}
              width={boardW * 0.56}
              height={backPosH}
              fill="#10b981"
              fillOpacity={0.65}
              stroke="#34d399"
              strokeWidth={1}
            />
          )}
          {/* Front (-Z) blind pocket */}
          {maxFrontNeg > 0 && (
            <rect
              x={boardX + boardW * 0.14}
              y={boardY}
              width={boardW * 0.26}
              height={frontDepthH}
              fill="#fb7185"
              fillOpacity={0.85}
            />
          )}
          {/* Back (-Z) blind pocket / hinge */}
          {maxBackNeg > 0 && (
            <rect
              x={boardX + boardW * 0.64}
              y={boardY + boardH - backDepthH}
              width={boardW * 0.22}
              height={backDepthH}
              fill="#f59e0b"
              fillOpacity={0.85}
            />
          )}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Badge variant="outline" className="rounded-[2px] border-[#3c3e45] bg-[#1d1e21] font-mono text-[9.5px] text-[#d9dde4]">
          ضخامت: {tMm}mm
        </Badge>
        <Badge
          variant="outline"
          className="rounded-[2px] border-[#3c3e45] bg-[#1d1e21] font-mono text-[9.5px] text-[#5bb872]"
        >
          +Z: +{Math.max(maxFrontPos, maxBackPos)}mm
        </Badge>
        <Badge
          variant="outline"
          className="rounded-[2px] border-[#3c3e45] bg-[#1d1e21] font-mono text-[9.5px] text-[#dc5b5b]"
        >
          −Z: -{Math.max(maxFrontNeg, maxBackNeg)}mm
        </Badge>
        <Badge
          data-testid="live-z-bar-web-badge"
          className={cn(
            'rounded-[2px] border font-mono text-[9.5px]',
            webSeverity === 'OK'
              ? 'border-[#5bb872]/40 bg-[#5bb872]/10 text-[#5bb872]'
              : webSeverity === 'WARNING'
                ? 'border-[#d89b38]/40 bg-[#d89b38]/10 text-[#d89b38]'
                : 'border-[#dc5b5b]/50 bg-[#dc5b5b]/15 text-[#dc5b5b]',
          )}
        >
          گوشت باقی‌مانده: {remWeb}mm
        </Badge>
        <button
          type="button"
          data-testid="live-z-bar-edit-btn"
          onClick={() =>
            focusPartForEditing({
              rowId: row.studioRowId,
              faceId: target.effectiveFaceId,
              tab: 'volumes',
            })
          }
          className="inline-flex items-center gap-1 rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-2 py-0.5 text-[9.5px] font-medium text-white hover:bg-[#1f6fd0]"
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>± ویرایش حجم‌ها</span>
        </button>
      </div>
    </div>
  );
}
