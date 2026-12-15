"use client";

import * as React from "react";
import { Check, ChevronDown, ChevronUp, Clock, Palette, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { faToEn, toFa } from "@/lib/format";
import {
  ALL_STANDARD_COLORS,
  COLOR_SYSTEMS,
  FAMILY_DOT_HEX,
  RAL_FAMILIES,
  filterStandardColors,
  findStandardColor,
  getSuggestedCabinetColors,
  isLightHex,
  isValidHex,
  normalizeColorCode,
  type ColorAssignmentMode,
  type ColorAssignmentState,
  type ColorSystem,
  type RalColorEntry,
  type RalColorFamily,
} from "@/lib/ral-colors";
import { cn } from "@/lib/utils";

export type {
  ColorAssignmentMode,
  ColorAssignmentState,
  ColorSystem,
  RalColorEntry,
  RalColorFamily,
};

export interface RalColorSectionProps {
  value?: {
    mode?: ColorAssignmentMode;
    ralCode?: string;
    ralNameFa?: string;
    hex?: string;
  };
  onSelectRal: (entry: RalColorEntry) => void;
  onSelectCustom?: (code: string, hex: string, nameFa?: string) => void;
  onDeferColor: () => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  defaultOpen?: boolean;
  className?: string;
}

const SYSTEM_BADGE_LABELS: Record<ColorAssignmentMode, string> = {
  RAL: "RAL",
  NCS: "NCS",
  NOVA: "NOVA",
  CUSTOM: "سفارشی",
  UNASSIGNED: "",
};

export function RalColorSection({
  value,
  onSelectRal,
  onSelectCustom,
  onDeferColor,
  title = "کد رنگ",
  compact = false,
  defaultOpen = false,
  className,
}: RalColorSectionProps) {
  const [systemTab, setSystemTab] = React.useState<ColorSystem | "ALL">("ALL");
  const [family, setFamily] = React.useState<RalColorFamily | "ALL" | "POPULAR">("ALL");
  const [query, setQuery] = React.useState("");
  const [customCodeInput, setCustomCodeInput] = React.useState("");
  const [customHexInput, setCustomHexInput] = React.useState("#D7D7D7");
  const [isExpanded, setIsExpanded] = React.useState(defaultOpen);
  const [hoveredEntry, setHoveredEntry] = React.useState<RalColorEntry | null>(null);

  const normalizedQuery = React.useMemo(() => faToEn(query).trim(), [query]);
  const activeRalEntry = value?.ralCode ? findStandardColor(value.ralCode) : undefined;
  const activeMode: ColorAssignmentMode =
    value?.mode ?? (activeRalEntry?.system ?? (value?.ralCode ? "CUSTOM" : "UNASSIGNED"));
  const activeCode = activeRalEntry?.ralCode || value?.ralCode || "";
  const activeHex =
    (value?.hex && isValidHex(value.hex) ? value.hex : activeRalEntry?.hex) || "#D7D7D7";
  const activeNameFa = value?.ralNameFa || activeRalEntry?.nameFa || "";
  const isAssigned = activeMode !== "UNASSIGNED" && Boolean(activeCode.trim());
  const activeSystemBadge =
    activeRalEntry?.system ?? SYSTEM_BADGE_LABELS[activeMode] ?? "";

  const suggestedColors = React.useMemo(() => getSuggestedCabinetColors(), []);

  const filteredColors = React.useMemo(
    () =>
      filterStandardColors({
        system: systemTab,
        family: normalizedQuery ? "ALL" : family,
        query: normalizedQuery,
      }),
    [systemTab, family, normalizedQuery],
  );

  const previewEntry = hoveredEntry ?? activeRalEntry ?? null;

  const handleSelectTile = (entry: RalColorEntry) => {
    onSelectRal(entry);
    setHoveredEntry(null);
    setIsExpanded(false);
  };

  const handleApplyCustom = () => {
    const rawCode = faToEn(customCodeInput).trim();
    if (!rawCode) return;
    const matchedStandard = findStandardColor(rawCode);
    if (matchedStandard) {
      onSelectRal(matchedStandard);
      setCustomCodeInput("");
      setIsExpanded(false);
      return;
    }
    const normalized = normalizeColorCode(rawCode);
    const safeHex = isValidHex(customHexInput) ? customHexInput.toUpperCase() : "#D7D7D7";
    if (onSelectCustom) {
      onSelectCustom(normalized, safeHex, normalized);
      setCustomCodeInput("");
      setIsExpanded(false);
    }
  };

  return (
    <section
      data-testid="ral-color-section"
      className={cn("space-y-2 rounded-xl border bg-card p-2.5", className)}
      dir="rtl"
    >
      {/* ردیف ۱: عنوان، وضعیت فشرده و دکمه‌های کنترل */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <Palette className="size-3.5 text-violet-600 shrink-0" />
            <h4 className="text-xs font-black text-foreground">{title}</h4>
          </div>

          {isAssigned ? (
            <div
              data-testid="ral-status-assigned"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/50 bg-emerald-500/10 py-0.5 ps-1 pe-1.5 max-w-full"
            >
              <span
                className="size-4 shrink-0 rounded-full border border-black/20"
                style={{ backgroundColor: activeHex }}
                aria-hidden="true"
              />
              <bdi
                dir="ltr"
                className="font-mono text-[11px] font-black text-foreground shrink-0"
              >
                {activeCode}
              </bdi>
              {activeSystemBadge && (
                <span className="rounded bg-slate-900 px-1 py-px font-mono text-[9px] font-bold text-white shrink-0">
                  {activeSystemBadge}
                </span>
              )}
              {activeNameFa && activeNameFa !== activeCode && (
                <span className="truncate max-w-28 text-[10.5px] font-semibold text-foreground/90">
                  {activeNameFa}
                </span>
              )}
              <button
                type="button"
                aria-label="تغییر / حذف رنگ"
                title="تغییر / حذف"
                onClick={onDeferColor}
                className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-rose-700 hover:bg-rose-500/20"
              >
                <X className="size-3" />
              </button>
            </div>
          ) : (
            <span
              data-testid="ral-status-unassigned"
              title="کد رنگ هنوز انتخاب نشده (می‌توانید الان انتخاب کنید یا به مراحل بعد بسپارید)"
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-amber-500/50 bg-amber-500/5 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300"
            >
              <Clock className="size-3 text-amber-600 shrink-0" />
              <span>تعیین نشده · بعدی</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isAssigned && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="تعیین رنگ در مراحل بعد (بدون کد)"
              onClick={onDeferColor}
              className="h-6.5 px-2 text-[10.5px] font-semibold text-muted-foreground hover:text-foreground"
            >
              تعیین بعدی
            </Button>
          )}
          {!isAssigned && (
            <button
              type="button"
              aria-label="تعیین رنگ در مراحل بعد (بدون کد)"
              onClick={onDeferColor}
              className="sr-only"
            >
              تعیین رنگ در مراحل بعد
            </button>
          )}
          <Button
            type="button"
            variant={isExpanded ? "secondary" : "outline"}
            size="sm"
            aria-label={isExpanded ? "بستن پالت RAL / NCS / Nova" : "باز کردن پالت RAL / NCS / Nova"}
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((v) => !v)}
            className="h-6.5 gap-1 px-2 text-[10.5px] font-bold"
          >
            <span>{isExpanded ? "بستن پالت" : "پالت کامل"}</span>
            <span className="rounded bg-muted px-1 font-mono text-[9.5px] text-muted-foreground">
              {toFa(ALL_STANDARD_COLORS.length)}
            </span>
            {isExpanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          </Button>
        </div>
      </div>

      {/* ردیف ۲: پیشنهادهای سریع در حالت بسته (بدون تکرار با پالت باز) */}
      {!isExpanded && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] font-bold text-muted-foreground shrink-0 me-0.5">
            پیشنهادها:
          </span>
          {suggestedColors.map((entry) => {
            const isSelected = activeCode === entry.ralCode;
            return (
              <button
                key={entry.ralCode}
                type="button"
                aria-pressed={isSelected}
                aria-label={`انتخاب رنگ ${entry.ralCode} ${entry.nameFa}`}
                title={`${entry.ralCode} — ${entry.nameFa} (${entry.nameEn})`}
                onClick={() => onSelectRal(entry)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 transition-all",
                  isSelected
                    ? "border-emerald-600 bg-emerald-500/12 ring-1 ring-emerald-500/35"
                    : "border-border bg-background hover:border-violet-500/60 hover:bg-muted/50",
                )}
              >
                <span
                  className="size-3.5 shrink-0 rounded-full border border-black/20"
                  style={{ backgroundColor: entry.hex }}
                  aria-hidden="true"
                />
                <bdi dir="ltr" className="font-mono text-[10px] font-bold text-foreground">
                  {entry.ralCode}
                </bdi>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="inline-flex items-center rounded-full border border-dashed border-violet-500/50 bg-violet-500/5 px-2 py-0.5 text-[10px] font-bold text-violet-700 hover:bg-violet-500/10 dark:text-violet-300"
          >
            + سایر کدها (RAL / NCS / Nova)
          </button>
        </div>
      )}

      {/* پالت کامل بازشونده: کاشی‌های رنگی فشرده و چندسیستمی */}
      {isExpanded && (
        <div className="space-y-2 rounded-lg border bg-muted/20 p-2">
          {/* ردیف کنترل ۱: تب سیستم (همه / RAL / NCS / NOVA) + جست‌وجو */}
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <div
              className="inline-flex items-center rounded-lg border bg-background p-0.5 shrink-0"
              role="tablist"
              aria-label="سیستم کد رنگ"
            >
              <button
                type="button"
                role="tab"
                aria-selected={systemTab === "ALL"}
                onClick={() => setSystemTab("ALL")}
                className={cn(
                  "rounded-md px-2 py-1 text-[10.5px] font-bold transition-colors",
                  systemTab === "ALL"
                    ? "bg-violet-600 text-white"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                همه
              </button>
              {COLOR_SYSTEMS.map((sys) => (
                <button
                  key={sys.id}
                  type="button"
                  role="tab"
                  aria-selected={systemTab === sys.id}
                  title={sys.descriptionFa}
                  onClick={() => setSystemTab(sys.id)}
                  className={cn(
                    "rounded-md px-2 py-1 font-mono text-[10.5px] font-bold transition-colors",
                    systemTab === sys.id
                      ? "bg-violet-600 text-white"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {sys.shortLabel}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute start-2 top-2 size-3.5 text-muted-foreground" />
              <Input
                type="search"
                aria-label="جست‌وجوی کد یا نام رنگ"
                placeholder="جست‌وجو: 7035، NCS 0502، F497، کشمیر..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-7 ps-7 text-[11px] bg-background"
              />
            </div>
          </div>

          {/* ردیف کنترل ۲: فیلتر خانواده رنگی با نقطه رنگی */}
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="خانواده‌های رنگ">
            <button
              type="button"
              role="tab"
              aria-selected={family === "ALL"}
              onClick={() => setFamily("ALL")}
              className={cn(
                "rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors",
                family === "ALL" && !normalizedQuery
                  ? "border-violet-600 bg-violet-600 text-white"
                  : "border-border bg-background text-muted-foreground hover:bg-muted",
              )}
            >
              همه
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={family === "POPULAR"}
              onClick={() => setFamily("POPULAR")}
              className={cn(
                "rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors",
                family === "POPULAR" && !normalizedQuery
                  ? "border-violet-600 bg-violet-600 text-white"
                  : "border-border bg-background text-muted-foreground hover:bg-muted",
              )}
            >
              پرکاربرد
            </button>
            {RAL_FAMILIES.map((fam) => (
              <button
                key={fam.id}
                type="button"
                role="tab"
                aria-selected={family === fam.id}
                onClick={() => setFamily(fam.id)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors",
                  family === fam.id && !normalizedQuery
                    ? "border-violet-600 bg-violet-600 text-white"
                    : "border-border bg-background text-muted-foreground hover:bg-muted",
                )}
              >
                <span
                  className="size-2 rounded-full border border-black/20 shrink-0"
                  style={{ backgroundColor: FAMILY_DOT_HEX[fam.id] }}
                  aria-hidden="true"
                />
                <span>{fam.labelFa}</span>
              </button>
            ))}
          </div>

          {/* شبکه کاشی‌های رنگی فشرده (Visual Swatch Tiles) */}
          <div
            className={cn(
              "grid gap-1.5 overflow-y-auto pe-1 max-h-48",
              compact ? "grid-cols-4 sm:grid-cols-5" : "grid-cols-4 sm:grid-cols-6",
            )}
          >
            {filteredColors.map((entry) => {
              const isSelected = activeCode === entry.ralCode;
              const lightTile = isLightHex(entry.hex);
              return (
                <button
                  key={entry.ralCode}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`انتخاب رنگ ${entry.ralCode} ${entry.nameFa}`}
                  title={`${entry.ralCode} · ${entry.nameFa} (${entry.nameEn})`}
                  onMouseEnter={() => setHoveredEntry(entry)}
                  onFocus={() => setHoveredEntry(entry)}
                  onMouseLeave={() => setHoveredEntry((prev) => (prev?.ralCode === entry.ralCode ? null : prev))}
                  onClick={() => handleSelectTile(entry)}
                  className={cn(
                    "flex flex-col items-stretch rounded-lg border p-1 transition-all bg-background",
                    isSelected
                      ? "border-emerald-600 bg-emerald-500/10 ring-1 ring-emerald-500/40"
                      : "border-border hover:border-violet-500/60 hover:bg-muted/40",
                  )}
                >
                  <span
                    className="flex h-7 w-full items-center justify-center rounded-[5px] border border-black/15"
                    style={{ backgroundColor: entry.hex }}
                    aria-hidden="true"
                  >
                    {isSelected && (
                      <Check
                        className={cn("size-3.5", lightTile ? "text-slate-900" : "text-white")}
                      />
                    )}
                  </span>
                  <span className="mt-1 truncate text-center font-mono text-[9.5px] font-bold leading-none text-foreground">
                    <bdi dir="ltr">{systemTab === "ALL" ? entry.ralCode : entry.number}</bdi>
                  </span>
                </button>
              );
            })}
            {filteredColors.length === 0 && (
              <div className="col-span-full rounded-lg border border-dashed bg-background p-3 text-center text-[11px] text-muted-foreground">
                کد رنگی با عبارت «{query}» پیدا نشد. می‌توانید کد دلخواه را در کادر پایین ثبت کنید.
              </div>
            )}
          </div>

          {/* نوار پیش‌نمایش زنده زیر شبکه */}
          <div className="flex items-center justify-between gap-2 rounded-md border bg-background px-2 py-1 text-[10.5px]">
            {previewEntry ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="size-3.5 shrink-0 rounded border border-black/20"
                  style={{ backgroundColor: previewEntry.hex }}
                  aria-hidden="true"
                />
                <bdi dir="ltr" className="font-mono font-black text-foreground shrink-0">
                  {previewEntry.ralCode}
                </bdi>
                <span className="truncate font-semibold text-foreground">{previewEntry.nameFa}</span>
                <span className="hidden sm:inline truncate font-mono text-[9.5px] text-muted-foreground" dir="ltr">
                  ({previewEntry.nameEn})
                </span>
              </div>
            ) : (
              <span className="text-muted-foreground">
                روی هر رنگ بروید یا کلیک کنید ({toFa(filteredColors.length)} کد)
              </span>
            )}
            <span className="font-mono text-[9.5px] text-muted-foreground shrink-0" dir="ltr">
              {previewEntry?.hex ?? `${filteredColors.length} colors`}
            </span>
          </div>

          {/* ورودی تک‌خطی کد دلخواه / کارگاهی */}
          {onSelectCustom && (
            <div className="flex items-center gap-1.5 border-t border-border/60 pt-1.5">
              <input
                type="color"
                aria-label="رنگ نمایشی کد سفارشی"
                value={customHexInput}
                onChange={(e) => setCustomHexInput(e.target.value)}
                className="size-7 shrink-0 cursor-pointer rounded border bg-background p-0.5"
              />
              <Input
                aria-label="کد رنگ سفارشی"
                value={customCodeInput}
                onChange={(e) => setCustomCodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleApplyCustom();
                  }
                }}
                placeholder="کد دلخواه (RAL / NCS / NOVA / کارگاهی)..."
                className="h-7 flex-1 text-[11px] font-mono bg-background"
                dir="ltr"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-[11px] font-bold shrink-0"
                disabled={!customCodeInput.trim()}
                onClick={handleApplyCustom}
              >
                ثبت
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
