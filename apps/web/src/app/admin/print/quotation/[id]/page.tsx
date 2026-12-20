"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileSpreadsheet, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getQuotation } from "@/lib/api";
import { toDisplay, unitLabel } from "@/lib/currency";
import { exportStructuredExcel, sanitizeExportFilename } from "@/lib/document-export";
import { faDate } from "@/lib/format";
import type { PaperSize } from "../../_components/print-styles";
import { QuotationSheet } from "../../_components/quotation-sheet";

/**
 * چاپ پیش‌فاکتور — قرینه‌ی صفحه‌ی چاپ فاکتور.
 *
 * چاپ خودکار اجرا نمی‌شود: فروشنده باید اول اندازه‌ی کاغذ را ببیند. باز شدنِ
 * ناگهانیِ دیالوگ چاپ روی کاغذ اشتباه یعنی یک برگه دور ریختن.
 */
export default function QuotationPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);
  // اندازه از کوئری‌استرینگ خوانده می‌شود — lazy init، نه effect (سبزِ lint).
  const [size, setSize] = useState<PaperSize>(() => {
    if (typeof window === "undefined") return "a5";
    const q = new URLSearchParams(window.location.search).get("size");
    return q === "a4" || q === "a5" ? q : "a5";
  });

  const quotation = useQuery({
    queryKey: ["quotation-print", id],
    queryFn: () => getQuotation(id),
  });

  if (quotation.isLoading)
    return <p className="p-6 text-sm">در حال آماده‌سازی…</p>;
  if (quotation.isError || !quotation.data)
    return <p className="p-6 text-sm">پیش‌فاکتور پیدا نشد.</p>;

  return (
    <>
      <div className="no-print sticky top-0 z-50 flex items-center gap-2 border-b bg-white/95 px-4 py-2.5 text-sm backdrop-blur-xs shadow-xs" dir="rtl">
        <button
          type="button"
          onClick={() => router.back()}
          className="me-2 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <ArrowRight className="size-4" />
          <span>بازگشت</span>
        </button>
        <span className="text-slate-600">اندازه‌ی کاغذ:</span>
        {(["a5", "a4"] as const).map((s) => (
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
              const q = quotation.data;
              const u = unitLabel();
              void exportStructuredExcel({
                filename: `پیش-فاکتور-${q.number}`,
                sheetName: "پیش‌فاکتور",
                title: `پیش‌فاکتور شماره ${q.number}`,
                meta: [
                  ["مشتری", q.customerName ?? "—"],
                  ["تاریخ صدور", faDate(q.createdAt)],
                  ["معتبر تا", faDate(q.validUntil)],
                ],
                columns: [
                  { header: "ردیف", key: "idx", width: 8 },
                  { header: "کالا", key: "name", width: 32 },
                  { header: "کد کالا", key: "sku", width: 16 },
                  { header: "تعداد", key: "qty", width: 12 },
                  { header: "واحد", key: "unit", width: 10 },
                  { header: `قیمت واحد (${u})`, key: "unitPrice", width: 18 },
                  { header: `تخفیف (${u})`, key: "discount", width: 16 },
                  { header: `جمع (${u})`, key: "total", width: 20 },
                ],
                rows: (q.lines ?? []).map((l, i) => ({
                  idx: i + 1,
                  name: l.label?.trim() || l.product.name,
                  sku: l.product.sku ?? "—",
                  qty: l.quantity,
                  unit: l.product.unit ?? "",
                  unitPrice: toDisplay(l.unitPrice),
                  discount: toDisplay(l.discount ?? 0),
                  total: toDisplay(l.quantity * l.unitPrice - (l.discount ?? 0)),
                })),
                summaryRows: [
                  [`تخفیف پیش‌فاکتور (${u})`, toDisplay(q.discount)],
                  [`مبلغ کل (${u})`, toDisplay(q.total)],
                ],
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
              document.title = sanitizeExportFilename(`پیش-فاکتور-${quotation.data.number}`);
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

      <QuotationSheet quotation={quotation.data} size={size} />
    </>
  );
}
