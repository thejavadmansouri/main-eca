"use client";

import * as React from "react";
import { Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { sanitizeExportFilename } from "@/lib/document-export";

export interface ColumnDefinition<T = any> {
  key: string;
  label?: string;
  header?: string;
  format?: (value: any, row: T) => string | number;
}

export interface TableExportMenuProps<T = any> {
  data?: T[];
  columns?: ColumnDefinition<T>[];
  filename?: string;
  title?: string;
  onExportExcel?: () => void;
  onExportPdf?: () => void;
  onPrint?: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * منوی خروجی چندگانه جدول (Shopify Polaris TableExportMenu)
 * پشتیبانی از خروجی اکسل با فرمت RTL، دانلود سند PDF و چاپ تمیز.
 */
export function TableExportMenu<T = any>({
  data,
  columns,
  filename = "kardo-report",
  title = "گزارش کاردو ERP",
  onExportExcel,
  onExportPdf,
  onPrint,
  disabled = false,
  className,
}: TableExportMenuProps<T>) {
  const [isExporting, setIsExporting] = React.useState(false);

  const handleDefaultExcel = async () => {
    if (!data || !columns || data.length === 0) {
      toast.error("داده‌ای برای خروجی اکسل وجود ندارد");
      return;
    }

    try {
      setIsExporting(true);
      const XLSX = await import("xlsx");

      const rows = data.map((item) => {
        const rowObj: Record<string, any> = {};
        columns.forEach((col) => {
          const rawVal = (item as any)[col.key];
          const headerName = col.header || col.label || col.key;
          rowObj[headerName] = col.format ? col.format(rawVal, item) : (rawVal ?? "—");
        });
        return rowObj;
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      // فعال‌سازی نمای راست به چپ در اکسل برای گزارش فارسی
      ws["!views"] = [{ RTL: true }];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31));

      XLSX.writeFile(wb, `${filename}.xlsx`);
      toast.success("فایل اکسل با موفقیت دانلود شد");
    } catch (err: any) {
      toast.error("خطا در ایجاد فایل اکسل: " + (err?.message || "خطای ناشناخته"));
    } finally {
      setIsExporting(false);
    }
  };

  const triggerWindowPrint = () => {
    const prevTitle = document.title;
    const cleanTitle = sanitizeExportFilename(filename || title);
    if (cleanTitle) {
      document.title = cleanTitle;
    }
    try {
      window.print();
    } finally {
      window.setTimeout(() => {
        document.title = prevTitle;
      }, 300);
    }
  };

  const handlePrint = () => {
    if (onPrint) {
      onPrint();
    } else {
      triggerWindowPrint();
    }
  };

  const handlePdf = () => {
    if (onExportPdf) {
      onExportPdf();
    } else {
      triggerWindowPrint();
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || isExporting}
          className="h-8 gap-1.5 rounded-xl border-border/80 text-xs font-semibold text-foreground hover:bg-muted/70"
        >
          <Download className="size-3.5 text-muted-foreground" />
          <span>خروجی و چاپ</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48 rounded-xl text-xs">
        <DropdownMenuLabel className="text-[11px] font-bold text-muted-foreground">
          قالب‌های خروجی
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={onExportExcel || handleDefaultExcel}
          className="gap-2 cursor-pointer font-medium"
        >
          <FileSpreadsheet className="size-3.5 text-emerald-600" />
          <span>خروجی اکسل (Excel RTL)</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={handlePdf}
          className="gap-2 cursor-pointer font-medium"
        >
          <FileText className="size-3.5 text-rose-600" />
          <span>دریافت نسخه PDF</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={handlePrint}
          className="gap-2 cursor-pointer font-medium"
        >
          <Printer className="size-3.5 text-primary" />
          <span>چاپ مستقیم لیست</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
