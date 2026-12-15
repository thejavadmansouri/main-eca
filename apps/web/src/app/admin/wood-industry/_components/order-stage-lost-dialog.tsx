"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { markOrderLost } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import type { WoodProductionOrderSummary } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: WoodProductionOrderSummary | null;
  onSuccess?: () => void;
}

const PRESET_REASONS = [
  "قیمت بالاتر از بودجه مشتری",
  "تأخیر در زمان تحویل",
  "انصراف مشتری از اجرای پروژه",
  "انتخاب همکار یا کارگاه دیگر",
];

export function OrderStageLostDialog({
  open,
  onOpenChange,
  order,
  onSuccess,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (open) {
      setReason("");
    }
  }, [open, order?.id]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!order?.id) throw new Error("شناسه سفارش نامعتبر است.");
      return markOrderLost(order.id, reason.trim());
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
        title: "سفارش به عنوان «از دست رفته» ثبت شد",
        description: `سفارش ${order?.code ?? ""} از صف پیگیری خارج گردید.`,
      });
      onSuccess?.();
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast({
        title: "ثبت لغو سفارش انجام نشد",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md dir-rtl">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-300 flex items-center justify-center">
              <XCircle className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                ثبت سفارش از دست رفته / لغو
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                سفارش <span className="font-mono font-semibold">{order?.code}</span> ·{" "}
                {order?.customerName || "مشتری"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 py-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {PRESET_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {preset}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="lost-reason-input"
              className="text-[11px] font-bold text-foreground block"
            >
              علت از دست رفتن سفارش *
            </label>
            <Textarea
              id="lost-reason-input"
              aria-label="علت از دست رفتن سفارش"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="علت لغو یا انصراف مشتری را بنویسید..."
              className="mt-1 text-xs resize-none"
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
            variant="destructive"
            disabled={!reason.trim() || mutation.isPending}
            onClick={() => mutation.mutate()}
            className="gap-1.5"
          >
            {mutation.isPending ? (
              <RefreshCw className="size-3.5 animate-spin" />
            ) : (
              <XCircle className="size-3.5" />
            )}
            تأیید و علامت‌گذاری از دست رفته
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
