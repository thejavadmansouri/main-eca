"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, RefreshCw, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { quoteOrder } from "@/lib/api";
import { unitLabel } from "@/lib/currency";
import { money, toFa } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import type { WoodProductionOrderSummary } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: WoodProductionOrderSummary | null;
  onSuccess?: () => void;
}

export function OrderStageQuoteDialog({
  open,
  onOpenChange,
  order,
  onSuccess,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [salePrice, setSalePrice] = React.useState<number>(0);
  const [depositRequired, setDepositRequired] = React.useState<number>(0);
  const [validityDays, setValidityDays] = React.useState<number>(7);

  React.useEffect(() => {
    if (open && order) {
      setSalePrice(Number(order.salePrice) > 0 ? Number(order.salePrice) : 0);
      setDepositRequired(
        Number(order.depositRequired) >= 0 && order.depositRequired != null
          ? Number(order.depositRequired)
          : 0,
      );
      setValidityDays(7);
    }
  }, [open, order]);

  const isUpdate = order?.intakeStage === "QUOTED";

  const mutation = useMutation({
    mutationFn: () => {
      if (!order?.id) throw new Error("شناسه سفارش نامعتبر است.");
      return quoteOrder(order.id, {
        salePrice,
        depositRequired,
        validityDays: Math.max(1, Math.round(validityDays || 7)),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      if (order?.id) {
        queryClient.invalidateQueries({ queryKey: ["wood-order-detail", order.id] });
      }
      toast({
        title: isUpdate ? "پیش‌فاکتور به‌روزرسانی شد" : "پیش‌فاکتور صادر شد",
        description: `مبلغ ${money(salePrice)} با اعتبار ${toFa(Math.max(1, Math.round(validityDays || 7)))} روز ثبت گردید.`,
      });
      onSuccess?.();
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast({
        title: "خطا در صدور پیش‌فاکتور",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const canSubmit = salePrice > 0 && depositRequired >= 0 && validityDays >= 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md dir-rtl">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300 flex items-center justify-center">
              <FileSpreadsheet className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                {isUpdate ? "به‌روزرسانی پیش‌فاکتور" : "صدور پیش‌فاکتور"}
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                سفارش <span className="font-mono font-semibold">{order?.code}</span> ·{" "}
                {order?.customerName || "مشتری"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 py-2 text-xs">
          <div>
            <label
              htmlFor="quote-sale-price"
              className="text-[11px] font-bold text-foreground block"
            >
              قیمت فروش کل ({unitLabel()}) *
            </label>
            <MoneyInput
              id="quote-sale-price"
              aria-label="قیمت فروش کل"
              value={salePrice}
              onChange={setSalePrice}
              className="mt-1 h-8 text-xs font-mono font-bold"
              placeholder="۰"
            />
          </div>

          <div>
            <label
              htmlFor="quote-deposit-required"
              className="text-[11px] font-semibold text-muted-foreground block"
            >
              بیعانه مقرر جهت آزادسازی تولید ({unitLabel()})
            </label>
            <MoneyInput
              id="quote-deposit-required"
              aria-label="بیعانه مقرر"
              value={depositRequired}
              onChange={setDepositRequired}
              className="mt-1 h-8 text-xs font-mono"
              placeholder="۰"
            />
          </div>

          <div>
            <label
              htmlFor="quote-validity-days"
              className="text-[11px] font-semibold text-muted-foreground block"
            >
              مدت اعتبار پیش‌فاکتور (روز)
            </label>
            <Input
              id="quote-validity-days"
              aria-label="مدت اعتبار پیش‌فاکتور"
              type="number"
              min={1}
              value={validityDays}
              onChange={(e) => setValidityDays(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 h-8 text-xs font-mono"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            انصراف
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!canSubmit || mutation.isPending}
            onClick={() => mutation.mutate()}
            className="gap-1.5 bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
          >
            {mutation.isPending ? (
              <RefreshCw className="size-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="size-3.5" />
            )}
            {isUpdate ? "ثبت پیش‌فاکتور جدید" : "صدور پیش‌فاکتور"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
