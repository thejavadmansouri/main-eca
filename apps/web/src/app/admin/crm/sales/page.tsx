"use client";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, getCrmAssignees, addLeadActivity } from "@/lib/api";
import {
  day,
  month,
  stages,
  Overview,
  advice,
  money,
  kpis,
  openDeal,
  phoneKey,
  sum,
} from "./metrics";
import { Profile } from "./profile";
import { Reports } from "./reports";
import { Coach } from "./coach";
import styles from "./sales.module.css";

const labels = [
  "وظایف",
  "پرونده مشتری",
  "کاریزها",
  "عملکرد",
  "اتوماسیون",
  "کمپین‌ها",
];
const actions: Record<string, string> = {
  TASK: "ایجاد وظیفه",
  NO_CALL: "پیگیری در صورت نبود تماس در این مرحله",
  ASSIGN: "تخصیص مستقیم",
  ROTATE: "توزیع نوبتی",
  BALANCE: "توزیع بر اساس کمترین فرصت باز",
};
const stagesList = Object.entries(stages).map(([key, name]) => (
  <option key={key} value={key}>
    {name}
  </option>
));
function Field({
  name,
  label,
  type = "text",
  initial = "",
  optional = false,
  max,
}: {
  name: string;
  label: string;
  type?: string;
  initial?: string | number;
  optional?: boolean;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={initial}
        required={!optional}
        min={
          type === "number"
            ? ["duration", "amount", "maxDays"].includes(name)
              ? 1
              : 0
            : undefined
        }
        max={max}
        step={name === "commission" ? 0.01 : undefined}
      />
    </label>
  );
}
export default function Sales() {
  const client = useQueryClient();
  const [period, setPeriod] = useState(() => month(Date.now()));
  const [tab, setTab] = useState(0);
  const [selected, select] = useState("");
  const [pipeline, choose] = useState("");
  const [stepId, stage] = useState("");
  const [search, filter] = useState("");
  const [scope, setScope] = useState("mine");
  const overview = useQuery({
    queryKey: ["sales-workspace", period],
    queryFn: () => apiFetch<Overview>("/crm/sales?period=" + period),
    refetchInterval: 60000,
  });
  const reps = useQuery({
    queryKey: ["crm-assignees"],
    queryFn: getCrmAssignees,
  });
  const write = useMutation({
    mutationFn: ({
      path,
      body,
    }: {
      path: string;
      body: Record<string, unknown>;
      form?: HTMLFormElement;
    }) =>
      path === "activity"
        ? addLeadActivity(String(body.id), {
            type: String(body.kind),
            description: String(body.description),
          })
        : apiFetch("/crm/sales/" + path, { method: "POST", body }),
    onSuccess: async (_, variables) => {
      variables.form?.reset();
      await Promise.all(
        [
          "sales-workspace",
          "crm-lead-detail",
          "crm-leads",
          "crm-analytics",
        ].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  const data = overview.data;
  if (!data)
    return (
      <div dir="rtl" className="p-8">
        {overview.isError ? (
          <button onClick={() => overview.refetch()}>
            دریافت اطلاعات ممکن نشد. تلاش دوباره
          </button>
        ) : (
          "در حال دریافت اطلاعات فروش…"
        )}
      </div>
    );
  const { admin, canEdit, leads, tasks, pipelines, userId } = data;
  const now = Date.now();
  const normalizedPhone = phoneKey(search);
  const matches = leads.filter(
    (l) =>
      (normalizedPhone.length >= 3 &&
        [l.contactPhone, ...l.salesContacts.map((c) => c.phone)].some((p) =>
          phoneKey(p).includes(normalizedPhone),
        )) ||
      [
        l.title,
        l.contactName,
        l.contactPhone,
        ...l.salesContacts.flatMap((c) => [c.company, c.name, c.phone]),
      ].some((s) => s.toLowerCase().includes(search.trim().toLowerCase())),
  );
  const lead = matches.find((l) => l.id === selected) ?? matches[0];
  const pipe = pipelines.find((p) => p.id === pipeline) ?? pipelines[0];
  const step = pipe?.steps.find((s) => s.id === stepId) ?? pipe?.steps[0];
  const stats = kpis(leads, period);
  const repsList = reps.data ?? [];
  const owners = repsList.map((r) => (
    <option key={r.id} value={r.id}>
      {r.fullName || r.username}
    </option>
  ));
  const rep = (id: string) =>
    repsList.find((r) => r.id === id)?.fullName || "بدون نام";
  const pending = tasks.filter((t) => !t.doneAt);
  const due = pending.filter(
    (t) => Date.parse(t.dueAt) - t.remindMinutes * 60000 <= now,
  );
  const focus =
    lead &&
    advice(
      lead,
      tasks,
      pipelines.flatMap((p) => p.steps).find((s) => s.id === lead.salesStepId),
      now,
    );
  function submit(path: string, extras: Record<string, unknown> = {}) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (write.isPending) return;
      const form = e.currentTarget;
      const body: Record<string, unknown> = { ...extras };
      for (const [key, value] of new FormData(form).entries()) {
        const field = form.elements.namedItem(key);
        body[key] =
          field instanceof HTMLInputElement && field.type === "number"
            ? Number(value)
            : key === "dueAt"
              ? new Date(String(value)).toISOString()
              : key === "phone"
                ? phoneKey(String(value))
                : value;
      }
      write.mutate({ path, body, form });
    };
  }
  const save = (
    <button disabled={write.isPending} type="submit">
      ذخیره
    </button>
  );
  const board = (
    <label>
      کاریز
      <select
        value={pipe?.id ?? ""}
        onChange={(e) => {
          choose(e.target.value);
          stage("");
        }}
      >
        {pipelines.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
  const picker = (
    <section className={styles.picker}>
      <label>
        جست‌وجوی مشتری، شرکت یا شماره
        <input
          type="search"
          value={search}
          onChange={(e) => {
            filter(e.target.value);
            select("");
          }}
        />
      </label>
      <label>
        فرصت فروش
        <select value={lead?.id ?? ""} onChange={(e) => select(e.target.value)}>
          {matches.map((l) => (
            <option key={l.id} value={l.id}>
              {l.contactName} · {l.title} · {stages[l.stage]}
            </option>
          ))}
        </select>
      </label>
      {!lead && <p>فرصتی پیدا نشد.</p>}
    </section>
  );
  function jump(id: string) {
    filter("");
    select(id);
    setTab(1);
  }
  const list = (
    scope === "done"
      ? tasks.filter((t) => t.doneAt).reverse()
      : scope === "due"
        ? due
        : pending
  ).filter((t) => scope !== "mine" || t.ownerId === userId);
  return (
    <main className={styles.sales} dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <a href="/admin/crm" className="text-primary">
            بازگشت به فرصت‌های فروش ←
          </a>
          <h1 className="mt-2 text-2xl font-bold">میز فروش</h1>
        </div>
        <label>
          ماه گزارش · میلادی به وقت تهران
          <input
            type="month"
            value={period}
            onChange={(e) => {
              if (e.target.value) setPeriod(e.target.value);
            }}
          />
        </label>
      </header>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          ["وظایف موعد رسیده", money(due.length)],
          ["ارزش برد ماه · ریال", money(stats.amount)],
          ["پیش‌بینی باز ماه · ریال", money(stats.forecast)],
          ["نرخ برد ماه", stats.rate === null ? "—" : money(stats.rate) + "٪"],
        ].map(([k, v]) => (
          <div key={k}>
            <span className="text-muted-foreground">{k}</span>
            <strong className="mt-1 block text-xl">{v}</strong>
          </div>
        ))}
      </section>
      <nav className="flex flex-wrap gap-2">
        {labels.map(
          (label, i) =>
            (i < 4 || admin) && (
              <button
                key={i}
                aria-pressed={tab === i}
                onClick={() => {
                  setTab(i);
                  write.reset();
                }}
              >
                {label}
              </button>
            ),
        )}
      </nav>
      {overview.isError && (
        <p role="alert">
          تازه‌سازی انجام نشد. داده‌های قبلی نمایش داده می‌شود.
        </p>
      )}
      {write.isError ? (
        <p role="alert" className="text-destructive">
          {write.error.message}
        </p>
      ) : write.isSuccess ? (
        <p role="status">ذخیره شد.</p>
      ) : null}
      {tab === 0 && (
        <>
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2>برنامه پیگیری</h2>
              <select
                aria-label="فیلتر وظایف"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
              >
                <option value="mine">وظایف باز من</option>
                <option value="due">موعد یادآوری</option>
                <option value="all">همه بازها</option>
                <option value="done">انجام شده</option>
              </select>
            </div>
            {!list.length && <p>در این فهرست وظیفه‌ای ندارید.</p>}
            {list.map((t) => (
              <article key={t.id}>
                <button onClick={() => jump(t.leadId)}>
                  {leads.find((l) => l.id === t.leadId)?.title}
                </button>{" "}
                <strong>{t.title}</strong> · {rep(t.ownerId)} · {t.duration}{" "}
                دقیقه ·{" "}
                {t.priority === "URGENT"
                  ? "فوری"
                  : t.priority === "HIGH"
                    ? "بالا"
                    : "عادی"}
                <p
                  className={
                    !t.doneAt && Date.parse(t.dueAt) < now
                      ? "text-destructive"
                      : ""
                  }
                >
                  {new Date(t.dueAt).toLocaleString("fa-IR")}{" "}
                  {t.repeatDays > 0 && " · تکرار هر " + t.repeatDays + " روز"}{" "}
                  {t.result}
                </p>
                {!t.doneAt && canEdit && (
                  <form
                    onSubmit={submit("tasks/" + t.id + "/finish", {
                      updatedAt: t.updatedAt,
                    })}
                  >
                    <Field name="result" label="نتیجه پیگیری" />
                    <button disabled={write.isPending}>اتمام وظیفه</button>
                  </form>
                )}
              </article>
            ))}
          </section>
        </>
      )}
      {[0, 1, 2].includes(tab) && picker}
      {tab === 0 && lead && canEdit && (
        <section>
          <h2>وظیفه جدید برای {lead.title}</h2>
          <form key={lead.id} onSubmit={submit("leads/" + lead.id + "/tasks")}>
            <Field name="title" label="شرح وظیفه" />
            <label>
              مسئول
              <select
                name="ownerId"
                required
                defaultValue={lead.assignedUserId ?? userId}
              >
                {owners}
              </select>
            </label>
            <Field
              name="dueAt"
              type="datetime-local"
              label="موعد به وقت دستگاه"
            />
            <label>
              اولویت
              <select name="priority">
                <option value="NORMAL">عادی</option>
                <option value="HIGH">بالا</option>
                <option value="URGENT">فوری</option>
              </select>
            </label>
            <Field
              name="duration"
              label="مدت به دقیقه"
              type="number"
              initial={30}
              max={1440}
            />
            <Field
              name="remindMinutes"
              label="یادآوری در میز فروش · دقیقه قبل"
              type="number"
              initial={15}
              max={10080}
            />
            <Field
              name="repeatDays"
              label="تکرار پس از انجام · روز (صفر یعنی یک‌بار)"
              type="number"
              initial={0}
              max={365}
            />
            {save}
          </form>
        </section>
      )}
      {tab === 1 && lead && (
        <>
          <section>
            <h2>
              {lead.title} · {stages[lead.stage]}
            </h2>
            {openDeal(lead) && (
              <p>
                امتیاز قاعده‌محور {focus.score} از ۱۰۰ · {focus.action}
              </p>
            )}
            {leads
              .filter(
                (l) =>
                  l.id !== lead.id &&
                  phoneKey(l.contactPhone) === phoneKey(lead.contactPhone),
              )
              .map((l) => (
                <button key={l.id} onClick={() => jump(l.id)}>
                  شماره مشترک با {l.title}
                </button>
              ))}
            {tasks
              .filter((t) => t.leadId === lead.id && !t.doneAt)
              .map((t) => (
                <p key={t.id}>
                  {t.title} · {rep(t.ownerId)} ·{" "}
                  {new Date(t.dueAt).toLocaleString("fa-IR")}
                </p>
              ))}
          </section>
          <Profile key={lead.id} lead={lead} leads={leads} />
          {canEdit && <Coach key={"coach-" + lead.id} leadId={lead.id} />}
          {canEdit && (
            <section key={lead.id}>
              <h2>ثبت ارتباط</h2>
              <form onSubmit={submit("activity", { id: lead.id })}>
                <label>
                  نوع
                  <select name="kind">
                    <option value="CALL">تماس</option>
                    <option value="MEETING">جلسه</option>
                    <option value="NOTE">یادداشت یا پیام</option>
                  </select>
                </label>
                <Field name="description" label="خلاصه گفتگو" />
                {save}
              </form>
              <h2>افزودن مخاطب</h2>
              <form onSubmit={submit("leads/" + lead.id + "/contacts")}>
                <Field name="name" label="نام" />
                <Field name="phone" label="تلفن" type="tel" />
                <Field name="company" label="شرکت" optional />
                <Field name="position" label="سمت" optional />
                <Field name="email" label="ایمیل" type="email" optional />
                {save}
              </form>
            </section>
          )}
        </>
      )}
      {tab === 2 && (
        <>
          {pipe && (
            <section>
              {board}
              {lead && step && canEdit && (
                <form
                  key={lead.id + step.id}
                  onSubmit={submit("leads/" + lead.id + "/move", {
                    stepId: step.id,
                    updatedAt: lead.updatedAt,
                    reason: "",
                    value: "",
                  })}
                >
                  <label>
                    مرحله مقصد
                    <select
                      value={step.id}
                      onChange={(e) => stage(e.target.value)}
                    >
                      {pipe.steps.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {stages[s.stage]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {step.requiredField && (
                    <Field
                      label={step.requiredField}
                      name="value"
                      initial={lead.salesFields?.[step.requiredField]}
                    />
                  )}
                  {step.stage === "LOST" && (
                    <Field label="دلیل باخت" name="reason" />
                  )}
                  <button disabled={write.isPending}>
                    انتقال {lead.title}
                  </button>
                </form>
              )}
              <div className="flex gap-3 overflow-x-auto">
                {pipe.steps.map((s) => (
                  <article
                    className="min-w-52 flex-1"
                    style={{ borderTop: "4px solid " + s.color }}
                    key={s.id}
                  >
                    <h2>{s.name}</h2>
                    <p>
                      {s.maxDays} روز ·{" "}
                      {s.stage === "WON"
                        ? 100
                        : s.stage === "LOST"
                          ? 0
                          : s.probability}
                      ٪
                    </p>
                    {matches
                      .filter((l) => l.salesStepId === s.id)
                      .map((l) => (
                        <p key={l.id}>
                          <button onClick={() => jump(l.id)}>
                            {l.title} · {money(l.estimatedValue)}{" "}
                            {openDeal(l) && advice(l, [], s, now).stalled
                              ? "· متوقف"
                              : ""}
                          </button>
                        </p>
                      ))}
                  </article>
                ))}
              </div>
            </section>
          )}
          {!pipe && <p>هنوز کاریز سفارشی ساخته نشده است.</p>}
          {admin && (
            <section>
              <h2>ساخت کاریز</h2>
              <form onSubmit={submit("pipelines")}>
                <Field name="name" label="نام کاریز" />
                {save}
              </form>
              {pipe && (
                <>
                  <h2>افزودن مرحله به {pipe.name}</h2>
                  <form
                    key={pipe.id}
                    onSubmit={submit("pipelines/" + pipe.id + "/steps")}
                  >
                    <Field name="name" label="عنوان" />
                    <label>
                      معادل گزارش اصلی<select name="stage">{stagesList}</select>
                    </label>
                    <Field
                      name="color"
                      label="رنگ"
                      type="color"
                      initial="#089187"
                    />
                    <Field
                      name="probability"
                      label="احتمال برد مرحله باز"
                      type="number"
                      initial={50}
                      max={100}
                    />
                    <Field
                      name="maxDays"
                      label="حد توقف به روز"
                      type="number"
                      initial={7}
                      max={365}
                    />
                    <Field
                      name="requiredField"
                      label="نام فیلد الزامی (اختیاری)"
                      optional
                    />
                    {save}
                  </form>
                </>
              )}
            </section>
          )}
        </>
      )}
      {tab === 3 && (
        <>
          <Reports data={data} period={period} rep={rep} />
          {admin && <Coach />}
          {admin && (
            <section>
              <h2>ثبت یا جایگزینی هدف ماه انتخابی</h2>
              <form key={period} onSubmit={submit("goals", { period })}>
                <label>
                  فروشنده
                  <select name="ownerId" required>
                    {owners}
                  </select>
                </label>
                <Field name="team" label="تیم" />
                <Field name="amount" label="هدف ریالی" type="number" />
                <Field name="calls" label="هدف تماس" type="number" />
                <Field name="deals" label="هدف قرارداد" type="number" />
                <Field
                  name="commission"
                  label="درصد پورسانت برآوردی"
                  type="number"
                  max={100}
                />
                {save}
              </form>
            </section>
          )}
        </>
      )}
      {tab === 4 && admin && (
        <section>
          <h2>قوانین فروش</h2>
          <p>
            هر پنج دقیقه، برای فرصت‌هایی که پس از فعال‌سازی وارد مرحله شده‌اند.
            توزیع فقط برای فرصت بدون مسئول است. همه قوانین وظیفه می‌سازند.
          </p>
          <form onSubmit={submit("rules")}>
            <Field name="title" label="عنوان وظیفه" />
            <label>
              ورود به مرحله<select name="stage">{stagesList}</select>
            </label>
            <Field
              name="delayHours"
              label="پس از چند ساعت"
              type="number"
              initial={0}
              max={8760}
            />
            <label>
              اقدام
              <select name="action">
                {Object.entries(actions).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              مسئول برای وظیفه یا تخصیص مستقیم
              <select name="ownerId">
                <option value="">مسئول فعلی</option>
                {owners}
              </select>
            </label>
            {save}
          </form>
          {data.rules.map((r) => (
            <article key={r.id}>
              {r.title} · {stages[r.stage]} · {r.delayHours} ساعت ·{" "}
              {actions[r.action]}{" "}
              <button
                disabled={write.isPending}
                onClick={() =>
                  write.mutate({
                    path: "rules/" + r.id,
                    body: { active: !r.active },
                  })
                }
              >
                {r.active ? "غیرفعال کردن" : "فعال کردن"}
              </button>
            </article>
          ))}
        </section>
      )}
      {tab === 5 && admin && (
        <section>
          <h2>فرم جذب مشتری</h2>
          <form onSubmit={submit("campaigns")}>
            <Field name="name" label="عنوان عمومی کمپین" />
            <Field name="cost" type="number" label="هزینه به ریال" />
            <Field name="field" label="سؤال تکمیلی (اختیاری)" optional />
            {save}
          </form>
          {data.campaigns.map((c) => {
            const rows = leads.filter((l) => l.campaignId === c.id);
            return (
              <article key={c.id}>
                <a
                  className="text-primary underline"
                  target="_blank"
                  rel="noreferrer"
                  href={"/inquiry/" + c.id}
                >
                  {c.name} ↗
                </a>{" "}
                · {rows.length} سرنخ · هزینه هر سرنخ{" "}
                {rows.length ? money(c.cost / rows.length) : "—"} · ارزش برد{" "}
                {money(sum(rows.filter((l) => l.stage === "WON")))} ریال
                <button
                  disabled={write.isPending}
                  onClick={() =>
                    write.mutate({
                      path: "campaigns/" + c.id,
                      body: { active: !c.active },
                    })
                  }
                >
                  {c.active ? "بستن فرم" : "باز کردن فرم"}
                </button>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
