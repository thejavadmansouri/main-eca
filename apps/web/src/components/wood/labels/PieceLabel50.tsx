"use client";

import * as React from "react";
import { resolveLabelQrSizeMm, type PieceLabelData } from "@/lib/piece-label";
import { extractLabelDrawingSpec } from "@/lib/label-drawing";
import { CncPartDrawing } from "./CncPartDrawing";
import { QrCodeSvg } from "./QrCodeSvg";
import { cn } from "@/lib/utils";

export interface PieceLabel50Props {
  data: PieceLabelData;
  className?: string;
}

const EDGE_SIDES = ["L1", "L2", "W1", "W2"] as const;

const LTR_MONO_STYLE: React.CSSProperties = {
  fontFeatureSettings: '"ss01" 0',
};

export function PieceLabel50({ data, className }: PieceLabel50Props) {
  const installParts = [
    data.installMeta?.unitName,
    data.installMeta?.leafSideLabel,
    data.installMeta?.installPosition,
  ].filter(Boolean);
  const installLine = installParts.join(" · ");

  const footerProject =
    [data.customerName, data.projectTitle].filter(Boolean).join(" · ") || data.orderCode;
  const qrSizeMm = resolveLabelQrSizeMm(data.isCnc);

  const drawingSpec = React.useMemo(
    () => (data.isCnc ? extractLabelDrawingSpec(data.designSnapshot) : null),
    [data.isCnc, data.designSnapshot],
  );
  const showCncDrawing = Boolean(data.isCnc && drawingSpec);

  return (
    <div
      dir="rtl"
      data-testid="piece-label-50"
      data-piece-code={data.pieceCode}
      data-is-cnc={data.isCnc ? "true" : "false"}
      className={cn(
        "bg-white text-black border border-black box-border flex flex-col justify-between overflow-hidden select-none font-sans text-right",
        className,
      )}
      style={{
        width: "50mm",
        height: "50mm",
        padding: "1.2mm",
      }}
    >
      {/* هدر: کد بزرگ قطعه + شماره قطعه در کل سفارش */}
      <div className="flex items-center justify-between gap-[1mm] border-b border-black pb-[0.45mm] shrink-0">
        <span
          dir="ltr"
          style={LTR_MONO_STYLE}
          className="font-mono font-black text-[9.5pt] leading-none tracking-tight text-black truncate"
        >
          {data.pieceCode}
        </span>
        <span
          dir="ltr"
          style={LTR_MONO_STYLE}
          className="bg-black text-white font-mono font-bold text-[6.5pt] leading-none px-[1mm] py-[0.45mm] shrink-0"
        >
          {data.pieceSeq}/{data.orderTotal}
        </span>
      </div>

      {showCncDrawing && drawingSpec ? (
        <>
          {/* بدنهٔ CNC: ستون راست مشخصات + QR ۱۲mm، ستون چپ نقشهٔ دوبعدی بزرگ */}
          <div className="flex items-stretch justify-between gap-[1mm] flex-1 min-h-0 pt-[0.45mm] pb-[0.3mm]">
            <div className="w-[20mm] shrink-0 flex flex-col justify-between overflow-hidden">
              <div className="space-y-[0.3mm]">
                <div
                  className="font-black text-[6.8pt] leading-[1.15] text-black line-clamp-2"
                  title={data.partName}
                >
                  {data.partName}
                </div>

                {installLine ? (
                  <div
                    className="text-[5.5pt] font-semibold leading-[1.15] text-black line-clamp-2"
                    title={installLine}
                  >
                    {installLine}
                  </div>
                ) : null}

                <div className="flex items-center gap-[0.6mm] flex-wrap">
                  <span
                    dir="ltr"
                    style={LTR_MONO_STYLE}
                    className="font-mono font-bold text-[5.8pt] leading-none text-black"
                  >
                    {data.lengthMm}×{data.widthMm}×{data.thicknessMm} mm
                  </span>
                  {data.grain !== "NONE" ? (
                    <span
                      data-grain={data.grain}
                      aria-label={data.grain === "VERTICAL" ? "رگه طولی" : "رگه عرضی"}
                      style={LTR_MONO_STYLE}
                      className="font-mono font-black text-[5.5pt] leading-none border border-black px-[0.45mm] py-[0.15mm]"
                    >
                      {data.grain === "VERTICAL" ? "↕" : "↔"}
                    </span>
                  ) : null}
                </div>

                <div
                  className="text-[5.5pt] leading-[1.15] text-black truncate"
                  title={data.material}
                >
                  {data.material}
                </div>

                {data.doorMeta?.summaryLine ? (
                  <div
                    data-testid="door-spec-line"
                    className="text-[5pt] font-bold leading-[1.15] text-black truncate"
                    title={data.doorMeta.summaryLine}
                  >
                    {data.doorMeta.summaryLine}
                  </div>
                ) : null}

                <div dir="ltr" style={LTR_MONO_STYLE} className="flex items-center gap-[0.45mm] pt-[0.15mm]">
                  {EDGE_SIDES.map((side) => {
                    const banded = Boolean(data.edges[side]);
                    return (
                      <span
                        key={side}
                        data-edge-side={side}
                        data-edge-banded={banded ? "true" : "false"}
                        className={cn(
                          "font-mono text-[5.5pt] leading-none px-[0.65mm] py-[0.25mm] border border-black font-bold",
                          banded ? "bg-black text-white" : "bg-white text-black",
                        )}
                      >
                        {side}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="self-start border border-black bg-white p-[0.25mm] shrink-0">
                <QrCodeSvg value={data.pieceCode} sizeMm={qrSizeMm} />
              </div>
            </div>

            {/* نقشه دوبعدی سیاه‌وسفید بزرگ با خطوط اندازه */}
            <div className="flex-1 min-w-0 flex items-center justify-center">
              <div
                data-testid="cnc-design-thumbnail"
                className="border border-black bg-white overflow-hidden"
                style={{ width: "26mm", height: "33.5mm" }}
              >
                <CncPartDrawing
                  spec={drawingSpec}
                  boxWidthMm={26}
                  boxHeightMm={33.5}
                  ariaLabel={`طرح CNC ${data.partName}`}
                />
              </div>
            </div>
          </div>

          {/* خط مشخصات خلاصهٔ طرح زیر نقشه */}
          <div className="border-t border-black pt-[0.3mm] pb-[0.25mm] shrink-0">
            <div
              data-testid="cnc-spec-line"
              className="text-[5.5pt] font-bold leading-[1.15] text-black truncate"
              title={drawingSpec.specLine}
            >
              {drawingSpec.specLine}
            </div>
          </div>
        </>
      ) : (
        /* بدنهٔ قطعهٔ معمولی (یا CNC بدون هندسه): QR ۱۵mm + جای بیشتر برای ۲ خط محل نصب */
        <div className="flex items-stretch justify-between gap-[1.2mm] flex-1 min-h-0 py-[0.55mm]">
          <div className="flex-1 min-w-0 flex flex-col justify-between overflow-hidden">
            <div className="space-y-[0.4mm]">
              <div
                className="font-black text-[7.5pt] leading-[1.15] text-black line-clamp-2"
                title={data.partName}
              >
                {data.partName}
              </div>

              {installLine ? (
                <div
                  data-testid="install-line"
                  className="text-[6pt] font-semibold leading-[1.15] text-black line-clamp-2"
                  title={installLine}
                >
                  {installLine}
                </div>
              ) : null}

              <div className="flex items-center gap-[1mm] flex-wrap">
                <span
                  dir="ltr"
                  style={LTR_MONO_STYLE}
                  className="font-mono font-bold text-[7pt] leading-none text-black"
                >
                  {data.lengthMm}×{data.widthMm}×{data.thicknessMm} mm
                </span>
                {data.grain !== "NONE" ? (
                  <span
                    data-grain={data.grain}
                    aria-label={data.grain === "VERTICAL" ? "رگه طولی" : "رگه عرضی"}
                    style={LTR_MONO_STYLE}
                    className="font-mono font-black text-[6.5pt] leading-none border border-black px-[0.6mm] py-[0.2mm]"
                  >
                    {data.grain === "VERTICAL" ? "↕" : "↔"}
                  </span>
                ) : null}
              </div>

              <div
                className="text-[6pt] leading-[1.15] text-black truncate"
                title={data.material}
              >
                {data.material}
              </div>

              {data.doorMeta?.summaryLine ? (
                <div
                  data-testid="door-spec-line"
                  className="text-[5.5pt] font-bold leading-[1.15] text-black truncate"
                  title={data.doorMeta.summaryLine}
                >
                  {data.doorMeta.summaryLine}
                </div>
              ) : null}
            </div>

            <div dir="ltr" style={LTR_MONO_STYLE} className="flex items-center gap-[0.6mm] pt-[0.35mm]">
              {EDGE_SIDES.map((side) => {
                const banded = Boolean(data.edges[side]);
                return (
                  <span
                    key={side}
                    data-edge-side={side}
                    data-edge-banded={banded ? "true" : "false"}
                    className={cn(
                      "font-mono text-[6pt] leading-none px-[0.8mm] py-[0.35mm] border border-black font-bold",
                      banded ? "bg-black text-white" : "bg-white text-black",
                    )}
                  >
                    {side}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-center justify-center">
            <div className="border border-black bg-white p-[0.3mm]">
              <QrCodeSvg value={data.pieceCode} sizeMm={qrSizeMm} />
            </div>
          </div>
        </div>
      )}

      {/* فوتر: زنجیره ایستگاه‌ها + مشتری و پروژه */}
      <div className="border-t border-black pt-[0.35mm] space-y-[0.3mm] shrink-0">
        {data.routeSteps.length > 0 ? (
          <div
            dir="ltr"
            data-testid="route-chips"
            style={LTR_MONO_STYLE}
            className={cn(
              "flex items-center gap-[0.35mm] overflow-hidden whitespace-nowrap font-mono leading-none",
              showCncDrawing ? "text-[5.5pt]" : "text-[6pt]",
            )}
          >
            {data.routeSteps.map((step, idx) => {
              const isNext = step === data.nextStationCode;
              return (
                <React.Fragment key={`${step}-${idx}`}>
                  {idx > 0 ? <span aria-hidden="true">›</span> : null}
                  <span
                    data-station-chip={step}
                    data-next-station={isNext ? "true" : "false"}
                    className={cn(
                      "px-[0.55mm] py-[0.18mm]",
                      isNext ? "bg-black text-white font-black" : "font-bold text-black",
                    )}
                  >
                    {step}
                  </span>
                </React.Fragment>
              );
            })}
          </div>
        ) : null}

        {footerProject ? (
          <div
            className={cn(
              "font-semibold leading-[1.15] text-black truncate",
              showCncDrawing ? "text-[5.5pt]" : "text-[6pt]",
            )}
            title={footerProject}
          >
            {footerProject}
          </div>
        ) : null}
      </div>
    </div>
  );
}
