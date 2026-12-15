/**
 * مولد نقشهٔ کارگاهی (Shop Drawing Generator)
 *
 * خروجی: دادهٔ کامل برای یک برگهٔ A4 قابل چاپ شامل
 *   ۱. نمای روبه‌روی یونیت (Elevation) با اندازه‌گذاری و جای دستگیره/لولا
 *   ۲. جدول لیست برش (Cut List) به تفکیک نقش
 *   ۳. فهرست یراق‌آلات
 *   ۴. توالی ایستگاه‌های تولید
 *   ۵. یادداشت‌های فنی
 *
 * همهٔ اعداد میلی‌متر (mm).
 */

import QRCode from 'qrcode';

/**
 * محاسبهٔ چیدمان نمای روبه‌روی یونیت
 * همان ریاضیات buildFronts در unitTemplateEngine — بدون وابستگی به آن
 */
export function computeElevation(config = {}) {
  const W = Math.max(100, config.width || 800);
  const H = Math.max(200, config.height || 850);
  const D = Math.max(100, config.depth || 560);
  const t = config.thickness || 18;
  const plinth = config.category !== 'wall' ? (config.plinthHeight ?? 100) : 0;
  const carcassH = H - plinth;
  const frontType = config.frontType || 'door_double';
  const drawerCount = Math.max(1, config.drawerCount || 3);
  const gap = 2;

  const fronts = [];
  const zoneH = carcassH - gap * 2;
  const zoneW = W - t * 2;

  const addFront = (w, h, label, role, hingeSide = 'left', extra = {}) => {
    fronts.push({ w: Math.round(w), h: Math.round(h), label, role, hingeSide, ...extra });
  };

  if (frontType === 'drawers') {
    const total = zoneH - gap * (drawerCount + 1);
    const weights = Array.from({ length: drawerCount }, (_, i) => 1 + (drawerCount - 1 - i) * 0.25);
    const sumW = weights.reduce((a, b) => a + b, 0);
    weights.forEach((wt, i) => {
      const h = (total * wt) / sumW;
      addFront(zoneW - gap * 2, h, `نمای کشو ${i + 1}`, 'drawer_front');
    });
  } else if (frontType === 'combo') {
    const drawerH = Math.round(zoneH * 0.24);
    const doorH = Math.max(200, zoneH - drawerH - gap * 3);
    addFront(zoneW - gap * 2, drawerH, 'نمای کشو بالایی', 'drawer_front');
    if (zoneW >= 650) {
      const dw = (zoneW - gap * 3) / 2;
      addFront(dw, doorH, 'درب چپ', 'door', 'left');
      addFront(dw, doorH, 'درب راست', 'door', 'right');
    } else {
      addFront(zoneW - gap * 2, doorH, 'درب', 'door', 'left');
    }
  } else if (frontType === 'sink') {
    const w = (zoneW - gap * 3) / 2;
    addFront(w, zoneH - gap * 2, 'درب چپ', 'door', 'left');
    addFront(w, zoneH - gap * 2, 'درب راست', 'door', 'right');
  } else if (frontType === 'door_single' || frontType === 'patrin' || frontType === 'basket') {
    addFront(zoneW - gap * 2, zoneH - gap * 2, 'درب', 'door', 'left');
  } else if (frontType === 'glass') {
    if (zoneW >= 650) {
      const w = (zoneW - gap * 3) / 2;
      addFront(w, zoneH - gap * 2, 'درب چپ', 'door', 'left', { isGlass: true });
      addFront(w, zoneH - gap * 2, 'درب راست', 'door', 'right', { isGlass: true });
    } else {
      addFront(zoneW - gap * 2, zoneH - gap * 2, 'درب شیشه‌خور', 'door', 'left', { isGlass: true });
    }
  } else if (frontType === 'lift') {
    const halfH = (zoneH - gap * 3) / 2;
    addFront(zoneW - gap * 2, halfH, 'درب بالایی', 'door', 'left');
    addFront(zoneW - gap * 2, halfH, 'درب پایینی', 'door', 'left');
  } else {
    if (zoneW >= 650) {
      const w = (zoneW - gap * 3) / 2;
      addFront(w, zoneH - gap * 2, 'درب چپ', 'door', 'left');
      addFront(w, zoneH - gap * 2, 'درب راست', 'door', 'right');
    } else {
      addFront(zoneW - gap * 2, zoneH - gap * 2, 'درب', 'door', 'left');
    }
  }

  // محاسبهٔ مختصات از بالا به پایین
  let cursorY = plinth + gap;
  const positioned = fronts.map((f) => {
    const y = cursorY;
    cursorY += f.h + gap;
    return {
      ...f,
      x: (W - f.w) / 2,
      y,
      yBottom: y + f.h,
    };
  });

  return {
    widthMm: W,
    heightMm: H,
    depthMm: D,
    thicknessMm: t,
    plinthHeightMm: plinth,
    frontType,
    fronts: positioned,
    hingeHoles: positioned
      .filter((f) => f.role === 'door')
      .flatMap((f) => {
        const count = f.h > 900 ? 3 : f.h > 1600 ? 4 : 2;
        const holeSpacing = f.h / (count + 1);
        return Array.from({ length: count }, (_, i) => ({
          x: f.hingeSide === 'left' ? f.x + 22 : f.x + f.w - 22,
          y: f.y + holeSpacing * (i + 1),
          r: 17.5,
          doorLabel: f.label,
        }));
      }),
    handlePositions: positioned.map((f) => ({
      x: f.hingeSide === 'left' ? f.x + f.w - 35 : f.x + 35,
      y: f.y + f.h / 2,
      w: 24,
      h: 6,
      label: f.label,
      role: f.role,
    })),
  };
}

/**
 * گروه‌بندی قطعات لیست برش به تفکیک نقش
 */
const ROLE_LABELS = {
  carcass: 'بدنه و ساختار',
  door: 'درب و نما',
  drawer_front: 'پیشانی کشو',
  drawer_box: 'باکس کشو',
  shelf: 'طبقه',
  back_panel: 'پشت‌بند',
  countertop: 'صفحه',
  filler: 'فیلر',
  wood_blocking: 'چوب مهار',
  glass: 'شیشه',
};

export function buildCutListGroups(parts = []) {
  const groups = new Map();
  parts.forEach((part) => {
    const role = part.role || 'carcass';
    if (!groups.has(role)) {
      groups.set(role, {
        role,
        label: ROLE_LABELS[role] || role,
        parts: [],
      });
    }
    groups.get(role).parts.push(part);
  });
  return [...groups.values()];
}

/**
 * خلاصهٔ یراق برای جدول
 */
export function buildHardwareSummary(hardwareList = []) {
  return hardwareList.map((h) => ({
    ...h,
    totalQty: h.qty,
    label: h.label || h.id,
  }));
}

/**
 * تولید QR data URL برای پیگیری
 */
export async function generateTrackingQr(unitId, orderCode = '') {
  try {
    const payload = JSON.stringify({
      type: 'shop_drawing',
      unit: unitId,
      order: orderCode,
      ts: Date.now(),
    });
    return await QRCode.toDataURL(payload, {
      width: 120,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  } catch {
    return '';
  }
}

/**
 * چاپ نقشهٔ کارگاهی — باز کردن پنجرهٔ چاپ با HTML استایل‌دار A4
 */
export function printShopDrawingHtml({
  title = 'نقشهٔ کارگاهی',
  orderCode = '',
  unitTitle = '',
  config = {},
  elevation = null,
  cutListGroups = [],
  hardwareSummary = [],
  productionSummary = [],
  notes = [],
  qrDataUrl = '',
}) {
  const dim = (n) => Math.round(Number(n) || 0).toLocaleString('fa-IR');

  // SVG نمای روبه‌رو
  const W = elevation?.widthMm || 800;
  const H = elevation?.heightMm || 850;
  const svgPad = 60;
  const svgW = W + svgPad * 2;
  const svgH = H + svgPad * 2;

  const frontsSvg = (elevation?.fronts || [])
    .map((f) => {
      const fill = f.role === 'drawer_front' ? '#e2e8f0' : f.isGlass ? 'rgba(56,189,248,0.12)' : '#f1f5f9';
      const stroke = '#475569';
      return `
        <rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" fill="${fill}" stroke="${stroke}" strokeWidth="1.5" rx="2" />
        <text x="${f.x + f.w / 2}" y="${f.y + f.h / 2 + 4}" textAnchor="middle" fontSize="${Math.min(11, f.w / 8)}" fill="#334155" fontWeight="600">${f.label}</text>
        <text x="${f.x + f.w / 2}" y="${f.y + f.h / 2 + 16}" textAnchor="middle" fontSize="${Math.min(9, f.w / 10)}" fill="#94a3b8" fontFamily="monospace">${dim(f.w)}×${dim(f.h)}</text>
      `;
    })
    .join('');

  const hingeSvg = (elevation?.hingeHoles || [])
    .map((h) => `<circle cx="${h.x}" cy="${h.y}" r="${h.r}" fill="none" stroke="#3b82f6" strokeWidth="1.5" strokeDasharray="4 2" />`)
    .join('');

  const handleSvg = (elevation?.handlePositions || [])
    .map((h) => `<rect x="${h.x - h.w / 2}" y="${h.y - h.h / 2}" width="${h.w}" height="${h.h}" rx="3" fill="#334155" />`)
    .join('');

  const dimLines = `
    <line x1="0" y1="${-30}" x2="${W}" y2="${-30}" stroke="#94a3b8" strokeWidth="1" marker-start="url(#arrow)" marker-end="url(#arrow)" />
    <text x="${W / 2}" y="${-38}" textAnchor="middle" fontSize="12" fill="#334155" fontWeight="700">${dim(W)} mm</text>
    <line x1="${-30}" y1="0" x2="${-30}" y2="${H}" stroke="#94a3b8" strokeWidth="1" marker-start="url(#arrow)" marker-end="url(#arrow)" />
    <text x="${-38}" y="${H / 2}" textAnchor="middle" fontSize="12" fill="#334155" fontWeight="700" transform="rotate(-90 ${-38} ${H / 2})">${dim(H)} mm</text>
  `;

  const plinthRect =
    elevation?.plinthHeightMm > 0
      ? `<rect x="0" y="${H - elevation.plinthHeightMm}" width="${W}" height="${elevation.plinthHeightMm}" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />`
      : '';

  const svg = `
    <svg viewBox="${-svgPad} ${-svgPad} ${svgW} ${svgH}" style="width:100%;max-height:340px;">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
        </marker>
      </defs>
      ${dimLines}
      <rect x="0" y="0" width="${W}" height="${H}" fill="#fff" stroke="#334155" strokeWidth="2" rx="3" />
      ${plinthRect}
      ${frontsSvg}
      ${hingeSvg}
      ${handleSvg}
    </svg>
  `;

  // جدول لیست برش
  const cutListHtml = cutListGroups
    .map(
      (group) => `
      <tr><td colspan="7" style="background:#f1f5f9;font-weight:800;font-size:9px;padding:4px 6px;">${group.label}</td></tr>
      ${group.parts.map((p) => `
        <tr>
          <td style="font-size:9px;padding:3px 6px;">${p.name}</td>
          <td style="font-size:9px;padding:3px 6px;text-align:center;font-family:monospace;">${dim(p.length)}</td>
          <td style="font-size:9px;padding:3px 6px;text-align:center;font-family:monospace;">${dim(p.width)}</td>
          <td style="font-size:9px;padding:3px 6px;text-align:center;font-family:monospace;">${dim(p.thickness)}</td>
          <td style="font-size:9px;padding:3px 6px;text-align:center;font-weight:700;">${to_fa(p.count)}</td>
          <td style="font-size:9px;padding:3px 6px;">${p.material || p.materialId || '—'}</td>
          <td style="font-size:9px;padding:3px 6px;">${p.edges?.L1 || p.edges?.L2 || '—'}</td>
        </tr>
      `).join('')}
    `,
    )
    .join('');

  // جدول یراق
  const hwHtml = hardwareSummary
    .map(
      (h) => `
      <tr>
        <td style="font-size:9px;padding:3px 6px;">${h.label}</td>
        <td style="font-size:9px;padding:3px 6px;text-align:center;font-weight:700;">${to_fa(h.qty)}</td>
        <td style="font-size:9px;padding:3px 6px;text-align:center;">${h.unit || 'عدد'}</td>
      </tr>
    `,
    )
    .join('');

  // توالی ایستگاه‌ها
  const prodHtml = productionSummary
    .map(
      (st) => `
      <span style="display:inline-block;padding:2px 8px;border-radius:4px;background:#e2e8f0;font-size:9px;font-weight:700;margin:1px;">
        ${st.title} (${to_fa(st.partsCount)} قطعه)
      </span>
    `,
    )
    .join(' ');

  // یادداشت‌ها
  const notesHtml = notes.length
    ? `<ul style="margin:4px 0;padding-right:16px;font-size:9px;color:#475569;">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>`
    : '';

  return `<!DOCTYPE html>
<html dir="rtl" lang="fa">
<head><meta charset="utf-8" /><title>${title} — ${unitTitle}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Vazirmatn, Tahoma, sans-serif; color: #0f172a; font-size: 10px; margin: 0; padding: 0; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 10px; }
  .head h1 { font-size: 14px; margin: 0; }
  .head .meta { font-size: 9px; color: #64748b; }
  .head .qr { text-align: center; }
  .head .qr img { width: 22mm; height: 22mm; }
  .section-title { font-size: 10.5px; font-weight: 800; color: #1e293b; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin: 10px 0 4px; }
  .elev-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; background: #fff; }
  .elev-box svg { display: block; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; }
  th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 3px 6px; text-align: right; font-size: 8.5px; font-weight: 800; }
  td { border: 1px solid #e2e8f0; padding: 3px 6px; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .badge-row { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 4px; }
  .no-print { display: none; }
  @media print { .no-print { display: none !important; } }
</style></head><body>
  <div class="head">
    <div>
      <h1>${title} — ${unitTitle}</h1>
      <div class="meta">
        سفارش: ${orderCode || '—'} · ابعاد: ${dim(config.width)}×${dim(config.height)}×${dim(config.depth)} mm · متریال: ${config.carcassMaterialId || '—'}
      </div>
    </div>
    <div class="qr">
      ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR" />` : ''}
      <div style="font-size:7px;color:#94a3b8;">کد پیگیری</div>
    </div>
  </div>

  <div class="section-title">نمای روبه‌روی یونیت</div>
  <div class="elev-box">${svg}</div>

  <div class="section-title">لیست برش (Cut List)</div>
  <table>
    <tr><th>نام قطعه</th><th>طول</th><th>عرض</th><th>ضخامت</th><th>تعداد</th><th>متریال</th><th>نوار لبه</th></tr>
    ${cutListHtml}
  </table>

  <div class="two-col" style="margin-top:10px;">
    <div>
      <div class="section-title">یراق‌آلات</div>
      <table>
        <tr><th>یراق</th><th>تعداد</th><th>واحد</th></tr>
        ${hwHtml}
      </table>
    </div>
    <div>
      <div class="section-title">توالی تولید</div>
      <div class="badge-row">${prodHtml}</div>
      ${notesHtml}
    </div>
  </div>

  <div style="margin-top:12px;border-top:1px solid #e2e8f0;padding-top:4px;font-size:7.5px;color:#94a3b8;text-align:center;">
    کاردو AI — نقشهٔ کارگاهی تولیدشده خودکار · ${new Date().toLocaleDateString('fa-IR')}
  </div>

  <script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
</body></html>`;
}

/** تابع کمکی اعداد فارسی (همان سبک بقیهٔ اپ) */
function to_fa(n) {
  return Number(n || 0).toLocaleString('fa-IR');
}
