"use client";

import * as React from "react";

import type { CrossSectionSpec, DesignGeometry, GeomPrimitive } from "@/lib/design-library/types";
import { cn } from "@/lib/utils";

const STROKE: Record<GeomPrimitive["layer"], string> = {
  OUTLINE: "#3f3f46",
  INNER: "#78716c",
  GROOVE: "#b45309",
  POCKET: "#0284c7",
  HOLE: "#dc2626",
  DISPLAY: "#a8a29e",
};

function arcPath(p: Extract<GeomPrimitive, { kind: "arc" }>, steps = 48): string {
  const from = (p.startDeg * Math.PI) / 180;
  const to = (p.endDeg * Math.PI) / 180;
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    points.push([p.cx + p.r * Math.cos(a), p.cy + p.r * Math.sin(a)]);
  }
  return points.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
}

export function primitiveElement(
  p: GeomPrimitive,
  index: number,
  opts: {
    partKey?: string;
    selectedSlotKey?: string | null;
    onSelectSlot?: (slotKey: string) => void;
  },
) {
  const isSelected = Boolean(p.slotKey && opts.selectedSlotKey === p.slotKey);
  const stroke = isSelected && p.layer === "OUTLINE" ? "#7c3aed" : STROKE[p.layer] ?? "#a8a29e";
  const dash = p.layer === "DISPLAY" ? "4 3" : undefined;
  const clickable = Boolean(p.slotKey && opts.onSelectSlot);
  const common = {
    stroke,
    strokeWidth: isSelected && p.layer === "OUTLINE" ? 3 : p.layer === "OUTLINE" ? 2 : 1.3,
    fill: p.kind === "rect" && p.fill ? p.fill : "none",
    strokeDasharray: dash,
    vectorEffect: "non-scaling-stroke" as const,
    "data-layer": p.layer,
    "data-part": opts.partKey,
    "data-slot": p.slotKey,
    className: clickable ? "cursor-pointer transition-opacity hover:opacity-90" : undefined,
    onClick: clickable
      ? (e: React.MouseEvent) => {
          e.stopPropagation();
          if (p.slotKey) opts.onSelectSlot?.(p.slotKey);
        }
      : undefined,
  };
  if (p.kind === "rect") {
    return <rect key={index} x={p.x} y={p.y} width={p.w} height={p.h} {...common} />;
  }
  if (p.kind === "line") {
    return <line key={index} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} {...common} />;
  }
  if (p.kind === "circle") {
    return <circle key={index} cx={p.cx} cy={p.cy} r={p.r} {...common} />;
  }
  if (p.kind === "arc") {
    return <path key={index} d={arcPath(p)} {...common} />;
  }
  const points = p.points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  return <polyline key={index} points={points} {...common} fill="none" />;
}

export function CrossSectionPreview({ sections }: { sections: CrossSectionSpec[] }) {
  if (!sections.length) return null;
  const unique = sections.filter(
    (s, idx) => sections.findIndex((o) => o.kind === s.kind && o.title === s.title) === idx,
  );
  return (
    <div className="mt-2 space-y-1.5 rounded-lg border bg-muted/20 p-2 text-[11px]">
      <p className="font-bold text-foreground">مقطع دوبعدی (شیار / نشیمن شیشه / فارسیبر)</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {unique.map((sec, idx) => {
          const T = Math.max(12, sec.thicknessMm || 18);
          return (
            <div key={idx} className="rounded border bg-background p-2">
              <p className="mb-1 text-[10px] font-semibold text-muted-foreground">{sec.title}</p>
              <svg viewBox="0 0 180 54" className="h-12 w-full" aria-label={sec.title}>
                {sec.kind === "GROOVE" && (
                  <>
                    <path d="M 15 12 H 75 V 26 H 105 V 12 H 165 V 42 H 15 Z" fill="#e7d6b8" stroke="#3f3f46" strokeWidth="1.5" />
                    <text x="90" y="23" textAnchor="middle" fontSize="8" fill="#b45309">
                      {sec.widthMm ?? 6}×{sec.depthMm != null ? `${sec.depthMm}mm` : "عمق؟"}
                    </text>
                    <text x="172" y="30" textAnchor="middle" fontSize="8" fill="#475569">
                      {T}mm
                    </text>
                  </>
                )}
                {sec.kind === "GLASS_SEAT" && (
                  <>
                    <path d="M 15 12 H 110 V 26 H 145 V 42 H 15 Z" fill="#e7d6b8" stroke="#3f3f46" strokeWidth="1.5" />
                    <rect x="112" y="15" width="52" height="10" fill="#bae6fd" stroke="#0284c7" strokeWidth="1.2" />
                    <text x="138" y="23" textAnchor="middle" fontSize="7.5" fill="#0369a1">
                      شیشه {sec.glassThicknessMm ?? 6}mm
                    </text>
                    <text x="62" y="36" textAnchor="middle" fontSize="8" fill="#475569">
                      پاکت {sec.widthMm ?? 12}mm
                    </text>
                  </>
                )}
                {sec.kind === "MITER_EDGE" && (
                  <>
                    <polygon points="15,12 165,12 135,42 15,42" fill="#e7d6b8" stroke="#3f3f46" strokeWidth="1.5" />
                    <text x="85" y="29" textAnchor="middle" fontSize="8" fill="#475569">
                      فارسی ۴۵° ({sec.measureFrom === "SHORT_TIP" ? "نوک کوتاه" : "نوک بلند"})
                    </text>
                  </>
                )}
              </svg>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * قاب مرجع یکسان برای پیشنمایشها: تمام مدلها (درب، ستون، یونیت) با مقیاس ثابت
 * «درب کابینت استاندارد» دیده میشوند تا سایزها یکدست و قابل مقایسه باشند.
 * ابعاد واقعی مدلها تغییری نمیکند و در برچسب پیشنمایش نشان داده میشود.
 */
export const STANDARD_CABINET_DOOR_REF = { widthMm: 600, heightMm: 720 } as const;

export function fitToReference(
  geometry: DesignGeometry,
  ref: { widthMm: number; heightMm: number },
) {
  const W = Math.max(1, geometry.widthMm);
  const H = Math.max(1, geometry.heightMm);
  const scale = Math.min(ref.widthMm / W, ref.heightMm / H);
  const drawW = W * scale;
  const drawH = H * scale;
  return {
    scale,
    x: (ref.widthMm - drawW) / 2,
    y: (ref.heightMm - drawH) / 2,
    drawW,
    drawH,
  };
}

export function DesignPreview({
  geometry,
  className,
  ariaLabel = "پیشنمایش مدل",
  showDimensions = true,
  showCrossSection = false,
  fill,
  selectedSlotKey,
  onSelectSlot,
  referenceSize,
}: {
  geometry: DesignGeometry;
  className?: string;
  ariaLabel?: string;
  showDimensions?: boolean;
  showCrossSection?: boolean;
  fill?: string;
  selectedSlotKey?: string | null;
  onSelectSlot?: (slotKey: string) => void;
  referenceSize?: { widthMm: number; heightMm: number };
}) {
  const realW = Math.max(1, geometry.widthMm);
  const realH = Math.max(1, geometry.heightMm);
  const frameW = referenceSize?.widthMm ?? realW;
  const frameH = referenceSize?.heightMm ?? realH;
  const fit = referenceSize ? fitToReference(geometry, referenceSize) : null;
  const drawnW = fit?.drawW ?? realW;
  const drawnH = fit?.drawH ?? realH;
  const drawnX = fit?.x ?? 0;
  const drawnY = fit?.y ?? 0;

  const padX = showDimensions ? Math.max(45, frameW * 0.08) : 6;
  const padY = showDimensions ? Math.max(45, frameH * 0.08) : 6;
  const dimFont = Math.max(18, frameW / 26);

  return (
    <div>
      <svg
        viewBox={`${-padX} ${-10} ${frameW + padX + 16} ${frameH + padY + 12}`}
        role="img"
        aria-label={ariaLabel}
        className={cn("max-h-[420px] w-full bg-[#fbf7ef]", className)}
        preserveAspectRatio="xMidYMid meet"
      >
        {referenceSize ? (
          <rect
            x={0}
            y={0}
            width={frameW}
            height={frameH}
            fill="#efe9dd"
            stroke="#d6cbb8"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        <g transform={fit ? `translate(${drawnX} ${drawnY}) scale(${fit.scale})` : undefined}>
          <rect x={0} y={0} width={realW} height={realH} fill={fill ?? "#f6efe2"} />
          {geometry.primitives.map((p, i) =>
            primitiveElement(p, i, { selectedSlotKey, onSelectSlot }),
          )}
        </g>
        {showDimensions ? (
          <>
            <line
              x1={drawnX}
              y1={drawnY + drawnH + 14}
              x2={drawnX + drawnW}
              y2={drawnY + drawnH + 14}
              stroke="#64748b"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={drawnX + drawnW / 2}
              y={drawnY + drawnH + 32}
              textAnchor="middle"
              fontSize={dimFont}
              fill="#334155"
            >
              {Math.round(realW)} mm
            </text>
            <line
              x1={drawnX - 14}
              y1={drawnY}
              x2={drawnX - 14}
              y2={drawnY + drawnH}
              stroke="#64748b"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={drawnX - 22}
              y={drawnY + drawnH / 2}
              textAnchor="middle"
              fontSize={dimFont}
              fill="#334155"
              transform={`rotate(-90 ${drawnX - 22} ${drawnY + drawnH / 2})`}
            >
              {Math.round(realH)} mm
            </text>
            {referenceSize ? (
              <text
                x={frameW / 2}
                y={frameH - 8}
                textAnchor="middle"
                fontSize={Math.max(12, frameW / 45)}
                fill="#9a8b75"
              >
                مقیاس درب کابینت استاندارد {referenceSize.widthMm}×{referenceSize.heightMm}
              </text>
            ) : null}
          </>
        ) : null}
      </svg>
      {showCrossSection && geometry.crossSections?.length ? (
        <CrossSectionPreview sections={geometry.crossSections} />
      ) : null}
    </div>
  );
}

export function DesignPreviewSkeleton() {
  return <div className="aspect-[4/5] w-full animate-pulse rounded-lg bg-muted" />;
}
