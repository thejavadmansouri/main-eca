"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeDollarSign, Check, Loader2, PackagePlus, ArrowDownToLine, Wrench, Search } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getBrands, getProductsPaged, setProductPrice } from "@/lib/api";
import { toFa } from "@/lib/format";
import { unitLabel } from "@/lib/currency";
import type { Product } from "@/lib/types";

import { BulkPriceDialog } from "./_components/bulk-price-dialog";

const PAGE_SIZE = 50;

/** آخرین قیمت فروش کالا، یا null اگر هیچ‌وقت قیمت نخورده. */
function currentSale(p: Product): number | null {
  return p.prices?.[0]?.salePrice ?? null;
}
function currentPurchase(p: Product): number | null {
  return p.prices?.[0]?.purchasePrice ?? null;
}

/**
 * قیمت‌گذاری کالاها — تکی، گروهی و برندی.
 *
 * کاتالوگ ۳۳ هزار کالا دارد و تقریباً هیچ‌کدام قیمت ندارند، پس این صفحه باید
 * هر سه مقیاس را پوشش بدهد: یک کالا، چند کالای انتخاب‌شده، و یک برند کامل.
 * قیمت‌گذاری تک‌تک از این حجم عملی نیست.
 */
export default function PricingPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [brandId, setBrandId] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkScope, setBulkScope] = useState<"selection" | "brand" | null>(null);
  /** ویرایش درجای قیمت فروش: id کالا → مقداری که تایپ شده. */
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [purchaseDrafts, setPurchaseDrafts] = useState<Record<string, number>>({});

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const brands = useQuery({ queryKey: ["brands"], queryFn: getBrands });

  const list = useQuery({
    queryKey: ["pricing-products", page, debounced, brandId],
    queryFn: () => getProductsPaged(page, PAGE_SIZE, debounced || undefined, brandId || undefined),
  });

  const rows = useMemo(() => list.data?.data ?? [], [list.data]);

  // با عوض‌شدن صفحه یا فیلتر، انتخاب و پیش‌نویس‌ها معنا ندارند.
  useEffect(() => { setSelected(new Set()); setDrafts({}); setPurchaseDrafts({}); }, [page, debounced, brandId]);

  const savePrice = useMutation({
    mutationFn: ({ id, ...prices }: { id: string; salePrice?: number; purchasePrice?: number }) =>
      setProductPrice(id, prices),
    onSuccess: (_r, v) => {
      toast.success("قیمت ثبت شد");
      setDrafts((d) => { const n = { ...d }; delete n[v.id]; return n; });
      setPurchaseDrafts((d) => { const n = { ...d }; delete n[v.id]; return n; });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["pricing-products"] });
    },
    onError: () => toast.error("ثبت قیمت ناموفق بود"),
  });

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  const allOnPageSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const brandName = brands.data?.find((b) => b.id === brandId)?.name ?? "";
  const missingCount = rows.filter((r) => currentSale(r) === null).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="قیمت خرید و فروش کالا"
        description="بهای خرید و قیمت فروش هر کالا را می‌توانید پیش از ورود موجودی تعیین کنید."
        icon={BadgeDollarSign}
        actions={
          <nav aria-label="عملیات مرتبط با قیمت کالا" className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-xl font-medium">
              <Link href="/admin/purchases">
                <PackagePlus className="size-4 text-primary" />
                ورود کالا با فاکتور خرید
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-xl font-medium">
              <Link href="/admin/inventory?tab=operations">
                <ArrowDownToLine className="size-4 text-emerald-600" />
                ورودی انبار
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 rounded-xl font-medium">
              <Link href="/admin/pricing/services">
                <Wrench className="size-4 text-amber-600" />
                نرخ خدمات کارگاه
              </Link>
            </Button>
          </nav>
        }
      />

      <Card className="p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-64 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجوی نام، کد یا شماره فنی…"
              className="h-9 ps-9"
            />
          </div>

          <Select
            value={brandId || "__all__"}
            onValueChange={(v) => {
              setBrandId(v === "__all__" ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-48">
              <SelectValue placeholder="همه‌ی برندها" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">همه‌ی برندها</SelectItem>
              {brands.data?.map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {selected.size > 0 && (
            <Button
              variant="default"
              size="sm"
              onClick={() => setBulkScope("selection")}
              className="h-9 font-bold bg-primary text-primary-foreground"
            >
              قیمت‌گذاری {toFa(selected.size)} کالای انتخاب‌شده
            </Button>
          )}

          {brandId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBulkScope("brand")}
              className="h-9"
            >
              کل برند {brandName && `«${brandName}»`}
            </Button>
          )}
        </div>
      </Card>

      {list.isLoading ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">
          کالایی پیدا نشد.
        </p>
      ) : (
        <Card className="overflow-hidden p-0">
          {missingCount > 0 && (
            <p className="border-b bg-amber-50 px-4 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-500">
              {toFa(missingCount)} کالا در این صفحه هنوز قیمت فروش ندارد.
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] table-fixed text-sm">
              <thead className="bg-muted/60">
                <tr className="text-muted-foreground">
                  <th className="w-12 p-2 text-center">
                    <Checkbox
                      aria-label="انتخاب همه‌ی این صفحه"
                      checked={allOnPageSelected}
                      onCheckedChange={(v) =>
                        setSelected(v === true ? new Set(rows.map((r) => r.id)) : new Set())
                      }
                    />
                  </th>
                  <th className="p-2 text-start font-medium">کالا و مشخصات</th>
                  <th className="w-40 p-2 text-start font-medium">بهای خرید</th>
                  <th className="w-52 p-2 text-start font-medium">
                    قیمت فروش <span className="font-normal opacity-70">({unitLabel()})</span>
                  </th>
                  <th className="w-24 p-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const sale = currentSale(p);
                  const draft = drafts[p.id];
                  const purchasePrice = purchaseDrafts[p.id];
                  const dirty = (draft !== undefined && draft !== sale) || (purchasePrice !== undefined && purchasePrice !== currentPurchase(p));
                  const saving = savePrice.isPending && savePrice.variables?.id === p.id;
                  return (
                    <tr key={p.id} className="border-t align-middle hover:bg-muted/30">
                      <td className="p-2 text-center">
                        <Checkbox
                          aria-label={`انتخاب ${p.name}`}
                          checked={selected.has(p.id)}
                          onCheckedChange={() => toggle(p.id)}
                        />
                      </td>
                      <td className="p-2">
                        <div className="truncate font-semibold text-foreground">{p.name}</div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                          <span dir="ltr" className="font-mono text-[11px] bg-muted/60 px-1 rounded">
                            {p.sku ?? "—"}
                          </span>
                          {p.brand?.name && (
                            <span>• {p.brand.name}</span>
                          )}
                        </div>
                      </td>
                      <td className="p-2 tabular-nums text-muted-foreground">
                        <MoneyInput aria-label={`بهای خرید ${p.name}`} placeholder="تعیین نشده" value={purchasePrice ?? currentPurchase(p) ?? 0} onChange={n => setPurchaseDrafts(d => ({ ...d, [p.id]: n }))} />
                      </td>
                      <td className="p-2">
                        <MoneyInput
                          placeholder="قیمت را وارد کنید"
                          className={`h-10 text-right text-base font-semibold tabular-nums font-mono ${
                            sale === null && draft === undefined
                              ? "border-amber-500 bg-amber-50 placeholder:text-xs placeholder:font-normal placeholder:text-amber-600 dark:bg-amber-950/30"
                              : ""
                          }`}
                          value={draft !== undefined ? draft : (sale ?? 0)}
                          onChange={(n) =>
                            setDrafts((d) => ({ ...d, [p.id]: n }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && dirty) {
                              savePrice.mutate({ id: p.id, salePrice: draft, purchasePrice });
                            }
                          }}
                        />
                      </td>
                      <td className="p-2">
                        {dirty && (
                          <Button
                            size="sm"
                            disabled={saving}
                            onClick={() => savePrice.mutate({ id: p.id, salePrice: draft, purchasePrice })}
                          >
                            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                            ثبت
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              صفحه {toFa(page)} از {toFa(list.data?.meta.lastPage ?? 1)} ·{" "}
              {toFa(list.data?.meta.total ?? 0)} کالا
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                قبلی
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= (list.data?.meta.lastPage ?? 1)}
                onClick={() => setPage((p) => p + 1)}
              >
                بعدی
              </Button>
            </div>
          </div>
        </Card>
      )}

      <BulkPriceDialog
        open={bulkScope !== null}
        select={
          bulkScope === "brand"
            ? { brandId }
            : { productIds: [...selected] }
        }
        scopeLabel={
          bulkScope === "brand"
            ? `همه‌ی کالاهای برند «${brandName}»`
            : `${toFa(selected.size)} کالای انتخاب‌شده`
        }
        onDone={() => {
          setBulkScope(null);
          setSelected(new Set());
          qc.invalidateQueries({ queryKey: ["pricing-products"] });
        }}
        onClose={() => setBulkScope(null)}
      />
    </div>
  );
}
