"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import {
  searchCustomersPaged,
  getTreasuryAccounts,
  getWarehouses,
} from "@/lib/api";
import { OnboardingHeader } from "./_components/onboarding-header";
import { SetupGuideCard } from "./_components/setup-guide-card";
import { CustomerSection } from "./_components/customer-section";
import { AccountSection } from "./_components/account-section";
import { WarehouseSection } from "./_components/warehouse-section";
import { OnboardingReadinessFooter } from "./_components/onboarding-readiness-footer";
import type { OnboardingStepKey } from "./_lib/onboarding-types";
import { AlertCircle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function OnboardingPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const userRole = user?.role;
  const isManager = userRole === "ADMIN" || userRole === "MANAGER";

  // استیت‌های باز بودن فرم‌های درون صفحه
  const [isCustomerFormOpen, setIsCustomerFormOpen] = React.useState(false);
  const [isAccountFormOpen, setIsAccountFormOpen] = React.useState(false);
  const [isWarehouseFormOpen, setIsWarehouseFormOpen] = React.useState(false);
  const [accountPrefillType, setAccountPrefillType] = React.useState<
    "BANK" | "CASH_DESK" | "PETTY_CASH"
  >("BANK");

  // وضعیت پنهان کردن راهنمای وظایف
  const [isGuideDismissed, setIsGuideDismissed] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("kardo_onboarding_guide_dismissed");
      if (saved === "true") setIsGuideDismissed(true);
    } catch {}
  }, []);

  const handleToggleDismissGuide = () => {
    setIsGuideDismissed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("kardo_onboarding_guide_dismissed", String(next));
      } catch {}
      return next;
    });
  };

  // ۱. واکشی مشتریان کارگاه
  const customersQ = useQuery({
    queryKey: ["customers", "onboarding"],
    queryFn: () => searchCustomersPaged({ pageSize: 50 }),
  });

  // ۲. واکشی حساب‌های خزانه‌داری
  const accountsQ = useQuery({
    queryKey: ["treasury-accounts"],
    queryFn: getTreasuryAccounts,
  });

  // ۳. واکشی انبارهای کارگاه
  const warehousesQ = useQuery({
    queryKey: ["warehouses"],
    queryFn: getWarehouses,
  });

  const customers = customersQ.data?.data ?? [];
  const accounts = accountsQ.data ?? [];
  const warehouses = warehousesQ.data ?? [];

  // محاسبه آمادگی واقعی (فقط موارد فعال شمرده می‌شوند)
  const hasCustomers = customers.length > 0;
  const activeAccounts = accounts.filter((a) => a.isActive !== false);
  const hasAccounts = activeAccounts.length > 0;
  const activeWarehouses = warehouses.filter((w) => w.isActive !== false);
  const hasWarehouses = activeWarehouses.length > 0;

  const completedStepsCount =
    (hasCustomers ? 1 : 0) + (hasAccounts ? 1 : 0) + (hasWarehouses ? 1 : 0);
  const isAllReady = completedStepsCount === 3;

  // اسکرول نرم به بخش مربوطه و باز کردن فرم
  const handleNavigateToStep = (stepKey: OnboardingStepKey, autoOpen = true) => {
    if (stepKey === "customers") {
      if (autoOpen) setIsCustomerFormOpen(true);
      const el = document.getElementById("onboarding-step-customers");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (stepKey === "accounts") {
      if (autoOpen) setIsAccountFormOpen(true);
      const el = document.getElementById("onboarding-step-accounts");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (stepKey === "warehouses") {
      if (autoOpen) setIsWarehouseFormOpen(true);
      const el = document.getElementById("onboarding-step-warehouses");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // خروج به داشبورد معمول
  const handleDismissToDashboard = () => {
    router.push("/admin");
  };

  // تعیین اقدام اصلی بر اساس وضعیت واقعی کارگاه
  let primaryActionLabel = "شروع اولین سفارش کارگاه";
  let primaryActionHref: string | undefined = "/admin/wood-industry?newOrder=1";
  let onPrimaryActionClick: (() => void) | undefined = undefined;

  if (!hasCustomers) {
    primaryActionLabel = "ثبت اولین مشتری کارگاه";
    primaryActionHref = undefined;
    onPrimaryActionClick = () => handleNavigateToStep("customers", true);
  } else if (!hasAccounts) {
    primaryActionLabel = "تعریف حساب دریافت وجه";
    primaryActionHref = undefined;
    onPrimaryActionClick = () => handleNavigateToStep("accounts", true);
  } else if (!hasWarehouses) {
    primaryActionLabel = "تعریف اولین انبار کارگاه";
    primaryActionHref = undefined;
    onPrimaryActionClick = () => handleNavigateToStep("warehouses", true);
  }

  // بررسی دسترسی
  if (!isManager && userRole) {
    return (
      <div className="p-6 max-w-4xl mx-auto" dir="rtl">
        <div className="rounded-2xl border border-rose-500/30 bg-rose-50/20 p-6 text-center space-y-3">
          <ShieldAlert className="size-8 text-rose-600 mx-auto" />
          <h2 className="text-base font-bold text-rose-900">عدم دسترسی</h2>
          <p className="text-xs text-rose-700">
            صفحه راه‌اندازی اولیه فقط برای مدیران کارگاه (ADMIN و MANAGER) مجاز است.
          </p>
          <Button
            size="sm"
            onClick={() => router.push("/admin")}
            className="text-xs font-bold"
          >
            بازگشت به پیشخوان
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6" dir="rtl">
      {/* ۱. هدر اصلی صفحه و نوار پیشرفت */}
      <OnboardingHeader
        completedStepsCount={completedStepsCount}
        totalStepsCount={3}
        primaryActionLabel={primaryActionLabel}
        primaryActionHref={primaryActionHref}
        onPrimaryActionClick={onPrimaryActionClick}
        isAllReady={isAllReady}
        onDismiss={handleDismissToDashboard}
      />

      {/* ۲. راهنمای تعاملی ۳ گانه (Shopify / GOV.UK style) */}
      <SetupGuideCard
        hasCustomers={hasCustomers}
        hasAccounts={hasAccounts}
        hasWarehouses={hasWarehouses}
        customersCount={customers.length}
        accountsCount={activeAccounts.length}
        warehousesCount={activeWarehouses.length}
        onNavigateToStep={handleNavigateToStep}
        isDismissed={isGuideDismissed}
        onToggleDismiss={handleToggleDismissGuide}
      />

      {/* ۳. بخش اول: مشتریان */}
      <CustomerSection
        customers={customers}
        isLoading={customersQ.isLoading}
        isError={customersQ.isError}
        onRetry={() => customersQ.refetch()}
        onContinueSetup={() => handleNavigateToStep("accounts", true)}
        isFormOpen={isCustomerFormOpen}
        setIsFormOpen={setIsCustomerFormOpen}
      />

      {/* ۴. بخش دوم: حساب‌های دریافت و روش‌های پرداخت */}
      <AccountSection
        accounts={accounts}
        isLoading={accountsQ.isLoading}
        isError={accountsQ.isError}
        onRetry={() => accountsQ.refetch()}
        onContinueSetup={() => handleNavigateToStep("warehouses", true)}
        isFormOpen={isAccountFormOpen}
        setIsFormOpen={setIsAccountFormOpen}
        prefillType={accountPrefillType}
      />

      {/* ۵. بخش سوم: انبارها */}
      <WarehouseSection
        warehouses={warehouses}
        isLoading={warehousesQ.isLoading}
        isError={warehousesQ.isError}
        onRetry={() => warehousesQ.refetch()}
        onFinishOnboarding={() => {
          const el = document.getElementById("onboarding-readiness-footer");
          el?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        isFormOpen={isWarehouseFormOpen}
        setIsFormOpen={setIsWarehouseFormOpen}
      />

      {/* ۶. ارزیابی جامع آمادگی کارگاه و اقدام به اولین سفارش */}
      <div id="onboarding-readiness-footer">
        <OnboardingReadinessFooter
          hasCustomers={hasCustomers}
          hasAccounts={hasAccounts}
          hasWarehouses={hasWarehouses}
          customersCount={customers.length}
          accountsCount={activeAccounts.length}
          warehousesCount={activeWarehouses.length}
          onOpenStepForm={(key) => handleNavigateToStep(key, true)}
          onDismiss={handleDismissToDashboard}
        />
      </div>
    </div>
  );
}
