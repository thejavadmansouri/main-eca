"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Cpu,
  Image as ImageIcon,
  Layers,
  Ruler,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { extractLabelDrawingSpec } from "@/lib/label-drawing";
import { getPlusChoobDoorByCode } from "@/lib/plus-choob-catalog";
import type { DesignGeometry, GeomPrimitive } from "@/lib/design-library/types";
import { CncPartDrawing } from "../labels/CncPartDrawing";
import { CrossSectionPreview, DesignPreview } from "../design-preview";
import {
  buildDetailedCncPieceInfo,
  formatDefectReasonFa,
  getPieceWorkBadgeClasses,
  getPieceWorkLabelFa,
  getPieceWorkSvgColors,
  type CncPieceInput,
  type PieceWorkVisualState,
} from "./piece-work-state";
import type { VisualBoard } from "./piece-board-layout";

function renderScaledPrimitives(
  geometry: DesignGeometry,
  x: number,
  y: number,
  drawW: number,
  drawH: number,
  workState: PieceWorkVisualState,
) {
  const realW = Math.max(1, geometry.widthMm || drawW);
  const realH = Math.max(1, geometry.heightMm || drawH);
  const sx = drawW / realW;
  const sy = drawH / realH;

  const isDarkBg = workState === "DONE" || workState === "DEFECT";
  const layerColor: Record<GeomPrimitive["layer"], string> = isDarkBg
    ? {
        OUTLINE: "rgba(255,255,255,0.65)",
        INNER: "rgba(255,255,255,0.7)",
        GROOVE: "#fde047",
        POCKET: "#bae6fd",
        HOLE: "#fecaca",
        DISPLAY: "rgba(255,255,255,0.4)",
      }
    : {
        OUTLINE: "#475569",
        INNER: "#64748b",
        GROOVE: "#d97706",
        POCKET: "#0284c7",
        HOLE: "#dc2626",
        DISPLAY: "#94a3b8",
      };

  return (
    <g
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)})`}
      className="pointer-events-none"
    >
      {geometry.primitives
        .filter((p) => p.layer !== "OUTLINE")
        .slice(0, 60)
        .map((p, idx) => {
          const stroke = layerColor[p.layer] ?? "#d97706";
          const sw = p.layer === "GROOVE" ? 2.2 : 1.6;
          if (p.kind === "line") {
            return (
              <line
                key={idx}
                x1={p.x1}
                y1={p.y1}
                x2={p.x2}
                y2={p.y2}
                stroke={stroke}
                strokeWidth={sw}
                vectorEffect="non-scaling-stroke"
              />
            );
          }
          if (p.kind === "rect") {
            return (
              <rect
                key={idx}
                x={p.x}
                y={p.y}
                width={p.w}
                height={p.h}
                fill="none"
                stroke={stroke}
                strokeWidth={sw}
                vectorEffect="non-scaling-stroke"
              />
            );
          }
          if (p.kind === "circle") {
            return (
              <circle
                key={idx}
                cx={p.cx}
                cy={p.cy}
                r={p.r}
                fill="none"
                stroke={stroke}
                strokeWidth={sw}
                vectorEffect="non-scaling-stroke"
              />
            );
          }
          if (p.kind === "polyline") {
            return (
              <polyline
                key={idx}
                points={p.points.map(([px, py]) => `${px},${py}`).join(" ")}
                fill="none"
                stroke={stroke}
                strokeWidth={sw}
                vectorEffect="non-scaling-stroke"
              />
            );
          }
          return null;
        })}
    </g>
  );
}

/**
 * نقشه بصری تعاملی کل قطعات روی بورد تیره (دقیقاً به سبک و کیفیت نقشه ورق قسمت برش / SAW)
 * - رنگ هر قطعه زنده و ۳ حالته است: سفید (بدون کار)، سبز (انجام شد)، قرمز (دارای ایراد)
 * - خطوط نارنجی نوار PVC روی اضلاع، خطوط CNC / شیار / لولا و ابعاد واقعی روی هر قطعه نمایش داده می‌شود.
 */
export function InteractivePiecesBoardSvg<T extends CncPieceInput>({
  board,
  workStateById,
  selectedPieceId,
  hoveredPieceId,
  onHoverPiece,
  onClickPiece,
  zoom = 1,
  stationMode = "CNC",
  dataTestId = "cnc-board-svg",
}: {
  board: VisualBoard<T>;
  workStateById: Map<string, PieceWorkVisualState>;
  selectedPieceId: string | null;
  hoveredPieceId: string | null;
  onHoverPiece: (id: string | null) => void;
  onClickPiece: (piece: T) => void;
  zoom?: number;
  stationMode?: "CNC" | "EDGE" | "GENERAL";
  dataTestId?: string;
}) {
  const gridId = React.useId().replace(/:/g, "");

  return (
    <div className="overflow-auto rounded-2xl border border-border/70 bg-slate-950 p-3 shadow-inner max-h-[560px]">
      <div
        style={{
          width: `${zoom * 100}%`,
          minWidth: "100%",
          aspectRatio: `${board.boardWidth} / ${board.boardHeight}`,
          transition: "width 150ms ease",
          margin: "0 auto",
        }}
      >
        <svg
          data-testid={dataTestId}
          viewBox={`0 0 ${board.boardWidth} ${board.boardHeight}`}
          className="w-full h-full block select-none"
          role="img"
          aria-label={board.title}
        >
          <defs>
            <pattern
              id={`board-grid-${gridId}`}
              width="100"
              height="100"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 100 0 L 0 0 0 100"
                fill="none"
                stroke="#1e293b"
                strokeWidth="1.2"
              />
            </pattern>
          </defs>

          {/* زمینه تیره بورد کارگاهی */}
          <rect
            x="0"
            y="0"
            width={board.boardWidth}
            height={board.boardHeight}
            fill="#090d16"
          />
          <rect
            x="0"
            y="0"
            width={board.boardWidth}
            height={board.boardHeight}
            fill={`url(#board-grid-${gridId})`}
          />

          {/* کادر خط‌چین محدوده مفید میز */}
          {board.trimMm > 0 && (
            <rect
              x={board.trimMm}
              y={board.trimMm}
              width={Math.max(10, board.boardWidth - board.trimMm * 2)}
              height={Math.max(10, board.boardHeight - board.trimMm * 2)}
              fill="none"
              stroke="#334155"
              strokeWidth="2"
              strokeDasharray="12 10"
            />
          )}

          {/* رندر هر قطعه روی بورد */}
          {board.items.map((item) => {
            const { piece, slotNumber, x, y, drawW, drawH, rotated } = item;
            const workState = workStateById.get(piece.id) ?? "UNTOUCHED";
            const svgColors = getPieceWorkSvgColors(workState);
            const isSelected = selectedPieceId === piece.id;
            const isHovered = hoveredPieceId === piece.id;

            const rectFill =
              isHovered && workState === "UNTOUCHED" ? "#e0f2fe" : svgColors.fill;
            const rectStroke = isSelected
              ? "#38bdf8"
              : isHovered
                ? "#7dd3fc"
                : svgColors.stroke;

            // نوار لبه PVC روی اضلاع
            const drawTop = rotated ? Boolean(piece.edges?.left) : Boolean(piece.edges?.top);
            const drawBottom = rotated ? Boolean(piece.edges?.right) : Boolean(piece.edges?.bottom);
            const drawLeft = rotated ? Boolean(piece.edges?.top) : Boolean(piece.edges?.left);
            const drawRight = rotated ? Boolean(piece.edges?.bottom) : Boolean(piece.edges?.right);
            const pvcThickness =
              stationMode === "EDGE"
                ? Math.min(12, Math.max(5, Math.min(drawW, drawH) / 14))
                : Math.min(8, Math.max(3.5, Math.min(drawW, drawH) / 20));

            const minDim = Math.min(drawW, drawH);
            const titleSize = Math.min(28, Math.max(13, minDim / 9));
            const dimSize = Math.min(21, Math.max(11, minDim / 12));
            const badgeR = Math.min(22, Math.max(13, minDim / 11));

            const hasPrimitives = Boolean(
              piece.snapshot?.geometry?.primitives &&
                piece.snapshot.geometry.primitives.length > 0,
            );
            const hingeCount = Number(
              piece.snapshot?.hardwareSpec?.hingeCount ??
                piece.doorMeta?.doorControlSpecs?.hingeCount ??
                0,
            );
            const hasLiner = Boolean(
              piece.snapshot?.facadeDetails?.linerLed?.enabled || piece.doorMeta?.liner,
            );
            const hasMiter = Boolean(piece.hasMiter45 || piece.doorMeta?.miter);
            const cncOpsCount = Array.isArray(piece.snapshot?.cncOps)
              ? piece.snapshot.cncOps.length
              : 0;

            return (
              <g
                key={piece.id}
                data-testid={`board-piece-${piece.id}`}
                data-piece-work-state={workState}
                data-selected={isSelected ? "true" : "false"}
                onClick={() => onClickPiece(piece)}
                onMouseEnter={() => onHoverPiece(piece.id)}
                onMouseLeave={() => onHoverPiece(null)}
                className="cursor-pointer transition-opacity"
                style={{ opacity: isHovered ? 0.94 : 1 }}
              >
                {/* هاله انتخاب قطعه */}
                {isSelected && (
                  <rect
                    x={x - 6}
                    y={y - 6}
                    width={drawW + 12}
                    height={drawH + 12}
                    rx={6}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="5"
                    strokeDasharray="10 6"
                  />
                )}

                {/* بدنه اصلی قطعه: سفید = بدون کار، سبز = انجام شد، قرمز = دارای ایراد */}
                <rect
                  x={x}
                  y={y}
                  width={drawW}
                  height={drawH}
                  rx={4}
                  fill={rectFill}
                  stroke={rectStroke}
                  strokeWidth={isSelected ? 5 : isHovered ? 4 : 2.5}
                />

                {/* طرح هندسی واقعی CAD داخل قطعه (در صورت وجود) */}
                {hasPrimitives &&
                  piece.snapshot?.geometry &&
                  renderScaledPrimitives(
                    piece.snapshot.geometry,
                    x,
                    y,
                    drawW,
                    drawH,
                    workState,
                  )}

                {/* نشانگرهای فنی CNC (وقتی primitives کامل نیست ولی متادیتا موجود است) */}
                {!hasPrimitives && stationMode === "CNC" && (
                  <g className="pointer-events-none">
                    {/* قاب خط‌چین CNC */}
                    {cncOpsCount > 0 && drawW >= 140 && drawH >= 140 && (
                      <rect
                        x={x + Math.min(32, drawW * 0.12)}
                        y={y + Math.min(32, drawH * 0.12)}
                        width={Math.max(20, drawW - Math.min(64, drawW * 0.24))}
                        height={Math.max(20, drawH - Math.min(64, drawH * 0.24))}
                        fill="none"
                        stroke={workState === "UNTOUCHED" ? "#b45309" : "rgba(255,255,255,0.65)"}
                        strokeWidth="2.5"
                        strokeDasharray="10 6"
                      />
                    )}
                    {/* لاینر نوری */}
                    {hasLiner && (
                      <line
                        x1={x + drawW * 0.18}
                        y1={y + 18}
                        x2={x + drawW * 0.18}
                        y2={y + drawH - 18}
                        stroke={workState === "UNTOUCHED" ? "#d97706" : "#fde047"}
                        strokeWidth="5"
                        strokeDasharray="14 6"
                      />
                    )}
                    {/* کاسه لولا */}
                    {hingeCount > 0 &&
                      Array.from({ length: Math.min(hingeCount, 5) }).map((_, hIdx) => {
                        const cy =
                          y + ((hIdx + 1) / (Math.min(hingeCount, 5) + 1)) * drawH;
                        return (
                          <circle
                            key={hIdx}
                            cx={x + drawW - Math.min(26, drawW * 0.1)}
                            cy={cy}
                            r={Math.min(13, Math.max(6, minDim / 26))}
                            fill="none"
                            stroke={workState === "UNTOUCHED" ? "#dc2626" : "#fecaca"}
                            strokeWidth="2.5"
                          />
                        );
                      })}
                    {/* زاویه فارسی ۴۵ درجه */}
                    {hasMiter && (
                      <>
                        <line
                          x1={x}
                          y1={y + 26}
                          x2={x + 26}
                          y2={y}
                          stroke={workState === "UNTOUCHED" ? "#7c3aed" : "#e9d5ff"}
                          strokeWidth="3.5"
                        />
                        <line
                          x1={x + drawW - 26}
                          y1={y}
                          x2={x + drawW}
                          y2={y + 26}
                          stroke={workState === "UNTOUCHED" ? "#7c3aed" : "#e9d5ff"}
                          strokeWidth="3.5"
                        />
                      </>
                    )}
                  </g>
                )}

                {/* خطوط نوار PVC (نارنجی #f97316 مثل قسمت برش) */}
                {drawTop && (
                  <line
                    data-pvc-edge="top"
                    x1={x + 2}
                    y1={y + pvcThickness / 2}
                    x2={x + drawW - 2}
                    y2={y + pvcThickness / 2}
                    stroke="#f97316"
                    strokeWidth={pvcThickness}
                  />
                )}
                {drawBottom && (
                  <line
                    data-pvc-edge="bottom"
                    x1={x + 2}
                    y1={y + drawH - pvcThickness / 2}
                    x2={x + drawW - 2}
                    y2={y + drawH - pvcThickness / 2}
                    stroke="#f97316"
                    strokeWidth={pvcThickness}
                  />
                )}
                {drawLeft && (
                  <line
                    data-pvc-edge="left"
                    x1={x + pvcThickness / 2}
                    y1={y + 2}
                    x2={x + pvcThickness / 2}
                    y2={y + drawH - 2}
                    stroke="#f97316"
                    strokeWidth={pvcThickness}
                  />
                )}
                {drawRight && (
                  <line
                    data-pvc-edge="right"
                    x1={x + drawW - pvcThickness / 2}
                    y1={y + 2}
                    x2={x + drawW - pvcThickness / 2}
                    y2={y + drawH - 2}
                    stroke="#f97316"
                    strokeWidth={pvcThickness}
                  />
                )}

                {/* نشان شماره ردیف هماهنگ با جدول */}
                <g className="pointer-events-none">
                  <circle
                    cx={x + badgeR + 10}
                    cy={y + badgeR + 10}
                    r={badgeR}
                    fill={
                      workState === "DONE"
                        ? "#14532d"
                        : workState === "DEFECT"
                          ? "#7f1d1d"
                          : "#1e293b"
                    }
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x={x + badgeR + 10}
                    y={y + badgeR + 11}
                    fill="#ffffff"
                    fontSize={Math.max(12, badgeR * 0.95)}
                    fontWeight="bold"
                    fontFamily="monospace"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {slotNumber}
                  </text>
                </g>

                {/* برچسب نام، ابعاد واقعی و وضعیت قطعه داخل کادر */}
                {drawW >= 120 && drawH >= 90 && (
                  <g className="pointer-events-none">
                    <text
                      x={x + drawW / 2}
                      y={y + drawH / 2 - dimSize * 0.85}
                      fill={svgColors.text}
                      fontSize={titleSize}
                      fontWeight="bold"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {piece.name.length > 22 ? `${piece.name.slice(0, 21)}…` : piece.name}
                    </text>
                    <text
                      x={x + drawW / 2}
                      y={y + drawH / 2 + dimSize * 0.5}
                      fill={svgColors.subText}
                      fontSize={dimSize}
                      fontFamily="monospace"
                      fontWeight="bold"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {piece.width ?? "؟"}×{piece.height ?? "؟"}
                      {piece.thickness ? `×${piece.thickness}` : ""} mm
                    </text>
                    {drawH >= 150 && (
                      <text
                        x={x + drawW / 2}
                        y={y + drawH / 2 + dimSize * 1.95}
                        fill={svgColors.subText}
                        fontSize={Math.max(10, dimSize * 0.82)}
                        fontWeight="bold"
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        {workState === "DEFECT"
                          ? "⚠ دارای ایراد"
                          : workState === "DONE"
                            ? "✓ انجام شد"
                            : piece.barcode}
                      </text>
                    )}
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * عکس و نقشه فنی دوبعدی قطعه انتخاب‌شده (هم برای CNC و هم برای سایر ایستگاه‌ها مثل نوار لبه و رنگ)
 * - در صورت وجود کد مدل درب پلاس چوب، عکس واقعی مدل را نیز در کنار نقشه مهندسی نمایش می‌دهد.
 * - در صورت وجود هندسه CAD واقعی، نقشه دقیق `CncPartDrawing` / `DesignPreview` + مقطع دوبعدی را رسم می‌کند.
 * - در غیر این صورت نقشه فنی ابعادی با نوار PVC، جای لولا، شیار لاینر، فارسی ۴۵° و جهت رگه می‌سازد.
 */
export function PieceTechnicalVisual({
  piece,
  workState,
  stationMode = "CNC",
  defectReason,
  defectNotes,
  compact = false,
  zoom = 1,
  onZoomChange,
}: {
  piece: CncPieceInput;
  workState: PieceWorkVisualState;
  stationMode?: "CNC" | "EDGE" | "GENERAL";
  defectReason?: string | null;
  defectNotes?: string | null;
  compact?: boolean;
  zoom?: number;
  onZoomChange?: (next: number) => void;
}) {
  const cncInfo = React.useMemo(() => buildDetailedCncPieceInfo(piece), [piece]);

  const drawingSpec = React.useMemo(
    () => (piece.snapshot?.geometry ? extractLabelDrawingSpec(piece.snapshot) : null),
    [piece.snapshot],
  );

  const catalogDoor = React.useMemo(() => {
    const candidates = [
      piece.doorMeta?.doorModelCode,
      piece.doorSpec?.modelBadge,
      piece.snapshot?.templateCode,
    ];
    for (const code of candidates) {
      if (typeof code === "string" && code.trim()) {
        const match = getPlusChoobDoorByCode(code);
        if (match) return match;
      }
    }
    return null;
  }, [piece.doorMeta?.doorModelCode, piece.doorSpec?.modelBadge, piece.snapshot?.templateCode]);

  const hasCadPrimitives = Boolean(
    piece.snapshot?.geometry?.primitives && piece.snapshot.geometry.primitives.length > 0,
  );

  const wMm = Math.max(100, Number(piece.width) || 450);
  const hMm = Math.max(100, Number(piece.height) || 700);
  const tMm = Number(piece.thickness) || 18;

  const fillTint =
    workState === "DONE"
      ? "#ecfdf3"
      : workState === "DEFECT"
        ? "#fff1f2"
        : "#ffffff";
  const borderColor =
    workState === "DONE"
      ? "#16a34a"
      : workState === "DEFECT"
        ? "#dc2626"
        : "#334155";

  const hingeCount = Number(
    piece.snapshot?.hardwareSpec?.hingeCount ??
      piece.doorMeta?.doorControlSpecs?.hingeCount ??
      0,
  );
  const linerEnabled = Boolean(
    piece.snapshot?.facadeDetails?.linerLed?.enabled || piece.doorMeta?.liner,
  );
  const steelEnabled = Boolean(
    piece.snapshot?.facadeDetails?.steelStrip?.enabled || piece.doorMeta?.steelStrip,
  );
  const hasMiter45 = Boolean(piece.hasMiter45 || piece.doorMeta?.miter);

  const renderProceduralSvg = () => {
    // ابعاد نمایشی نرمالایزشده در viewBox
    const boxW = 360;
    const boxH = 260;
    const marginX = 72;
    const marginY = 46;
    const availW = boxW - marginX * 2;
    const availH = boxH - marginY * 2;
    const scale = Math.min(availW / wMm, availH / hMm);
    const rectW = Math.max(70, wMm * scale);
    const rectH = Math.max(54, hMm * scale);
    const rx = (boxW - rectW) / 2;
    const ry = (boxH - rectH) / 2;

    const topEdge = piece.edges?.top;
    const bottomEdge = piece.edges?.bottom;
    const leftEdge = piece.edges?.left;
    const rightEdge = piece.edges?.right;
    const edgeThick = stationMode === "EDGE" ? 8 : 5;

    const grain = String(
      piece.grainDirection ?? piece.snapshot?.material?.grain ?? "NONE",
    ).toUpperCase();

    return (
      <svg
        data-testid="piece-procedural-drawing-svg"
        viewBox={`0 0 ${boxW} ${boxH}`}
        className={cn(
          "w-full block select-none rounded-xl border border-black/[0.08] bg-[#0f172a]",
          compact ? "max-h-[190px]" : "max-h-[380px]",
        )}
        role="img"
        aria-label={`نقشه فنی ${piece.name}`}
      >
        <defs>
          <pattern
            id={`tech-grid-${piece.id}`}
            width="20"
            height="20"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1e293b" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect x="0" y="0" width={boxW} height={boxH} fill={`url(#tech-grid-${piece.id})`} />

        {/* بدنه قطعه با رنگ زنده ۳ حالته */}
        <rect
          x={rx}
          y={ry}
          width={rectW}
          height={rectH}
          rx={3}
          fill={fillTint}
          stroke={borderColor}
          strokeWidth={3}
        />

        {/* خطوط نوار لبه PVC نارنجی */}
        {topEdge && (
          <>
            <line
              x1={rx}
              y1={ry + edgeThick / 2}
              x2={rx + rectW}
              y2={ry + edgeThick / 2}
              stroke="#f97316"
              strokeWidth={edgeThick}
            />
            {!compact && (
              <text
                x={rx + rectW / 2}
                y={ry - 8}
                textAnchor="middle"
                fontSize="10"
                fontWeight="bold"
                fill="#fdba74"
              >
                بالا: {String(topEdge === true ? "PVC" : topEdge)}
              </text>
            )}
          </>
        )}
        {bottomEdge && (
          <>
            <line
              x1={rx}
              y1={ry + rectH - edgeThick / 2}
              x2={rx + rectW}
              y2={ry + rectH - edgeThick / 2}
              stroke="#f97316"
              strokeWidth={edgeThick}
            />
            {!compact && (
              <text
                x={rx + rectW / 2}
                y={ry + rectH + 14}
                textAnchor="middle"
                fontSize="10"
                fontWeight="bold"
                fill="#fdba74"
              >
                پایین: {String(bottomEdge === true ? "PVC" : bottomEdge)}
              </text>
            )}
          </>
        )}
        {leftEdge && (
          <>
            <line
              x1={rx + edgeThick / 2}
              y1={ry}
              x2={rx + edgeThick / 2}
              y2={ry + rectH}
              stroke="#f97316"
              strokeWidth={edgeThick}
            />
            {!compact && (
              <text
                x={rx - 10}
                y={ry + rectH / 2}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize="9.5"
                fontWeight="bold"
                fill="#fdba74"
              >
                چپ: {String(leftEdge === true ? "PVC" : leftEdge)}
              </text>
            )}
          </>
        )}
        {rightEdge && (
          <>
            <line
              x1={rx + rectW - edgeThick / 2}
              y1={ry}
              x2={rx + rectW - edgeThick / 2}
              y2={ry + rectH}
              stroke="#f97316"
              strokeWidth={edgeThick}
            />
            {!compact && (
              <text
                x={rx + rectW + 10}
                y={ry + rectH / 2}
                textAnchor="start"
                dominantBaseline="middle"
                fontSize="9.5"
                fontWeight="bold"
                fill="#fdba74"
              >
                راست: {String(rightEdge === true ? "PVC" : rightEdge)}
              </text>
            )}
          </>
        )}

        {/* الگوی CNC (قاب ابزار، شیار لاینر، استیل، کاسه لولا، فارسی ۴۵°) */}
        {stationMode === "CNC" && cncInfo.ops.length > 0 && (
          <rect
            x={rx + Math.min(18, rectW * 0.14)}
            y={ry + Math.min(18, rectH * 0.14)}
            width={Math.max(16, rectW - Math.min(36, rectW * 0.28))}
            height={Math.max(16, rectH - Math.min(36, rectH * 0.28))}
            fill="none"
            stroke="#d97706"
            strokeWidth="2"
            strokeDasharray="6 4"
          />
        )}
        {linerEnabled && (
          <line
            x1={rx + rectW * 0.22}
            y1={ry + 10}
            x2={rx + rectW * 0.22}
            y2={ry + rectH - 10}
            stroke="#f59e0b"
            strokeWidth="4"
            strokeDasharray="8 4"
          />
        )}
        {steelEnabled && (
          <line
            x1={rx + rectW * 0.78}
            y1={ry + 10}
            x2={rx + rectW * 0.78}
            y2={ry + rectH - 10}
            stroke="#0284c7"
            strokeWidth="3"
          />
        )}
        {hingeCount > 0 &&
          Array.from({ length: Math.min(hingeCount, 5) }).map((_, i) => {
            const cy = ry + ((i + 1) / (Math.min(hingeCount, 5) + 1)) * rectH;
            return (
              <g key={i}>
                <circle
                  cx={rx + rectW - 14}
                  cy={cy}
                  r={6.5}
                  fill="#fee2e2"
                  stroke="#dc2626"
                  strokeWidth="1.8"
                />
                <circle cx={rx + rectW - 14} cy={cy} r={1.8} fill="#dc2626" />
              </g>
            );
          })}
        {hasMiter45 && (
          <>
            <line x1={rx} y1={ry + 16} x2={rx + 16} y2={ry} stroke="#7c3aed" strokeWidth="2.5" />
            <line
              x1={rx + rectW - 16}
              y1={ry}
              x2={rx + rectW}
              y2={ry + 16}
              stroke="#7c3aed"
              strokeWidth="2.5"
            />
          </>
        )}

        {/* فلش جهت رگه چوب */}
        {(grain === "VERTICAL" || grain === "LENGTHWISE") && (
          <g stroke="#64748b" strokeWidth="1.5" opacity="0.75">
            <line x1={rx + rectW / 2} y1={ry + 14} x2={rx + rectW / 2} y2={ry + rectH - 14} />
            <polygon
              points={`${rx + rectW / 2},${ry + 10} ${rx + rectW / 2 - 4},${ry + 18} ${rx + rectW / 2 + 4},${ry + 18}`}
              fill="#64748b"
            />
            <polygon
              points={`${rx + rectW / 2},${ry + rectH - 10} ${rx + rectW / 2 - 4},${ry + rectH - 18} ${rx + rectW / 2 + 4},${ry + rectH - 18}`}
              fill="#64748b"
            />
          </g>
        )}
        {(grain === "HORIZONTAL" || grain === "CROSSWISE") && (
          <g stroke="#64748b" strokeWidth="1.5" opacity="0.75">
            <line x1={rx + 14} y1={ry + rectH / 2} x2={rx + rectW - 14} y2={ry + rectH / 2} />
            <polygon
              points={`${rx + 10},${ry + rectH / 2} ${rx + 18},${ry + rectH / 2 - 4} ${rx + 18},${ry + rectH / 2 + 4}`}
              fill="#64748b"
            />
            <polygon
              points={`${rx + rectW - 10},${ry + rectH / 2} ${rx + rectW - 18},${ry + rectH / 2 - 4} ${rx + rectW - 18},${ry + rectH / 2 + 4}`}
              fill="#64748b"
            />
          </g>
        )}

        {/* متن مرکزی ابعاد */}
        <rect
          x={rx + rectW / 2 - 58}
          y={ry + rectH / 2 - 18}
          width="116"
          height="36"
          rx="6"
          fill="rgba(15,23,42,0.82)"
        />
        <text
          x={rx + rectW / 2}
          y={ry + rectH / 2 - 3}
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="bold"
          fontFamily="monospace"
          fill="#ffffff"
        >
          {wMm} × {hMm} mm
        </text>
        <text
          x={rx + rectW / 2}
          y={ry + rectH / 2 + 11}
          textAnchor="middle"
          fontSize="9.5"
          fill="#cbd5e1"
        >
          ضخامت {tMm} mm · {cncInfo.workFaceFa}
        </text>

        {/* خطوط اندازه پایین (عرض) */}
        <line
          x1={rx}
          y1={boxH - 16}
          x2={rx + rectW}
          y2={boxH - 16}
          stroke="#94a3b8"
          strokeWidth="1.2"
        />
        <text
          x={rx + rectW / 2}
          y={boxH - 5}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="bold"
          fontFamily="monospace"
          fill="#e2e8f0"
        >
          عرض {wMm} mm
        </text>

        {/* خط اندازه چپ (طول) */}
        <line
          x1={22}
          y1={ry}
          x2={22}
          y2={ry + rectH}
          stroke="#94a3b8"
          strokeWidth="1.2"
        />
        <text
          x={14}
          y={ry + rectH / 2}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="bold"
          fontFamily="monospace"
          fill="#e2e8f0"
          transform={`rotate(-90 14 ${ry + rectH / 2})`}
        >
          طول {hMm} mm
        </text>
      </svg>
    );
  };

  return (
    <div
      data-testid={compact ? "piece-mini-visual" : "piece-full-technical-visual"}
      className={cn(
        "rounded-2xl border-2 p-3 space-y-3 transition-colors",
        workState === "DONE"
          ? "border-[#16a34a] bg-[#ecfdf3]/70 dark:bg-emerald-950/35"
          : workState === "DEFECT"
            ? "border-[#d70015] bg-[#fff1f2]/80 dark:bg-rose-950/40"
            : "border-black/[0.12] bg-white dark:border-white/[0.14] dark:bg-[#1c1c1e]",
      )}
    >
      {/* هدر قطعه و وضعیت رنگ */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13.5px] font-bold text-[#1d1d1f] dark:text-white truncate">
              {piece.name}
            </span>
            <span
              dir="ltr"
              className="rounded-md bg-black/[0.06] dark:bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-bold"
            >
              {piece.barcode}
            </span>
          </div>
          {!compact && (
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                <Ruler className="size-3" />
                {wMm} × {hMm} × {tMm} mm
              </span>
              {piece.material && (
                <span className="inline-flex items-center gap-1">
                  <Layers className="size-3" />
                  {piece.material}
                </span>
              )}
              {stationMode === "CNC" && (
                <span className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300 font-semibold">
                  <Cpu className="size-3" />
                  {cncInfo.workFaceFa}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!compact && onZoomChange && (
            <div className="flex items-center rounded-lg border border-black/[0.1] bg-background overflow-hidden text-[11px]">
              <button
                type="button"
                aria-label="کوچک‌نمایی نقشه قطعه"
                onClick={() => onZoomChange(Math.max(0.8, Number((zoom - 0.2).toFixed(2))))}
                className="px-2 py-1 hover:bg-muted"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <span className="px-1.5 font-mono">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                aria-label="بزرگ‌نمایی نقشه قطعه"
                onClick={() => onZoomChange(Math.min(2.2, Number((zoom + 0.2).toFixed(2))))}
                className="px-2 py-1 hover:bg-muted"
              >
                <ZoomIn className="size-3.5" />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  aria-label="بازنشانی زوم"
                  onClick={() => onZoomChange(1)}
                  className="px-1.5 py-1 hover:bg-muted border-r border-black/[0.08]"
                >
                  <RotateCcw className="size-3" />
                </button>
              )}
            </div>
          )}

          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold",
              getPieceWorkBadgeClasses(workState),
            )}
          >
            {workState === "DONE" && <Check className="size-3" />}
            {workState === "DEFECT" && <AlertTriangle className="size-3" />}
            <span>{getPieceWorkLabelFa(workState)}</span>
          </span>
        </div>
      </div>

      {/* هشدار ایراد در صورت قرمز بودن */}
      {workState === "DEFECT" && (defectReason || defectNotes) && (
        <div className="rounded-xl border border-[#d70015]/35 bg-[#d70015]/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-[#9f1239] dark:text-rose-200">
          ایراد: {formatDefectReasonFa(defectReason)}
          {defectNotes ? ` — ${defectNotes}` : ""}
        </div>
      )}

      {/* بوم اصلی نقشه + عکس واقعی کاتالوگ (در صورت تطابق مدل درب) */}
      <div
        className={cn(
          "grid gap-3 items-start",
          !compact && catalogDoor ? "grid-cols-1 md:grid-cols-12" : "grid-cols-1",
        )}
      >
        <div
          className={cn(
            "overflow-auto rounded-xl",
            !compact && catalogDoor ? "md:col-span-8" : "col-span-1",
          )}
        >
          <div
            style={
              !compact && zoom !== 1
                ? { width: `${zoom * 100}%`, minWidth: "100%", transition: "width 150ms ease" }
                : undefined
            }
          >
            {stationMode === "EDGE" ? (
              renderProceduralSvg()
            ) : drawingSpec && drawingSpec.hasMachiningGeometry && !compact ? (
              <div className="rounded-xl border border-black/[0.1] bg-white p-2 space-y-2">
                <CncPartDrawing
                  spec={drawingSpec}
                  ariaLabel={`نقشه مهندسی CNC ${piece.name}`}
                  className="max-h-[360px]"
                />
                {drawingSpec.specLine && (
                  <div className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11.5px] font-bold text-slate-800 text-center">
                    {drawingSpec.specLine}
                  </div>
                )}
              </div>
            ) : hasCadPrimitives && piece.snapshot?.geometry ? (
              <DesignPreview
                geometry={piece.snapshot.geometry}
                fill={fillTint}
                showDimensions={!compact}
                showCrossSection={!compact}
                ariaLabel={`نقشه قطعه ${piece.name}`}
                className={compact ? "max-h-[180px] rounded-xl" : "max-h-[380px] rounded-xl"}
              />
            ) : (
              renderProceduralSvg()
            )}
          </div>
        </div>

        {/* عکس واقعی مدل درب از کاتالوگ پلاس چوب (در صورت وجود) */}
        {catalogDoor && (
          <div
            className={cn(
              "rounded-xl border border-black/[0.08] bg-[#f8fafc] p-2.5 flex flex-col items-center gap-2 dark:border-white/10 dark:bg-slate-900/60",
              !compact ? "md:col-span-4" : "",
            )}
          >
            <div className="w-full flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
              <span className="inline-flex items-center gap-1">
                <ImageIcon className="size-3.5 text-violet-600" />
                <span>عکس طرح درب</span>
              </span>
              <span dir="ltr" className="font-mono rounded bg-slate-900 text-white px-1.5 py-0.5 text-[10px]">
                {catalogDoor.code}
              </span>
            </div>
            <img
              src={catalogDoor.imagePath}
              alt={`${catalogDoor.code} — ${catalogDoor.titleFa}`}
              className={cn(
                "w-full object-contain rounded-lg bg-white border border-black/[0.06] p-1",
                compact ? "max-h-[110px]" : "max-h-[250px]",
              )}
            />
            <div className="text-center text-[11px] text-muted-foreground leading-snug">
              <div className="font-bold text-foreground">{catalogDoor.titleFa}</div>
              <div>{catalogDoor.finishLabelFa}</div>
            </div>
          </div>
        )}
      </div>

      {/* مقطع دوبعدی ضخامت / شیار (در صورت ثبت در geometry) */}
      {!compact &&
        piece.snapshot?.geometry?.crossSections &&
        piece.snapshot.geometry.crossSections.length > 0 && (
          <CrossSectionPreview sections={piece.snapshot.geometry.crossSections} />
        )}

      {/* برچسب‌های خلاصه فنی زیر نقشه */}
      {!compact && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {cncInfo.ops.length > 0 && (
            <span className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-900 dark:text-amber-200">
              {toFa(cncInfo.ops.length)} عملیات CNC
            </span>
          )}
          {hingeCount > 0 && (
            <span className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-semibold text-rose-800 dark:text-rose-200">
              {toFa(hingeCount)} عدد کاسه لولا
            </span>
          )}
          {linerEnabled && (
            <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-900 dark:text-amber-200">
              شیار لاینر نوری
            </span>
          )}
          {hasMiter45 && (
            <span className="rounded-lg border border-violet-500/35 bg-violet-500/10 px-2 py-0.5 font-semibold text-violet-800 dark:text-violet-200">
              فارسی ۴۵°
            </span>
          )}
          {cncInfo.edgeLabels.length > 0 && (
            <span className="rounded-lg border border-orange-500/35 bg-orange-500/10 px-2 py-0.5 font-semibold text-orange-900 dark:text-orange-200">
              نوار PVC: {cncInfo.edgeLabels.join(" · ")}
            </span>
          )}
          {piece.doorSpec?.ralBadge && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-black/[0.1] bg-background px-2 py-0.5 font-semibold">
              {piece.doorSpec.ralHex && (
                <span
                  aria-hidden
                  className="inline-block size-2.5 rounded-full border border-black/25"
                  style={{ backgroundColor: piece.doorSpec.ralHex }}
                />
              )}
              رنگ: {piece.doorSpec.ralBadge}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
