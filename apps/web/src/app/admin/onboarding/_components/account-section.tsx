"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Wallet,
  Landmark,
  Plus,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Building,
  Coins,
  ArrowLeft,
  Check,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createTreasuryAccount } from "@/lib/api";
import type { TreasuryAccountRow } from "@/lib/types";
import { toFa, money, amount } from "@/lib/format";
import { PaymentMethodsGuide } from "./payment-methods-guide";
import type { PaymentMethodType } from "../_lib/onboarding-types";

interface AccountSectionProps {
  accounts: TreasuryAccountRow[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onContinueSetup: () => void;
  isFormOpen: boolean;
  setIsFormOpen: (open: boolean) => void;
  prefillType?: "BANK" | "CASH_DESK" | "PETTY_CASH";
}

export function AccountSection({
  accounts,
  isLoading,
  isError,
  onRetry,
  onContinueSetup,
  isFormOpen,
  setIsFormOpen,
  prefillType = "BANK",
}: AccountSectionProps) {
  const qc = useQueryClient();

  // روش پرداخت انتخابی در راهنمای «چطور از مشتری پول می‌گیرید»
  const [selectedMethod, setSelectedMethod] = React.useState<PaymentMethodType>("CHEQUE");

  // فیلدهای حساب
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<"BANK" | "CASH_DESK" | "PETTY_CASH">(prefillType);
  const [bankName, setBankName] = React.useState("");
  const [accountNumber, setAccountNumber] = React.useState("");
  const [iban, setIban] = React.useState("");
  const [posTerminalId, setPosTerminalId] = React.useState("");
  const [initialBalance, setInitialBalance] = React.useState<string>("");
  const [notes, setNotes] = React.useState("");

  const [inlineErrors, setInlineErrors] = React.useState<{ [key: string]: string }>({});
  const [lastCreatedAccount, setLastCreatedAccount] = React.useState<TreasuryAccountRow | null>(null);

  // فوکوس اولین فیلد
  const nameInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (prefillType) {
      setType(prefillType);
    }
  }, [prefillType]);

  React.useEffect(() => {
    if (isFormOpen && nameInputRef.current) {
      nameInputRef.current.focus();
    }
  }, [isFormOpen]);

  const resetForm = () => {
    setName("");
    setType("BANK");
    setBankName("");
    setAccountNumber("");
    setIban("");
    setPosTerminalId("");
    setInitialBalance("");
    setNotes("");
    setInlineErrors({});
  };

  const createAccountMut = useMutation({
    mutationFn: () => {
      const errs: { [key: string]: string } = {};

      if (!name.trim()) {
        errs.name = "عنوان حساب الزامی است (مثال: حساب جاری ملت یا صندوق مرکزی).";
      }

      if (type === "BANK") {
        if (!bankName.trim()) {
          errs.bankName = "نام بانک الزامی است (مثال: ملت، صادرات، ملی، سامان).";
        }
        if (!accountNumber.trim()) {
          errs.accountNumber = "شماره حساب الزامی است.";
        }
      }

      if (Object.keys(errs).length > 0) {
        setInlineErrors(errs);
        throw new Error("لطفاً فیلدهای الزامی حساب را تکمیل فرمایید.");
      }

      setInlineErrors({});

      let balanceRials = 0;
      if (initialBalance.trim()) {
        const parsed = Number(initialBalance.replace(/[^\d]/g, ""));
        if (!isNaN(parsed) && parsed > 0) {
          balanceRials = parsed;
        }
      }

      return createTreasuryAccount({
        name: name.trim(),
        type,
        bankName: type === "BANK" ? bankName.trim() : undefined,
        accountNumber: type === "BANK" ? accountNumber.trim() : undefined,
        iban: type === "BANK" && iban.trim() ? iban.trim() : undefined,
        posTerminalId: type === "BANK" && posTerminalId.trim() ? posTerminalId.trim() : undefined,
        balance: balanceRials,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: (saved) => {
      toast.success(`حساب «${saved.name}» با موفقیت در خزانه‌داری فعال گردید.`);
      setLastCreatedAccount(saved);
      qc.invalidateQueries({ queryKey: ["treasury-accounts"] });
      resetForm();
    },
    onError: (e: any) => {
      toast.error(e?.message || "خطا در ثبت حساب خزانه‌داری");
    },
  });

  const handleOpenPrefilled = (targetType: "BANK" | "CASH_DESK" | "PETTY_CASH") => {
    setType(targetType);
    if (targetType === "BANK" && !name) {
      setName("حساب جاری کارگاه");
    } else if (targetType === "CASH_DESK" && !name) {
      setName("صندوق نقدی کارگاه");
    }
    setIsFormOpen(true);
    setLastCreatedAccount(null);
  };

  const activeAccounts = accounts.filter((a) => a.isActive !== false);
  const hasItems = activeAccounts.length > 0;

  return (
    <div
      id="onboarding-step-accounts"
      className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-5"
    >
      {/* هدر بخش حساب‌ها */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
            <Wallet className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-foreground">
                ۲. حساب‌های دریافت و خزانه‌داری
              </h2>
              {hasItems ? (
                <Badge className="bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/20 border-emerald-500/30 text-xs font-bold gap-1">
                  <CheckCircle2 className="size-3" />
                  آماده ({toFa(activeAccounts.length)} حساب فعال)
                </Badge>
              ) : (
                <Badge variant="outline" className="border-amber-500/40 text-amber-700 bg-amber-500/10 text-xs font-bold gap-1">
                  <AlertCircle className="size-3" />
                  بدون حساب فعال
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              حساب مقصد دریافت نقدینگی، کارتخوان POS، چک صیادی و اقساط پروژه‌ها
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {!isFormOpen && (
            <Button
              size="sm"
              onClick={() => {
                setIsFormOpen(true);
                setLastCreatedAccount(null);
              }}
              className="gap-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus className="size-4" />
              افزودن حساب جدید
            </Button>
          )}
        </div>
      </div>

      {/* وضعیت لودینگ و خطا */}
      {isLoading && (
        <div className="py-6 text-center text-xs text-muted-foreground space-y-2">
          <RefreshCw className="size-5 animate-spin mx-auto text-primary" />
          <p>در حال بارگذاری حساب‌های خزانه‌داری کارگاه...</p>
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-800 dark:text-rose-300 space-y-2">
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="size-4" />
            خطا در دریافت لیست حساب‌های مالی
          </div>
          <p>ارتباط با سرور خزانه‌داری برقرار نشد. می‌توانید دوباره امتحان کنید.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="text-xs font-bold border-rose-500/40 hover:bg-rose-500/20"
          >
            تلاش مجدد
          </Button>
        </div>
      )}

      {/* بخش راهنمای تعاملی: چطور از مشتری پول می‌گیرید؟ */}
      <PaymentMethodsGuide
        accounts={accounts}
        selectedMethod={selectedMethod}
        onSelectMethod={setSelectedMethod}
        onOpenAccountFormWithPrefill={handleOpenPrefilled}
      />

      {/* بنر حساب ساخته شده به همراه دو انتخاب */}
      {lastCreatedAccount && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-4.5" />
              حساب «{lastCreatedAccount.name}» (
              {lastCreatedAccount.type === "BANK"
                ? `بانک ${lastCreatedAccount.bankName || ""}`
                : lastCreatedAccount.type === "CASH_DESK"
                ? "صندوق نقدی"
                : "تنخواه"}
              ) با موفقیت فعال شد.
            </div>
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 bg-white/60 dark:bg-card">
              فعال در خزانه‌داری
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-500/20">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setLastCreatedAccount(null);
                setIsFormOpen(true);
                resetForm();
              }}
              className="text-xs font-bold gap-1.5 bg-card hover:bg-muted cursor-pointer"
            >
              <Plus className="size-3.5" />
              افزودن مورد بعدی
            </Button>
            <Button
              size="sm"
              onClick={onContinueSetup}
              className="text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
            >
              ادامهٔ راه‌اندازی (انبار کارگاه)
              <ArrowLeft className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* فرم ثبت حساب دریافت */}
      {isFormOpen && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-primary/20 pb-3">
            <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
              <Landmark className="size-4 text-primary" />
              فرم تعریف حساب مالی دریافت وجه
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsFormOpen(false)}
              className="text-xs h-7 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              انصراف
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* ۱. نام حساب */}
            <div>
              <Label htmlFor="acc-name" className="text-xs font-bold text-foreground">
                عنوان حساب <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="acc-name"
                ref={nameInputRef}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (inlineErrors.name) {
                    setInlineErrors((prev) => {
                      const next = { ...prev };
                      delete next.name;
                      return next;
                    });
                  }
                }}
                placeholder="مثال: بانک تجارت - جاری کارگاه، صندوق نقدی دفتر..."
                className={`mt-1 h-9 text-xs ${inlineErrors.name ? "border-rose-500" : ""}`}
              />
              {inlineErrors.name && (
                <p className="text-[11px] text-rose-500 mt-1 font-medium">{inlineErrors.name}</p>
              )}
            </div>

            {/* ۲. نوع حساب */}
            <div>
              <Label htmlFor="acc-type" className="text-xs font-bold text-foreground">
                نوع حساب خزانه‌داری <span className="text-rose-500">*</span>
              </Label>
              <select
                id="acc-type"
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold"
              >
                <option value="BANK">حساب بانکی (ملت، تجارت، سامان... جهت چک و پوز)</option>
                <option value="CASH_DESK">صندوق نقدی کارگاه (دریافت‌های دستی و نقد)</option>
                <option value="PETTY_CASH">تنخواه‌گردان کارگاهی</option>
              </select>
            </div>

            {/* فیلدهای اختصاصی فقط در صورت انتخاب حساب بانکی */}
            {type === "BANK" && (
              <>
                <div>
                  <Label htmlFor="acc-bank-name" className="text-xs font-bold text-foreground">
                    نام بانک <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="acc-bank-name"
                    value={bankName}
                    onChange={(e) => {
                      setBankName(e.target.value);
                      if (inlineErrors.bankName) {
                        setInlineErrors((prev) => {
                          const next = { ...prev };
                          delete next.bankName;
                          return next;
                        });
                      }
                    }}
                    placeholder="مثال: ملت، صادرات، ملی، سامان، رسالت..."
                    className={`mt-1 h-9 text-xs ${inlineErrors.bankName ? "border-rose-500" : ""}`}
                  />
                  {inlineErrors.bankName && (
                    <p className="text-[11px] text-rose-500 mt-1 font-medium">{inlineErrors.bankName}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="acc-num" className="text-xs font-bold text-foreground">
                    شماره حساب <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="acc-num"
                    dir="ltr"
                    value={accountNumber}
                    onChange={(e) => {
                      setAccountNumber(e.target.value);
                      if (inlineErrors.accountNumber) {
                        setInlineErrors((prev) => {
                          const next = { ...prev };
                          delete next.accountNumber;
                          return next;
                        });
                      }
                    }}
                    placeholder="۱۲۳۴۵۶۷۸..."
                    className={`mt-1 h-9 font-mono text-xs text-right ${
                      inlineErrors.accountNumber ? "border-rose-500" : ""
                    }`}
                  />
                  {inlineErrors.accountNumber && (
                    <p className="text-[11px] text-rose-500 mt-1 font-medium">{inlineErrors.accountNumber}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="acc-iban" className="text-xs font-bold text-foreground">
                    شماره شبا (IBAN) <span className="text-muted-foreground text-[10px]">(اختیاری)</span>
                  </Label>
                  <Input
                    id="acc-iban"
                    dir="ltr"
                    value={iban}
                    onChange={(e) => setIban(e.target.value)}
                    placeholder="IR..."
                    className="mt-1 h-9 font-mono text-xs text-right"
                  />
                </div>

                <div>
                  <Label htmlFor="acc-pos" className="text-xs font-bold text-foreground">
                    شناسه پایانه کارتخوان (POS) <span className="text-muted-foreground text-[10px]">(اختیاری)</span>
                  </Label>
                  <Input
                    id="acc-pos"
                    dir="ltr"
                    value={posTerminalId}
                    onChange={(e) => setPosTerminalId(e.target.value)}
                    placeholder="POS-..."
                    className="mt-1 h-9 font-mono text-xs text-right"
                  />
                </div>
              </>
            )}

            <div>
              <Label htmlFor="acc-balance" className="text-xs font-bold text-foreground">
                موجودی اولیه (ریال) <span className="text-muted-foreground text-[10px]">(اختیاری)</span>
              </Label>
              <Input
                id="acc-balance"
                type="number"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                placeholder="۰"
                className="mt-1 h-9 font-mono text-xs text-right"
              />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="acc-notes" className="text-xs font-bold text-foreground">
                یادداشت یا توضیحات شعبه <span className="text-muted-foreground text-[10px]">(اختیاری)</span>
              </Label>
              <Input
                id="acc-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="شعبه مرکزی، کد شعبه، حساب متصل به دستگاه و..."
                className="mt-1 h-9 text-xs"
              />
            </div>
          </div>

          {/* دکمه‌های ثبت و انصراف */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsFormOpen(false)}
              className="text-xs font-bold h-9"
              disabled={createAccountMut.isPending}
            >
              انصراف
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => createAccountMut.mutate()}
              disabled={createAccountMut.isPending}
              className="text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
            >
              {createAccountMut.isPending ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin" />
                  در حال ذخیره...
                </>
              ) : (
                <>
                  <Check className="size-3.5" />
                  ذخیره و فعال‌سازی حساب
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* نمایش فهرست حساب‌های فعال موجود */}
      {hasItems && !isFormOpen && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>حساب‌های فعال آماده دریافت وجه:</span>
            <span>کل: {toFa(activeAccounts.length)} حساب</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {activeAccounts.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-border/70 bg-muted/20 p-3 text-xs flex flex-col justify-between hover:bg-muted/40 transition-colors"
              >
                <div className="space-y-1">
                  <div className="font-bold text-foreground flex items-center justify-between">
                    <span className="truncate">{a.name}</span>
                    <Badge variant="outline" className="text-[10px] py-0 px-1.5 h-4">
                      {a.type === "BANK"
                        ? "حساب بانکی"
                        : a.type === "CASH_DESK"
                        ? "صندوق نقدی"
                        : "تنخواه"}
                    </Badge>
                  </div>

                  {a.bankName && (
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Landmark className="size-3" />
                      <span>{a.bankName}</span>
                      {a.accountNumber && <span className="font-mono">({toFa(a.accountNumber)})</span>}
                    </div>
                  )}

                  {a.posTerminalId && (
                    <div className="text-[10px] font-mono text-muted-foreground flex items-center gap-1">
                      <CreditCard className="size-3" />
                      <span>پوز: {a.posTerminalId}</span>
                    </div>
                  )}
                </div>

                <div className="mt-2 pt-1 border-t border-border/40 flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">موجودی:</span>
                  <span className="font-bold text-foreground">{amount(a.balance)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
