"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch, getWorkshopReportOrder } from "@/lib/api";
import { faDate, money, qty } from "@/lib/format";
import { ErrorState, LoadingState } from "@/components/states";
import { SummaryCard } from "./shared";

type Order = {
  id: string;
  code: string;
  project: string | null;
  customer: string | null;
  type: string | null;
  partner: string | null;
  receipt: string;
  received: string;
  quantity: number;
  pieces: number;
  rowPrintCount: number;
  workSessionCount: number;
  activeWorkSessions: number;
  labelCount: number;
  labelIssueCount: number;
  labelReprintCount: number;
  labelPieceCount: number;
  lastLabelAt: string | null;
  estimate: number;
  minutes: number | null;
  installations: string[];
  balance: number | null;
};
type Report = {
  orders: Order[];
  unmatched: { id: string; code: string }[];
  leads: {
    id: string;
    title: string;
    contactName: string;
    stage: string;
    nextFollowUp: string | null;
    assignedUser: { fullName: string } | null;
    _count: { activities: number };
  }[];
};
const labels: Record<string, string> = {
  COMPLETED: "تکمیل",
  SCHEDULED: "زمان‌بندی‌شده",
  PARTIALLY_DELIVERED: "تحویل جزئی",
  INSTALLING: "در حال نصب",
  IN_TRANSIT: "در مسیر",
  LOADED: "بارگیری‌شده",
  CANCELLED: "لغوشده",
  LEAD: "سرنخ",
  MEASUREMENT: "اندازه‌گیری",
  DESIGN_3D: "طراحی",
  QUOTATION: "پیشنهاد قیمت",
  NEGOTIATION: "مذاکره",
  WON: "موفق",
  LOST: "ناموفق",
};
const labelReason: Record<string, string> = {
  INITIAL: "نخستین صدور",
  DAMAGED_LABEL: "برچسب آسیب‌دیده",
  REWORK: "دوباره‌کاری",
  REPLACEMENT: "جایگزین",
};

function faDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("fa-IR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** جزئیات مدیریتی: جلسه‌های پایدار اپراتور و تاریخچهٔ برچسب هر نسخهٔ قطعه. */
function OrderDrilldown({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["rep", "workshop-order", orderId],
    queryFn: () => getWorkshopReportOrder(orderId),
    enabled: open,
  });
  return (
    <div className="mt-2 border-t pt-2">
      <button
        type="button"
        className="text-sm font-semibold underline"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "بستن جزئیات" : "جزئیات جلسات کار و برچسب‌ها"}
      </button>
      {open && (
        <div className="mt-3 space-y-3 text-sm">
          {q.isError && <ErrorState onRetry={() => q.refetch()} />}
          {!q.data && !q.isError && <LoadingState />}
          {q.data && (
            <>
              <div className="grid gap-2 sm:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground">دقیقهٔ کار ثبت‌شده</dt>
                  <dd>{qty(q.data.totals.workMinutes)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">جلسه‌های کار</dt>
                  <dd>
                    {qty(q.data.totals.workSessionCount)} · فعال:{" "}
                    {qty(q.data.totals.activeWorkSessions)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">برچسب صادرشده</dt>
                  <dd>{qty(q.data.totals.labelIssueCount)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">چاپ مجدد</dt>
                  <dd>{qty(q.data.totals.labelReprintCount)}</dd>
                </div>
              </div>

              <div>
                <h4 className="mb-1 font-semibold">جلسه‌های کار اپراتور</h4>
                {!q.data.sessions.length && (
                  <p className="text-muted-foreground">جلسه‌ای ثبت نشده است.</p>
                )}
                <ul className="space-y-1">
                  {q.data.sessions.map((row) => (
                    <li key={row.id} className="rounded border p-2">
                      {row.operatorName} · {row.stationCode} · شروع{" "}
                      {faDateTime(row.startedAt)} · پایان{" "}
                      {faDateTime(row.endedAt)} ·{" "}
                      {row.status === "ACTIVE"
                        ? "فعال"
                        : `${qty(row.durationMinutes || 0)} دقیقه`}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="mb-1 font-semibold">
                  تاریخچهٔ برچسب نسخه‌های فیزیکی
                </h4>
                {!q.data.labels.length && (
                  <p className="text-muted-foreground">برچسبی ثبت نشده است.</p>
                )}
                <ul className="max-h-64 space-y-1 overflow-auto">
                  {q.data.labels.map((row, index) => (
                    <li
                      key={`${row.partId}-${row.pieceIndex}-${row.barcode}-${index}`}
                      className="rounded border p-2"
                    >
                      {row.part.partName} ·{" "}
                      {row.pieceIndex >= 1
                        ? `نسخهٔ ${qty(row.pieceIndex)}`
                        : "نسخهٔ نامشخص (قدیمی)"}{" "}
                      ·{" "}
                      {row.action === "ISSUE" ? "صدور" : "چاپ مجدد"} ·{" "}
                      {labelReason[row.reason] ?? row.reason} ·{" "}
                      {row.printedBy} · {faDateTime(row.printedAt)}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function WorkshopReport({
  dates,
}: {
  dates: { startDate: string; endDate: string };
}) {
  const [filter, setFilter] = useState("");
  const q = useQuery({
    queryKey: ["rep", "workshop", dates],
    queryFn: () =>
      apiFetch<Report>(
        "/wood-industry/management-report?" + new URLSearchParams(dates),
      ),
  });
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  if (!q.data) return <LoadingState />;
  const { orders, leads, unmatched } = q.data;
  const rows = orders.filter((o) => !filter || o.type === filter);
  return (
    <section className="space-y-4">
      <h2 className="font-semibold">تولید بر اساس تاریخ رسید انبار</h2>
      <label>
        نوع مشتری سفارش{" "}
        <select
          className="rounded border p-1"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">همه</option>
          <option>B2B</option>
          <option>B2C</option>
        </select>
      </label>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
        <SummaryCard label="سفارش‌های دارای رسید" value={qty(rows.length)} />
        <SummaryCard
          label="مقدار محصول رسیدشده"
          value={qty(rows.reduce((s, o) => s + o.quantity, 0))}
        />
        <SummaryCard
          label="سفارش بدون زمان واقعی ثبت‌شده"
          value={qty(rows.filter((o) => o.minutes === null).length)}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        وضعیت نصب و ماندهٔ قرارداد مربوط به زمان مشاهده است. برای دیدن سند و
        کارکرد، سفارش را باز کنید.
      </p>
      {!rows.length && <p>در این بازه رسیدی برای این انتخاب ثبت نشده است.</p>}
      {rows.map((o) => (
        <details key={o.receipt} className="rounded border p-3">
          <summary className="cursor-pointer">
            {o.code} · {o.project || o.customer} · {faDate(o.received)} ·{" "}
            {qty(o.quantity)} محصول
          </summary>
          <dl className="my-3 grid gap-2 text-sm sm:grid-cols-2">
            {[
              ["مشتری", o.customer],
              ["همکار معرف", o.partner],
              ["شماره سند انبار", o.receipt],
              ["تعداد قطعات", qty(o.pieces)],
              ["شمارنده چاپ ردیف‌های برش", qty(o.rowPrintCount)],
              ["تخمین تولید (دقیقه)", qty(o.estimate)],
              [
                "زمان واقعی (دقیقه)",
                o.minutes === null ? null : qty(o.minutes),
              ],
              [
                "وضعیت حواله‌های نصب",
                o.installations.map((x) => labels[x] ?? x).join("، "),
              ],
              [
                "مانده فعلی قرارداد",
                o.balance === null ? null : money(o.balance),
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd>{value || "ثبت نشده"}</dd>
              </div>
            ))}
          </dl>
          <Link
            className="underline"
            href={"/admin/wood-industry?order=" + o.id}
          >
            باز کردن سفارش کارگاه
          </Link>
        </details>
      ))}
      {unmatched.length > 0 && (
        <aside className="rounded border p-3">
          رویداد بسته‌بندی بدون رسید قابل تطبیق در بازه:{" "}
          {unmatched.map((o) => (
            <Link
              className="mx-1 underline"
              key={o.id}
              href={"/admin/wood-industry?order=" + o.id}
            >
              {o.code}
            </Link>
          ))}
        </aside>
      )}
      <h2 className="font-semibold">
        فرصت‌های CRM ایجادشده در بازه · {qty(leads.length)}
      </h2>
      {leads.map((l) => (
        <div className="rounded border p-3 text-sm" key={l.id}>
          <strong>
            {l.title} · {l.contactName}
          </strong>
          <p>
            {labels[l.stage] ?? l.stage} · مسئول:{" "}
            {l.assignedUser?.fullName || "تعیین نشده"} · پیگیری بعدی:{" "}
            {l.nextFollowUp ? faDate(l.nextFollowUp) : "ثبت نشده"} · فعالیت
            ثبت‌شده: {qty(l._count.activities)}
          </p>
        </div>
      ))}
      <Link className="underline" href="/admin/crm">
        مدیریت فرصت‌ها و پیگیری‌ها
      </Link>
    </section>
  );
}
