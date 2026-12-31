import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  getCustomerFullStatement,
  getCustomerClubProfile,
  getCustomerCheques,
  getCrmTickets,
  getInstallationOrders,
  getAfterSalesFollowUps,
  getCrmLead,
} from "@/lib/api";
import { Lead, money, phoneKey, stages } from "./metrics";

function Customer({ id }: { id: string }) {
  const stats = useQuery({
    queryKey: ["sales-statement", id],
    queryFn: () => getCustomerFullStatement(id),
    retry: false,
  });
  const club = useQuery({
    queryKey: ["sales-club", id],
    queryFn: () => getCustomerClubProfile(id),
    retry: false,
  });
  const cheques = useQuery({
    queryKey: ["sales-cheques", id],
    queryFn: () => getCustomerCheques(id),
    retry: false,
  });
  const tickets = useQuery({
    queryKey: ["sales-tickets", id],
    queryFn: () => getCrmTickets({ customerId: id }),
  });
  const installs = useQuery({
    queryKey: ["sales-install", id],
    queryFn: () => getInstallationOrders(id),
    retry: false,
  });
  const service = useQuery({
    queryKey: ["sales-service", id],
    queryFn: () =>
      getAfterSalesFollowUps({ customerId: id, includeCompleted: true }),
    retry: false,
  });
  const totals = stats.data?.totals;
  return (
    <section>
      <a
        className="font-bold text-primary underline"
        href={"/admin/customers/" + encodeURIComponent(id)}
      >
        مشاهده حساب و فاکتورهای مشتری
      </a>
      {totals && (
        <p>
          خرید خالص {money(totals.purchasedNet)} ریال · مانده{" "}
          {money(totals.closingBalance)} ریال · {stats.data?.purchases.length}{" "}
          فاکتور
        </p>
      )}
      {stats.data && (
        <details>
          <summary>فاکتورها و سابقه خرید</summary>
          {stats.data.purchases.map((p) => (
            <p key={p.id}>
              فاکتور {p.number} ·{" "}
              {new Date(p.createdAt).toLocaleDateString("fa-IR")} ·{" "}
              {money(p.netTotal)} ریال · {p.status}
            </p>
          ))}
        </details>
      )}
      {club.data && (
        <p>
          امتیاز باشگاه {money(club.data.loyaltyPoints)} · کیف پول{" "}
          {money(club.data.walletBalanceRials)} ریال
        </p>
      )}
      {cheques.data?.map((c) => (
        <p key={c.id}>
          چک {c.number} · {money(c.amount)} ریال · {c.status}
        </p>
      ))}
      {tickets.data?.map((t) => (
        <p key={t.id}>
          تیکت {t.ticketNumber} · {t.subject} · {t.status}{" "}
          {t.warrantyCovered ? "· گارانتی" : ""}
        </p>
      ))}
      {installs.data
        ?.filter((i) => i.customerId === id)
        .map((i) => (
          <p key={i.id}>
            نصب {i.orderNumber} · {i.status} ·{" "}
            {new Date(i.scheduledDate).toLocaleDateString("fa-IR")}
          </p>
        ))}
      {service.data
        ?.filter((s) => s.customerId === id)
        .map((s) => (
          <p key={s.id}>
            خدمات {s.type} · {s.status}
          </p>
        ))}
      {[stats, club, cheques, tickets, installs, service].some(
        (q) => q.isError,
      ) && (
        <p role="alert">
          دریافت بخشی از سوابق ممکن نشد. دسترسی و اتصال را بررسی کنید.
        </p>
      )}
    </section>
  );
}

export function Profile({ lead, leads }: { lead: Lead; leads: Lead[] }) {
  const detail = useQuery({
    queryKey: ["crm-lead-detail", lead.id],
    queryFn: () => getCrmLead(lead.id),
  });
  const [draft, setDraft] = useState(
    "سلام " +
      lead.contactName +
      "، برای پیگیری " +
      lead.title +
      " چه زمانی برای تماس مناسب است؟",
  );
  const tel = phoneKey(lead.contactPhone);
  const safe = /^\d{7,15}$/.test(tel);
  const message = encodeURIComponent(draft);
  return (
    <>
      <section>
        <h2>
          {lead.contactName} · <bdi>{lead.contactPhone}</bdi>
        </h2>
        {lead.customerId ? (
          <Customer id={lead.customerId} />
        ) : (
          <p>هنوز به حساب مشتری متصل نشده است.</p>
        )}
        {leads
          .filter((l) => lead.customerId && l.customerId === lead.customerId)
          .map((l) => (
            <p key={l.id}>
              {l.title} · {stages[l.stage]} · {money(l.estimatedValue)} ریال
            </p>
          ))}
        {Object.entries(lead.salesFields ?? {}).map(([key, v]) => (
          <p key={key}>
            {key} · {v}
          </p>
        ))}
        {lead.salesContacts.map((c) => (
          <p key={c.id}>
            {c.company} · {c.name} · {c.position} ·{" "}
            <a href={"tel:" + c.phone}>{c.phone}</a>{" "}
            {c.email && (
              <a href={"mailto:" + c.email + "?body=" + message}>{c.email}</a>
            )}
          </p>
        ))}
      </section>
      <section>
        <h2>پیش‌نویس پیام</h2>
        <textarea
          aria-label="متن پیام"
          className="w-full rounded-lg border bg-background p-3"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        {safe && (
          <div className="flex flex-wrap gap-5 text-primary underline">
            <a href={"tel:" + tel}>تماس</a>
            <a href={"sms:" + tel + "?body=" + message}>باز کردن پیامک</a>
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://wa.me/" +
                tel.replace(/^09/, "989") +
                "?text=" +
                message
              }
            >
              باز کردن واتساپ
            </a>
            <a href={"mailto:?body=" + message}>ایمیل</a>
          </div>
        )}
        <small>
          ارسال در برنامه مقصد انجام می‌شود. نتیجه را در تاریخچه ثبت کنید.
        </small>
      </section>
      <section>
        <h2>قرارها و تاریخچه فرصت</h2>
        {detail.isError && <p>تاریخچه دریافت نشد.</p>}
        {detail.data?.appointments?.map((a) => (
          <p key={a.id}>
            {new Date(a.startTime).toLocaleString("fa-IR")} · {a.title} ·{" "}
            {a.status}
          </p>
        ))}
        {detail.data?.activities?.map((a) => (
          <p key={a.id}>
            {new Date(a.createdAt).toLocaleString("fa-IR")} · {a.operatorName} ·{" "}
            {a.title} {a.description !== a.title && a.description}
          </p>
        ))}
      </section>
    </>
  );
}
