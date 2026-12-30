"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { reverseSalaryPayment } from "@/lib/api";
import type { PayrollSlipRow } from "@/lib/types";

export function ReverseSalaryDialog({ slip, close }: { slip: PayrollSlipRow; close: () => void }) {
  const client = useQueryClient();
  const { toast } = useToast();
  const [reason,setReason] = useState("");
  const [checked,setChecked] = useState(false);
  const reversal = useMutation({
    mutationFn: () => {
      if (!slip.voucherId || slip.status !== "PAID" || !checked || reason.trim().length < 5)
        throw new Error("سند و علت برگشت را بررسی کنید.");
      return reverseSalaryPayment(slip.id, slip.voucherId, reason.trim());
    },
    onSuccess: async () => {
      await Promise.all(["payroll-slips","payroll-periods","treasury-accounts","vouchers"].map(
        key => client.invalidateQueries({queryKey:[key]}),
      ));
      toast({ title: "برگشت ثبت شد. فیش دوباره در وضعیت تأییدشده است." });
      close();
    },
  });
  const amount = slip.netPayable.toLocaleString("fa-IR");
  return (
    <Dialog open onOpenChange={open => { if (!open && !reversal.isPending) close(); }}>
      <DialogContent dir="rtl" className="max-w-md text-right">
        <DialogHeader>
          <DialogTitle>ثبت برگشت حقوق {slip.employee?.firstName} {slip.employee?.lastName}</DialogTitle>
          <DialogDescription>
            {slip.netPayable > 0
              ? `مبلغ ${amount} ریال به ماندهٔ حساب مبدأ در کاردو اضافه می‌شود. این ثبت پول را از بانک برنمی‌گرداند.`
              : "سند تسویهٔ مساعده معکوس می‌شود. ماندهٔ خزانه تغییر نمی‌کند."}
            {" "}فیش به وضعیت تأییدشده برمی‌گردد و کسورات به همین فیش متصل می‌مانند.
          </DialogDescription>
        </DialogHeader>
        {slip.paymentReference && <p className="text-sm">پیگیری پرداخت <bdi>{slip.paymentReference}</bdi></p>}
        <label className="grid gap-2 text-sm">دلیل برگشت و شمارهٔ پیگیری
          <textarea className="rounded-md border bg-background p-2" rows={3}
            value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={500}
            disabled={reversal.isPending} placeholder="حداقل ۵ نویسه" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={checked} disabled={reversal.isPending} onChange={e=>setChecked(e.target.checked)} />
          {slip.netPayable > 0 ? "برگشت کامل وجه به حساب مبدأ را بررسی کرده‌ام." : "سند تسویهٔ بدون انتقال وجه را بررسی کرده‌ام."}
        </label>
        {reversal.isError && <p role="alert" className="text-sm text-destructive">{reversal.error.message}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={close} disabled={reversal.isPending}>انصراف</Button>
          <Button variant="destructive" onClick={()=>reversal.mutate()}
            disabled={reversal.isPending || !checked || reason.trim().length < 5}>
            {reversal.isPending ? "در حال ثبت…" : "ثبت سند معکوس"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
