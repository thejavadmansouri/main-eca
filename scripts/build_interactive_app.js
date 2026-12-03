const fs = require('fs');
const path = require('path');

const svgSourcePath = 'C:/Users/K/Downloads/MDF-workshop-end-to-end-process (1).svg';
let svgContent = fs.readFileSync(svgSourcePath, 'utf8');

// Strip any c2pa or metadata from the SVG to keep it clean and fast
svgContent = svgContent.replace(/<metadata>[\s\S]*?<\/metadata>/g, '');

// Make sure svg has an id and proper attributes
svgContent = svgContent.replace(/<svg\s+/, '<svg id="process-svg" ');

// We will parse all stage boxes and wrap them with an interactive class & attributes
// The pattern: <g><rect .../><text class="nm"...>...</text>...</g> followed optionally by badge
const stageRegex = /(<g>([\s\S]*?)<\/g>)(?:\s*(<rect[^>]*fill=\"#111827\"[^>]*\/>\s*<text[^>]*class=\"bd\"[^>]*>([^<]+)<\/text>))?/g;

let stageIndex = 0;
const stagesData = [];

svgContent = svgContent.replace(stageRegex, (fullMatch, gTag, gInner, badgeRectAndText, badgeText) => {
  const titleMatch = gInner.match(/class=\"(?:nm|nmw)\"[^>]*>([^<]+)<\/text>/);
  const descMatches = [...gInner.matchAll(/class=\"(?:ln|lnw)\"[^>]*>([^<]+)<\/text>/g)].map(m => m[1]);
  const rectMatch = gInner.match(/<rect\s+x=\"(\d+)\"\s+y=\"(\d+)\"\s+width=\"(\d+)\"\s+height=\"(\d+)\"/);
  
  const id = badgeText ? 'stage-' + badgeText.trim() : 'stage-auto-' + (++stageIndex);
  const title = titleMatch ? titleMatch[1].trim() : (badgeText || 'مرحله ' + stageIndex);
  const desc = descMatches.join('\n');
  const x = rectMatch ? parseInt(rectMatch[1]) : 0;
  const y = rectMatch ? parseInt(rectMatch[2]) : 0;
  const w = rectMatch ? parseInt(rectMatch[3]) : 204;
  const h = rectMatch ? parseInt(rectMatch[4]) : 68;

  stagesData.push({
    id,
    badge: badgeText || '',
    title,
    desc,
    x,
    y,
    w,
    h
  });

  const badgePart = badgeRectAndText || '';
  
  return `<g class="interactive-stage" id="${id}" data-id="${id}" data-badge="${badgeText || ''}" data-title="${encodeURIComponent(title)}" data-desc="${encodeURIComponent(desc)}" data-x="${x}" data-y="${y}" data-w="${w}" data-h="${h}">
  ${gTag}
  ${badgePart}
  <rect class="stage-hitbox" x="${x - 4}" y="${y - 15}" width="${w + 8}" height="${h + 20}" rx="12" fill="transparent" stroke="transparent" stroke-width="3"/>
  <g class="stage-status-indicator" transform="translate(${x + w - 16}, ${y - 8})"></g>
</g>`;
});

// Add custom overlays group right before closing </svg>
const customOverlayGroup = `
  <!-- گروه اختصاصی مراحل و یادداشت‌های اضافه شده توسط کارفرما -->
  <g id="client-custom-nodes-group"></g>
  <g id="client-custom-lines-group"></g>
</svg>`;

svgContent = svgContent.replace('</svg>', customOverlayGroup);

console.log(`Processed ${stagesData.length} interactive stages.`);

// Now let's construct the complete self-contained HTML page
const htmlTemplate = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>نقشه جامع فرآیند کارگاه MDF و چوب — نسخه تعاملی و ثبت بازخورد کارفرما</title>
  <style>
    :root {
      --primary: #2563eb;
      --primary-hover: #1d4ed8;
      --success: #16a34a;
      --warning: #d97706;
      --danger: #dc2626;
      --dark: #0f172a;
      --surface: #ffffff;
      --bg: #f8fafc;
      --border: #e2e8f0;
      --text: #1e293b;
      --text-muted: #64748b;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: Vazirmatn, Tahoma, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    body {
      background-color: #0b0f19;
      color: var(--text);
      overflow: hidden;
      height: 100vh;
      display: flex;
      flex-direction: column;
      user-select: none;
    }

    /* Header Bar */
    header {
      background: #111827;
      color: #fff;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #1f2937;
      z-index: 50;
      box-shadow: 0 4px 12px rgba(0,0,0,0.25);
    }

    .header-brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-icon {
      width: 38px;
      height: 38px;
      background: linear-gradient(135deg, #3b82f6, #1d4ed8);
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 19px;
      color: #fff;
      box-shadow: 0 2px 8px rgba(59, 130, 246, 0.4);
    }

    .brand-title {
      font-size: 16px;
      font-weight: 800;
      letter-spacing: -0.3px;
    }

    .brand-subtitle {
      font-size: 12px;
      color: #94a3b8;
    }

    .header-stats {
      display: flex;
      align-items: center;
      gap: 12px;
      background: #1f2937;
      padding: 6px 14px;
      border-radius: 9999px;
      font-size: 12.5px;
      border: 1px solid #374151;
    }

    .stat-pill {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
    }

    .stat-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 700;
      border-radius: 8px;
      border: none;
      cursor: pointer;
      transition: all 0.15s ease;
      white-space: nowrap;
    }

    .btn-primary {
      background: #2563eb;
      color: #fff;
    }
    .btn-primary:hover {
      background: #1d4ed8;
      transform: translateY(-1px);
    }

    .btn-success {
      background: #059669;
      color: #fff;
    }
    .btn-success:hover {
      background: #047857;
      transform: translateY(-1px);
    }

    .btn-secondary {
      background: #374151;
      color: #e5e7eb;
    }
    .btn-secondary:hover {
      background: #4b5563;
      color: #fff;
    }

    .btn-outline {
      background: transparent;
      border: 1px solid #4b5563;
      color: #e5e7eb;
    }
    .btn-outline:hover {
      background: #1f2937;
      border-color: #9ca3af;
    }

    /* Sub-header instruction notification */
    .banner-tip {
      background: #1e3a8a;
      color: #dbeafe;
      padding: 6px 20px;
      font-size: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #2563eb;
      z-index: 40;
    }

    /* Main Workspace Canvas */
    #workspace-container {
      flex: 1;
      position: relative;
      background: #f1f5f9;
      overflow: hidden;
      cursor: grab;
    }

    #workspace-container.is-panning {
      cursor: grabbing;
    }

    #workspace-container.is-adding-node {
      cursor: crosshair;
    }

    #viewport {
      transform-origin: 0 0;
      position: absolute;
      will-change: transform;
      box-shadow: 0 20px 50px rgba(0,0,0,0.15);
      background: #ffffff;
    }

    /* SVG Styles & Interactivity */
    .interactive-stage {
      cursor: pointer;
      transition: transform 0.1s ease;
    }

    .interactive-stage:hover .stage-hitbox {
      stroke: #3b82f6;
      stroke-width: 3.5px;
      fill: rgba(59, 130, 246, 0.08);
      filter: drop-shadow(0 4px 10px rgba(59,130,246,0.3));
    }

    .interactive-stage.status-approved .stage-hitbox {
      stroke: #16a34a;
      stroke-width: 3px;
      fill: rgba(22, 163, 74, 0.08);
    }

    .interactive-stage.status-modified .stage-hitbox {
      stroke: #f59e0b;
      stroke-width: 3.5px;
      stroke-dasharray: 6 4;
      fill: rgba(245, 158, 11, 0.1);
    }

    .interactive-stage.status-removed .stage-hitbox {
      stroke: #dc2626;
      stroke-width: 3.5px;
      stroke-dasharray: 4 4;
      fill: rgba(220, 38, 38, 0.12);
      opacity: 0.65;
    }

    /* Floating Canvas Controls */
    .floating-toolbar {
      position: absolute;
      bottom: 24px;
      right: 24px;
      background: rgba(17, 24, 39, 0.92);
      backdrop-filter: blur(12px);
      padding: 6px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      gap: 6px;
      border: 1px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 10px 25px rgba(0,0,0,0.4);
      z-index: 40;
    }

    .tool-btn {
      width: 38px;
      height: 38px;
      border-radius: 8px;
      background: #1f2937;
      color: #fff;
      border: 1px solid #374151;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-size: 15px;
      font-weight: bold;
      transition: all 0.15s ease;
    }

    .tool-btn:hover {
      background: #374151;
      transform: scale(1.05);
    }

    .zoom-display {
      font-size: 12px;
      font-weight: 700;
      color: #94a3b8;
      padding: 0 8px;
      min-width: 52px;
      text-align: center;
    }

    /* Jump to Section Menu */
    .jump-menu {
      position: absolute;
      top: 18px;
      right: 20px;
      background: rgba(17, 24, 39, 0.92);
      backdrop-filter: blur(10px);
      padding: 6px 12px;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.15);
      display: flex;
      align-items: center;
      gap: 8px;
      z-index: 40;
      color: #e5e7eb;
      font-size: 13px;
      font-weight: 600;
    }

    .jump-select {
      background: #1f2937;
      color: #fff;
      border: 1px solid #4b5563;
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      outline: none;
    }

    /* Modal / Inspector Drawer */
    .drawer-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.6);
      backdrop-filter: blur(4px);
      z-index: 100;
      display: none;
      justify-content: flex-start;
      animation: fadeIn 0.15s ease-out;
    }

    .drawer-overlay.active {
      display: flex;
    }

    .drawer-content {
      width: 480px;
      max-width: 95vw;
      background: #ffffff;
      height: 100%;
      box-shadow: 10px 0 30px rgba(0,0,0,0.3);
      display: flex;
      flex-direction: column;
      animation: slideInRight 0.25s ease-out;
      user-select: text;
    }

    @keyframes slideInRight {
      from { transform: translateX(100%); }
      to { transform: translateX(0); }
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .drawer-header {
      padding: 20px;
      background: #0f172a;
      color: #ffffff;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      border-bottom: 1px solid #1e293b;
    }

    .drawer-badge {
      display: inline-block;
      background: #2563eb;
      color: #fff;
      padding: 3px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 800;
      margin-bottom: 6px;
    }

    .drawer-title {
      font-size: 18px;
      font-weight: 800;
    }

    .drawer-close {
      background: #1e293b;
      border: none;
      color: #94a3b8;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      cursor: pointer;
      font-size: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }
    .drawer-close:hover {
      background: #334155;
      color: #fff;
    }

    .drawer-body {
      padding: 20px;
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .field-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .field-label {
      font-size: 13px;
      font-weight: 700;
      color: #475569;
    }

    .info-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 12px 14px;
      border-radius: 8px;
      font-size: 13.5px;
      line-height: 1.6;
      color: #1e293b;
    }

    /* Status Selector Radio Cards */
    .status-cards-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }

    .status-card {
      border: 2px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 10px;
      transition: all 0.15s;
      background: #fff;
    }

    .status-card:hover {
      border-color: #cbd5e1;
      background: #f8fafc;
    }

    .status-card.selected-approved {
      border-color: #16a34a;
      background: #f0fdf4;
    }

    .status-card.selected-modified {
      border-color: #d97706;
      background: #fffbeb;
    }

    .status-card.selected-removed {
      border-color: #dc2626;
      background: #fef2f2;
    }

    .status-card.selected-pending {
      border-color: #2563eb;
      background: #eff6ff;
    }

    .status-dot-icon {
      width: 12px;
      height: 12px;
      border-radius: 50%;
    }

    .status-card-text {
      font-size: 12.5px;
      font-weight: 700;
    }

    textarea.input-feedback {
      width: 100%;
      min-height: 110px;
      padding: 12px;
      border-radius: 8px;
      border: 2px solid #cbd5e1;
      font-size: 13.5px;
      line-height: 1.6;
      resize: vertical;
      outline: none;
      transition: border-color 0.15s;
    }

    textarea.input-feedback:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
    }

    .drawer-footer {
      padding: 16px 20px;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    /* Modal for Adding New Stage */
    .modal-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.7);
      backdrop-filter: blur(5px);
      z-index: 120;
      display: none;
      align-items: center;
      justify-content: center;
      animation: fadeIn 0.15s ease-out;
    }

    .modal-overlay.active {
      display: flex;
    }

    .modal-box {
      width: 520px;
      max-width: 92vw;
      background: #fff;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 25px 60px rgba(0,0,0,0.4);
      display: flex;
      flex-direction: column;
    }

    .modal-header {
      padding: 18px 22px;
      background: #0f172a;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .modal-header h3 {
      font-size: 17px;
      font-weight: 800;
    }

    .modal-body {
      padding: 22px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .modal-input {
      width: 100%;
      padding: 10px 14px;
      border-radius: 8px;
      border: 1.5px solid #cbd5e1;
      font-size: 13.5px;
      outline: none;
    }
    .modal-input:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37,99,235,0.15);
    }

    /* Drawer for Viewing All Reviews */
    .review-list-item {
      padding: 12px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      cursor: pointer;
      transition: all 0.15s;
    }
    .review-list-item:hover {
      border-color: #2563eb;
      background: #f8fafc;
      transform: translateX(-4px);
    }

    /* Toast Notification */
    #toast-msg {
      position: fixed;
      top: 60px;
      left: 50%;
      transform: translateX(-50%);
      background: #111827;
      color: #fff;
      padding: 10px 24px;
      border-radius: 9999px;
      font-size: 13.5px;
      font-weight: 600;
      box-shadow: 0 10px 25px rgba(0,0,0,0.3);
      border: 1px solid #374151;
      display: none;
      z-index: 200;
      animation: fadeIn 0.2s;
    }

    /* Print Styles */
    @media print {
      header, .banner-tip, .floating-toolbar, .jump-menu, .drawer-overlay, .modal-overlay {
        display: none !important;
      }
      body {
        background: #fff;
        overflow: visible;
      }
      #workspace-container {
        overflow: visible;
      }
      #viewport {
        position: static;
        transform: none !important;
      }
    }
  </style>
</head>
<body>

  <!-- Top App Header -->
  <header>
    <div class="header-brand">
      <div class="brand-icon">M</div>
      <div>
        <div class="brand-title">نقشه جامع فرآیند کارگاه MDF و چوب</div>
        <div class="brand-subtitle">سیستم مدیریت عملیات تولید (MES) + انبارداری (WMS) + بهای تمام‌شده</div>
      </div>
    </div>

    <!-- Statistics Overview -->
    <div class="header-stats">
      <div class="stat-pill">
        <span class="stat-dot" style="background:#16a34a;"></span>
        <span>تأییدشده:</span>
        <span id="stat-approved-count">۰</span>
      </div>
      <div class="stat-pill">
        <span class="stat-dot" style="background:#f59e0b;"></span>
        <span>نیاز به اصلاح:</span>
        <span id="stat-modified-count">۰</span>
      </div>
      <div class="stat-pill">
        <span class="stat-dot" style="background:#dc2626;"></span>
        <span>حذف/فاقد:</span>
        <span id="stat-removed-count">۰</span>
      </div>
      <div class="stat-pill">
        <span class="stat-dot" style="background:#3b82f6;"></span>
        <span>مراحل جدید:</span>
        <span id="stat-custom-count">۰</span>
      </div>
    </div>

    <!-- Main Actions -->
    <div class="header-actions">
      <button class="btn btn-primary" id="btn-add-step-tool" title="افزودن مرحله یا ایستگاه جدید روی نقشه">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
        افزودن مرحله جدید
      </button>

      <button class="btn btn-secondary" id="btn-view-summary" title="مشاهده کل نظرات و تغییرات">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/><path d="m9 14 2 2 4-4"/></svg>
        فهرست تغییرات (<span id="total-edits-badge">۰</span>)
      </button>

      <button class="btn btn-secondary" id="btn-copy-summary" title="کپی متن گزارش برای واتساپ یا تلگرام">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        کپی متن نظرات
      </button>

      <button class="btn btn-success" id="btn-export-file" title="دانلود نسخه کامل با تمام تغییرات جهت ارسال به ما">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        ذخیره و دانلود تغییرات
      </button>
    </div>
  </header>

  <!-- Helpful Instruction Tip -->
  <div class="banner-tip">
    <span>💡 <b>راهنمای کارفرما:</b> برای اعلام نظر، تایید یا درخواست تغییر در هر مرحله، <b>روی آن کلیک کنید</b>. برای اضافه کردن مرحله یا روش کارگاهی جدید، روی دکمه آبی <b>«افزودن مرحله جدید»</b> کلیک کرده و سپس محل مورد نظر را روی نقشه انتخاب فرمایید.</span>
    <span style="font-size:11px; opacity:0.85;">قابلیت زوم با اسکرول ماوس · جابجایی با درگ ماوس</span>
  </div>

  <!-- Main Canvas Workspace -->
  <div id="workspace-container">
    
    <!-- Quick Section Jump Menu -->
    <div class="jump-menu">
      <span>پرش به بخش:</span>
      <select class="jump-select" id="jump-section-select">
        <option value="all">نمای کلی کارگاه</option>
        <option value="sec-a">الف) ورود کالا و انبارها (WMS)</option>
        <option value="sec-b">ب) ورود مشتری (B2B و B2C)</option>
        <option value="sec-c">پ) برنامه‌ریزی تولید و Job Card</option>
        <option value="sec-d">ت) خط تولید (برش، CNC، نوار PVC)</option>
        <option value="sec-e">ج) اتاق رنگ و پاشش پلی‌اورتان</option>
        <option value="sec-f">ث) کنترل کیفیت QC، پکینگ و تحویل</option>
        <option value="sec-g">ح) زیرساخت، پرسنل و بهای تمام‌شده</option>
      </select>
    </div>

    <!-- Viewport Container for Zoom/Pan -->
    <div id="viewport">
      ${svgContent}
    </div>

    <!-- Floating Zoom & Fit Toolbar -->
    <div class="floating-toolbar">
      <button class="tool-btn" id="btn-zoom-in" title="بزرگ‌نمایی">+</button>
      <div class="zoom-display" id="zoom-text">100%</div>
      <button class="tool-btn" id="btn-zoom-out" title="کوچک‌نمایی">−</button>
      <button class="tool-btn" id="btn-zoom-reset" title="اندازه واقعی ۱۰۰٪">1:1</button>
      <button class="tool-btn" id="btn-zoom-fit" title="تنظیم با صفحه">⛶</button>
    </div>

  </div>

  <!-- Inspector / Feedback Drawer -->
  <div class="drawer-overlay" id="stage-drawer">
    <div class="drawer-content">
      <div class="drawer-header">
        <div>
          <span class="drawer-badge" id="drawer-badge">کد مرحله</span>
          <h2 class="drawer-title" id="drawer-title">عنوان مرحله</h2>
        </div>
        <button class="drawer-close" id="btn-close-drawer">✕</button>
      </div>

      <div class="drawer-body">
        <div class="field-group">
          <label class="field-label">شرح استاندارد فرآیند در سیستم کاردو:</label>
          <div class="info-box" id="drawer-desc">توضیحات پیش‌فرض سیستم</div>
        </div>

        <div class="field-group">
          <label class="field-label">وضعیت تطابق با کارگاه شما:</label>
          <div class="status-cards-grid">
            <div class="status-card" data-status="approved" id="opt-approved">
              <span class="status-dot-icon" style="background:#16a34a;"></span>
              <span class="status-card-text">تأیید (عیناً اجرا شود)</span>
            </div>
            <div class="status-card" data-status="modified" id="opt-modified">
              <span class="status-dot-icon" style="background:#f59e0b;"></span>
              <span class="status-card-text">نیاز به اصلاح روش</span>
            </div>
            <div class="status-card" data-status="removed" id="opt-removed">
              <span class="status-dot-icon" style="background:#dc2626;"></span>
              <span class="status-card-text">فاقد / حذف شود</span>
            </div>
            <div class="status-card" data-status="pending" id="opt-pending">
              <span class="status-dot-icon" style="background:#64748b;"></span>
              <span class="status-card-text">نیازمند بررسی و گفتگو</span>
            </div>
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">نظرات، جزئیات اختصاصی یا روش کارگاهی شما در این مرحله:</label>
          <textarea class="input-feedback" id="input-client-note" placeholder="مثال: در کارگاه ما دستگاه لبه‌چسبان دوم با نوار ۱ میل هم وجود دارد / برای رنگ پلی‌استر از خشک‌کن دمپر استفاده می‌کنیم..."></textarea>
        </div>

        <div class="field-group">
          <label class="field-label">ویرایش عنوان مرحله (اختیاری):</label>
          <input type="text" class="modal-input" id="input-client-title" placeholder="در صورت تمایل عنوان را سفارشی کنید">
        </div>
      </div>

      <div class="drawer-footer">
        <button class="btn btn-outline" id="btn-reset-stage">حذف تغییرات این مرحله</button>
        <button class="btn btn-primary" id="btn-save-stage">ثبت و ذخیره بازخورد</button>
      </div>
    </div>
  </div>

  <!-- Modal: Add New Stage Anywhere -->
  <div class="modal-overlay" id="modal-add-stage">
    <div class="modal-box">
      <div class="modal-header">
        <h3>➕ افزودن مرحله یا ایستگاه جدید به خط تولید</h3>
        <button class="drawer-close" id="btn-close-add-modal">✕</button>
      </div>
      <div class="modal-body">
        <div class="field-group">
          <label class="field-label">عنوان مرحله / فرآیند جدید:</label>
          <input type="text" class="modal-input" id="new-stage-title" placeholder="مثال: پرس ممبران وکیوم، ایستگاه پرداخت بادی، کنترل نهایی یراق...">
        </div>
        <div class="field-group">
          <label class="field-label">کد یا جایگاه فرآیندی:</label>
          <input type="text" class="modal-input" id="new-stage-position" placeholder="مثال: بعد از CNC (ت۲) / قبل از ورود به اتاق رنگ">
        </div>
        <div class="field-group">
          <label class="field-label">شرح روش کار و ابزارآلات مورد نیاز:</label>
          <textarea class="input-feedback" id="new-stage-desc" placeholder="توضیح دهید این مرحله چه کاری انجام می‌دهد، چه اپراتوری نیاز دارد و چه خروجی دارد..."></textarea>
        </div>
        <div class="field-group">
          <label class="field-label">رنگ نشانگر مرحله:</label>
          <select class="modal-input" id="new-stage-color">
            <option value="#2563eb">آبی (فرآیند اصلی)</option>
            <option value="#059669">سبز (کنترل کیفی و تایید)</option>
            <option value="#d97706">نارنجی (هشدار و آماده‌سازی)</option>
            <option value="#7c3aed">بنفش (خدمات ویژه / سفارشی)</option>
          </select>
        </div>
      </div>
      <div class="drawer-footer">
        <button class="btn btn-outline" id="btn-cancel-add-modal">انصراف</button>
        <button class="btn btn-primary" id="btn-confirm-add-stage">افزودن به نقشه</button>
      </div>
    </div>
  </div>

  <!-- Drawer: All Changes Summary -->
  <div class="drawer-overlay" id="summary-drawer">
    <div class="drawer-content" style="width: 520px;">
      <div class="drawer-header">
        <div>
          <span class="drawer-badge" style="background:#059669;">گزارش جامع</span>
          <h2 class="drawer-title">فهرست بازخوردها و اصلاحات</h2>
        </div>
        <button class="drawer-close" id="btn-close-summary">✕</button>
      </div>
      <div class="drawer-body" id="summary-list-container">
        <!-- Rendered dynamically -->
      </div>
      <div class="drawer-footer">
        <button class="btn btn-outline" id="btn-clear-all-data">پاکسازی همه تغییرات</button>
        <button class="btn btn-success" id="btn-download-from-summary">دانلود فایل نهایی</button>
      </div>
    </div>
  </div>

  <!-- Toast Message -->
  <div id="toast-msg">پیام سیستم</div>

  <!-- Application Logic -->
  <script>
    // Storage Key
    const STORAGE_KEY = 'mdf_workshop_interactive_review_v1';

    // State
    let state = {
      zoom: 1,
      panX: 0,
      panY: 0,
      isPanning: false,
      startX: 0,
      startY: 0,
      isAddingNodeMode: false,
      pendingClickCoords: null,
      activeStageId: null,
      reviews: {},      // stageId -> { status, note, customTitle, date }
      customNodes: []   // array of { id, title, position, desc, color, x, y }
    };

    // Load from LocalStorage
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.reviews) state.reviews = parsed.reviews;
        if (parsed.customNodes) state.customNodes = parsed.customNodes;
      }
    } catch (e) {
      console.warn('Could not load local storage:', e);
    }

    // Elements
    const workspace = document.getElementById('workspace-container');
    const viewport = document.getElementById('viewport');
    const svgEl = document.getElementById('process-svg');
    const toastEl = document.getElementById('toast-msg');
    const zoomText = document.getElementById('zoom-text');

    // Pan & Zoom Implementation
    function updateTransform() {
      viewport.style.transform = \`translate(\${state.panX}px, \${state.panY}px) scale(\${state.zoom})\`;
      zoomText.textContent = Math.round(state.zoom * 100) + '%';
    }

    function fitToScreen() {
      const wWidth = workspace.clientWidth;
      const wHeight = workspace.clientHeight;
      const svgWidth = 2110;
      const svgHeight = 2115;
      
      const scaleX = (wWidth - 80) / svgWidth;
      const scaleY = (wHeight - 80) / svgHeight;
      state.zoom = Math.min(scaleX, scaleY, 1.2);
      state.panX = (wWidth - svgWidth * state.zoom) / 2;
      state.panY = 20;
      updateTransform();
    }

    // Zoom buttons
    document.getElementById('btn-zoom-in').addEventListener('click', () => {
      state.zoom = Math.min(state.zoom * 1.25, 3.5);
      updateTransform();
    });

    document.getElementById('btn-zoom-out').addEventListener('click', () => {
      state.zoom = Math.max(state.zoom * 0.8, 0.25);
      updateTransform();
    });

    document.getElementById('btn-zoom-reset').addEventListener('click', () => {
      state.zoom = 1;
      state.panX = (workspace.clientWidth - 2110) / 2;
      state.panY = 20;
      updateTransform();
    });

    document.getElementById('btn-zoom-fit').addEventListener('click', fitToScreen);

    // Mouse drag to pan
    workspace.addEventListener('mousedown', (e) => {
      if (state.isAddingNodeMode) return;
      if (e.target.closest('.floating-toolbar') || e.target.closest('.jump-menu')) return;
      state.isPanning = true;
      workspace.classList.add('is-panning');
      state.startX = e.clientX - state.panX;
      state.startY = e.clientY - state.panY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!state.isPanning) return;
      state.panX = e.clientX - state.startX;
      state.panY = e.clientY - state.startY;
      updateTransform();
    });

    window.addEventListener('mouseup', () => {
      state.isPanning = false;
      workspace.classList.remove('is-panning');
    });

    // Wheel zoom centered on cursor
    workspace.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
      const newZoom = Math.min(Math.max(state.zoom * zoomFactor, 0.25), 3.5);

      const rect = workspace.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      state.panX = mouseX - (mouseX - state.panX) * (newZoom / state.zoom);
      state.panY = mouseY - (mouseY - state.panY) * (newZoom / state.zoom);
      state.zoom = newZoom;
      updateTransform();
    }, { passive: false });

    // Section Jump
    const sectionCoords = {
      'sec-a': { y: 130 },
      'sec-b': { y: 360 },
      'sec-c': { y: 670 },
      'sec-d': { y: 880 },
      'sec-e': { y: 1200 },
      'sec-f': { y: 1440 },
      'sec-g': { y: 1760 }
    };

    document.getElementById('jump-section-select').addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'all') {
        fitToScreen();
      } else if (sectionCoords[val]) {
        state.zoom = 0.85;
        state.panX = (workspace.clientWidth - 2110 * state.zoom) / 2;
        state.panY = -sectionCoords[val].y * state.zoom + 80;
        updateTransform();
      }
    });

    // Show Toast
    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.style.display = 'block';
      setTimeout(() => { toastEl.style.display = 'none'; }, 2600);
    }

    // Save state helper
    function saveState() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          reviews: state.reviews,
          customNodes: state.customNodes
        }));
      } catch (e) {}
      renderAllIndicators();
      updateStats();
    }

    // Update Stats counters
    function updateStats() {
      let approved = 0, modified = 0, removed = 0;
      Object.values(state.reviews).forEach(r => {
        if (r.status === 'approved') approved++;
        else if (r.status === 'modified') modified++;
        else if (r.status === 'removed') removed++;
      });
      document.getElementById('stat-approved-count').textContent = approved;
      document.getElementById('stat-modified-count').textContent = modified;
      document.getElementById('stat-removed-count').textContent = removed;
      document.getElementById('stat-custom-count').textContent = state.customNodes.length;
      document.getElementById('total-edits-badge').textContent = (approved + modified + removed + state.customNodes.length);
    }

    // Render Stage Visual Badges on the SVG
    function renderAllIndicators() {
      document.querySelectorAll('.interactive-stage').forEach(el => {
        const id = el.dataset.id;
        const review = state.reviews[id];
        const indicatorGroup = el.querySelector('.stage-status-indicator');
        
        el.classList.remove('status-approved', 'status-modified', 'status-removed');

        if (indicatorGroup) {
          indicatorGroup.innerHTML = '';
          if (review) {
            el.classList.add('status-' + review.status);
            let badgeColor = '#64748b';
            let badgeText = '•';
            if (review.status === 'approved') { badgeColor = '#16a34a'; badgeText = '✓'; }
            else if (review.status === 'modified') { badgeColor = '#f59e0b'; badgeText = '✎'; }
            else if (review.status === 'removed') { badgeColor = '#dc2626'; badgeText = '✕'; }

            indicatorGroup.innerHTML = \`
              <circle cx="0" cy="0" r="10" fill="\${badgeColor}" stroke="#ffffff" stroke-width="2"/>
              <text x="0" y="4" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="bold">\${badgeText}</text>
            \`;
          }
        }
      });

      // Render custom client nodes
      const customGroup = document.getElementById('client-custom-nodes-group');
      if (customGroup) {
        customGroup.innerHTML = '';
        state.customNodes.forEach((node, idx) => {
          const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          g.setAttribute('class', 'custom-client-stage');
          g.setAttribute('transform', \`translate(\${node.x}, \${node.y})\`);
          g.style.cursor = 'pointer';

          g.innerHTML = \`
            <rect x="0" y="0" width="230" height="85" rx="12" fill="#ffffff" stroke="\${node.color || '#2563eb'}" stroke-width="3" filter="drop-shadow(0 6px 16px rgba(0,0,0,0.2))"/>
            <rect x="0" y="0" width="230" height="26" rx="12" fill="\${node.color || '#2563eb'}"/>
            <rect x="0" y="14" width="230" height="12" fill="\${node.color || '#2563eb'}"/>
            <text x="115" y="18" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="bold">✨ مرحله جدید کارفرما</text>
            <text x="218" y="46" text-anchor="end" fill="#0f172a" font-size="13.5" font-weight="bold">\${node.title || 'مرحله بدون عنوان'}</text>
            <text x="218" y="66" text-anchor="end" fill="#475569" font-size="11.5">\${(node.position || node.desc || '').substring(0, 32)}</text>
          \`;

          g.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (confirm(\`آیا مایل به حذف مرحله جدید «\${node.title}» هستید؟\`)) {
              state.customNodes.splice(idx, 1);
              saveState();
              showToast('مرحله با موفقیت حذف شد.');
            }
          });

          customGroup.appendChild(g);
        });
      }
    }

    // Stage Click -> Open Drawer
    document.querySelectorAll('.interactive-stage').forEach(el => {
      el.addEventListener('click', (e) => {
        if (state.isAddingNodeMode) return;
        const id = el.dataset.id;
        const badge = el.dataset.badge;
        const title = decodeURIComponent(el.dataset.title || '');
        const desc = decodeURIComponent(el.dataset.desc || '');

        openStageDrawer(id, badge, title, desc);
      });
    });

    const drawer = document.getElementById('stage-drawer');
    let selectedStatus = 'approved';

    function openStageDrawer(id, badge, title, desc) {
      state.activeStageId = id;
      document.getElementById('drawer-badge').textContent = badge || 'ایستگاه';
      document.getElementById('drawer-title').textContent = title;
      document.getElementById('drawer-desc').textContent = desc || 'توضیحات پیش‌فرض ایستگاه در فرآیند تولید کاردو';

      // Load existing review if any
      const existing = state.reviews[id] || {};
      selectedStatus = existing.status || 'approved';
      document.getElementById('input-client-note').value = existing.note || '';
      document.getElementById('input-client-title').value = existing.customTitle || title;

      updateStatusCardSelection();
      drawer.classList.add('active');
    }

    function updateStatusCardSelection() {
      document.querySelectorAll('.status-card').forEach(c => {
        c.className = 'status-card';
        if (c.dataset.status === selectedStatus) {
          c.classList.add('selected-' + selectedStatus);
        }
      });
    }

    document.querySelectorAll('.status-card').forEach(c => {
      c.addEventListener('click', () => {
        selectedStatus = c.dataset.status;
        updateStatusCardSelection();
      });
    });

    document.getElementById('btn-close-drawer').addEventListener('click', () => {
      drawer.classList.remove('active');
    });

    document.getElementById('btn-save-stage').addEventListener('click', () => {
      if (!state.activeStageId) return;
      const note = document.getElementById('input-client-note').value.trim();
      const customTitle = document.getElementById('input-client-title').value.trim();

      state.reviews[state.activeStageId] = {
        status: selectedStatus,
        note,
        customTitle,
        updatedAt: new Date().toLocaleDateString('fa-IR')
      };

      saveState();
      drawer.classList.remove('active');
      showToast('بازخورد این مرحله با موفقیت ثبت گردید.');
    });

    document.getElementById('btn-reset-stage').addEventListener('click', () => {
      if (state.activeStageId && state.reviews[state.activeStageId]) {
        delete state.reviews[state.activeStageId];
        saveState();
        drawer.classList.remove('active');
        showToast('تغییرات این مرحله پاک شد.');
      }
    });

    // Add New Stage Anywhere Mode
    const addStageBtn = document.getElementById('btn-add-step-tool');
    const addStageModal = document.getElementById('modal-add-stage');

    addStageBtn.addEventListener('click', () => {
      state.isAddingNodeMode = true;
      workspace.classList.add('is-adding-node');
      showToast('لطفاً روی نقطه‌ای از نقشه که می‌خواهید مرحله جدید قرار گیرد، کلیک کنید.');
    });

    workspace.addEventListener('click', (e) => {
      if (!state.isAddingNodeMode) return;
      if (e.target.closest('.floating-toolbar') || e.target.closest('.jump-menu')) return;

      const rect = viewport.getBoundingClientRect();
      const svgX = Math.round((e.clientX - rect.left) / state.zoom);
      const svgY = Math.round((e.clientY - rect.top) / state.zoom);

      state.pendingClickCoords = { x: svgX, y: svgY };
      state.isAddingNodeMode = false;
      workspace.classList.remove('is-adding-node');

      // Clear fields and open modal
      document.getElementById('new-stage-title').value = '';
      document.getElementById('new-stage-position').value = '';
      document.getElementById('new-stage-desc').value = '';
      addStageModal.classList.add('active');
    });

    document.getElementById('btn-close-add-modal').addEventListener('click', () => {
      addStageModal.classList.remove('active');
    });
    document.getElementById('btn-cancel-add-modal').addEventListener('click', () => {
      addStageModal.classList.remove('active');
    });

    document.getElementById('btn-confirm-add-stage').addEventListener('click', () => {
      const title = document.getElementById('new-stage-title').value.trim();
      const position = document.getElementById('new-stage-position').value.trim();
      const desc = document.getElementById('new-stage-desc').value.trim();
      const color = document.getElementById('new-stage-color').value;

      if (!title) {
        alert('لطفاً عنوان مرحله جدید را وارد نمایید.');
        return;
      }

      state.customNodes.push({
        id: 'custom-' + Date.now(),
        title,
        position,
        desc,
        color,
        x: state.pendingClickCoords ? state.pendingClickCoords.x : 1000,
        y: state.pendingClickCoords ? state.pendingClickCoords.y : 1000
      });

      saveState();
      addStageModal.classList.remove('active');
      showToast('مرحله جدید با موفقیت روی نقشه قرار گرفت.');
    });

    // Summary Drawer
    const summaryDrawer = document.getElementById('summary-drawer');
    document.getElementById('btn-view-summary').addEventListener('click', () => {
      renderSummaryList();
      summaryDrawer.classList.add('active');
    });

    document.getElementById('btn-close-summary').addEventListener('click', () => {
      summaryDrawer.classList.remove('active');
    });

    function renderSummaryList() {
      const container = document.getElementById('summary-list-container');
      container.innerHTML = '';

      const reviewEntries = Object.entries(state.reviews);
      const customNodes = state.customNodes;

      if (reviewEntries.length === 0 && customNodes.length === 0) {
        container.innerHTML = '<div style="text-align:center; padding:40px; color:#94a3b8;">هنوز هیچ نظری یا مرحله جدیدی ثبت نکرده‌اید.<br>روی هر مرحله کلیک کنید تا نظر خود را اضافه فرمایید.</div>';
        return;
      }

      // Custom nodes first
      if (customNodes.length > 0) {
        const header = document.createElement('h4');
        header.style = 'font-size:14px; color:#2563eb; margin-bottom:8px;';
        header.textContent = \`✨ مراحل جدید اضافه شده (\${customNodes.length} مورد):\`;
        container.appendChild(header);

        customNodes.forEach(node => {
          const item = document.createElement('div');
          item.className = 'review-list-item';
          item.innerHTML = \`
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <b style="font-size:14px; color:#0f172a;">\${node.title}</b>
              <span style="font-size:11px; padding:2px 8px; border-radius:4px; background:#eff6ff; color:#2563eb; font-weight:bold;">مرحله جدید</span>
            </div>
            <div style="font-size:12px; color:#475569;">\${node.position || 'بدون جایگاه مشخص'}</div>
            \${node.desc ? \`<div style="font-size:12.5px; background:#f1f5f9; padding:8px; border-radius:6px; margin-top:4px;">\${node.desc}</div>\` : ''}
          \`;
          container.appendChild(item);
        });
      }

      // Reviewed stages
      if (reviewEntries.length > 0) {
        const header = document.createElement('h4');
        header.style = 'font-size:14px; color:#475569; margin:16px 0 8px 0;';
        header.textContent = \`📝 نظرات و وضعیت مراحل (\${reviewEntries.length} مورد):\`;
        container.appendChild(header);

        reviewEntries.forEach(([id, r]) => {
          const el = document.getElementById(id);
          const title = el ? decodeURIComponent(el.dataset.title || id) : id;
          const badge = el ? el.dataset.badge : '';

          let statusBadge = '<span style="color:#16a34a; font-weight:bold;">✓ تایید شد</span>';
          if (r.status === 'modified') statusBadge = '<span style="color:#f59e0b; font-weight:bold;">✎ نیاز به اصلاح</span>';
          if (r.status === 'removed') statusBadge = '<span style="color:#dc2626; font-weight:bold;">✕ فاقد / حذف</span>';

          const item = document.createElement('div');
          item.className = 'review-list-item';
          item.innerHTML = \`
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <b style="font-size:14px; color:#0f172a;">[\${badge || 'ایستگاه'}] \${title}</b>
              <span style="font-size:12px;">\${statusBadge}</span>
            </div>
            \${r.note ? \`<div style="font-size:13px; background:#fffbeb; padding:8px; border-radius:6px; border:1px solid #fef3c7; color:#92400e; margin-top:4px;">\${r.note}</div>\` : ''}
          \`;

          item.addEventListener('click', () => {
            summaryDrawer.classList.remove('active');
            if (el) {
              const x = parseInt(el.dataset.x);
              const y = parseInt(el.dataset.y);
              state.zoom = 1.1;
              state.panX = (workspace.clientWidth / 2) - x * state.zoom;
              state.panY = (workspace.clientHeight / 2) - y * state.zoom;
              updateTransform();
              openStageDrawer(id, badge, title, decodeURIComponent(el.dataset.desc || ''));
            }
          });

          container.appendChild(item);
        });
      }
    }

    // Copy Text Summary for WhatsApp / Telegram
    document.getElementById('btn-copy-summary').addEventListener('click', () => {
      let text = '📋 گزارش بازخورد و اصلاحات کارفرما روی نقشه کارگاه MDF:\\n';
      text += '==================================================\\n\\n';

      if (state.customNodes.length > 0) {
        text += '✨ مراحل جدید اضافه شده توسط کارفرما:\\n';
        state.customNodes.forEach((n, idx) => {
          text += \`\${idx + 1}. [\${n.title}] - جایگاه: \${n.position || 'خط تولید'}\\n\`;
          if (n.desc) text += \`   توضیحات: \${n.desc}\\n\`;
        });
        text += '\\n';
      }

      const reviews = Object.entries(state.reviews);
      if (reviews.length > 0) {
        text += '📝 وضعیت مراحل استاندارد و نظرات:\\n';
        reviews.forEach(([id, r]) => {
          const el = document.getElementById(id);
          const title = el ? decodeURIComponent(el.dataset.title || id) : id;
          const badge = el ? el.dataset.badge : '';

          let statusText = 'تایید شد';
          if (r.status === 'modified') statusText = 'نیاز به اصلاح روش';
          if (r.status === 'removed') statusText = 'در کارگاه وجود ندارد / حذف';
          if (r.status === 'pending') statusText = 'نیازمند گفتگو';

          text += \`• [\${badge}] \${title} -> وضعیت: \${statusText}\\n\`;
          if (r.note) text += \`  نظر کارفرما: \${r.note}\\n\`;
        });
      } else if (state.customNodes.length === 0) {
        text += 'هنوز هیچ تغییری ثبت نشده است.\\n';
      }

      text += '\\n==================================================\\n';
      text += 'تولید شده از نسخه تعاملی کاردو (Warehouse OS)';

      navigator.clipboard.writeText(text).then(() => {
        showToast('متن خلاصه نظرات در حافظه کپی شد (می‌توانید در واتساپ ارسال فرمایید).');
      }).catch(() => {
        alert(text);
      });
    });

    // Save & Export updated HTML file
    function exportSelfContainedFile() {
      // Embed current state directly into the HTML so whoever opens it sees everything
      const currentDocHtml = '<!DOCTYPE html>\\n' + document.documentElement.outerHTML;
      const blob = new Blob([currentDocHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'نقشه_فرآیند_کارگاه_MDF_نهایی_کارفرما.html';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('فایل بروزرسانی‌شده با موفقیت دانلود شد.');
    }

    document.getElementById('btn-export-file').addEventListener('click', exportSelfContainedFile);
    document.getElementById('btn-download-from-summary').addEventListener('click', exportSelfContainedFile);

    // Clear all data
    document.getElementById('btn-clear-all-data').addEventListener('click', () => {
      if (confirm('آیا از پاکسازی تمام نظرات و مراحل جدید اطمینان دارید؟')) {
        state.reviews = {};
        state.customNodes = [];
        saveState();
        renderSummaryList();
        showToast('تمام تغییرات با موفقیت پاک شدند.');
      }
    });

    // Initial setup on load
    window.addEventListener('load', () => {
      fitToScreen();
      renderAllIndicators();
      updateStats();
    });

    window.addEventListener('resize', fitToScreen);
  </script>
</body>
</html>`;

// Write the interactive app to the Downloads folder
const outPath1 = 'C:/Users/K/Downloads/MDF-Workshop-Interactive-Process-Map.html';
const outPath2 = 'C:/Users/K/Downloads/نقشه_تعاملی_فرآیند_کارگاه_MDF.html';

fs.writeFileSync(outPath1, htmlTemplate, 'utf8');
fs.writeFileSync(outPath2, htmlTemplate, 'utf8');

console.log('Successfully generated interactive HTML maps:');
console.log('1.', outPath1);
console.log('2.', outPath2);
