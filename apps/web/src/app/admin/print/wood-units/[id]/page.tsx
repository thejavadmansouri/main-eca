"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Layers, Printer } from "lucide-react";

import { getShopSettings, getWoodOrder } from "@/lib/api";
import { sanitizeExportFilename } from "@/lib/document-export";
import { Checkbox } from "@/components/ui/checkbox";
import { WoodUnitsSheet } from "../../_components/wood-units-sheet";

export default function WoodUnitsPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);

  const [dimUnit, setDimUnit] = useState<"cm" | "mm">(() => {
    if (typeof window === "undefined") return "cm";
    const u = new URLSearchParams(window.location.search).get("unit");
    return u === "mm" ? "mm" : "cm";
  });
  const [showCutDims, setShowCutDims] = useState(true);

  const orderQuery = useQuery({
    queryKey: ["wood-order-print", id],
    queryFn: () => getWoodOrder(id),
    staleTime: 15_000,
  });

  const shopQuery = useQuery({
    queryKey: ["shop-settings"],
    queryFn: getShopSettings,
    staleTime: 5 * 60_000,
  });

  if (orderQuery.isLoading) {
    return (
      <div className="p-8 text-center text-sm font-medium" dir="rtl">
        در حال بارگذاری لیست برش و مونتاژ یونیت‌ها...
      </div>
    );
  }

  if (orderQuery.isError || !orderQuery.data) {
    return (
      <div className="p-8 text-center text-sm text-red-600" dir="rtl">
        سفارش مورد نظر یافت نشد یا دسترسی به آن ممکن نیست.
      </div>
    );
  }

  const order = orderQuery.data;

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = sanitizeExportFilename(
      `لیست-برش-یونیت-${order.code || id}-${order.customerName || ""}`,
    );
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  return (
    <>
      <div
        className="no-print sticky top-0 z-50 flex flex-wrap items-center justify-between gap-3 border-b bg-white/95 px-4 py-2.5 text-xs backdrop-blur-xs shadow-xs"
        dir="rtl"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
          >
            <ArrowRight className="size-4" />
            <span>بازگشت</span>
          </button>

          <span className="text-slate-500 font-semibold ms-2">واحد ابعاد:</span>
          {(
            [
              ["cm", "سانتی‌متر (سبک کارگاهی)"],
              ["mm", "میلی‌متر (دقیق)"],
            ] as const
          ).map(([u, lbl]) => (
            <button
              key={u}
              type="button"
              onClick={() => setDimUnit(u)}
              className={`rounded-lg border px-2.5 py-1.5 font-bold transition-colors ${
                dimUnit === u
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {lbl}
            </button>
          ))}

          <label className="ms-3 inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700 select-none">
            <Checkbox
              checked={showCutDims}
              onCheckedChange={(v) => setShowCutDims(Boolean(v))}
            />
            <span>نمایش اندازه خام برش (پس از کسر نوار)</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={`/admin/print/smartcut/${encodeURIComponent(id)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-700 hover:bg-emerald-100"
          >
            <Layers className="size-4" />
            <span>مشاهده نقشه اسمارت‌کات</span>
          </Link>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 font-bold text-white hover:bg-slate-800"
          >
            <Printer className="size-4" />
            <span>چاپ / ذخیره PDF</span>
          </button>
        </div>
      </div>

      <WoodUnitsSheet
        order={order}
        shop={shopQuery.data}
        dimUnit={dimUnit}
        showCutDims={showCutDims}
      />
    </>
  );
}
