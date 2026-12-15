"use client";

import * as React from "react";
import {
  formatDimLtr,
  type LabelDrawingSpec,
  type LabelFeatureItem,
} from "@/lib/label-drawing";

export interface CncPartDrawingProps {
  spec: LabelDrawingSpec;
  ariaLabel?: string;
  /** عرض ظرف رسم روی لیبل بر حسب میلی‌متر */
  boxWidthMm?: number;
  /** ارتفاع ظرف رسم روی لیبل بر حسب میلی‌متر */
  boxHeightMm?: number;
  className?: string;
}

const DIM_TEXT_STYLE: React.CSSProperties = {
  fontFamily:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
  fontFeatureSettings: '"ss01" 0',
  fontVariantNumeric: "tabular-nums",
  direction: "ltr",
  unicodeBidi: "bidi-override",
};

const DIM_FONT_SIZE = 19; // ~5.4pt در مقیاس 1mm = 10 واحد SVG
const MIN_STROKE = 2.5; // 0.25mm ایمن برای چاپ حرارتی ۲۰۳ DPI

function arcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  steps = 32,
): string {
  const from = (startDeg * Math.PI) / 180;
  const to = (endDeg * Math.PI) / 180;
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(" ");
}

function HorizontalDim({
  x1,
  x2,
  anchorY,
  dimY,
  label,
  textSide,
  dataDim,
  align = "center",
}: {
  x1: number;
  x2: number;
  anchorY: number;
  dimY: number;
  label: string;
  textSide: "top" | "bottom";
  dataDim: string;
  align?: "center" | "left" | "right";
}) {
  const a = Math.min(x1, x2);
  const b = Math.max(x1, x2);
  const span = b - a;
  const narrow = span < 26;
  const arrowLen = 6;
  const arrowHalfH = 2.6;

  const textX =
    align === "left"
      ? a - 3
      : align === "right"
        ? b + 3
        : (a + b) / 2;
  const textAnchor =
    align === "left" ? "end" : align === "right" ? "start" : "middle";
  const textY = textSide === "top" ? dimY - 5 : dimY + 18;
  const extDir = dimY < anchorY ? -1 : 1;

  return (
    <g data-dim={dataDim}>
      <line
        x1={a}
        y1={anchorY + extDir * 2}
        x2={a}
        y2={dimY + extDir * 4}
        stroke="#000000"
        strokeWidth={MIN_STROKE}
      />
      <line
        x1={b}
        y1={anchorY + extDir * 2}
        x2={b}
        y2={dimY + extDir * 4}
        stroke="#000000"
        strokeWidth={MIN_STROKE}
      />
      {narrow ? (
        <>
          <line
            x1={a - 8}
            y1={dimY}
            x2={b + 8}
            y2={dimY}
            stroke="#000000"
            strokeWidth={MIN_STROKE}
          />
          <polygon
            points={`${a},${dimY} ${a - arrowLen},${dimY - arrowHalfH} ${a - arrowLen},${dimY + arrowHalfH}`}
            fill="#000000"
          />
          <polygon
            points={`${b},${dimY} ${b + arrowLen},${dimY - arrowHalfH} ${b + arrowLen},${dimY + arrowHalfH}`}
            fill="#000000"
          />
        </>
      ) : (
        <>
          <line
            x1={a}
            y1={dimY}
            x2={b}
            y2={dimY}
            stroke="#000000"
            strokeWidth={MIN_STROKE}
          />
          <polygon
            points={`${a},${dimY} ${a + arrowLen},${dimY - arrowHalfH} ${a + arrowLen},${dimY + arrowHalfH}`}
            fill="#000000"
          />
          <polygon
            points={`${b},${dimY} ${b - arrowLen},${dimY - arrowHalfH} ${b - arrowLen},${dimY + arrowHalfH}`}
            fill="#000000"
          />
        </>
      )}
      <text
        x={textX}
        y={textY}
        textAnchor={textAnchor}
        fontSize={DIM_FONT_SIZE}
        fontWeight={700}
        fill="#000000"
        style={DIM_TEXT_STYLE}
      >
        {label}
      </text>
    </g>
  );
}

function VerticalDim({
  y1,
  y2,
  anchorX,
  dimX,
  label,
  textSide,
  dataDim,
  rotateText = true,
}: {
  y1: number;
  y2: number;
  anchorX: number;
  dimX: number;
  label: string;
  textSide: "left" | "right";
  dataDim: string;
  rotateText?: boolean;
}) {
  const a = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  const span = b - a;
  const narrow = span < 26;
  const arrowLen = 6;
  const arrowHalfW = 2.6;
  const extDir = dimX < anchorX ? -1 : 1;

  const midY = (a + b) / 2;
  const textX = textSide === "left" ? dimX - 7 : dimX + 16;

  return (
    <g data-dim={dataDim}>
      <line
        x1={anchorX + extDir * 2}
        y1={a}
        x2={dimX + extDir * 4}
        y2={a}
        stroke="#000000"
        strokeWidth={MIN_STROKE}
      />
      <line
        x1={anchorX + extDir * 2}
        y1={b}
        x2={dimX + extDir * 4}
        y2={b}
        stroke="#000000"
        strokeWidth={MIN_STROKE}
      />
      {narrow ? (
        <>
          <line
            x1={dimX}
            y1={a - 8}
            x2={dimX}
            y2={b + 8}
            stroke="#000000"
            strokeWidth={MIN_STROKE}
          />
          <polygon
            points={`${dimX},${a} ${dimX - arrowHalfW},${a - arrowLen} ${dimX + arrowHalfW},${a - arrowLen}`}
            fill="#000000"
          />
          <polygon
            points={`${dimX},${b} ${dimX - arrowHalfW},${b + arrowLen} ${dimX + arrowHalfW},${b + arrowLen}`}
            fill="#000000"
          />
        </>
      ) : (
        <>
          <line
            x1={dimX}
            y1={a}
            x2={dimX}
            y2={b}
            stroke="#000000"
            strokeWidth={MIN_STROKE}
          />
          <polygon
            points={`${dimX},${a} ${dimX - arrowHalfW},${a + arrowLen} ${dimX + arrowHalfW},${a + arrowLen}`}
            fill="#000000"
          />
          <polygon
            points={`${dimX},${b} ${dimX - arrowHalfW},${b - arrowLen} ${dimX + arrowHalfW},${b - arrowLen}`}
            fill="#000000"
          />
        </>
      )}
      {rotateText ? (
        <text
          x={textX}
          y={midY}
          textAnchor="middle"
          fontSize={DIM_FONT_SIZE}
          fontWeight={700}
          fill="#000000"
          transform={`rotate(-90 ${textX} ${midY})`}
          style={DIM_TEXT_STYLE}
        >
          {label}
        </text>
      ) : (
        <text
          x={textSide === "left" ? dimX - 5 : dimX + 5}
          y={midY + 6}
          textAnchor={textSide === "left" ? "end" : "start"}
          fontSize={DIM_FONT_SIZE}
          fontWeight={700}
          fill="#000000"
          style={DIM_TEXT_STYLE}
        >
          {label}
        </text>
      )}
    </g>
  );
}

function renderGrooveTypeMarkers(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  grooveType: LabelDrawingSpec["grooveType"],
  keyPrefix: string,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 16) return null;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  if (grooveType === "V") {
    const flare = 3.2;
    const wing = 3.2;
    return (
      <g key={`${keyPrefix}-vmark`}>
        <polyline
          points={`${(x1 + ux * flare + nx * wing).toFixed(1)},${(y1 + uy * flare + ny * wing).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)} ${(x1 + ux * flare - nx * wing).toFixed(1)},${(y1 + uy * flare - ny * wing).toFixed(1)}`}
          fill="none"
          stroke="#000000"
          strokeWidth={MIN_STROKE}
        />
        <polyline
          points={`${(x2 - ux * flare + nx * wing).toFixed(1)},${(y2 - uy * flare + ny * wing).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${(x2 - ux * flare - nx * wing).toFixed(1)},${(y2 - uy * flare - ny * wing).toFixed(1)}`}
          fill="none"
          stroke="#000000"
          strokeWidth={MIN_STROKE}
        />
      </g>
    );
  }

  if (grooveType === "U") {
    const r = 2.4;
    const sx = x1 + nx * r;
    const sy = y1 + ny * r;
    const ex = x1 - nx * r;
    const ey = y1 - ny * r;
    const sx2 = x2 + nx * r;
    const sy2 = y2 + ny * r;
    const ex2 = x2 - nx * r;
    const ey2 = y2 - ny * r;
    return (
      <g key={`${keyPrefix}-umark`}>
        <path
          d={`M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 0 0 ${ex.toFixed(1)} ${ey.toFixed(1)}`}
          fill="none"
          stroke="#000000"
          strokeWidth={MIN_STROKE}
        />
        <path
          d={`M ${sx2.toFixed(1)} ${sy2.toFixed(1)} A ${r} ${r} 0 0 1 ${ex2.toFixed(1)} ${ey2.toFixed(1)}`}
          fill="none"
          stroke="#000000"
          strokeWidth={MIN_STROKE}
        />
      </g>
    );
  }

  if (grooveType === "flat") {
    const cap = 2.8;
    return (
      <g key={`${keyPrefix}-flatmark`}>
        <line
          x1={x1 - nx * cap}
          y1={y1 - ny * cap}
          x2={x1 + nx * cap}
          y2={y1 + ny * cap}
          stroke="#000000"
          strokeWidth={MIN_STROKE}
        />
        <line
          x1={x2 - nx * cap}
          y1={y2 - ny * cap}
          x2={x2 + nx * cap}
          y2={y2 + ny * cap}
          stroke="#000000"
          strokeWidth={MIN_STROKE}
        />
      </g>
    );
  }

  return null;
}

/**
 * نقشهٔ دوبعدی تک‌رنگ (فقط سیاه و سفید خالص) قطعه CNC با خطوط اندازهٔ دقیق
 * جهت چاپ روی لیبل حرارتی ۵۰×۵۰ میلی‌متر.
 */
export function CncPartDrawing({
  spec,
  ariaLabel,
  boxWidthMm = 26,
  boxHeightMm = 34,
  className,
}: CncPartDrawingProps) {
  const patternId = React.useId().replace(/:/g, "");
  const vbW = Math.round(boxWidthMm * 10);
  const vbH = Math.round(boxHeightMm * 10);

  const W = Math.max(1, spec.outline.widthMm);
  const H = Math.max(1, spec.outline.heightMm);

  const hasGrooveTop =
    spec.grooveDirection === "V" &&
    spec.grooveAnchorsMm != null &&
    (spec.edgeMarginMm != null || spec.pitchMm != null);
  const hasGrooveRight =
    (spec.grooveDirection === "H" &&
      spec.grooveAnchorsMm != null &&
      (spec.edgeMarginMm != null || spec.pitchMm != null)) ||
    (spec.grooveDirection === "V" &&
      spec.endMarginMm != null &&
      spec.endMarginMm > 0);
  const hasFrameTop = Boolean(spec.frameOffsets && spec.frameOffsets.leftMm >= 0.5);
  const hasFrameRight = Boolean(spec.frameOffsets && spec.frameOffsets.topMm >= 0.5);
  const hasGrooveHInsetTop = Boolean(
    spec.grooveDirection === "H" && spec.endMarginMm != null && spec.endMarginMm > 0,
  );

  const needsTop = hasGrooveTop || hasFrameTop || hasGrooveHInsetTop;
  const needsRight = hasGrooveRight || hasFrameRight;

  const padLeft = 40;
  const padBottom = 38;
  const hasTopStagger =
    hasGrooveTop &&
    spec.pitchMm != null &&
    spec.grooveAnchorsMm != null &&
    spec.edgeMarginMm != null;
  const padTop = needsTop ? (hasTopStagger ? 52 : 38) : 12;
  const padRight = needsRight ? (spec.grooveDirection === "H" && spec.pitchMm != null ? 62 : 46) : 12;

  const availW = Math.max(40, vbW - padLeft - padRight);
  const availH = Math.max(40, vbH - padTop - padBottom);
  const scale = Math.min(availW / W, availH / H);
  const drawW = W * scale;
  const drawH = H * scale;
  const originX = padLeft + (availW - drawW) / 2;
  const originY = padTop + (availH - drawH) / 2;

  const tx = (xMm: number) => originX + xMm * scale;
  const ty = (yMm: number) => originY + yMm * scale;

  const renderFeature = (f: LabelFeatureItem, index: number) => {
    if (f.primitiveKind === "line") {
      const x1 = tx(f.x1);
      const y1 = ty(f.y1);
      const x2 = tx(f.x2);
      const y2 = ty(f.y2);
      const gType = f.grooveType ?? spec.grooveType;
      const strokeWidth = f.bitDiameterMm
        ? Math.max(2.8, Math.min(5.5, f.bitDiameterMm * scale))
        : 3.0;
      const lineCap = gType === "U" ? "round" : "butt";
      return (
        <React.Fragment key={f.id || `feat-${index}`}>
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#000000"
            strokeWidth={strokeWidth}
            strokeLinecap={lineCap}
            data-feature-kind={f.kind}
          />
          {f.kind === "groove"
            ? renderGrooveTypeMarkers(x1, y1, x2, y2, gType, f.id || `feat-${index}`)
            : null}
        </React.Fragment>
      );
    }

    if (f.primitiveKind === "rect") {
      const rx = tx(f.x);
      const ry = ty(f.y);
      const rw = f.w * scale;
      const rh = f.h * scale;
      return (
        <rect
          key={f.id || `feat-${index}`}
          x={rx}
          y={ry}
          width={rw}
          height={rh}
          fill={f.kind === "pocket" ? `url(#cnc-pocket-hatch-${patternId})` : "none"}
          stroke="#000000"
          strokeWidth={3.0}
          data-feature-kind={f.kind}
        />
      );
    }

    if (f.primitiveKind === "circle") {
      const cx = tx(f.cx);
      const cy = ty(f.cy);
      const r = Math.max(2.5, f.r * scale);
      const arm = r + 2.5;
      return (
        <g key={f.id || `feat-${index}`} data-feature-kind={f.kind}>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#000000"
            strokeWidth={2.8}
          />
          <line
            x1={cx - arm}
            y1={cy}
            x2={cx + arm}
            y2={cy}
            stroke="#000000"
            strokeWidth={MIN_STROKE}
          />
          <line
            x1={cx}
            y1={cy - arm}
            x2={cx}
            y2={cy + arm}
            stroke="#000000"
            strokeWidth={MIN_STROKE}
          />
        </g>
      );
    }

    if (f.primitiveKind === "arc") {
      return (
        <path
          key={f.id || `feat-${index}`}
          d={arcPath(tx(f.cx), ty(f.cy), f.r * scale, f.startDeg, f.endDeg)}
          fill="none"
          stroke="#000000"
          strokeWidth={3.0}
          data-feature-kind={f.kind}
        />
      );
    }

    const pts = f.points
      .map(([px, py]) => `${tx(px).toFixed(1)},${ty(py).toFixed(1)}`)
      .join(" ");
    if (f.closed) {
      return (
        <polygon
          key={f.id || `feat-${index}`}
          points={pts}
          fill={f.kind === "pocket" ? `url(#cnc-pocket-hatch-${patternId})` : "none"}
          stroke="#000000"
          strokeWidth={3.0}
          data-feature-kind={f.kind}
        />
      );
    }
    return (
      <polyline
        key={f.id || `feat-${index}`}
        points={pts}
        fill="none"
        stroke="#000000"
        strokeWidth={3.0}
        data-feature-kind={f.kind}
      />
    );
  };

  const renderOutline = () => {
    const outlines = spec.outline.primitives;
    if (!outlines.length) {
      return (
        <rect
          x={originX}
          y={originY}
          width={drawW}
          height={drawH}
          fill="#ffffff"
          stroke="#000000"
          strokeWidth={3.5}
          data-feature-kind="outline"
        />
      );
    }

    return outlines.map((p, idx) => {
      if (p.kind === "rect") {
        return (
          <rect
            key={p.id || `out-${idx}`}
            x={tx(p.x)}
            y={ty(p.y)}
            width={p.w * scale}
            height={p.h * scale}
            fill="#ffffff"
            stroke="#000000"
            strokeWidth={3.5}
            data-feature-kind="outline"
          />
        );
      }
      if (p.kind === "polyline") {
        const pts = p.points
          .map(([px, py]) => `${tx(px).toFixed(1)},${ty(py).toFixed(1)}`)
          .join(" ");
        return p.closed !== false ? (
          <polygon
            key={p.id || `out-${idx}`}
            points={pts}
            fill="#ffffff"
            stroke="#000000"
            strokeWidth={3.5}
            data-feature-kind="outline"
          />
        ) : (
          <polyline
            key={p.id || `out-${idx}`}
            points={pts}
            fill="none"
            stroke="#000000"
            strokeWidth={3.5}
            data-feature-kind="outline"
          />
        );
      }
      return null;
    });
  };

  const renderPlacementDimensions = () => {
    const dims: React.ReactNode[] = [];

    // ۱. ابعاد جایگذاری شیارهای عمودی
    if (spec.grooveDirection === "V" && spec.grooveAnchorsMm) {
      const g1 = spec.grooveAnchorsMm.firstCrossMm;
      const g2 = spec.grooveAnchorsMm.secondCrossMm;
      const g1X = tx(g1);
      const anchorY = ty(spec.grooveAnchorsMm.alongStartMm);

      if (spec.edgeMarginMm != null && spec.edgeMarginMm > 0) {
        const edgeX = spec.edgeAnchorSide === "END" ? originX + drawW : originX;
        const marginSpan = Math.abs(g1X - edgeX);
        dims.push(
          <HorizontalDim
            key="dim-v-margin"
            x1={edgeX}
            x2={g1X}
            anchorY={originY}
            dimY={originY - 13}
            label={formatDimLtr(spec.edgeMarginMm)}
            textSide="top"
            dataDim="margin"
            align={marginSpan < 26 ? "left" : "center"}
          />,
        );
      }

      if (spec.pitchMm != null && g2 != null) {
        const g2X = tx(g2);
        const pitchSpan = Math.abs(g2X - g1X);
        const marginClose = spec.edgeMarginMm != null && Math.abs(g1X - originX) < 42;
        const staggerY = marginClose || pitchSpan < 28 ? originY - 27 : originY - 13;
        dims.push(
          <HorizontalDim
            key="dim-v-pitch"
            x1={g1X}
            x2={g2X}
            anchorY={anchorY}
            dimY={staggerY}
            label={formatDimLtr(spec.pitchMm)}
            textSide="top"
            dataDim="pitch"
          />,
        );
      }

      if (spec.endMarginMm != null && spec.endMarginMm > 0) {
        const endY = ty(spec.grooveAnchorsMm.alongStartMm);
        dims.push(
          <VerticalDim
            key="dim-v-end-margin"
            y1={originY}
            y2={endY}
            anchorX={originX + drawW}
            dimX={originX + drawW + 13}
            label={formatDimLtr(spec.endMarginMm)}
            textSide="right"
            dataDim="end-margin"
            rotateText={false}
          />,
        );
      }
    }

    // ۲. ابعاد جایگذاری شیارهای افقی
    if (spec.grooveDirection === "H" && spec.grooveAnchorsMm) {
      const g1 = spec.grooveAnchorsMm.firstCrossMm;
      const g2 = spec.grooveAnchorsMm.secondCrossMm;
      const g1Y = ty(g1);
      const anchorX = tx(spec.grooveAnchorsMm.alongEndMm);

      if (spec.edgeMarginMm != null && spec.edgeMarginMm > 0) {
        const edgeY = spec.edgeAnchorSide === "END" ? originY + drawH : originY;
        dims.push(
          <VerticalDim
            key="dim-h-margin"
            y1={edgeY}
            y2={g1Y}
            anchorX={originX + drawW}
            dimX={originX + drawW + 13}
            label={formatDimLtr(spec.edgeMarginMm)}
            textSide="right"
            dataDim="margin"
            rotateText={false}
          />,
        );
      }

      if (spec.pitchMm != null && g2 != null) {
        const g2Y = ty(g2);
        dims.push(
          <VerticalDim
            key="dim-h-pitch"
            y1={g1Y}
            y2={g2Y}
            anchorX={anchorX}
            dimX={originX + drawW + 29}
            label={formatDimLtr(spec.pitchMm)}
            textSide="right"
            dataDim="pitch"
            rotateText={false}
          />,
        );
      }

      if (spec.endMarginMm != null && spec.endMarginMm > 0) {
        const endX = tx(spec.grooveAnchorsMm.alongStartMm);
        dims.push(
          <HorizontalDim
            key="dim-h-end-margin"
            x1={originX}
            x2={endX}
            anchorY={originY}
            dimY={originY - 13}
            label={formatDimLtr(spec.endMarginMm)}
            textSide="top"
            dataDim="end-margin"
          />,
        );
      }
    }

    // ۳. ابعاد حاشیه قاب / پاکت
    if (spec.frameOffsets) {
      const { leftMm, topMm, rightMm } = spec.frameOffsets;
      if (leftMm >= 0.5) {
        dims.push(
          <HorizontalDim
            key="dim-frame-left"
            x1={originX}
            x2={tx(leftMm)}
            anchorY={originY}
            dimY={originY - 13}
            label={formatDimLtr(leftMm)}
            textSide="top"
            dataDim="frame-left"
          />,
        );
      }
      if (rightMm >= 0.5 && Math.abs(rightMm - leftMm) > 0.5) {
        dims.push(
          <HorizontalDim
            key="dim-frame-right"
            x1={originX + drawW - rightMm * scale}
            x2={originX + drawW}
            anchorY={originY}
            dimY={originY - 13}
            label={formatDimLtr(rightMm)}
            textSide="top"
            dataDim="frame-right"
          />,
        );
      }
      if (topMm >= 0.5) {
        dims.push(
          <VerticalDim
            key="dim-frame-top"
            y1={originY}
            y2={ty(topMm)}
            anchorX={originX + drawW}
            dimX={originX + drawW + 13}
            label={formatDimLtr(topMm)}
            textSide="right"
            dataDim="frame-top"
            rotateText={false}
          />,
        );
      }
    }

    return dims;
  };

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      role="img"
      aria-label={ariaLabel ?? `نقشه دوبعدی ${formatDimLtr(W)}×${formatDimLtr(H)}`}
      data-testid="cnc-part-drawing"
      data-groove-type={spec.grooveType}
      shapeRendering="geometricPrecision"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{
        width: "100%",
        height: "100%",
        background: "#ffffff",
        display: "block",
        direction: "ltr",
      }}
    >
      <defs>
        <pattern
          id={`cnc-pocket-hatch-${patternId}`}
          width={24}
          height={24}
          patternUnits="userSpaceOnUse"
        >
          <rect x={0} y={0} width={24} height={24} fill="#ffffff" />
          <path
            d="M 0 24 L 24 0"
            fill="none"
            stroke="#000000"
            strokeWidth={MIN_STROKE}
          />
        </pattern>
      </defs>

      <rect x={0} y={0} width={vbW} height={vbH} fill="#ffffff" />

      {renderOutline()}
      {spec.features.map((feat, idx) => renderFeature(feat, idx))}

      {/* ابعاد کلی عرض و ارتفاع */}
      <HorizontalDim
        x1={originX}
        x2={originX + drawW}
        anchorY={originY + drawH}
        dimY={originY + drawH + 14}
        label={formatDimLtr(W)}
        textSide="bottom"
        dataDim="width"
      />
      <VerticalDim
        y1={originY}
        y2={originY + drawH}
        anchorX={originX}
        dimX={originX - 14}
        label={formatDimLtr(H)}
        textSide="left"
        dataDim="height"
      />

      {renderPlacementDimensions()}
    </svg>
  );
}
