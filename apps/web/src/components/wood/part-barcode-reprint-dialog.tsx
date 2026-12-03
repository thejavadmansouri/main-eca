"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Printer,
  Barcode,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Tag,
  ShieldAlert,
  FileText,
  Copy,
  ArrowRight,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getPartLabels, reprintPartBarcode } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CuttingListItemRow } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  part: CuttingListItemRow | null;
  onSuccess?: () => void;
}

const REPRINT_REASONS = [
  { id: "DAMAGED_LABEL", label: "برچسب مخدوش، سوخته یا پاره شده در حین کار" },
  { id: "REWORK", label: "بازتولید یا برش مجدد قطعه به دلیل نقص کیفی" },
  { id: "REPLACEMENT", label: "قطعه یدکی و جایگزین در پروژه مشتری" },
  { id: "INITIAL", label: "عدم چاپ در مرحله اولیه / مفقودی برچسب" },
  { id: "CUSTOM", label: "سایر موارد فنی و کارگاهی" },
];

export function PartBarcodeReprintDialog({ open, onOpenChange, part, onSuccess }: Props) {
  const { toast } = useToast();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const [reason, setReason] = React.useState<string>(REPRINT_REASONS[0].id);
  const [notes, setNotes] = React.useState<string>("");
  const [pieceIndex, setPieceIndex] = React.useState<number>(1);
  const [printData, setPrintData] = React.useState<any | null>(null);
  const requestIdRef = React.useRef<string>("");
  const nextRequestId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  React.useEffect(() => {
    if (open) {
      setReason(REPRINT_REASONS[0].id);
      setNotes("");
      setPieceIndex(1);
      setPrintData(null);
      requestIdRef.current = nextRequestId();
    }
  }, [open, part]);

  const labelsQuery = useQuery({
    queryKey: ["part-labels", part?.id],
    queryFn: () => getPartLabels(part!.id),
    enabled: open && !!part?.id,
  });
  const pieceLabels = labelsQuery.data?.pieces ?? [];
  const selectedPiece = pieceLabels.find((row) => row.pieceIndex === pieceIndex);
  const pieceCount = labelsQuery.data?.part.quantity ?? part?.quantity ?? 1;

  const reprintMutation = useMutation({
    mutationFn: async () => {
      if (!part) throw new Error("قطعه مشخص نشده است.");
      return reprintPartBarcode(part.id, {
        requestId: requestIdRef.current,
        pieceIndex,
        action: "REPRINT",
        reason,
        notes: notes.trim() || undefined,
        printedBy: user?.fullName || user?.username || "اپراتور کارگاه",
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["part-labels"] });
      setPrintData(data.printData);
      requestIdRef.current = nextRequestId();
      toast({
        title: "چاپ مجدد برچسب ثبت شد",
        description: `نسخهٔ ${toFa(pieceIndex)} قطعه تاکنون ${toFa(data.piecePrintCount)} بار برچسب گرفته است.`,
      });
      onSuccess?.();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در چاپ مجدد بارکد",
        description: err?.message || "امکان صدور برچسب وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden border border-border shadow-2xl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card/95 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border hidden sm:block" />
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Printer className="size-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    چاپ مجدد لیبل بارکد قطعه کارگاه
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    ثبت رسمی دفعات چاپ جهت جلوگیری از سردرگمی و پایش ضایعات
                  </DialogDescription>
                </div>
              </div>
            </div>
            {part && (
              <Badge variant="outline" className="text-xs font-mono">
                نسخه {toFa(pieceIndex)} ·{" "}
                {toFa(
                  printData
                    ? printData.piecePrintCount ?? printData.printCount
                    : selectedPiece?.totalCount || 0,
                )}{" "}
                بار
              </Badge>
            )}
          </div>
        </DialogHeader>

        <div className="p-4 space-y-4">
          {printData ? (
            /* پیش‌نمایش لیبل بارکد چاپ شده */
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div
                id="printable-wood-label"
                className="border-2 border-foreground/80 rounded-lg p-4 bg-white text-black font-sans shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between border-b pb-2">
                  <div>
                    <span className="text-[10px] font-bold text-gray-500 uppercase">سامانه کاردو | کارگاه MDF</span>
                    <h3 className="text-sm font-bold text-black">{printData.partName}</h3>
                  </div>
                  <Badge variant="destructive" className="text-[9px] font-bold">
                    چاپ مجدد: نوبت {toFa(printData.printCount)}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-gray-500 text-[10px]">کد سفارش:</span>
                    <p className="font-bold font-mono text-sm">{printData.orderCode}</p>
                  </div>
                  <div>
                    <span className="text-gray-500 text-[10px]">ابعاد نهایی:</span>
                    <p className="font-bold font-mono text-xs">{printData.dimensions} mm</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-gray-500 text-[10px]">نوار PVC:</span>
                    <p className="font-semibold text-[11px]">{printData.edges}</p>
                  </div>
                </div>

                {/* شبیه‌ساز بارکد خطی میله‌ای */}
                <div className="pt-2 border-t flex flex-col items-center justify-center">
                  <div className="font-mono text-center tracking-widest text-[11px] font-bold py-1 bg-gray-100 rounded-sm w-full">
                    {printData.barcode}
                  </div>
                  <div className="flex gap-0.5 mt-1 h-8 items-end justify-center w-full px-4">
                    {Array.from({ length: 48 }).map((_, i) => (
                      <span
                        key={i}
                        className={cn(
                          "bg-black inline-block",
                          i % 3 === 0 ? "w-1 h-8" : i % 2 === 0 ? "w-0.5 h-6" : "w-0.5 h-7"
                        )}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2.5 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>دفعات چاپ در دیتابیس ثبت شد. لیبل آماده ارسال به پرینتر حرارتی است.</span>
              </div>
            </div>
          ) : (
            /* فرم علت چاپ مجدد */
            <div className="space-y-3.5">
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">نام قطعه:</span>
                  <span className="font-bold text-foreground">{part?.partName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">بارکد فعلی:</span>
                  <span className="font-bold font-mono text-primary">{part?.barcode}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">تعداد دفعات چاپ این نسخه:</span>
                  <span className="font-bold font-mono text-foreground">
                    {labelsQuery.isLoading ? "…" : toFa(selectedPiece?.totalCount || 0)} مرتبه
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">تعداد نسخه‌های فیزیکی این ردیف:</span>
                  <span className="font-bold font-mono text-foreground">{toFa(pieceCount)} قطعه</span>
                </div>
              </div>

              {pieceCount > 1 && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">کدام نسخهٔ فیزیکی چاپ مجدد شود؟</Label>
                  <Select
                    value={String(pieceIndex)}
                    onValueChange={(value) => {
                      setPieceIndex(Number(value));
                      setPrintData(null);
                      requestIdRef.current = nextRequestId();
                    }}
                  >
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(pieceLabels.length
                        ? pieceLabels
                        : Array.from({ length: pieceCount }, (_, i) => ({
                            pieceIndex: i + 1,
                            barcode: `${part?.barcode}-${i + 1}`,
                            totalCount: 0,
                          }))
                      ).map((row) => (
                        <SelectItem key={row.pieceIndex} value={String(row.pieceIndex)}>
                          نسخه {toFa(row.pieceIndex)} — {row.barcode} — {toFa(row.totalCount)} چاپ
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">علت درخواست چاپ مجدد لیبل:</Label>
                <Select value={reason} onValueChange={setReason}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPRINT_REASONS.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">توضیحات تکمیلی (اختیاری):</Label>
                <Input
                  placeholder="مثال: قطعه در حین جابجایی خش برداشته بود و از نو برش خورد..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="p-3 border-t border-border bg-muted/20 flex items-center justify-between sm:justify-between shrink-0">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="gap-2 text-xs font-bold h-8">
            <ArrowRight className="size-4" />
            بازگشت
          </Button>

          {printData ? (
            <Button
              size="sm"
              onClick={handlePrint}
              className="text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs gap-1.5"
            >
              <Printer className="size-3.5" />
              ارسال به پرینتر بارکد (Print)
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={reprintMutation.isPending}
              onClick={() => reprintMutation.mutate()}
              className="text-xs h-8 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs gap-1.5"
            >
              {reprintMutation.isPending && <RefreshCw className="size-3.5 animate-spin" />}
              تایید و صدور لیبل مجدد
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
