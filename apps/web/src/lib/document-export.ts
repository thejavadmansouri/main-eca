export interface PrintElementOptions {
  title: string;
  pageSize?: "A4" | "A5" | "label";
  orientation?: "portrait" | "landscape";
  marginMm?: number;
}

export interface StructuredExcelColumn {
  header: string;
  key: string;
  width?: number;
}

export interface StructuredExcelSpec {
  filename: string;
  sheetName?: string;
  title: string;
  subtitle?: string;
  meta?: Array<[string, string | number]>;
  columns: StructuredExcelColumn[];
  rows: Array<Record<string, string | number | null | undefined>>;
  summaryRows?: Array<[string, string | number]>;
}

/**
 * تبدیل نام سند به نام فایل امن برای خروجی PDF و Excel
 */
export function sanitizeExportFilename(name: string): string {
  const cleaned = (name || "kardo-document")
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "kardo-document";
}

function pageSizeCss(pageSize: PrintElementOptions["pageSize"], orientation: PrintElementOptions["orientation"], marginMm: number): string {
  if (pageSize === "label") {
    return `@page { size: 80mm auto; margin: ${marginMm}mm; }`;
  }
  const size = pageSize === "A5" ? "A5" : "A4";
  const dir = orientation === "landscape" ? "landscape" : "portrait";
  return `@page { size: ${size} ${dir}; margin: ${marginMm}mm; }`;
}

/**
 * چاپ تمیز و کامل یک المان (با حذف کامل محدودیت اسکرول مودال‌ها و تنظیم خودکار عنوان PDF)
 * با استفاده از iframe مخفی؛ در صورت نبود iframe یا محیط سرور به window.print برمی‌گردد.
 */
export async function printElementAsPdf(
  element: HTMLElement | null,
  opts: PrintElementOptions,
): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  const safeTitle = sanitizeExportFilename(opts.title);

  if (!element) {
    const prevTitle = document.title;
    document.title = safeTitle;
    try {
      window.print();
    } finally {
      document.title = prevTitle;
    }
    return false;
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("data-print-frame", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "-9999px";
  iframe.style.bottom = "-9999px";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  document.body.appendChild(iframe);

  const iframeWin = iframe.contentWindow;
  const iframeDoc = iframe.contentDocument || iframeWin?.document;
  if (!iframeWin || !iframeDoc) {
    iframe.remove();
    const prevTitle = document.title;
    document.title = safeTitle;
    try {
      window.print();
    } finally {
      document.title = prevTitle;
    }
    return false;
  }

  iframeDoc.open();
  iframeDoc.write("<!DOCTYPE html><html dir=\"rtl\" lang=\"fa\"><head><meta charset=\"utf-8\" /></head><body></body></html>");
  iframeDoc.close();
  iframeDoc.title = safeTitle;

  const styleNodes = document.head.querySelectorAll('link[rel="stylesheet"], style');
  styleNodes.forEach((node) => {
    try {
      iframeDoc.head.appendChild(node.cloneNode(true));
    } catch {
      /* ignore cross-origin stylesheet clone errors */
    }
  });

  const marginMm = opts.marginMm ?? (opts.pageSize === "label" ? 4 : 10);
  const printStyle = iframeDoc.createElement("style");
  printStyle.textContent = `
    ${pageSizeCss(opts.pageSize, opts.orientation, marginMm)}
    html, body {
      background: #ffffff !important;
      color: #09090b !important;
      margin: 0 !important;
      padding: 0 !important;
      height: auto !important;
      max-height: none !important;
      overflow: visible !important;
      direction: rtl !important;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .no-print, [data-no-print="true"], [data-slot="dialog-close"] {
      display: none !important;
    }
    .print-shell {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      max-height: none !important;
      overflow: visible !important;
      background: #ffffff !important;
      color: #09090b !important;
      padding: ${opts.pageSize === "label" ? "2mm" : "0"} !important;
    }
    .print-shell * {
      max-height: none !important;
    }
    table {
      width: 100%;
      page-break-inside: auto;
    }
    tr, .print-avoid-break {
      page-break-inside: avoid;
      break-inside: avoid;
    }
  `;
  iframeDoc.head.appendChild(printStyle);

  const cloned = element.cloneNode(true) as HTMLElement;
  cloned.querySelectorAll('.no-print, [data-no-print="true"], [data-slot="dialog-close"]').forEach((el) => el.remove());

  const wrapper = iframeDoc.createElement("div");
  wrapper.className = "light print-shell bg-white text-black";
  wrapper.setAttribute("dir", "rtl");
  wrapper.appendChild(cloned);
  iframeDoc.body.appendChild(wrapper);

  try {
    if (iframeDoc.fonts?.ready) {
      await Promise.race([
        iframeDoc.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    }
  } catch {
    /* ignore font readiness failures */
  }

  await new Promise<void>((resolve) => {
    if (typeof iframeWin.requestAnimationFrame === "function") {
      iframeWin.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });

  const cleanup = () => {
    try {
      iframe.remove();
    } catch {
      /* ignore */
    }
  };
  iframeWin.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(cleanup, 60_000);

  const prevTitle = document.title;
  document.title = safeTitle;
  try {
    iframeWin.focus();
    iframeWin.print();
  } finally {
    document.title = prevTitle;
  }

  return true;
}

/**
 * خروجی استاندارد اکسل RTL با ساختار عنوان، متادیتا، سرستون‌ها و ردیف‌های جمع
 */
export async function exportStructuredExcel(spec: StructuredExcelSpec): Promise<void> {
  const XLSX = await import("xlsx");
  const aoa: Array<Array<string | number>> = [];

  aoa.push([spec.title]);
  if (spec.subtitle) {
    aoa.push([spec.subtitle]);
  }
  if (spec.meta && spec.meta.length > 0) {
    aoa.push([]);
    for (const [label, value] of spec.meta) {
      aoa.push([label, value ?? "—"]);
    }
  }

  aoa.push([]);
  aoa.push(spec.columns.map((c) => c.header));

  for (const row of spec.rows) {
    aoa.push(
      spec.columns.map((c) => {
        const val = row[c.key];
        return val === null || val === undefined ? "—" : val;
      }),
    );
  }

  if (spec.summaryRows && spec.summaryRows.length > 0) {
    aoa.push([]);
    for (const [label, value] of spec.summaryRows) {
      aoa.push([label, value ?? "—"]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!views"] = [{ RTL: true }];

  const colCount = Math.max(2, spec.columns.length);
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } }];
  ws["!cols"] = spec.columns.map((c, idx) => ({
    wch: c.width ?? (idx === 0 ? 28 : 18),
  }));

  const wb = XLSX.utils.book_new();
  const safeSheet = (spec.sheetName || spec.title || "گزارش")
    .replace(/[\\/*?:[\]]/g, " ")
    .trim()
    .slice(0, 31) || "گزارش";
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);

  XLSX.writeFile(wb, `${sanitizeExportFilename(spec.filename)}.xlsx`);
}

export interface SectionExportOptions {
  title: string;
  subtitle?: string;
  sectionTrail?: string;
  printedBy?: string;
  orientation?: "portrait" | "landscape";
}

function formatNowJalaliTimestamp(): string {
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toLocaleString("fa-IR");
  }
}

/**
 * چاپ یا خروجی PDF استاندارد A4 از محتوای بخش فعلی، همراه با سربرگ رسمی گزارش کاردو
 */
export async function exportSectionAsPdfOrPrint(
  container: HTMLElement | null,
  opts: SectionExportOptions,
): Promise<boolean> {
  if (typeof document === "undefined") return false;
  const target =
    container ??
    document.querySelector<HTMLElement>('[data-section-printable="true"]') ??
    document.querySelector<HTMLElement>("main");

  if (!target) {
    return printElementAsPdf(null, {
      title: opts.title,
      pageSize: "A4",
      orientation: opts.orientation ?? "portrait",
    });
  }

  const sheet = document.createElement("div");
  sheet.setAttribute("dir", "rtl");

  // سربرگ رسمی چاپی گزارش بخش
  const masthead = document.createElement("div");
  masthead.style.cssText =
    "display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:1.5px solid #18181b;padding-bottom:10px;margin-bottom:14px;font-family:inherit;";

  const rightBox = document.createElement("div");
  if (opts.sectionTrail) {
    const trail = document.createElement("div");
    trail.style.cssText = "font-size:11px;color:#52525b;margin-bottom:2px;";
    trail.textContent = `کاردو ERP · ${opts.sectionTrail}`;
    rightBox.appendChild(trail);
  }
  const heading = document.createElement("div");
  heading.style.cssText = "font-size:18px;font-weight:700;color:#09090b;";
  heading.textContent = opts.title;
  rightBox.appendChild(heading);

  if (opts.subtitle) {
    const sub = document.createElement("div");
    sub.style.cssText = "font-size:11.5px;color:#52525b;margin-top:2px;";
    sub.textContent = opts.subtitle;
    rightBox.appendChild(sub);
  }

  const leftBox = document.createElement("div");
  leftBox.style.cssText =
    "text-align:left;font-size:11px;color:#3f3f46;line-height:1.6;white-space:nowrap;";
  const dateLine = document.createElement("div");
  dateLine.textContent = `تاریخ گزارش: ${formatNowJalaliTimestamp()}`;
  leftBox.appendChild(dateLine);
  if (opts.printedBy) {
    const userLine = document.createElement("div");
    userLine.textContent = `کاربر: ${opts.printedBy}`;
    leftBox.appendChild(userLine);
  }

  masthead.appendChild(rightBox);
  masthead.appendChild(leftBox);
  sheet.appendChild(masthead);

  const bodyClone = target.cloneNode(true) as HTMLElement;
  bodyClone
    .querySelectorAll(
      '[data-page-header="true"], .no-print, [data-no-print="true"], [role="dialog"]',
    )
    .forEach((el) => el.remove());

  sheet.appendChild(bodyClone);

  return printElementAsPdf(sheet, {
    title: `کاردو-${opts.title}`,
    pageSize: "A4",
    orientation: opts.orientation ?? "portrait",
    marginMm: 10,
  });
}

const ACTION_COLUMN_TITLES = new Set([
  "",
  "عملیات",
  "اقدام",
  "اقدامات",
  "ابزار",
  "مدیریت",
  "ویرایش",
  "چاپ",
]);

function resolvePrintableContainer(container?: HTMLElement | null): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return (
    container ??
    document.querySelector<HTMLElement>('[data-section-printable="true"]') ??
    document.querySelector<HTMLElement>("main")
  );
}

/**
 * بررسی وجود جدول یا فرم داده‌ای قابل استخراج به اکسل در نمای فعلی صفحه
 */
export function hasVisibleDataTable(container?: HTMLElement | null): boolean {
  const target = resolvePrintableContainer(container);
  if (!target) return false;
  return Array.from(target.querySelectorAll("table")).some(
    (tbl) => tbl.querySelectorAll("tbody tr").length > 0,
  );
}

function extractMainVisibleTable(container?: HTMLElement | null): {
  columns: StructuredExcelColumn[];
  rows: Array<Record<string, string | number>>;
} | null {
  const target = resolvePrintableContainer(container);
  if (!target) return null;

  const tables = Array.from(target.querySelectorAll("table")).filter(
    (tbl) => tbl.querySelectorAll("tbody tr").length > 0,
  );
  if (tables.length === 0) return null;

  // بزرگ‌ترین جدول داده‌ای صفحه را به عنوان جدول اصلی گزارش انتخاب می‌کنیم
  const mainTable = tables.sort(
    (a, b) =>
      b.querySelectorAll("tbody tr").length -
      a.querySelectorAll("tbody tr").length,
  )[0]!;

  const headerCells = Array.from(mainTable.querySelectorAll("thead th"));
  const bodyRows = Array.from(mainTable.querySelectorAll("tbody tr"));

  const keptIndices: number[] = [];
  const columns: StructuredExcelColumn[] = [];

  if (headerCells.length > 0) {
    headerCells.forEach((th, idx) => {
      const text = (th.textContent ?? "").replace(/\s+/g, " ").trim();
      if (ACTION_COLUMN_TITLES.has(text)) return;
      keptIndices.push(idx);
      columns.push({
        header: text || `ستون ${idx + 1}`,
        key: `col_${idx}`,
        width: idx === 0 ? 24 : 18,
      });
    });
  } else {
    const firstRowCells = Array.from(bodyRows[0]?.querySelectorAll("td") ?? []);
    firstRowCells.forEach((_, idx) => {
      keptIndices.push(idx);
      columns.push({
        header: `ستون ${idx + 1}`,
        key: `col_${idx}`,
        width: 18,
      });
    });
  }

  if (columns.length === 0) return null;

  const rows: Array<Record<string, string | number>> = [];
  for (const tr of bodyRows) {
    const cells = Array.from(tr.querySelectorAll("td"));
    if (cells.length <= 1 && cells[0]?.hasAttribute("colspan")) {
      continue; // ردیف وضعیت خالی مثل «موردی یافت نشد»
    }
    const rowRecord: Record<string, string | number> = {};
    let hasValue = false;
    for (const colIdx of keptIndices) {
      const cell = cells[colIdx];
      const text = (cell?.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) hasValue = true;
      rowRecord[`col_${colIdx}`] = text || "—";
    }
    if (hasValue) {
      rows.push(rowRecord);
    }
  }

  if (rows.length === 0) return null;
  return { columns, rows };
}

/**
 * استخراج خودکار جداول قابل‌مشاهده در بخش فعلی و تولید فایل اکسل راست‌به‌چپ (.xlsx)
 * خروجی: تعداد ردیف‌های صادرشده (۰ یعنی جدولی با داده در صفحه یافت نشد)
 */
export async function exportVisibleTablesToExcel(
  container: HTMLElement | null,
  opts: { title: string; subtitle?: string; filename?: string },
): Promise<number> {
  const extracted = extractMainVisibleTable(container);
  if (!extracted) return 0;

  await exportStructuredExcel({
    filename: opts.filename || `کاردو-${opts.title}`,
    sheetName: opts.title,
    title: opts.title,
    subtitle: opts.subtitle,
    meta: [["تاریخ استخراج", formatNowJalaliTimestamp()]],
    columns: extracted.columns,
    rows: extracted.rows,
  });

  return extracted.rows.length;
}

/**
 * کپی مستقیم داده‌های جدول قابل‌مشاهده به کلیپ‌بورد (با فرمت Tab-Separated برای چسباندن در اکسل)
 */
export async function copyVisibleTableToClipboard(
  container?: HTMLElement | null,
): Promise<number> {
  const extracted = extractMainVisibleTable(container);
  if (!extracted || typeof navigator === "undefined" || !navigator.clipboard) {
    return 0;
  }

  const headerLine = extracted.columns.map((c) => c.header).join("\t");
  const dataLines = extracted.rows.map((row) =>
    extracted.columns
      .map((c) => String(row[c.key] ?? "").replace(/\t|\r?\n/g, " "))
      .join("\t"),
  );
  await navigator.clipboard.writeText([headerLine, ...dataLines].join("\n"));
  return extracted.rows.length;
}
