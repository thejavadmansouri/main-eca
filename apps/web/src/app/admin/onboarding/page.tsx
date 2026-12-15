"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import {
  getShopSettings,
  searchCustomersPaged,
  getTreasuryAccounts,
  getWarehouses,
  getEmployees,
  getUsers,
} from "@/lib/api";
import { OnboardingHeader } from "./_components/onboarding-header";
import { SetupGuideCard } from "./_components/setup-guide-card";
import { ShopSection } from "./_components/shop-section";
import { CustomerSection } from "./_components/customer-section";
import { AccountSection } from "./_components/account-section";
import { WarehouseSection } from "./_components/warehouse-section";
import { EmployeeSection } from "./_components/employee-section";
import { WorkerSection } from "./_components/worker-section";
import { OnboardingReadinessFooter } from "./_components/onboarding-readiness-footer";
import type { OnboardingStepKey } from "./_lib/onboarding-types";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function OnboardingPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const userRole = user?.role;
  const isAdmin = userRole === "ADMIN";
  const isManager = userRole === "ADMIN" || userRole === "MANAGER";

  const [isCustomerFormOpen, setIsCustomerFormOpen] = React.useState(false);
  const [isAccountFormOpen, setIsAccountFormOpen] = React.useState(false);
  const [isWarehouseFormOpen, setIsWarehouseFormOpen] = React.useState(false);
  const [isEmployeeFormOpen, setIsEmployeeFormOpen] = React.useState(false);
  const [isWorkerFormOpen, setIsWorkerFormOpen] = React.useState(false);
  const [accountPrefillType] = React.useState<"BANK" | "CASH_DESK" | "PETTY_CASH">("BANK");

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

  const shopQ = useQuery({
    queryKey: ["shop-settings"],
    queryFn: getShopSettings,
  });

  const customersQ = useQuery({
    queryKey: ["customers", "onboarding"],
    queryFn: () => searchCustomersPaged({ pageSize: 50 }),
  });

  const accountsQ = useQuery({
    queryKey: ["treasury-accounts"],
    queryFn: getTreasuryAccounts,
  });

  const warehousesQ = useQuery({
    queryKey: ["warehouses"],
    queryFn: getWarehouses,
  });

  const employeesQ = useQuery({
    queryKey: ["employees"],
    queryFn: () => getEmployees(),
  });

  const usersQ = useQuery({
    queryKey: ["users"],
    queryFn: getUsers,
    enabled: isAdmin,
  });

  const customers = customersQ.data?.data ?? [];
  const accounts = accountsQ.data ?? [];
  const warehouses = warehousesQ.data ?? [];
  const employees = employeesQ.data ?? [];
  const users = usersQ.data ?? [];

  const hasShopName = !!shopQ.data?.name?.trim();
  const hasCustomers = customers.length > 0;
  const activeAccounts = accounts.filter((a) => a.isActive !== false);
  const hasAccounts = activeAccounts.length > 0;
  const activeWarehouses = warehouses.filter((w) => w.isActive !== false);
  const hasWarehouses = activeWarehouses.length > 0;
  const hasEmployees = employees.length > 0;
  const activeUsers = users.filter((u) => u.isActive !== false);
  const hasWorkers = activeUsers.some((u) => u.role === "STAFF" || u.role === "SALES" || u.role === "MANAGER");

  const totalStepsCount = isAdmin ? 6 : 5;
  const completedStepsCount =
    (hasShopName ? 1 : 0) +
    (hasCustomers ? 1 : 0) +
    (hasAccounts ? 1 : 0) +
    (hasWarehouses ? 1 : 0) +
    (hasEmployees ? 1 : 0) +
    (isAdmin && hasWorkers ? 1 : 0);
  const isAllReady = completedStepsCount === totalStepsCount;

  const handleNavigateToStep = (stepKey: OnboardingStepKey, autoOpen = true) => {
    if (stepKey === "customers" && autoOpen) setIsCustomerFormOpen(true);
    if (stepKey === "accounts" && autoOpen) setIsAccountFormOpen(true);
    if (stepKey === "warehouses" && autoOpen) setIsWarehouseFormOpen(true);
    if (stepKey === "employees" && autoOpen) setIsEmployeeFormOpen(true);
    if (stepKey === "workers" && autoOpen) setIsWorkerFormOpen(true);
    const el = document.getElementById(`onboarding-step-${stepKey}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleDismissToDashboard = () => {
    router.push("/admin");
  };

  let primaryActionLabel = "شروع اولین سفارش کارگاه";
  let primaryActionHref: string | undefined = "/admin/wood-industry?newOrder=1";
  let onPrimaryActionClick: (() => void) | undefined = undefined;

  if (!hasShopName) {
    primaryActionLabel = "تکمیل نام فروشگاه";
    primaryActionHref = undefined;
    onPrimaryActionClick = () => handleNavigateToStep("shop", true);
  } else if (!hasCustomers) {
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
  } else if (!hasEmployees) {
    primaryActionLabel = "ثبت اولین پرسنل";
    primaryActionHref = undefined;
    onPrimaryActionClick = () => handleNavigateToStep("employees", true);
  } else if (isAdmin && !hasWorkers) {
    primaryActionLabel = "تعریف کاربر / کارگر";
    primaryActionHref = undefined;
    onPrimaryActionClick = () => handleNavigateToStep("workers", true);
  }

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
      <OnboardingHeader
        completedStepsCount={completedStepsCount}
        totalStepsCount={totalStepsCount}
        primaryActionLabel={primaryActionLabel}
        primaryActionHref={primaryActionHref}
        onPrimaryActionClick={onPrimaryActionClick}
        isAllReady={isAllReady}
        onDismiss={handleDismissToDashboard}
      />

      <SetupGuideCard
        hasShopName={hasShopName}
        shopName={shopQ.data?.name}
        hasCustomers={hasCustomers}
        hasAccounts={hasAccounts}
        hasWarehouses={hasWarehouses}
        hasEmployees={hasEmployees}
        hasWorkers={isAdmin ? hasWorkers : true}
        customersCount={customers.length}
        accountsCount={activeAccounts.length}
        warehousesCount={activeWarehouses.length}
        employeesCount={employees.length}
        workersCount={activeUsers.length}
        onNavigateToStep={handleNavigateToStep}
        isDismissed={isGuideDismissed}
        onToggleDismiss={handleToggleDismissGuide}
      />

      <ShopSection
        shopSettings={shopQ.data}
        isLoading={shopQ.isLoading}
        isError={shopQ.isError}
        onRetry={() => shopQ.refetch()}
        onContinueSetup={() => handleNavigateToStep("customers", true)}
      />

      <CustomerSection
        customers={customers}
        isLoading={customersQ.isLoading}
        isError={customersQ.isError}
        onRetry={() => customersQ.refetch()}
        onContinueSetup={() => handleNavigateToStep("accounts", true)}
        isFormOpen={isCustomerFormOpen}
        setIsFormOpen={setIsCustomerFormOpen}
      />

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

      <WarehouseSection
        warehouses={warehouses}
        isLoading={warehousesQ.isLoading}
        isError={warehousesQ.isError}
        onRetry={() => warehousesQ.refetch()}
        onFinishOnboarding={() => handleNavigateToStep("employees", true)}
        isFormOpen={isWarehouseFormOpen}
        setIsFormOpen={setIsWarehouseFormOpen}
      />

      <EmployeeSection
        employees={employees}
        isLoading={employeesQ.isLoading}
        isError={employeesQ.isError}
        onRetry={() => employeesQ.refetch()}
        onContinueSetup={() => handleNavigateToStep("workers", true)}
        isFormOpen={isEmployeeFormOpen}
        setIsFormOpen={setIsEmployeeFormOpen}
      />

      <WorkerSection
        users={users}
        employees={employees}
        isAdmin={isAdmin}
        isLoading={usersQ.isLoading}
        isError={usersQ.isError}
        onRetry={() => usersQ.refetch()}
        isFormOpen={isWorkerFormOpen}
        setIsFormOpen={setIsWorkerFormOpen}
      />

      <div id="onboarding-readiness-footer">
        <OnboardingReadinessFooter
          hasShopName={hasShopName}
          shopName={shopQ.data?.name}
          hasCustomers={hasCustomers}
          hasAccounts={hasAccounts}
          hasWarehouses={hasWarehouses}
          hasEmployees={hasEmployees}
          hasWorkers={isAdmin ? hasWorkers : true}
          customersCount={customers.length}
          accountsCount={activeAccounts.length}
          warehousesCount={activeWarehouses.length}
          employeesCount={employees.length}
          workersCount={activeUsers.length}
          onOpenStepForm={(key) => handleNavigateToStep(key, true)}
          onDismiss={handleDismissToDashboard}
        />
      </div>
    </div>
  );
}
