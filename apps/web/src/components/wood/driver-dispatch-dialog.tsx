"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Truck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Package,
  MapPin,
  Building2,
  Wrench,
  HelpCircle,
  Loader2,
  User,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { getCuttingList, updateInstallationStatus } from "@/lib/api";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { InstallationOrderRow, CuttingListItemRow } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  installation: InstallationOrderRow | null;
  onSuccess?: () => void;
}

interface PieceDeliveryState {
  partId: string;
  partName: string;
  pieceIndex: number;
  totalQuantity: number;
  status: "DELIVERED" | "SHORTAGE" | "REJECTED";
  reason: string;
}

export function DriverDispatchDialog({
  open,
  onOpenChange,
  installation,
  onSuccess,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [driverName, setDriverName] = React.useState("");
  const [destination, setDestination] = React.useState<"PROJECT_ADDRESS" | "WORKSHOP">("PROJECT_ADDRESS");
  const [requiresInstallation, setRequiresInstallation] = React.useState(true);
  const [notes, setNotes] = React.useState("");

  const [piecesState, setPiecesState] = React.useState<PieceDeliveryState[]>([]);

  const partsQuery = useQuery({
    queryKey: ["cutting-list", installation?.productionOrderId],
    queryFn: () => getCuttingList(installation!.productionOrderId!),
    enabled: open && !!installation?.productionOrderId,
  });

  // آماده‌سازی اولیه وضعیت قطعات هنگام باز شدن دیالوگ
  React.useEffect(() => {
    if (open && installation) {
      setDriverName(installation.driverName || "");
      setDestination("PROJECT_ADDRESS");
      setRequiresInstallation(true);
      setNotes("");

      if (partsQuery.data && partsQuery.data.length > 0) {
        const initial: PieceDeliveryState[] = [];
        for (const item of partsQuery.data) {
          const qty = Math.max(1, item.quantity || 1);
          for (let i = 1; i <= qty; i++) {
            initial.push({
              partId: item.id,
              partName: item.partName,
              pieceIndex: i,
              totalQuantity: qty,
              status: "DELIVERED",
              reason: "",
            });
          }
        }
        setPiecesState(initial);
      }
    }
  }, [open, installation, partsQuery.data]);

  const totalPieces = piecesState.length;
  const deliveredCount = piecesState.filter((p) => p.status === "DELIVERED").length;
  const shortageCount = piecesState.filter((p) => p.status === "SHORTAGE").length;
  const rejectedCount = piecesState.filter((p) => p.status === "REJECTED").length;
  const hasShortageOrRejection = shortageCount > 0 || rejectedCount > 0;

  const setAllStatus = (st: "DELIVERED" | "SHORTAGE" | "REJECTED") => {
    setPiecesState((prev) => prev.map((p) => ({ ...p, status: st })));
  };

  const updatePieceStatus = (index: number, st: "DELIVERED" | "SHORTAGE" | "REJECTED", reason?: string) => {
    setPiecesState((prev) => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        status: st,
        reason: reason !== undefined ? reason : copy[index].reason,
      };
      return copy;
    });
  };

  const dispatchMutation = useMutation({
    mutationFn: async () => {
      if (!installation) throw new Error("سفارش نصب مشخص نشده است.");
      if (!driverName.trim()) throw new Error("نام راننده الزامی است.");

      const payloadItems = piecesState.map((p) => ({
        partId: p.partId,
        partName: p.partName,
        pieceIndex: p.pieceIndex,
        quantity: 1,
        status: p.status,
        defectReason: p.reason ? p.reason.trim() : undefined,
      }));

      const finalStatus = hasShortageOrRejection ? "PARTIALLY_DELIVERED" : "LOADED";

      return await updateInstallationStatus(installation.id, {
        status: finalStatus,
        driverName: driverName.trim(),
        destination,
        requiresInstallation,
        completionNotes: notes.trim() || undefined,
        items: payloadItems,
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["wood-installations"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });

      if (hasShortageOrRejection) {
        toast({
          title: "حواله تحویل جزئی ثبت شد",
          description: `بار با ${toFa(shortageCount)} کسری و ${toFa(rejectedCount)} مردودی تحویل راننده شد. سفارش در وضعیت جاری باقی ماند.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "بارگیری کامل ثبت گردید",
          description: `کلیه ${toFa(deliveredCount)} قطعه با موفقیت بارگیری و تحویل راننده (${driverName}) شد.`,
        });
      }

      onSuccess?.();
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت حواله بارگیری",
        description: err?.message || "امکان ثبت اطلاعات در سرور وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden border border-border shadow-2xl">
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-card shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Truck className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-black">
                  حواله بارگیری و تحویل به راننده
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  ثبت خروج قطعات از کارگاه، تعیین راننده، کنترل کسری و قطعات مردود
                </DialogDescription>
              </div>
            </div>
            {installation && (
              <Badge variant="outline" className="font-mono font-bold text-xs">
                {installation.orderNumber}
              </Badge>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* اطلاعات ناوگان و تحویل */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-muted/30 p-3.5 rounded-xl border border-border/80">
            <div>
              <Label className="text-xs font-bold block mb-1">نام راننده و ناوگان بارگیری *</Label>
              <Input
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="مثلاً: حمید رضایی (نیسان ۱۲ع۳۴۵)..."
                className="text-xs h-8.5 font-medium"
              />
            </div>

            <div>
              <Label className="text-xs font-bold block mb-1">مقصد بارگیری</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDestination("PROJECT_ADDRESS")}
                  className={cn(
                    "p-1.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all",
                    destination === "PROJECT_ADDRESS"
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground hover:bg-muted"
                  )}
                >
                  <MapPin className="size-3.5" />
                  <span>پروژه مشتری</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDestination("WORKSHOP")}
                  className={cn(
                    "p-1.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all",
                    destination === "WORKSHOP"
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground hover:bg-muted"
                  )}
                >
                  <Building2 className="size-3.5" />
                  <span>درب کارگاه</span>
                </button>
              </div>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between pt-1 border-t border-border/60">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-foreground">
                <input
                  type="checkbox"
                  checked={requiresInstallation}
                  onChange={(e) => setRequiresInstallation(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary size-4"
                />
                <span>سفارش نیازمند تیم نصب در محل پروژه است (نصب اختیاری)</span>
              </label>

              {installation?.installerLead && (
                <span className="text-[11px] text-muted-foreground">
                  سرپرست نصب: <strong className="text-foreground">{installation.installerLead}</strong>
                </span>
              )}
            </div>
          </div>

          {/* آدرس محل پروژه */}
          {installation?.projectAddress && destination === "PROJECT_ADDRESS" && (
            <div className="text-xs bg-amber-500/10 border border-amber-500/30 p-2.5 rounded-xl text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <MapPin className="size-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <span className="font-bold">آدرس تخلیه پروژه: </span>
                <span>{installation.projectAddress}</span>
                {installation.contactPhone && (
                  <span className="font-mono font-bold block mt-0.5">
                    تحویل‌گیرنده: {installation.customerName} ({installation.contactPhone})
                  </span>
                )}
              </div>
            </div>
          )}

          {/* جدول قطعات بارگیری، کسری و مردودی */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <div className="flex items-center gap-2">
                <Package className="size-4 text-primary" />
                <span className="text-xs font-black text-foreground">
                  اقلام و قطعات بارگیری ({toFa(totalPieces)} قطعه)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAllStatus("DELIVERED")}
                  className="text-[11px] h-7 px-2 font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 border-emerald-300"
                >
                  <CheckCircle2 className="size-3 me-1" />
                  بارگیری کامل همه
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAllStatus("SHORTAGE")}
                  className="text-[11px] h-7 px-2 font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/30 border-amber-300"
                >
                  <AlertTriangle className="size-3 me-1" />
                  علامت‌گذاری کسری
                </Button>
              </div>
            </div>

            {partsQuery.isLoading ? (
              <div className="py-8 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="size-4 animate-spin" />
                <span>در حال دریافت لیست قطعات سفارش...</span>
              </div>
            ) : piecesState.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground border rounded-xl">
                هیچ قطعهٔ ثبتی برای این سفارش یافت نشد (تحویل کلی بر اساس حواله انجام می‌شود).
              </div>
            ) : (
              <div className="overflow-x-auto max-h-56 overflow-y-auto rounded-xl border">
                <table className="w-full text-xs text-start">
                  <thead>
                    <tr className="border-b bg-muted/60 text-muted-foreground font-bold sticky top-0">
                      <th className="p-2 text-start">نام قطعه</th>
                      <th className="p-2 text-center w-16">قطعه</th>
                      <th className="p-2 text-center w-36">وضعیت بارگیری</th>
                      <th className="p-2 text-start">توضیح کسری / علت عدم ارسال</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {piecesState.map((piece, idx) => (
                      <tr
                        key={`${piece.partId}-${piece.pieceIndex}`}
                        className={cn(
                          "transition-colors",
                          piece.status === "DELIVERED"
                            ? "bg-background hover:bg-muted/30"
                            : piece.status === "SHORTAGE"
                            ? "bg-amber-500/10 hover:bg-amber-500/15"
                            : "bg-destructive/10 hover:bg-destructive/15"
                        )}
                      >
                        <td className="p-2 font-bold text-foreground">
                          {piece.partName}
                        </td>
                        <td className="p-2 text-center font-mono">
                          {toFa(piece.pieceIndex)} از {toFa(piece.totalQuantity)}
                        </td>
                        <td className="p-2 text-center">
                          <select
                            value={piece.status}
                            onChange={(e) =>
                              updatePieceStatus(
                                idx,
                                e.target.value as "DELIVERED" | "SHORTAGE" | "REJECTED"
                              )
                            }
                            className={cn(
                              "text-[11px] font-bold rounded-md border p-1 w-full",
                              piece.status === "DELIVERED"
                                ? "text-emerald-700 bg-emerald-50 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                                : piece.status === "SHORTAGE"
                                ? "text-amber-800 bg-amber-50 border-amber-300 dark:bg-amber-950 dark:text-amber-300"
                                : "text-destructive bg-destructive/10 border-destructive/30"
                            )}
                          >
                            <option value="DELIVERED">✓ بارگیری شد</option>
                            <option value="SHORTAGE">⚠️ کسری بار</option>
                            <option value="REJECTED">✕ قطعه مردود</option>
                          </select>
                        </td>
                        <td className="p-2">
                          <Input
                            value={piece.reason}
                            onChange={(e) =>
                              updatePieceStatus(idx, piece.status, e.target.value)
                            }
                            placeholder={
                              piece.status === "DELIVERED"
                                ? "سالم"
                                : "علت کسری یا عدم بارگیری..."
                            }
                            className="h-7 text-[11px] bg-background"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* خلاصه و هشدار تحویل ناقص */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border bg-card text-xs">
              <div className="flex items-center gap-3">
                <span className="font-bold text-emerald-600">
                  بارگیری‌شده: {toFa(deliveredCount)}
                </span>
                <span className="font-bold text-amber-600">
                  کسری: {toFa(shortageCount)}
                </span>
                <span className="font-bold text-rose-600">
                  مردود: {toFa(rejectedCount)}
                </span>
              </div>

              {hasShortageOrRejection && (
                <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-bold text-[11px]">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>ثبت به عنوان «تحویل جزئی» (سفارش تا ارسال کسری باز می‌ماند)</span>
                </div>
              )}
            </div>
          </div>

          {/* یادداشت حواله */}
          <div>
            <Label className="text-xs font-bold block mb-1">توضیحات و یادداشت حواله خروج</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="توضیحات تحویل به راننده، شماره بارنامه یا نکات مهم تخلیه..."
              className="text-xs font-medium"
            />
          </div>
        </div>

        <DialogFooter className="p-4 border-t border-border bg-card shrink-0 flex items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={dispatchMutation.isPending}
            className="text-xs font-bold"
          >
            انصراف
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => dispatchMutation.mutate()}
            disabled={dispatchMutation.isPending || !driverName.trim()}
            className={cn(
              "text-xs font-bold gap-1.5",
              hasShortageOrRejection
                ? "bg-amber-600 hover:bg-amber-700 text-white"
                : "bg-primary text-primary-foreground"
            )}
          >
            {dispatchMutation.isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>در حال ثبت حواله...</span>
              </>
            ) : (
              <>
                <Truck className="size-3.5" />
                <span>
                  {hasShortageOrRejection
                    ? "ثبت تحویل جزئی به راننده"
                    : "ثبت تحویل کامل به راننده"}
                </span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
