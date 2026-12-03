"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Sparkles, ArrowLeft, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toFa } from "@/lib/format";
import {
  searchCustomersPaged,
  getTreasuryAccounts,
  getWarehouses,
} from "@/lib/api";

export function DashboardOnboardingBanner() {
  const customersQ = useQuery({
    queryKey: ["customers", "onboarding-banner"],
    queryFn: () => searchCustomersPaged({ pageSize: 1 }),
  });

  const accountsQ = useQuery({
    queryKey: ["treasury-accounts", "onboarding-banner"],
    queryFn: getTreasuryAccounts,
  });

  const warehousesQ = useQuery({
    queryKey: ["warehouses", "onboarding-banner"],
    queryFn: getWarehouses,
  });

  const hasCustomers = (customersQ.data?.data?.length ?? 0) > 0;
  const hasAccounts = (accountsQ.data?.filter((a) => a.isActive !== false).length ?? 0) > 0;
  const hasWarehouses = (warehousesQ.data?.filter((w) => w.isActive !== false).length ?? 0) > 0;

  const completedCount = (hasCustomers ? 1 : 0) + (hasAccounts ? 1 : 0) + (hasWarehouses ? 1 : 0);
  const isAllReady = completedCount === 3;

  return (
    <div
      dir="rtl"
      className="rounded-2xl border border-primary/20 bg-linear-to-r from-primary/10 via-card to-background p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
    >
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-primary border border-primary/30">
          <Sparkles className="size-5" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-foreground">
              راه‌اندازی اولیه و بررسی آمادگی کارگاه کاردو
            </h3>
            <Badge
              variant="outline"
              className={
                isAllReady
                  ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10 text-[10px] font-bold"
                  : "border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] font-bold"
              }
            >
              {isAllReady ? "۳ از ۳ مرحله آماده" : `${toFa(completedCount)} از ۳ مرحله ضروری`}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isAllReady
              ? "مشتریان، حساب‌های دریافت و انبار کارگاه ثبت شده‌اند. برای مدیریت یا بررسی جزئیات کلیک کنید."
              : "برای ثبت اولین سفارش و دریافت وجه چه چیزهایی کم دارید؟ بررسی و ثبت سریع مشتری، حساب و انبار."}
          </p>
        </div>
      </div>

      <Button
        asChild
        size="sm"
        className="font-bold text-xs gap-1.5 self-end sm:self-auto h-9 px-4 cursor-pointer"
      >
        <Link href="/admin/onboarding">
          <span>ورود به صفحه راه‌اندازی</span>
          <ArrowLeft className="size-3.5" />
        </Link>
      </Button>
    </div>
  );
}
