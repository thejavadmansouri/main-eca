'use client';

import * as React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { CompiledStudioRow, DfmIssue } from '@warehouse-os/wood-engine';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { type QuickFixOverride, type StudioDisplayUnit, useStudioStore } from './studio-store';

export interface Stage2DQuickFixDiffProps {
  issue: DfmIssue | null;
  fix?: QuickFixOverride;
  onClose: () => void;
  className?: string;
}

function formatDim(mm: number, unit: StudioDisplayUnit): string {
  if (unit === 'cm') {
    const cm = Math.round((mm / 10) * 100) / 100;
    return `${cm} cm`;
  }
  const rounded = Math.round(mm * 10) / 10;
  return `${rounded.toFixed(rounded % 1 === 0 ? 0 : 1)} mm`;
}

function statusLabelFa(status: CompiledStudioRow['dfmStatus'] | undefined): string {
  if (status === 'OK') return 'تأیید شده (OK)';
  if (status === 'WARNING') return 'هشدار (WARNING)';
  if (status === 'BLOCKED') return 'مسدود (BLOCKED)';
  return 'نامشخص';
}

function statusBadgeClass(status: CompiledStudioRow['dfmStatus'] | undefined): string {
  if (status === 'OK') return 'bg-emerald-100 text-emerald-800 border-emerald-300';
  if (status === 'WARNING') return 'bg-amber-100 text-amber-800 border-amber-300';
  return 'bg-rose-100 text-rose-800 border-rose-300';
}

interface DiffMetricRow {
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

function collectDiffRows(
  beforeRow: CompiledStudioRow | null,
  afterRow: CompiledStudioRow | null,
  unit: StudioDisplayUnit,
): DiffMetricRow[] {
  const rows: DiffMetricRow[] = [];
  if (!beforeRow && !afterRow) return rows;

  const bBom = beforeRow?.bomItems.find(b => b.partKind === 'COMPONENT') ?? beforeRow?.bomItems[0];
  const aBom = afterRow?.bomItems.find(b => b.partKind === 'COMPONENT') ?? afterRow?.bomItems[0];

  if (bBom || aBom) {
    const bCut = bBom ? `${formatDim(bBom.cutDims.widthMm, unit)} × ${formatDim(bBom.cutDims.heightMm, unit)}` : '—';
    const aCut = aBom ? `${formatDim(aBom.cutDims.widthMm, unit)} × ${formatDim(aBom.cutDims.heightMm, unit)}` : '—';
    rows.push({ label: 'ابعاد برش (Cut)', before: bCut, after: aCut, changed: bCut !== aCut });

    const bFin = bBom ? `${formatDim(bBom.finishedDims.widthMm, unit)} × ${formatDim(bBom.finishedDims.heightMm, unit)}` : '—';
    const aFin = aBom ? `${formatDim(aBom.finishedDims.widthMm, unit)} × ${formatDim(aBom.finishedDims.heightMm, unit)}` : '—';
    if (bFin !== aFin) {
      rows.push({ label: 'ابعاد نهایی', before: bFin, after: aFin, changed: true });
    }
  }

  const bMetric = beforeRow?.cncCrossSectionMetrics[0];
  const aMetric = afterRow?.cncCrossSectionMetrics[0];
  if (bMetric || aMetric) {
    const bGroove = bMetric ? formatDim(bMetric.frontGrooveDepthMm, unit) : '—';
    const aGroove = aMetric ? formatDim(aMetric.frontGrooveDepthMm, unit) : '—';
    if (bGroove !== aGroove) {
      rows.push({ label: 'عمق شیار رو', before: bGroove, after: aGroove, changed: true });
    }

    const bWeb = bMetric ? formatDim(bMetric.remainingWebMm, unit) : '—';
    const aWeb = aMetric ? formatDim(aMetric.remainingWebMm, unit) : '—';
    if (bWeb !== aWeb) {
      rows.push({ label: 'جان باقیمانده (Web)', before: bWeb, after: aWeb, changed: true });
    }
  }

  const bCanvas = beforeRow?.resolvedFaceCanvases[0];
  const aCanvas = afterRow?.resolvedFaceCanvases[0];
  if (bCanvas || aCanvas) {
    const bFrame = bCanvas
      ? `${formatDim(bCanvas.innerFrame.widthMm, unit)} × ${formatDim(bCanvas.innerFrame.heightMm, unit)}`
      : 'نامعتبر';
    const aFrame = aCanvas
      ? `${formatDim(aCanvas.innerFrame.widthMm, unit)} × ${formatDim(aCanvas.innerFrame.heightMm, unit)}`
      : 'نامعتبر';
    if (bFrame !== aFrame) {
      rows.push({ label: 'قاب داخلی (FaceCanvas)', before: bFrame, after: aFrame, changed: true });
    }
  }

  const bCurve = beforeRow?.curveDevelopments[0];
  const aCurve = afterRow?.curveDevelopments[0];
  if (bCurve || aCurve) {
    const bR = bCurve ? formatDim(bCurve.finishedRadiusMm, unit) : '—';
    const aR = aCurve ? formatDim(aCurve.finishedRadiusMm, unit) : '—';
    if (bR !== aR) {
      rows.push({ label: 'شعاع قوس', before: bR, after: aR, changed: true });
    }
  }

  const bSeam = beforeRow?.seamPlacements[0];
  const aSeam = afterRow?.seamPlacements[0];
  if (bSeam?.minAchievedStaggerMm !== undefined || aSeam?.minAchievedStaggerMm !== undefined) {
    const bS = bSeam?.minAchievedStaggerMm !== undefined ? formatDim(bSeam.minAchievedStaggerMm, unit) : '—';
    const aS = aSeam?.minAchievedStaggerMm !== undefined ? formatDim(aSeam.minAchievedStaggerMm, unit) : '—';
    if (bS !== aS) {
      rows.push({ label: 'حداقل فاصله درزها', before: bS, after: aS, changed: true });
    }
  }

  return rows;
}

function MiniComparisonSvg({
  beforeRow,
  afterRow,
}: {
  beforeRow: CompiledStudioRow | null;
  afterRow: CompiledStudioRow | null;
}) {
  const renderBox = (row: CompiledStudioRow | null, tone: 'before' | 'after') => {
    const metric = row?.cncCrossSectionMetrics[0];
    const canvas = row?.resolvedFaceCanvases[0];
    const stroke = tone === 'before' ? '#e11d48' : '#059669';
    const fill = tone === 'before' ? '#fff1f2' : '#ecfdf5';

    if (metric) {
      const t = Math.max(1, metric.measuredThicknessMm ?? metric.nominalThicknessMm);
      const scale = 60 / t;
      const grooveH = Math.min(55, Math.max(0, metric.frontGrooveDepthMm * scale));
      const cupH = Math.min(55, Math.max(0, metric.hingeCupDepthMm * scale));
      return (
        <svg viewBox="0 0 120 80" className="h-20 w-full rounded border bg-white" aria-label={`preview-${tone}`}>
          <rect x={16} y={10} width={88} height={60} fill={fill} stroke={stroke} strokeWidth={1.5} rx={2} />
          {grooveH > 0 && (
            <rect x={36} y={10} width={48} height={grooveH} fill="#fecdd3" stroke={stroke} strokeWidth={1} />
          )}
          {cupH > 0 && (
            <rect x={44} y={70 - cupH} width={32} height={cupH} fill="#cbd5e1" stroke="#475569" strokeWidth={1} />
          )}
          <text x={60} y={44} textAnchor="middle" fontSize={9} fill="#0f172a">
            web: {metric.remainingWebMm}mm
          </text>
        </svg>
      );
    }

    if (canvas) {
      const scale = Math.min(90 / canvas.faceWidthMm, 60 / canvas.faceHeightMm);
      const w = canvas.faceWidthMm * scale;
      const h = canvas.faceHeightMm * scale;
      const ox = (120 - w) / 2;
      const oy = (80 - h) / 2;
      return (
        <svg viewBox="0 0 120 80" className="h-20 w-full rounded border bg-white" aria-label={`preview-${tone}`}>
          <rect x={ox} y={oy} width={w} height={h} fill={fill} stroke={stroke} strokeWidth={1.5} />
          <rect
            x={ox + canvas.innerFrame.xMm * scale}
            y={oy + canvas.innerFrame.yMm * scale}
            width={canvas.innerFrame.widthMm * scale}
            height={canvas.innerFrame.heightMm * scale}
            fill="none"
            stroke={stroke}
            strokeDasharray="3 2"
            strokeWidth={1}
          />
        </svg>
      );
    }

    return (
      <svg viewBox="0 0 120 80" className="h-20 w-full rounded border bg-white" aria-label={`preview-${tone}`}>
        <rect x={25} y={15} width={70} height={50} fill={fill} stroke={stroke} strokeWidth={1.5} rx={3} />
        <text x={60} y={44} textAnchor="middle" fontSize={9} fill="#334155">
          {row?.dfmStatus ?? '—'}
        </text>
      </svg>
    );
  };

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-rose-700">قبل از اصلاح</div>
        {renderBox(beforeRow, 'before')}
      </div>
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-emerald-700">بعد از اصلاح (پیش‌نمایش موتور)</div>
        {renderBox(afterRow, 'after')}
      </div>
    </div>
  );
}

export function Stage2DQuickFixDiff({
  issue,
  fix,
  onClose,
  className,
}: Stage2DQuickFixDiffProps): React.JSX.Element | null {
  const previewQuickFix = useStudioStore(s => s.previewQuickFix);
  const applyQuickFix = useStudioStore(s => s.applyQuickFix);
  const displayUnit = useStudioStore(s => s.displayUnit);

  const preview = React.useMemo(() => {
    if (!issue) return null;
    return previewQuickFix(issue, fix);
  }, [issue, fix, previewQuickFix]);

  if (!issue || !preview) return null;

  const diffRows = collectDiffRows(preview.beforeRow, preview.afterRow, displayUnit);
  const beforeIssues = preview.beforeRow?.dfmIssues.length ?? preview.beforePlan.dfm.issues.length;
  const afterIssues = preview.afterRow?.dfmIssues.length ?? preview.afterPlan.dfm.issues.length;

  return (
    <div
      data-testid="stage2d-quickfix-diff"
      dir="rtl"
      className={cn(
        'rounded-lg border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-sm',
        className,
      )}
    >
      <div className="mb-2 flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          {issue.severity === 'BLOCKED' ? (
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          )}
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <span>پیش‌نمایش اصلاح سریع (Quick Fix)</span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {issue.code}
              </Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600">{issue.message}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن پیش‌نمایش اصلاح"
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <Badge className={cn('border', statusBadgeClass(preview.beforeRow?.dfmStatus ?? preview.beforePlan.dfm.status))}>
          {statusLabelFa(preview.beforeRow?.dfmStatus ?? preview.beforePlan.dfm.status)}
        </Badge>
        <ArrowLeft className="h-3.5 w-3.5 text-slate-400" />
        <Badge className={cn('border', statusBadgeClass(preview.afterRow?.dfmStatus ?? preview.afterPlan.dfm.status))}>
          {statusLabelFa(preview.afterRow?.dfmStatus ?? preview.afterPlan.dfm.status)}
        </Badge>
        <span className="text-[11px] text-slate-500">
          تعداد خطا/هشدار: {beforeIssues} → {afterIssues}
        </span>
      </div>

      <MiniComparisonSvg beforeRow={preview.beforeRow} afterRow={preview.afterRow} />

      {diffRows.length > 0 && (
        <div className="mt-3 overflow-hidden rounded border border-slate-200">
          <table className="w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-2 py-1 font-medium">پارامتر مهندسی</th>
                <th className="px-2 py-1 font-medium">قبل</th>
                <th className="px-2 py-1 font-medium">بعد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {diffRows.map(r => (
                <tr key={r.label} className={r.changed ? 'bg-emerald-50/40' : undefined}>
                  <td className="px-2 py-1 font-medium text-slate-700">{r.label}</td>
                  <td className="px-2 py-1 font-mono text-rose-700" dir="ltr">
                    {r.before}
                  </td>
                  <td className="px-2 py-1 font-mono font-semibold text-emerald-700" dir="ltr">
                    {r.after}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!preview.changed && (
        <div className="mt-2 rounded bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          این مورد نیاز به تنظیم دستی پارامتر مرتبط در بازرس مهندسی دارد.
        </div>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          انصراف
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!preview.changed}
          onClick={() => {
            applyQuickFix(issue, fix);
            onClose();
          }}
          className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
        >
          {preview.changed ? <Sparkles className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />}
          <span>اعمال اصلاح (یک مرحله Undo)</span>
          <CheckCircle2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
