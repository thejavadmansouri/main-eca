"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { searchCustomersPaged, getTreasuryAccounts, getWarehouses } from "@/lib/api";

const labels = {
  loading: "در حال بررسی",
  error: "بررسی ناموفق",
  missing: "هنوز ثبت نشده",
  present: "ثبت شده",
} as const;

function checkState(query: { isError: boolean; isPending: boolean }, hasRecord: boolean) {
  if (query.isPending) return "loading";
  if (query.isError) return "error";
  return hasRecord ? "present" : "missing";
}

export function DashboardOnboardingBanner() {
  const customers = useQuery({
    queryKey: ["customers", "onboarding-banner"],
    queryFn: () => searchCustomersPaged({ pageSize: 1 }),
  });
  const accounts = useQuery({
    queryKey: ["treasury-accounts"],
    queryFn: getTreasuryAccounts,
  });
  const warehouses = useQuery({
    queryKey: ["warehouses"],
    queryFn: getWarehouses,
  });
  const checks = [
    { id: "customers", title: "مشتری", action: "ثبت مشتری", state: checkState(customers, !!customers.data?.data?.length), query: customers },
    { id: "accounts", title: "حساب دریافت فعال", action: "تعریف حساب", state: checkState(accounts, accounts.data?.some((account) => account.isActive !== false) ?? false), query: accounts },
    { id: "warehouses", title: "انبار فعال", action: "تعریف انبار", state: checkState(warehouses, warehouses.data?.some((warehouse) => warehouse.isActive !== false) ?? false), query: warehouses },
  ];

  return (
    <section dir="rtl" aria-labelledby="dashboard-onboarding-title" className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="dashboard-onboarding-title" className="text-sm font-bold sm:text-base">اطلاعات پایهٔ کاردو</h2>
          <p className="mt-1 text-xs text-muted-foreground">این سه مورد فقط برای بررسی اطلاعات اولیه‌اند، نه آمادگی کامل کارگاه.</p>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href="/admin/onboarding">
            راه‌اندازی اولیه <ArrowLeft aria-hidden="true" className="size-3.5" />
          </Link>
        </Button>
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-3">
        {checks.map(({ id, title, action, state, query }) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2">
            <span className="text-xs font-medium">{title}</span>
            <Badge variant={state === "error" ? "destructive" : state === "present" ? "secondary" : "outline"}>
              {labels[state]}
            </Badge>
            {state === "missing" && (
              <Button asChild size="sm" variant="ghost">
                <Link href={`/admin/onboarding#onboarding-step-${id}`}>{action}</Link>
              </Button>
            )}
            {state === "error" && (
              <Button type="button" size="sm" variant="ghost" disabled={query.isFetching} onClick={() => void query.refetch()}>
                {query.isFetching ? "در حال بررسی" : "تلاش دوباره"}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
