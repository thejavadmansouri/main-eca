"use client";

import * as React from "react";
import { CheckCircle2, Eye, Search, Sparkles, X, ZoomIn } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { faToEn, toFa } from "@/lib/format";
import {
  PLUS_CHOOB_DOORS,
  PLUS_CHOOB_SERIES_META,
  filterPlusChoobDoors,
  getPlusChoobDoorByCode,
  type PlusChoobDoorEntry,
  type PlusChoobSeries,
} from "@/lib/plus-choob-catalog";
import { cn } from "@/lib/utils";

export { PLUS_CHOOB_DOORS };
export type { PlusChoobDoorEntry, PlusChoobSeries };

export const PLUS_CHOOB_DOOR = {
  code: PLUS_CHOOB_DOORS[0].code,
  maker: PLUS_CHOOB_DOORS[0].maker,
  design: PLUS_CHOOB_DOORS[0].titleFa,
  finish: PLUS_CHOOB_DOORS[0].finishLabelFa,
  thickness: PLUS_CHOOB_DOORS[0].thicknessLabelFa,
  image: PLUS_CHOOB_DOORS[0].imagePath,
};

export interface PlusChoobDoorGalleryProps {
  selectedCode?: string | null;
  onSelectDoor?: (door: PlusChoobDoorEntry) => void;
  onClearSelection?: () => void;
  compact?: boolean;
  maxGridHeightClass?: string;
  title?: string;
  subtitle?: string;
  className?: string;
}

export function PlusChoobDoorGallery({
  selectedCode,
  onSelectDoor,
  onClearSelection,
  compact = false,
  maxGridHeightClass = "max-h-[460px]",
  title = "کاتالوگ ۳۴ مدل درب CNC پلاس چوب",
  subtitle = "همهٔ ۳۴ طرح زیر درب CNC یک‌تکه MDF هستند. روی هر طرح بزنید تا انتخاب شود یا روی ذره‌بین برای دیدن عکس کامل کلیک کنید.",
  className,
}: PlusChoobDoorGalleryProps) {
  const [series, setSeries] = React.useState<PlusChoobSeries | "ALL">("ALL");
  const [query, setQuery] = React.useState("");
  const [zoomedDoor, setZoomedDoor] = React.useState<PlusChoobDoorEntry | null>(null);

  const selectedDoor = React.useMemo(
    () => getPlusChoobDoorByCode(selectedCode ?? undefined),
    [selectedCode],
  );

  const normalizedQuery = React.useMemo(() => faToEn(query).trim(), [query]);

  const filteredDoors = React.useMemo(
    () =>
      filterPlusChoobDoors({
        series,
        query: normalizedQuery,
      }),
    [series, normalizedQuery],
  );

  return (
    <div className={cn("space-y-3 rounded-2xl border bg-card p-3 sm:p-4", className)} dir="rtl">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="size-4 text-violet-600 shrink-0" />
            <h4 className="text-xs sm:text-sm font-black text-foreground">{title}</h4>
            <Badge
              variant="outline"
              className="border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 text-[10px] font-bold"
            >
              ۳۴ مدل · همگی درب CNC
            </Badge>
          </div>
          {!compact && (
            <p className="text-[11px] text-muted-foreground leading-relaxed">{subtitle}</p>
          )}
        </div>

        <div className="relative w-full sm:w-56 shrink-0">
          <Search className="pointer-events-none absolute start-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <Input
            type="search"
            aria-label="جست‌وجوی کد یا مدل درب پلاس چوب"
            placeholder="جست‌وجو: DN 2030، 2094، فلوت..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 ps-8 text-xs"
          />
        </div>
      </div>

      {/* بنر تأیید انتخاب فعال */}
      {selectedDoor ? (
        <div
          data-testid="plus-choob-active-banner"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border-2 border-emerald-500/60 bg-emerald-500/10 p-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-14 shrink-0 overflow-hidden rounded-lg border bg-slate-100 p-1">
              <img
                src={selectedDoor.imagePath}
                alt={`${selectedDoor.code} — ${selectedDoor.titleFa}`}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                <span className="text-xs font-black text-foreground">طرح انتخاب‌شده:</span>
                <Badge className="bg-slate-900 text-white font-mono text-[11px]">
                  <bdi dir="ltr">{selectedDoor.code}</bdi>
                </Badge>
                <Badge
                  variant="outline"
                  className="border-sky-500/50 bg-sky-500/10 text-sky-800 dark:text-sky-200 text-[10px] font-bold"
                >
                  درب CNC
                </Badge>
              </div>
              <p className="text-[11px] font-bold text-foreground truncate">{selectedDoor.titleFa}</p>
              <p className="text-[10px] text-muted-foreground">
                ضخامت مجاز: <bdi dir="ltr" className="font-mono font-bold">{selectedDoor.thicknessLabelFa}</bdi> ·{" "}
                {selectedDoor.finishLabelFa}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px] gap-1 bg-background"
              onClick={() => setZoomedDoor(selectedDoor)}
            >
              <Eye className="size-3.5" />
              <span>نمایش عکس کامل</span>
            </Button>
            {onClearSelection && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-[11px] text-rose-700 hover:bg-rose-500/10"
                onClick={onClearSelection}
              >
                <X className="size-3.5" />
                <span>تغییر / حذف</span>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed bg-muted/25 px-3 py-2 text-[11px] text-muted-foreground">
          هنوز طرح پلاس چوب انتخاب نشده است — یکی از ۳۴ مدل زیر را انتخاب کنید.
        </div>
      )}

      {/* تب‌های سری‌های ۴گانه */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="فیلتر سری‌های پلاس چوب">
        <button
          type="button"
          role="tab"
          aria-selected={series === "ALL"}
          onClick={() => setSeries("ALL")}
          className={cn(
            "rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors",
            series === "ALL"
              ? "border-violet-600 bg-violet-600 text-white"
              : "border-border bg-background text-muted-foreground hover:bg-muted",
          )}
        >
          همه ({toFa(PLUS_CHOOB_DOORS.length)})
        </button>
        {PLUS_CHOOB_SERIES_META.map((meta) => (
          <button
            key={meta.id}
            type="button"
            role="tab"
            aria-selected={series === meta.id}
            onClick={() => setSeries(meta.id)}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors",
              series === meta.id
                ? "border-violet-600 bg-violet-600 text-white"
                : "border-border bg-background text-muted-foreground hover:bg-muted",
            )}
          >
            {meta.shortLabelFa} ({toFa(meta.count)})
          </button>
        ))}
      </div>

      {/* شبکه کارت‌های درب */}
      <div
        className={cn(
          "grid gap-2.5 overflow-y-auto pe-1",
          compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5",
          maxGridHeightClass,
        )}
      >
        {filteredDoors.map((door) => {
          const isSelected = selectedDoor?.id === door.id;
          return (
            <div
              key={door.id}
              data-testid={`plus-choob-card-${door.id}`}
              className={cn(
                "group relative flex flex-col overflow-hidden rounded-xl border-2 bg-background transition-all",
                isSelected
                  ? "border-emerald-600 ring-2 ring-emerald-500/25 shadow-sm"
                  : "border-border hover:border-violet-500/60 hover:shadow-xs",
              )}
            >
              <div className="relative aspect-[4/5] w-full bg-slate-100 dark:bg-slate-900/70 p-1.5">
                <img
                  src={door.imagePath}
                  alt={`${door.maker} ${door.code} — ${door.titleFa}`}
                  className="h-full w-full object-contain"
                  loading="lazy"
                />
                <span className="absolute top-1.5 start-1.5 rounded-md bg-slate-950/90 px-1.5 py-0.5 font-mono text-[10px] font-black text-white shadow-xs">
                  <bdi dir="ltr">{door.code}</bdi>
                </span>
                <span className="absolute bottom-1.5 start-1.5 rounded bg-sky-700/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  درب CNC
                </span>
                <button
                  type="button"
                  onClick={() => setZoomedDoor(door)}
                  aria-label={`بزرگ‌نمایی عکس ${door.code}`}
                  className="absolute top-1.5 end-1.5 flex size-7 items-center justify-center rounded-md bg-background/90 text-foreground border shadow-xs hover:bg-background"
                >
                  <ZoomIn className="size-3.5" />
                </button>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-1.5 p-2">
                <div className="space-y-0.5">
                  <p className="line-clamp-2 text-[11px] font-bold leading-4 text-foreground">
                    {door.titleFa}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    ورق: <bdi dir="ltr" className="font-mono font-semibold">{door.thicknessLabelFa}</bdi>
                  </p>
                  <p className="line-clamp-1 text-[10px] text-muted-foreground">{door.finishLabelFa}</p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={isSelected ? "default" : "outline"}
                  aria-label={`انتخاب طرح ${door.code} - ${door.titleFa}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectDoor?.(door)}
                  className={cn(
                    "h-7 w-full text-[11px] font-bold",
                    isSelected
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "hover:border-violet-600 hover:text-violet-700",
                  )}
                >
                  {isSelected ? (
                    <>
                      <CheckCircle2 className="size-3.5" />
                      <span>انتخاب‌شده</span>
                    </>
                  ) : (
                    <span>
                      انتخاب <bdi dir="ltr">{door.code}</bdi>
                    </span>
                  )}
                </Button>
              </div>
            </div>
          );
        })}

        {filteredDoors.length === 0 && (
          <div className="col-span-full rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
            مدلی با عبارت «{query}» در این سری پیدا نشد.
          </div>
        )}
      </div>

      {/* مودال بزرگ‌نمایی عکس کامل */}
      {zoomedDoor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`مشاهدهٔ عکس کامل ${zoomedDoor.code}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setZoomedDoor(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border bg-card p-4 shadow-xl space-y-3"
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-slate-900 text-white font-mono text-xs">
                  <bdi dir="ltr">{zoomedDoor.code}</bdi>
                </Badge>
                <span className="text-sm font-black text-foreground">{zoomedDoor.titleFa}</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="بستن عکس کامل"
                onClick={() => setZoomedDoor(null)}
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="flex aspect-[4/5] max-h-[60vh] w-full items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-900/70 p-3">
              <img
                src={zoomedDoor.imagePath}
                alt={`${zoomedDoor.maker} ${zoomedDoor.code} — ${zoomedDoor.titleFa}`}
                className="h-full w-full object-contain"
              />
            </div>

            <div className="space-y-1 rounded-xl bg-muted/30 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="border-sky-500/50 bg-sky-500/10 text-sky-800 dark:text-sky-200 font-bold">
                  {zoomedDoor.cncBadgeFa}
                </Badge>
                <Badge variant="secondary" className="font-mono">
                  <bdi dir="ltr">{zoomedDoor.thicknessLabelFa}</bdi>
                </Badge>
                <Badge variant="outline">{zoomedDoor.finishLabelFa}</Badge>
              </div>
              <p className="text-foreground pt-1">{zoomedDoor.descriptionFa}</p>
              <p className="text-[11px] text-muted-foreground">
                جزئیات CNC: {zoomedDoor.cncEvidenceFa}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setZoomedDoor(null)}>
                بستن
              </Button>
              {onSelectDoor && (
                <Button
                  type="button"
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  onClick={() => {
                    onSelectDoor(zoomedDoor);
                    setZoomedDoor(null);
                  }}
                >
                  انتخاب <bdi dir="ltr">{zoomedDoor.code}</bdi>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export interface DoorCatalogPhotoProps {
  code?: string;
  selectedCode?: string | null;
  onSelectDoor?: (door: PlusChoobDoorEntry) => void;
  onClearSelection?: () => void;
  compact?: boolean;
}

export function DoorCatalogPhoto({
  code,
  selectedCode,
  onSelectDoor,
  onClearSelection,
  compact,
}: DoorCatalogPhotoProps = {}) {
  const singleDoor = code ? getPlusChoobDoorByCode(code) : undefined;
  if (singleDoor) {
    return (
      <div className="flex flex-col overflow-hidden rounded-xl border bg-card text-start">
        <div className="relative flex aspect-[4/5] items-center justify-center bg-slate-100 p-2">
          <img
            src={singleDoor.imagePath}
            alt={singleDoor.titleFa}
            className="h-full w-full object-contain"
          />
          <span className="absolute bottom-1.5 start-1.5 rounded bg-sky-700/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
            درب CNC
          </span>
        </div>
        <div className="space-y-1 p-2">
          <p className="text-xs font-bold">
            {singleDoor.maker} · <bdi dir="ltr">{singleDoor.code}</bdi>
          </p>
          <p className="text-[11px] text-muted-foreground">{singleDoor.thicknessLabelFa}</p>
          <p className="text-[11px] text-muted-foreground">{singleDoor.finishLabelFa}</p>
        </div>
      </div>
    );
  }

  return (
    <PlusChoobDoorGallery
      selectedCode={selectedCode}
      onSelectDoor={onSelectDoor}
      onClearSelection={onClearSelection}
      compact={compact}
    />
  );
}
