"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileSpreadsheet, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getWoodOrder } from "@/lib/api";
import { toDisplay, unitLabel } from "@/lib/currency";
import { exportStructuredExcel, sanitizeExportFilename } from "@/lib/document-export";
import type { PaperSize } from "../../_components/print-styles";
import {
  PendingOrderSheet,
  type PendingOrderPrintData,
} from "../../_components/pending-order-sheet";

export default function PendingOrderPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);
  const [size, setSize] = useState<PaperSize>(() => {
    if (typeof window === "undefined") return "a4";
    const q = new URLSearchParams(window.location.search).get("size");
    return q === "a5" ? "a5" : "a4";
  });

  const orderQuery = useQuery<PendingOrderPrintData>({
    queryKey: ["pending-order-print", id],
    queryFn: () => getWoodOrder(id),
  });

  if (orderQuery.isLoading) {
    return <p className="p-6 text-sm">در حال آماده‌سازی سند خلاصه سفارش…</p>;
  }
  if (orderQuery.isError || !orderQuery.data) {
    return (
      <div className="p-6 space-y-3 text-sm" dir="rtl">
        <p>سفارش موردنظر پیدا نشد.</p>
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700"
        >
          <ArrowRight className="size-4" />
          <span>بازگشت</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <div
        className="no-print sticky top-0 z-50 flex items-center gap-2 border-b bg-white/95 px-4 py-2.5 text-sm backdrop-blur-xs shadow-xs"
        dir="rtl"
      >
        <button
          type="button"
          onClick={() => router.back()}
          className="me-2 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <ArrowRight className="size-4" />
          <span>بازگشت</span>
        </button>
        <span className="text-slate-600">اندازه‌ی کاغذ:</span>
        {(["a4", "a5"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSize(s)}
            className={`rounded-md border px-3 py-1 ${
              size === s
                ? "border-blue-600 bg-blue-50 text-blue-700"
                : "border-slate-300 text-slate-700"
            }`}
          >
            {s.toUpperCase()}
          </button>
        ))}
        <div className="ms-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const order = orderQuery.data;
              const init = order.initialMaterials ?? {};
              const priceLines = Array.isArray(init.priceLines) ? init.priceLines : [];
              const cuttingList = Array.isArray(order.cuttingList) ? order.cuttingList : [];
              const sectionParts = Array.isArray(init.sectionParts) ? init.sectionParts : [];
              const exportRows =
                priceLines.length > 0
                  ? priceLines.map((l, i) => ({
                      idx: i + 1,
                      name: l.name,
                      material: l.material ?? "—",
                      dimensions: l.dimensions ?? "—",
                      qty: l.quantity,
                      unit: l.unit ?? "",
                      unitPrice: l.unitPrice ?? "",
                      totalPrice: l.totalPrice ?? "",
                    }))
                  : cuttingList.length > 0
                    ? cuttingList.map((c, i) => ({
                        idx: i + 1,
                        name: c.partName,
                        material: c.materialType ?? "—",
                        dimensions:
                          c.lengthMm && c.widthMm
                            ? `${c.lengthMm}×${c.widthMm}${c.thicknessMm ? `×${c.thicknessMm}mm` : "mm"}`
                            : "—",
                        qty: c.quantity ?? 1,
                        unit: "قطعه",
                        unitPrice: "",
                        totalPrice: "",
                      }))
                    : sectionParts.map((p, i) => ({
                        idx: i + 1,
                        name: p.name,
                        material: p.material ?? "—",
                        dimensions:
                          p.lengthMm && p.widthMm
                            ? `${p.lengthMm}×${p.widthMm}${p.thicknessMm ? `×${p.thicknessMm}mm` : "mm"}`
                            : "—",
                        qty: p.count ?? 1,
                        unit: "قطعه",
                        unitPrice: p.price ? toDisplay(p.price) : "",
                        totalPrice: p.price ? toDisplay(p.price * (p.count ?? 1)) : "",
                      }));
              const u = unitLabel();
              void exportStructuredExcel({
                filename: `خلاصه-سفارش-${order.code}`,
                sheetName: "خلاصه سفارش",
                title: `سند خلاصه سفارش ${order.code}`,
                meta: [
                  ["عنوان پروژه", order.projectTitle ?? "—"],
                  ["مشتری", order.customerName ?? order.customer?.fullName ?? "—"],
                ],
                columns: [
                  { header: "ردیف", key: "idx", width: 8 },
                  { header: "شرح / قطعه", key: "name", width: 28 },
                  { header: "متریال", key: "material", width: 18 },
                  { header: "ابعاد", key: "dimensions", width: 18 },
                  { header: "تعداد", key: "qty", width: 10 },
                  { header: "واحد", key: "unit", width: 10 },
                  { header: `فی واحد (${u})`, key: "unitPrice", width: 16 },
                  { header: `مبلغ کل (${u})`, key: "totalPrice", width: 18 },
                ],
                rows: exportRows,
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600 bg-emerald-50 px-3 py-1.5 font-medium text-emerald-700 hover:bg-emerald-100 transition-colors"
          >
            <FileSpreadsheet className="size-4" />
            <span>خروجی اکسل</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const prev = document.title;
              document.title = sanitizeExportFilename(`خلاصه-سفارش-${orderQuery.data.code}`);
              try {
                window.print();
              } finally {
                window.setTimeout(() => {
                  document.title = prev;
                }, 300);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 font-medium text-white hover:bg-blue-700 transition-colors"
          >
            <Printer className="size-4" />
            <span>چاپ / ذخیره PDF</span>
          </button>
        </div>
      </div>

      <PendingOrderSheet order={orderQuery.data} size={size} />
    </>
  );
}
