"use client";

import * as React from "react";
import QRCode from "qrcode";

export interface QrCodeSvgProps {
  value: string;
  sizeMm?: number;
  className?: string;
}

/**
 * رندر هم‌زمان (Synchronous) و برداری QR Code فقط با رشتهٔ خام (سیاه/سفید مناسب پرینتر حرارتی).
 */
export function QrCodeSvg({ value, sizeMm = 18, className }: QrCodeSvgProps) {
  const raw = String(value ?? "").trim() || "UNKNOWN";

  const { size, pathData } = React.useMemo(() => {
    try {
      const qr = QRCode.create(raw, { errorCorrectionLevel: "M" });
      const modules = qr.modules;
      const n = modules.size;
      const parts: string[] = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (modules.data[r * n + c]) {
            parts.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }
      return { size: n, pathData: parts.join("") };
    } catch {
      return { size: 21, pathData: "" };
    }
  }, [raw]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`QR ${raw}`}
      data-qr-value={raw}
      shapeRendering="crispEdges"
      className={className}
      style={{
        width: `${sizeMm}mm`,
        height: `${sizeMm}mm`,
        background: "#ffffff",
        display: "block",
      }}
    >
      <rect x={0} y={0} width={size} height={size} fill="#ffffff" />
      {pathData ? <path d={pathData} fill="#000000" /> : null}
    </svg>
  );
}
