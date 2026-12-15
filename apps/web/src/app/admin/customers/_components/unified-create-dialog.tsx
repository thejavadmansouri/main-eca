"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  CreditCard,
  KeyRound,
  MapPin,
  Phone,
  Plus,
  Save,
  Shield,
  Truck,
  User,
  UserCheck,
} from "lucide-react";

import {
  createCustomer,
  createSupplier,
  getActiveCustomerCategories,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { unitLabel } from "@/lib/currency";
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
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { Role, SupplierPayMethod } from "@/lib/types";
import { SUPPLIER_PAY_METHOD_LABELS } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/format";

export type PartyType = "RETAIL" | "WHOLESALE" | "SUPPLIER";

interface UnifiedCreateDialogProps {
  open: boolean;
  initialType?: PartyType;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function UnifiedCreateDialog({
  open,
  initialType = "RETAIL",
  onOpenChange,
  onSuccess,
}: UnifiedCreateDialogProps) {
  const qc = useQueryClient();
  const [activeType, setActiveType] = React.useState<PartyType>(initialType);

  React.useEffect(() => {
    if (open) {
      setActiveType(initialType);
    }
  }, [open, initialType]);

  // دسته بندی های مشتریان
  const categoriesQ = useQuery({
    queryKey: ["customer-categories", "active"],
    queryFn: getActiveCustomerCategories,
    enabled: open,
  });

  // فیلدهای مشتری (عادی / عمده)
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [companyName, setCompanyName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [secondaryPhone, setSecondaryPhone] = React.useState("");
  const [nationalId, setNationalId] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [creditLimit, setCreditLimit] = React.useState<number>(0);
  const [creditDays, setCreditDays] = React.useState<number | "">("");
  const [chequeRateBp, setChequeRateBp] = React.useState<number | "">("");
  const [customerCategoryId, setCustomerCategoryId] = React.useState<string>("");
  const [customerNote, setCustomerNote] = React.useState("");

  // فیلدهای تأمین‌کننده
  const [supplierName, setSupplierName] = React.useState("");
  const [supplierContact, setSupplierContact] = React.useState("");
  const [supplierPhone, setSupplierPhone] = React.useState("");
  const [supplierAddress, setSupplierAddress] = React.useState("");
  const [supplierCreditDays, setSupplierCreditDays] = React.useState<number | "">(0);
  const [supplierPayMethod, setSupplierPayMethod] = React.useState<SupplierPayMethod | "">("");
  const [supplierBank, setSupplierBank] = React.useState("");
  const [supplierAccount, setSupplierAccount] = React.useState("");
  const [supplierIban, setSupplierIban] = React.useState("");
  const [supplierNote, setSupplierNote] = React.useState("");

  const resetAll = () => {
    setFirstName("");
    setLastName("");
    setCompanyName("");
    setPhone("");
    setSecondaryPhone("");
    setNationalId("");
    setAddress("");
    setCreditLimit(0);
    setCreditDays("");
    setChequeRateBp("");
    setCustomerCategoryId("");
    setCustomerNote("");

    setSupplierName("");
    setSupplierContact("");
    setSupplierPhone("");
    setSupplierAddress("");
    setSupplierCreditDays(0);
    setSupplierPayMethod("");
    setSupplierBank("");
    setSupplierAccount("");
    setSupplierIban("");
    setSupplierNote("");
  };

  // ساخت مشتری (عادی یا عمده)
  const createCustomerMut = useMutation({
    mutationFn: (body: any) => createCustomer(body),
    onSuccess: (data) => {
      toast.success(
        activeType === "WHOLESALE"
          ? `مشتری عمده / همکار «${data.fullName}» با موفقیت ثبت شد.`
          : `مشتری «${data.fullName}» با موفقیت در بانک مخاطبین ذخیره شد.`
      );
      qc.invalidateQueries({ queryKey: ["customers"] });
      resetAll();
      onOpenChange(false);
      onSuccess?.();
    },
    onError: (e) =>
      toast.error(e instanceof ApiException ? e.message : "خطا در ثبت مشتری"),
  });

  // ساخت تأمین‌کننده
  const createSupplierMut = useMutation({
    mutationFn: (body: any) => createSupplier(body),
    onSuccess: (data) => {
      toast.success(`تأمین‌کننده «${data.name}» با موفقیت اضافه شد.`);
      qc.invalidateQueries({ queryKey: ["suppliers"] });
      resetAll();
      onOpenChange(false);
      onSuccess?.();
    },
    onError: (e) =>
      toast.error(e instanceof ApiException ? e.message : "خطا در ثبت تأمین‌کننده"),
  });

  const isSubmitting =
    createCustomerMut.isPending || createSupplierMut.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (activeType === "RETAIL" || activeType === "WHOLESALE") {
      const fName = activeType === "WHOLESALE" && companyName ? companyName : firstName;
      if (!fName.trim()) {
        toast.error(
          activeType === "WHOLESALE"
            ? "نام شرکت یا عنوان همکاری الزامی است."
            : "نام مشتری الزامی است."
        );
        return;
      }

      // تعیین دسته‌بندی خودکار برای عمده در صورت خالی بودن
      let resolvedCategoryId = customerCategoryId || undefined;
      if (activeType === "WHOLESALE" && !resolvedCategoryId) {
        const wholesaleCat = categoriesQ.data?.find((c) =>
          c.name.includes("عمده") || c.name.includes("همکار") || c.name.includes("VIP")
        );
        if (wholesaleCat) resolvedCategoryId = wholesaleCat.id;
      }

      const creditLimitRials =
        creditLimit > 0
          ? Math.min(Math.round(creditLimit), 2000000000)
          : undefined;

      const phones: { phone: string; isPrimary: boolean; label: string }[] = [];
      if (phone.trim()) {
        phones.push({ phone: phone.trim(), isPrimary: true, label: "موبایل" });
      }
      if (secondaryPhone.trim()) {
        phones.push({ phone: secondaryPhone.trim(), isPrimary: false, label: "محل کار" });
      }

      createCustomerMut.mutate({
        firstName: fName.trim(),
        lastName: activeType === "WHOLESALE" ? (lastName.trim() || undefined) : lastName.trim() || undefined,
        address: address.trim() || undefined,
        nationalId: nationalId.trim() || undefined,
        categoryId: resolvedCategoryId,
        creditLimit: creditLimitRials,
        creditDays: typeof creditDays === "number" ? creditDays : undefined,
        chequeRateBp: typeof chequeRateBp === "number" ? chequeRateBp : undefined,
        note: customerNote.trim() || undefined,
        phones: phones.length > 0 ? phones : undefined,
      });
      return;
    }

    if (activeType === "SUPPLIER") {
      if (!supplierName.trim()) {
        toast.error("نام شرکت یا مرکز تأمین متریال الزامی است.");
        return;
      }
      createSupplierMut.mutate({
        name: supplierName.trim(),
        contactName: supplierContact.trim() || undefined,
        phone: supplierPhone.trim() || undefined,
        address: supplierAddress.trim() || undefined,
        creditDays: typeof supplierCreditDays === "number" ? supplierCreditDays : 0,
        preferredPayMethod: supplierPayMethod || undefined,
        bankName: supplierBank.trim() || undefined,
        bankAccount: supplierAccount.trim() || undefined,
        iban: supplierIban.trim() || undefined,
        note: supplierNote.trim() || undefined,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(96vw,64rem)] max-w-none p-5" dir="rtl">
        <DialogHeader className="text-right border-b pb-3">
          <DialogTitle className="text-base font-black flex items-center gap-2">
            <Plus className="size-5 text-primary" />
            ثبت طرف‌حساب جدید در سامانه کاردو ERP
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            نوع شخص یا سازمان مورد نظر را انتخاب کرده و اطلاعات پرونده را تکمیل نمایید.
          </DialogDescription>

          {/* نوار انتخاب نوع طرف‌حساب (۴گانه) */}
          <div className="grid grid-cols-3 gap-1.5 pt-3">
            <button
              type="button"
              onClick={() => setActiveType("RETAIL")}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-all border",
                activeType === "RETAIL"
                  ? "bg-primary text-primary-foreground border-primary shadow-xs"
                  : "bg-muted/40 hover:bg-muted text-muted-foreground border-border/60"
              )}
            >
              <User className="size-3.5" />
              <span>مشتری عادی</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveType("WHOLESALE")}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-all border",
                activeType === "WHOLESALE"
                  ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                  : "bg-muted/40 hover:bg-muted text-muted-foreground border-border/60"
              )}
            >
              <Building2 className="size-3.5" />
              <span>مشتری عمده</span>
            </button>



            <button
              type="button"
              onClick={() => setActiveType("SUPPLIER")}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-all border",
                activeType === "SUPPLIER"
                  ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                  : "bg-muted/40 hover:bg-muted text-muted-foreground border-border/60"
              )}
            >
              <Truck className="size-3.5" />
              <span>تأمین‌کننده</span>
            </button>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* فرم مشتریان عادی */}
          {activeType === "RETAIL" && (
            <div className="space-y-3 animate-in fade-in-50 duration-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">نام <span className="text-destructive">*</span></Label>
                  <Input
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="مثال: علیرضا"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">نام خانوادگی</Label>
                  <Input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="مثال: محمدی"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">دسته‌بندی مشتری</Label>
                  <Select
                    value={customerCategoryId}
                    onValueChange={setCustomerCategoryId}
                  >
                    <SelectTrigger className="h-8.5 text-xs">
                      <SelectValue placeholder="انتخاب دسته..." />
                    </SelectTrigger>
                    <SelectContent dir="rtl">
                      {(categoriesQ.data ?? []).map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold flex items-center gap-1">
                    <Phone className="size-3 text-muted-foreground" />
                    شماره موبایل اصلی
                  </Label>
                  <Input
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0912..."
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">شماره تماس دوم</Label>
                  <Input
                    dir="ltr"
                    value={secondaryPhone}
                    onChange={(e) => setSecondaryPhone(e.target.value)}
                    placeholder="تلفن ثابت یا همراه دوم"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">کد ملی</Label>
                  <Input
                    dir="ltr"
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                    placeholder="کد ملی ۱۰ رقمی"
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold flex items-center gap-1">
                    <CreditCard className="size-3 text-muted-foreground" />
                    سقف اعتبار حساب‌باز ({unitLabel()})
                  </Label>
                  <MoneyInput
                    value={creditLimit}
                    onChange={setCreditLimit}
                    placeholder="مثال: 50,000,000"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">مهلت تسویه (روز)</Label>
                  <Input
                    type="number"
                    dir="ltr"
                    value={creditDays}
                    onChange={(e) => setCreditDays(e.target.value ? Number(e.target.value) : "")}
                    placeholder="مثال: 30"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold flex items-center gap-1">
                    <MapPin className="size-3 text-muted-foreground" />
                    آدرس و اطلاعات تحویل
                  </Label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="آدرس دقیق، پلاک، طبقه و واحد"
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">یادداشت‌های اختصاصی و توضیحات</Label>
                <Input
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="نکات فنی، ترجیحات یراق، نحوه آشنایی و..."
                  className="h-8.5 text-xs"
                />
              </div>
            </div>
          )}

          {/* فرم مشتریان عمده */}
          {activeType === "WHOLESALE" && (
            <div className="space-y-3.5 animate-in fade-in-50 duration-200">
              <div className="rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 p-2.5 text-xs text-sky-800 dark:text-sky-300 flex items-center gap-2">
                <Building2 className="size-4 shrink-0 text-sky-600" />
                <span>مشتریان عمده شامل نمایشگاه‌داران، سازندگان انبوه‌ساز، دفاتر دکوراسیون و همکاران کارگاهی هستند.</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">نام شرکت / کارگاه همکار <span className="text-destructive">*</span></Label>
                  <Input
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="مثال: صنایع چوب و دکوراسیون آوا"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">نام مدیرعامل / شخص رابط</Label>
                  <Input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="مثال: مهندس رادپور"
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold flex items-center gap-1">
                    <Phone className="size-3 text-muted-foreground" />
                    تلفن همراه مسئول خرید
                  </Label>
                  <Input
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0912..."
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">شناسه ملی / کد اقتصادی</Label>
                  <Input
                    dir="ltr"
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                    placeholder="شناسه اقتصادی یا کد ملی"
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">سقف اعتبار تجاری ({unitLabel()})</Label>
                  <MoneyInput
                    value={creditLimit}
                    onChange={setCreditLimit}
                    placeholder="مثال: 200,000,000"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">مهلت پرداخت چک (روز)</Label>
                  <Input
                    type="number"
                    dir="ltr"
                    value={creditDays}
                    onChange={(e) =>
                      setCreditDays(e.target.value ? Number(e.target.value) : "")
                    }
                    placeholder="مثال: 45"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">نرخ تسویه مدت‌دار (درصد)</Label>
                  <Input
                    type="number"
                    dir="ltr"
                    value={typeof chequeRateBp === "number" ? chequeRateBp / 100 : ""}
                    onChange={(e) =>
                      setChequeRateBp(e.target.value ? Math.round(Number(e.target.value) * 100) : "")
                    }
                    placeholder="مثال: 2.5"
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">آدرس دفتر مرکزی یا پروژه</Label>
                <Input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="تهران، شهرک صنعتی یا آدرس پروژه"
                  className="h-8.5 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">شرایط همکاری و توافقات تجاری</Label>
                <Textarea
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="شرایط تخفیف حجمی، توافقات برش و تحویل..."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>
          )}

          {/* فرم تأمین‌کنندگان */}
          {activeType === "SUPPLIER" && (
            <div className="space-y-3.5 animate-in fade-in-50 duration-200">
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <Truck className="size-4 shrink-0 text-amber-600" />
                <span>تأمین‌کنندگان چوب، ورق‌های MDF، روکش‌های طبیعی، چسب، نوار PVC، رنگ و یراق‌آلات.</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">نام شرکت / فروشگاه تأمین‌کننده <span className="text-destructive">*</span></Label>
                  <Input
                    required
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="مثال: بازرگانی چوب و ام‌دی‌اف البرز"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">نام مسئول فروش / رابط</Label>
                  <Input
                    value={supplierContact}
                    onChange={(e) => setSupplierContact(e.target.value)}
                    placeholder="مثال: آقای اکبری"
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold flex items-center gap-1">
                    <Phone className="size-3 text-muted-foreground" />
                    شماره تلفن تماس
                  </Label>
                  <Input
                    dir="ltr"
                    value={supplierPhone}
                    onChange={(e) => setSupplierPhone(e.target.value)}
                    placeholder="021... یا 0912..."
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">مهلت پرداخت فاکتورها (روز)</Label>
                  <Input
                    type="number"
                    dir="ltr"
                    value={supplierCreditDays}
                    onChange={(e) =>
                      setSupplierCreditDays(e.target.value ? Number(e.target.value) : 0)
                    }
                    placeholder="۰ = تسویه نقدی"
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">روش تسویه پیش‌فرض</Label>
                  <Select
                    value={supplierPayMethod}
                    onValueChange={(v) => setSupplierPayMethod(v as SupplierPayMethod)}
                  >
                    <SelectTrigger className="h-8.5 text-xs">
                      <SelectValue placeholder="روش تسویه..." />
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
                  <Label className="text-xs font-semibold">نام بانک</Label>
                  <Input
                    value={supplierBank}
                    onChange={(e) => setSupplierBank(e.target.value)}
                    placeholder="مثال: ملی، ملت"
                    className="h-8.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">شماره شبا (بدون IR)</Label>
                  <Input
                    dir="ltr"
                    value={supplierIban}
                    onChange={(e) => setSupplierIban(e.target.value)}
                    placeholder="24 رقم"
                    className="h-8.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">آدرس انبار / دفتر تأمین‌کننده</Label>
                <Input
                  value={supplierAddress}
                  onChange={(e) => setSupplierAddress(e.target.value)}
                  placeholder="آدرس دقیق یا موقعیت در شهرک صنعتی خاوران"
                  className="h-8.5 text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className={cn(
                "font-bold text-xs gap-1.5",
                activeType === "RETAIL" && "bg-primary text-primary-foreground",
                activeType === "WHOLESALE" && "bg-sky-600 hover:bg-sky-700 text-white",
                activeType === "SUPPLIER" && "bg-amber-600 hover:bg-amber-700 text-white"
              )}
            >
              <Save className="size-3.5" />
              {isSubmitting ? "در حال ذخیره..." : "ذخیره رسمی در سامانه"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
