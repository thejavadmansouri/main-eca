"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Users,
  UserPlus,
  Plus,
  CheckCircle2,
  AlertCircle,
  Phone,
  Building2,
  User,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  ArrowLeft,
  Check,
  RefreshCw,
  Search,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createCustomer, getActiveCustomerCategories, lookupCustomer } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import type { Customer } from "@/lib/types";
import { toFa } from "@/lib/format";
import {
  normalizeCustomerPhone,
  isValidIranianMobile,
  formatPhoneDisplay,
} from "../_lib/phone-utils";

interface CustomerSectionProps {
  customers: Customer[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onContinueSetup: () => void;
  isFormOpen: boolean;
  setIsFormOpen: (open: boolean) => void;
  onCustomerSelected?: (customer: Customer) => void;
}

export function CustomerSection({
  customers,
  isLoading,
  isError,
  onRetry,
  onContinueSetup,
  isFormOpen,
  setIsFormOpen,
  onCustomerSelected,
}: CustomerSectionProps) {
  const qc = useQueryClient();

  // فیلدهای فرم
  const [customerType, setCustomerType] = React.useState<"REAL" | "LEGAL">("REAL");
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [secondaryPhone, setSecondaryPhone] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [nationalId, setNationalId] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [note, setNote] = React.useState("");
  const [showMoreInfo, setShowMoreInfo] = React.useState(false);

  // وضعیت‌های خطا و همپوشانی
  const [inlineErrors, setInlineErrors] = React.useState<{ [key: string]: string }>({});
  const [existingMatch, setExistingMatch] = React.useState<Customer | null>(null);
  const [lastCreatedCustomer, setLastCreatedCustomer] = React.useState<Customer | null>(null);

  // ارجاع به اینپوت نام برای فوکوس مستقیم هنگام باز شدن
  const nameInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isFormOpen && nameInputRef.current) {
      nameInputRef.current.focus();
    }
  }, [isFormOpen]);

  // دسته‌های فعال
  const categoriesQ = useQuery({
    queryKey: ["customer-categories", "active"],
    queryFn: getActiveCustomerCategories,
  });

  // بررسی همزمان تکراری بودن شماره (Debounced Lookup)
  React.useEffect(() => {
    const raw = phone.trim();
    if (!raw) {
      setExistingMatch(null);
      return;
    }
    const normalized = normalizeCustomerPhone(raw);
    if (normalized.length < 10) {
      setExistingMatch(null);
      return;
    }

    const timer = setTimeout(() => {
      lookupCustomer({ phone: normalized })
        .then((res) => {
          if (res?.exactMatch) {
            setExistingMatch(res.exactMatch);
          } else {
            setExistingMatch(null);
          }
        })
        .catch(() => setExistingMatch(null));
    }, 350);

    return () => clearTimeout(timer);
  }, [phone]);

  // ریست کردن فرم
  const resetForm = () => {
    setFirstName("");
    setLastName("");
    setPhone("");
    setSecondaryPhone("");
    setAddress("");
    setNationalId("");
    setCategoryId("");
    setNote("");
    setInlineErrors({});
    setExistingMatch(null);
  };

  // میوتیشن ساخت مشتری واقعی در دیتابیس
  const createCustomerMut = useMutation({
    mutationFn: () => {
      const errs: { [key: string]: string } = {};

      const nameToSave = firstName.trim();
      if (!nameToSave) {
        errs.firstName =
          customerType === "REAL"
            ? "وارد کردن نام مشتری الزامی است."
            : "وارد کردن نام شرکت یا سازمان الزامی است.";
      }

      const normalizedPhone = normalizeCustomerPhone(phone);
      if (phone.trim() && normalizedPhone.length < 8) {
        errs.phone = "شماره تماس وارد شده معتبر نیست (حداقل ۸ رقم یا شماره همراه ۱۱ رقمی).";
      }

      if (Object.keys(errs).length > 0) {
        setInlineErrors(errs);
        throw new Error("لطفاً فیلدهای الزامی را تکمیل کنید.");
      }

      setInlineErrors({});

      const phonesPayload: { phone: string; isPrimary: boolean; label: string }[] = [];
      if (normalizedPhone) {
        phonesPayload.push({
          phone: normalizedPhone,
          isPrimary: true,
          label: "موبایل",
        });
      }

      const normSecondary = normalizeCustomerPhone(secondaryPhone);
      if (normSecondary) {
        phonesPayload.push({
          phone: normSecondary,
          isPrimary: false,
          label: "محل کار / دوم",
        });
      }

      return createCustomer({
        firstName: nameToSave,
        lastName: lastName.trim() || undefined,
        address: address.trim() || undefined,
        nationalId: nationalId.trim() || undefined,
        categoryId: categoryId || undefined,
        note: note.trim() || undefined,
        phones: phonesPayload.length > 0 ? phonesPayload : undefined,
      });
    },
    onSuccess: (saved) => {
      toast.success(
        customerType === "REAL"
          ? `مشتری «${saved.firstName} ${saved.lastName || ""}» با موفقیت ثبت شد.`
          : `شرکت «${saved.firstName}» با موفقیت ذخیره شد.`
      );
      setLastCreatedCustomer(saved);
      qc.invalidateQueries({ queryKey: ["customers"] });
      resetForm();
    },
    onError: (e: any) => {
      if (e instanceof ApiException && e.code === "PHONE_ALREADY_USED") {
        toast.error("این شماره تماس قبلاً برای مشتری دیگری ثبت شده است.");
        setInlineErrors((prev) => ({
          ...prev,
          phone: "این شماره تلفن تکراری است و قبلاً در کارگاه ثبت گردیده است.",
        }));
      } else {
        toast.error(e?.message || "خطا در ثبت مشتری");
      }
    },
  });

  const handleSelectExisting = (cust: Customer) => {
    toast.info(`مشتری موجود «${cust.firstName} ${cust.lastName || ""}» انتخاب گردید.`);
    setLastCreatedCustomer(cust);
    onCustomerSelected?.(cust);
    resetForm();
  };

  const hasItems = customers.length > 0;

  return (
    <div
      id="onboarding-step-customers"
      className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4"
    >
      {/* هدر بخش مشتریان */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 border border-blue-500/20">
            <Users className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-foreground">
                ۱. مشتریان و خریداران
              </h2>
              {hasItems ? (
                <Badge className="bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600/20 border-emerald-500/30 text-xs font-bold gap-1">
                  <CheckCircle2 className="size-3" />
                  آماده ({toFa(customers.length)} طرف‌حساب)
                </Badge>
              ) : (
                <Badge variant="outline" className="border-amber-500/40 text-amber-700 bg-amber-500/10 text-xs font-bold gap-1">
                  <AlertCircle className="size-3" />
                  هیچ موردی ثبت نشده
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              طرف‌حساب سفارشات، دریافت بیعانه و اقساط، صدور فاکتور و ارسال پیامک‌های رهگیری
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {!isFormOpen && (
            <Button
              size="sm"
              onClick={() => {
                setIsFormOpen(true);
                setLastCreatedCustomer(null);
              }}
              className="gap-1.5 text-xs font-bold cursor-pointer"
            >
              <UserPlus className="size-4" />
              افزودن مشتری جدید
            </Button>
          )}
        </div>
      </div>

      {/* وضعیت لودینگ و خطا */}
      {isLoading && (
        <div className="py-6 text-center text-xs text-muted-foreground space-y-2">
          <RefreshCw className="size-5 animate-spin mx-auto text-primary" />
          <p>در حال بارگذاری اطلاعات مشتریان کارگاه...</p>
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-800 dark:text-rose-300 space-y-2">
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="size-4" />
            خطا در دریافت لیست مشتریان
          </div>
          <p>امکان ارتباط با سرور وجود ندارد. داده‌های موجود کارگاه پاک نشده‌اند.</p>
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

      {/* نمایش بنر مشتری ثبت‌شده یا انتخاب‌شده به‌همراه دو دکمه تعیین‌شده */}
      {lastCreatedCustomer && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="size-4.5" />
              مشتری «{lastCreatedCustomer.firstName} {lastCreatedCustomer.lastName || ""}» با موفقیت ذخیره/انتخاب شد.
            </div>
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 bg-white/60 dark:bg-card">
              شناسه: {toFa(lastCreatedCustomer.id.slice(0, 8))}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-500/20">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setLastCreatedCustomer(null);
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
              ادامهٔ راه‌اندازی (حساب دریافت)
              <ArrowLeft className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* فرم ثبت سریع مشتری */}
      {isFormOpen && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-primary/20 pb-3">
            <span className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-2">
              <UserPlus className="size-4 text-primary" />
              فرم ثبت سریع مشتری کارگاه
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

          {/* نوع شخص: حقیقی یا حقوقی */}
          <div className="flex items-center gap-2">
            <Label className="text-xs font-bold text-muted-foreground ml-2">نوع طرف‌حساب:</Label>
            <div className="inline-flex rounded-lg border border-border p-0.5 bg-background text-xs">
              <button
                type="button"
                onClick={() => setCustomerType("REAL")}
                className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  customerType === "REAL"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <User className="size-3" />
                شخص حقیقی (مشتری خانگی / عادی)
              </button>
              <button
                type="button"
                onClick={() => setCustomerType("LEGAL")}
                className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  customerType === "LEGAL"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Building2 className="size-3" />
                شخص حقوقی (شرکت / پیمانکار / همکار)
              </button>
            </div>
          </div>

          {/* نام و شماره اصلی */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <Label htmlFor="cust-first-name" className="text-xs font-bold text-foreground">
                {customerType === "REAL" ? "نام مشتری" : "نام شرکت یا عنوان همکاری"} <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="cust-first-name"
                ref={nameInputRef}
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  if (inlineErrors.firstName) {
                    setInlineErrors((prev) => {
                      const next = { ...prev };
                      delete next.firstName;
                      return next;
                    });
                  }
                }}
                placeholder={customerType === "REAL" ? "مثال: علی، رضا، مریم..." : "مثال: دکوراسیون ماندگار، سازه سازان..."}
                className={`mt-1 h-9 text-xs ${inlineErrors.firstName ? "border-rose-500" : ""}`}
              />
              {inlineErrors.firstName && (
                <p className="text-[11px] text-rose-500 mt-1 font-medium">{inlineErrors.firstName}</p>
              )}
            </div>

            <div>
              <Label htmlFor="cust-last-name" className="text-xs font-bold text-foreground">
                {customerType === "REAL" ? "نام خانوادگی" : "شخص رابط / مدیر خرید"} <span className="text-muted-foreground text-[10px]">(اختیاری)</span>
              </Label>
              <Input
                id="cust-last-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder={customerType === "REAL" ? "مثال: حسینی، تهرانی..." : "مثال: مهندس رضایی"}
                className="mt-1 h-9 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="cust-phone" className="text-xs font-bold text-foreground">
                  شماره تماس همراه <span className="text-muted-foreground text-[10px]">(صفر اول حفظ می‌شود — ارقام فارسی، انگلیسی یا فاصله مجاز است)</span>
                </Label>
                {phone.trim() && (
                  <span className="text-[11px] font-mono text-muted-foreground">
                    نرمال‌شده: {normalizeCustomerPhone(phone) || "—"}
                  </span>
                )}
              </div>
              <Input
                id="cust-phone"
                type="text"
                dir="ltr"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (inlineErrors.phone) {
                    setInlineErrors((prev) => {
                      const next = { ...prev };
                      delete next.phone;
                      return next;
                    });
                  }
                }}
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                className={`mt-1 h-9 font-mono text-xs text-right ${inlineErrors.phone ? "border-rose-500" : ""}`}
              />
              {inlineErrors.phone && (
                <p className="text-[11px] text-rose-500 mt-1 font-medium">{inlineErrors.phone}</p>
              )}

              {/* هشدار شماره موجود و دکمه انتخاب همان مشتری */}
              {existingMatch && (
                <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertCircle className="size-3.5" />
                      این شماره متعلق به «{existingMatch.firstName} {existingMatch.lastName || ""}» است.
                    </p>
                    <p className="text-[11px] text-amber-700/80 dark:text-amber-400">
                      برای جلوگیری از ثبت پرونده تکراری، می‌توانید همین طرف‌حساب را انتخاب نمایید.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleSelectExisting(existingMatch)}
                    className="text-xs font-bold h-7 bg-background hover:bg-muted border-amber-500/50 cursor-pointer"
                  >
                    انتخاب همین مشتری
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* بخش بازشونده اطلاعات بیشتر */}
          <div className="border-t border-border/60 pt-2">
            <button
              type="button"
              onClick={() => setShowMoreInfo(!showMoreInfo)}
              className="text-xs font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer py-1"
            >
              {showMoreInfo ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              {showMoreInfo ? "بستن فیلدهای تکمیلی" : "اطلاعات بیشتر (شماره دوم، نشانی تحویل، دسته و یادداشت)"}
            </button>

            {showMoreInfo && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3">
                <div>
                  <Label htmlFor="cust-sec-phone" className="text-xs font-bold text-foreground">
                    شماره تماس دوم / ثابت
                  </Label>
                  <Input
                    id="cust-sec-phone"
                    dir="ltr"
                    value={secondaryPhone}
                    onChange={(e) => setSecondaryPhone(e.target.value)}
                    placeholder="۰۲۱۲۲۳۳۴۴۵۵"
                    className="mt-1 h-9 font-mono text-xs text-right"
                  />
                </div>

                <div>
                  <Label htmlFor="cust-national-id" className="text-xs font-bold text-foreground">
                    کد ملی / شناسه ملی
                  </Label>
                  <Input
                    id="cust-national-id"
                    dir="ltr"
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                    placeholder="۰۰۱۱... / ۱۰۱۰..."
                    className="mt-1 h-9 font-mono text-xs text-right"
                  />
                </div>

                <div>
                  <Label htmlFor="cust-category" className="text-xs font-bold text-foreground">
                    دسته مشتری
                  </Label>
                  <select
                    id="cust-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="">بدون دسته (عادی)</option>
                    {(categoriesQ.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <Label htmlFor="cust-address" className="text-xs font-bold text-foreground">
                    نشانی کارگاه یا محل تحویل پروژه
                  </Label>
                  <Input
                    id="cust-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="استان، شهر، خیابان، پلاک، کارگاه..."
                    className="mt-1 h-9 text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Label htmlFor="cust-note" className="text-xs font-bold text-foreground">
                    یادداشت پرونده
                  </Label>
                  <Textarea
                    id="cust-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="توضیحات تکمیلی یا شرایط قرارداد..."
                    className="mt-1 text-xs resize-none h-16"
                  />
                </div>
              </div>
            )}
          </div>

          {/* دکمه‌های ثبت و لغو */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/80">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsFormOpen(false)}
              className="text-xs font-bold h-9"
              disabled={createCustomerMut.isPending}
            >
              انصراف
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => createCustomerMut.mutate()}
              disabled={createCustomerMut.isPending}
              className="text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
            >
              {createCustomerMut.isPending ? (
                <>
                  <RefreshCw className="size-3.5 animate-spin" />
                  در حال ذخیره...
                </>
              ) : (
                <>
                  <Check className="size-3.5" />
                  ذخیره مشتری در سامانه
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* فهرست فشرده مشتریان موجود (اگر قبلاً ثبت شده باشد) */}
      {hasItems && !isFormOpen && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>مشتریان آماده در کارگاه (نمونه ۵ مورد اخیر):</span>
            <span>کل: {toFa(customers.length)} نفر</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {customers.slice(0, 6).map((c) => {
              const mainPhone = c.phones?.find((p) => p.isPrimary)?.phone || c.phones?.[0]?.phone;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-border/70 bg-muted/20 p-3 text-xs flex flex-col justify-between hover:bg-muted/40 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="font-bold text-foreground flex items-center justify-between">
                      <span className="truncate">
                        {c.firstName} {c.lastName || ""}
                      </span>
                      {c.category && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 h-4">
                          {c.category.name}
                        </Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1 font-mono">
                      <Phone className="size-3 text-muted-foreground/80" />
                      {formatPhoneDisplay(mainPhone)}
                    </div>
                  </div>

                  {c.address && (
                    <p className="text-[10px] text-muted-foreground truncate mt-1.5 border-t border-border/40 pt-1">
                      {c.address}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
