"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  deliverPurchasedSheetsToWorkshop,
  getPurchasedSheetDeliverySummary,
  getPurchases,
  type PurchasedSheetDeliveryResult,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { uuid } from "@/lib/uuid";

const selectStyle = "w-full rounded-md border bg-background px-2 py-2";

export function PurchaseSheetDeliveryDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [purchaseId, setPurchaseId] = useState("");
  const [deliveryRef, setDeliveryRef] = useState(() => uuid());
  const [note, setNote] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [result, setResult] = useState<PurchasedSheetDeliveryResult | null>(
    null,
  );

  const purchases = useQuery({
    queryKey: ["purchases", "workshop-delivery"],
    queryFn: () => getPurchases({ status: "CONFIRMED", limit: 50 }),
  });

  const summary = useQuery({
    queryKey: ["purchase-sheet-delivery-summary", purchaseId],
    queryFn: () => getPurchasedSheetDeliverySummary(purchaseId),
    enabled: !!purchaseId,
  });

  const selectedLines = summary.data?.lines ?? [];
  const quantityFor = (line: (typeof selectedLines)[number]) =>
    quantities[line.purchaseLineId] ?? (line.alreadyInWorkshop ? "0" : String(line.remainingQuantity));

  const save = useMutation({
    mutationFn: () => {
      const lines = selectedLines
        .map((line) => ({
          purchaseLineId: line.purchaseLineId,
          quantity: Number(quantityFor(line)),
        }))
        .filter((line) => Number.isInteger(line.quantity) && line.quantity > 0);
      return deliverPurchasedSheetsToWorkshop(purchaseId, {
        deliveryRef: deliveryRef.trim(),
        ...(note.trim() ? { note: note.trim() } : {}),
        lines,
      });
    },
    onSuccess: async (data) => {
      setResult(data);
      setQuantities({});
      toast.success(
        data.replayed
          ? "این تحویل قبلاً دقیقاً با همین مشخصات ثبت شده بود."
          : "تحویل ورق به موجودی کارگاه ثبت شد.",
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: ["purchases"] }),
        client.invalidateQueries({ queryKey: ["production-matrix"] }),
        client.invalidateQueries({ queryKey: ["shortages"] }),
        client.invalidateQueries({
          queryKey: ["purchase-sheet-delivery-summary", purchaseId],
        }),
      ]);
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "ثبت تحویل ناموفق بود",
      );
    },
  });

  const hasQuantity = selectedLines.some((line) => {
    const value = Number(quantityFor(line));
    return Number.isInteger(value) && value > 0;
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending || !purchaseId || deliveryRef.trim().length < 8) return;
    if (!hasQuantity) {
      toast.error("تعداد واقعیِ حداقل یک ردیف را وارد کنید");
      return;
    }
    const over = selectedLines.find((line) => {
      const value = Number(quantityFor(line));
      return value > line.remainingQuantity;
    });
    if (over) {
      toast.error(
        `تعداد «${over.productName}» از باقی‌ماندهٔ ${toFa(over.remainingQuantity)} بیشتر است`,
      );
      return;
    }
    save.mutate();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent
        dir="rtl"
        className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>تحویل ورق خریداری‌شده به کارگاه</DialogTitle>
          <DialogDescription>
            فقط تعداد واقعیِ همین تحویل را وارد کنید. تحویل‌های قبلیِ همین
            فاکتور (با هر شمارهٔ تحویلی) از باقی‌مانده کم می‌شوند و تحویل بیش از
            مقدار خریداری‌شده رد می‌شود.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-3 text-sm">
          <label className="block">
            فاکتور خرید
            <select
              className={selectStyle}
              value={purchaseId}
              onChange={(event) => {
                setPurchaseId(event.target.value);
                setQuantities({});
                setResult(null);
                setDeliveryRef(uuid());
              }}
              required
            >
              <option value="">انتخاب فاکتور خرید</option>
              {(purchases.data?.data ?? []).map((purchase) => (
                <option key={purchase.id} value={purchase.id}>
                  خرید {toFa(purchase.number)}
                  {purchase.supplier?.name
                    ? ` · ${purchase.supplier.name}`
                    : ""}
                  {purchase._count?.lines
                    ? ` · ${toFa(purchase._count.lines)} قلم`
                    : ""}
                </option>
              ))}
            </select>
          </label>

          {purchaseId && summary.isLoading ? (
            <p className="text-muted-foreground" role="status">
              در حال دریافت اقلام فاکتور…
            </p>
          ) : null}
          {summary.isError ? (
            <p role="alert" className="text-destructive">
              دریافت اقلام فاکتور ممکن نشد.
            </p>
          ) : null}

          {selectedLines.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-right text-xs">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="p-2 font-medium">کالا</th>
                    <th className="p-2 font-medium">مکان فعلی</th>
                    <th className="p-2 font-medium">خریداری</th>
                    <th className="p-2 font-medium">تحویل‌شده</th>
                    <th className="p-2 font-medium">باقی‌مانده</th>
                    <th className="p-2 font-medium">تعداد این تحویل</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {selectedLines.map((line) => {
                    const disabled =
                      line.alreadyInWorkshop || line.remainingQuantity <= 0;
                    return (
                      <tr
                        key={line.purchaseLineId}
                        className={disabled ? "opacity-60" : undefined}
                      >
                        <td className="p-2">
                          <div className="font-medium">
                            {line.productName || line.productId}
                          </div>
                          {line.sku ? (
                            <div
                              dir="ltr"
                              className="text-[10px] text-muted-foreground"
                            >
                              {line.sku}
                            </div>
                          ) : null}
                        </td>
                        <td className="p-2 text-muted-foreground">
                          {line.alreadyInWorkshop
                            ? "در کارگاه"
                            : line.locationName || "—"}
                        </td>
                        <td className="p-2 tabular-nums">
                          {toFa(line.purchasedQuantity)}
                        </td>
                        <td className="p-2 tabular-nums">
                          {toFa(line.deliveredQuantity)}
                        </td>
                        <td className="p-2 tabular-nums">
                          {toFa(line.remainingQuantity)}
                        </td>
                        <td className="p-2">
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={line.remainingQuantity}
                            step={1}
                            disabled={disabled}
                            value={quantityFor(line)}
                            onChange={(event) =>
                              setQuantities((prev) => ({
                                ...prev,
                                [line.purchaseLineId]: event.target.value,
                              }))
                            }
                            aria-label={`تعداد تحویل ${line.productName}`}
                            className="h-8 w-24 text-center tabular-nums"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          <label className="block">
            شماره تحویل (idempotency)
            <div className="flex items-center gap-2">
              <Input
                value={deliveryRef}
                onChange={(event) => setDeliveryRef(event.target.value)}
                maxLength={120}
                required
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setDeliveryRef(uuid())}
                title="شماره تحویل جدید"
              >
                <RefreshCw className="size-4" />
              </Button>
            </div>
          </label>

          <label className="block">
            توضیح
            <Input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              placeholder="اختیاری"
            />
          </label>

          <Button
            type="submit"
            className="w-full"
            disabled={save.isPending || !purchaseId || !hasQuantity}
          >
            {save.isPending ? "در حال ثبت…" : "ثبت تحویل مستقیم"}
          </Button>

          {purchases.isError && (
            <p role="alert">دریافت فاکتورهای خرید ممکن نشد.</p>
          )}
          {save.error && <p role="alert">{save.error.message}</p>}
          {result && (
            <div role="status" className="rounded-lg border bg-muted/30 p-3">
              <p className="font-semibold">
                {result.replayed ? "تحویل قبلی بازیابی شد." : "تحویل ثبت شد."}
              </p>
              <p>
                {toFa(
                  result.lines?.reduce((sum, line) => sum + line.quantity, 0) ??
                    0,
                )}{" "}
                عدد در این تحویل به موجودی کارگاه اضافه شد.
              </p>
              {(result.reconciledOrderCodes?.length ?? 0) > 0 && (
                <p className="text-muted-foreground">
                  کسری سفارش‌های باز به‌روزرسانی شد:{" "}
                  {result.reconciledOrderCodes?.join("، ")}
                </p>
              )}
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
