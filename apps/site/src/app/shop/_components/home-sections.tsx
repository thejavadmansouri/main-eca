"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Boxes,
  DoorOpen,
  Hammer,
  Layers,
  PaintBucket,
  PanelTop,
  Ruler,
  Wrench,
} from "lucide-react";

import { PLUS_CHOOB_DOORS } from "@/lib/plus-choob-catalog";
import { toFa } from "@/lib/format";
import type { ShopFacetItem, ShopVehicleFacet } from "@/lib/shop-types";

const FEATURED_DOORS = [
  PLUS_CHOOB_DOORS.find((d) => d.code === "DC 2050"),
  PLUS_CHOOB_DOORS.find((d) => d.code === "DN 2035"),
  PLUS_CHOOB_DOORS.find((d) => d.code === "DL 2094"),
  PLUS_CHOOB_DOORS.find((d) => d.code === "DE 2070"),
].filter(Boolean) as typeof PLUS_CHOOB_DOORS;

export function formatThicknessFa(mmList: number[]): string {
  return `${mmList.map((n) => toFa(n)).join(" و ")} میل`;
}

export function WoodStoreHero({
  onExploreCatalog,
}: {
  shopName?: string;
  onExploreCatalog?: () => void;
}) {
  return (
    <>
      {/* بنر صنعتی و مستقیم بدون شعارهای مصنوعی و دایره‌های نوری */}
      <section
        aria-label="معرفی خدمات و محصولات"
        className="pc-hero-stage mb-7 rounded-2xl p-6 text-white sm:p-8"
      >
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2.5">
            <h1 className="text-xl font-black leading-snug sm:text-2xl lg:text-3xl">
              فروش آنلاین ورق MDF، یراق‌آلات و درب کابینت CNC
            </h1>
            <p className="text-sm leading-7 text-[#CBE2E3]">
              موجودی و قیمت روز ورق ام‌دی‌اف و هایگلاس، نوارلبه PVC و یراق‌آلات آرام‌بند — همراه
              با ثبت آنلاین لیست برش و سفارش درب سفارشی به میلی‌متر.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <Link href="/shop/doors" className="pc-btn pc-btn-copper text-xs sm:text-sm">
              <DoorOpen className="size-4" aria-hidden />
              کاتالوگ درب‌های CNC ({toFa(PLUS_CHOOB_DOORS.length)} مدل)
            </Link>
            <Link
              href="/shop/custom-order"
              className="pc-btn pc-btn-turquoise text-xs sm:text-sm"
            >
              <Ruler className="size-4" aria-hidden />
              ثبت لیست برش و ابعاد
            </Link>
            {onExploreCatalog && (
              <button
                type="button"
                onClick={onExploreCatalog}
                className="pc-btn pc-btn-glass text-xs sm:text-sm"
              >
                مشاهده کالاها
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ۴ نمونه واقعی درب CNC با کد لاتین تمیز و ضخامت فارسی */}
      <section aria-label="نمونه طرح‌های درب CNC" className="mb-8">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#0C333A] dark:text-white">
            نمونه مدل‌های درب کابینت CNC قابل سفارش
          </h2>
          <Link
            href="/shop/doors"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#B8643B] hover:underline"
          >
            همه {toFa(PLUS_CHOOB_DOORS.length)} مدل درب
            <ArrowLeft className="size-3.5" aria-hidden />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          {FEATURED_DOORS.map((door) => (
            <Link
              key={door.id}
              href={`/shop/custom-order?code=${encodeURIComponent(door.code)}`}
              className="kardo-card-interactive group flex flex-col overflow-hidden"
            >
              <div className="pc-turquoise-stage relative aspect-[4/4.4] overflow-hidden p-4">
                <img
                  src={door.imagePath}
                  alt={`${door.code} — ${door.titleFa}`}
                  loading="lazy"
                  className="h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(7,31,36,0.28)] transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span
                  dir="ltr"
                  className="absolute right-2.5 top-2.5 rounded-lg bg-[#071F24]/90 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#EBAA84]"
                >
                  {door.code}
                </span>
                <span className="absolute left-2.5 top-2.5 rounded-lg bg-white/95 px-2 py-0.5 text-[11px] font-bold text-[#0C333A]">
                  {formatThicknessFa(door.thicknessesMm)}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3.5">
                <h3 className="line-clamp-1 text-xs font-extrabold text-foreground sm:text-sm">
                  {door.titleFa}
                </h3>
                <span className="text-[11px] text-muted-foreground">
                  {door.finishLabelFa}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

export function VehicleStrip({
  vehicles,
  activeId,
  onSelect,
}: {
  vehicles: ShopVehicleFacet[];
  activeId?: string;
  onSelect: (id: string | undefined) => void;
}) {
  if (!vehicles.length) return null;
  return (
    <section aria-label="فیلتر سری" className="mb-6">
      <div className="scroll-thin -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {vehicles.map((v) => {
          const active = v.id === activeId;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelect(active ? undefined : v.id)}
              aria-pressed={active}
              className={`pc-btn pc-btn-pill shrink-0 ${
                active
                  ? "pc-btn-primary"
                  : "border border-border bg-card text-foreground"
              }`}
            >
              <span>{v.name}</span>
              <span className="rounded-full bg-black/10 px-1.5 text-[11px] tabular-nums">
                {toFa(v.count)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function categoryIcon(name: string) {
  if (
    name.includes("ورق") ||
    name.includes("ام‌دی‌اف") ||
    name.includes("ام دی اف") ||
    name.includes("MDF") ||
    name.includes("هایگلاس")
  ) {
    return Layers;
  }
  if (name.includes("درب") || name.includes("ممبران") || name.includes("کابینت")) {
    return DoorOpen;
  }
  if (
    name.includes("یراق") ||
    name.includes("لولا") ||
    name.includes("ریل") ||
    name.includes("جک") ||
    name.includes("دستگیره")
  ) {
    return Wrench;
  }
  if (name.includes("نوار") || name.includes("PVC")) {
    return Ruler;
  }
  if (name.includes("صفحه") || name.includes("کورین")) {
    return PanelTop;
  }
  if (name.includes("رنگ") || name.includes("چسب") || name.includes("روکش")) {
    return PaintBucket;
  }
  if (name.includes("ابزار") || name.includes("پیچ") || name.includes("اتصالات")) {
    return Hammer;
  }
  return Boxes;
}

export function CategoryTiles({
  categories,
  activeId,
  onSelect,
}: {
  categories: ShopFacetItem[];
  activeId?: string;
  onSelect: (id: string | undefined) => void;
}) {
  if (!categories.length) return null;
  return (
    <section aria-label="دسته‌بندی کالاها" className="mb-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-extrabold text-[#0C333A]">
          دسته‌بندی کالاهای انبار
        </h2>
        {activeId && (
          <button
            type="button"
            onClick={() => onSelect(undefined)}
            className="text-xs font-bold text-[#B8643B] hover:underline"
          >
            نمایش همه دسته‌ها
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {categories.map((c) => {
          const Icon = categoryIcon(c.name);
          const active = c.id === activeId;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(active ? undefined : c.id)}
              aria-pressed={active}
              className={`kardo-card-interactive flex items-center gap-3 p-3.5 text-right ${
                active ? "border-[#0C333A] bg-[#E3F2F3]/70" : ""
              }`}
            >
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                  active
                    ? "bg-[#0C333A] text-[#EBAA84]"
                    : "bg-[#E3F2F3] text-[#0C333A]"
                }`}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <span className="block truncate text-xs font-extrabold sm:text-sm">
                  {c.name}
                </span>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {toFa(c.count)} کالا
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function BrandStrip({
  brands,
  activeId,
  onSelect,
}: {
  brands: ShopFacetItem[];
  activeId?: string;
  onSelect: (id: string | undefined) => void;
}) {
  if (!brands.length) return null;
  return (
    <section aria-label="برندهای موجود" className="mt-8">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-[#0C333A]">فیلتر برند</h2>
        {activeId && (
          <button
            type="button"
            onClick={() => onSelect(undefined)}
            className="text-xs font-bold text-[#B8643B] hover:underline"
          >
            همه برندها
          </button>
        )}
      </div>
      <div className="scroll-thin -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {brands.map((b) => {
          const active = b.id === activeId;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelect(active ? undefined : b.id)}
              aria-pressed={active}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                active
                  ? "border-[#0C333A] bg-[#0C333A] text-white"
                  : "border-border bg-card text-foreground hover:border-[#0C333A]/40"
              }`}
            >
              <span>{b.name}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                }`}
              >
                {toFa(b.count)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
