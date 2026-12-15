"use client";

import * as React from "react";
import type { OffcutLabelData } from "@/lib/piece-label";
import { QrCodeSvg } from "./QrCodeSvg";
import { cn } from "@/lib/utils";

export interface OffcutLabel50Props {
  data: OffcutLabelData;
  className?: string;
}

export function OffcutLabel50({ data, className }: OffcutLabel50Props) {
  return (
    <div
      dir="rtl"
      data-testid="offcut-label-50"
      data-offcut-code={data.barcode}
      className={cn(
        "bg-white text-black border border-black box-border flex flex-col justify-between overflow-hidden select-none font-sans text-right",
        className,
      )}
      style={{
        width: "50mm",
        height: "50mm",
        padding: "1.5mm",
      }}
    >
      <div className="flex items-center justify-between gap-[1mm] border-b border-black pb-[0.7mm] shrink-0">
        <span className="font-black text-[7.5pt] leading-none">پرتی مفید انبار</span>
        <span className="bg-black text-white font-bold text-[6.5pt] leading-none px-[1mm] py-[0.4mm]">
          OFFCUT
        </span>
      </div>

      <div className="flex items-center justify-between gap-[1.2mm] flex-1 min-h-0 py-[0.8mm]">
        <div className="flex-1 min-w-0 space-y-[0.8mm]">
          <div dir="ltr" className="font-mono font-black text-[8pt] leading-tight break-all text-black">
            {data.barcode}
          </div>
          <div className="flex items-center gap-[1mm] flex-wrap">
            <span dir="ltr" className="font-mono font-bold text-[7.5pt] leading-none">
              {data.lengthMm}×{data.widthMm}×{data.thicknessMm} mm
            </span>
            {data.grain !== "NONE" ? (
              <span className="font-mono font-black text-[6.5pt] border border-black px-[0.6mm]">
                {data.grain === "VERTICAL" ? "↕" : "↔"}
              </span>
            ) : null}
          </div>
          <div className="text-[6.5pt] font-semibold leading-tight truncate" title={data.material}>
            {data.material}
          </div>
        </div>

        <div className="shrink-0 border border-black bg-white p-[0.3mm]">
          <QrCodeSvg value={data.barcode} sizeMm={18} />
        </div>
      </div>

      <div className="border-t border-black pt-[0.6mm] flex items-center justify-between gap-[1mm] text-[6.5pt] font-bold shrink-0">
        <span className="truncate">قفسه: {data.shelfLocation}</span>
        {data.sourceOrderCode ? (
          <span dir="ltr" className="font-mono shrink-0">
            {data.sourceOrderCode}
          </span>
        ) : null}
      </div>
    </div>
  );
}
