import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getVoucherReconciliation } from "@/lib/api";
import { faDateTime, toFa } from "@/lib/format";
import { currencyConfig, unitLabel } from "@/lib/currency";
import { Button } from "@/components/ui/button";

type TreasuryAccountReconRow = {
  id: string;
  name: string;
  type: string;
  fromVouchers: number;
  fromOperations: number;
  difference: number;
};

type ReconciliationData = Awaited<ReturnType<typeof getVoucherReconciliation>> & {
  treasuryAccounts?: TreasuryAccountReconRow[];
};

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  BANK: "حساب بانکی",
  CASH_DESK: "صندوق نقدی",
  PETTY_CASH: "تنخواه‌گردان",
};

export function ReconciliationView({ openLedger }: { openLedger: (account: string) => void }) {
  const report = useQuery({ queryKey: ["voucher-reconciliation"], queryFn: getVoucherReconciliation });
  const data = report.data as ReconciliationData | undefined;
  const unit = unitLabel(currencyConfig().stored);
  const customerDifferences = data?.customers.filter(row => Math.abs(row.difference) > 0.5) ?? [];
  const treasuryAccounts = data?.treasuryAccounts ?? [];
  const treasuryDifferences = treasuryAccounts.filter(row => Math.abs(row.difference) > 0.5);

  return <section className="space-y-4 rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold">تطبیق دفاتر مالی با عملیات ثبت‌شده</h2>
      <Button variant="outline" disabled={report.isFetching} onClick={() => report.refetch()}>
        {report.isFetching ? "در حال بررسی…" : "بررسی دوباره"}
      </Button>
    </div>
    {report.isError && <p role="alert">دریافت گزارش مغایرت ناموفق بود.</p>}
    {data && <>
      <p role="status">{data.ok ? "کنترل‌های گزارش بدون مغایرت هستند." : "مغایرت ثبت شده است."} · {faDateTime(data.generatedAt)}</p>
      <p>تعداد اسناد مالی {toFa(data.journal.vouchers)} · اسناد نامتوازن {toFa(data.journal.unbalanced)}</p>
      <div className="overflow-x-auto"><table className="w-full text-start text-sm [&_th]:p-2 [&_td]:p-2">
        <caption>ماندهٔ حساب‌های قابل تطبیق ({unit})</caption>
        <thead><tr>{["حساب", "ماندهٔ دفتر", "ماندهٔ عملیات", "اختلاف"].map(title => <th key={title}>{title}</th>)}</tr></thead>
        <tbody>{data.accounts.filter(row => row.fromOperations !== null).map(row => <tr key={row.account} className="border-t text-center">
          <td><button className="text-primary underline" onClick={() => openLedger(row.account)}>{row.label}</button></td>
          {[row.fromVouchers, row.fromOperations, row.difference].map((n, i) => <td key={i}><bdi>{n?.toLocaleString("fa-IR")}</bdi></td>)}
        </tr>)}</tbody>
      </table></div>

      <h3 className="font-semibold">تطبیق موجودی حساب‌های خزانه ({unit})</h3>
      {treasuryAccounts.length ? (
        <div className="overflow-x-auto">
          {treasuryDifferences.length > 0 && (
            <p className="mb-2 text-xs font-semibold text-destructive">
              {toFa(treasuryDifferences.length)} حساب خزانه دارای مغایرت با اسناد مالی است.
            </p>
          )}
          <table className="w-full text-start text-sm [&_th]:p-2 [&_td]:p-2">
            <thead>
              <tr>
                {["حساب خزانه", "نوع", "ماندهٔ سند", "موجودی خزانه", "اختلاف"].map((title) => (
                  <th key={title}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {treasuryAccounts.map((row) => {
                const hasDiff = Math.abs(row.difference) > 0.5;
                return (
                  <tr
                    key={row.id}
                    className={`border-t text-center ${hasDiff ? "bg-destructive/10 text-destructive font-semibold" : ""}`}
                  >
                    <td>
                      <button
                        className="text-primary underline"
                        onClick={() => openLedger(row.type === "BANK" ? "BANK" : "CASH")}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td>{ACCOUNT_TYPE_LABELS[row.type] ?? row.type}</td>
                    <td><bdi>{row.fromVouchers.toLocaleString("fa-IR")}</bdi></td>
                    <td><bdi>{row.fromOperations.toLocaleString("fa-IR")}</bdi></td>
                    <td><bdi>{row.difference.toLocaleString("fa-IR")}</bdi></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">حساب خزانه‌ای برای تطبیق ثبت نشده است.</p>
      )}

      <h3 className="font-semibold">مغایرت ماندهٔ مشتریان</h3>
      {customerDifferences.length ? <ul>{customerDifferences.map(row => <li key={row.customerId}>
        <Link className="text-primary underline" href={`/admin/customers/${encodeURIComponent(row.customerId)}`}>پروندهٔ مشتری <bdi>{row.customerId}</bdi></Link>
        {" · اختلاف "}{row.difference.toLocaleString("fa-IR")} {unit}
      </li>)}</ul> : <p>برای مشتریان مغایرت مانده ثبت نشده است.</p>}
      <h3 className="font-semibold">کنترل تعداد اسناد به تفکیک عملیات</h3>
      <ul className="divide-y">{data.coverage.map(row => <li key={row.sourceType} className="py-1">
        {row.label} · {toFa(row.documents)} عملیات · {toFa(row.vouchers)} سند مالی · {row.ok ? "تعداد برابر" : "مغایرت تعداد"}
      </li>)}</ul>
    </>}
  </section>;
}
