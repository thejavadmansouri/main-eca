/**
 * برگهٔ عملیات و لیبل هر قطعه — خروجی قابل چاپ برای کارگاه.
 *
 * این برگه «هندسه» را با «عملیات» اشتباه نمی‌گیرد: DXF فقط نقشهٔ دوبعدی است و
 * عمق/ابزار/ترتیب در همین برگه و پروفایل تأییدشده می‌آید.
 */

import type { CncOperation, DesignBuild, DesignPart, DesignPartSnapshot } from "./types";

function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function faceLabel(face: CncOperation["face"]): string {
  return face === "FRONT" ? "وجه رو" : face === "BACK" ? "وجه پشت" : "لبه";
}

function leafSideLabel(side?: string): string {
  switch (side) {
    case "LEFT":
      return "لنگه چپ";
    case "RIGHT":
      return "لنگه راست";
    case "PAIR":
      return "جفت لنگه";
    case "TOP":
      return "بالا / جکی";
    case "BOTTOM":
      return "پایین";
    case "CENTER":
      return "میانی";
    case "SINGLE":
      return "تک‌لنگه";
    default:
      return "—";
  }
}

function partName(build: DesignBuild, key: string): string {
  return build.parts.find((p) => p.key === key)?.name ?? key;
}

function section(title: string, body: string): string {
  return `<section><h2>${esc(title)}</h2>${body}</section>`;
}

/** بازسازی یک build تک‌قطعه از snapshot ذخیره‌شده در ردیف برش سفارش. */
export function buildFromPartSnapshot(snapshot: DesignPartSnapshot): DesignBuild {
  const geometry = snapshot.geometry;
  const part: DesignPart = {
    key: snapshot.partKey,
    name: snapshot.partName,
    category: snapshot.category,
    quantityPerUnit: 1,
    raw: {
      lengthMm: geometry.heightMm,
      widthMm: geometry.widthMm,
      thicknessMm: snapshot.material.thicknessMm,
    },
    final: {
      lengthMm: geometry.heightMm,
      widthMm: geometry.widthMm,
      thicknessMm: snapshot.material.thicknessMm,
    },
    grain: snapshot.material.grain,
    edge: snapshot.material.edges,
    workFace: snapshot.workFace,
    measureFrom: "OUTER",
    material: snapshot.material,
    geometry: geometry.primitives,
    glassSpec: snapshot.glassSpec,
    hardwareSpec: snapshot.hardwareSpec,
    facadeDetails: snapshot.facadeDetails,
    installMeta: snapshot.installMeta,
  };
  return {
    templateCode: snapshot.templateCode,
    templateVersion: snapshot.templateVersion,
    nameFa: snapshot.nameFa,
    family: snapshot.family,
    style: snapshot.style,
    params: snapshot.params,
    paramsSignature: snapshot.paramsSignature,
    unit: "mm",
    geometry,
    parts: [part],
    cncOps: snapshot.cncOps,
    routes: snapshot.route ? [snapshot.route] : [],
    materials: [snapshot.material],
    readiness: snapshot.readiness,
    source: snapshot.source,
  };
}

export interface OperationsSheetOptions {
  orderCode?: string;
  partBarcode?: string;
  partKey?: string;
  unitName?: string;
  installPosition?: string;
  leafSide?: string;
}

export function buildOperationsSheetHtml(
  build: DesignBuild,
  opts: OperationsSheetOptions = {},
): string {
  const parts = opts.partKey ? build.parts.filter((p) => p.key === opts.partKey) : build.parts;
  const partKeys = new Set(parts.map((p) => p.key));
  const ops = build.cncOps.filter((op) => partKeys.has(op.partKey));
  const readiness = build.readiness;

  const firstMeta = parts[0]?.installMeta;
  const resolvedUnitName = opts.unitName || firstMeta?.unitName || String(build.params.unitName || build.nameFa);
  const resolvedInstallPos = opts.installPosition || firstMeta?.installPosition || "";
  const resolvedLeafSide = opts.leafSide || firstMeta?.leafSide || "";

  const partRows = parts
    .map(
      (p: DesignPart) => `<tr>
        <td>${esc(p.key)}</td>
        <td>${esc(p.name)}</td>
        <td>${esc(p.category)}</td>
        <td>${esc(p.installMeta?.unitName || resolvedUnitName)}</td>
        <td>${esc(leafSideLabel(p.installMeta?.leafSide))}</td>
        <td>${esc(p.installMeta?.installPosition || p.installMeta?.installLabelText || "—")}</td>
        <td>${esc(p.final.widthMm)} × ${esc(p.final.lengthMm)} × ${esc(p.final.thicknessMm)}</td>
        <td>${esc(p.raw.widthMm)} × ${esc(p.raw.lengthMm)}</td>
        <td>${esc(p.quantityPerUnit)}</td>
        <td>${esc(p.material.core)} · ${esc(p.material.code)} / ${esc(p.material.finish)}</td>
        <td>${esc(p.grain)}${p.installMeta?.continuousGrain ? " (رگه پیوسته)" : ""}</td>
        <td>${esc([p.edge.L1, p.edge.L2, p.edge.W1, p.edge.W2].map((e) => e || "—").join(" / "))}</td>
        <td>${esc(faceLabel(p.workFace))}</td>
        <td>${esc(p.measureFrom)}</td>
      </tr>`,
    )
    .join("");

  const glassParts = parts.filter((p) => p.category === "GLASS" || p.glassSpec);
  const glassSection = glassParts.length
    ? section(
        "مشخصات شیشه و بازشو",
        `<table><thead><tr>
          <th>قطعه</th><th>جنس</th><th>اندازهٔ نمایان دهانه (mm)</th><th>اندازهٔ سفارش شیشه (mm)</th><th>ضخامت</th><th>عرض نشیمن</th><th>روش مهار</th>
        </tr></thead><tbody>${glassParts
          .map(
            (g) => `<tr>
              <td>${esc(g.name)}</td>
              <td>${esc(g.material.core)} (${esc(g.glassSpec?.glassType || g.material.finish)})</td>
              <td>${esc(g.glassSpec?.visibleWidthMm ?? g.final.widthMm)} × ${esc(g.glassSpec?.visibleHeightMm ?? g.final.lengthMm)}</td>
              <td><strong>${esc(g.glassSpec?.orderWidthMm ?? g.final.widthMm)} × ${esc(g.glassSpec?.orderHeightMm ?? g.final.lengthMm)}</strong></td>
              <td>${esc(g.final.thicknessMm)} mm</td>
              <td>${esc(g.glassSpec?.seatWidthMm ?? 0)} mm</td>
              <td>${esc(g.glassSpec?.retentionMethod ?? "BEAD")}</td>
            </tr>`,
          )
          .join("")}</tbody></table>`,
      )
    : "";

  const opRows = ops.length
    ? ops
        .map(
          (op) => `<tr>
        <td>${esc(op.order)}</td>
        <td>${esc(partName(build, op.partKey))}</td>
        <td>${esc(faceLabel(op.face))}</td>
        <td>${esc(op.type)} — ${esc(op.label)}</td>
        <td>${op.widthMm != null ? esc(op.widthMm) + " mm" : "—"}</td>
        <td>${op.depthMm != null ? esc(op.depthMm) + " mm" : "تأیید نشده"}</td>
        <td>${esc(op.depthReference)}</td>
        <td>${esc(op.depthSource)}</td>
        <td>${esc(op.toolFamily ?? "تعیین نشده")}</td>
        <td>${esc(op.approvedBy ?? "—")}</td>
        <td>${esc(op.prerequisite.join("، ") || "—")}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="11">این مدل عملیات CNC ندارد؛ مسیر برش/نوار/رنگ ادامه دارد.</td></tr>`;

  const routeRows = build.routes
    .map(
      (route) => `<tr>
      <td>${esc(route.partFamily)}</td>
      <td>${esc(route.partKeys.map((k) => partName(build, k)).join("، "))}</td>
      <td>${route.steps
        .map(
          (s) =>
            `${esc(s.title)} (${esc(s.stationCode)})${s.required ? "" : " [اختیاری]"}${
              s.qc ? ` · QC: ${esc(s.qc)}` : ""
            }${s.next ? ` · بعد: ${esc(s.next)}` : ""}`,
        )
        .join(" ← ")}</td>
    </tr>`,
    )
    .join("");

  const blockers = readiness.issues.filter((i) => i.severity === "blocker");
  const warnings = readiness.issues.filter((i) => i.severity === "warning");

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>برگهٔ عملیات — ${esc(build.nameFa)} v${esc(build.templateVersion)}</title>
<style>
  body{font-family:'Vazirmatn Variable','Vazirmatn',Tahoma,Arial,sans-serif;background:#fff;color:#111;margin:24px;line-height:1.7}
  h1{font-size:20px;margin:0 0 4px} h2{font-size:15px;margin:18px 0 6px;border-bottom:2px solid #111;padding-bottom:4px}
  .meta{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:#333;margin:8px 0 14px}
  .badge{display:inline-block;border:1px solid #111;border-radius:6px;padding:2px 7px;font-size:11px}
  .ok{background:#dcfce7;border-color:#16a34a} .warn{background:#fef3c7;border-color:#d97706} .bad{background:#fee2e2;border-color:#dc2626}
  table{width:100%;border-collapse:collapse;font-size:11px;margin:6px 0 12px}
  th,td{border:1px solid #bbb;padding:4px 5px;text-align:right;vertical-align:top}
  th{background:#f3f4f6}
  ul{margin:4px 18px 8px 0;padding:0;font-size:12px}
  .note{font-size:11px;color:#444;border:1px dashed #999;padding:8px;border-radius:8px}
  @media print{body{margin:8mm} .no-print{display:none} table{font-size:10px}}
</style>
</head>
<body>
<h1>برگهٔ عملیات ساخت — ${esc(build.nameFa)}</h1>
<div class="meta">
  <span class="badge">کد: ${esc(build.templateCode)}</span>
  <span class="badge">نسخه: ${esc(build.templateVersion)}</span>
  <span class="badge">خانواده: ${esc(build.family)}</span>
  <span class="badge">سبک: ${esc(build.style)}</span>
  <span class="badge">واحد: میلی‌متر</span>
  <span class="badge">مبدأ: بالا-چپ · X راست · Y پایین</span>
  ${opts.orderCode ? `<span class="badge">سفارش: ${esc(opts.orderCode)}</span>` : ""}
  ${opts.partBarcode ? `<span class="badge">بارکد قطعه: ${esc(opts.partBarcode)}</span>` : ""}
  ${resolvedUnitName ? `<span class="badge">یونیت: ${esc(resolvedUnitName)}</span>` : ""}
  ${resolvedLeafSide ? `<span class="badge">لنگه: ${esc(leafSideLabel(resolvedLeafSide))}</span>` : ""}
  ${resolvedInstallPos ? `<span class="badge">محل نصب: ${esc(resolvedInstallPos)}</span>` : ""}
  <span class="badge ${readiness.design === "BLOCKED" ? "bad" : "ok"}">طراحی: ${esc(readiness.design)}</span>
  <span class="badge ${readiness.production === "PRODUCTION_READY" ? "ok" : "warn"}">تولید: ${esc(readiness.production)}</span>
</div>

<div class="note">
  این برگه از همان مدل هندسی پیش‌نمایش ساخته شده است. فایل DXF دوبعدی فقط هندسهٔ قطعی است و
  به‌تنهایی «برنامهٔ آمادهٔ اجرای دستگاه (G-Code)» نیست؛ عمق، ابزار و ترتیب در جدول عملیات و پروفایل
  فنی تأییدشده آمده است.
</div>

${section("قطعات", `<table><thead><tr>
  <th>شناسه</th><th>نام قطعه</th><th>دسته</th><th>یونیت</th><th>لنگه</th><th>محل نصب</th><th>نهایی (mm)</th><th>خام (mm)</th><th>تعداد/واحد</th><th>کد ورق/روکش</th><th>رگه</th><th>نوار L1/L2/W1/W2</th><th>وجه کار</th><th>مرجع اندازه</th>
</tr></thead><tbody>${partRows}</tbody></table>`)}

${glassSection}

${section("عملیات CNC", `<table><thead><tr>
  <th>ترتیب</th><th>قطعه</th><th>وجه</th><th>نوع/عنوان</th><th>عرض</th><th>عمق</th><th>مرجع عمق</th><th>منبع عمق</th><th>خانوادهٔ ابزار</th><th>تأییدکننده</th><th>پیش‌نیاز</th>
</tr></thead><tbody>${opRows}</tbody></table>`)}

${section("مسیر تولید", `<table><thead><tr><th>خانوادهٔ قطعه</th><th>قطعات</th><th>ترتیب ایستگاه‌ها</th></tr></thead><tbody>${routeRows}</tbody></table>`)}

${section(
  "وضعیت آمادگی",
  `<div>${blockers.length ? `<p><strong>موارد توقف آزادسازی CNC (${blockers.length}):</strong></p><ul>${blockers
    .map((i) => `<li>${esc(i.label)}</li>`)
    .join("")}</ul>` : `<p class="badge ok">هیچ مانع فنی برای تولید ثبت نشده است.</p>`}
  ${warnings.length ? `<p><strong>هشدارها (${warnings.length}):</strong></p><ul>${warnings
    .map((i) => `<li>${esc(i.label)}</li>`)
    .join("")}</ul>` : ""}
  </div>`,
)}

${section(
  "منبع و مجوز",
  `<p class="note">${esc(build.source.label)} — ${esc(build.source.author)} — مجوز: ${esc(
    build.source.license,
  )}${build.source.attributionRequired ? " — انتساب الزامی است" : ""}${
    build.source.url ? ` — ${esc(build.source.url)}` : ""
  }</p>`,
)}

<div class="no-print" style="margin-top:18px;display:flex;gap:8px">
  <button onclick="window.print()">چاپ / ذخیره PDF</button>
</div>
</body></html>`;
}

/**
 * ساخت لیبل استاندارد قطعه که سفارش، یونیت، لنگه، محل نصب، ابعاد، کد طرح و نسخه را نشان می‌دهد.
 */
export function buildPartLabelHtml(
  snapshot: DesignPartSnapshot,
  opts: { orderCode: string; partBarcode: string; pieceIndex?: number; totalPieces?: number },
): string {
  const unitName = snapshot.installMeta?.unitName || snapshot.nameFa;
  const leafSide = leafSideLabel(snapshot.installMeta?.leafSide);
  const installPos =
    snapshot.installMeta?.installPosition ||
    snapshot.installMeta?.installLabelText ||
    `${unitName} — ${snapshot.partName}`;
  const dims = `${snapshot.geometry.widthMm} × ${snapshot.geometry.heightMm} × ${snapshot.material.thicknessMm} mm`;
  const pieceText =
    opts.pieceIndex && opts.totalPieces ? `قطعه ${opts.pieceIndex} از ${opts.totalPieces}` : "قطعه ۱ از ۱";

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>لیبل قطعه — ${esc(opts.partBarcode)}</title>
<style>
  body{font-family:'Vazirmatn Variable','Vazirmatn',Tahoma,Arial,sans-serif;margin:8px;color:#111}
  .label{border:2px solid #111;border-radius:8px;padding:10px;max-width:360px;font-size:12px;line-height:1.6}
  .hdr{display:flex;justify-content:space-between;border-bottom:1px solid #111;padding-bottom:4px;margin-bottom:6px;font-weight:bold}
  .row{display:flex;justify-content:space-between;gap:8px}
  .code{font-family:monospace;font-size:13px;font-weight:bold}
</style>
</head>
<body>
<div class="label">
  <div class="hdr">
    <span>سفارش: ${esc(opts.orderCode)}</span>
    <span class="code">${esc(opts.partBarcode)}</span>
  </div>
  <div class="row"><span>یونیت:</span><strong>${esc(unitName)}</strong></div>
  <div class="row"><span>قطعه / لنگه:</span><strong>${esc(snapshot.partName)} (${esc(leafSide)})</strong></div>
  <div class="row"><span>محل نصب:</span><strong>${esc(installPos)}</strong></div>
  <div class="row"><span>ابعاد نهایی:</span><strong dir="ltr">${esc(dims)}</strong></div>
  <div class="row"><span>طرح و نسخه:</span><span class="code">${esc(snapshot.templateCode)} · v${esc(snapshot.templateVersion)}</span></div>
  <div class="row"><span>جنس و رگه:</span><span>${esc(snapshot.material.code)} · ${esc(snapshot.material.grain)}${snapshot.installMeta?.continuousGrain ? " (رگه پیوسته)" : ""}</span></div>
  <div class="row"><span>شماره قطعه:</span><span>${esc(pieceText)}</span></div>
</div>
</body></html>`;
}

export function printOperationsSheet(
  build: DesignBuild,
  opts: OperationsSheetOptions = {},
): boolean {
  if (typeof window === "undefined") return false;
  const html = buildOperationsSheetHtml(build, opts);
  const win = window.open("", "_blank", "width=1100,height=800");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      /* کاربر می‌تواند دستی چاپ کند */
    }
  }, 300);
  return true;
}

/** دریافت همان برگه به‌صورت HTML؛ برای محیط‌هایی که پنجرهٔ چاپ مسدود می‌شود. */
export function downloadOperationsSheet(
  build: DesignBuild,
  opts: OperationsSheetOptions = {},
): boolean {
  if (typeof window === "undefined") return false;
  const html = buildOperationsSheetHtml(build, opts);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  const suffix = opts.partKey ? `-${opts.partKey}` : "";
  link.href = url;
  link.download = `kardo-ops-${build.templateCode}-v${build.templateVersion}${suffix}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
