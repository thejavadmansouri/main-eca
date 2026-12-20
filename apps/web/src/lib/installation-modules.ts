import { useQuery } from "@tanstack/react-query";
import { installationModules } from "./api";
import { useAuthStore } from "./auth-store";
import { useFallbackPoll } from "./use-live-events";
import type { NavItem, NavSection } from "./nav";

const pages: Record<string,string[]> = {
  inventory:["inventory","inventory-transfer","inventory-count","locations","location-types","labels","shortages","logistics","voice-input","product-requests","review","imports"],
  production:["wood-industry","manufacturing","shop-floor","orders","part-catalog","arsham-compare","machines","control-center"],
  accounting:["vouchers","bi"], treasury:["treasury","payouts","receipts"], purchase:["purchases","suppliers"],
  sales:["invoices","pos","quotations","returns","documents","pricing"], shop:["online-orders","integrations"],
  crm:["crm","customer-club"], hr:["hr"], appointments:["appointments"],
};
const OPERATIONAL_MODULES = [
  "accounting",
  "treasury",
  "inventory",
  "purchase",
  "sales",
  "crm",
  "hr",
  "production",
  "appointments",
];

export function licensedPage(path:string, modules:string[] | null | undefined) {
  if (modules === null) return true;
  const [, , page, detail] = path.split("?")[0].split("/");
  let required = Object.keys(pages).filter(code => pages[code].includes(page));
  if (page === "inbox") required = OPERATIONAL_MODULES;
  if (page === "reports") required = ["inventory","accounting","sales","treasury","production","hr"];
  if (page === "customers") required = ["crm","accounting","sales","treasury"];
  if (page === "print") required = [detail === "statement" ? "accounting" : detail === "contract" ? "production" : "sales"];
  return !required.length || required.some(code=>modules?.includes(code));
}
export function licensedNavigation(sections:NavSection[], modules:string[] | null | undefined) {
  function allowed(items:NavItem[]):NavItem[] {
    return items.flatMap(item=>{
      if (item.children) {
        const children=allowed(item.children);
        return children.length ? [{...item, children}] : [];
      }
      return item.href && licensedPage(item.href,modules) ? [item] : [];
    });
  }
  return sections.map(section=>({...section,items:allowed(section.items)})).filter(section=>section.items.length);
}
export function useInstallationModules() {
  const user = useAuthStore(s=>s.user);
  const fallbackPoll = useFallbackPoll(300_000);
  return useQuery({
    queryKey:["installation-modules",user?.id],
    queryFn:installationModules,
    enabled:!!user,
    staleTime: 5 * 60_000,
    refetchInterval: fallbackPoll,
    refetchIntervalInBackground: false,
  });
}
