import { generateDefaultWorkflow } from './workflowGenerator.js';
import { extractGuillotineCutSequence } from './cutSequence.js';

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function summarizePartRoute(part, getWorkflow) {
  const wf = typeof getWorkflow === 'function' ? getWorkflow(part) : generateDefaultWorkflow(part);
  if (!Array.isArray(wf) || wf.length === 0) return 'برش ← مونتاژ';
  const labels = wf
    .filter((s) => s && s.active !== false)
    .map((s) => s.code || s.label || s.title || s.id)
    .filter(Boolean);
  return labels.length ? labels.join(' ← ') : 'برش ← مونتاژ';
}

/**
 * استخراج ساختار داده‌ای گزارش جامع کارگاهی (مشابه استاندارد SmartCUT + مراحل تولید و انبار پرتی)
 */
export function buildSmartCutReportData(multiResult, options = {}) {
  const {
    jobName = 'گزارش برش و تولید کارگاه کاردو AI',
    orderList = [],
    pricing = null,
    getWorkflow = null,
  } = options;

  const groups = multiResult?.groups || [];
  const rawPages = [];

  groups.forEach((group) => {
    (group.sheets || []).forEach((sheet, idxInGroup) => {
      const sheetArea = Math.max(1, sheet.width * sheet.height);
      const kerf = sheet.kerf ?? 4;
      const trim = sheet.trim ?? 10;

      // تجمیع ردیف‌های یکسان قطعه در همین ورق دقیقاً شبیه جدول SmartCUT
      const groupedMap = new Map();
      (sheet.parts || []).forEach((p, pIdx) => {
        const w = Math.round(p.originalWidth || p.width || 0);
        const h = Math.round(p.originalHeight || p.height || 0);
        const key = `${p.name}|${w}x${h}|${p.isCnc ? 1 : 0}|${p.miter || ''}`;
        const prev = groupedMap.get(key);
        const routeStr = summarizePartRoute(p, getWorkflow);
        if (prev) {
          prev.qty += 1;
          prev.indices.push(pIdx + 1);
          prev.surfaceM2 = Number(((w * h * prev.qty) / 1_000_000).toFixed(4));
        } else {
          groupedMap.set(key, {
            no: groupedMap.size + 1,
            name: p.name || `قطعه ${pIdx + 1}`,
            lengthMm: w,
            widthMm: h,
            qty: 1,
            indices: [pIdx + 1],
            surfaceM2: Number(((w * h) / 1_000_000).toFixed(4)),
            pipeline: routeStr,
          });
        }
      });

      const usableOffcuts = (sheet.offcuts || [])
        .filter((r) => Boolean(r.code))
        .map((r) => ({
          code: r.code,
          lengthMm: Math.round(r.width),
          widthMm: Math.round(r.height),
          surfaceM2: Number(((r.width * r.height) / 1_000_000).toFixed(4)),
        }));

      const usedArea = (sheet.parts || []).reduce((s, p) => s + p.width * p.height, 0);
      const usableOffcutArea = (sheet.offcuts || [])
        .filter((r) => Boolean(r.code))
        .reduce((s, r) => s + r.width * r.height, 0);
      const scrapArea = Math.max(0, sheetArea - usedArea - usableOffcutArea);

      rawPages.push({
        groupMaterialId: group.materialId,
        materialLabel: group.label || group.materialId,
        sheetLabel: sheet.isOffcut ? `تیکه انبار (${sheet.sheetNumber})` : `ورق ${sheet.sheetNumber}`,
        isOffcut: Boolean(sheet.isOffcut),
        panelIndexInGroup: idxInGroup + 1,
        panelsRequiredInGroup: group.sheets.length,
        sheet,
        kerf,
        trim,
        usagePct: Number(sheet.efficiency ?? ((usedArea / sheetArea) * 100).toFixed(2)),
        offcutPct: Number(sheet.usableOffcutPercent ?? ((usableOffcutArea / sheetArea) * 100).toFixed(2)),
        sawPct: Number(sheet.sawLossPercent ?? 0),
        scrapPct: Number(sheet.scrapPercent ?? ((scrapArea / sheetArea) * 100).toFixed(2)),
        totalSheetM2: Number((sheetArea / 1_000_000).toFixed(4)),
        scrapM2: Number((scrapArea / 1_000_000).toFixed(4)),
        partRows: [...groupedMap.values()],
        offcutRows: usableOffcuts,
        cutSequence: extractGuillotineCutSequence(sheet),
      });
    });
  });

  // جمع‌آوری چک‌لیست ایستگاه‌های تولید کل پروژه
  const stationStats = new Map();
  groups.forEach((g) => {
    (g.sheets || []).forEach((sh) => {
      (sh.parts || []).forEach((p) => {
        const wf = typeof getWorkflow === 'function' ? getWorkflow(p) : generateDefaultWorkflow(p);
        (wf || [])
          .filter((st) => st && st.active !== false)
          .forEach((st) => {
            const stLabel = st.title || st.label || st.code || st.id;
            const prev = stationStats.get(st.id) || { id: st.id, label: stLabel, partsCount: 0, sampleNotes: new Set() };
            prev.partsCount += 1;
            const note = st.description || st.note;
            if (note) prev.sampleNotes.add(note);
            stationStats.set(st.id, prev);
          });
      });
    });
  });

  const pages = rawPages.map((p, i) => ({
    ...p,
    pageNumber: i + 1,
    totalPages: rawPages.length + 1,
  }));

  return {
    jobName,
    createdAt: new Date().toLocaleDateString('fa-IR'),
    createdTime: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
    grandTotalNewSheets: multiResult?.grandTotalSheets || 0,
    grandTotalOffcutsUsed: multiResult?.grandTotalOffcutsUsed || 0,
    grandTotalNewOffcutsGenerated: multiResult?.grandTotalNewOffcuts || 0,
    grandTotalParts: multiResult?.grandTotalParts || 0,
    pages,
    stationChecklist: [...stationStats.values()].map((s) => ({
      ...s,
      notesList: [...s.sampleNotes].slice(0, 4),
    })),
    orderCount: (orderList || []).length,
    pricing,
  };
}

/**
 * رندر نقشه SVG وکتور با کنتراست بالا مناسب چاپ کاغذ سفید A4 (سبک SmartCUT)
 */
export function renderSheetPrintSvg(sheet, { showCutSequence = true } = {}) {
  if (!sheet || !sheet.width || !sheet.height) return '';
  const W = sheet.width;
  const H = sheet.height;
  const sw = Math.max(2, Math.round(Math.max(W, H) / 700));
  const fsMain = Math.max(22, Math.round(Math.min(W, H) / 36));

  const partsSvg = (sheet.parts || [])
    .map((p, idx) => {
      const pw = p.width;
      const ph = p.height;
      const cx = p.x + pw / 2;
      const cy = p.y + ph / 2;
      const minDim = Math.min(pw, ph);
      const rawTitle = `#${idx + 1} ${(p.name || 'قطعه').replace(/\s*\([^)]*\)\s*/g, ' ').trim()}${p.rotated ? ' ↻' : ''}`;
      const dimText = `${Math.round(pw)}×${Math.round(ph)}`;
      const maxChars = Math.max(4, Math.floor((pw * 0.85) / 14));
      const trimmedTitle = rawTitle.length > maxChars ? `${rawTitle.slice(0, maxChars - 1)}…` : rawTitle;
      const widthFittedFs = Math.floor((pw * 0.86) / Math.max(4, trimmedTitle.length * 0.62));
      const heightFittedFs = Math.floor(ph * 0.28);
      const localFs = Math.max(14, Math.min(fsMain, widthFittedFs, heightFittedFs));
      const dimFs = Math.max(12, Math.min(Math.round(localFs * 0.88), Math.floor((pw * 0.86) / (dimText.length * 0.62))));
      const showDims = minDim >= 75 && pw >= 110;
      const showFullName = pw >= 165 && ph >= 80;

      return `<g>
        <rect x="${p.x}" y="${p.y}" width="${pw}" height="${ph}" fill="#ffffff" stroke="#111827" stroke-width="${sw}" />
        ${
          showDims
            ? `<text x="${cx}" y="${cy - (showFullName ? localFs * 0.52 : 0)}" text-anchor="middle" dominant-baseline="middle" font-size="${localFs}" font-weight="700" fill="#0f172a" font-family="Tahoma, Arial, sans-serif">${escHtml(showFullName ? trimmedTitle : `#${idx + 1}`)}</text>
               <text x="${cx}" y="${cy + localFs * 0.68}" text-anchor="middle" dominant-baseline="middle" font-size="${dimFs}" font-weight="600" fill="#334155" font-family="monospace">${escHtml(dimText)}</text>`
            : `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" font-size="${Math.max(12, Math.min(localFs, Math.round(minDim * 0.45)))}" font-weight="700" fill="#0f172a">#${idx + 1}</text>`
        }
      </g>`;
    })
    .join('');

  const offcutsSvg = (sheet.offcuts || [])
    .map((r) => {
      const isR = Boolean(r.code);
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      const rFs = Math.max(20, Math.min(fsMain * 1.15, Math.round(Math.min(r.width, r.height) / 4)));
      return `<g>
        <rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="${isR ? '#fefce8' : '#f1f5f9'}" stroke="${isR ? '#92400e' : '#94a3b8'}" stroke-width="${sw}" stroke-dasharray="${isR ? `${sw * 4} ${sw * 2}` : `${sw * 2} ${sw * 2}`}" />
        ${
          isR
            ? `<text x="${cx}" y="${cy - rFs * 0.45}" text-anchor="middle" dominant-baseline="middle" font-size="${Math.round(rFs * 1.15)}" font-weight="800" fill="#78350f" font-family="monospace">${escHtml(r.code)}</text>
               <text x="${cx}" y="${cy + rFs * 0.7}" text-anchor="middle" dominant-baseline="middle" font-size="${Math.round(rFs * 0.85)}" font-weight="600" fill="#78350f" font-family="monospace">${Math.round(r.width)}×${Math.round(r.height)} mm</text>`
            : ''
        }
      </g>`;
    })
    .join('');

  const trimSvg =
    sheet.trim > 0
      ? `<rect x="${sheet.trim}" y="${sheet.trim}" width="${sheet.usableWidth}" height="${sheet.usableHeight}" fill="none" stroke="#94a3b8" stroke-width="${Math.max(1, sw * 0.6)}" stroke-dasharray="${sw * 3} ${sw * 3}" />`
      : '';

  const cutsList = showCutSequence ? extractGuillotineCutSequence(sheet) : [];
  const cutsSvg = cutsList
    .map((c) => {
      const mx = (c.x1 + c.x2) / 2;
      const my = (c.y1 + c.y2) / 2;
      const badgeR = Math.max(20, Math.round(Math.min(W, H) / 48));
      return `<g>
        <line x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}" stroke="#dc2626" stroke-width="${Math.max(2, sw * 0.9)}" stroke-dasharray="${sw * 5} ${sw * 3}" />
        <circle cx="${mx}" cy="${my}" r="${badgeR}" fill="#dc2626" stroke="#ffffff" stroke-width="${Math.max(1.5, sw * 0.6)}" />
        <text x="${mx}" y="${my}" text-anchor="middle" dominant-baseline="middle" font-size="${Math.round(badgeR * 1.15)}" font-weight="800" fill="#ffffff" font-family="monospace">${c.step}</text>
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:330px;display:block;border:1.5px solid #0f172a;background:#f8fafc;">
    <rect x="0" y="0" width="${W}" height="${H}" fill="#f8fafc" />
    ${trimSvg}
    ${offcutsSvg}
    ${partsSvg}
    ${cutsSvg}
  </svg>`;
}

/**
 * تولید سند HTML کامل A4 آماده چاپ و خروجی PDF (با صفحات مجزای هر ورق + جدول R1..Rk + مراحل تولید)
 */
export function buildWorkshopPrintHtml(reportData, options = {}) {
  const {
    includeSheets = true,
    includePipeline = true,
    includeFinancial = false,
    includeCutSequence = true,
  } = options;

  const sheetPagesHtml = includeSheets
    ? (reportData.pages || [])
        .map(
          (pg) => `
      <section class="print-page">
        <header class="doc-head">
          <div>
            <strong>${escHtml(reportData.jobName)}</strong>
            <span class="muted"> • ${escHtml(reportData.createdAt)} (${escHtml(reportData.createdTime)})</span>
          </div>
          <div class="ltr-num">Page ${pg.pageNumber} / ${pg.totalPages}</div>
        </header>

        <div class="sheet-meta">
          <div class="sheet-title">
            ${pg.pageNumber}). <span class="ltr-num">${pg.sheet.width} mm × ${pg.sheet.height} mm</span> — ${escHtml(pg.materialLabel)}
            ${pg.isOffcut ? '<span class="badge-warn">[مصرف از تیکه انبار]</span>' : ''}
          </div>
          <div class="sheet-stats">
            ورق در گروه: <strong>${pg.panelIndexInGroup}/${pg.panelsRequiredInGroup}</strong> |
            تیغ اره: <strong>${pg.kerf} mm</strong> (ضایعات اره: ${pg.sawPct}%) |
            راندمان مصرف: <strong>${pg.usagePct}%</strong> |
            تیکه مفید (Offcut): <strong>${pg.offcutPct}%</strong> |
            پرت واقعی (Scrap): <strong>${pg.scrapPct}%</strong>
          </div>
        </div>

        <div class="svg-wrap">${renderSheetPrintSvg(pg.sheet, { showCutSequence: includeCutSequence })}</div>

        <table class="bom-table">
          <thead>
            <tr>
              <th style="width:36px">ردیف</th>
              <th>نام قطعه / کد</th>
              <th style="width:45px">تعداد</th>
              <th style="width:110px">طول × عرض (mm)</th>
              <th style="width:72px">مساحت (m²)</th>
              <th>مراحل تولید (Pipeline)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>—</td>
              <td><strong>${escHtml(pg.sheetLabel)} (${escHtml(pg.materialLabel)})</strong></td>
              <td>1</td>
              <td class="ltr-num">${pg.sheet.width} × ${pg.sheet.height}</td>
              <td class="ltr-num">${pg.totalSheetM2}</td>
              <td>ورق خام مصرفی</td>
            </tr>
            ${pg.partRows
              .map(
                (r) => `
              <tr>
                <td>${r.no}</td>
                <td style="text-align:right"><strong>${escHtml(r.name)}</strong> <span class="muted">(#${r.indices.join(',')})</span></td>
                <td>${r.qty}</td>
                <td class="ltr-num">${r.lengthMm} × ${r.widthMm}</td>
                <td class="ltr-num">${r.surfaceM2}</td>
                <td style="text-align:right;font-size:10px">${escHtml(r.pipeline)}</td>
              </tr>`
              )
              .join('')}
            ${pg.offcutRows
              .map(
                (r) => `
              <tr class="offcut-row">
                <td><strong>${escHtml(r.code)}</strong></td>
                <td style="text-align:right">تیکه مفید قابل‌ذخیره در انبار (${escHtml(r.code)})</td>
                <td>1</td>
                <td class="ltr-num">${r.lengthMm} × ${r.widthMm}</td>
                <td class="ltr-num">${r.surfaceM2}</td>
                <td>بازگشت به انبار Offcuts</td>
              </tr>`
              )
              .join('')}
            <tr class="scrap-row">
              <td>—</td>
              <td style="text-align:right">پرت خُرد و دوربُری (Scrap)</td>
              <td>—</td>
              <td>—</td>
              <td class="ltr-num">${pg.scrapM2}</td>
              <td>${pg.scrapPct}% از کل ورق</td>
            </tr>
          </tbody>
        </table>
        ${
          includeCutSequence && pg.cutSequence?.length
            ? `<div style="margin-top:6px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:5px;background:#fef2f2;font-size:10px;line-height:1.6;">
                 <strong style="color:#b91c1c">ترتیب برش‌های دورکن / پانل‌بر:</strong>
                 ${pg.cutSequence.map((c) => `<span>(${c.step}) ${escHtml(c.desc)}</span>`).join(' • ')}
               </div>`
            : ''
        }
      </section>`
        )
        .join('')
    : '';

  const pipelineHtml =
    includePipeline || includeFinancial
      ? `
      <section class="print-page-last">
        <header class="doc-head">
          <div>
            <strong>خلاصه تولید کارگاه، مراحل ایستگاه‌ها و انبار تیکه‌ها — ${escHtml(reportData.jobName)}</strong>
          </div>
          <div class="ltr-num">Page ${reportData.pages.length + 1} / ${reportData.pages.length + 1}</div>
        </header>

        <div class="kpi-grid">
          <div class="kpi-box"><span>ورق‌های نو مورد نیاز</span><strong>${reportData.grandTotalNewSheets} ورق</strong></div>
          <div class="kpi-box"><span>تیکه‌های مصرفی از انبار</span><strong>${reportData.grandTotalOffcutsUsed} تیکه</strong></div>
          <div class="kpi-box"><span>تیکه جدید R1..Rk حاصل برش</span><strong>${reportData.grandTotalNewOffcutsGenerated} تیکه</strong></div>
          <div class="kpi-box"><span>تعداد کل قطعات برش</span><strong>${reportData.grandTotalParts} قطعه</strong></div>
        </div>

        ${
          includePipeline
            ? `<h3 class="sec-h">برنامه گام‌به‌گام ایستگاه‌های تولید کارگاه</h3>
               <table class="bom-table">
                 <thead>
                   <tr>
                     <th style="width:45px">گام</th>
                     <th style="width:180px">ایستگاه تولید</th>
                     <th style="width:80px">تعداد عملیات</th>
                     <th>شرح عملیات استاندارد کارگاهی</th>
                     <th style="width:70px">تایید سرپرست</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${(reportData.stationChecklist || [])
                     .map(
                       (st, idx) => `
                     <tr>
                       <td>${idx + 1}</td>
                       <td style="text-align:right"><strong>${escHtml(st.label)}</strong></td>
                       <td>${st.partsCount} قطعه</td>
                       <td style="text-align:right">${escHtml(st.notesList.join(' • ') || 'مطابق نقشه برش و لیبل ۵×۵')}</td>
                       <td>☐</td>
                     </tr>`
                     )
                     .join('')}
                 </tbody>
               </table>`
            : ''
        }

        ${
          includeFinancial && reportData.pricing
            ? `<h3 class="sec-h" style="margin-top:18px">خلاصه مالی و بهای تمام‌شده سفارش</h3>
               <table class="bom-table">
                 <tbody>
                   <tr><td style="text-align:right">جمع ورق‌های مصرفی</td><td class="ltr-num"><strong>${Number(reportData.pricing.totalSheetMaterialsCost || 0).toLocaleString('fa-IR')} تومان</strong></td></tr>
                   <tr><td style="text-align:right">جمع اجرت خدمات کارگاهی (برش، PVC، CNC، رنگ)</td><td class="ltr-num"><strong>${Number(reportData.pricing.servicesBreakdown?.totalServicesCost || 0).toLocaleString('fa-IR')} تومان</strong></td></tr>
                   <tr><td style="text-align:right">جمع یراق‌آلات مصرفی</td><td class="ltr-num"><strong>${Number(reportData.pricing.hardwareBreakdown?.totalHardwareCost || 0).toLocaleString('fa-IR')} تومان</strong></td></tr>
                   <tr class="offcut-row"><td style="text-align:right"><strong>مبلغ کل قابل پرداخت مشتری</strong></td><td class="ltr-num"><strong>${Number(reportData.pricing.customerInvoice?.finalPayableTotal || 0).toLocaleString('fa-IR')} تومان</strong></td></tr>
                 </tbody>
               </table>`
            : ''
        }
      </section>`
      : '';

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(reportData.jobName)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 12px;
      background: #fff;
      color: #0f172a;
      font-family: 'Vazirmatn', Tahoma, Arial, sans-serif;
      font-size: 11px;
    }
    .print-page { page-break-after: always; padding-bottom: 12px; }
    .print-page-last { page-break-after: auto; }
    .doc-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 5px;
      margin-bottom: 8px;
      font-size: 11.5px;
    }
    .sheet-meta { margin-bottom: 8px; }
    .sheet-title { font-size: 13px; font-weight: 700; margin-bottom: 3px; }
    .sheet-stats { font-size: 10.5px; color: #334155; }
    .badge-warn { background: #fef3c7; border: 1px solid #d97706; padding: 1px 6px; border-radius: 4px; font-size: 10px; margin-right: 6px; }
    .svg-wrap { margin-bottom: 10px; }
    .bom-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    .bom-table th, .bom-table td { border: 1px solid #334155; padding: 4px 6px; text-align: center; }
    .bom-table th { background: #f1f5f9; font-weight: 700; }
    .offcut-row { background: #fefce8; }
    .scrap-row { background: #f8fafc; color: #475569; }
    .muted { color: #64748b; font-size: 10px; }
    .ltr-num { direction: ltr; unicode-bidi: embed; font-family: monospace; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 12px 0; }
    .kpi-box { border: 1px solid #0f172a; border-radius: 6px; padding: 8px; text-align: center; background: #f8fafc; }
    .kpi-box span { display: block; font-size: 10px; color: #475569; margin-bottom: 3px; }
    .kpi-box strong { font-size: 13px; }
    .sec-h { font-size: 12.5px; margin: 12px 0 6px; border-right: 3px solid #0f172a; padding-right: 6px; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  ${sheetPagesHtml}
  ${pipelineHtml}
</body>
</html>`;
}

/**
 * باز کردن پنجره چاپ / ذخیره PDF (با fallback خودکار iframe در صورت بلاک بودن پاپ‌آپ)
 */
export function openWorkshopPrintWindow(reportData, options = {}) {
  if (typeof window === 'undefined') return false;
  const html = buildWorkshopPrintHtml(reportData, options);

  const win = window.open('', '_blank', 'width=980,height=780');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
    }, 220);
    return true;
  }

  // Fallback مخفی درون صفحه اگر مرورگر popup را مسدود کرده باشد
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1500);
    }, 250);
    return true;
  }
  return false;
}
