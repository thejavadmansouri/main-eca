"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Landmark,
  Lock,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { getTreasuryAccount, updateTreasuryAccount } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { faDate, money, toFa } from "@/lib/format";
import type { TreasuryAccountRow } from "@/lib/types";
import { KardoCodeChip, KardoStatusPill } from "@/components/kardo-ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function TreasuryAccountDetailDrawer({
  accountId,
  open,
  onOpenChange,
  canManage,
  onRequestEdit,
}: {
  accountId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  onRequestEdit?: (account: TreasuryAccountRow) => void;
}) {
  const query = useQuery({
    queryKey: ["treasury-account", accountId],
    queryFn: () => getTreasuryAccount(accountId!),
    enabled: open && Boolean(accountId),
  });

  const acc = query.data;

  const mergedTransactions = React.useMemo(() => {
    if (!acc) return [];
    const inList = (acc.inTransactions ?? []).map((tx: any) => ({
      ...tx,
      direction: "IN" as const,
    }));
    const outList = (acc.outTransactions ?? []).map((tx: any) => ({
      ...tx,
      direction: "OUT" as const,
    }));
    return [...inList, ...outList].sort(
      (a, b) =>
        new Date(b.transactionDate ?? b.createdAt ?? 0).getTime() -
        new Date(a.transactionDate ?? a.createdAt ?? 0).getTime(),
    );
  }, [acc]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[95vw] sm:max-w-2xl p-0 flex flex-col">
        <SheetHeader className="border-b border-border bg-muted/30 px-5 py-4">
          <div className="flex items-start justify-between gap-2 pe-6">
            <div>
              <SheetTitle className="flex items-center gap-2 text-base font-bold">
                <Landmark className="size-4 text-primary" />
                <span>{acc?.name ?? "گردش و جزئیات حساب خزانه"}</span>
              </SheetTitle>
              <SheetDescription className="mt-1 text-xs">
                تراکنش‌های اخیر و چک‌های سپرده‌شده از مسیر{" "}
                <code className="font-mono text-[11px]">GET /treasury/accounts/:id</code>
              </SheetDescription>
            </div>
            {acc && canManage && onRequestEdit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRequestEdit(acc)}
                className="h-8 gap-1.5 text-xs shrink-0"
              >
                <Pencil className="size-3.5" />
                ویرایش حساب
              </Button>
            )}
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {query.isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-[10px] border bg-muted/50" />
              ))}
            </div>
          ) : query.isError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="flex items-center justify-between gap-2 text-xs">
                <span>
                  {query.error instanceof ApiException
                    ? query.error.message
                    : "دریافت جزئیات حساب ناموفق بود."}
                </span>
                <Button type="button" size="sm" variant="outline" onClick={() => query.refetch()}>
                  <RefreshCw className="size-3.5 me-1" />
                  تلاش مجدد
                </Button>
              </AlertDescription>
            </Alert>
          ) : acc ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[10px] border border-border bg-card p-3.5 text-xs">
                <div className="space-y-1">
                  <span className="text-muted-foreground block">موجودی فعلی</span>
                  <div className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-400">
                    {money(acc.balance)}
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <KardoStatusPill
                    tone={acc.isActive ? "success" : "neutral"}
                    label={acc.isActive ? "حساب فعال" : "غیرفعال"}
                  />
                  <KardoStatusPill
                    tone="info"
                    label={
                      acc.type === "BANK"
                        ? "بانکی"
                        : acc.type === "PETTY_CASH"
                          ? "تنخواه"
                          : "صندوق"
                    }
                  />
                </div>
                {acc.bankName && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">بانک / شعبه:</span>
                    <span className="font-medium">
                      {acc.bankName} {acc.branchName ? `— ${acc.branchName}` : ""}
                    </span>
                  </div>
                )}
                {acc.accountNumber && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">شماره حساب:</span>
                    <KardoCodeChip value={acc.accountNumber} maxLen={20} />
                  </div>
                )}
                {acc.iban && (
                  <div className="flex items-center justify-between sm:col-span-2">
                    <span className="text-muted-foreground">شماره شبا:</span>
                    <KardoCodeChip value={acc.iban} maxLen={28} />
                  </div>
                )}
                {acc.posTerminalId && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">پایانه کارتخوان:</span>
                    <KardoCodeChip value={acc.posTerminalId} maxLen={18} />
                  </div>
                )}
                {acc.notes && (
                  <div className="sm:col-span-2 text-muted-foreground border-t pt-2">
                    یادداشت: {acc.notes}
                  </div>
                )}
              </div>

              {/* گردش‌های اخیر حساب */}
              <div className="rounded-[10px] border border-border bg-card overflow-hidden">
                <div className="border-b border-border bg-muted/40 px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold">گردش اخیر حساب</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {toFa(mergedTransactions.length)} تراکنش
                  </span>
                </div>
                {mergedTransactions.length === 0 ? (
                  <p className="p-4 text-xs text-muted-foreground">
                    هنوز تراکنش واریز یا برداشتی برای این حساب ثبت نشده است.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>جهت</TableHead>
                        <TableHead>تاریخ</TableHead>
                        <TableHead className="text-end">مبلغ</TableHead>
                        <TableHead>پیگیری / شرح</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {mergedTransactions.map((tx: any) => (
                        <TableRow key={tx.id}>
                          <TableCell>
                            {tx.direction === "IN" ? (
                              <KardoStatusPill tone="success" icon={ArrowDownLeft} label="واریز" />
                            ) : (
                              <KardoStatusPill tone="danger" icon={ArrowUpRight} label="برداشت" />
                            )}
                          </TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {tx.transactionDate || tx.createdAt
                              ? faDate(tx.transactionDate ?? tx.createdAt)
                              : "—"}
                          </TableCell>
                          <TableCell className="text-end font-mono font-semibold text-xs">
                            {money(tx.amount ?? 0)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-[220px] truncate">
                            {tx.description || tx.trackingCode || tx.type || "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              {/* چک‌های سپرده‌شده به این حساب */}
              <div className="rounded-[10px] border border-border bg-card overflow-hidden">
                <div className="border-b border-border bg-muted/40 px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <FileText className="size-3.5 text-primary" />
                    چک‌های سپرده‌شده / مرتبط
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {toFa((acc.depositedCheques ?? []).length)} فقره
                  </span>
                </div>
                {(acc.depositedCheques ?? []).length === 0 ? (
                  <p className="p-4 text-xs text-muted-foreground">
                    چکی به این حساب واگذار نشده است.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>شماره چک</TableHead>
                        <TableHead>سررسید</TableHead>
                        <TableHead className="text-end">مبلغ</TableHead>
                        <TableHead>وضعیت</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(acc.depositedCheques ?? []).map((ch: any) => (
                        <TableRow key={ch.id}>
                          <TableCell className="font-mono text-xs">{ch.number}</TableCell>
                          <TableCell className="text-xs tabular-nums">
                            {ch.dueDate ? faDate(ch.dueDate) : "—"}
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs font-semibold">
                            {money(ch.effectiveAmount ?? ch.amount ?? 0)}
                          </TableCell>
                          <TableCell className="text-xs">{ch.status}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function TreasuryAccountEditDialog({
  account,
  open,
  onOpenChange,
}: {
  account: TreasuryAccountRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [branchName, setBranchName] = React.useState("");
  const [accountNumber, setAccountNumber] = React.useState("");
  const [iban, setIban] = React.useState("");
  const [posTerminalId, setPosTerminalId] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);
  const [notes, setNotes] = React.useState("");
  const [formError, setFormError] = React.useState<{ text: string; isReadOnly?: boolean } | null>(null);

  React.useEffect(() => {
    if (!account || !open) return;
    setName(account.name ?? "");
    setBankName(account.bankName ?? "");
    setBranchName(account.branchName ?? "");
    setAccountNumber(account.accountNumber ?? "");
    setIban(account.iban ?? "");
    setPosTerminalId(account.posTerminalId ?? "");
    setIsActive(account.isActive ?? true);
    setNotes(account.notes ?? "");
    setFormError(null);
  }, [account, open]);

  const updateMut = useMutation({
    mutationFn: () =>
      updateTreasuryAccount(account!.id, {
        name: name.trim(),
        bankName: bankName.trim() || undefined,
        branchName: branchName.trim() || undefined,
        accountNumber: accountNumber.trim() || undefined,
        iban: iban.trim() || undefined,
        posTerminalId: posTerminalId.trim() || undefined,
        isActive,
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("مشخصات حساب خزانه به‌روزرسانی شد.");
      queryClient.invalidateQueries({ queryKey: ["treasury-accounts"] });
      if (account?.id) {
        queryClient.invalidateQueries({ queryKey: ["treasury-account", account.id] });
      }
      onOpenChange(false);
    },
    onError: (e: unknown) => {
      const isRo =
        e instanceof ApiException &&
        (e.code === "PREVIEW_READ_ONLY" || (e.status === 403 && e.message.includes("پیش‌نمایش")));
      const msg = e instanceof ApiException ? e.message : "ویرایش حساب ناموفق بود.";
      setFormError({ text: msg, isReadOnly: isRo });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || updateMut.isPending) return;
    if (!name.trim()) {
      setFormError({ text: "نام حساب الزامی است." });
      return;
    }
    setFormError(null);
    updateMut.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">ویرایش حساب خزانه‌داری</DialogTitle>
          <DialogDescription className="text-xs">
            به‌روزرسانی عنوان، شماره حساب، شبا، پایانه کارتخوان و وضعیت فعال بودن حساب.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <Label htmlFor="edit-acc-name">نام حساب *</Label>
            <Input
              id="edit-acc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-acc-bank">نام بانک</Label>
              <Input
                id="edit-acc-bank"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-acc-branch">شعبه</Label>
              <Input
                id="edit-acc-branch"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-acc-num">شماره حساب / کارت</Label>
              <Input
                id="edit-acc-num"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                dir="ltr"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-acc-pos">شناسه پایانه کارتخوان (POS)</Label>
              <Input
                id="edit-acc-pos"
                value={posTerminalId}
                onChange={(e) => setPosTerminalId(e.target.value)}
                dir="ltr"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-acc-iban">شماره شبا (IBAN)</Label>
            <Input
              id="edit-acc-iban"
              value={iban}
              onChange={(e) => setIban(e.target.value)}
              dir="ltr"
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input
              id="edit-acc-active"
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="size-4 accent-primary"
            />
            <Label htmlFor="edit-acc-active" className="cursor-pointer">
              حساب فعال است و در لیست قوانین پرداخت نمایش داده شود
            </Label>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-acc-notes">توضیحات</Label>
            <Textarea
              id="edit-acc-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {formError && (
            <Alert variant={formError.isReadOnly ? "default" : "destructive"}>
              {formError.isReadOnly ? <Lock className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
              <AlertDescription className="text-xs">
                {formError.isReadOnly
                  ? `${formError.text} — حالت پیش‌نمایش فقط‌خواندنی است؛ ویرایش واقعی مسدود است.`
                  : formError.text}
              </AlertDescription>
            </Alert>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              انصراف
            </Button>
            <Button type="submit" size="sm" disabled={updateMut.isPending}>
              {updateMut.isPending ? "در حال ذخیره..." : "ذخیره تغییرات"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
