/**
 * مولد نقشه برش چندبخشی آماده چاپ و خروجی PDF (مطابق قرارداد HTML + SVG + window.print کاردو)
 * پشتیبانی از چاپ رنگی و سیاه‌سفید کارگاهی، ۲بعدی ورق، نستینگ CNC و ۱بعدی شاخه‌ای
 */

import type { MultiMaterialNestingResult, SheetResult } from './nesting-engine';
import type { LinearOptimizationResult } from './linear-optimizer';
import type { FreeformNestingResult, FreeformSheetResult } from './freeform-nesting';
import { getPlacedPartVisualEdges } from '@/lib/wood-pdf/order-cutlist-precision';

export interface CuttingPdfReportOptions {
  orderName?: string;
  orderCode?: string;
  colorMode?: 'color' | 'bw';
  includeSummary?: boolean;
  includeDiagrams?: boolean;
  includeCuttingSequence?: boolean;
  includeCutList?: boolean;
  includeWasteList?: boolean;
  includeNumberedCutLines?: boolean;
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderSheetSvgForPrint(
  sheet: SheetResult,
  bw: boolean,
  includeNumberedCutLines: boolean,
): string {
  const bg = bw ? '#ffffff' : '#f8fafc';
  const borderStroke = '#0f172a';
  const partFill = bw ? '#f1f5f9' : '#e0f2fe';
  const partStroke = bw ? '#0f172a' : '#0369a1';
  const textFill = '#0f172a';

  const partsSvg = sheet.parts
    .map((p, idx) => {
      const edgeMarks: string[] = [];
      const edgeStroke = bw ? '#000000' : '#ea580c';
      const dash = bw ? 'stroke-dasharray="10 6"' : '';
      const visualEdges = getPlacedPartVisualEdges(p);
      if (visualEdges.top) {
        edgeMarks.push(
          `<line x1="${p.x}" y1="${p.y + 4}" x2="${p.x + p.width}" y2="${p.y + 4}" stroke="${edgeStroke}" stroke-width="6" ${dash} />`,
        );
      }
      if (visualEdges.bottom) {
        edgeMarks.push(
          `<line x1="${p.x}" y1="${p.y + p.height - 4}" x2="${p.x + p.width}" y2="${p.y + p.height - 4}" stroke="${edgeStroke}" stroke-width="6" ${dash} />`,
        );
      }
      if (visualEdges.left) {
        edgeMarks.push(
          `<line x1="${p.x + 4}" y1="${p.y}" x2="${p.x + 4}" y2="${p.y + p.height}" stroke="${edgeStroke}" stroke-width="6" ${dash} />`,
        );
      }
      if (visualEdges.right) {
        edgeMarks.push(
          `<line x1="${p.x + p.width - 4}" y1="${p.y}" x2="${p.x + p.width - 4}" y2="${p.y + p.height}" stroke="${edgeStroke}" stroke-width="6" ${dash} />`,
        );
      }

      const fontSize = Math.max(16, Math.min(34, Math.min(p.width, p.height) / 6));
      const labelAllowed = p.width >= 90 && p.height >= 55;
      const cx = p.x + p.width / 2;
      const cy = p.y + p.height / 2;

      return `
        <g>
          <rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" fill="${partFill}" stroke="${partStroke}" stroke-width="3" />
          ${edgeMarks.join('')}
          ${
            labelAllowed
              ? `<text x="${cx}" y="${cy - fontSize * 0.45}" font-size="${fontSize}" font-weight="bold" fill="${textFill}" text-anchor="middle" dominant-baseline="middle">#${idx + 1} ${esc(p.name)}</text>
                 <text x="${cx}" y="${cy + fontSize * 0.65}" font-size="${Math.max(14, fontSize * 0.8)}" font-family="monospace" fill="#334155" text-anchor="middle" dominant-baseline="middle">${p.width}×${p.height}${p.rotated ? ' ↻' : ''}</text>`
              : `<text x="${cx}" y="${cy}" font-size="${Math.max(14, fontSize * 0.75)}" font-family="monospace" fill="${textFill}" text-anchor="middle" dominant-baseline="middle">#${idx + 1}</text>`
          }
        </g>
      `;
    })
    .join('');

  const offcutsSvg = (sheet.offcuts || [])
    .map((o) => {
      const isReusable = Math.min(o.width, o.height) >= 150 && Math.max(o.width, o.height) >= 300;
      const fill = isReusable ? (bw ? '#ffffff' : '#fef3c7') : 'url(#hatch-bw)';
      const stroke = isReusable ? (bw ? '#334155' : '#d97706') : '#94a3b8';
      const dimLabel =
        o.width >= 180 && o.height >= 90
          ? `<text x="${o.x + o.width / 2}" y="${o.y + o.height / 2}" font-size="22" font-family="monospace" fill="#475569" text-anchor="middle" dominant-baseline="middle">${Math.round(o.width)}×${Math.round(o.height)}</text>`
          : '';
      return `<rect x="${o.x}" y="${o.y}" width="${o.width}" height="${o.height}" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-dasharray="10 6" />${dimLabel}`;
    })
    .join('');

  const zonesSvg = (sheet.exclusionZones || [])
    .map(
      (z) =>
        `<rect x="${z.x}" y="${z.y}" width="${z.width}" height="${z.height}" fill="${bw ? '#cbd5e1' : '#fee2e2'}" stroke="${bw ? '#000000' : '#dc2626'}" stroke-width="3" stroke-dasharray="8 6" />
         <text x="${z.x + z.width / 2}" y="${z.y + z.height / 2}" font-size="20" fill="${bw ? '#000' : '#991b1b'}" text-anchor="middle" dominant-baseline="middle">منطقه ممنوعه</text>`,
    )
    .join('');

  const cutLinesSvg =
    includeNumberedCutLines && sheet.cuttingSequence?.length
      ? sheet.cuttingSequence
          .map((c) => {
            const mx = (c.x1 + c.x2) / 2;
            const my = (c.y1 + c.y2) / 2;
            const lineStroke = bw ? '#000000' : '#dc2626';
            return `
              <line x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}" stroke="${lineStroke}" stroke-width="3" stroke-dasharray="16 8" />
              <circle cx="${mx}" cy="${my}" r="18" fill="${bw ? '#ffffff' : '#dc2626'}" stroke="${lineStroke}" stroke-width="2" />
              <text x="${mx}" y="${my}" font-size="18" font-weight="bold" font-family="monospace" fill="${bw ? '#000000' : '#ffffff'}" text-anchor="middle" dominant-baseline="middle">${c.stepNumber}</text>
            `;
          })
          .join('')
      : '';

  return `
    <svg viewBox="0 0 ${sheet.width} ${sheet.height}" class="sheet-svg" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="hatch-bw" width="24" height="24" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="24" stroke="#cbd5e1" stroke-width="2" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="${sheet.width}" height="${sheet.height}" fill="${bg}" stroke="${borderStroke}" stroke-width="5" />
      ${
        sheet.trim > 0
          ? `<rect x="${sheet.trim}" y="${sheet.trim}" width="${sheet.usableWidth}" height="${sheet.usableHeight}" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="12 10" />`
          : ''
      }
      ${offcutsSvg}
      ${zonesSvg}
      ${partsSvg}
      ${cutLinesSvg}
    </svg>
  `;
}

function renderFreeformSheetSvgForPrint(sheet: FreeformSheetResult, bw: boolean): string {
  const polys = sheet.parts
    .map((p, idx) => {
      const ptsStr = p.vertices.map((pt) => `${pt.x},${pt.y}`).join(' ');
      const cx = p.x + p.bboxWidth / 2;
      const cy = p.y + p.bboxHeight / 2;
      return `
        <polygon points="${ptsStr}" fill="${bw ? '#f1f5f9' : '#e0f2fe'}" stroke="${bw ? '#0f172a' : p.color}" stroke-width="3" />
        <text x="${cx}" y="${cy}" font-size="22" font-weight="bold" fill="#0f172a" text-anchor="middle" dominant-baseline="middle">#${idx + 1} ${esc(p.name)}</text>
      `;
    })
    .join('');

  const zones = sheet.exclusionZones
    .map(
      (z) =>
        `<rect x="${z.x}" y="${z.y}" width="${z.width}" height="${z.height}" fill="${bw ? '#cbd5e1' : '#fee2e2'}" stroke="${bw ? '#000' : '#dc2626'}" stroke-width="3" stroke-dasharray="8 6" />`,
    )
    .join('');

  return `
    <svg viewBox="0 0 ${sheet.widthMm} ${sheet.heightMm}" class="sheet-svg" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${sheet.widthMm}" height="${sheet.heightMm}" fill="#ffffff" stroke="#0f172a" stroke-width="5" />
      <rect x="${sheet.edgeClearanceMm}" y="${sheet.edgeClearanceMm}" width="${sheet.widthMm - sheet.edgeClearanceMm * 2}" height="${sheet.heightMm - sheet.edgeClearanceMm * 2}" fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="10 8" />
      ${zones}
      ${polys}
    </svg>
  `;
}

const REPORT_BASE_CSS = `
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Vazirmatn Variable', 'Vazirmatn', Tahoma, Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; background: #fff; font-size: 12px; line-height: 1.55; }
  h1 { font-size: 18px; margin: 0 0 6px; }
  h2 { font-size: 14px; margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 2px solid #cbd5e1; }
  h3 { font-size: 12.5px; margin: 12px 0 6px; }
  .toolbar { display: flex; gap: 8px; margin-bottom: 14px; padding: 10px; background: #f1f5f9; border-radius: 8px; align-items: center; justify-content: space-between; }
  .btn { padding: 7px 14px; border-radius: 6px; border: 1px solid #0f172a; background: #0f172a; color: #fff; font-weight: bold; cursor: pointer; font-family: inherit; font-size: 12px; }
  .meta-row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  .pill { padding: 4px 9px; border: 1px solid #cbd5e1; border-radius: 999px; font-size: 11px; background: #f8fafc; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .kpi .lbl { font-size: 10.5px; color: #475569; }
  .kpi .val { font-size: 15px; font-weight: bold; font-family: monospace; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 11px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: right; }
  th { background: #f1f5f9; font-weight: bold; }
  .mono { font-family: monospace; direction: ltr; text-align: left; }
  .sheet-card { border: 1px solid #94a3b8; border-radius: 10px; padding: 10px; margin-bottom: 16px; page-break-inside: avoid; }
  .sheet-hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-weight: bold; }
  .sheet-svg { width: 100%; max-height: 430px; display: block; border-radius: 4px; }
  .page-break { page-break-before: always; }
  @media print {
    body { padding: 0; }
    .no-print { display: none !important; }
  }
`;

/**
 * تولید HTML کامل و آماده چاپ/PDF چندبخشی برای چیدمان ۲بعدی ورق
 */
export function build2DCuttingReportHtml(
  result: MultiMaterialNestingResult,
  opts: CuttingPdfReportOptions = {},
): string {
  const bw = opts.colorMode === 'bw';
  const includeSummary = opts.includeSummary ?? true;
  const includeDiagrams = opts.includeDiagrams ?? true;
  const includeCuttingSequence = opts.includeCuttingSequence ?? true;
  const includeCutList = opts.includeCutList ?? true;
  const includeWasteList = opts.includeWasteList ?? true;
  const includeNumberedCutLines = opts.includeNumberedCutLines ?? true;

  const title = `نقشه برش و برنامه کارگاه — ${opts.orderName || 'پروژه کاردو'}`;

  const summaryHtml = includeSummary
    ? `
      <div class="kpi-grid">
        <div class="kpi"><div class="lbl">کل ورق‌ها (نو / پرتی)</div><div class="val">${result.grandTotalSheets} (${result.grandNewSheets} / ${result.grandReusedOffcuts})</div></div>
        <div class="kpi"><div class="lbl">راندمان کل چیدمان</div><div class="val">${result.overallEfficiency}%</div></div>
        <div class="kpi"><div class="lbl">قطعات چیده‌شده</div><div class="val">${result.grandTotalParts}</div></div>
        <div class="kpi"><div class="lbl">تعداد برش / متراژ</div><div class="val">${result.grandTotalCuts} (${result.grandTotalCutMeters} m)</div></div>
      </div>
      <h2>۱. خلاصه نیاز متریال و بازیافت پرتی‌ها</h2>
      <table>
        <thead>
          <tr><th>متریال و ضخامت</th><th>ورق نو</th><th>پرتی بازیافتی</th><th>قطعات</th><th>مساحت کل (m²)</th><th>راندمان</th><th>طول برش (m)</th></tr>
        </thead>
        <tbody>
          ${result.groups
            .map(
              (g) => `
              <tr>
                <td>${esc(g.materialName)}</td>
                <td class="mono">${g.newSheetsCount}</td>
                <td class="mono">${g.reusedOffcutsCount} (${g.reusedOffcutsAreaM2} m²)</td>
                <td class="mono">${g.placedPartsCount}/${g.totalPartsCount}</td>
                <td class="mono">${g.totalAreaM2}</td>
                <td class="mono">${g.averageEfficiency}%</td>
                <td class="mono">${g.totalCutLengthMeters}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    `
    : '';

  const diagramsHtml = includeDiagrams
    ? `
      <h2>۲. نقشه‌های چیدمان ورق‌به‌ورق</h2>
      ${result.groups
        .map((g) =>
          g.sheets
            .map(
              (sheet) => `
              <div class="sheet-card">
                <div class="sheet-hdr">
                  <span>ورق ${esc(sheet.sheetNumber)} ${sheet.isOffcut ? '♻ (پرتی انبار)' : ''} — ${esc(g.materialName)}</span>
                  <span class="mono">${sheet.width}×${sheet.height} mm | ${sheet.parts.length} pcs | ${sheet.efficiency}%</span>
                </div>
                ${renderSheetSvgForPrint(sheet, bw, includeNumberedCutLines)}
                ${
                  includeCuttingSequence && sheet.cuttingSequence?.length
                    ? `<h3>دنباله گام‌به‌گام برش اره (ورق ${esc(sheet.sheetNumber)})</h3>
                       <table>
                         <thead><tr><th>گام</th><th>مرحله</th><th>جهت</th><th>مختصات (mm)</th><th>گونیا (mm)</th><th>طول برش</th><th>شرح</th></tr></thead>
                         <tbody>
                           ${sheet.cuttingSequence
                             .map(
                               (c) => `<tr>
                                 <td class="mono">${c.stepNumber}</td>
                                 <td class="mono">${c.stage}</td>
                                 <td>${c.orientation === 'H' ? 'افقی' : 'عمودی'}</td>
                                 <td class="mono">${Math.round(c.coordinate)}</td>
                                 <td class="mono">${Math.round(c.fenceSettingMm)}</td>
                                 <td class="mono">${Math.round(c.cutLengthMm)} mm</td>
                                 <td>${esc(c.description)}</td>
                               </tr>`,
                             )
                             .join('')}
                         </tbody>
                       </table>`
                    : ''
                }
              </div>`,
            )
            .join(''),
        )
        .join('')}
    `
    : '';

  const cutListHtml = includeCutList
    ? `
      <div class="page-break"></div>
      <h2>۳. لیست تفصیلی قطعات و مختصات برش</h2>
      <table>
        <thead>
          <tr><th>ردیف</th><th>ورق</th><th>متریال</th><th>نام قطعه</th><th>ابعاد برش (mm)</th><th>مختصات X,Y</th><th>چرخش</th><th>نوار لبه</th><th>بارکد</th></tr>
        </thead>
        <tbody>
          ${(() => {
            let rowNo = 1;
            return result.groups
              .flatMap((g) =>
                g.sheets.flatMap((s) =>
                  s.parts.map((p) => {
                    const edgesTxt = [
                      p.edges?.top ? 'L1' : '',
                      p.edges?.bottom ? 'L2' : '',
                      p.edges?.left ? 'W1' : '',
                      p.edges?.right ? 'W2' : '',
                    ]
                      .filter(Boolean)
                      .join('+') || '—';
                    return `<tr>
                      <td class="mono">${rowNo++}</td>
                      <td>${esc(s.sheetNumber)}</td>
                      <td>${esc(g.materialName)}</td>
                      <td>${esc(p.name)}</td>
                      <td class="mono">${p.width}×${p.height}</td>
                      <td class="mono">${Math.round(p.x)}, ${Math.round(p.y)}</td>
                      <td>${p.rotated ? '۹۰°' : 'خیر'}</td>
                      <td>${edgesTxt}</td>
                      <td class="mono">${esc(p.barcode || p.id)}</td>
                    </tr>`;
                  }),
                ),
              )
              .join('');
          })()}
        </tbody>
      </table>
    `
    : '';

  const wasteListHtml = includeWasteList
    ? `
      <h2>۴. لیست پرتی‌ها و قطعات قابل بازیافت</h2>
      <table>
        <thead><tr><th>ورق</th><th>متریال</th><th>عرض (mm)</th><th>طول (mm)</th><th>مساحت (m²)</th><th>وضعیت</th></tr></thead>
        <tbody>
          ${result.groups
            .flatMap((g) =>
              g.sheets.flatMap((s) =>
                (s.offcuts || []).map((o) => {
                  const usable = Math.min(o.width, o.height) >= 150 && Math.max(o.width, o.height) >= 300;
                  return `<tr>
                    <td>${esc(s.sheetNumber)}</td>
                    <td>${esc(g.materialName)}</td>
                    <td class="mono">${Math.round(o.width)}</td>
                    <td class="mono">${Math.round(o.height)}</td>
                    <td class="mono">${((o.width * o.height) / 1_000_000).toFixed(3)}</td>
                    <td>${usable ? '♻ قابل ذخیره در انبار پرتی' : 'دورریز'}</td>
                  </tr>`;
                }),
              ),
            )
            .join('')}
        </tbody>
      </table>
    `
    : '';

  const unplacedItems = result.groups.flatMap((g) =>
    (g.unplacedParts || []).map((u) => ({ materialName: g.materialName, item: u })),
  );
  const unplacedWarningHtml =
    unplacedItems.length > 0
      ? `
      <div style="border: 2px solid #dc2626; background: #fef2f2; color: #7f1d1d; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px;">
        <div style="font-weight: bold; font-size: 13px; margin-bottom: 6px;">
          ⚠ هشدار بحرانی: ${unplacedItems.length} ردیف قطعه روی ورق جاگذاری نشد!
        </div>
        <table>
          <thead><tr><th>متریال</th><th>نام قطعه</th><th>ابعاد (mm)</th><th>تعداد</th><th>علت</th></tr></thead>
          <tbody>
            ${unplacedItems
              .map(
                ({ materialName, item }) => `
              <tr>
                <td>${esc(materialName)}</td>
                <td>${esc(item.part.name)}</td>
                <td class="mono">${item.part.width}×${item.part.height ?? item.part.length ?? 0}</td>
                <td class="mono">${item.part.count || item.part.quantity || 1}</td>
                <td>${esc(item.reason)}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      `
      : '';

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>${REPORT_BASE_CSS}</style>
</head>
<body>
  <div class="toolbar no-print">
    <div><strong>${esc(title)}</strong> — حالت چاپ: ${bw ? 'سیاه‌سفید کارگاهی' : 'رنگی'}</div>
    <button class="btn" onclick="window.print()">چاپ / ذخیره PDF</button>
  </div>
  <h1>${esc(title)}</h1>
  <div class="meta-row">
    ${opts.orderCode ? `<span class="pill">کد سفارش: ${esc(opts.orderCode)}</span>` : ''}
    <span class="pill">واحد: میلی‌متر (mm)</span>
    <span class="pill">تولیدشده توسط موتور بهینه‌ساز کاردو</span>
    ${result.grandReusedOffcuts > 0 ? `<span class="pill">صرفه‌جویی پرتی انبار: ${result.grandReusedOffcuts} قطعه (${result.grandReusedOffcutsAreaM2} m²)</span>` : ''}
  </div>
  ${unplacedWarningHtml}
  ${summaryHtml}
  ${diagramsHtml}
  ${cutListHtml}
  ${wasteListHtml}
</body>
</html>`;
}

/**
 * گزارش چاپ/PDF برای نستینگ اشکال CNC غیریکنواخت
 */
export function buildFreeformReportHtml(
  result: FreeformNestingResult,
  opts: CuttingPdfReportOptions = {},
): string {
  const bw = opts.colorMode === 'bw';
  const title = `نقشه نستینگ اشکال CNC — ${opts.orderName || 'پروژه کاردو'}`;

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>${REPORT_BASE_CSS}</style>
</head>
<body>
  <div class="toolbar no-print">
    <div><strong>${esc(title)}</strong></div>
    <button class="btn" onclick="window.print()">چاپ / ذخیره PDF</button>
  </div>
  <h1>${esc(title)}</h1>
  <div class="kpi-grid">
    <div class="kpi"><div class="lbl">تعداد ورق</div><div class="val">${result.totalSheets}</div></div>
    <div class="kpi"><div class="lbl">اشکال چیده‌شده</div><div class="val">${result.totalPartsPlaced}</div></div>
    <div class="kpi"><div class="lbl">راندمان کل</div><div class="val">${result.overallEfficiency}%</div></div>
    <div class="kpi"><div class="lbl">سطح مفید (m²)</div><div class="val">${result.usedAreaM2}</div></div>
  </div>
  ${result.sheets
    .map(
      (s) => `
    <div class="sheet-card">
      <div class="sheet-hdr">
        <span>ورق #${s.sheetNumber}</span>
        <span class="mono">${s.widthMm}×${s.heightMm} mm | ${s.parts.length} shapes | ${s.efficiency}%</span>
      </div>
      ${renderFreeformSheetSvgForPrint(s, bw)}
    </div>`,
    )
    .join('')}
</body>
</html>`;
}

/**
 * گزارش چاپ/PDF برای بهینه‌ساز برش ۱بعدی شاخه‌ای
 */
export function build1DReportHtml(
  result: LinearOptimizationResult,
  opts: CuttingPdfReportOptions = {},
): string {
  const title = `نقشه برش شاخه‌ای ۱بعدی (1D) — ${opts.orderName || 'پروژه کاردو'}`;
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>${REPORT_BASE_CSS}
  .bar-track { position: relative; height: 34px; border: 2px solid #0f172a; background: #f1f5f9; border-radius: 4px; overflow: hidden; margin: 6px 0; display: flex; }
  .bar-seg { height: 100%; border-left: 2px solid #0f172a; background: #bae6fd; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: bold; overflow: hidden; white-space: nowrap; }
  .bar-rem { height: 100%; background: #fef3c7; display: flex; align-items: center; justify-content: center; font-size: 10px; color: #92400e; flex: 1; }
</style>
</head>
<body>
  <div class="toolbar no-print">
    <div><strong>${esc(title)}</strong></div>
    <button class="btn" onclick="window.print()">چاپ / ذخیره PDF</button>
  </div>
  <h1>${esc(title)}</h1>
  <div class="kpi-grid">
    <div class="kpi"><div class="lbl">کل شاخه‌ها (نو / پرتی)</div><div class="val">${result.grandTotalBars} (${result.grandNewBars} / ${result.grandOffcutBars})</div></div>
    <div class="kpi"><div class="lbl">تعداد قطعات</div><div class="val">${result.grandTotalParts}</div></div>
    <div class="kpi"><div class="lbl">راندمان کل</div><div class="val">${result.overallEfficiency}%</div></div>
    <div class="kpi"><div class="lbl">متراژ کل / پرت</div><div class="val">${result.grandTotalStockMeters}m / ${result.grandTotalWasteMeters}m</div></div>
  </div>
  ${result.groups
    .map(
      (g) => `
    <h2>گروه: ${esc(g.materialLabel)} (راندمان ${g.overallEfficiency}%)</h2>
    ${g.bars
      .map(
        (b) => `
      <div class="sheet-card">
        <div class="sheet-hdr">
          <span>شاخه ${esc(b.barNumber)} ${b.isOffcut ? '♻ (پرتی انبار)' : ''} — ${esc(b.stockName)}</span>
          <span class="mono">${b.stockLengthMm} mm | Used: ${b.usedLengthMm} mm | Remnant: ${b.remnantMm} mm (${b.efficiency}%)</span>
        </div>
        <div class="bar-track">
          ${b.cuts
            .map(
              (c) =>
                `<div class="bar-seg" style="width:${(c.lengthMm / b.stockLengthMm) * 100}%">${esc(c.name)} (${c.lengthMm})</div>`,
            )
            .join('')}
          ${
            b.remnantMm > 0
              ? `<div class="bar-rem">${b.remnantMm} mm ${b.isReusableRemnant ? '♻' : ''}</div>`
              : ''
          }
        </div>
        <div style="font-size:11px; color:#334155;">${b.cuttingSteps.map((s) => esc(s)).join(' ← ')}</div>
      </div>`,
      )
      .join('')}`,
    )
    .join('')}
</body>
</html>`;
}

/**
 * باز کردن پنجره چاپ / ذخیره PDF (با fallback دانلود HTML اگر pop-up بلاک شد)
 */
export function openPrintableCuttingReport(htmlContent: string, fallbackFilename = 'kardo-cutting-plan.html'): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'noopener,noreferrer');
  if (win) {
    win.document.open();
    win.document.write(htmlContent);
    win.document.close();
    return true;
  }

  // Fallback دانلود HTML قابل چاپ
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fallbackFilename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return false;
}
