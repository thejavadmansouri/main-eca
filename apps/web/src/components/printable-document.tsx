"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { money, toFa } from "@/lib/format";
import QRCode from "qrcode";

export type DocumentTemplate = "A4" | "A5" | "THERMAL_80" | "LABEL";

export interface DocumentParty {
  name: string;
  phone?: string | null;
  code?: string | null;
  nationalId?: string | null;
  address?: string | null;
}

export interface DocumentItem {
  id?: string;
  name: string;
  code?: string;
  quantity: number;
  unit?: string;
  unitPrice?: number;
  totalPrice?: number;
  notes?: string;
}

export interface DocumentSummary {
  label: string;
  value: string | number;
  isBold?: boolean;
}

export interface PrintableDocumentProps {
  template?: DocumentTemplate;
  title: string;
  documentNumber: string;
  date?: string;
  workshopName?: string;
  workshopPhone?: string;
  workshopAddress?: string;
  logoUrl?: string;
  partyTitle?: string;
  party?: DocumentParty;
  items?: DocumentItem[];
  summaries?: DocumentSummary[];
  signatures?: { title: string; subtitle?: string }[];
  notes?: string;
  qrPayload?: string;
  className?: string;
  children?: React.ReactNode;
}

/**
 * کامپوننت مشترک اسناد چاپی سربرگ‌دار کاردو ERP
 * پشتیبانی از ۴ قالب: A4, A5, فیش‌زن ۸۰ میلی‌متری (THERMAL_80) و لیبل بارکد (LABEL)
 */
export function PrintableDocument({
  template = "A4",
  title,
  documentNumber,
  date,
  workshopName = "کاردو ERP — صنایع چوب و دکوراسیون",
  workshopPhone,
  workshopAddress,
  logoUrl,
  partyTitle = "طرف حساب",
  party,
  items = [],
  summaries = [],
  signatures = [],
  notes,
  qrPayload,
  className,
  children,
}: PrintableDocumentProps) {
  const [qrSrc, setQrSrc] = React.useState<string>("");

  React.useEffect(() => {
    const payload = qrPayload || `DOC:${documentNumber}`;
    QRCode.toDataURL(payload, { width: 120, margin: 1 }, (err, url) => {
      if (!err && url) setQrSrc(url);
    });
  }, [qrPayload, documentNumber]);

  const isThermal = template === "THERMAL_80";
  const isLabel = template === "LABEL";
  const isA5 = template === "A5";

  return (
    <div
      dir="rtl"
      className={cn(
        "printable-doc bg-white text-black font-sans leading-normal select-none print:m-0 print:p-0 print:shadow-none",
        isThermal && "w-[80mm] max-w-[80mm] p-2 text-xs",
        isLabel && "w-[60mm] h-[40mm] p-2 text-[10px] overflow-hidden",
        isA5 && "w-[148mm] min-h-[210mm] p-4 text-xs",
        template === "A4" && "w-[210mm] min-h-[297mm] p-8 text-sm",
        "mx-auto border border-border shadow-sm print:border-none",
        className
      )}
    >
      {/* سربرگ سند */}
      <div className={cn("flex items-start justify-between border-b pb-3 mb-3", isThermal && "pb-2 mb-2 flex-col items-center text-center")}>
        <div className="flex items-center gap-3">
          {logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="Logo" className={cn("object-contain", isThermal ? "h-10" : "h-14")} />
          )}
          <div>
            <h1 className={cn("font-black tracking-tight", isThermal ? "text-sm" : "text-lg")}>{workshopName}</h1>
            <p className={cn("text-muted-foreground font-bold mt-0.5", isThermal ? "text-xs" : "text-sm")}>{title}</p>
            {workshopPhone && <p className="text-[11px] text-muted-foreground mt-0.5">تلفن: <span dir="ltr" className="font-mono">{workshopPhone}</span></p>}
          </div>
        </div>

        <div className={cn("flex items-end gap-3", isThermal && "w-full justify-between mt-2 pt-2 border-t border-dashed")}>
          <div className="text-left text-xs font-medium space-y-0.5">
            <div className="flex items-center gap-1.5 justify-end">
              <span className="text-muted-foreground">شماره:</span>
              <span dir="ltr" className="font-mono font-bold">{documentNumber}</span>
            </div>
            {date && (
              <div className="flex items-center gap-1.5 justify-end">
                <span className="text-muted-foreground">تاریخ:</span>
                <span className="font-mono font-bold">{date}</span>
              </div>
            )}
          </div>
          {qrSrc && !isLabel && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrSrc} alt="QR Code" className={cn("border border-border p-0.5 rounded", isThermal ? "size-12" : "size-14")} />
          )}
        </div>
      </div>

      {/* اطلاعات طرف حساب */}
      {party && (
        <div className={cn("rounded-lg border border-border/80 bg-muted/20 p-2.5 mb-3 text-xs", isThermal && "p-2 mb-2")}>
          <div className="flex items-center justify-between border-b border-border/60 pb-1 mb-1.5">
            <span className="font-bold text-foreground">{partyTitle}: {party.name}</span>
            {party.code && <span className="font-mono text-muted-foreground text-[11px]">کد: {party.code}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
            {party.phone && <div>تلفن: <span dir="ltr" className="font-mono text-foreground">{party.phone}</span></div>}
            {party.nationalId && <div>کد/شناسه ملی: <span dir="ltr" className="font-mono text-foreground">{party.nationalId}</span></div>}
            {party.address && <div className="col-span-2">آدرس: <span className="text-foreground">{party.address}</span></div>}
          </div>
        </div>
      )}

      {/* محتوای سفارشی اضافی */}
      {children}

      {/* جدول اقلام */}
      {items.length > 0 && (
        <div className="mb-3 overflow-hidden rounded-lg border border-border/80">
          <table className="w-full text-right text-xs">
            <thead className="bg-muted/50 border-b border-border font-bold">
              <tr>
                <th className="p-2 w-8 text-center">#</th>
                <th className="p-2">شرح کالا / خدمات</th>
                <th className="p-2 text-center w-16">تعداد</th>
                {!isThermal && <th className="p-2 text-center w-14">واحد</th>}
                <th className="p-2 text-left w-24">فی (تومان)</th>
                <th className="p-2 text-left w-28">مبلغ کل (تومان)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {items.map((it, idx) => (
                <tr key={it.id || idx} className="hover:bg-muted/10">
                  <td className="p-2 text-center font-mono text-muted-foreground">{toFa(idx + 1)}</td>
                  <td className="p-2">
                    <div className="font-bold text-foreground">{it.name}</div>
                    {it.notes && <div className="text-[10px] text-muted-foreground">{it.notes}</div>}
                  </td>
                  <td className="p-2 text-center font-mono font-bold">{toFa(it.quantity)}</td>
                  {!isThermal && <td className="p-2 text-center text-muted-foreground">{it.unit || "عدد"}</td>}
                  <td className="p-2 text-left font-mono">{it.unitPrice ? money(it.unitPrice) : "—"}</td>
                  <td className="p-2 text-left font-mono font-bold">{it.totalPrice ? money(it.totalPrice) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* بخش خلاصه مبالغ و صورت‌حساب */}
      {summaries.length > 0 && (
        <div className="flex justify-end mb-4">
          <div className={cn("w-64 space-y-1.5 rounded-lg border border-border/80 bg-muted/20 p-2.5 text-xs", isThermal && "w-full")}>
            {summaries.map((s, idx) => (
              <div
                key={idx}
                className={cn(
                  "flex items-center justify-between",
                  s.isBold ? "font-black text-foreground pt-1 border-t border-border/70 text-sm" : "text-muted-foreground text-xs"
                )}
              >
                <span>{s.label}:</span>
                <span className="font-mono">{typeof s.value === "number" ? `${money(s.value)} تومان` : s.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* یادداشت‌ها و شرایط سند */}
      {notes && (
        <div className="rounded-lg border border-dashed border-border p-2 mb-4 text-[11px] text-muted-foreground">
          <strong className="text-foreground font-bold block mb-0.5">توضیحات و شرایط:</strong>
          <p className="leading-relaxed">{notes}</p>
        </div>
      )}

      {/* کادر امضاها */}
      {signatures.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 mt-6 border-t border-border text-center text-xs">
          {signatures.map((sig, idx) => (
            <div key={idx} className="space-y-10">
              <span className="font-bold text-foreground block">{sig.title}</span>
              {sig.subtitle && <span className="text-[10px] text-muted-foreground block">{sig.subtitle}</span>}
              <div className="border-b border-dashed border-border/80 mx-4" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
