"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getQuotation } from "@/lib/api";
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
        <button
          type="button"
          onClick={() => window.print()}
          className="ms-auto rounded-md bg-blue-600 px-4 py-1.5 text-white"
        >
          چاپ
        </button>
      </div>

      <QuotationSheet quotation={quotation.data} size={size} />
    </>
  );
}
