"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileSpreadsheet, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getBlankQuotation } from "@/lib/api";
import { toDisplay, unitLabel } from "@/lib/currency";
import { exportStructuredExcel, sanitizeExportFilename } from "@/lib/document-export";
import { faDate } from "@/lib/format";
import { Checkbox } from "@/components/ui/checkbox";
import type { PaperSize } from "../../_components/print-styles";
import { BlankQuotationSheet } from "../../_components/blank-quotation-sheet";

/**
 * چاپ برگه‌ی سفید — قرینه‌ی صفحه‌ی چاپ پیش‌فاکتور.
 *
 * مثل بقیه‌ی برگه‌های چاپی، اندازه‌ی کاغذ انتخابی است و چاپ خودکار اجرا نمی‌شود.
 */
export default function BlankQuotationPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);
  const [size, setSize] = useState<PaperSize>("a5");
  const [showLinkedName, setShowLinkedName] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paper = params.get("size");
    // URL query parameters are external input; sync them once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (paper === "a4" || paper === "a5") setSize(paper);
    if (params.get("showLinkedName") === "0") setShowLinkedName(false);
  }, []);

  const blank = useQuery({
    queryKey: ["blank-quotation-print", id],
    queryFn: () => getBlankQuotation(id),
  });

  if (blank.isLoading) return <p className="p-6 text-sm">در حال آماده‌سازی…</p>;
  if (blank.isError || !blank.data)
    return <p className="p-6 text-sm">برگه پیدا نشد.</p>;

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
        <label className="ms-2 inline-flex cursor-pointer items-center gap-2 text-slate-700">
          <Checkbox
            checked={showLinkedName}
            onCheckedChange={(checked) => setShowLinkedName(Boolean(checked))}
          />
          <span>نمایش نام کالای وصل‌شده</span>
        </label>
        <div className="ms-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const q = blank.data;
              const u = unitLabel();
              void exportStructuredExcel({
                filename: `پیش-فاکتور-سفید-${q.number}`,
                sheetName: "برگه سفید",
                title: `پیش‌فاکتور سفید شماره ${q.number}`,
                meta: [
                  ["مشتری", q.customerName ?? "—"],
                  ["تاریخ صدور", faDate(q.createdAt)],
                ],
                columns: [
                  { header: "ردیف", key: "idx", width: 8 },
                  { header: "شرح", key: "text", width: 34 },
                  { header: "کالای متصل", key: "product", width: 24 },
                  { header: "تعداد", key: "qty", width: 12 },
                  { header: "واحد", key: "unit", width: 10 },
                  { header: `قیمت واحد (${u})`, key: "unitPrice", width: 18 },
                  { header: `مبلغ (${u})`, key: "total", width: 20 },
                ],
                rows: (q.lines ?? []).map((l, i) => ({
                  idx: i + 1,
                  text: l.text,
                  product: l.product?.name ?? "—",
                  qty: l.quantity,
                  unit: l.product?.unit ?? "",
                  unitPrice: l.finalPrice === null ? "" : toDisplay(l.finalPrice),
                  total: l.finalPrice === null ? "" : toDisplay(l.finalPrice * l.quantity),
                })),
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
              document.title = sanitizeExportFilename(`پیش-فاکتور-سفید-${blank.data.number}`);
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

      <BlankQuotationSheet
        quotation={blank.data}
        size={size}
        showLinkedName={showLinkedName}
      />
    </>
  );
}
