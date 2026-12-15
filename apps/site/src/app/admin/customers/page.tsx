"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Users } from "lucide-react";

import { Input } from "@/components/ui/input";
import { listSiteCustomers } from "@/lib/api";
import { unitLabel } from "@/lib/currency";
import { faDate, toFa } from "@/lib/format";

export default function AdminSiteCustomersPage() {
  const [q, setQ] = React.useState("");

  const customersQuery = useQuery({
    queryKey: ["site-admin", "customers", q],
    queryFn: () => listSiteCustomers({ q: q.trim() || undefined }),
  });

  const items = customersQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="kardo-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-[#0C333A]">
            <Users className="size-5 text-[#B8643B]" aria-hidden />
            مشتریان ثبت‌نام‌شده در سایت ({toFa(customersQuery.data?.total ?? 0)})
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            فهرست خریداران و کاربرانی که با کد پیامکی در فروشگاه آنلاین وارد شده‌اند.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجوی نام یا موبایل…"
            className="h-9 rounded-xl pr-9 text-xs"
          />
        </div>
      </div>

      <div className="kardo-table-wrapper">
        <table className="w-full min-w-[600px] border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-right text-xs font-extrabold text-[#0C333A]">
              <th className="p-3.5">نام مشتری</th>
              <th className="p-3.5">شماره موبایل</th>
              <th className="p-3.5">تعداد سفارش</th>
              <th className="p-3.5">مجموع خرید</th>
              <th className="p-3.5">تاریخ عضویت</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-10 text-center text-xs text-muted-foreground">
                  هنوز مشتری‌ای یافت نشد.
                </td>
              </tr>
            ) : (
              items.map((c) => (
                <tr key={c.id} className="hover:bg-[#E3F2F3]/30">
                  <td className="p-3.5 font-bold">{c.name || "کاربر سایت"}</td>
                  <td className="p-3.5 font-mono text-xs" dir="ltr">
                    {c.phone}
                  </td>
                  <td className="p-3.5 tabular-nums">{toFa(c.orderCount)} سفارش</td>
                  <td className="p-3.5 font-bold tabular-nums">
                    {toFa(c.totalSpent.toLocaleString("en-US"))} {unitLabel()}
                  </td>
                  <td className="p-3.5 text-xs text-muted-foreground">
                    {faDate(c.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
