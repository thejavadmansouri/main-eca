import QRCode from 'qrcode';
import { getNextStation } from './workflowGenerator.js';
import { printWorkshopLabelDirect, makeUuid } from '../io/kardoApi.js';

function triggerHiddenIframePrint(html, cleanupDelayMs = 1800) {
  if (typeof document === 'undefined') return;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.top = '-9999px';
  iframe.style.left = '-9999px';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();

  iframe.onload = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (err) {
      console.warn('Print trigger error:', err);
    }
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
    }, cleanupDelayMs);
  };
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanBandValue(v) {
  if (v === true) return 'PVC';
  if (v === false || v == null) return null;
  const s = String(v).trim();
  const lower = s.toLowerCase();
  if (
    !s ||
    s === '-' ||
    s === '—' ||
    s === '0' ||
    s === 'بدون نوار' ||
    s === 'ندارد' ||
    lower === 'none' ||
    lower === 'null' ||
    lower === 'false'
  ) {
    return null;
  }
  return s;
}

/**
 * نرمال‌سازی نوار ۴ ضلع کاردو (L1/L2/W1/W2) با پشتیبانی همزمان از:
 *   - آرایه [{ side: 'L'|'T'|'R'|'B'|'L1'|'L2'|'W1'|'W2', bandLabel }]
 *   - شیء { top, bottom, left, right } یا { L1, L2, W1, W2 }
 *   - فیلدهای مسطح edgeL1, edgeL2, edgeW1, edgeW2
 */
export function normalizeLabelEdges(part = {}) {
  const out = { L1: null, L2: null, W1: null, W2: null };
  if (!part || typeof part !== 'object') return out;

  const edges = part.edges;
  if (Array.isArray(edges)) {
    edges.forEach((e) => {
      const side = String(e?.side || '').trim().toUpperCase();
      const label = cleanBandValue(e?.bandLabel ?? e?.label ?? true);
      if (!label) return;
      if (side === 'L' || side === 'L1') out.L1 = label;
      else if (side === 'R' || side === 'L2') out.L2 = label;
      else if (side === 'T' || side === 'W1') out.W1 = label;
      else if (side === 'B' || side === 'W2') out.W2 = label;
    });
  } else if (edges && typeof edges === 'object') {
    out.L1 = cleanBandValue(edges.L1 ?? edges.left);
    out.L2 = cleanBandValue(edges.L2 ?? edges.right);
    out.W1 = cleanBandValue(edges.W1 ?? edges.top);
    out.W2 = cleanBandValue(edges.W2 ?? edges.bottom);
  }

  if (part.edgeL1 !== undefined) out.L1 = cleanBandValue(part.edgeL1) ?? out.L1;
  if (part.edgeL2 !== undefined) out.L2 = cleanBandValue(part.edgeL2) ?? out.L2;
  if (part.edgeW1 !== undefined) out.W1 = cleanBandValue(part.edgeW1) ?? out.W1;
  if (part.edgeW2 !== undefined) out.W2 = cleanBandValue(part.edgeW2) ?? out.W2;

  if (!out.L1 && !out.L2 && !out.W1 && !out.W2) {
    if (part.pvc2mm) {
      out.L1 = 'PVC 2mm';
      out.L2 = 'PVC 2mm';
      out.W1 = 'PVC 2mm';
      out.W2 = 'PVC 2mm';
    } else if (part.pvc1mm) {
      out.W1 = 'PVC 1mm';
    }
  }

  return out;
}

/**
 * استخراج کد خام بارکد قطعه برای QR (هرگز URL یا JSON نمی‌سازد)
 */
export function resolvePieceBarcodeForLabel(part = {}, partIndex = 1, orderCode = '') {
  const idx0 = Math.max(0, Math.floor(Number(partIndex) || 1) - 1);
  const explicitPiece = String(part?.pieceBarcode || '').trim();
  if (explicitPiece) return explicitPiece;

  const fromList = Array.isArray(part?.pieceBarcodes)
    ? String(part.pieceBarcodes[idx0] || '').trim()
    : '';
  if (fromList) return fromList;

  const direct = String(part?.pieceCode || part?.barcode || '').trim();
  if (direct) return direct;

  const idOrName = String(part?.id || part?.name || '').trim();
  if (idOrName) return idOrName;

  const prefix = String(orderCode || 'ORD').trim();
  return `${prefix}-${String(idx0 + 1).padStart(3, '0')}`;
}

export function resolveOffcutBarcodeForLabel(offcut = {}, index = 0) {
  const raw = String(offcut?.barcode || offcut?.code || offcut?.id || '').trim();
  if (raw) return raw;
  return `OFC-${index + 1}`;
}

export function isCncPart(part = {}) {
  if (!part) return false;
  if (part.isCnc) return true;
  if (Array.isArray(part.grooves) && part.grooves.length > 0) return true;
  if (Array.isArray(part.holes) && part.holes.length > 0) return true;
  if (Array.isArray(part.designSnapshot?.cncOps) && part.designSnapshot.cncOps.length > 0) return true;
  if (Array.isArray(part.designSnapshot?.geometry?.primitives)) {
    return part.designSnapshot.geometry.primitives.some((p) => p?.layer && p.layer !== 'OUTLINE');
  }
  return false;
}

function normalizeGrainSymbol(grain) {
  const g = String(grain || '').trim().toUpperCase();
  if (g === 'VERTICAL' || g === 'LENGTHWISE' || g === 'UP_DOWN' || g === 'طولی') return '↕';
  if (g === 'HORIZONTAL' || g === 'WIDTHWISE' || g === 'LEFT_RIGHT' || g === 'عرضی') return '↔';
  return '';
}

/**
 * تولید نقشه دوبعدی سیاه‌وسفید خالص (SVG) قطعه CNC مطابق CncPartDrawing.tsx
 */
export function buildCncPartSvg(part = {}, { boxWidthMm = 26, boxHeightMm = 32 } = {}) {
  const W = Math.max(1, Number(part.width ?? part.widthMm ?? part.designSnapshot?.geometry?.widthMm ?? 400));
  const H = Math.max(1, Number(part.length ?? part.height ?? part.lengthMm ?? part.designSnapshot?.geometry?.heightMm ?? 600));
  const vbW = Math.round(boxWidthMm * 10);
  const vbH = Math.round(boxHeightMm * 10);
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 34;

  const availW = Math.max(40, vbW - padLeft - padRight);
  const availH = Math.max(40, vbH - padTop - padBottom);
  const scale = Math.min(availW / W, availH / H);
  const drawW = W * scale;
  const drawH = H * scale;
  const ox = padLeft + (availW - drawW) / 2;
  const oy = padTop + (availH - drawH) / 2;

  const tx = (x) => (ox + x * scale).toFixed(1);
  const ty = (y) => (oy + y * scale).toFixed(1);

  const elements = [];

  // کانتور بیرونی قطعه
  elements.push(
    `<rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${drawW.toFixed(1)}" height="${drawH.toFixed(1)}" fill="#ffffff" stroke="#000000" stroke-width="3.5" />`,
  );

  // شیارها از part.grooves یا designSnapshot.geometry.primitives
  const grooves = Array.isArray(part.grooves) ? part.grooves : [];
  grooves.forEach((g) => {
    const path = Array.isArray(g?.path) ? g.path : [];
    if (path.length >= 2) {
      const pts = path.map((pt) => `${tx(Number(pt.x) || 0)},${ty(H - (Number(pt.y) || 0))}`).join(' ');
      elements.push(
        `<polyline points="${pts}" fill="none" stroke="#000000" stroke-width="2.8" />`,
      );
    }
  });

  // سوراخ‌ها از part.holes
  const holes = Array.isArray(part.holes) ? part.holes : [];
  holes.forEach((h) => {
    const cx = Number(tx(Number(h.x) || 0));
    const cy = Number(ty(H - (Number(h.y) || 0)));
    const r = Math.max(2.5, (Number(h.d ?? h.diameter ?? 35) / 2) * scale);
    const arm = r + 2.5;
    elements.push(
      `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="#000000" stroke-width="2.6" />` +
      `<line x1="${(cx - arm).toFixed(1)}" y1="${cy}" x2="${(cx + arm).toFixed(1)}" y2="${cy}" stroke="#000000" stroke-width="2" />` +
      `<line x1="${cx}" y1="${(cy - arm).toFixed(1)}" x2="${cx}" y2="${(cy + arm).toFixed(1)}" stroke="#000000" stroke-width="2" />`,
    );
  });

  // primitives از designSnapshot.geometry (در صورت وجود)
  const snapPrims = Array.isArray(part.designSnapshot?.geometry?.primitives)
    ? part.designSnapshot.geometry.primitives
    : [];
  snapPrims.forEach((p) => {
    if (!p || p.layer === 'OUTLINE') return;
    if (p.kind === 'line') {
      elements.push(
        `<line x1="${tx(p.x1)}" y1="${ty(p.y1)}" x2="${tx(p.x2)}" y2="${ty(p.y2)}" stroke="#000000" stroke-width="2.8" />`,
      );
    } else if (p.kind === 'rect') {
      elements.push(
        `<rect x="${tx(p.x)}" y="${ty(p.y)}" width="${(p.w * scale).toFixed(1)}" height="${(p.h * scale).toFixed(1)}" fill="none" stroke="#000000" stroke-width="2.6" />`,
      );
    } else if (p.kind === 'circle') {
      const cx = Number(tx(p.cx));
      const cy = Number(ty(p.cy));
      const r = Math.max(2.5, (p.r || 4) * scale);
      elements.push(
        `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="#000000" stroke-width="2.6" />`,
      );
    } else if (p.kind === 'polyline' && Array.isArray(p.points) && p.points.length >= 2) {
      const pts = p.points.map(([px, py]) => `${tx(px)},${ty(py)}`).join(' ');
      elements.push(
        p.closed
          ? `<polygon points="${pts}" fill="none" stroke="#000000" stroke-width="2.8" />`
          : `<polyline points="${pts}" fill="none" stroke="#000000" stroke-width="2.8" />`,
      );
    }
  });

  // خطوط اندازه عرض و ارتفاع
  const dimY = (oy + drawH + 13).toFixed(1);
  const dimX = (ox - 13).toFixed(1);
  elements.push(
    `<line x1="${ox.toFixed(1)}" y1="${dimY}" x2="${(ox + drawW).toFixed(1)}" y2="${dimY}" stroke="#000000" stroke-width="2.2" />`,
    `<text x="${(ox + drawW / 2).toFixed(1)}" y="${(oy + drawH + 30).toFixed(1)}" text-anchor="middle" font-size="18" font-weight="700" fill="#000000" font-family="monospace">${Math.round(W)}</text>`,
    `<line x1="${dimX}" y1="${oy.toFixed(1)}" x2="${dimX}" y2="${(oy + drawH).toFixed(1)}" stroke="#000000" stroke-width="2.2" />`,
    `<text x="${(ox - 19).toFixed(1)}" y="${(oy + drawH / 2).toFixed(1)}" text-anchor="middle" font-size="18" font-weight="700" fill="#000000" font-family="monospace" transform="rotate(-90 ${(ox - 19).toFixed(1)} ${(oy + drawH / 2).toFixed(1)})">${Math.round(H)}</text>`,
  );

  return `<svg viewBox="0 0 ${vbW} ${vbH}" xmlns="http://www.w3.org/2000/svg" role="img" data-testid="cnc-part-drawing" style="width:100%;height:100%;background:#ffffff;display:block;direction:ltr;"><rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#ffffff" />${elements.join('')}</svg>`;
}

async function generateBwQrDataUrl(payload, px = 140) {
  try {
    return await QRCode.toDataURL(String(payload || 'KARDO'), {
      width: px,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.error('Error generating QR code:', err);
    return '';
  }
}

function buildEdgeBadgesHtml(edges) {
  return ['L1', 'L2', 'W1', 'W2']
    .map((side) => {
      const banded = Boolean(edges[side]);
      return `<span data-edge-side="${side}" data-edge-banded="${banded ? 'true' : 'false'}" class="edge-chip ${banded ? 'edge-on' : 'edge-off'}">${side}</span>`;
    })
    .join('');
}

const STRICT_BW_LABEL_CSS = `
  @page { size: 50mm 50mm; margin: 0; }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    margin: 0;
    padding: 0;
    font-family: 'Vazirmatn', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Tahoma, sans-serif;
    background: #ffffff;
    color: #000000;
  }
  .label-page {
    width: 50mm;
    height: 50mm;
    padding: 1.4mm;
    border: 1px solid #000000;
    background: #ffffff;
    color: #000000;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
  }
  .label-page:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1mm;
    border-bottom: 1.5px solid #000000;
    padding-bottom: 0.6mm;
  }
  .piece-code {
    font-family: monospace;
    font-size: 9pt;
    font-weight: 900;
    color: #000000;
    direction: ltr;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .seq-badge {
    background: #000000;
    color: #ffffff;
    font-family: monospace;
    font-size: 6.5pt;
    font-weight: 900;
    padding: 0.4mm 1.2mm;
    white-space: nowrap;
  }
  .body-row {
    display: flex;
    align-items: stretch;
    justify-content: space-between;
    gap: 1mm;
    flex: 1;
    min-height: 0;
    padding: 0.6mm 0;
  }
  .info-col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
  }
  .part-title {
    font-size: 7.5pt;
    font-weight: 900;
    line-height: 1.15;
    color: #000000;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dims-line {
    font-family: monospace;
    font-size: 7pt;
    font-weight: 900;
    color: #000000;
    direction: ltr;
    display: flex;
    align-items: center;
    gap: 1mm;
    flex-wrap: wrap;
  }
  .grain-box {
    border: 1px solid #000000;
    padding: 0 0.6mm;
    font-size: 6.5pt;
    font-weight: 900;
    background: #ffffff;
    color: #000000;
  }
  .material-line {
    font-size: 6pt;
    font-weight: 700;
    color: #000000;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .edges-row {
    display: flex;
    gap: 0.5mm;
    direction: ltr;
    padding-top: 0.3mm;
  }
  .edge-chip {
    font-family: monospace;
    font-size: 5.5pt;
    font-weight: 900;
    padding: 0.2mm 0.7mm;
    border: 1px solid #000000;
    line-height: 1;
  }
  .edge-on {
    background: #000000;
    color: #ffffff;
  }
  .edge-off {
    background: #ffffff;
    color: #000000;
  }
  .qr-box {
    border: 1px solid #000000;
    background: #ffffff;
    padding: 0.3mm;
    align-self: center;
    flex-shrink: 0;
  }
  .qr-img-normal { width: 15mm; height: 15mm; display: block; }
  .qr-img-cnc { width: 12mm; height: 12mm; display: block; }
  .cnc-thumb {
    width: 24mm;
    height: 31mm;
    border: 1px solid #000000;
    background: #ffffff;
    overflow: hidden;
    flex-shrink: 0;
  }
  .footer {
    border-top: 1px solid #000000;
    padding-top: 0.4mm;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1mm;
    font-size: 5.8pt;
    font-weight: 700;
    color: #000000;
  }
  .route-chip {
    background: #000000;
    color: #ffffff;
    padding: 0.2mm 1mm;
    font-weight: 900;
    white-space: nowrap;
  }
  .order-meta {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 34mm;
  }
`;

async function renderSinglePartLabelPage({
  part,
  orderName = 'پروژه کارگاهی',
  orderCode = '',
  partIndex = 1,
  totalParts = 1,
  workflow = null,
}) {
  const nextStation = getNextStation(workflow ?? part?.workflow);
  const nextBadge = nextStation.badge;
  const pieceBarcode = resolvePieceBarcodeForLabel(part, partIndex, orderCode);
  const edges = normalizeLabelEdges(part);
  const cnc = isCncPart(part);
  const qrDataUrl = await generateBwQrDataUrl(pieceBarcode, cnc ? 110 : 140);

  const widthMm = Math.round(Number(part.width ?? part.widthMm ?? 0));
  const heightMm = Math.round(Number(part.length ?? part.height ?? part.lengthMm ?? 0));
  const thicknessMm = Math.round(Number(part.thickness ?? part.thicknessMm ?? 16));
  const grainSym = normalizeGrainSymbol(part.grainDirection ?? part.grain);
  const materialText =
    part.material && part.material !== 'solid'
      ? part.material
      : (part.materialType || part.carcassMaterial || 'MDF 16mm');
  const edgesHtml = buildEdgeBadgesHtml(edges);
  const footerText = [orderCode, orderName].filter(Boolean).join(' · ');

  const cncSvgHtml = cnc ? buildCncPartSvg(part, { boxWidthMm: 24, boxHeightMm: 31 }) : '';

  return `
    <div class="label-page" data-testid="piece-label-50" data-piece-code="${escapeHtml(pieceBarcode)}" data-qr-payload="${escapeHtml(pieceBarcode)}" data-is-cnc="${cnc ? 'true' : 'false'}">
      <div class="header">
        <div class="piece-code">${escapeHtml(pieceBarcode)}</div>
        <div class="seq-badge">${partIndex}/${totalParts}</div>
      </div>

      ${cnc
        ? `
          <div class="body-row">
            <div class="info-col" style="width:21mm;flex:0 0 21mm;">
              <div>
                <div class="part-title">${escapeHtml(part.name || 'قطعه CNC')}</div>
                <div class="dims-line">${heightMm}×${widthMm}×${thicknessMm}${grainSym ? `<span class="grain-box">${grainSym}</span>` : ''}</div>
                <div class="material-line">${escapeHtml(materialText)}</div>
                <div class="edges-row">${edgesHtml}</div>
              </div>
              <div class="qr-box" style="align-self:flex-start;">
                ${qrDataUrl ? `<img class="qr-img-cnc" src="${qrDataUrl}" alt="QR" />` : ''}
              </div>
            </div>
            <div class="cnc-thumb">${cncSvgHtml}</div>
          </div>
        `
        : `
          <div class="body-row">
            <div class="info-col">
              <div>
                <div class="part-title">${escapeHtml(part.name || 'قطعه')}</div>
                <div class="dims-line">${heightMm}×${widthMm}×${thicknessMm} mm${grainSym ? `<span class="grain-box">${grainSym}</span>` : ''}</div>
                <div class="material-line">${escapeHtml(materialText)}</div>
                ${part.edgeDeducted ? `<div class="material-line">نهایی: ${Math.round(Number(part.finishedWidth || widthMm))}×${Math.round(Number(part.finishedHeight || heightMm))}</div>` : ''}
              </div>
              <div class="edges-row">${edgesHtml}</div>
            </div>
            <div class="qr-box">
              ${qrDataUrl ? `<img class="qr-img-normal" src="${qrDataUrl}" alt="QR" />` : ''}
            </div>
          </div>
        `
      }

      <div class="footer">
        <span class="route-chip">${escapeHtml(nextBadge)}</span>
        <span class="order-meta">${escapeHtml(footerText)}</span>
      </div>
    </div>
  `;
}

export async function buildPartLabelHtml({
  part,
  orderName = 'پروژه کارگاهی',
  orderCode = '',
  partIndex = 1,
  totalParts = 1,
  workflow = null,
}) {
  const page = await renderSinglePartLabelPage({
    part,
    orderName,
    orderCode,
    partIndex,
    totalParts,
    workflow,
  });
  return `<!DOCTYPE html><html dir="rtl" lang="fa"><head><meta charset="utf-8" /><title>لیبل قطعه - ${escapeHtml(part?.name || '')}</title><style>${STRICT_BW_LABEL_CSS}</style></head><body>${page}</body></html>`;
}

export async function buildMultipleLabelsHtml({
  parts = [],
  orderName = 'پروژه کارگاهی',
  orderCode = '',
}) {
  if (!Array.isArray(parts) || parts.length === 0) return '';
  const pages = [];
  for (let i = 0; i < parts.length; i++) {
    pages.push(
      await renderSinglePartLabelPage({
        part: parts[i],
        orderName,
        orderCode,
        partIndex: i + 1,
        totalParts: parts.length,
        workflow: parts[i]?.workflow,
      }),
    );
  }
  return `<!DOCTYPE html><html dir="rtl" lang="fa"><head><meta charset="utf-8" /><title>چاپ گروهی لیبل‌های ۵×۵</title><style>${STRICT_BW_LABEL_CSS}</style></head><body>${pages.join('')}</body></html>`;
}

/**
 * چاپ برچسب ۵×۵ سانتی‌متر (۵۰×۵۰ mm) تک‌رنگ سیاه‌وسفید برای پرینترهای حرارتی کارگاهی
 */
export async function printPartLabel({
  part,
  orderName = 'پروژه کارگاهی',
  orderCode = '',
  partIndex = 1,
  totalParts = 1,
  workflow = null,
  directTspl = false,
  baseUrl,
  token,
}) {
  if (directTspl && part?.id) {
    const pieceBarcode = resolvePieceBarcodeForLabel(part, partIndex, orderCode);
    await printWorkshopLabelDirect(
      {
        kind: 'PART_PIECE',
        requestId: makeUuid(),
        qrOnly: true,
        partId: part.id,
        pieceIndex: partIndex,
        barcode: pieceBarcode,
        widthMm: 50,
        heightMm: 50,
        gapMm: 2,
      },
      baseUrl,
      token,
    );
    return true;
  }

  const html = await buildPartLabelHtml({
    part,
    orderName,
    orderCode,
    partIndex,
    totalParts,
    workflow,
  });
  triggerHiddenIframePrint(html, 1500);
  return true;
}

/**
 * چاپ تجمیعی تمام لیبل‌های یک شیت یا سفارش به‌صورت پیاپی در پرینتر لیبل‌زن ۵×۵
 */
export async function printMultipleLabels({ parts, orderName = 'پروژه کارگاهی', orderCode = '' }) {
  const html = await buildMultipleLabelsHtml({ parts, orderName, orderCode });
  if (!html) return false;
  triggerHiddenIframePrint(html, 2000);
  return true;
}

/**
 * تولید HTML لیبل ۵×۵ سیاه‌وسفید خالص برای پرتی‌های انبار (QR خام بارکد پرتی)
 */
export async function buildOffcutLabelsHtml(offcuts = [], { materialsCatalog = null } = {}) {
  if (!Array.isArray(offcuts) || offcuts.length === 0) return '';

  const pages = [];
  for (let i = 0; i < offcuts.length; i++) {
    const o = offcuts[i];
    const w = Math.round(Number(o.width ?? o.lengthMm ?? 0));
    const h = Math.round(Number(o.height ?? o.widthMm ?? 0));
    const thicknessMm = Math.round(Number(o.thicknessMm ?? materialsCatalog?.[o.materialId]?.thickness ?? 16));
    const grainSym = normalizeGrainSymbol(o.grainDirection);
    const barcode = resolveOffcutBarcodeForLabel(o, i);
    const matLabel =
      materialsCatalog?.[o.materialId]?.label ||
      o.materialLabel ||
      o.materialType ||
      o.materialId ||
      'MDF 16mm';
    const shelfText = o.shelfLocation || o.sourceLabel || 'انبار پرتی کاردو';
    const qrDataUrl = await generateBwQrDataUrl(barcode, 150);

    pages.push(`
      <div class="label-page" data-testid="offcut-label-50" data-offcut-code="${escapeHtml(barcode)}" data-qr-payload="${escapeHtml(barcode)}">
        <div class="header">
          <div class="piece-code">${escapeHtml(barcode)}</div>
          <div class="seq-badge">OFFCUT</div>
        </div>

        <div class="body-row">
          <div class="info-col">
            <div>
              <div class="part-title">${escapeHtml(matLabel)}</div>
              <div class="dims-line">${w}×${h}×${thicknessMm} mm${grainSym ? `<span class="grain-box">${grainSym}</span>` : ''}</div>
              <div class="material-line">برچسب ${i + 1}/${offcuts.length}</div>
            </div>
            <div class="material-line">قفسه: ${escapeHtml(shelfText)}</div>
          </div>
          <div class="qr-box">
            ${qrDataUrl ? `<img style="width:18mm;height:18mm;display:block;" src="${qrDataUrl}" alt="QR" />` : ''}
          </div>
        </div>

        <div class="footer">
          <span class="route-chip">پرتی مفید</span>
          <span class="order-meta">${escapeHtml(o.sourceOrderCode || '')}</span>
        </div>
      </div>
    `);
  }

  return `<!DOCTYPE html><html dir="rtl" lang="fa"><head><meta charset="utf-8" /><title>چاپ لیبل ۵×۵ تیکه‌های انبار</title><style>${STRICT_BW_LABEL_CSS}</style></head><body>${pages.join('')}</body></html>`;
}

export async function printOffcutLabels(offcuts = [], options = {}) {
  if (options?.directTspl && Array.isArray(offcuts) && offcuts.length > 0) {
    for (const off of offcuts) {
      await printWorkshopLabelDirect(
        {
          kind: 'OFFCUT',
          requestId: makeUuid(),
          qrOnly: true,
          ...(off.kardoId || off.id ? { offcutId: off.kardoId || off.id } : {}),
          barcode: resolveOffcutBarcodeForLabel(off),
          widthMm: 50,
          heightMm: 50,
          gapMm: 2,
        },
        options.baseUrl,
        options.token,
      );
    }
    return true;
  }

  const html = await buildOffcutLabelsHtml(offcuts, options);
  if (!html) return false;
  triggerHiddenIframePrint(html, 2000);
  return true;
}

/**
 * ارسال مستقیم لیبل ۵۰×۵۰ به پرینتر حرارتی کاردو از طریق TSPL API
 */
export async function printLabelDirectToKardo(dto = {}, opts = {}) {
  return printWorkshopLabelDirect(
    {
      kind: dto.kind || 'PART_PIECE',
      requestId: dto.requestId || makeUuid(),
      qrOnly: dto.qrOnly ?? true,
      widthMm: dto.widthMm ?? 50,
      heightMm: dto.heightMm ?? 50,
      gapMm: dto.gapMm ?? 2,
      ...dto,
    },
    opts.baseUrl,
    opts.token,
  );
}
