"use client";

import * as React from "react";
import {
  AlertTriangle,
  Recycle,
  MapPin,
  ChevronDown,
  ChevronUp,
  Eye,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toFa } from "@/lib/format";
import type { SawMatchedOffcutEntry } from "./material-key";

export interface SawOffcutAlertBannerProps {
  entries: SawMatchedOffcutEntry[];
  consumingId?: string | null;
  onJumpToOffcutSheet?: (groupIndex: number, sheetIndex: number, offcutId: string) => void;
  onConsumeOffcut?: (entry: SawMatchedOffcutEntry) => void;
}

export function SawOffcutAlertBanner({
  entries,
  consumingId,
  onJumpToOffcutSheet,
  onConsumeOffcut,
}: SawOffcutAlertBannerProps) {
  const [expanded, setExpanded] = React.useState(true);

  if (!entries.length) return null;

  const totalPartsMatched = entries.reduce((sum, e) => sum + Math.max(1, e.matchedParts.length), 0);

  return (
    <section
      role="alert"
      data-testid="saw-offcut-alert-banner"
      dir="rtl"
      className="rounded-3xl border-2 border-amber-500 bg-gradient-to-l from-amber-500/20 via-orange-500/15 to-amber-500/10 p-4 sm:p-5 shadow-md space-y-3"
    >
      {/* هدر هشدار برجسته و غیرقابل‌چشم‌پوشی */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="size-11 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-sm">
            <AlertTriangle className="size-6 stroke-[2.5]" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-amber-600 text-white font-black text-[11px] gap-1">
                <Recycle className="size-3.5" />
                هشدار انبار پرتی
              </Badge>
              <Badge variant="outline" className="border-amber-600/50 text-amber-900 dark:text-amber-200 font-bold text-[11px]">
                {toFa(entries.length)} پرتی قابل استفاده
              </Badge>
            </div>
            <h2 className="text-sm sm:text-base font-black text-amber-950 dark:text-amber-100 leading-snug">
              هشدار انبار پرتی: تعداد {toFa(totalPartsMatched)} قطعه از این سفارش در انبار پرتی موجود است — از این پرتی‌ها استفاده کن و ورق نو نبر!
            </h2>
            <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
              پیش از باز کردن ورق استاندارد جدید، ابتدا پرتی‌های زیر را از قفسه برداشته و برش دهید.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setExpanded((prev) => !prev)}
          className="h-9 px-3 rounded-xl border-amber-600/40 bg-background/80 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20 text-xs font-bold gap-1.5 shrink-0"
        >
          {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          <span>{expanded ? "بستن فهرست پرتی‌ها" : `نمایش فهرست (${toFa(entries.length)} پرتی)`}</span>
        </Button>
      </div>

      {/* لیست پرتی‌های منطبق */}
      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {entries.map((entry) => {
            const isConsuming = consumingId === entry.offcutId;
            return (
              <div
                key={entry.offcutId}
                data-testid={`saw-offcut-item-${entry.offcutId}`}
                className="rounded-2xl border border-amber-500/50 bg-card/95 p-3.5 shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-amber-600/15 text-amber-900 dark:text-amber-200 border border-amber-500/40 font-mono text-xs font-black">
                        {entry.barcode}
                      </Badge>
                      <span className="text-xs font-bold text-foreground">
                        {entry.materialType}
                        {entry.colorCode ? ` (${entry.colorCode})` : ""}
                        {entry.thicknessMm ? ` · ${toFa(entry.thicknessMm)} میل` : ""}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-black text-amber-700 dark:text-amber-300" dir="ltr">
                      {Math.round(entry.lengthMm)} × {Math.round(entry.widthMm)} mm
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-semibold text-foreground/90">
                      <MapPin className="size-3.5 text-amber-600" />
                      قفسه / محل نگهداری: <strong>{entry.shelfLocation || "انبار پرتی (ثبت‌نشده)"}</strong>
                    </span>
                  </div>

                  {entry.matchedParts.length > 0 && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-2 space-y-1">
                      <div className="text-[10px] font-bold text-amber-900 dark:text-amber-200">
                        قطعات قابل برش از این پرتی ({toFa(entry.matchedParts.length)} قطعه):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {entry.matchedParts.slice(0, 6).map((part, idx) => (
                          <Badge
                            key={`${part.cuttingListItemId || part.name}-${part.pieceIndex ?? idx}`}
                            variant="outline"
                            className="text-[10px] bg-background/90 border-amber-500/30 text-foreground font-medium"
                          >
                            {part.name} ({part.dimensions})
                          </Badge>
                        ))}
                        {entry.matchedParts.length > 6 && (
                          <Badge variant="outline" className="text-[10px] border-amber-500/30">
                            +{toFa(entry.matchedParts.length - 6)} قطعه دیگر
                          </Badge>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/60">
                  {entry.nestingTarget && onJumpToOffcutSheet && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        onJumpToOffcutSheet(
                          entry.nestingTarget!.groupIndex,
                          entry.nestingTarget!.sheetIndex,
                          entry.offcutId,
                        )
                      }
                      className="h-8 px-3 rounded-xl border-amber-500/50 text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 text-xs font-bold gap-1.5"
                    >
                      <Eye className="size-3.5" />
                      مشاهده در نقشه برش
                    </Button>
                  )}
                  {onConsumeOffcut && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isConsuming}
                      onClick={() => onConsumeOffcut(entry)}
                      className="h-8 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold gap-1.5"
                    >
                      {isConsuming ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="size-3.5" />
                      )}
                      ثبت مصرف پرتی
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
