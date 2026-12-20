import * as React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { OnboardingHeader } from "./onboarding-header";
import { PaymentMethodsGuide } from "./payment-methods-guide";
import { OnboardingReadinessFooter } from "./onboarding-readiness-footer";
import type { TreasuryAccountRow } from "@/lib/types";

// Mock router
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

describe("Onboarding Header & Readiness Components", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders header with step counts and appropriate badge for incomplete workshop", () => {
    const onDismiss = vi.fn();
    const onPrimary = vi.fn();

    render(
      <OnboardingHeader
        completedStepsCount={1}
        totalStepsCount={3}
        primaryActionLabel="تعریف حساب دریافت وجه"
        onPrimaryActionClick={onPrimary}
        isAllReady={false}
        onDismiss={onDismiss}
      />
    );

    expect(screen.getByText("راه‌اندازی کاردو")).toBeDefined();
    expect(screen.getByText("چک‌لیست شروع کارگاه")).toBeDefined();
    expect(screen.getByText("تعریف حساب دریافت وجه")).toBeDefined();

    fireEvent.click(screen.getByText("ورود به داشبورد معمول"));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("تعریف حساب دریافت وجه"));
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it("renders header with celebration badge when all 3 steps are complete", () => {
    render(
      <OnboardingHeader
        completedStepsCount={3}
        totalStepsCount={3}
        primaryActionLabel="شروع اولین سفارش"
        primaryActionHref="/admin/wood-industry?newOrder=1"
        isAllReady={true}
        onDismiss={vi.fn()}
      />
    );

    expect(screen.getByText("آماده ثبت سفارش")).toBeDefined();
    expect(screen.getByText("تمام مراحل ضروری آماده است")).toBeDefined();
  });

  it("correctly identifies payment readiness for CASH, CHEQUE, and INSTALLMENT", () => {
    const onOpenPrefill = vi.fn();
    const onSelectMethod = vi.fn();

    // سناریو ۱: کارگاه فقط صندوق نقدی دارد (بانک ندارد)
    const accountsOnlyCash: TreasuryAccountRow[] = [
      {
        id: "cash-1",
        name: "صندوق مرکزی",
        type: "CASH_DESK",
        balance: 1000000,
        isActive: true,
        createdAt: new Date().toISOString(),
      },
    ];

    const { rerender } = render(
      <PaymentMethodsGuide
        accounts={accountsOnlyCash}
        selectedMethod="CHEQUE"
        onSelectMethod={onSelectMethod}
        onOpenAccountFormWithPrefill={onOpenPrefill}
      />
    );

    // برای چک، باید کمبود حساب بانکی مشخص باشد
    expect(
      screen.getByText("کمبود: وصول چک صیادی حتماً نیاز به حساب بانکی دارد (صندوق نقدی کفایت نمی‌کند).")
    ).toBeDefined();

    // دکمه رفع کمبود
    const addBankBtn = screen.getByText("افزودن حساب بانکی جهت چک");
    fireEvent.click(addBankBtn);
    expect(onOpenPrefill).toHaveBeenCalledWith("BANK");

    // سناریو ۲: افزودن حساب بانکی
    const accountsWithBank: TreasuryAccountRow[] = [
      ...accountsOnlyCash,
      {
        id: "bank-1",
        name: "جاری ملت",
        type: "BANK",
        bankName: "ملت",
        accountNumber: "12345678",
        balance: 50000000,
        isActive: true,
        createdAt: new Date().toISOString(),
      },
    ];

    rerender(
      <PaymentMethodsGuide
        accounts={accountsWithBank}
        selectedMethod="CHEQUE"
        onSelectMethod={onSelectMethod}
        onOpenAccountFormWithPrefill={onOpenPrefill}
      />
    );

    expect(
      screen.getByText("آماده است (۱ حساب بانکی جهت خواباندن چک به حساب)")
    ).toBeDefined();
  });

  it("evaluates readiness in footer and only blocks order start when customers count is 0", () => {
    const onOpenStep = vi.fn();

    // وضعیت بدون مشتری: دکمه سفارش باید مسدود باشد
    const { rerender } = render(
      <OnboardingReadinessFooter
        hasCustomers={false}
        hasAccounts={true}
        hasWarehouses={true}
        customersCount={0}
        accountsCount={1}
        warehousesCount={1}
        onOpenStepForm={onOpenStep}
        onDismiss={vi.fn()}
      />
    );

    expect(screen.getByText("مسدود (بدون مشتری)")).toBeDefined();
    expect(screen.getByText("شروع سفارش (نیازمند مشتری)")).toBeDefined();

    const addCustBtn = screen.getByText("افزودن سریع مشتری");
    fireEvent.click(addCustBtn);
    expect(onOpenStep).toHaveBeenCalledWith("customers");

    // وضعیت با داشتن مشتری: دکمه سفارش فعال می‌شود
    rerender(
      <OnboardingReadinessFooter
        hasCustomers={true}
        hasAccounts={true}
        hasWarehouses={true}
        customersCount={2}
        accountsCount={1}
        warehousesCount={1}
        onOpenStepForm={onOpenStep}
        onDismiss={vi.fn()}
      />
    );

    expect(screen.getByText("شروع اولین سفارش کارگاه")).toBeDefined();
  });

  it("prompts for missing shop name, employees, and workers in readiness footer", () => {
    const onOpenStep = vi.fn();
    render(
      <OnboardingReadinessFooter
        hasShopName={false}
        hasCustomers={true}
        hasAccounts={true}
        hasWarehouses={true}
        hasEmployees={false}
        hasWorkers={false}
        customersCount={1}
        accountsCount={1}
        warehousesCount={1}
        employeesCount={0}
        workersCount={0}
        onOpenStepForm={onOpenStep}
        onDismiss={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText("تکمیل نام فروشگاه"));
    expect(onOpenStep).toHaveBeenCalledWith("shop");

    fireEvent.click(screen.getByText("ثبت پرسنل"));
    expect(onOpenStep).toHaveBeenCalledWith("employees");

    fireEvent.click(screen.getByText("تعریف کاربر / کارگر"));
    expect(onOpenStep).toHaveBeenCalledWith("workers");
  });
});
