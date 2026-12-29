export const stages: Record<string, string> = {
  LEAD: "سرنخ",
  MEASUREMENT: "اندازه‌گیری",
  DESIGN_3D: "طراحی",
  QUOTATION: "پیش‌فاکتور",
  NEGOTIATION: "مذاکره",
  WON: "برد",
  LOST: "باخت",
};
export type Lead = {
  id: string;
  title: string;
  customerId: string | null;
  contactName: string;
  contactPhone: string;
  stage: string;
  stageSince: string | null;
  createdAt: string;
  updatedAt: string;
  assignedUserId: string | null;
  estimatedValue: number;
  probability: number;
  source: string | null;
  expectedCloseDate: string | null;
  nextFollowUp: string | null;
  lostReason: string | null;
  campaignId: string | null;
  salesFields: Record<string, string> | null;
  salesStepId: string | null;
  salesContacts: {
    id: string;
    name: string;
    company: string;
    phone: string;
    email: string | null;
    position: string;
  }[];
  salesHistory: { stage: string; enteredAt: string }[];
  activities: { createdAt: string; activityType: string }[];
};
export type Task = {
  id: string;
  leadId: string;
  ownerId: string;
  title: string;
  priority: string;
  duration: number;
  dueAt: string;
  doneAt: string | null;
  result: string | null;
  updatedAt: string;
  remindMinutes: number;
  repeatDays: number;
};
export type Step = {
  id: string;
  name: string;
  stage: string;
  requiredField: string;
  color: string;
  maxDays: number;
  probability: number;
};
export type Overview = {
  admin: boolean;
  canEdit: boolean;
  userId: string;
  leads: Lead[];
  tasks: Task[];
  pipelines: { id: string; name: string; steps: Step[] }[];
  goals: {
    ownerId: string;
    team: string;
    amount: number;
    calls: number;
    deals: number;
    commission: number;
  }[];
  campaigns: {
    id: string;
    name: string;
    cost: number;
    active: boolean;
    field: string;
  }[];
  rules: {
    id: string;
    title: string;
    action: string;
    stage: string;
    delayHours: number;
    active: boolean;
  }[];
};
const calendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const day = (at: string | number) => calendar.format(new Date(at));
export const month = (at: string | number) => day(at).slice(0, 7);
export const openDeal = (l: Lead) => !["WON", "LOST"].includes(l.stage);
export const money = (n: number) => Math.round(n).toLocaleString("fa-IR");
export const phoneKey = (phone: string) =>
  phone
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/\D/g, "")
    .replace(/^(?:0098|98)(?=9\d{9}$)/, "0");
export const sum = (list: Lead[]) =>
  list.reduce((n, l) => n + l.estimatedValue, 0);
export function kpis(leads: Lead[], period: string) {
  const closed = leads.filter(
    (l) => !openDeal(l) && l.stageSince && month(l.stageSince) === period,
  );
  const won = closed.filter((l) => l.stage === "WON");
  const forecast = leads
    .filter(
      (l) =>
        openDeal(l) &&
        l.expectedCloseDate &&
        month(l.expectedCloseDate) === period,
    )
    .reduce((n, l) => n + (l.estimatedValue * l.probability) / 100, 0);
  const calls = leads.reduce(
    (n, l) =>
      n +
      l.activities.filter(
        (a) => a.activityType === "CALL" && month(a.createdAt) === period,
      ).length,
    0,
  );
  const days = won.length
    ? won.reduce(
        (n, l) => n + Date.parse(l.stageSince!) - Date.parse(l.createdAt),
        0,
      ) /
      86400000 /
      won.length
    : null;
  return {
    amount: sum(won),
    won: won.length,
    rate: closed.length ? Math.round((100 * won.length) / closed.length) : null,
    forecast,
    calls,
    days,
    lost: closed.filter((l) => l.stage === "LOST"),
  };
}
export function advice(
  lead: Lead,
  tasks: Task[],
  step: Step | undefined,
  now: number,
) {
  const due = tasks
    .filter((t) => !t.doneAt && t.leadId === lead.id)
    .map((t) => Date.parse(t.dueAt));
  if (lead.nextFollowUp) due.push(Date.parse(lead.nextFollowUp));
  const overdue = due.some((at) => at < now);
  const stalled =
    !!lead.stageSince &&
    now - Date.parse(lead.stageSince) > (step?.maxDays ?? 7) * 86400000;
  const score = Math.max(
    0,
    Math.min(
      100,
      lead.probability +
        (lead.activities.length ? 10 : 0) -
        (overdue ? 20 : 0) -
        (stalled ? 15 : 0),
    ),
  );
  const action = overdue
    ? "پیگیری عقب‌افتاده را بررسی کنید"
    : stalled
      ? "علت توقف معامله را بپرسید"
      : !lead.activities.length
        ? "تماس اولیه بگیرید"
        : !due.length
          ? "زمان پیگیری تعیین کنید"
          : "طبق برنامه پیش بروید";
  return { score, action, overdue, stalled };
}
