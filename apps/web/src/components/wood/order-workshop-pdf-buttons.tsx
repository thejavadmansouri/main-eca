"use client";

import Link from "next/link";
import { FileText, Layers } from "lucide-react";
import { cn } from "@/lib/utils";

export interface OrderWorkshopPdfButtonsProps {
  orderId: string;
  orderCode?: string | null;
  variant?: "dark" | "light";
  size?: "sm" | "md";
  className?: string;
}

export function OrderWorkshopPdfButtons({
  orderId,
  orderCode,
  variant = "light",
  size = "sm",
  className,
}: OrderWorkshopPdfButtonsProps) {
  if (!orderId) return null;

  const encodedId = encodeURIComponent(orderId);
  const codeSuffix = orderCode ? ` سفارش ${orderCode}` : "";

  const baseCls =
    size === "md"
      ? "inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-3.5 text-[13px] font-semibold transition-colors whitespace-nowrap"
      : "inline-flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[12px] font-semibold transition-colors whitespace-nowrap";

  const unitCls =
    variant === "dark"
      ? "border border-white/25 bg-white/10 text-white hover:bg-white/20"
      : "border border-[#007aff]/30 bg-[#007aff]/10 text-[#005bb5] hover:bg-[#007aff]/15 dark:text-[#66b0ff]";

  const smartCutCls =
    variant === "dark"
      ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30"
      : "border border-[#248a3d]/30 bg-[#248a3d]/10 text-[#1d7232] hover:bg-[#248a3d]/15 dark:text-[#4cd964]";

  return (
    <div className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <Link
        href={`/admin/print/wood-units/${encodedId}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`دانلود PDF لیست برش یونیت${codeSuffix}`}
        title="چاپ و دانلود PDF لیست برش یونیت‌به‌یونیت (سبک کارگاهی)"
        className={cn(baseCls, unitCls)}
      >
        <FileText className="size-3.5 shrink-0" />
        <span>PDF لیست یونیت</span>
      </Link>

      <Link
        href={`/admin/print/smartcut/${encodedId}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`دانلود PDF نقشه برش اسمارت‌کات${codeSuffix}`}
        title="چاپ و دانلود PDF نقشه برش هوشمند SmartCut ورق‌به‌ورق"
        className={cn(baseCls, smartCutCls)}
      >
        <Layers className="size-3.5 shrink-0" />
        <span>PDF اسمارت‌کات</span>
      </Link>
    </div>
  );
}
