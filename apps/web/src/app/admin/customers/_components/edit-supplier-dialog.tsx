"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Phone, Save, Truck } from "lucide-react";

import { updateSupplier } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Supplier, SupplierPayMethod } from "@/lib/types";
import { SUPPLIER_PAY_METHOD_LABELS } from "@/lib/types";

interface EditSupplierDialogProps {
  supplier: Supplier | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditSupplierDialog({
  supplier,
  open,
  onOpenChange,
}: EditSupplierDialogProps) {
  const qc = useQueryClient();

  const [name, setName] = React.useState("");
  const [contactName, setContactName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [creditDays, setCreditDays] = React.useState<number | "">(0);
  const [preferredPayMethod, setPreferredPayMethod] = React.useState<
    SupplierPayMethod | ""
  >("");
  const [bankName, setBankName] = React.useState("");
  const [bankAccount, setBankAccount] = React.useState("");
  const [iban, setIban] = React.useState("");
  const [note, setNote] = React.useState("");

  React.useEffect(() => {
    if (supplier) {
      setName(supplier.name || "");
      setContactName(supplier.contactName || "");
      setPhone(supplier.phone || "");
      setAddress(supplier.address || "");
      setCreditDays(supplier.creditDays ?? 0);
      setPreferredPayMethod(supplier.preferredPayMethod || "");
      setBankName(supplier.bankName || "");
      setBankAccount(supplier.bankAccount || "");
      setIban(supplier.iban || "");
      setNote(supplier.note || "");
    }
  }, [supplier]);

  const updateMut = useMutation({
    mutationFn: (body: any) =>
      supplier ? updateSupplier(supplier.id, body) : Promise.reject(),
    onSuccess: (data) => {
      toast.success(`اطلاعات تأمین‌کننده «${data.name}» بروزرسانی شد.`);
      qc.invalidateQueries({ queryKey: ["suppliers"] });
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast.error(
        err instanceof ApiException ? err.message : "خطا در بروزرسانی اطلاعات تأمین‌کننده"
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("نام تأمین‌کننده الزامی است.");
      return;
    }

    updateMut.mutate({
      name: name.trim(),
      contactName: contactName.trim() || undefined,
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      creditDays: typeof creditDays === "number" ? creditDays : 0,
      preferredPayMethod: preferredPayMethod || undefined,
      bankName: bankName.trim() || undefined,
      bankAccount: bankAccount.trim() || undefined,
      iban: iban.trim() || undefined,
      note: note.trim() || undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(96vw,56rem)] max-w-none" dir="rtl">
        <DialogHeader className="text-right border-b pb-3">
          <DialogTitle className="text-base font-black flex items-center gap-2">
            <Truck className="size-5 text-amber-600" />
            ویرایش اطلاعات و شرایط تسویه تأمین‌کننده
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {supplier?.name}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">نام شرکت / تأمین‌کننده</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-8.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">مسئول فروش / رابط</Label>
              <Input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="h-8.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold flex items-center gap-1">
                <Phone className="size-3 text-muted-foreground" />
                شماره تماس
              </Label>
              <Input
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-8.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">مهلت پرداخت (روز)</Label>
              <Input
                type="number"
                dir="ltr"
                value={creditDays}
                onChange={(e) =>
                  setCreditDays(e.target.value ? Number(e.target.value) : 0)
                }
                className="h-8.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">روش تسویه</Label>
              <Select
                value={preferredPayMethod}
                onValueChange={(v) => setPreferredPayMethod(v as SupplierPayMethod)}
              >
                <SelectTrigger className="h-8.5 text-xs">
                  <SelectValue placeholder="انتخاب..." />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {Object.entries(SUPPLIER_PAY_METHOD_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">بانک</Label>
              <Input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="h-8.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">شبا (بدون IR)</Label>
              <Input
                dir="ltr"
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                className="h-8.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">آدرس</Label>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="h-8.5 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">توضیحات و شرایط همکاری</Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="text-xs min-h-[50px]"
            />
          </div>

          <DialogFooter className="gap-2 pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={updateMut.isPending}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={updateMut.isPending}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs gap-1.5"
            >
              <Save className="size-3.5" />
              {updateMut.isPending ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
