"use client";

import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, HandCoins, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";

import { ChequeFields } from "@/components/cheque-fields";
import { createReceipt, getTreasuryAccounts } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { amount, money, toFa, PAYMENT_LABELS } from "@/lib/format";
import { uuid } from "@/lib/uuid";
import type { PaymentInput, PaymentMethod } from "@/lib/types";
import { cn } from "@/lib/utils";

/** روش‌های دریافت. نسیه روش دریافت نیست — «پول ندادم» پول دادن نیست. */
const CUSTOMER_METHODS: PaymentMethod[] = ["CASH", "CARD", "CHEQUE"];
const EMPLOYEE_OUT_METHODS: PaymentMethod[] = ["CASH", "CARD"];

const EMPLOYEE_REASON_PRESETS_OUT = [
  "مساعده حقوق",
  "شارژ تنخواه",
  "تسویه حساب",
  "هزینه کارگاه",
  "پاداش",
];

const EMPLOYEE_REASON_PRESETS_IN = [
  "عودت تنخواه",
  "بازپرداخت مساعده",
  "تسویه حساب",
];

/**
 * دریافت وجه از مشتری یا دریافت/پرداخت پرسنلی — چند سطر پرداخت در یک رسید.
 */
export function ReceiptForm({
  customerId,
  employeeId,
  employeeName,
  receiptKind = "CUSTOMER",
  direction: controlledDirection,
  onDirectionChange,
  invoice,
  totalDue = 0,
  chequeRateBp,
  chequeRateMode,
  onDone,
}: {
  customerId?: string;
  employeeId?: string;
  employeeName?: string;
  receiptKind?: "CUSTOMER" | "EMPLOYEE";
  direction?: "IN" | "OUT";
  onDirectionChange?: (dir: "IN" | "OUT") => void;
  invoice?: { id: string; number: number; dueAmount: number };
  totalDue?: number;
  /** نرخِ فروشِ مدت‌دارِ خودِ مشتری. نیامدنش یعنی از پیش‌فرضِ فروشگاه. */
  chequeRateBp?: number;
  chequeRateMode?: "FLAT" | "MONTHLY";
  onDone: () => void;
}) {
  const [internalDirection, setInternalDirection] = React.useState<"IN" | "OUT">("OUT");
  const direction: "IN" | "OUT" =
    receiptKind === "EMPLOYEE"
      ? controlledDirection ?? internalDirection
      : "IN";

  const setDirection = (dir: "IN" | "OUT") => {
    setInternalDirection(dir);
    onDirectionChange?.(dir);
    if (dir === "OUT") {
      setRows((rs) =>
        rs.map((r) =>
          r.method === "CHEQUE" ? { ...r, method: "CASH", cheque: undefined } : r,
        ),
      );
    }
    resetIdem();
  };

  const [rows, setRows] = React.useState<PaymentInput[]>([
    { method: "CASH", amount: 0 },
  ]);
  const [specific, setSpecific] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [note, setNote] = React.useState("");
  /** تأیید پیش‌دریافت — مازادِ تایپی نباید بی‌سروصدا بستانکاری بسازد. */
  const [allowOver, setAllowOver] = React.useState(false);

  const { data: treasuryAccounts = [] } = useQuery({
    queryKey: ["treasury-accounts-for-receipt"],
    queryFn: getTreasuryAccounts,
    staleTime: 60_000,
  });

  const idemRef = React.useRef<string | null>(null);
  const resetIdem = () => {
    idemRef.current = null;
  };

  const methods =
    receiptKind === "EMPLOYEE" && direction === "OUT"
      ? EMPLOYEE_OUT_METHODS
      : CUSTOMER_METHODS;

  const paid = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const overpayment = receiptKind === "CUSTOMER" ? Math.max(0, paid - totalDue) : 0;
  const remaining = receiptKind === "CUSTOMER" ? Math.max(0, totalDue - paid) : 0;

  const patch = (i: number, p: Partial<PaymentInput>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const submit = useMutation({
    mutationFn: () => {
      if (!idemRef.current) idemRef.current = uuid();
      return createReceipt({
        idempotencyKey: idemRef.current,
        receiptKind,
        ...(receiptKind === "CUSTOMER"
          ? {
              customerId,
              targetInvoiceId: specific ? invoice?.id : undefined,
              allowOverpayment: overpayment > 0 ? true : undefined,
            }
          : {
              employeeId,
              direction,
              reason: reason.trim() || undefined,
            }),
        payments: rows
          .filter((r) => r.amount > 0)
          .map((r) => ({
            method: r.method,
            amount: r.amount,
            ...(r.method !== "CHEQUE" && r.treasuryAccountId
              ? { treasuryAccountId: r.treasuryAccountId }
              : {}),
            ...(r.method === "CHEQUE" && r.cheque
              ? {
                  cheque: {
                    ...r.cheque,
                    bankName: r.cheque.bankName?.trim() || undefined,
                  },
                }
              : {}),
          })),
        note: note.trim() || undefined,
      });
    },
    onSuccess: (r) => {
      toast.success(
        <div className="flex flex-col gap-0.5">
          <span className="text-base font-bold">
            {receiptKind === "EMPLOYEE" && direction === "OUT"
              ? `پرداخت پرسنلی ${toFa(r.number)} ثبت شد`
              : `رسید ${toFa(r.number)} ثبت شد`}
          </span>
          <span className="tabular-nums">{amount(r.amount)}</span>
        </div>,
      );
      setRows([{ method: "CASH", amount: 0 }]);
      setNote("");
      setReason("");
      setAllowOver(false);
      idemRef.current = null;
      onDone();
    },
    onError: (e: unknown) => {
      const err = e instanceof ApiException ? e : null;
      if (err?.code === "AMOUNT_EXCEEDS_DEBT") {
        toast.error(
          "مبلغ از بدهی بیشتر است — برای ثبتِ مازاد، «پیش‌دریافت» را تیک بزنید",
        );
      } else {
        toast.error(err?.message ?? "ثبت تراکنش ناموفق بود");
      }
      resetIdem();
    },
  });

  const chequeIncomplete = rows.some(
    (r) =>
      r.method === "CHEQUE" &&
      (!r.cheque?.number?.trim() || !r.cheque?.dueDate),
  );
  const chequeOnOut =
    receiptKind === "EMPLOYEE" &&
    direction === "OUT" &&
    rows.some((r) => r.method === "CHEQUE");
  const missingReasonOnOut =
    receiptKind === "EMPLOYEE" && direction === "OUT" && !reason.trim();
  const missingParty =
    receiptKind === "CUSTOMER" ? !customerId : !employeeId;

  const canSubmit =
    !missingParty &&
    paid > 0 &&
    (receiptKind === "EMPLOYEE" ||
      !specific ||
      paid <= (invoice?.dueAmount ?? 0)) &&
    !chequeIncomplete &&
    !chequeOnOut &&
    !missingReasonOnOut &&
    !submit.isPending &&
    (receiptKind === "EMPLOYEE" || overpayment === 0 || allowOver);

  const reasonPresets =
    direction === "OUT"
      ? EMPLOYEE_REASON_PRESETS_OUT
      : EMPLOYEE_REASON_PRESETS_IN;

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-sm">
          <HandCoins className="size-4 text-primary" />
          {receiptKind === "EMPLOYEE"
            ? direction === "OUT"
              ? `پرداخت وجه به ${employeeName ?? "پرسنل"}`
              : `دریافت وجه از ${employeeName ?? "پرسنل"}`
            : "دریافت وجه"}
        </h2>

        {receiptKind === "CUSTOMER" && totalDue > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-[11px] font-semibold text-emerald-700 border-emerald-500/30 hover:bg-emerald-500/10"
            onClick={() => {
              const target = specific ? invoice?.dueAmount ?? totalDue : totalDue;
              setRows([{ method: rows[0]?.method === "CHEQUE" ? "CASH" : rows[0]?.method ?? "CASH", amount: target, treasuryAccountId: rows[0]?.treasuryAccountId }]);
              resetIdem();
            }}
          >
            <Zap className="size-3" />
            تسویه سریع کامل
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3">
        {receiptKind === "EMPLOYEE" && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted/60 p-1 border">
              <button
                type="button"
                onClick={() => {
                  setDirection("OUT");
                  setRows((rs) =>
                    rs.map((r) =>
                      r.method === "CHEQUE"
                        ? { ...r, method: "CASH", cheque: undefined }
                        : r,
                    ),
                  );
                  resetIdem();
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-bold transition-all",
                  direction === "OUT"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ArrowUpRight className="size-3.5" />
                پرداخت به پرسنل
              </button>
              <button
                type="button"
                onClick={() => setDirection("IN")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-bold transition-all",
                  direction === "IN"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ArrowDownLeft className="size-3.5" />
                دریافت / عودت
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold block">
                علت {direction === "OUT" ? "پرداخت *" : "دریافت (اختیاری)"}
              </label>
              <Input
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  resetIdem();
                }}
                placeholder={
                  direction === "OUT"
                    ? "مثلاً مساعده حقوق، شارژ تنخواه یا هزینه کارگاه"
                    : "مثلاً عودت مانده تنخواه"
                }
                className="h-9 text-xs"
              />
              <div className="flex flex-wrap gap-1">
                {reasonPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      resetIdem();
                    }}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
                      reason === preset
                        ? "border-primary bg-primary/10 text-primary"
                        : "text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {receiptKind === "CUSTOMER" && invoice && invoice.dueAmount > 0 && (
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <Checkbox
              checked={specific}
              onCheckedChange={(checked) => {
                setSpecific(Boolean(checked));
                resetIdem();
              }}
            />
            <span>
              فقط بابت فاکتور {toFa(invoice.number)} · مانده{" "}
              {amount(invoice.dueAmount)}
            </span>
          </label>
        )}

        {rows.map((r, i) => (
          <div key={i} className="rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                {methods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      patch(i, { method: m, cheque: undefined });
                      resetIdem();
                    }}
                    className={`h-9 rounded-md px-3 text-sm font-medium transition-colors ${
                      r.method === m
                        ? "bg-blue-600 text-white"
                        : "border bg-background hover:border-blue-500 hover:text-blue-600"
                    }`}
                  >
                    {PAYMENT_LABELS[m]}
                  </button>
                ))}
              </div>

              <MoneyInput
                autoFocus={i === 0}
                className="h-9 flex-1 text-right tabular-nums"
                value={r.amount}
                onChange={(n) => {
                  patch(i, { amount: n });
                  resetIdem();
                }}
              />

              {rows.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRows((rs) => rs.filter((_, j) => j !== i));
                    resetIdem();
                  }}
                >
                  حذف
                </Button>
              )}
            </div>

            {r.method === "CHEQUE" && (
              <ChequeFields
                base={r.amount}
                value={r.cheque}
                defaultRateBp={chequeRateBp}
                defaultRateMode={chequeRateMode}
                onChange={(cheque) => {
                  patch(i, { cheque });
                  resetIdem();
                }}
              />
            )}

            {r.method !== "CHEQUE" && treasuryAccounts.length > 0 && (
              <div className="mt-1.5 flex items-center gap-2">
                <label className="shrink-0 text-[11px] text-muted-foreground">
                  {direction === "OUT" ? "برداشت از حساب:" : "حساب خزانه:"}
                </label>
                <select
                  value={r.treasuryAccountId ?? ""}
                  onChange={(e) => {
                    patch(i, {
                      treasuryAccountId: e.target.value || undefined,
                    });
                    resetIdem();
                  }}
                  className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-[11px]"
                >
                  <option value="">پیش‌فرض (نگاشت روش پرداخت)</option>
                  {treasuryAccounts
                    .filter((a) => a.isActive)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({money(a.balance)})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>
        ))}

        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setRows((rs) => [
              ...rs,
              { method: "CASH", amount: Math.max(0, remaining) },
            ])
          }
        >
          {direction === "OUT" ? "افزودن سطر پرداخت" : "افزودن سطر دریافت"}
        </Button>

        {receiptKind === "CUSTOMER" ? (
          <div className="rounded-lg bg-muted p-3 text-sm">
            <div className="flex justify-between">
              <span>جمع دریافتی</span>
              <span className="tabular-nums">{amount(paid)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>بدهی فعلی</span>
              <span className="tabular-nums">{amount(totalDue)}</span>
            </div>
            <div
              className={`mt-1 flex justify-between font-semibold ${
                overpayment > 0 ? "text-destructive" : ""
              }`}
            >
              <span>
                {overpayment > 0 ? "اضافه‌پرداخت" : "باقی‌مانده‌ی بدهی"}
              </span>
              <span className="tabular-nums">
                {amount(overpayment > 0 ? overpayment : remaining)}
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-muted p-3 text-sm flex justify-between">
            <span>
              {direction === "OUT" ? "جمع مبلغ پرداختی" : "جمع مبلغ دریافتی"}
            </span>
            <span className="font-bold tabular-nums">{amount(paid)}</span>
          </div>
        )}

        {receiptKind === "CUSTOMER" && overpayment > 0 && (
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-400 bg-amber-50 p-3 dark:bg-amber-950/30">
            <Checkbox
              checked={allowOver}
              onCheckedChange={(checked) => {
                setAllowOver(Boolean(checked));
                resetIdem();
              }}
              className="mt-0.5"
            />
            <span className="text-xs">
              <b className="block text-amber-800 dark:text-amber-300">
                {amount(overpayment)} بیشتر از بدهی است
              </b>
              <span className="text-muted-foreground">
                به‌عنوان پیش‌دریافت ثبت شود و مشتری طلبکار شود؟ مبلغ در حساب او
                می‌ماند و در فروش بعدی قابل استفاده است.
              </span>
            </span>
          </label>
        )}

        {chequeIncomplete && (
          <p className="text-sm text-destructive">
            شماره چک و تاریخ سررسید الزامی است.
          </p>
        )}

        {chequeOnOut && (
          <p className="text-xs text-destructive">
            پرداخت وجه به پرسنل فقط به‌صورت نقد/کارت/کارت‌خوان انجام می‌شود (چک برای دریافت پرسنلی است).
          </p>
        )}

        {missingReasonOnOut && (
          <p className="text-xs text-destructive">
            برای پرداخت وجه به پرسنل، وارد کردن علت پرداخت الزامی است.
          </p>
        )}

        <div className="flex items-center gap-2">
          <Input
            className="h-11 flex-1"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="توضیح (اختیاری)"
          />
          <Button
            className={cn(
              "h-11 px-6 text-white",
              direction === "OUT"
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-600 hover:bg-emerald-700",
            )}
            disabled={!canSubmit}
            onClick={() => submit.mutate()}
          >
            {submit.isPending
              ? "در حال ثبت…"
              : direction === "OUT"
                ? "ثبت پرداخت پرسنلی"
                : "ثبت دریافت"}
          </Button>
        </div>

        <p className="text-xs leading-6 text-muted-foreground">
          {receiptKind === "EMPLOYEE"
            ? "دریافت و پرداخت پرسنلی مستقیم با حساب خزانه و سند مالی «دریافت / پرداخت وجه پرسنلی» (مساعده/تنخواه یا هزینه) ثبت می‌شود و وارد دفتر بدهی مشتریان نمی‌شود."
            : "مبلغ به‌طور خودکار به قدیمی‌ترین فاکتور بدهکار تخصیص داده می‌شود. چک‌ها تا وصول در «در جریان وصول» می‌مانند."}
        </p>
      </div>
    </Card>
  );
}
