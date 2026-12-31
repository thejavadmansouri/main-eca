'use client';

import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';
import { unitDims } from './room-model';
import * as React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Printer,
  ShoppingCart,
} from 'lucide-react';
import { boardPanelRole, boardPanelRoles } from '@warehouse-os/wood-engine';
import type {
  CanonicalOrderPlan,
  StudioColumnRowSpec,
  StudioDraft,
  StudioFlatPanelSpec,
  StudioRow,
} from '@warehouse-os/wood-engine';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  formatColumnCapsSummary,
  formatInlineOptionDisplay,
  formatPanelCutoutsSummary,
  resolveRowOptionTree,
} from './row-option-helpers';
import { formatMmForUnit, type StudioDisplayUnit } from './shorthand-parser';

export interface OrderSummaryRow {
  index: number;
  rowId: string;
  label: string;
  kindLabelFa: string;
  finishedDimsStr: string;
  cutDimsStr: string;
  sheetPieces?: number;
  quantity: number;
  areaM2: number;
  coatingFa: string;
  ralCode: string;
  modelCode: string;
  specsSummaryList: string[];
  dfmStatus: 'OK' | 'WARNING' | 'BLOCKED';
}

const TRIM_CAT_FA: Record<string, string> = {
  CROWN: 'تاج',
  PLINTH: 'پاخور',
  UNDER_LIGHT_STRIP: 'زیرچراغی',
  UNDER_LIGHT_COVER: 'کفی‌پوش لاینر',
};

const TRIM_PROFILE_FA: Record<string, string> = {
  THREE_STEP: 'سه‌پله',
  TWO_STEP: 'دوپله',
  CLASSIC_OGEE: 'کلاسیک',
  FLAT: 'تخت',
  FLUTED: 'شیاردار',
  ARCHED: 'قوسی',
};

const MATERIAL_FA: Record<string, string> = {
  MDF: 'MDF خام',
  MELAMINE: 'ملامینه',
  PVC_WATERPROOF: 'PVC ضدآب',
  HIGHGLOSS: 'هایگلاس',
  PLYWOOD: 'پلی‌وود',
  SOLID_WOOD: 'چوب طبیعی',
};

function getRowKindLabelFa(row: StudioRow): string {
  if (row.kind === 'FLAT_PANEL') {
    const role = boardPanelRole(row.spec);
    if (role) return boardPanelRoles[role].labelFa;
    const cat = (row.spec as StudioFlatPanelSpec)?.productCategory;
    if (cat === 'DRAWER') return 'جلوکشو';
    if (cat === 'PANEL') return 'صفحه / پنل';
    if (cat === 'GENERAL') return 'قطعه عمومی';
    return 'درب';
  }
  if (row.kind === 'COLUMN') return 'ستون';
  if (row.kind === 'CURVE_ARCH') return 'قوس / هلال';
  if (row.kind === 'LINEAR_TRIM') return 'تاج / پاخور';
  if (row.kind === 'COMPOSITE_PROJECT') return 'پروژه ترکیبی';
  return 'یونیت';
}

function getRowFinishedDimsStr(row: StudioRow, unit: StudioDisplayUnit): string {
  if (row.kind === 'FLAT_PANEL') {
    const fp = row.spec as StudioFlatPanelSpec;
    const w = formatMmForUnit(fp.widthMm ?? 0, unit);
    const h = formatMmForUnit(fp.heightMm ?? 0, unit);
    const t = fp.thicknessMm ? formatMmForUnit(fp.thicknessMm, unit) : '';
    return t ? `${w}×${h}×${t}` : `${w}×${h}`;
  }
  if (row.kind === 'COLUMN') {
    const cs = ((row.spec as StudioColumnRowSpec)?.columnSpec ?? {}) as Record<string, unknown>;
    const h = typeof cs.heightMm === 'number' ? formatMmForUnit(cs.heightMm, unit) : '—';
    if (typeof cs.diameterMm === 'number') {
      return `Ø${formatMmForUnit(cs.diameterMm, unit)}×${h}`;
    }
    if (typeof cs.widthMm === 'number' && typeof cs.depthMm === 'number') {
      return `${formatMmForUnit(cs.widthMm, unit)}×${formatMmForUnit(cs.depthMm, unit)}×${h}`;
    }
    const staves = Array.isArray(cs.staves) ? (cs.staves as Array<Record<string, unknown>>) : [];
    const totalW = staves.reduce((sum, st) => sum + Number(st.widthMm ?? 0), 0);
    return totalW > 0 ? `${formatMmForUnit(totalW, unit)}×${h}` : `×${h}`;
  }
  if (row.kind === 'LINEAR_TRIM') {
    const sp = row.spec as Record<string, unknown>;
    const body = (sp.mainBody ?? {}) as Record<string, unknown>;
    const l = typeof sp.totalLengthMm === 'number' ? formatMmForUnit(sp.totalLengthMm, unit) : '—';
    const h = typeof body.heightMm === 'number' ? formatMmForUnit(body.heightMm, unit) : '—';
    const t = typeof body.thicknessMm === 'number' ? formatMmForUnit(body.thicknessMm, unit) : '—';
    return `${l}×${h}×${t}`;
  }
  if (row.kind === 'CURVE_ARCH') {
    const cur = ((row.spec as Record<string, unknown>)?.curveArchSpec ?? {}) as Record<string, unknown>;
    const arc = (cur.arc ?? {}) as Record<string, unknown>;
    const r = typeof arc.finishedRadiusMm === 'number' ? formatMmForUnit(arc.finishedRadiusMm, unit) : '—';
    const h = typeof cur.heightMm === 'number' ? formatMmForUnit(cur.heightMm, unit) : '—';
    return `R${r}×${h}`;
  }
  const overall = (row.spec as { overallDimsMm?: { lengthMm?: number; heightMm?: number; depthMm?: number } })?.overallDimsMm;
  if (overall?.lengthMm && overall?.heightMm) {
    return `${formatMmForUnit(overall.lengthMm, unit)}×${formatMmForUnit(overall.heightMm, unit)}${
      overall.depthMm ? `×${formatMmForUnit(overall.depthMm, unit)}` : ''
    }`;
  }
  return '—';
}

export function buildOrderSummaryRows(
  draft: StudioDraft,
  compiledPlan: CanonicalOrderPlan,
  displayUnit: StudioDisplayUnit,
): OrderSummaryRow[] {
  const sheets = new Map<string, number>();
  if (draft.roomPlan) {
    for (const part of studioPlanToWizardNestingParts(compiledPlan).nestableRawParts) {
      sheets.set(part.studioRowId, (sheets.get(part.studioRowId) ?? 0) + part.quantity);
    }
  }
  const compiledById = new Map(compiledPlan.rows.map(r => [r.studioRowId, r]));

  return draft.rows.map((row, idx) => {
    const compiled = compiledById.get(row.studioRowId);
    const tree = resolveRowOptionTree(row, draft);
    const firstCut = compiled?.bomItems?.[0]?.cutDims;
    const placed = draft.roomPlan?.placements.some(p => p.rowId === row.studioRowId);
    const dims = placed && row.spec.overallDimsMm ? unitDims(row) : undefined;
    const sheetPieces = sheets.get(row.studioRowId) ?? 0;
    const cutDimsStr = draft.roomPlan ? String(sheetPieces) : firstCut
      ? `${formatMmForUnit(firstCut.widthMm, displayUnit)}×${formatMmForUnit(firstCut.heightMm, displayUnit)}`
      : '—';

    let areaM2 = 0;
    for (const b of compiled?.bomItems ?? []) {
      const w = b.finishedDims?.widthMm ?? 0;
      const h = b.finishedDims?.heightMm ?? 0;
      areaM2 += ((w * h) / 1_000_000) * (b.quantity ?? 1);
    }
    areaM2 = Math.round((areaM2 + Number.EPSILON) * 100) / 100;

    const coatingDisp = formatInlineOptionDisplay(row, 'finish.coating', tree);
    const ralDisp = formatInlineOptionDisplay(row, 'finish.ralColor', tree);
    const modelDisp = formatInlineOptionDisplay(row, 'facade.doorModelCode', tree);

    const specs: string[] = [];
    const rawMat = (row.spec as Record<string, unknown>)?.materialType;
    if (typeof rawMat === 'string' && rawMat.trim()) {
      specs.push(`ورق: ${MATERIAL_FA[rawMat] ?? rawMat}`);
    }

    const optIds = [
      'edge.bandsMm',
      'edge.miter',
      'edge.doubling',
      'hardware.hingeSide',
      'hardware.handleType',
      'grain.direction',
      'finish.doubleSided',
      'decor.steelStrip',
      'decor.crownPlinth',
      'column.capital',
      'packing.level',
    ] as const;

    for (const optId of optIds) {
      const d = formatInlineOptionDisplay(row, optId, tree);
      if (d.isActive && d.shortText && d.shortText !== 'ندارد' && d.shortText !== '—') {
        const prefix =
          optId === 'edge.bandsMm'
            ? 'PVC: '
            : optId === 'edge.miter'
              ? 'فارسی: '
              : optId === 'edge.doubling'
                ? 'دوبل: '
                : optId === 'hardware.hingeSide'
                ? 'گازور: '
                : optId === 'hardware.handleType'
                  ? 'دستگیره: '
                  : optId === 'grain.direction'
                    ? 'رگه: '
                    : optId === 'decor.steelStrip'
                      ? 'استیل: '
                      : optId === 'decor.crownPlinth'
                        ? 'تاج: '
                        : optId === 'column.capital'
                          ? 'سرستون: '
                          : optId === 'packing.level'
                            ? 'بسته: '
                            : '';
        specs.push(`${prefix}${d.shortText}`);
      }
    }

    if (row.kind === 'COLUMN') {
      const caps = formatColumnCapsSummary((row.spec as StudioColumnRowSpec)?.platesConfig);
      if (caps.isActive) specs.push(`سقف/کف: ${caps.shortText}`);
    }
    if (row.kind === 'FLAT_PANEL') {
      const cuts = formatPanelCutoutsSummary((row.spec as StudioFlatPanelSpec)?.surface);
      if (cuts.isActive) specs.push(`برش صفحه: ${cuts.shortText}`);
    }
    if (row.kind === 'LINEAR_TRIM') {
      const tsp = row.spec as Record<string, unknown>;
      const cat = typeof tsp.trimCategory === 'string' ? TRIM_CAT_FA[tsp.trimCategory] ?? tsp.trimCategory : '';
      const prof =
        typeof (tsp.mainBody as Record<string, unknown> | undefined)?.profile === 'string'
          ? TRIM_PROFILE_FA[String((tsp.mainBody as Record<string, unknown>).profile)] ?? ''
          : '';
      const styleCode = typeof tsp.styleCode === 'string' && tsp.styleCode.trim() ? tsp.styleCode : '';
      const summary = [cat, prof, styleCode].filter(Boolean).join(' · ');
      if (summary) specs.push(summary);
    }

    return {
      index: idx + 1,
      rowId: row.studioRowId,
      label: row.label ?? `ردیف ${idx + 1}`,
      kindLabelFa: getRowKindLabelFa(row),
      finishedDimsStr: dims
        ? [dims.width, dims.height, dims.depth].map(n => formatMmForUnit(n, displayUnit)).join('×')
        : getRowFinishedDimsStr(row, displayUnit),
      ...(draft.roomPlan ? { sheetPieces } : {}),
      cutDimsStr,
      quantity: row.quantity ?? 1,
      areaM2,
      coatingFa: coatingDisp.isActive ? coatingDisp.shortText : '—',
      ralCode: ralDisp.isActive ? ralDisp.text : '—',
      modelCode: modelDisp.isActive ? modelDisp.shortText : '—',
      specsSummaryList: specs,
      dfmStatus: compiled?.dfmStatus ?? 'OK',
    };
  });
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printStudioOrderSummary(params: {
  projectTitle?: string;
  customerName?: string;
  orderCode?: string;
  draft: StudioDraft;
  compiledPlan: CanonicalOrderPlan;
  displayUnit: StudioDisplayUnit;
}): void {
  if (typeof window === 'undefined') return;
  const { projectTitle, customerName, orderCode, draft, compiledPlan, displayUnit } = params;
  const rows = buildOrderSummaryRows(draft, compiledPlan, displayUnit);
  const totalPieces = rows.reduce((s, r) => s + (r.sheetPieces ?? r.quantity), 0);
  const totalArea = Math.round((rows.reduce((s, r) => s + r.areaM2, 0) + Number.EPSILON) * 100) / 100;
  const dateStr = new Date().toLocaleDateString('fa-IR');
  const dfmText =
    compiledPlan.dfm.status === 'BLOCKED'
      ? 'دارای خطای مسدودکننده'
      : compiledPlan.dfm.status === 'WARNING'
        ? 'دارای هشدار (نیازمند بررسی)'
        : 'سالم و آماده تولید';

  const rowsHtml = rows
    .map(
      r => `
      <tr>
        <td style="text-align:center">${r.index}</td>
        <td><strong>${escapeHtml(r.label)}</strong>${r.label.trim() === r.kindLabelFa ? '' : `<div class="sub">${escapeHtml(r.kindLabelFa)}</div>`}</td>
        <td dir="ltr" class="mono">${escapeHtml(r.finishedDimsStr)}</td>
        <td dir="ltr" class="mono">${escapeHtml(r.cutDimsStr)}</td>
        <td style="text-align:center" class="mono"><strong>${r.quantity}</strong></td>
        <td dir="ltr" style="text-align:center" class="mono">${r.areaM2.toFixed(2)}</td>
        <td>${escapeHtml(r.coatingFa)}</td>
        <td dir="ltr">${escapeHtml(r.ralCode)}</td>
        <td>${escapeHtml(r.modelCode)}</td>
        <td class="specs">${r.specsSummaryList.length ? r.specsSummaryList.map(escapeHtml).join(' | ') : '—'}</td>
        <td style="text-align:center">${r.dfmStatus === 'OK' ? 'سالم' : r.dfmStatus === 'WARNING' ? 'هشدار' : 'خطا'}</td>
      </tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>خلاصه سفارش تولید - ${escapeHtml(projectTitle ?? orderCode ?? 'کاردو')}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: Vazirmatn, Tahoma, "Segoe UI", sans-serif; color: #111827; margin: 0; font-size: 11px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 10px; }
  .title { font-size: 16px; font-weight: 700; margin: 0 0 4px; }
  .meta { font-size: 11px; color: #374151; }
  .meta span { margin-left: 14px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { border: 1px solid #9ca3af; padding: 5px 6px; vertical-align: middle; }
  th { background: #f3f4f6; font-weight: 700; font-size: 10.5px; }
  .mono { font-family: ui-monospace, Consolas, monospace; font-size: 10.5px; }
  .sub { font-size: 9.5px; color: #6b7280; }
  .specs { font-size: 9.5px; color: #1f2937; }
  .totals { display: flex; gap: 20px; border: 1px solid #d1d5db; background: #f9fafb; padding: 8px 12px; margin-bottom: 16px; font-weight: 600; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 26px; }
  .sig-box { border-top: 1px dashed #6b7280; padding-top: 6px; text-align: center; font-size: 10.5px; color: #374151; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <div class="title">برگه خلاصه سفارش و دستور کار تولید (کاردو استودیو)</div>
      <div class="meta">
        <span>پروژه: <strong>${escapeHtml(projectTitle ?? 'بدون عنوان')}</strong></span>
        <span>مشتری: <strong>${escapeHtml(customerName ?? 'تعیین نشده')}</strong></span>
        ${orderCode ? `<span>کد: <strong dir="ltr">${escapeHtml(orderCode)}</strong></span>` : ''}
      </div>
    </div>
    <div class="meta" style="text-align:left">
      <div>تاریخ چاپ: <strong>${escapeHtml(dateStr)}</strong></div>
      <div>وضعیت فنی (DFM): <strong>${escapeHtml(dfmText)}</strong></div>
      <div>واحد نمایش: <strong>${displayUnit}</strong></div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:28px">#</th>
        <th>عنوان / نوع</th>
        <th>ابعاد نهایی (${displayUnit})</th>
        <th>${draft.roomPlan ? 'قطعات ورقی' : 'ابعاد برش (' + displayUnit + ')'}</th>
        <th style="width:42px">تعداد</th>
        <th style="width:52px">متر مربع</th>
        <th>پوشش</th>
        <th>رنگ (RAL)</th>
        <th>مدل</th>
        <th>جزئیات و خصایص</th>
        <th style="width:46px">DFM</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <span>تعداد ردیف‌ها: ${rows.length}</span>
    <span>${draft.roomPlan ? 'قطعات ورقی' : 'جمع کل قطعات'}: ${totalPieces}</span>
    <span>متراژ کل: <span dir="ltr">${totalArea.toFixed(2)} m²</span></span>
  </div>
  <div class="sigs">
    <div class="sig-box">طراح / اپراتور استودیو</div>
    <div class="sig-box">تأیید مشتری / کارفرما</div>
    <div class="sig-box">تأیید مدیر تولید</div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=1100,height=780');
  if (win && win.document) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => {
      try {
        win.print();
      } catch {
        window.print();
      }
    }, 180);
  } else {
    window.print();
  }
}

export interface StudioOrderSummaryTableProps {
  draft: StudioDraft;
  compiledPlan: CanonicalOrderPlan;
  displayUnit: StudioDisplayUnit;
  projectTitle?: string;
  customerName?: string;
  orderCode?: string;
  compact?: boolean;
  className?: string;
  onPrint?: () => void;
  actionSlot?: React.ReactNode;
}

export function StudioOrderSummaryTable({
  draft,
  compiledPlan,
  displayUnit,
  projectTitle,
  customerName,
  orderCode,
  compact = false,
  className,
  onPrint,
  actionSlot,
}: StudioOrderSummaryTableProps): React.JSX.Element {
  const rows = React.useMemo(
    () => buildOrderSummaryRows(draft, compiledPlan, displayUnit),
    [draft, compiledPlan, displayUnit],
  );
  const totalPieces = React.useMemo(() => rows.reduce((s, r) => s + (r.sheetPieces ?? r.quantity), 0), [rows]);
  const totalAreaM2 = React.useMemo(
    () => Math.round((rows.reduce((s, r) => s + r.areaM2, 0) + Number.EPSILON) * 100) / 100,
    [rows],
  );
  const dfmStatus = compiledPlan.dfm.status;

  const handlePrint = () => {
    if (onPrint) {
      onPrint();
      return;
    }
    printStudioOrderSummary({
      projectTitle,
      customerName,
      orderCode,
      draft,
      compiledPlan,
      displayUnit,
    });
  };

  return (
    <div
      dir="rtl"
      data-testid="studio-order-summary-table"
      className={cn(
        'space-y-2 rounded-lg border border-black/[0.1] bg-white p-3 text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1e22] dark:text-[#f3f4f6]',
        className,
      )}
    >
      {/* Top Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] pb-2 dark:border-white/[0.1]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-sm">خلاصه سفارش</span>
          {projectTitle && !compact && (
            <Badge variant="outline" className="text-[11px] font-semibold">
              {projectTitle}
            </Badge>
          )}
          {customerName && (
            <span className="text-[11px] text-muted-foreground">مشتری: {customerName}</span>
          )}
          <span className="text-[11px] text-muted-foreground">
            {rows.length} ردیف · {totalPieces} {draft.roomPlan ? 'قطعهٔ ورقی' : 'قطعه'} ·{' '}
            <strong dir="ltr" className="font-mono text-foreground">
              {totalAreaM2.toFixed(2)} m²
            </strong>
          </span>
          {dfmStatus === 'BLOCKED' ? (
            <Badge variant="destructive" className="gap-1 text-[10px]">
              <AlertOctagon className="size-3" />
              خطای DFM
            </Badge>
          ) : dfmStatus === 'WARNING' ? (
            <Badge variant="warning" className="gap-1 text-[10px]">
              <AlertTriangle className="size-3" />
              هشدار DFM
            </Badge>
          ) : (
            <Badge variant="success" className="gap-1 text-[10px]">
              <CheckCircle2 className="size-3" />
              سالم (آماده تولید)
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="print-order-summary-btn"
            onClick={handlePrint}
            className="h-7 gap-1.5 px-2.5 text-[11px] font-semibold"
          >
            <Printer className="size-3.5" />
            <span>چاپ / پرینت خلاصه</span>
          </Button>
          {actionSlot}
        </div>
      </div>

      {/* Table */}
      <div className={cn('overflow-x-auto', compact && 'max-h-60 overflow-y-auto')}>
        <table className="w-full min-w-[680px] border-collapse text-right text-[11px]">
          <thead className="sticky top-0 bg-[#f5f5f7] text-[#3a3a3c] dark:bg-[#28292d] dark:text-[#d9dde4]">
            <tr>
              <th className="border border-black/[0.08] px-2 py-1.5 text-center dark:border-white/[0.1]">#</th>
              <th className="border border-black/[0.08] px-2 py-1.5 dark:border-white/[0.1]">عنوان / نوع</th>
              <th className="border border-black/[0.08] px-2 py-1.5 text-center dark:border-white/[0.1]">
                نهایی ({displayUnit})
              </th>
              <th className="border border-black/[0.08] px-2 py-1.5 text-center dark:border-white/[0.1]">
                {draft.roomPlan ? 'قطعات ورقی' : 'برش (' + displayUnit + ')'}
              </th>
              <th className="border border-black/[0.08] px-2 py-1.5 text-center dark:border-white/[0.1]">تعداد</th>
              <th className="border border-black/[0.08] px-2 py-1.5 text-center dark:border-white/[0.1]">m²</th>
              <th className="border border-black/[0.08] px-2 py-1.5 dark:border-white/[0.1]">پوشش</th>
              <th className="border border-black/[0.08] px-2 py-1.5 dark:border-white/[0.1]">رنگ (RAL)</th>
              <th className="border border-black/[0.08] px-2 py-1.5 dark:border-white/[0.1]">مدل</th>
              <th className="border border-black/[0.08] px-2 py-1.5 dark:border-white/[0.1]">خصایص تکمیلی</th>
              <th className="border border-black/[0.08] px-2 py-1.5 text-center dark:border-white/[0.1]">DFM</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="border border-black/[0.08] px-3 py-4 text-center text-muted-foreground dark:border-white/[0.1]">
                  هنوز ردیفی ثبت نشده است.
                </td>
              </tr>
            ) : (
              rows.map(r => (
                <tr
                  key={r.rowId}
                  className="hover:bg-[#f9f9fb] dark:text-slate-100 dark:hover:bg-[#24262b]"
                >
                  <td className="border border-black/[0.08] px-2 py-1 text-center font-mono dark:border-white/[0.1]">
                    {r.index}
                  </td>
                  <td className="border border-black/[0.08] px-2 py-1 dark:border-white/[0.1]">
                    <div className="font-semibold">{r.label}</div>
                    {r.label.trim() !== r.kindLabelFa &&
                      <div className="text-[10px] text-muted-foreground">{r.kindLabelFa}</div>}
                  </td>
                  <td
                    dir="ltr"
                    className="border border-black/[0.08] px-2 py-1 text-center font-mono whitespace-nowrap dark:border-white/[0.1]"
                  >
                    {r.finishedDimsStr}
                  </td>
                  <td
                    dir="ltr"
                    className="border border-black/[0.08] px-2 py-1 text-center font-mono whitespace-nowrap text-emerald-700 dark:border-white/[0.1] dark:text-emerald-300"
                  >
                    {r.cutDimsStr}
                  </td>
                  <td className="border border-black/[0.08] px-2 py-1 text-center font-mono font-bold dark:border-white/[0.1]">
                    {r.quantity}
                  </td>
                  <td
                    dir="ltr"
                    className="border border-black/[0.08] px-2 py-1 text-center font-mono dark:border-white/[0.1]"
                  >
                    {r.areaM2.toFixed(2)}
                  </td>
                  <td className="border border-black/[0.08] px-2 py-1 dark:border-white/[0.1]">{r.coatingFa}</td>
                  <td dir="ltr" className="border border-black/[0.08] px-2 py-1 font-mono text-[10.5px] dark:border-white/[0.1]">
                    {r.ralCode}
                  </td>
                  <td className="border border-black/[0.08] px-2 py-1 dark:border-white/[0.1]">{r.modelCode}</td>
                  <td className="border border-black/[0.08] px-2 py-1 dark:border-white/[0.1]">
                    {r.specsSummaryList.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {r.specsSummaryList.map((s, i) => (
                          <span
                            key={i}
                            className="rounded bg-[#f0f0f5] px-1.5 py-px text-[10px] text-[#3a3a3c] dark:bg-[#303237] dark:text-[#d9dde4]"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="border border-black/[0.08] px-2 py-1 text-center dark:border-white/[0.1]">
                    {r.dfmStatus === 'OK' ? (
                      <span className="text-emerald-600 dark:text-emerald-400">سالم</span>
                    ) : r.dfmStatus === 'WARNING' ? (
                      <span className="text-amber-600 dark:text-amber-400">هشدار</span>
                    ) : (
                      <span className="font-semibold text-rose-600 dark:text-rose-400">خطا</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface StudioOrderSummaryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: StudioDraft;
  compiledPlan: CanonicalOrderPlan;
  displayUnit: StudioDisplayUnit;
  projectTitle?: string;
  customerName?: string;
  orderCode?: string;
  onProceedNesting?: () => void;
  onProceedConvertOrder?: () => void;
}

export function StudioOrderSummaryDialog({
  open,
  onOpenChange,
  draft,
  compiledPlan,
  displayUnit,
  projectTitle,
  customerName,
  orderCode,
  onProceedNesting,
  onProceedConvertOrder,
}: StudioOrderSummaryDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        data-testid="studio-order-summary-dialog"
        className="max-h-[90vh] w-[95vw] max-w-5xl overflow-y-auto border-[#3a3d45] bg-[#1e2024] p-4 text-[#f3f4f6]"
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-white">
            جدول خلاصه سفارش و کنترل پیش از چیدمان / تولید
          </DialogTitle>
          <DialogDescription className="text-xs text-[#9ca3af]">
            ابعاد نهایی، ابعاد برش، رنگ/پوشش، یراق و خصایص هر ردیف را بررسی کنید؛ می‌توانید مستقیم چاپ بگیرید یا به مرحله بعد بروید.
          </DialogDescription>
        </DialogHeader>

        <StudioOrderSummaryTable
          draft={draft}
          compiledPlan={compiledPlan}
          displayUnit={displayUnit}
          projectTitle={projectTitle}
          customerName={customerName}
          orderCode={orderCode}
        />

        <DialogFooter className="flex-wrap justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="border-[#454a54] bg-[#28292d] text-xs text-[#e5e7eb]"
          >
            بازگشت و ویرایش
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {onProceedNesting && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onProceedNesting();
                }}
                className="gap-1.5 bg-[#1f6fd0] text-xs font-semibold text-white hover:bg-[#2f7fe0]"
              >
                <span>تأیید و ورود به چیدمان</span>
                <ArrowLeft className="size-3.5" />
              </Button>
            )}
            {onProceedConvertOrder && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onProceedConvertOrder();
                }}
                className="gap-1.5 bg-[#0f766e] text-xs font-semibold text-white hover:bg-[#0d9488]"
              >
                <ShoppingCart className="size-3.5" />
                <span>تأیید و تبدیل به سفارش تولید</span>
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
