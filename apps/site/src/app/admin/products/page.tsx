"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Package, Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { listSiteProducts, setSiteProductOnline } from "@/lib/api";
import { toFa } from "@/lib/format";

export default function AdminSiteProductsPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = React.useState("");
  const [showAll, setShowAll] = React.useState(false);

  const productsQuery = useQuery({
    queryKey: ["site-admin", "products", q, showAll],
    queryFn: () =>
      listSiteProducts({
        q: q.trim() || undefined,
        all: showAll,
      }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, showOnline }: { id: string; showOnline: boolean }) =>
      setSiteProductOnline(id, showOnline),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.showOnline
          ? "نمایش کالا در فروشگاه فعال شد"
          : "کالا از ویترین فروشگاه مخفی شد"
      );
      queryClient.invalidateQueries({ queryKey: ["site-admin", "products"] });
      queryClient.invalidateQueries({ queryKey: ["site-admin", "overview"] });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "تغییر وضعیت ناموفق بود"),
  });

  const items = productsQuery.data?.items ?? [];
  const priceUnitLabel =
    productsQuery.data?.unit === "RIAL" ? "ریال" : "تومان";

  return (
    <div className="space-y-5">
      <div className="kardo-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-[#0C333A]">
            <Package className="size-5 text-[#B8643B]" aria-hidden />
            کالاهای فروشگاه آنلاین ({toFa(productsQuery.data?.total ?? 0)})
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            قیمت و موجودی از انبار همگام می‌شود؛ از این صفحه می‌توانید نمایش هر کالا در سایت را فعال یا غیرفعال کنید.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-1.5">
            <Switch
              id="toggle-all-warehouse"
              checked={showAll}
              onCheckedChange={setShowAll}
            />
            <Label
              htmlFor="toggle-all-warehouse"
              className="cursor-pointer text-xs font-bold"
            >
              نمایش همه کالاهای انبار
            </Label>
          </div>

          <div className="relative w-full sm:w-60">
            <Search
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="جستجوی نام کالا…"
              className="h-9 rounded-xl pr-9 text-xs"
            />
          </div>
        </div>
      </div>

      <div className="kardo-table-wrapper">
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-right text-xs font-extrabold text-[#0C333A]">
              <th className="p-3.5">نام کالا</th>
              <th className="p-3.5">کد کالا (SKU)</th>
              <th className="p-3.5">برند</th>
              <th className="p-3.5">قیمت فروش ({priceUnitLabel})</th>
              <th className="p-3.5">موجودی انبار</th>
              <th className="p-3.5">نمایش در سایت</th>
              <th className="p-3.5 text-left">صفحه کالا</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="p-10 text-center text-xs text-muted-foreground"
                >
                  کالایی با این فیلتر یافت نشد. گزینه «نمایش همه کالاهای انبار» را روشن کنید تا کالاها را به سایت اضافه کنید.
                </td>
              </tr>
            ) : (
              items.map((p) => (
                <tr key={p.id} className="hover:bg-[#E3F2F3]/30">
                  <td className="p-3.5 font-bold">{p.name}</td>
                  <td className="p-3.5 font-mono text-xs" dir="ltr">
                    {p.sku ?? "—"}
                  </td>
                  <td className="p-3.5 text-xs">{p.brand ?? "—"}</td>
                  <td className="p-3.5 font-bold tabular-nums">
                    {p.price != null
                      ? `${toFa(p.price.toLocaleString("en-US"))} ${priceUnitLabel}`
                      : "استعلامی"}
                  </td>
                  <td className="p-3.5 tabular-nums">
                    {toFa(p.stock)} {p.unit}
                  </td>
                  <td className="p-3.5">
                    <Switch
                      checked={Boolean(p.showOnline)}
                      disabled={toggleMutation.isPending}
                      onCheckedChange={(checked) =>
                        toggleMutation.mutate({
                          id: p.id,
                          showOnline: checked,
                        })
                      }
                      aria-label={`نمایش آنلاین ${p.name}`}
                    />
                  </td>
                  <td className="p-3.5 text-left">
                    {p.showOnline ? (
                      <Link
                        href={`/shop/product/${p.id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#195A63] hover:text-[#B8643B]"
                      >
                        مشاهده
                        <ExternalLink className="size-3.5" aria-hidden />
                      </Link>
                    ) : (
                      <span className="text-xs text-muted-foreground">مخفی</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
