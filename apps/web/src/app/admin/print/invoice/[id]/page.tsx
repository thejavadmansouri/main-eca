"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileSpreadsheet, Printer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getCustomerFullStatement, getInvoice } from "@/lib/api";
import { isDesktop } from "@/lib/desktop";
import { toDisplay, unitLabel } from "@/lib/currency";
import { exportStructuredExcel, sanitizeExportFilename } from "@/lib/document-export";
import { faDate } from "@/lib/format";
import { Checkbox } from "@/components/ui/checkbox";
import type { CustomerFullStatement } from "@/lib/types";

import { InvoiceSheet } from "../../_components/invoice-sheet";
import { ThermalReceipt } from "../../_components/thermal-receipt";

type Size = "a5" | "a4" | "thermal";

/** تیک‌های بخش «حساب مشتری» — همه پیش‌فرض خاموش. */
type Extras = {
  showBalance: boolean;
  showPurchaseHistory: boolean;
  showTrust: boolean;
  showDueInvoices: boolean;
};

const EMPTY_EXTRAS: Extras = {
  showBalance: false,
  showPurchaseHistory: false,
  showTrust: false,
  showDueInvoices: false,
};

const EXTRAS_LABELS: { key: keyof Extras; label: string }[] = [
  { key: "showBalance", label: "مانده کل حساب" },
  { key: "showPurchaseHistory", label: "خریدهای قبلی" },
  { key: "showTrust", label: "سابقه خوش‌حسابی" },
  { key: "showDueInvoices", label: "سررسید فاکتورهای باز" },
];

/**
 * چاپ فاکتور فروش.
 *
 * انتخاب کاغذ روی صفحه است و هنگام چاپ پنهان می‌شود. پیش‌فرض A5 چون فاکتور
 * خرده‌فروشی معمولاً همان است؛ `?size=a4` هم پذیرفته می‌شود تا بشود مستقیم روی
 * A4 باز کرد.
 *
 * گزینه‌های «حساب مشتری» (مانده، خریدهای قبلی، خوش‌حسابی، سررسید بازها) تیک‌
 * دارند و فقط وقتی یکی روشن شود صورت‌حسابِ مشتری از سرور گرفته می‌شود.
 *
 * چاپ خودکار اجرا **نمی‌شود**: فروشنده باید اول اندازه را ببیند.
 */
export default function InvoicePrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);
  const [size, setSize] = useState<Size>(() => {
    if (typeof window === "undefined") return "a5";
    const q = new URLSearchParams(window.location.search).get("size");
    return q === "a4" || q === "a5" || q === "thermal" ? q : "a5";
  });
  const [extras, setExtras] = useState<Extras>(EMPTY_EXTRAS);

  const invoice = useQuery({
    queryKey: ["invoice-print", id],
    queryFn: () => getInvoice(id),
  });

  const customerId = invoice.data?.customer?.id ?? null;
  const anyExtra = Object.values(extras).some(Boolean);

  const statement = useQuery({
    queryKey: ["customer-statement-print", customerId],
    queryFn: () => getCustomerFullStatement(customerId!),
    enabled: !!customerId && anyExtra,
    staleTime: 30_000,
  });

  if (invoice.isLoading)
    return <p className="p-6 text-sm">در حال آماده‌سازی…</p>;
  if (invoice.isError || !invoice.data)
    return <p className="p-6 text-sm">فاکتور پیدا نشد.</p>;

  const thermal = size === "thermal";
  const hasCustomer = !!invoice.data.customer;

  const statementData: CustomerFullStatement | null =
    hasCustomer && anyExtra && statement.data ? statement.data : null;

  return (
    <>
      <div className="no-print sticky top-0 z-50 flex flex-wrap items-center gap-2 border-b bg-white/95 px-4 py-2.5 text-sm backdrop-blur-xs shadow-xs" dir="rtl">
        <button
          type="button"
          onClick={() => router.back()}
          className="me-2 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <ArrowRight className="size-4" />
          <span>بازگشت</span>
        </button>
        <span className="text-slate-600">اندازه‌ی کاغذ:</span>
        {(["a5", "a4", "thermal"] as const)
          .filter((s) => s !== "thermal" || isDesktop())
          .map((s) => (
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
              {s === "thermal" ? "فیش ۸۰mm" : s.toUpperCase()}
            </button>
          ))}

        {hasCustomer && (
          <>
            <span className="ms-2 text-slate-400">|</span>
            <span className="text-slate-600">حساب مشتری:</span>
            {EXTRAS_LABELS.map(({ key, label }) => (
              <label
                key={key}
                className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700"
              >
                <Checkbox
                  checked={extras[key]}
                  onCheckedChange={(checked) =>
                    setExtras((prev) => ({ ...prev, [key]: Boolean(checked) }))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
            {anyExtra && statement.isFetching && (
              <span className="text-xs text-slate-500">
                در حال بارگذاری حساب…
              </span>
            )}
          </>
        )}

        {!thermal && (
          <div className="ms-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const inv = invoice.data;
                const refundTotal = inv.refundTotal ?? 0;
                const hasReturns = refundTotal > 0;
                const grossBeforeReturns =
                  inv.subtotal !== undefined
                    ? inv.subtotal - (inv.discount ?? 0) + (inv.financeCharge ?? 0)
                    : inv.total;
                const payable = Math.max(
                  0,
                  Math.max(inv.total, grossBeforeReturns) - refundTotal,
                );
                const u = unitLabel();
                const netLines = (inv.lines ?? [])
                  .map((l) => {
                    const q = l.netQuantity ?? Math.abs(l.quantity);
                    const unit =
                      hasReturns && l.effectiveUnitPrice != null
                        ? l.effectiveUnitPrice
                        : (l.currentUnitPrice ?? l.unitPrice ?? 0);
                    const disc = hasReturns ? 0 : (l.netLineDiscount ?? l.lineDiscount ?? 0);
                    return { ...l, q, unit, disc };
                  })
                  .filter((l) => l.q > 0);
                void exportStructuredExcel({
                  filename: `فاکتور-فروش-${inv.number}`,
                  sheetName: "فاکتور فروش",
                  title: `فاکتور فروش شماره ${inv.number}`,
                  meta: [
                    ["خریدار", inv.customer?.fullName ?? "مشتری نقدی"],
                    ["تاریخ", faDate(inv.createdAt)],
                  ],
                  columns: [
                    { header: "ردیف", key: "idx", width: 8 },
                    { header: "نام کالا", key: "name", width: 32 },
                    { header: "کد کالا", key: "sku", width: 16 },
                    { header: "تعداد", key: "qty", width: 12 },
                    { header: "واحد", key: "unit", width: 10 },
                    { header: `قیمت واحد (${u})`, key: "unitPrice", width: 18 },
                    { header: `تخفیف (${u})`, key: "discount", width: 16 },
                    { header: `مبلغ کل (${u})`, key: "total", width: 20 },
                  ],
                  rows: netLines.map((l, i) => ({
                    idx: i + 1,
                    name: l.product?.name ?? "—",
                    sku: l.product?.sku ?? "—",
                    qty: l.q,
                    unit: l.product?.unit ?? "",
                    unitPrice: toDisplay(l.unit),
                    discount: toDisplay(l.disc),
                    total: toDisplay(Math.max(0, l.q * l.unit - l.disc)),
                  })),
                  summaryRows: [
                    [`جمع کل اقلام (${u})`, toDisplay(inv.subtotal)],
                    [`تخفیف فاکتور (${u})`, toDisplay(inv.discount)],
                    [`مبلغ قابل پرداخت (${u})`, toDisplay(payable)],
                    [`مانده (نسیه) (${u})`, toDisplay(inv.dueAmount)],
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
                document.title = sanitizeExportFilename(`فاکتور-فروش-${invoice.data.number}`);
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
        )}
      </div>

      {thermal ? (
        <ThermalReceipt invoice={invoice.data} />
      ) : (
        <InvoiceSheet
          invoice={invoice.data}
          size={size}
          showBalance={extras.showBalance}
          showPurchaseHistory={extras.showPurchaseHistory}
          showTrust={extras.showTrust}
          showDueInvoices={extras.showDueInvoices}
          statement={statementData}
        />
      )}
    </>
  );
}
