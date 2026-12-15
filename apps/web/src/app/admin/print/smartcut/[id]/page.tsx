"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, FileText, Printer } from "lucide-react";

import { getOffcuts, getShopSettings, getWoodOrder } from "@/lib/api";
import { sanitizeExportFilename } from "@/lib/document-export";
import { Checkbox } from "@/components/ui/checkbox";
import { SmartCutSheet } from "../../_components/smartcut-sheet";

const SHEET_OVERRIDE_OPTIONS: Array<{
  key: string;
  label: string;
  dims: { width: number; height: number } | null;
}> = [
  { key: "auto", label: "خودکار هوشمند (مطابق سفارش)", dims: null },
  { key: "2440x1220", label: "۲۴۴ × ۱۲۲ (ورق استاندارد)", dims: { width: 2440, height: 1220 } },
  { key: "2800x1220", label: "۲۸۰ × ۱۲۲ (هایگلاس / بلند)", dims: { width: 2800, height: 1220 } },
  { key: "3660x1830", label: "۳۶۶ × ۱۸۳ (ورق بزرگ ایران)", dims: { width: 3660, height: 1830 } },
  { key: "2800x2070", label: "۲۸۰ × ۲۰۷ (اروپایی)", dims: { width: 2800, height: 2070 } },
];

export default function SmartCutPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);

  const [orientation, setOrientation] = useState<"landscape" | "portrait">("landscape");
  const [colorMode, setColorMode] = useState<"color" | "bw">("color");
  const [deductPvc, setDeductPvc] = useState(true);
  const [includeNumberedCutLines, setIncludeNumberedCutLines] = useState(true);
  const [includeCuttingSequence, setIncludeCuttingSequence] = useState(true);
  const [sheetSizeKey, setSheetSizeKey] = useState("auto");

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

  const offcutsQuery = useQuery({
    queryKey: ["wood-offcuts-available"],
    queryFn: () => getOffcuts({ status: "AVAILABLE" }),
    staleTime: 60_000,
  });

  if (orderQuery.isLoading) {
    return (
      <div className="p-8 text-center text-sm font-medium" dir="rtl">
        در حال آماده‌سازی نقشه برش هوشمند SmartCut...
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
  const selectedOverride =
    SHEET_OVERRIDE_OPTIONS.find((o) => o.key === sheetSizeKey)?.dims ?? null;

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = sanitizeExportFilename(
      `اسمارت-کات-${order.code || id}-${order.customerName || ""}`,
    );
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  return (
    <>
      <div
        className="no-print sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2.5 border-b bg-white/95 px-4 py-2.5 text-xs backdrop-blur-xs shadow-xs"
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

          {(
            [
              ["landscape", "افقی A4"],
              ["portrait", "عمودی A4"],
            ] as const
          ).map(([ori, lbl]) => (
            <button
              key={ori}
              type="button"
              onClick={() => setOrientation(ori)}
              className={`rounded-lg border px-2.5 py-1.5 font-bold ${
                orientation === ori
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {lbl}
            </button>
          ))}

          {(
            [
              ["color", "رنگی"],
              ["bw", "سیاه‌سفید کارگاهی"],
            ] as const
          ).map(([mode, lbl]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setColorMode(mode)}
              className={`rounded-lg border px-2.5 py-1.5 font-bold ${
                colorMode === mode
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {lbl}
            </button>
          ))}

          <select
            aria-label="سایز ورق برش"
            value={sheetSizeKey}
            onChange={(e) => setSheetSizeKey(e.target.value)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700"
          >
            {SHEET_OVERRIDE_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>

          <label className="ms-1 inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700 select-none">
            <Checkbox
              checked={deductPvc}
              onCheckedChange={(v) => setDeductPvc(Boolean(v))}
            />
            <span>کسر نوار PVC</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700 select-none">
            <Checkbox
              checked={includeNumberedCutLines}
              onCheckedChange={(v) => setIncludeNumberedCutLines(Boolean(v))}
            />
            <span>خطوط برش</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700 select-none">
            <Checkbox
              checked={includeCuttingSequence}
              onCheckedChange={(v) => setIncludeCuttingSequence(Boolean(v))}
            />
            <span>دنباله گونیا</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href={`/admin/print/wood-units/${encodeURIComponent(id)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600/30 bg-blue-50 px-3 py-1.5 font-bold text-blue-700 hover:bg-blue-100"
          >
            <FileText className="size-4" />
            <span>مشاهده لیست یونیت‌ها</span>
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

      <SmartCutSheet
        order={order}
        shop={shopQuery.data}
        availableOffcuts={offcutsQuery.data ?? []}
        orientation={orientation}
        colorMode={colorMode}
        deductPvc={deductPvc}
        includeNumberedCutLines={includeNumberedCutLines}
        includeCuttingSequence={includeCuttingSequence}
        sheetSizeOverride={selectedOverride}
      />
    </>
  );
}
