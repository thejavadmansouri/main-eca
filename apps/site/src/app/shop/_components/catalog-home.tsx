"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ListFilter, Ruler, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
} from "@/components/ui/pagination";

import { ProductCard } from "./product-card";
import {
  WoodStoreHero,
  VehicleStrip,
  CategoryTiles,
  BrandStrip,
} from "./home-sections";
import { useShopSettings } from "./settings";
import {
  assetUrl,
  getShopBanners,
  getShopFacets,
  getShopProducts,
} from "@/lib/shop-api";
import { faToEn, parseNum, toFa } from "@/lib/format";

const SORTS: { value: string; label: string }[] = [
  { value: "newest", label: "جدیدترین" },
  { value: "cheapest", label: "ارزان‌ترین" },
  { value: "expensive", label: "گران‌ترین" },
  { value: "name", label: "الفبا" },
];

export function CatalogHome() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings } = useShopSettings();
  const catalogRef = React.useRef<HTMLDivElement>(null);

  const q = searchParams.get("q") ?? "";
  const categoryId = searchParams.get("category") ?? undefined;
  const brandId = searchParams.get("brand") ?? undefined;
  const vehicleId = searchParams.get("vehicle") ?? undefined;
  const sort = (searchParams.get("sort") ?? "newest") as
    | "newest"
    | "cheapest"
    | "expensive"
    | "name";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1"));
  const inStock = searchParams.get("inStock") === "true";
  const minPriceParam = searchParams.get("minPrice") ?? "";
  const maxPriceParam = searchParams.get("maxPrice") ?? "";
  const numOrUndef = (s: string) => {
    const n = Number(s.replace(/[^\d]/g, ""));
    return s && Number.isFinite(n) ? n : undefined;
  };

  const setParams = React.useCallback(
    (patch: Record<string, string | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === "") next.delete(k);
        else next.set(k, v);
      }
      if (patch.page === undefined) next.delete("page");
      const qs = next.toString();
      router.push(qs ? `/shop?${qs}` : "/shop", { scroll: false });
    },
    [router, searchParams]
  );

  const facetsQuery = useQuery({
    queryKey: ["shop", "facets"],
    queryFn: getShopFacets,
    staleTime: 60_000,
  });
  const bannerQuery = useQuery({
    queryKey: ["shop", "banners"],
    queryFn: getShopBanners,
    staleTime: 60_000,
  });

  const productsQuery = useQuery({
    queryKey: [
      "shop",
      "products",
      {
        q,
        categoryId,
        brandId,
        vehicleId,
        sort,
        page,
        inStock,
        minPriceParam,
        maxPriceParam,
      },
    ],
    queryFn: () =>
      getShopProducts({
        q: q || undefined,
        categoryId,
        brandId,
        vehicleModelId: vehicleId,
        sort,
        page,
        pageSize: 20,
        inStock,
        minPrice: numOrUndef(minPriceParam),
        maxPrice: numOrUndef(maxPriceParam),
      }),
    placeholderData: (prev) => prev,
  });

  const loading = productsQuery.isLoading;
  const data = productsQuery.data;
  const facets = facetsQuery.data;

  const activeCategory = facets?.categories.find((c) => c.id === categoryId)?.name;
  const activeVehicle = facets?.vehicles.find((v) => v.id === vehicleId)?.name;
  const activeBrand = facets?.brands.find((b) => b.id === brandId)?.name;

  const [minInput, setMinInput] = React.useState(minPriceParam);
  const [maxInput, setMaxInput] = React.useState(maxPriceParam);
  React.useEffect(() => {
    setMinInput(minPriceParam);
    setMaxInput(maxPriceParam);
  }, [minPriceParam, maxPriceParam]);

  const faMoney = (n: number) => `${n.toLocaleString("fa-IR")} تومان`;
  const hasFilters =
    Boolean(q) ||
    Boolean(categoryId) ||
    Boolean(brandId) ||
    Boolean(vehicleId) ||
    inStock ||
    Boolean(minPriceParam) ||
    Boolean(maxPriceParam);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      {page === 1 && !q && !categoryId && (
        <WoodStoreHero
          shopName={settings?.name}
          onExploreCatalog={() =>
            catalogRef.current?.scrollIntoView({ behavior: "smooth" })
          }
        />
      )}

      {bannerQuery.data &&
        bannerQuery.data.length > 0 &&
        page === 1 &&
        !categoryId &&
        !q && (
          <div className="mb-7 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {bannerQuery.data.map((b) => (
              <a
                key={b.id}
                href={b.linkUrl ?? "/shop"}
                className="kardo-card-interactive relative block aspect-[3/1] overflow-hidden bg-muted lg:aspect-auto lg:min-h-32"
              >
                {b.imageUrl && (
                  <img
                    src={assetUrl(b.imageUrl)}
                    alt={b.title ?? "بنر"}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                {b.title && (
                  <span className="absolute bottom-2.5 right-3 rounded-xl bg-black/65 px-3 py-1 text-xs font-bold text-white">
                    {b.title}
                  </span>
                )}
              </a>
            ))}
          </div>
        )}

      {!q && (
        <>
          <CategoryTiles
            categories={facets?.categories ?? []}
            activeId={categoryId}
            onSelect={(id) => setParams({ category: id, brand: undefined })}
          />
          <VehicleStrip
            vehicles={facets?.vehicles ?? []}
            activeId={vehicleId}
            onSelect={(id) => setParams({ vehicle: id })}
          />
        </>
      )}

      {/* نوار فیلتر فشرده و یک‌ردیفه بدون دراپ‌داون تکراری */}
      <div ref={catalogRef} className="kardo-card mb-5 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-2 text-xs">
              <Switch
                id="filter-instock"
                checked={inStock}
                onCheckedChange={(v) =>
                  setParams({ inStock: v ? "true" : undefined })
                }
              />
              <label
                htmlFor="filter-instock"
                className="cursor-pointer select-none font-bold"
              >
                فقط موجودها
              </label>
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor="filter-min" className="text-xs text-muted-foreground">
                قیمت از
              </label>
              <Input
                id="filter-min"
                inputMode="numeric"
                className="h-8 w-24 rounded-lg text-center text-xs tabular-nums"
                placeholder="۰"
                value={minInput}
                onChange={(e) => {
                  const en = faToEn(e.target.value).replace(/[^\d]/g, "");
                  setMinInput(en ? toFa(Number(en).toLocaleString("en-US")) : "");
                }}
              />
              <label htmlFor="filter-max" className="text-xs text-muted-foreground">
                تا
              </label>
              <Input
                id="filter-max"
                inputMode="numeric"
                className="h-8 w-28 rounded-lg text-center text-xs tabular-nums"
                placeholder="۱۰,۰۰۰,۰۰۰"
                value={maxInput}
                onChange={(e) => {
                  const en = faToEn(e.target.value).replace(/[^\d]/g, "");
                  setMaxInput(en ? toFa(Number(en).toLocaleString("en-US")) : "");
                }}
              />
              <button
                type="button"
                onClick={() => {
                  const min = parseNum(minInput);
                  const max = parseNum(maxInput);
                  setParams({
                    minPrice: min > 0 ? String(min) : undefined,
                    maxPrice: max > 0 ? String(max) : undefined,
                  });
                }}
                className="h-8 rounded-lg border bg-muted/70 px-2.5 text-xs font-bold hover:bg-muted"
              >
                اعمال
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {data && data.total > 0 && (
              <span className="hidden text-xs font-semibold tabular-nums text-muted-foreground lg:inline">
                {toFa(data.total)} کالا
              </span>
            )}

            <div className="hidden md:block">
              <div className="apple-segmented" role="tablist" aria-label="مرتب‌سازی">
                {SORTS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    role="tab"
                    aria-selected={sort === s.value}
                    data-active={sort === s.value}
                    onClick={() => setParams({ sort: s.value })}
                    className="apple-seg-item"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:hidden">
              <Select value={sort} onValueChange={(v) => setParams({ sort: v })}>
                <SelectTrigger className="h-8 w-28 rounded-lg text-xs" aria-label="مرتب‌سازی">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORTS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {hasFilters && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t pt-2.5">
            {q && (
              <Badge variant="secondary" className="gap-1 rounded-full px-2.5">
                جستجو: {q}
                <button
                  type="button"
                  onClick={() => setParams({ q: undefined })}
                  aria-label="حذف جستجو"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            )}
            {activeCategory && (
              <Badge variant="secondary" className="gap-1 rounded-full px-2.5">
                {activeCategory}
                <button
                  type="button"
                  onClick={() => setParams({ category: undefined, brand: undefined })}
                  aria-label="حذف دسته"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            )}
            {activeVehicle && (
              <Badge variant="secondary" className="gap-1 rounded-full px-2.5">
                {activeVehicle}
                <button
                  type="button"
                  onClick={() => setParams({ vehicle: undefined })}
                  aria-label="حذف فیلتر سری"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            )}
            {activeBrand && (
              <Badge variant="secondary" className="gap-1 rounded-full px-2.5">
                {activeBrand}
                <button
                  type="button"
                  onClick={() => setParams({ brand: undefined })}
                  aria-label="حذف فیلتر برند"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            )}
            {inStock && (
              <Badge variant="secondary" className="gap-1 rounded-full px-2.5">
                فقط موجودها
                <button
                  type="button"
                  onClick={() => setParams({ inStock: undefined })}
                  aria-label="حذف فیلتر موجودی"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            )}
            {(minPriceParam || maxPriceParam) && (
              <Badge variant="secondary" className="gap-1 rounded-full px-2.5">
                {numOrUndef(minPriceParam) != null
                  ? `از ${faMoney(numOrUndef(minPriceParam)!)}`
                  : ""}
                {numOrUndef(minPriceParam) != null && numOrUndef(maxPriceParam) != null
                  ? " تا "
                  : ""}
                {numOrUndef(maxPriceParam) != null
                  ? `${faMoney(numOrUndef(maxPriceParam)!)}`
                  : ""}
                <button
                  type="button"
                  onClick={() =>
                    setParams({ minPrice: undefined, maxPrice: undefined })
                  }
                  aria-label="حذف فیلتر قیمت"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </Badge>
            )}
            <button
              type="button"
              onClick={() =>
                setParams({
                  q: undefined,
                  category: undefined,
                  brand: undefined,
                  vehicle: undefined,
                  inStock: undefined,
                  minPrice: undefined,
                  maxPrice: undefined,
                })
              }
              className="ms-1 text-xs font-bold text-destructive hover:underline"
            >
              حذف همه فیلترها
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <ProductGridSkeleton />
      ) : data && data.items.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {data.items.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          {data.pageCount > 1 && (
            <Pagination className="mt-8">
              <PaginationContent>
                <PaginationItem>
                  <PaginationLink
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      if (data.page > 1) setParams({ page: String(data.page - 1) });
                    }}
                    aria-disabled={data.page <= 1}
                  >
                    قبلی
                  </PaginationLink>
                </PaginationItem>
                {Array.from({ length: data.pageCount }, (_, i) => i + 1).map((p) => (
                  <PaginationItem key={p}>
                    <PaginationLink
                      href="#"
                      isActive={p === data.page}
                      onClick={(e) => {
                        e.preventDefault();
                        if (p !== data.page) setParams({ page: String(p) });
                      }}
                    >
                      {toFa(p)}
                    </PaginationLink>
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationLink
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      if (data.page < data.pageCount)
                        setParams({ page: String(data.page + 1) });
                    }}
                    aria-disabled={data.page >= data.pageCount}
                  >
                    بعدی
                  </PaginationLink>
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}

          {!q && (
            <BrandStrip
              brands={facets?.brands ?? []}
              activeId={brandId}
              onSelect={(id) => setParams({ brand: id })}
            />
          )}
        </>
      ) : (
        <EmptyState
          hasFilters={hasFilters}
          onReset={() =>
            setParams({
              q: undefined,
              category: undefined,
              brand: undefined,
              vehicle: undefined,
              inStock: undefined,
              minPrice: undefined,
              maxPrice: undefined,
            })
          }
        />
      )}
    </div>
  );
}

function ProductGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="kardo-card space-y-3 p-3.5">
          <div className="pc-velvet-skeleton aspect-square w-full rounded-xl" />
          <div className="pc-velvet-skeleton h-4 w-3/4 rounded-lg" />
          <div className="pc-velvet-skeleton h-4 w-1/2 rounded-lg" />
          <div className="pc-velvet-skeleton h-9 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  hasFilters,
  onReset,
}: {
  hasFilters: boolean;
  onReset?: () => void;
}) {
  return (
    <div className="kardo-card flex flex-col items-center justify-center gap-3 px-4 py-14 text-center">
      <ListFilter className="size-9 text-muted-foreground/40" aria-hidden />
      <p className="text-base font-bold">
        {hasFilters ? "کالایی با این فیلترها پیدا نشد" : "کالایی در این بخش ثبت نشده است"}
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
        {hasFilters && onReset && (
          <button type="button" className="pc-btn pc-btn-outline text-xs" onClick={onReset}>
            حذف فیلترها
          </button>
        )}
        <Link href="/shop/doors" className="pc-btn pc-btn-copper text-xs">
          کاتالوگ درب‌های CNC
        </Link>
        <Link href="/shop/custom-order" className="pc-btn pc-btn-primary text-xs">
          <Ruler className="size-4" aria-hidden />
          سفارش برش سفارشی
        </Link>
      </div>
    </div>
  );
}
