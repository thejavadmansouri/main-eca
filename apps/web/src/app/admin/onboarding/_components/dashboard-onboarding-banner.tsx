"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getShopSettings,
  searchCustomersPaged,
  getTreasuryAccounts,
  getWarehouses,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { hasPermission } from "@/lib/permissions";

const labels = {
  loading: "در حال بررسی",
  error: "خطا",
  missing: "ثبت نشده",
  present: "ثبت شده",
} as const;

function checkState(query: { isError: boolean; isPending: boolean }, hasRecord: boolean) {
  if (query.isPending) return "loading";
  if (query.isError) return "error";
  return hasRecord ? "present" : "missing";
}

export function DashboardOnboardingBanner() {
  const canViewTreasury = useAuthStore(
    (s) =>
      s.hasRole("ADMIN") ||
      (s.user ? hasPermission(s.user, "treasury:view") : s.hasRole("MANAGER")),
  );
  const shop = useQuery({
    queryKey: ["shop-settings"],
    queryFn: getShopSettings,
  });
  const customers = useQuery({
    queryKey: ["customers", "onboarding-banner"],
    queryFn: () => searchCustomersPaged({ pageSize: 1 }),
  });
  const accounts = useQuery({
    queryKey: ["treasury-accounts"],
    queryFn: getTreasuryAccounts,
    enabled: canViewTreasury,
  });
  const warehouses = useQuery({
    queryKey: ["warehouses"],
    queryFn: getWarehouses,
  });

  const checks = [
    {
      id: "shop",
      title: "مشخصات فروشگاه",
      action: "تکمیل نام",
      state: checkState(shop, !!shop.data?.name?.trim()),
      query: shop,
    },
    {
      id: "customers",
      title: "مشتری",
      action: "ثبت مشتری",
      state: checkState(customers, !!customers.data?.data?.length),
      query: customers,
    },
    {
      id: "accounts",
      title: "حساب فعال",
      action: "تعریف حساب",
      state: checkState(
        accounts,
        accounts.data?.some((account) => account.isActive !== false) ?? false,
      ),
      query: accounts,
    },
    {
      id: "warehouses",
      title: "انبار فعال",
      action: "تعریف انبار",
      state: checkState(
        warehouses,
        warehouses.data?.some((warehouse) => warehouse.isActive !== false) ?? false,
      ),
      query: warehouses,
    },
  ];

  const visibleChecks = canViewTreasury
    ? checks
    : checks.filter((c) => c.id !== "accounts");
  const allReady = visibleChecks.every((c) => c.state === "present");
  if (allReady) return null;

  return (
    <section
      dir="rtl"
      aria-labelledby="dashboard-onboarding-title"
      className="rounded-2xl border border-border bg-card p-3.5 shadow-xs sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="dashboard-onboarding-title" className="text-sm font-bold">
          راه‌اندازی اولیه کارگاه و فروشگاه
        </h2>
        <Button asChild size="sm" variant="outline" className="h-8 text-xs font-bold gap-1.5">
          <Link href="/admin/onboarding">
            تکمیل راه‌اندازی <ArrowLeft aria-hidden="true" className="size-3.5" />
          </Link>
        </Button>
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {checks.map(({ id, title, action, state, query }) => (
          <li
            key={id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 px-3 py-2"
          >
            <span className="text-xs font-semibold">{title}</span>
            <div className="flex items-center gap-1.5">
              <Badge
                variant={
                  state === "error"
                    ? "destructive"
                    : state === "present"
                      ? "secondary"
                      : "outline"
                }
                className="text-[10px]"
              >
                {labels[state]}
              </Badge>
              {state === "missing" && (
                <Button asChild size="sm" variant="ghost" className="h-6 px-1.5 text-[11px] text-primary">
                  <Link href={`/admin/onboarding#onboarding-step-${id}`}>{action}</Link>
                </Button>
              )}
              {state === "error" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1.5 text-[11px]"
                  disabled={query.isFetching}
                  onClick={() => void query.refetch()}
                >
                  تلاش دوباره
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
