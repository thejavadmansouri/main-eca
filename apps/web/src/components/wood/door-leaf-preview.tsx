"use client";

/**
 * پیش‌نمای لنگهٔ درب کابینت — دو نما از یک مدل هندسی (DesignBuild):
 *
 * ۱. «نمای مشتری»: جنس و جهت رگه، بازتاب فلز، شفافیت شیشه و حجم قاب
 *    (گرادیان SVG سبک؛ بدون Three.js — موتور حجم‌دار لازم نیست چون نما
 *    دوبعدیِ رو‌به‌رو برای فروشنده کافی است و روی گوشی ضعیف هم روان است).
 * ۲. «نمای اندازه‌دار»: خطوط اندازه با نقاط ابتدا/انتها، گام محور تا محور
 *    و فاصلهٔ آزاد شیار با برچسب جدا، پهنای قاب چپ/راست.
 *
 * لمس شیار/شیشه/لبه → مقطع جانبی همان ناحیه باز می‌شود.
 */

import * as React from "react";

import { grooveMetrics } from "@/lib/design-library/door-row";
import type { DesignBuild, GeomPrimitive } from "@/lib/design-library/types";
import { cn } from "@/lib/utils";
import { CrossSectionPreview, fitToReference, primitiveElement } from "./design-preview";

export type DoorPreviewMode = "CUSTOMER" | "DIMENSIONED";
export type DoorRegion = "FRAME" | "PANEL" | "GLASS" | "GROOVE" | "EDGE" | "HARDWARE";

export const REGION_LABELS: Record<DoorRegion, string> = {
  FRAME: "قاب",
  PANEL: "پنل وسط",
  GLASS: "شیشه و نشیمن",
  GROOVE: "شیارها",
  EDGE: "لبه و دوربری",
  HARDWARE: "یراق و سوراخ",
};

function hasAssembledFrame(build: DesignBuild): boolean {
  return build.parts.some((p) => p.key === "stile-left" || p.key === "rail-top");
}

function isGlassDoor(build: DesignBuild): boolean {
  return build.parts.some((p) => p.category === "GLASS");
}

/** نگاشت هر primitve به ناحیهٔ قابل انتخاب روی طرح */
export function regionOfPrimitive(p: GeomPrimitive, build: DesignBuild): DoorRegion | null {
  if (p.layer === "GROOVE") return "GROOVE";
  if (p.layer === "HOLE") return "HARDWARE";
  if (p.layer === "POCKET") return isGlassDoor(build) ? "GLASS" : "FRAME";
  if (p.layer === "OUTLINE") return "EDGE";
  if (p.layer === "INNER") return isGlassDoor(build) ? "GLASS" : "PANEL";
  return null;
}

export function DoorLeafPreview({
  build,
  mode,
  selectedRegion,
  onSelectRegion,
  className,
  referenceSize,
  showCrossSection = true,
}: {
  build: DesignBuild;
  mode: DoorPreviewMode;
  selectedRegion?: DoorRegion | null;
  onSelectRegion?: (region: DoorRegion | null) => void;
  className?: string;
  referenceSize?: { widthMm: number; heightMm: number };
  showCrossSection?: boolean;
}) {
  const uid = React.useId().replace(/[:]/g, "");
  const W = Math.max(1, build.geometry.widthMm);
  const H = Math.max(1, build.geometry.heightMm);
  const b = {
    left: Number(build.params.borderLeft ?? build.params.frameWidth ?? 0),
    top: Number(build.params.borderTop ?? build.params.frameWidth ?? 0),
    right: Number(build.params.borderRight ?? build.params.frameWidth ?? 0),
    bottom: Number(build.params.borderBottom ?? build.params.frameWidth ?? 0),
  };
  const framed = hasAssembledFrame(build) || build.style === "SHAKER_CNC" || build.style === "DOUBLE_FRAME";
  const glass = isGlassDoor(build);
  const gm = grooveMetrics(build);
  const material = build.materials[0];
  const baseColor = material?.displayColor ?? "#efe2cc";
  const grain = material?.grain ?? "VERTICAL";
  const gloss = material?.glossLevel ?? "MATTE";
  const veneer = material?.coatingType === "WOOD_VENEER" || material?.core === "WOOD";
  const steel = String(build.params.steelStripColor ?? "NONE");
  const cornerR = Number(build.params.cornerRadius ?? 0);

  const fit = referenceSize ? fitToReference(build.geometry, referenceSize) : null;
  const frameW = referenceSize?.widthMm ?? W;
  const frameH = referenceSize?.heightMm ?? H;
  const drawW = fit?.drawW ?? W;
  const drawH = fit?.drawH ?? H;
  const drawX = fit?.x ?? 0;
  const drawY = fit?.y ?? 0;

  const dim = mode === "DIMENSIONED";
  const padX = dim ? Math.max(92, frameW * 0.19) : 8;
  const padY = dim ? Math.max(88, frameH * 0.17) : 8;
  const fs = Math.max(20, Math.min(34, frameW / 20));

  const inner = framed
    ? { x: b.left, y: b.top, w: Math.max(1, W - b.left - b.right), h: Math.max(1, H - b.top - b.bottom) }
    : { x: 0, y: 0, w: W, h: H };

  const pick = (region: DoorRegion) => (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelectRegion?.(selectedRegion === region ? null : region);
  };
  const regionProps = (region: DoorRegion) =>
    onSelectRegion
      ? {
          className: cn("cursor-pointer", selectedRegion === region && "opacity-90"),
          onClick: pick(region),
          "data-region": region,
        }
      : {};

  const leafShape = (fill: string, extra?: Record<string, unknown>) =>
    cornerR > 0 && cornerR < Math.min(W, H) / 2 ? (
      <rect x={0} y={0} width={W} height={H} rx={cornerR} ry={cornerR} fill={fill} {...extra} />
    ) : (
      <rect x={0} y={0} width={W} height={H} fill={fill} {...extra} />
    );

  // مقطع جانبی ناحیهٔ انتخاب‌شده
  const sections = (build.geometry.crossSections ?? []).filter((s) => {
    if (selectedRegion === "GROOVE") return s.kind === "GROOVE";
    if (selectedRegion === "GLASS") return s.kind === "GLASS_SEAT";
    if (selectedRegion === "EDGE") return s.kind === "MITER_EDGE";
    return false;
  });

  return (
    <div className={cn("space-y-2", className)}>
      <svg
        viewBox={`${-padX} ${-padY * 0.4} ${frameW + padX + 20} ${frameH + padY + 16}`}
        role="img"
        aria-label={`پیش‌نمای ${build.nameFa} — ${mode === "CUSTOMER" ? "نمای مشتری" : "نمای اندازه‌دار"}`}
        className="w-full rounded-xl bg-[#f4efe6] dark:bg-[#2a2620]"
        preserveAspectRatio="xMidYMid meet"
        onClick={() => onSelectRegion?.(null)}
      >
        <defs>
          {/* رگهٔ چوب */}
          <pattern id={`grain-${uid}`} width={veneer ? 26 : 14} height={veneer ? 90 : 60} patternUnits="userSpaceOnUse" patternTransform={grain === "HORIZONTAL" ? "rotate(90)" : undefined}>
            <rect width="100%" height="100%" fill="transparent" />
            <path d={`M 4 0 Q 7 ${veneer ? 30 : 20} 4 ${veneer ? 60 : 40} T 5 ${veneer ? 90 : 60}`} stroke="#00000022" strokeWidth={veneer ? 1.6 : 0.8} fill="none" />
            <path d={`M 11 0 Q 8 ${veneer ? 25 : 15} 12 ${veneer ? 55 : 35} T 10 ${veneer ? 90 : 60}`} stroke="#ffffff33" strokeWidth={veneer ? 1.1 : 0.6} fill="none" />
          </pattern>
          {/* حجم قاب: روشنایی بالا-چپ، سایه پایین-راست */}
          <linearGradient id={`bevel-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
            <stop offset="45%" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id={`gloss-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={gloss === "GLOSS" ? 0.5 : gloss === "SATIN" ? 0.22 : 0.06} />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`steel-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={steel === "GOLD" ? "#b8860b" : "#9ca3af"} />
            <stop offset="45%" stopColor={steel === "GOLD" ? "#f5d76e" : "#f3f4f6"} />
            <stop offset="100%" stopColor={steel === "GOLD" ? "#8a6508" : "#6b7280"} />
          </linearGradient>
          <linearGradient id={`glass-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#dff3f8" stopOpacity="0.75" />
            <stop offset="50%" stopColor="#bfe4ee" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#a9d6e3" stopOpacity="0.65" />
          </linearGradient>
        </defs>

        {referenceSize ? (
          <rect x={0} y={0} width={frameW} height={frameH} fill="#efe9dd" stroke="#d6cbb8" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ) : null}

        <g transform={fit ? `translate(${drawX} ${drawY}) scale(${fit.scale})` : undefined}>
          {/* بدنهٔ لنگه + متریال */}
          {leafShape(baseColor, { ...regionProps("EDGE"), stroke: "#3f3f46", strokeWidth: 1.6, vectorEffect: "non-scaling-stroke" })}
          {leafShape(`url(#grain-${uid})`, { pointerEvents: "none" })}

          {/* حجم قاب مونتاژی */}
          {framed ? (
            <g {...regionProps("FRAME")}>
              <rect x={0} y={0} width={W} height={b.top} fill={baseColor} stroke="#00000030" strokeWidth={0.8} />
              <rect x={0} y={H - b.bottom} width={W} height={b.bottom} fill={baseColor} stroke="#00000030" strokeWidth={0.8} />
              <rect x={0} y={b.top} width={b.left} height={inner.h} fill={baseColor} stroke="#00000030" strokeWidth={0.8} />
              <rect x={W - b.right} y={b.top} width={b.right} height={inner.h} fill={baseColor} stroke="#00000030" strokeWidth={0.8} />
              <rect x={0} y={0} width={W} height={H} fill={`url(#bevel-${uid})`} pointerEvents="none" />
              <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill="none" stroke="#00000045" strokeWidth={1.4} />
            </g>
          ) : null}

          {/* پنل یا شیشه */}
          {glass ? (
            <g {...regionProps("GLASS")}>
              <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill={`url(#glass-${uid})`} stroke="#0284c7" strokeWidth={1} />
              <line x1={inner.x + inner.w * 0.15} y1={inner.y + inner.h * 0.85} x2={inner.x + inner.w * 0.45} y2={inner.y + inner.h * 0.12} stroke="#ffffff" strokeOpacity="0.55" strokeWidth={Math.max(3, inner.w * 0.03)} />
              <line x1={inner.x + inner.w * 0.3} y1={inner.y + inner.h * 0.9} x2={inner.x + inner.w * 0.55} y2={inner.y + inner.h * 0.2} stroke="#ffffff" strokeOpacity="0.3" strokeWidth={Math.max(1.5, inner.w * 0.012)} />
            </g>
          ) : framed ? (
            <g {...regionProps("PANEL")}>
              <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill={build.parts.find((p) => p.key === "panel")?.material.displayColor ?? baseColor} />
              <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill={`url(#grain-${uid})`} pointerEvents="none" />
              <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill="none" stroke="#00000035" strokeWidth={1.2} />
            </g>
          ) : null}

          {/* شیارها از هندسهٔ واقعی مدل */}
          <g {...regionProps("GROOVE")}>
            {build.geometry.primitives
              .filter((p) => p.layer === "GROOVE")
              .map((p, i) => primitiveElement(p, i, {}))}
            {/* ناحیهٔ لمس بزرگ‌تر برای شیار */}
            {gm
              ? gm.axes.map((axis, i) =>
                  gm.direction === "V" ? (
                    <rect key={`hit-${i}`} x={axis - Math.max(6, gm.widthMm)} y={gm.startMm ?? 0} width={Math.max(12, gm.widthMm * 2)} height={H - (gm.startMm ?? 0) - (gm.endMm ?? 0)} fill="transparent" />
                  ) : (
                    <rect key={`hit-${i}`} x={gm.startMm ?? 0} y={axis - Math.max(6, gm.widthMm)} width={W - (gm.startMm ?? 0) - (gm.endMm ?? 0)} height={Math.max(12, gm.widthMm * 2)} fill="transparent" />
                  ),
                )
              : null}
          </g>

          {/* نوار استیل */}
          {steel !== "NONE" ? (
            <rect
              x={Number(build.params.steelStripOffsetMm ?? W * 0.2)}
              y={b.top}
              width={Number(build.params.steelStripWidthMm ?? 10)}
              height={inner.h}
              fill={`url(#steel-${uid})`}
              stroke="#00000040"
              strokeWidth={0.6}
              {...regionProps("FRAME")}
            />
          ) : null}

          {/* یراق: گازور و دستگیره */}
          <g {...regionProps("HARDWARE")}>
            {(() => {
              const hw = build.parts.find((p) => p.key === "leaf")?.hardwareSpec;
              if (!hw) return null;
              const hingeX = hw.swing === "LEFT" ? 22.5 : W - 22.5;
              const count = hw.hingeCount ?? 2;
              const cups = Array.from({ length: count }, (_, i) => H * ((i + 1) / (count + 1)));
              return (
                <>
                  {cups.map((y, i) => (
                    <g key={`h-${i}`}>
                      <circle cx={hingeX} cy={y} r={17.5} fill="#dc262614" stroke="#dc2626" strokeWidth={1.6} strokeDasharray="4 3" />
                      <circle cx={hingeX} cy={y} r={2.5} fill="#dc2626" />
                      {dim && i === 0 ? (
                        <text
                          x={hw.swing === "LEFT" ? hingeX + 26 : hingeX - 26}
                          y={y + 4}
                          direction="ltr"
                          textAnchor={hw.swing === "LEFT" ? "start" : "end"}
                          fontSize={fs * 0.58}
                          fontWeight="700"
                          fill="#b91c1c"
                        >
                          Ø35
                        </text>
                      ) : null}
                    </g>
                  ))}
                  {hw.handleType === "TWO_HOLE" ? (
                    (() => {
                      const handleX = hw.swing === "LEFT" ? W - (hw.handleEdgeOffsetMm ?? 35) : hw.handleEdgeOffsetMm ?? 35;
                      const y1 = H / 2 - (hw.handleCCMm ?? 128) / 2;
                      const y2 = H / 2 + (hw.handleCCMm ?? 128) / 2;
                      return (
                        <>
                          <line x1={handleX} y1={y1} x2={handleX} y2={y2} stroke="#1e293b" strokeWidth={Math.max(4, W * 0.01)} strokeLinecap="round" />
                          <circle cx={handleX} cy={y1} r={4} fill="#0f172a" />
                          <circle cx={handleX} cy={y2} r={4} fill="#0f172a" />
                        </>
                      );
                    })()
                  ) : null}
                </>
              );
            })()}
          </g>

          {/* براقیت نهایی */}
          {leafShape(`url(#gloss-${uid})`, { pointerEvents: "none" })}

          {/* خطوط اندازهٔ نما */}
          {dim ? (
            <g pointerEvents="none" fontFamily="inherit">
              {/* عرض کل */}
              <line x1={0} y1={H + 24} x2={W} y2={H + 24} stroke="#475569" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
              <line x1={0} y1={H + 14} x2={0} y2={H + 34} stroke="#475569" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
              <line x1={W} y1={H + 14} x2={W} y2={H + 34} stroke="#475569" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
              <text x={W / 2} y={H + 52} textAnchor="middle" fontSize={fs} fontWeight="700" fill="#0f172a">عرض {Math.round(W)} mm</text>
              {/* ارتفاع کل */}
              <line x1={-24} y1={0} x2={-24} y2={H} stroke="#475569" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
              <line x1={-34} y1={0} x2={-14} y2={0} stroke="#475569" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
              <line x1={-34} y1={H} x2={-14} y2={H} stroke="#475569" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />
              <text x={-42} y={H / 2} textAnchor="middle" fontSize={fs} fontWeight="700" fill="#0f172a" transform={`rotate(-90 ${-42} ${H / 2})`}>ارتفاع {Math.round(H)} mm</text>

              {/* پهنای قاب چپ و راست */}
              {framed ? (
                <>
                  <line x1={0} y1={-16} x2={b.left} y2={-16} stroke="#6d28d9" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                  <text x={b.left / 2} y={-25} textAnchor="middle" fontSize={fs * 0.78} fontWeight="700" fill="#6d28d9">قاب چپ {Math.round(b.left)}</text>
                  <line x1={W - b.right} y1={-16} x2={W} y2={-16} stroke="#6d28d9" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                  <text x={W - b.right / 2} y={-25} textAnchor="middle" fontSize={fs * 0.78} fontWeight="700" fill="#6d28d9">قاب راست {Math.round(b.right)}</text>
                </>
              ) : null}

              {/* اندازه‌های شیار: گام محور تا محور و فاصلهٔ آزاد، با نقاط ابتدا/انتها */}
              {gm && gm.count > 0 ? (
                <>
                  {gm.axes.map((axis, i) => (
                    <g key={`axis-${i}`}>
                      {gm.direction === "V" ? (
                        <>
                          <circle cx={axis} cy={gm.startMm ?? 0} r={3.2} fill="#b45309" />
                          <circle cx={axis} cy={H - (gm.endMm ?? 0)} r={3.2} fill="#b45309" />
                        </>
                      ) : (
                        <>
                          <circle cx={gm.startMm ?? 0} cy={axis} r={3.2} fill="#b45309" />
                          <circle cx={W - (gm.endMm ?? 0)} cy={axis} r={3.2} fill="#b45309" />
                        </>
                      )}
                    </g>
                  ))}
                  {gm.pitchMm != null && gm.axes.length > 1 ? (
                    gm.direction === "V" ? (
                      <>
                        <line x1={gm.axes[0]} y1={(gm.startMm ?? 0) + 18} x2={gm.axes[1]} y2={(gm.startMm ?? 0) + 18} stroke="#b45309" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                        <text x={(gm.axes[0] + gm.axes[1]) / 2} y={(gm.startMm ?? 0) + 12} textAnchor="middle" fontSize={fs * 0.8} fill="#b45309">گام محور تا محور {gm.pitchMm}</text>
                        {gm.freeGapMm != null ? (
                          <text x={(gm.axes[0] + gm.axes[1]) / 2} y={(gm.startMm ?? 0) + 34} textAnchor="middle" fontSize={fs * 0.75} fill="#92400e">فاصلهٔ آزاد {gm.freeGapMm} (عرض شیار {gm.widthMm})</text>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <line x1={(gm.startMm ?? 0) + 18} y1={gm.axes[0]} x2={(gm.startMm ?? 0) + 18} y2={gm.axes[1]} stroke="#b45309" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                        <text x={(gm.startMm ?? 0) + 24} y={(gm.axes[0] + gm.axes[1]) / 2} fontSize={fs * 0.8} fill="#b45309">گام {gm.pitchMm}</text>
                        {gm.freeGapMm != null ? (
                          <text x={(gm.startMm ?? 0) + 24} y={(gm.axes[0] + gm.axes[1]) / 2 + fs} fontSize={fs * 0.75} fill="#92400e">آزاد {gm.freeGapMm}</text>
                        ) : null}
                      </>
                    )
                  ) : null}
                  {/* فاصلهٔ ابتدا/انتها از لبه */}
                  {gm.direction === "V" && gm.axes.length ? (
                    <>
                      <line x1={gm.axes[0] + 10} y1={0} x2={gm.axes[0] + 10} y2={gm.startMm ?? 0} stroke="#0369a1" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      <text x={gm.axes[0] + 14} y={(gm.startMm ?? 0) / 2} fontSize={fs * 0.7} fill="#0369a1">شروع {gm.startMm}</text>
                      <line x1={gm.axes[0] + 10} y1={H - (gm.endMm ?? 0)} x2={gm.axes[0] + 10} y2={H} stroke="#0369a1" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      <text x={gm.axes[0] + 14} y={H - (gm.endMm ?? 0) / 2} fontSize={fs * 0.7} fill="#0369a1">پایان {gm.endMm}</text>
                    </>
                  ) : null}
                </>
              ) : null}
            </g>
          ) : null}
        </g>

        {referenceSize ? (
          <text x={frameW / 2} y={frameH + padY * 0.55} textAnchor="middle" fontSize={Math.max(11, frameW / 50)} fill="#9a8b75">
            مقیاس درب کابینت استاندارد {referenceSize.widthMm}×{referenceSize.heightMm} — ابعاد واقعی در برچسب
          </text>
        ) : null}
      </svg>

      {showCrossSection && selectedRegion && sections.length ? (
        <CrossSectionPreview sections={sections} />
      ) : null}
      {showCrossSection && selectedRegion && !sections.length ? (
        <p className="rounded-lg border bg-muted/20 p-2 text-[11px] text-muted-foreground">
          {selectedRegion === "GROOVE"
            ? "مقطع شیار پس از تعیین عمق در پروفایل فنی نمایش داده می‌شود؛ عمق از روی عکس حدس زده نمی‌شود."
            : selectedRegion === "EDGE"
              ? "برای این لبه فارسی‌بر تعریف نشده است."
              : "مقطع جانبی برای این ناحیه تعریف نشده است."}
        </p>
      ) : null}
    </div>
  );
}