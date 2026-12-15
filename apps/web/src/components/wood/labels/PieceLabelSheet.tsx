"use client";

import * as React from "react";
import type { PieceLabelData } from "@/lib/piece-label";
import { PieceLabel50 } from "./PieceLabel50";
import { THERMAL_50X50_PRINT_CSS } from "./print-50x50";
import { cn } from "@/lib/utils";

export interface PieceLabelSheetProps {
  labels: PieceLabelData[];
  className?: string;
}

/**
 * صفحه/شبکه پیش‌نمایش و چاپ دسته‌ای لیبل‌های ۵۰×۵۰ میلی‌متر.
 * در چاپ مرورگر هر لیبل روی یک صفحهٔ مستقل ۵۰×۵۰ میلی‌متری قرار می‌گیرد.
 */
export const PieceLabelSheet = React.forwardRef<HTMLDivElement, PieceLabelSheetProps>(
  function PieceLabelSheet({ labels, className }, ref) {
    return (
      <div
        ref={ref}
        data-testid="piece-label-sheet"
        className={cn(
          "piece-label-50-sheet flex flex-wrap justify-center gap-3 p-2",
          className,
        )}
      >
        <style>{`@media print { ${THERMAL_50X50_PRINT_CSS} }`}</style>
        {labels.map((label, idx) => (
          <div
            key={`${label.pieceCode}-${label.pieceIndex}-${idx}`}
            className="piece-label-50-page shadow-md print:shadow-none"
          >
            <PieceLabel50 data={label} />
          </div>
        ))}
      </div>
    );
  },
);
