"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Eye, Layers, Ruler, Search, Wrench, X } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PLUS_CHOOB_DOORS,
  type PlusChoobDoorEntry,
  type PlusChoobSeries,
} from "@/lib/plus-choob-catalog";
import { formatThicknessFa } from "../_components/home-sections";
import { toFa } from "@/lib/format";

const SERIES_TABS: { id: "ALL" | PlusChoobSeries; title: string; count: number }[] = [
  { id: "ALL", title: "همه مدل‌ها", count: 34 },
  { id: "DN", title: "نئوکلاسیک", count: 11 },
  { id: "DC", title: "کلاسیک", count: 13 },
  { id: "DL", title: "شیاردار لوور", count: 9 },
  { id: "DE", title: "انزو براق", count: 1 },
];

export default function PlusChoobDoorsCatalogPage() {
  const [series, setSeries] = React.useState<"ALL" | PlusChoobSeries>("ALL");
  const [coating, setCoating] = React.useState<"ALL" | "POLY" | "MEMBRANE">("ALL");
  const [q, setQ] = React.useState("");
  const [selectedDoor, setSelectedDoor] = React.useState<PlusChoobDoorEntry | null>(
    null
  );

  const filtered = React.useMemo(() => {
    const term = q.trim().toLowerCase();
    return PLUS_CHOOB_DOORS.filter((d) => {
      if (series !== "ALL" && d.series !== series) return false;
      if (coating === "POLY" && !d.supportsPolyurethane) return false;
      if (coating === "MEMBRANE" && !d.supportsMembrane) return false;
      if (term) {
        const hay = `${d.code} ${d.numericCode} ${d.titleFa} ${d.descriptionFa}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [series, coating, q]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-7">
      {/* هدر تمیز و کاربردی بدون شعارهای شاعرانه */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-[#0C333A] sm:text-2xl dark:text-white">
            کاتالوگ درب‌های کابینت CNC یک‌تکه ({toFa(PLUS_CHOOB_DOORS.length)} مدل)
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            تولید سفارشی در ابعاد دلخواه روی ورق ۱۶، ۱۸ و ۲۵ میل با روکش ممبران یا رنگ پلی‌اورتان.
          </p>
        </div>

        <Link href="/shop/custom-order" className="pc-btn pc-btn-primary text-xs">
          <Ruler className="size-4" aria-hidden />
          ورود مستقیم به فرم ثبت ابعاد
        </Link>
      </div>

      {/* باکس فیلتر تمیز (بدون sticky دوم که زیر هدر می‌رفت و بدون به‌هم‌ریختگی BiDi) */}
      <div className="kardo-card mb-6 space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* چیپ‌های سری بدون تداخل حروف انگلیسی و پرانتز فارسی */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SERIES_TABS.map((tab) => {
              const active = series === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSeries(active && tab.id !== "ALL" ? "ALL" : tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? "border-[#0C333A] bg-[#0C333A] text-white"
                      : "border-border bg-card text-foreground hover:border-[#0C333A]/40"
                  }`}
                >
                  <span>{tab.title}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {toFa(tab.count)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* فیلتر پوشش */}
          <div className="apple-segmented" role="tablist" aria-label="فیلتر نوع پوشش">
            {[
              { id: "ALL", label: "همه پوشش‌ها" },
              { id: "MEMBRANE", label: "روکش ممبران" },
              { id: "POLY", label: "رنگ پلی‌اورتان" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={coating === item.id}
                data-active={coating === item.id}
                onClick={() => setCoating(item.id as typeof coating)}
                className="apple-seg-item"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* ردیف جستجو با عرض کامل و خوانا */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="جستجوی کد مدل یا نوع درب (مثلاً 2057 یا شیکر)…"
              aria-label="جستجوی مدل درب"
              className="h-9 w-full rounded-xl border border-border bg-background pr-9 pl-7 text-xs outline-none transition-colors focus:border-[#0C333A] focus:bg-card"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="پاک کردن جستجو"
                className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>

          <span className="text-xs font-semibold text-muted-foreground">
            نمایش <strong className="text-foreground">{toFa(filtered.length)}</strong> مدل
          </span>
        </div>
      </div>

      {/* گرید کارت‌های درب */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {filtered.map((door) => (
          <article
            key={door.id}
            className="kardo-card-interactive group flex flex-col overflow-hidden"
          >
            {/* تصویر قابل کلیک با دکمه بزرگ‌نمایی پرکنتراست تیره */}
            <button
              type="button"
              onClick={() => setSelectedDoor(door)}
              aria-label={`بزرگ‌نمایی و مشخصات فنی ${door.code}`}
              className="pc-turquoise-stage relative aspect-[4/4.7] w-full cursor-pointer overflow-hidden p-4 text-right"
            >
              <img
                src={door.imagePath}
                alt={`${door.code} — ${door.titleFa}`}
                loading="lazy"
                className="h-full w-full object-contain drop-shadow-[0_12px_20px_rgba(7,31,36,0.30)] transition-transform duration-300 group-hover:scale-[1.03]"
              />

              {/* کد انگلیسی تمیز بدون مخلوط شدن با ارقام فارسی */}
              <span
                dir="ltr"
                className="absolute right-3 top-3 rounded-lg bg-[#071F24]/90 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-[#EBAA84]"
              >
                {door.code}
              </span>

              {/* ضخامت فارسی تمیز به جای ۱۸MM/۱۶MM */}
              <span className="absolute left-3 top-3 rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#0C333A] shadow-2xs">
                {formatThicknessFa(door.thicknessesMm)}
              </span>

              {/* دکمه تیره با کنتراست بالا روی درب‌های روشن */}
              <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-[#071F24]/85 px-2.5 py-1 text-[11px] font-bold text-white transition-colors group-hover:bg-[#071F24]">
                <Eye className="size-3.5 text-[#EBAA84]" aria-hidden />
                مشخصات فنی
              </span>
            </button>

            <div className="flex flex-1 flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="apple-pill" data-tone="turquoise">
                  {door.cncBadgeFa}
                </span>
                <span className="apple-pill" data-tone="copper">
                  {door.finishLabelFa}
                </span>
              </div>

              <h2 className="text-sm font-extrabold leading-snug text-foreground">
                {door.titleFa}
              </h2>
              <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                {door.descriptionFa}
              </p>

              <div className="mt-auto pt-3">
                <Link
                  href={`/shop/custom-order?code=${encodeURIComponent(door.code)}`}
                  className="pc-btn pc-btn-copper w-full py-2 text-xs"
                >
                  <Ruler className="size-3.5" aria-hidden />
                  ثبت ابعاد برای این مدل
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* مودال مشخصات فنی ابزار CNC */}
      <Dialog
        open={Boolean(selectedDoor)}
        onOpenChange={(open) => !open && setSelectedDoor(null)}
      >
        <DialogContent className="max-w-2xl overflow-hidden rounded-3xl p-0">
          {selectedDoor && (
            <div className="grid sm:grid-cols-[1fr_1.15fr]">
              <div className="pc-turquoise-stage flex items-center justify-center p-6">
                <img
                  src={selectedDoor.imagePath}
                  alt={selectedDoor.titleFa}
                  className="max-h-80 w-auto object-contain drop-shadow-[0_16px_24px_rgba(7,31,36,0.34)]"
                />
              </div>
              <div className="flex flex-col justify-between gap-4 p-6">
                <div className="space-y-3">
                  <DialogHeader>
                    <div className="flex items-center justify-between gap-2 pe-6">
                      <span
                        dir="ltr"
                        className="rounded-lg bg-[#0C333A] px-3 py-1 font-mono text-xs font-bold text-[#EBAA84]"
                      >
                        {selectedDoor.code}
                      </span>
                      <span className="apple-pill" data-tone="turquoise">
                        {formatThicknessFa(selectedDoor.thicknessesMm)}
                      </span>
                    </div>
                    <DialogTitle className="pt-2 text-right text-lg font-extrabold">
                      {selectedDoor.titleFa}
                    </DialogTitle>
                  </DialogHeader>

                  <p className="text-xs leading-6 text-muted-foreground">
                    {selectedDoor.descriptionFa}
                  </p>

                  <div className="space-y-2 rounded-2xl border bg-muted/40 p-3.5 text-xs">
                    <div className="flex items-start gap-2">
                      <Wrench className="mt-0.5 size-4 shrink-0 text-[#B8643B]" aria-hidden />
                      <span>
                        <strong>پروفیل ابزار CNC:</strong> {selectedDoor.cncEvidenceFa}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Layers className="size-4 shrink-0 text-[#195A63]" aria-hidden />
                      <span>
                        <strong>ضخامت ورق قابل اجرا:</strong>{" "}
                        {formatThicknessFa(selectedDoor.thicknessesMm)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="size-4 shrink-0 text-[#1D7A5F]" aria-hidden />
                      <span>
                        <strong>پوشش‌های قابل سفارش:</strong> {selectedDoor.finishLabelFa}
                      </span>
                    </div>
                  </div>
                </div>

                <Link
                  href={`/shop/custom-order?code=${encodeURIComponent(selectedDoor.code)}`}
                  className="pc-btn pc-btn-copper w-full"
                >
                  <Ruler className="size-4" aria-hidden />
                  ثبت ابعاد و سفارش تولید
                </Link>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
