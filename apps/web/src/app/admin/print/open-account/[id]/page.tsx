"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileSpreadsheet, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getOpenAccountSheet } from "@/lib/api";
import { toDisplay, unitLabel } from "@/lib/currency";
import { exportStructuredExcel, sanitizeExportFilename } from "@/lib/document-export";
import { faDate } from "@/lib/format";
import {
  OpenAccountSheet,
  type PaperSize,
} from "../../_components/open-account-sheet";

/**
 * چاپ صورت‌حساب کلیِ یک حساب باز.
 *
 * پیش‌فرض A4 (برخلاف فاکتورِ تک‌نوبتی که A5 است): این برگه چند نوبت خرید را
 * کنار هم دارد و روی A5 معمولاً به صفحه‌ی دوم می‌رود. `?size=a5` هم پذیرفته
 * می‌شود برای حساب‌های کوچک.
 *
 * چاپ خودکار اجرا نمی‌شود — همان دلیلِ برگه‌ی فاکتور: باز شدنِ ناگهانیِ دیالوگ
 * چاپ روی کاغذ اشتباه یعنی یک برگه دور ریختن.
 */
export default function OpenAccountPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);
  // اندازه از کوئری‌استرینگ خوانده می‌شود — lazy init، نه effect (سبزِ lint).
  const [size, setSize] = useState<PaperSize>(() => {
    if (typeof window === "undefined") return "a4";
    const q = new URLSearchParams(window.location.search).get("size");
    return q === "a4" || q === "a5" ? q : "a4";
  });

  const sheet = useQuery({
    queryKey: ["open-account-sheet", id],
    queryFn: () => getOpenAccountSheet(id),
  });

  if (sheet.isLoading) return <p className="p-6 text-sm">در حال آماده‌سازی…</p>;
  if (sheet.isError || !sheet.data)
    return <p className="p-6 text-sm">حساب پیدا نشد.</p>;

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
              const sData = sheet.data;
              const u = unitLabel();
              let idx = 0;
              const rows = sData.visits.flatMap((v) =>
                v.lines.map((l) => ({
                  idx: ++idx,
                  visit: `نوبت ${v.number} (${faDate(v.createdAt)})`,
                  product: l.productName,
                  sku: l.sku ?? "—",
                  qty: Math.max(0, l.effectiveQuantity),
                  unit: l.unit ?? "",
                  unitPrice: toDisplay(l.unitPrice),
                  returned: l.returnedQuantity,
                  total: toDisplay(Math.max(0, l.lineTotal)),
                })),
              );
              void exportStructuredExcel({
                filename: `صورت-حساب-باز-${sData.number}`,
                sheetName: "حساب باز",
                title: `صورت‌حساب کلی حساب باز شماره ${sData.number}`,
                meta: [
                  ["خریدار", sData.customerName],
                  ["تاریخ باز شدن", faDate(sData.createdAt)],
                ],
                columns: [
                  { header: "ردیف", key: "idx", width: 8 },
                  { header: "نوبت خرید", key: "visit", width: 22 },
                  { header: "شرح کالا", key: "product", width: 30 },
                  { header: "کد کالا", key: "sku", width: 16 },
                  { header: "تعداد", key: "qty", width: 10 },
                  { header: "واحد", key: "unit", width: 10 },
                  { header: `قیمت واحد (${u})`, key: "unitPrice", width: 18 },
                  { header: "مرجوعی", key: "returned", width: 10 },
                  { header: `مبلغ (${u})`, key: "total", width: 18 },
                ],
                rows,
                summaryRows: [
                  [`مبلغ قابل پرداخت (${u})`, toDisplay(sData.totals.net)],
                  [`پرداخت‌شده (${u})`, toDisplay(sData.totals.paid)],
                  [`مانده (${u})`, toDisplay(sData.totals.remaining)],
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
              document.title = sanitizeExportFilename(`صورت-حساب-باز-${sheet.data.number}`);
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

      <OpenAccountSheet sheet={sheet.data} size={size} />
    </>
  );
}
