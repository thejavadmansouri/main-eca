export const MODULE_CATALOG = [
  { code: "accounting", label: "حسابداری" },
  { code: "treasury", label: "خزانه" },
  { code: "inventory", label: "انبار" },
  { code: "purchase", label: "خرید" },
  { code: "sales", label: "فروش" },
  { code: "crm", label: "ارتباط با مشتری" },
  { code: "hr", label: "منابع انسانی" },
  { code: "production", label: "تولید" },
  { code: "shop", label: "فروشگاه آنلاین" },
  { code: "appointments", label: "تقویم و قرارها" },
] as const;

export type ModuleCode = (typeof MODULE_CATALOG)[number]["code"];

export const MODULE_CODES: readonly ModuleCode[] = MODULE_CATALOG.map(
  ({ code }) => code,
);

const labels: Record<string, string> = Object.fromEntries(
  MODULE_CATALOG.map(({ code, label }) => [code, label]),
);

export function moduleLabel(code: string) {
  return labels[code] ?? code;
}
