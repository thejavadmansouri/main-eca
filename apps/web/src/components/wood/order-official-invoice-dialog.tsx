"use client";

import * as React from "react";
import {
  Printer,
  X,
  Building2,
  ShieldCheck,
  QrCode,
  ArrowRight,
  User,
  Sparkles,
  ExternalLink,
  FileSpreadsheet,
} from "lucide-react";
import { exportStructuredExcel, printElementAsPdf } from "@/lib/document-export";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { money, toFa, numberToWordsFa, faDate } from "@/lib/format";
import { unitLabel } from "@/lib/currency";
import type { ShopSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface InvoiceItem {
  id: string;
  name: string;
  material: string;
  dimensions?: string;
  quantity: number | string;
  unit: string;
  unitPrice: number;
  totalPrice: number;
}

export interface OfficialInvoiceData {
  orderCode: string;
  documentMode: "PROFORMA" | "FINAL_INVOICE";
  issueDate: string;
  dueDate: string;
  validityDays?: number;
  trackingToken?: string;
  customerName: string;
  customerPhone: string;
  referrerName?: string;
  nationalId?: string;
  projectTitle: string;
  projectAddress: string;
  productType: string;
  items: InvoiceItem[];
  subTotal: number;
  discountAmount: number;
  scrapSavingsAmount?: number;
  finalTotal: number;
  depositAmount: number;
  balanceAmount: number;
  depositPercent: number;
  leadTimeHours?: string | number;
  routingStations?: string[];
  notes?: string;
}

interface OrderOfficialInvoiceDialogProps {
  open: boolean;
  onClose: () => void;
  data: OfficialInvoiceData | null;
  shopSettings?: ShopSettings | null;
  pendingPrintHref?: string;
}

export function OrderOfficialInvoiceDialog({
  open,
  onClose,
  data,
  shopSettings,
  pendingPrintHref,
}: OrderOfficialInvoiceDialogProps) {
  const invoicePrintRef = React.useRef<HTMLDivElement>(null);

  // بستن دیالوگ با کلید Escape
  React.useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  // جلوگیری از اسکرول خوردن صفحه پس‌زمینه هنگام باز بودن مودال
  React.useEffect(() => {
    if (!open) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [open]);

  if (!open || !data) return null;

  function handlePrint() {
    if (!data) return;
    void printElementAsPdf(invoicePrintRef.current, {
      title: `${data.documentMode === "PROFORMA" ? "پیش-فاکتور" : "فاکتور"}-${data.orderCode}`,
      pageSize: "A4",
    });
  }

  function handleExportExcel() {
    if (!data) return;
    const isPro = data.documentMode === "PROFORMA";
    void exportStructuredExcel({
      filename: `${isPro ? "پیش-فاکتور" : "فاکتور"}-${data.orderCode}`,
      sheetName: isPro ? "پیش‌فاکتور" : "فاکتور رسمی",
      title: `${isPro ? "پیش‌فاکتور" : "فاکتور رسمی"} ${data.orderCode}`,
      meta: [
        ["مشتری", data.customerName || "—"],
        ["تلفن", data.customerPhone || "—"],
        ["تاریخ صدور", data.issueDate || faDate(new Date().toISOString())],
        ["تاریخ سررسید / تحویل", data.dueDate || "تعیین نشده"],
      ],
      columns: [
        { header: "ردیف", key: "row", width: 8 },
        { header: "شرح کالا / خدمات", key: "name", width: 32 },
        { header: "جنس", key: "material", width: 20 },
        { header: "ابعاد", key: "dimensions", width: 16 },
        { header: "تعداد", key: "quantity", width: 10 },
        { header: "واحد", key: "unit", width: 10 },
        { header: `فی (${unitLabel()})`, key: "unitPrice", width: 16 },
        { header: `مبلغ کل (${unitLabel()})`, key: "totalPrice", width: 18 },
      ],
      rows: data.items.map((item, idx) => ({
        row: idx + 1,
        name: item.name,
        material: item.material,
        dimensions: item.dimensions || "—",
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: item.unitPrice,
        totalPrice: item.totalPrice,
      })),
      summaryRows: [
        [`جمع کل (${unitLabel()})`, data.subTotal],
        [`تخفیف (${unitLabel()})`, data.discountAmount || 0],
        ...(data.scrapSavingsAmount
          ? [[`صرفه‌جویی پرتی (${unitLabel()})`, data.scrapSavingsAmount] as [string, number]]
          : []),
        [`مبلغ قابل پرداخت (${unitLabel()})`, data.finalTotal],
        [`پیش‌پرداخت (${unitLabel()})`, data.depositAmount],
        [`مانده (${unitLabel()})`, data.balanceAmount],
      ],
    });
  }

  const isProforma = data.documentMode === "PROFORMA";
  const unit = unitLabel();
  const shopName = shopSettings?.name?.trim() || "صنایع چوب کاردو";
  const shopPhone = shopSettings?.phone?.trim() || "";
  const shopAddress = shopSettings?.address?.trim() || "";
  const validityDays = data.validityDays ?? 7;
  const issueDateDisplay = data.issueDate?.trim()
    ? toFa(data.issueDate)
    : faDate(new Date().toISOString());
  const dueDateDisplay = data.dueDate?.trim()
    ? /^[۱-۹1][۳۴۰-۹0-9]{3}[\/-]/.test(data.dueDate.trim()) || /^۱۴/.test(data.dueDate.trim())
      ? toFa(data.dueDate)
      : faDate(data.dueDate)
    : "تعیین نشده";
  const trackingUrl = data.trackingToken
    ? `https://kardo.ir/track/${data.trackingToken}`
    : null;

  const finalInWords = numberToWordsFa(data.finalTotal);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col items-center bg-black/80 backdrop-blur-sm overflow-y-auto font-sans dir-rtl p-2 sm:p-6"
    >
      {/* ───────────────────────── نوار ابزار چسبان ثابت بالا ───────────────────────── */}
      <header className="sticky top-0 z-50 w-full max-w-4xl bg-stone-900/95 text-white backdrop-blur-md px-4 sm:px-6 py-3 rounded-2xl sm:rounded-3xl shadow-2xl flex items-center justify-between gap-3 mb-4 border border-stone-700/80 print:hidden select-none">
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            size="sm"
            onClick={onClose}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs gap-2 h-9 px-4 shadow-sm transition-all"
          >
            <ArrowRight className="size-4" />
            <span>بازگشت به مراحل سفارش</span>
          </Button>

          <span className="text-stone-600 hidden sm:inline">|</span>

          <span className="font-mono text-xs font-bold bg-white/10 border border-white/20 px-2.5 py-1 rounded-lg text-stone-200">
            {data.orderCode}
          </span>

          <Badge
            className={cn(
              "text-[10px] font-bold px-2 py-0.5 hidden md:inline-flex",
              isProforma
                ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                : "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
            )}
          >
            {isProforma ? "پیش‌فاکتور رسمی استعلام قیمت A4" : "فاکتور رسمی فروش و دستور ساخت A4"}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          {pendingPrintHref && (
            <Button
              asChild
              type="button"
              size="sm"
              variant="outline"
              className="border-white/20 bg-white/10 text-white hover:bg-white/20 font-bold text-xs gap-1.5 h-9 px-3"
            >
              <a href={pendingPrintHref} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" />
                <span>نسخه چاپی سفارش در انتظار (A4)</span>
              </a>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExportExcel}
            className="border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 font-bold text-xs gap-1.5 h-9 px-3"
          >
            <FileSpreadsheet className="size-3.5" />
            <span>اکسل (.xlsx)</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handlePrint}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-1.5 h-9 px-4 shadow-sm"
          >
            <Printer className="size-4" />
            <span>چاپ برگه (Print / PDF)</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onClose}
            className="text-stone-400 hover:text-white hover:bg-white/10 size-9 p-0 rounded-xl"
            title="بستن (Esc)"
          >
            <X className="size-5" />
          </Button>
        </div>
      </header>

      {/* ───────────────────────── برگه A4 چاپی رسمی کاردو ───────────────────────── */}
      <div
        ref={invoicePrintRef}
        className="printable-doc relative w-full max-w-4xl bg-white text-stone-900 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-stone-300 print:m-0 print:border-none print:shadow-none print:w-full print:max-w-none print:rounded-none"
      >
        <div className="p-6 sm:p-10 space-y-6 bg-white print:p-0 text-stone-900 text-xs leading-normal">
          {/* هدر رسمی کارخانه با مشخصات ثبتی و قانونی */}
          <div className="border-b-2 border-stone-800 pb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            {/* لوگو و نام رسمی کارگاه */}
            <div className="flex items-center gap-3.5">
              <div className="size-16 rounded-2xl bg-stone-900 text-white flex flex-col items-center justify-center font-black p-2 shadow-md shrink-0">
                <span className="text-base tracking-tighter text-amber-400">کاردو</span>
                <span className="text-[8px] tracking-widest text-stone-400">KARDO</span>
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-black text-stone-900 tracking-tight">
                  {shopName}
                </h1>
                <p className="text-[10px] text-stone-600 mt-0.5">
                  سند خلاصه سفارش، مشخصات ساخت و برآورد مالی
                </p>
                {(shopPhone || shopAddress) && (
                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-stone-500 mt-1">
                    {shopPhone && <span className="font-mono">تلفن: {toFa(shopPhone)}</span>}
                    {shopPhone && shopAddress && <span>•</span>}
                    {shopAddress && <span>{shopAddress}</span>}
                  </div>
                )}
              </div>
            </div>

            {/* عنوان سند، بارکد و کیوآر استعلام آنلاین */}
            <div className="flex items-center gap-3 border-s-0 sm:border-s-2 border-stone-200 ps-0 sm:ps-5 shrink-0">
              <div className="text-start sm:text-end space-y-1 font-mono text-[11px]">
                <Badge
                  className={cn(
                    "text-[11px] font-black px-2.5 py-0.5 mb-1",
                    isProforma
                      ? "bg-amber-100 text-amber-900 border-amber-300"
                      : "bg-emerald-100 text-emerald-900 border-emerald-300"
                  )}
                >
                  {isProforma ? "سند خلاصه سفارش در انتظار / پیش‌فاکتور" : "فاکتور قطعی و دستور ساخت"}
                </Badge>
                <div>شماره سفارش: <strong className="text-stone-900 font-bold">{toFa(data.orderCode)}</strong></div>
                <div>تاریخ صدور: <span className="text-stone-700">{issueDateDisplay}</span></div>
                <div>موعد تحویل: <span className="text-stone-800 font-bold">{dueDateDisplay}</span></div>
              </div>

              {/* QR کد استعلام آنلاین و لینک رهگیری پیامکی */}
              <div className="size-16 rounded-xl border border-stone-300 bg-stone-50 p-1 flex flex-col items-center justify-center text-center shrink-0">
                <QrCode className="size-10 text-stone-800" />
                <span className="text-[7px] text-stone-500 font-mono mt-0.5">رهگیری آنلاین</span>
              </div>
            </div>
          </div>

          {/* کادر رسمی دوسطره مشخصات فروشنده و خریدار (طرفین معامله) */}
          <div className="rounded-xl border border-stone-300 bg-stone-50/70 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[11px]">
            {/* مشخصات فروشنده */}
            <div className="space-y-1 border-b sm:border-b-0 sm:border-e border-stone-200 pb-2 sm:pb-0 sm:pe-4">
              <span className="text-stone-500 text-[10px] font-bold block flex items-center gap-1">
                <Building2 className="size-3 text-stone-700" />
                مشخصات فروشنده (تولیدکننده):
              </span>
              <strong className="text-xs text-stone-900 font-black block">{shopName}</strong>
              <div className="text-[10px] text-stone-600 space-y-0.5">
                {shopAddress && <div>نشانی: {shopAddress}</div>}
                {shopPhone && <div>تلفن: <span className="font-mono">{toFa(shopPhone)}</span></div>}
              </div>
            </div>

            {/* مشخصات خریدار / کارفرما */}
            <div className="space-y-1">
              <span className="text-stone-500 text-[10px] font-bold block flex items-center gap-1">
                <User className="size-3 text-stone-700" />
                مشخصات خریدار (کارفرما / سفارش‌دهنده):
              </span>
              <div className="flex items-center justify-between">
                <strong className="text-xs text-stone-900 font-black">{data.customerName || "کارفرمای محترم"}</strong>
                {data.referrerName && (
                  <Badge variant="outline" className="text-[9px] bg-amber-50 text-amber-800 border-amber-300">
                    معرفی توسط: {data.referrerName}
                  </Badge>
                )}
              </div>
              <div className="text-[10px] text-stone-600 space-y-0.5 font-mono">
                <div>تلفن همراه: <span className="font-bold text-stone-800">{data.customerPhone || "—"}</span>{data.nationalId ? ` | کد ملی: ${data.nationalId}` : ""}</div>
                <div className="font-sans">نشانی تحویل / پروژه: <span className="text-stone-800 font-bold">{data.projectAddress || "تحویل حضوری درب کارخانه (بدون نصب)"}</span></div>
                {data.projectTitle && <div className="font-sans text-stone-700">عنوان پروژه: <strong>{data.projectTitle}</strong></div>}
              </div>
            </div>
          </div>

          {/* جدول تفکیکی اقلام، متریال و قطعات (BOM) */}
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border border-stone-300 divide-y divide-stone-200">
              <thead>
                <tr className="bg-stone-100 text-stone-700 font-bold">
                  <th className="p-2 text-center w-8">ردیف</th>
                  <th className="p-2 text-start">شرح قلم کالا / متریال / خدمات کارگاهی</th>
                  <th className="p-2 text-center w-36">مشخصات فنی و ابعاد</th>
                  <th className="p-2 text-center w-24">تعداد / مقدار</th>
                  <th className="p-2 text-end w-32">بهای واحد ({unit})</th>
                  <th className="p-2 text-end w-36">مجموع سطر ({unit})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {data.items.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-stone-50/50">
                    <td className="p-2 text-center font-mono text-stone-500">{toFa(idx + 1)}</td>
                    <td className="p-2">
                      <strong className="text-stone-900 block">{item.name}</strong>
                      <span className="text-[9px] text-stone-500">{item.material}</span>
                    </td>
                    <td className="p-2 text-center font-mono text-[10px] text-stone-600">
                      {item.dimensions || "—"}
                    </td>
                    <td className="p-2 text-center font-mono font-bold text-stone-800">
                      {toFa(item.quantity)} {item.unit}
                    </td>
                    <td className="p-2 text-end font-mono text-stone-700">
                      {money(item.unitPrice)}
                    </td>
                    <td className="p-2 text-end font-mono font-bold text-stone-900">
                      {money(item.totalPrice)}
                    </td>
                  </tr>
                ))}

                {/* تخفیف استفاده از انبار پرتی و ضایعات قابل مصرف */}
                {data.scrapSavingsAmount && data.scrapSavingsAmount > 0 ? (
                  <tr className="bg-emerald-50/80 text-emerald-900 font-bold">
                    <td className="p-2 text-center font-mono text-emerald-700">★</td>
                    <td className="p-2" colSpan={4}>
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="size-3.5 text-emerald-600" />
                        صرفه‌جویی اقتصادی از محل تخصیص قطعات انبار پرتی و ضایعات قابل مصرف کارگاه
                      </span>
                    </td>
                    <td className="p-2 text-end font-mono text-emerald-700 font-black">
                      -{money(data.scrapSavingsAmount)}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          {/* ردیف جمع کل، تخفیف، بیعانه و شرایط تسویه */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {/* شرایط پرداخت، استانداردها و تعهدات */}
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 space-y-2 text-[10px] text-stone-600">
              <strong className="text-stone-900 text-[11px] block flex items-center gap-1.5 font-bold">
                <ShieldCheck className="size-4 text-emerald-600" />
                تعهدات فنی، گارانتی و زمان‌بندی خط تولید:
              </strong>
              <ul className="list-disc list-inside space-y-1">
                <li>مدت زمان برآوردی تولید در کارگاه: {toFa(data.leadTimeHours || 24)} ساعت کاری بر مبنای شیفت روزانه.</li>
                <li>یراق‌آلات و لولاهای آرام‌بند شامل ۵ سال گارانتی تعویض بی قید و شرط کاردو می‌باشند.</li>
                <li>نوار لبه PVC با چسب گرانول ضدآب و حرارت صنعتی اجرا شده است.</li>
                <li>{isProforma ? `این پیش‌فاکتور به مدت ${toFa(validityDays)} روز کاری معتبر بوده و پس از پرداخت بیعانه قطعی می‌گردد.` : "با صدور فاکتور قطعی، رزرو متریال در انبار انجام و نقشه برش صادر گردید."}</li>
              </ul>
              {data.routingStations && data.routingStations.length > 0 && (
                <div className="pt-1 border-t border-stone-200 text-[10px]">
                  <span className="font-bold text-stone-800">مسیر تولید: </span>
                  <span>{data.routingStations.join(" ← ")}</span>
                </div>
              )}
            </div>

            {/* جدول محاسبات مالی دقیق */}
            <div className="rounded-xl border border-stone-300 bg-stone-50/70 p-3.5 space-y-2 font-mono text-[11px]">
              <div className="flex justify-between text-stone-600">
                <span>جمع کل اقلام و خدمات:</span>
                <span>{money(data.subTotal)} {unit}</span>
              </div>
              {data.discountAmount > 0 && (
                <div className="flex justify-between text-rose-600 font-bold">
                  <span>تخفیف:</span>
                  <span>-{money(data.discountAmount)} {unit}</span>
                </div>
              )}
              {data.scrapSavingsAmount && data.scrapSavingsAmount > 0 ? (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>صرفه‌جویی انبار پرتی:</span>
                  <span>-{money(data.scrapSavingsAmount)} {unit}</span>
                </div>
              ) : null}
              <div className="border-t border-stone-300 pt-1.5 flex justify-between font-black text-xs text-stone-900">
                <span>مبلغ نهایی قابل پرداخت:</span>
                <span className="text-primary text-sm font-black">{money(data.finalTotal)} {unit}</span>
              </div>
              <div className="text-[10px] font-sans text-stone-600 font-bold bg-stone-100 p-1.5 rounded-lg">
                مبلغ به حروف: <span className="text-stone-900">{finalInWords} {unit}</span>
              </div>
              <div className="flex justify-between bg-white border border-stone-200 rounded-lg p-2 font-bold text-stone-800 text-[10px]">
                <span>بیعانه مقرر جهت شروع ساخت ({toFa(data.depositPercent)}٪):</span>
                <span className="text-emerald-700 font-black">{money(data.depositAmount)} {unit}</span>
              </div>
              <div className="flex justify-between text-stone-500 text-[10px]">
                <span>مانده تسویه نهایی هنگام تحویل/نصب:</span>
                <span className="font-bold">{money(data.balanceAmount)} {unit}</span>
              </div>
            </div>
          </div>

          {/* محل مهر، امضاها و تاییدیه رسمی طرفین */}
          <div className="pt-6 border-t-2 border-stone-800 grid grid-cols-4 gap-4 text-center text-[10px]">
            <div className="space-y-8">
              <span className="font-bold text-stone-700 block">کارفرما / خریدار:</span>
              <div className="h-8 border-b border-dashed border-stone-400" />
              <span className="text-[9px] text-stone-400">امضا و تاریخ تایید</span>
            </div>

            <div className="space-y-8">
              <span className="font-bold text-stone-700 block">طراحی و آنالیز ابعاد:</span>
              <div className="h-8 border-b border-dashed border-stone-400" />
              <span className="text-[9px] text-stone-400">تایید نقشه اجرایی</span>
            </div>

            <div className="space-y-8">
              <span className="font-bold text-stone-700 block">مدیریت خط تولید:</span>
              <div className="h-8 border-b border-dashed border-stone-400" />
              <span className="text-[9px] text-stone-400">تایید ظرفیت و ایستگاه‌ها</span>
            </div>

            <div className="space-y-8">
              <span className="font-bold text-stone-700 block">امور مالی و حسابداری:</span>
              <div className="h-8 border-b border-dashed border-stone-400" />
              <span className="text-[9px] text-stone-400">تایید دریافت بیعانه</span>
            </div>
          </div>

          {/* پانویس صفحه */}
          <div className="pt-3 text-center text-[9px] text-stone-400 border-t border-stone-200">
            {[
              shopName,
              shopAddress,
              shopPhone ? `تلفن: ${toFa(shopPhone)}` : null,
              trackingUrl ? `پورتال رهگیری: ${trackingUrl}` : "لینک رهگیری پس از ثبت صادر می‌شود",
            ]
              .filter(Boolean)
              .join(" | ")}
          </div>
        </div>
      </div>

      {/* ───────────────────────── نوار اقدام پایین صفحه (دکمه‌های بازگشت و پرینت) ───────────────────────── */}
      <footer className="w-full max-w-4xl bg-stone-900/95 text-white backdrop-blur-md px-6 py-3.5 rounded-2xl shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 mb-8 border border-stone-700/80 print:hidden">
        <div className="text-xs text-stone-300">
          برای ویرایش اقلام، تغییر تخفیف یا نهایی‌سازی سفارش، به مراحل ثبت سفارش بازگردید.
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            size="sm"
            onClick={onClose}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs gap-2 h-9 px-5 shadow-sm"
          >
            <ArrowRight className="size-4" />
            <span>بازگشت به مراحل سفارش</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handlePrint}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-1.5 h-9 px-5 shadow-sm"
          >
            <Printer className="size-4" />
            <span>چاپ برگه رسمی A4</span>
          </Button>
        </div>
      </footer>

      {/* ───────────────────────── دکمه شناور بازگشت سریع در گوشه صفحه ───────────────────────── */}
      <button
        type="button"
        onClick={onClose}
        className="fixed bottom-6 start-6 z-50 print:hidden flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md border border-white/20 text-xs font-black transition-all hover:scale-105 active:scale-95"
        title="بازگشت به مراحل سفارش (Esc)"
      >
        <ArrowRight className="size-4" />
        <span>بازگشت به سفارش</span>
      </button>
    </div>
  );
}
