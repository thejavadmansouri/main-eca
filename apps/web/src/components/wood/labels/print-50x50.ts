import { sanitizeExportFilename } from "@/lib/document-export";

export const THERMAL_50X50_PRINT_CSS = `
  @page {
    size: 50mm 50mm;
    margin: 0;
  }
  html, body {
    background: #ffffff !important;
    color: #000000 !important;
    margin: 0 !important;
    padding: 0 !important;
    width: 50mm !important;
    height: auto !important;
    overflow: visible !important;
    direction: rtl !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .no-print, [data-no-print="true"], [data-slot="dialog-close"] {
    display: none !important;
  }
  .piece-label-50-sheet {
    display: block !important;
    padding: 0 !important;
    margin: 0 !important;
    gap: 0 !important;
  }
  .piece-label-50-page {
    width: 50mm !important;
    height: 50mm !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: hidden !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    break-after: page !important;
    page-break-after: always !important;
  }
  .piece-label-50-page:last-child {
    break-after: auto !important;
    page-break-after: auto !important;
  }
`;

/**
 * چاپ لیبل‌های ۵۰×۵۰ میلی‌متر در مرورگر با تنظیم دقیق `@page { size: 50mm 50mm; margin: 0 }`.
 * هر لیبل در صفحهٔ مستقل ۵۰×۵۰ چاپ می‌شود.
 */
export async function print50x50LabelsElement(
  element: HTMLElement | null,
  title = "kardo-labels-50x50",
): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  const safeTitle = sanitizeExportFilename(title);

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
  iframe.setAttribute("data-print-frame", "50x50");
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
  iframeDoc.write(
    '<!DOCTYPE html><html dir="rtl" lang="fa"><head><meta charset="utf-8" /></head><body></body></html>',
  );
  iframeDoc.close();
  iframeDoc.title = safeTitle;

  const styleNodes = document.head.querySelectorAll('link[rel="stylesheet"], style');
  styleNodes.forEach((node) => {
    try {
      iframeDoc.head.appendChild(node.cloneNode(true));
    } catch {
      /* ignore cross-origin stylesheet errors */
    }
  });

  const printStyle = iframeDoc.createElement("style");
  printStyle.textContent = THERMAL_50X50_PRINT_CSS;
  iframeDoc.head.appendChild(printStyle);

  const cloned = element.cloneNode(true) as HTMLElement;
  cloned.querySelectorAll('.no-print, [data-no-print="true"], [data-slot="dialog-close"]').forEach((el) => el.remove());

  const wrapper = iframeDoc.createElement("div");
  wrapper.className = "light bg-white text-black";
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
