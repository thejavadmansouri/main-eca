"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, PencilLine, RotateCcw } from "lucide-react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createCorrection, getCorrectableLines } from "@/lib/api";
import { fromDisplay, toDisplay } from "@/lib/currency";
import { money, rial, toFa, faToEn } from "@/lib/format";
import { ApiException } from "@/lib/api-error-messages";
import { cn } from "@/lib/utils";
import { uuid } from "@/lib/uuid";
import { EditDiffSummary, type EditDiffRow } from "./edit-diff-summary";
import { SummaryChip } from "./summary-chip";

/**
 * اصلاحیه‌ی فاکتور — تصحیحِ قیمت/تعدادِ یک فاکتورِ نهایی با سندِ جدا.
 *
 * قفل به فاکتور: «از چه» (تعداد و قیمت فعلی هر قلم) از سرور می‌آید و خودِ
 * فاکتور دست نمی‌خورد؛ فقط ردیف‌های تغییرکرده ارسال می‌شوند و دلیل اجباری است.
 */
export function CorrectionDialog({
  invoiceId,
  onClose,
  onDone,
}: {
  invoiceId: string | null;
  onClose: () => void;
  onDone?: () => void;
}) {
  const qc = useQueryClient();

  // «جدیدِ» هر ردیف — کلیدِ saleLogId. خالی یعنی دست‌نخورده.
  const [qtyById, setQtyById] = useState<Record<string, string>>({});
  const [priceById, setPriceById] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  // «ویرایش» یا مرحله‌ی تأییدِ قبل‌از-ثبت («قبل ← بعد»).
  const [step, setStep] = useState<"edit" | "confirm">("edit");

  /*
   * هر بار سند عوض شد، فرمِ قبلی نباید به فاکتورِ جدید نشت کند — تطبیقِ state
   * در رندر به‌جای effect. مقدارِ اولیه هم همان پیش‌فرضِ خالی است، پس رندرِ
   * اول هیچ کاری نمی‌کند.
   */
  const [prevInvoiceId, setPrevInvoiceId] = useState(invoiceId);
  if (invoiceId !== prevInvoiceId) {
    setPrevInvoiceId(invoiceId);
    setQtyById({});
    setPriceById({});
    setReason("");
    setNote("");
    setStep("edit");
  }

  const data = useQuery({
    queryKey: ["correctable", invoiceId],
    queryFn: () => getCorrectableLines(invoiceId!),
    enabled: !!invoiceId,
    staleTime: 0,
  });

  const invoice = data.data?.invoice;
  const owesMoney = (invoice?.dueAmount ?? 0) > 0;
  const lines = data.data?.lines ?? [];

  // ردیف‌های واقعاً تغییر‌کرده — تنها چیزی که ارسال می‌شود.
  const changedLines = useMemo(
    () =>
      lines.filter((l) => {
        const q = parseNew(l.saleLogId, qtyById, priceById, l);
        return q.qty !== l.oldQuantity || q.price !== l.oldUnitPrice;
      }),
    [lines, qtyById, priceById],
  );

  // جمعِ تغییرات: (تعداد×قیمت جدید) − (تعداد×قیمت فعلی).
  const adjustPreview = useMemo(
    () =>
      changedLines.reduce((sum, l) => {
        const { qty, price } = parseNew(l.saleLogId, qtyById, priceById, l);
        return sum + (qty * price - l.oldQuantity * l.oldUnitPrice);
      }, 0),
    [changedLines, qtyById, priceById],
  );

  // ردیف‌های «قبل ← بعد» برای مرحله‌ی تأیید.
  const diffRows = useMemo<EditDiffRow[]>(
    () =>
      changedLines.map((l) => {
        const { qty, price } = parseNew(l.saleLogId, qtyById, priceById, l);
        return {
          productName: l.product.name,
          oldQuantity: l.oldQuantity,
          newQuantity: qty,
          oldUnitPrice: l.oldUnitPrice,
          newUnitPrice: price,
          unit: l.product.unit ?? "عدد",
        };
      }),
    [changedLines, qtyById, priceById],
  );

  /** یک ردیف به حالتِ اول برگردد — «جدید»های همان ردیف پاک می‌شوند. */
  const resetLine = (saleLogId: string) => {
    setQtyById((m) => {
      const next = { ...m };
      delete next[saleLogId];
      return next;
    });
    setPriceById((m) => {
      const next = { ...m };
      delete next[saleLogId];
      return next;
    });
  };

  const submit = useMutation({
    mutationFn: () =>
      createCorrection({
        idempotencyKey: uuid(),
        invoiceId: invoiceId!,
        reason: reason.trim(),
        note: note.trim() || undefined,
        lines: changedLines.map((l) => {
          const { qty, price } = parseNew(l.saleLogId, qtyById, priceById, l);
          return {
            saleLogId: l.saleLogId,
            newQuantity: qty,
            newUnitPrice: price,
          };
        }),
      }),
    onSuccess: (corr) => {
      toast.success(`اصلاحیه ${toFa(corr.number)} ثبت شد — اثر ${rial(corr.amountAdjust)}`);
      qc.invalidateQueries({ queryKey: ["pos-recent-invoices"] });
      qc.invalidateQueries({ queryKey: ["invoices-list"] });
      qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
      qc.invalidateQueries({ queryKey: ["corrections"] });
      onDone?.();
      onClose();
    },
    onError: (e) => {
      toast.error(e instanceof ApiException ? e.message : "ثبت اصلاحیه ناموفق بود");
    },
  });

  /* دلیل اختیاری است — اصلاحیه نباید به تایپِ دلیل گره بخورد. */
  const canSubmit = changedLines.length > 0 && !submit.isPending;

  return (
    <Dialog open={!!invoiceId} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <PencilLine className="size-4" />
            اصلاحیه فاکتور {invoice ? toFa(invoice.number) : ""}
          </DialogTitle>
        </DialogHeader>

        {data.isLoading && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> در حال بارگذاری…
          </p>
        )}

        {data.data && !data.data.correctable && (
          <div className="flex flex-col gap-2 py-6 text-center text-sm text-muted-foreground">
            <p>فاکتورِ باطل‌شده قابلِ اصلاح نیست.</p>
          </div>
        )}

        {data.data?.correctable && data.data.isOpenAccount && (
          <p className="rounded-lg border border-amber-600/40 bg-amber-600/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            فاکتورِ جاریِ حساب باز — تغییرِ تعداد یا قیمت همین حالا از بدهیِ همین
            حساب کم/زیاد می‌شود، پیش از تسویه.
          </p>
        )}

        {data.data && data.data.correctable && (
          <div className="flex flex-col gap-3">
            {invoice && (
              <div className="rounded-lg bg-muted/40 p-3 text-sm">
                مشتری:{" "}
                <span className="font-medium">
                  {invoice.customer?.fullName ?? "نقدی گذری"}
                </span>
                {owesMoney && (
                  <span className="ms-3 text-amber-600">
                    مانده‌ی فاکتور: {money(invoice.dueAmount)}
                  </span>
                )}
              </div>
            )}

            {step === "edit" && (
              <>
                <p className="text-xs text-muted-foreground">
                  فقط ردیف‌هایی که تغییر می‌دهید ارسال می‌شوند؛ فاکتور اصلی دست
                  نمی‌خورد و دفتر و موجودی به‌اندازه‌ی همان تغییر جبران می‌شود.
                  جای خالی یعنی «همان مقدارِ فعلی» — عددِ صفر یعنی صفر، نه
                  دست‌نخوردگی.
                </p>

                {changedLines.some(
                  (l) => parseNew(l.saleLogId, qtyById, priceById, l).qty === 0,
                ) && (
                  <p className="rounded-md border border-amber-600/40 bg-amber-600/10 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400">
                    یکی از ردیف‌ها تعدادِ صفر گرفته — یعنی آن قلم کلاً از فاکتور
                    حذف می‌شود.
                  </p>
                )}

                <div className="max-h-[45vh] overflow-y-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-muted/60 backdrop-blur">
                      <tr className="text-muted-foreground">
                        <th className="p-2 text-start font-medium">کالا</th>
                        <th className="w-20 p-2 text-center font-medium">فعلی</th>
                        <th className="w-24 p-2 text-center font-medium">تعداد جدید</th>
                        <th className="w-28 p-2 text-center font-medium">قیمت جدید</th>
                        <th className="w-24 p-2 text-end font-medium">اثر</th>
                        <th className="w-9 p-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => {
                        const changed = changedLines.some((c) => c.saleLogId === l.saleLogId);
                        return (
                          <tr
                            key={l.saleLogId}
                            className={`border-t ${changed ? "bg-primary/5" : ""}`}
                          >
                            <td className="p-2">
                              <div className="font-medium">{l.product.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {money(l.oldUnitPrice)} / واحد
                                {l.correctedBy !== 0 && (
                                  <span className="ms-2 text-primary">
                                    اصلاح شده: {toFa(l.correctedBy)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-2 text-center tabular-nums">
                              {toFa(l.oldQuantity)}
                            </td>
                            <td className="p-2">
                              <Input
                                inputMode="numeric"
                                value={qtyById[l.saleLogId] ?? ""}
                                onChange={(e) =>
                                  setQtyById((m) => ({ ...m, [l.saleLogId]: e.target.value }))
                                }
                                placeholder={toFa(l.oldQuantity)}
                                title={`فعلی: ${toFa(l.oldQuantity)} — خالی یعنی بدونِ تغییر`}
                                className={cn(
                                  "h-8 px-1 text-center text-xs tabular-nums",
                                  qtyById[l.saleLogId] !== undefined &&
                                    qtyById[l.saleLogId] !== "" &&
                                    "border-primary/60 bg-primary/5",
                                )}
                              />
                            </td>
                            <td className="p-2">
                              <Input
                                inputMode="numeric"
                                value={priceById[l.saleLogId] ?? ""}
                                onChange={(e) =>
                                  setPriceById((m) => ({
                                    ...m,
                                    [l.saleLogId]: e.target.value,
                                  }))
                                }
                                placeholder={toFa(toDisplay(l.oldUnitPrice))}
                                title={`فعلی: ${money(l.oldUnitPrice)} — خالی یعنی بدونِ تغییر`}
                                className={cn(
                                  "h-8 px-1 text-center text-xs tabular-nums ltr",
                                  priceById[l.saleLogId] !== undefined &&
                                    priceById[l.saleLogId] !== "" &&
                                    "border-primary/60 bg-primary/5",
                                )}
                              />
                            </td>
                            <td className="p-2 text-end font-semibold tabular-nums">
                              {changed ? money(lineEffect(l, qtyById, priceById)) : "—"}
                            </td>
                            <td className="p-2">
                              {changed ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground"
                                  title="بازگرداندن این ردیف به مقدارِ فعلی"
                                  aria-label={`بازگرداندن ${l.product.name}`}
                                  onClick={() => resetLine(l.saleLogId)}
                                >
                                  <RotateCcw className="size-3.5" />
                                </Button>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs text-muted-foreground">
                      دلیل اصلاحیه (اختیاری)
                    </label>
                    <Input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={200}
                      placeholder="قیمت پایه اشتباه ثبت شده بود"
                      className="h-10"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs text-muted-foreground">
                      توضیح (اختیاری)
                    </label>
                    <Input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={300}
                      placeholder="…"
                      className="h-10"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <SummaryChip label="ردیف‌های تغییرکرده" className="w-28 shrink-0">
                      {toFa(changedLines.length)} ردیف
                    </SummaryChip>
                    <SummaryChip
                      label={
                        adjustPreview > 0
                          ? "اثر · بدهی زیاد می‌شود"
                          : adjustPreview < 0
                            ? "اثر · بدهی کم می‌شود"
                            : "اثر اصلاحیه"
                      }
                      tone={adjustPreview > 0 ? "warning" : adjustPreview < 0 ? "primary" : "default"}
                      className="w-52 shrink-0"
                    >
                      {rial(adjustPreview > 0 ? adjustPreview : -adjustPreview)}
                    </SummaryChip>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button variant="outline" disabled={submit.isPending} onClick={onClose}>
                      انصراف
                    </Button>
                    <Button
                      disabled={changedLines.length === 0}
                      onClick={() => setStep("confirm")}
                    >
                      ادامه و بررسی
                    </Button>
                  </div>
                </div>
              </>
            )}

            {step === "confirm" && invoice && (
              <>
                <div className="max-h-[45vh] overflow-y-auto rounded-lg border p-3">
                  <EditDiffSummary
                    rows={diffRows}
                    netAdjust={adjustPreview}
                    invoiceNumber={invoice.number}
                  />
                </div>

                {(reason.trim() || note.trim()) && (
                  <div className="rounded-lg bg-muted/40 p-3 text-sm">
                    {reason.trim() && (
                      <p>
                        <span className="text-muted-foreground">دلیل: </span>
                        {reason}
                      </p>
                    )}
                    {note.trim() && (
                      <p className="mt-1">
                        <span className="text-muted-foreground">توضیح: </span>
                        {note}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between border-t pt-3">
                  <p className="text-sm text-muted-foreground">
                    با ثبت، یک اصلاحیه با این اثر مالی صادر می‌شود.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      disabled={submit.isPending}
                      onClick={() => setStep("edit")}
                    >
                      بازگشت
                    </Button>
                    <Button disabled={!canSubmit} onClick={() => submit.mutate()}>
                      {submit.isPending ? "در حال ثبت…" : "تأیید و ثبت اصلاحیه"}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** اثرِ یک ردیف: (تعداد×قیمت جدید) − (تعداد×قیمت فعلی). */
function lineEffect(
  line: { saleLogId: string; oldQuantity: number; oldUnitPrice: number },
  qtyById: Record<string, string>,
  priceById: Record<string, string>,
) {
  const { qty, price } = parseNew(line.saleLogId, qtyById, priceById, line);
  return qty * price - line.oldQuantity * line.oldUnitPrice;
}

/**
 * «جدیدِ» یک ردیف: اگر فیلد پر شده از آن بخوان، وگرنه همان فعلی.
 * ارقام فارسی/عربی اول لاتین می‌شوند و هر چیز غیرعددی حذف، تا ورودیِ ناقص
 * عددِ NaN نسازد.
 */
function parseNew(
  saleLogId: string,
  qtyById: Record<string, string>,
  priceById: Record<string, string>,
  current?: { oldQuantity: number; oldUnitPrice: number },
): { qty: number; price: number } {
  const qRaw = qtyById[saleLogId];
  const pRaw = priceById[saleLogId];
  const q =
    qRaw !== undefined && qRaw !== ""
      ? Number(faToEn(qRaw).replace(/[^\d]/g, "")) || 0
      : current?.oldQuantity ?? 0;
  const p =
    pRaw !== undefined && pRaw !== ""
      ? fromDisplay(Number(faToEn(pRaw).replace(/[^\d]/g, "")) || 0)
      : current?.oldUnitPrice ?? 0;
  return { qty: q, price: p };
}