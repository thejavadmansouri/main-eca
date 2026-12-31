import { Overview, stages, openDeal, money, kpis } from "./metrics";
export function Reports({
  data,
  period,
  rep,
}: {
  data: Overview;
  period: string;
  rep: (id: string) => string;
}) {
  const { leads, goals, admin } = data;
  const total = kpis(leads, period);
  const byOwner = Array.from(
    new Set([
      ...goals.map((g) => g.ownerId),
      ...leads.map((l) => l.assignedUserId || ""),
    ]),
  )
    .filter((id) => admin || id === data.userId)
    .map((id) => {
      const goal = goals.find((g) => g.ownerId === id);
      const row = kpis(
        leads.filter((l) => (l.assignedUserId || "") === id),
        period,
      );
      return { id, goal, ...row };
    })
    .sort((a, b) => b.amount - a.amount);
  const first = leads.filter((l) => l.activities.length);
  const response = first.reduce(
    (n, l) =>
      n + Date.parse(l.activities[0].createdAt) - Date.parse(l.createdAt),
    0,
  );
  const reasons = total.lost.map((l) => l.lostReason || "ثبت نشده");
  return (
    <>
      <section>
        <h2>عملکرد ماه · ریال</h2>
        <p>
          ارزش تخمینی معاملات بر اساس آخرین ورود به برد یا باخت و مسئول فعلی
          محاسبه می‌شود. تماس‌ها مربوط به پرونده‌های هر مسئول هستند. پورسانت فقط
          برآورد است.
        </p>
        <p>
          متوسط زمان تا برد{" "}
          {total.days === null ? "—" : money(total.days) + " روز"} · معاملات
          بسته بدون تاریخ معتبر{" "}
          {leads.filter((l) => !openDeal(l) && !l.stageSince).length}
        </p>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                {[
                  "مسئول",
                  "تیم",
                  "ارزش برد",
                  "هدف",
                  "تحقق",
                  "قرارداد / هدف",
                  "تماس / هدف",
                  "پورسانت",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {byOwner.map((r) => (
                <tr key={r.id}>
                  <td>{r.id ? rep(r.id) : "بدون مسئول"}</td>
                  <td>{r.goal?.team || "—"}</td>
                  <td>{money(r.amount)}</td>
                  <td>{r.goal ? money(r.goal.amount) : "—"}</td>
                  <td>
                    {r.goal
                      ? money((r.amount * 100) / r.goal.amount) + "٪"
                      : "—"}
                  </td>
                  <td>
                    {r.won} / {r.goal?.deals ?? "—"}
                  </td>
                  <td>
                    {r.calls} / {r.goal?.calls ?? "—"}
                  </td>
                  <td>
                    {r.goal ? money((r.amount * r.goal.commission) / 100) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {Array.from(new Set(goals.map((g) => g.team))).map((team) => {
          const rows = byOwner.filter((r) => r.goal?.team === team);
          return (
            <p key={team}>
              {team} · {money(rows.reduce((n, r) => n + r.amount, 0))} از{" "}
              {money(rows.reduce((n, r) => n + (r.goal?.amount ?? 0), 0))} ریال
            </p>
          );
        })}
        <h2>دلایل باخت ماه</h2>
        {!reasons.length && <p>باخت ثبت نشده است.</p>}
        {Array.from(new Set(reasons)).map((reason) => (
          <p key={reason}>
            {reason} · {reasons.filter((r) => r === reason).length}
          </p>
        ))}
      </section>
      <section>
        <h2>مسیر تبدیل از زمان ثبت تاریخچه مراحل</h2>
        <p>
          میانگین زمان تا اولین تماس، جلسه یا بازدید در کل سوابق ·{" "}
          {first.length
            ? money(response / first.length / 60000) + " دقیقه"
            : "—"}
        </p>
        {Object.entries(stages).map(([key, label]) => {
          const seen = leads.filter((l) =>
            l.salesHistory.some((h) => h.stage === key),
          );
          const spans = seen.flatMap((l) =>
            l.salesHistory.flatMap((h, i, all) =>
              h.stage === key && all[i + 1]
                ? [Date.parse(all[i + 1].enteredAt) - Date.parse(h.enteredAt)]
                : [],
            ),
          );
          return (
            <article key={key}>
              <strong>{label}</strong> · {seen.length} فرصت ·{" "}
              {seen.filter((l) => l.stage === "WON").length} برد · میانگین توقف
              تکمیل‌شده{" "}
              {spans.length
                ? money(
                    spans.reduce((a, b) => a + b, 0) / spans.length / 3600000,
                  ) + " ساعت"
                : "—"}
            </article>
          );
        })}
        <h2>منابع جذب · تمام دوره‌ها</h2>
        {Array.from(new Set(leads.map((l) => l.source))).map((source) => {
          const rows = leads.filter((l) => l.source === source);
          return (
            <p key={source ?? "-"}>
              {source || "نامعلوم"} ·{" "}
              {rows.filter((l) => l.stage === "WON").length} برد از{" "}
              {rows.length} فرصت
            </p>
          );
        })}
      </section>
    </>
  );
}
