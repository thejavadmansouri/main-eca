// پیکربندی ناوبری سایدبار کاردو ERP — معماری ساختاریافته، خلوت و ماژولار سازمانی
import type { Role } from "./types";
import {
  ArrowLeftRight,
  BadgePercent,
  BarChart3,
  Boxes,
  Building2,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Cog,
  Factory,
  FileText,
  Globe,
  HardDrive,
  Layers,
  LayoutDashboard,
  LibraryBig,
  MessageSquare,
  Package,
  PackagePlus,
  PencilRuler,
  Receipt,
  Route,
  Scale,
  ScanLine,
  Scissors,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Tags,
  Target,
  Truck,
  Users,
  Wallet,
  Warehouse,
  Wrench,
} from "lucide-react";

export interface NavItem {
  /** شناسه پایدار برای شخصی‌سازی (برای برگ‌ها پیش‌فرض برابر href است) */
  id?: string;
  title: string;
  /** برگ‌ها href دارند؛ هاب‌ها (فقط گروه‌بندی) می‌توانند نداشته باشند. */
  href?: string;
  icon: typeof LayoutDashboard;
  roles: Role[] | "ALL";
  /**
   * اگر تعیین شود، کاربر باید دست‌کم یکی از این مجوزها را داشته باشد (یا `*`).
   * ADMIN همیشه عبور می‌کند.
   */
  permissions?: string[];
  /**
   * مجوزهای جایگزین: اگر کاربر هر یک از این مجوزها (یا `*`) را داشته باشد،
   * حتی اگر نقش او در `roles` نباشد این آیتم در منو نمایش داده می‌شود.
   */
  allowPermissions?: string[];
  /** فقط برای کاربرانی که پرچم canManageSite دارند */
  site?: boolean;
  /** زیرمجموعه‌ها برای دسته‌بندی تو در تو و خلوت‌سازی منو */
  children?: NavItem[];
}

export interface NavSection {
  /** شناسه پایدار سرگروه برای ذخیره تنظیمات شخصی‌سازی بدون وابستگی به تغییر عنوان */
  id?: string;
  title: string;
  icon: typeof LayoutDashboard;
  pinned?: boolean;
  /** کلید رنگ اختیاری برای سرگروه‌های سفارشی کاربر */
  themeKey?: string;
  /** آیا این بخش توسط کاربر ساخته شده است؟ */
  isCustom?: boolean;
  items: NavItem[];
}

export function getNavSectionId(section: Pick<NavSection, "id" | "pinned" | "title">): string {
  if (section.id) return section.id;
  if (section.pinned) return "pinned";
  return `section:${section.title}`;
}

export function getNavItemId(item: Pick<NavItem, "id" | "href" | "title">): string {
  if (item.id) return item.id;
  if (item.href) return item.href;
  return `group:${item.title}`;
}

export type WorkspaceMode = "ALL" | "SHOPFLOOR" | "COMMERCIAL" | "FINANCE" | "EXECUTIVE";

export interface WorkspaceModeOption {
  key: WorkspaceMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const WORKSPACE_MODES: WorkspaceModeOption[] = [
  {
    key: "ALL",
    label: "همه ماژول‌ها (جامع)",
    shortLabel: "جامع",
    description: "دسترسی به تمامی ماژول‌ها و ابزارهای سازمانی",
  },
  {
    key: "SHOPFLOOR",
    label: "کارگاه و خط تولید",
    shortLabel: "کارگاه",
    description: "مخصوص برش‌کار، اپراتور CNC، مونتاژ، بسته‌بندی و نصاب",
  },
  {
    key: "COMMERCIAL",
    label: "بازرگانی و فروش",
    shortLabel: "فروش",
    description: "مخصوص ویزیتور، فروشندگان، صندوق و ارتباط با مشتریان",
  },
  {
    key: "FINANCE",
    label: "مالی و خزانه‌داری",
    shortLabel: "مالی",
    description: "مخصوص حسابداری، چک‌ها، اسناد و امور مالی قراردادها",
  },
  {
    key: "EXECUTIVE",
    label: "مدیریت ارشد",
    shortLabel: "مدیریت",
    description: "داشبورد پرواز، KPIها، نظارت بر خطوط و سیر سفارشات",
  },
];

const COMMERCIAL_FINANCE_HREFS = new Set([
  "/admin/documents",
  "/admin/quotations",
  "/admin/pos",
]);

const COMMERCIAL_CATALOG_HREFS = new Set([
  "/admin/products",
  "/admin/pricing",
  "/admin/base-data",
]);

/** فیلتر هوشمند بخش‌های سایدبار بر اساس حالت کاری انتخابی */
export function filterNavByWorkspaceMode(
  sections: NavSection[],
  mode: WorkspaceMode,
): NavSection[] {
  if (mode === "ALL") return sections;

  return sections
    .map((sec) => {
      if (sec.pinned) {
        if (mode === "SHOPFLOOR") {
          return {
            ...sec,
            items: sec.items.filter(
              (it) => it.href === "/admin/chat" || it.href === "/admin/inbox",
            ),
          };
        }
        if (mode === "COMMERCIAL" || mode === "FINANCE") {
          return {
            ...sec,
            items: sec.items.filter(
              (it) =>
                it.href === "/admin" ||
                it.href === "/admin/chat" ||
                it.href === "/admin/inbox",
            ),
          };
        }
        return sec;
      }

      if (sec.isCustom || sec.id?.startsWith("custom:")) {
        return sec;
      }

      if (mode === "SHOPFLOOR") {
        if (
          sec.id === "workshop" ||
          sec.id === "inventory" ||
          sec.title.includes("کارگاه") ||
          sec.title.includes("تولید") ||
          sec.title.includes("انبار")
        ) {
          return sec;
        }
        return null;
      }

      if (mode === "COMMERCIAL") {
        if (sec.id === "sales" || sec.title.includes("فروش")) {
          return sec;
        }
        if (sec.id === "finance" || sec.title.includes("مالی") || sec.title.includes("خزانه‌داری")) {
          return {
            ...sec,
            items: sec.items.filter((it) =>
              it.href ? COMMERCIAL_FINANCE_HREFS.has(it.href) : false,
            ),
          };
        }
        if (sec.id === "inventory" || sec.title.includes("انبار")) {
          return {
            ...sec,
            items: sec.items.filter((it) =>
              it.href ? COMMERCIAL_CATALOG_HREFS.has(it.href) : false,
            ),
          };
        }
        if (sec.id === "workshop" || sec.title.includes("کارگاه") || sec.title.includes("تولید")) {
          return {
            ...sec,
            items: sec.items.filter(
              (it) =>
                it.href?.includes("wood-industry") || it.href?.includes("tracking"),
            ),
          };
        }
        return null;
      }

      if (mode === "FINANCE") {
        if (
          sec.id === "finance" ||
          sec.id === "sales" ||
          sec.title.includes("مالی") ||
          sec.title.includes("خزانه‌داری") ||
          sec.title.includes("فروش")
        ) {
          return sec;
        }
        return null;
      }

      if (mode === "EXECUTIVE") {
        return sec;
      }

      return sec;
    })
    .filter((s): s is NavSection => s !== null && s.items.length > 0);
}

/**
 * ساختار ماژولار و خلوت سایدبار کاردو ERP
 * تجمیع لینک‌ها در ۷ گروه اصلی (۱ پیشخوان سنجاق‌شده + ۶ دامنه‌ی سازمانی)
 */
export const NAV_SECTIONS: NavSection[] = [
  // ───────────────────────── ۱. پیشخوان ─────────────────────────
  {
    id: "pinned",
    title: "",
    icon: LayoutDashboard,
    pinned: true,
    items: [
      {
        title: "داشبورد مدیریت",
        href: "/admin",
        icon: LayoutDashboard,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "کارتابل وظایف و اعلانات",
        href: "/admin/inbox",
        icon: ClipboardCheck,
        roles: "ALL",
      },
      {
        title: "پیام‌رسان سازمانی",
        href: "/admin/chat",
        icon: MessageSquare,
        roles: "ALL",
      },
    ],
  },

  // ───────────────────────── ۲. فروش و مشتریان ─────────────────────────
  {
    id: "sales",
    title: "فروش و مشتریان",
    icon: Receipt,
    items: [
      {
        title: "فرصت‌های فروش و پیگیری مشتری",
        href: "/admin/crm",
        icon: Target,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "تقویم و قرارها",
        href: "/admin/appointments",
        icon: Calendar,
        roles: ["ADMIN", "MANAGER", "SALES", "STAFF"],
      },
      {
        title: "مشتریان و همکاران",
        href: "/admin/customers",
        icon: Users,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "پیگیری سیر سفارشات",
        href: "/admin/orders/tracking",
        icon: Route,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
    ],
  },

  // ───────────────────────── ۳. کارگاه و تولید ─────────────────────────
  {
    id: "workshop",
    title: "کارگاه و تولید",
    icon: Factory,
    items: [
      {
        title: "مرکز کنترل کارگاه و پرسنل",
        href: "/admin/control-center",
        icon: ShieldCheck,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "کارگاه چوب و پروژه‌ها",
        href: "/admin/wood-industry",
        icon: Scissors,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "استودیو طراحی (ورود مستقیم)",
        href: "/admin/wood-industry/studio-preview",
        icon: PencilRuler,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "کارگاه زنده",
        href: "/admin/wood-industry?tab=live",
        icon: Factory,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "بارگیری و نصب",
        href: "/admin/wood-industry?tab=dispatch",
        icon: Truck,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "تبلت ایستگاه کارگاه",
        href: "/admin/wood-industry/station",
        icon: Layers,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
      {
        title: "اسکن و ثبت بارکد کارگاه",
        href: "/admin/shop-floor",
        icon: ScanLine,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
      {
        title: "ابزارآلات و دارایی‌ها",
        href: "/admin/wood-industry?tab=tools",
        icon: Wrench,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "دستگاه‌ها و سرویس دوره‌ای",
        href: "/admin/machines",
        icon: Cog,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "برنامه‌ریزی و لیست مواد ساخت",
        href: "/admin/manufacturing",
        icon: ClipboardList,
        roles: ["ADMIN", "MANAGER"],
      },
    ],
  },

  // ───────────────────────── ۴. انبار و لجستیک ─────────────────────────
  {
    id: "inventory",
    title: "انبار و لجستیک",
    icon: Warehouse,
    items: [
      {
        title: "قفسه‌بندی و جانمایی انبار",
        href: "/admin/warehouses/builder",
        icon: Building2,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "دسترسی انبارها",
        href: "/admin/warehouses/access",
        icon: ShieldCheck,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "موجودی و کاردکس کالا",
        href: "/admin/inventory",
        icon: Boxes,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
      {
        title: "خرید و تأمین کالا",
        href: "/admin/purchases",
        icon: PackagePlus,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        id: "group:inventory-ops",
        title: "عملیات و انبارگردانی",
        icon: ClipboardList,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        children: [
          {
            title: "ورودی انبار / ثبت موجودی انبار",
            href: "/admin/inventory?tab=operations",
            icon: PackagePlus,
            roles: ["ADMIN", "MANAGER", "STAFF"],
          },
          {
            title: "انبارگردانی و شمارش",
            href: "/admin/inventory-count",
            icon: ClipboardList,
            roles: ["ADMIN", "MANAGER", "STAFF"],
          },
          {
            title: "انتقال بین‌انباری",
            href: "/admin/inventory-transfer",
            icon: ArrowLeftRight,
            roles: ["ADMIN", "MANAGER", "STAFF"],
          },
        ],
      },
      {
        title: "محصولات و کالاها",
        href: "/admin/products",
        icon: Package,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
      {
        title: "نرخ‌نامه کالا و خدمات",
        href: "/admin/pricing",
        icon: BadgePercent,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "دسته‌بندی‌ها و ویژگی‌ها",
        href: "/admin/base-data",
        icon: LibraryBig,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "لیبل و چاپ بارکد",
        href: "/admin/labels",
        icon: Tags,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
      {
        title: "رانندگان و ناوگان حمل‌ونقل",
        href: "/admin/logistics/drivers",
        icon: Truck,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
    ],
  },

  // ───────────────────────── ۵. مالی و خزانه‌داری ─────────────────────────
  {
    id: "finance",
    title: "مالی و خزانه‌داری",
    icon: Wallet,
    items: [
      {
        title: "سفارش‌ها و فاکتورها",
        href: "/admin/documents",
        icon: Receipt,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "پیش‌فاکتورها و استعلام",
        href: "/admin/quotations",
        icon: FileText,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "صندوق فروش",
        href: "/admin/pos",
        icon: ShoppingCart,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "خزانه‌داری و چک صیاد",
        href: "/admin/treasury",
        icon: Wallet,
        roles: ["ADMIN", "MANAGER"],
        permissions: ["treasury:view", "treasury:manage"],
      },
      {
        title: "دریافت و پرداخت",
        href: "/admin/receipts",
        icon: Receipt,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "دفاتر مالی و اسناد",
        href: "/admin/vouchers",
        icon: ScrollText,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "گزارش‌های مالی و تحلیلی",
        href: "/admin/reports",
        icon: BarChart3,
        roles: ["ADMIN", "MANAGER"],
        allowPermissions: ["reports:view"],
      },
    ],
  },

  // ───────────────────────── ۶. منابع انسانی (HR) ─────────────────────────
  {
    id: "hr",
    title: "منابع انسانی (HR)",
    icon: Users,
    items: [
      {
        title: "پرسنل و احکام",
        href: "/admin/hr",
        icon: Users,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        permissions: ["hr:view", "hr:manage"],
      },
      {
        title: "حضور و غیاب و رمز کارگاه",
        href: "/admin/hr?tab=attendance",
        icon: ClipboardCheck,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        permissions: ["hr:view", "hr:manage", "hr:approve"],
      },
      {
        title: "محاسبه حقوق و دستمزد",
        href: "/admin/hr?tab=payroll",
        icon: Scale,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        permissions: ["hr:payroll", "hr:manage"],
      },
      {
        title: "مرخصی‌ها و کاردکس",
        href: "/admin/hr?tab=leaves",
        icon: Calendar,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        permissions: ["hr:view", "hr:manage"],
      },
      {
        title: "ساختار واحدهای سازمانی",
        href: "/admin/hr?tab=departments",
        icon: Building2,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        permissions: ["hr:view", "hr:manage"],
      },
    ],
  },

  // ───────────────────────── ۷. تنظیمات سیستم ─────────────────────────
  {
    id: "settings",
    title: "تنظیمات سیستم",
    icon: Settings,
    items: [
      {
        title: "تنظیمات عمومی سازمان",
        href: "/admin/settings",
        icon: Building2,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "کاربران و سطوح دسترسی",
        href: "/admin/users",
        icon: ShieldAlert,
        roles: ["ADMIN"],
      },
      {
        title: "پشتیبان‌گیری از دیتابیس",
        href: "/admin/backups",
        icon: HardDrive,
        roles: ["ADMIN"],
      },
      {
        title: "پیکربندی فروشگاه و کارگاه",
        href: "/admin/shop-settings",
        icon: SlidersHorizontal,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "قالب‌های پیامک و اعلانات",
        href: "/admin/sms-templates",
        icon: MessageSquare,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "یکپارچه‌سازی و وب‌هوک‌ها",
        href: "/admin/integrations",
        icon: Globe,
        roles: ["ADMIN"],
      },
    ],
  },
];

/**
 * یک آیتم را برای نقش و دسترسیِ سایت فیلتر می‌کند؛ برای هاب، بازگشتی روی فرزندان.
 * `site: true` بدونِ پرچمِ `canManageSite` این آیتم (و در نتیجه کلِ هاب) را حذف می‌کند.
 */
function itemForRole(
  item: NavItem,
  role: Role,
  canManageSite: boolean,
  permissions: string[] = []
): NavItem | null {
  if (item.children) {
    const kids = item.children
      .map((c) => itemForRole(c, role, canManageSite, permissions))
      .filter((c): c is NavItem => c !== null);
    if (!kids.length) return null;
    return { ...item, children: kids };
  }

  if (item.site && !canManageSite) return null;
  const allowedByPermissionFallback =
    Array.isArray(item.allowPermissions) &&
    item.allowPermissions.length > 0 &&
    (permissions.includes("*") || item.allowPermissions.some((p) => permissions.includes(p)));
  if (item.roles !== "ALL" && !item.roles.includes(role) && !allowedByPermissionFallback) {
    return null;
  }
  if (item.permissions && role !== "ADMIN") {
    const granted =
      permissions.includes("*") ||
      item.permissions.some((p) => permissions.includes(p));
    if (!granted) return null;
  }
  return item;
}

/**
 * فیلتر منو بر اساس نقش، پرچم سایت و مجوزهای ریز.
 * بخش‌های خالی بعد از فیلتر، حذف می‌شوند.
 */
export function filterNavByRole(
  sections: NavSection[],
  role: Role | undefined,
  canManageSite = false,
  permissions: string[] = []
): NavSection[] {
  if (!role) return [];
  return sections
    .map((s) => ({
      ...s,
      items: s.items
        .map((it) => itemForRole(it, role, canManageSite, permissions))
        .filter((it): it is NavItem => it !== null),
    }))
    .filter((s) => s.items.length > 0);
}

export function landingPathForRole(role: Role | undefined): string {
  switch (role) {
    case "ADMIN":
    case "MANAGER":
    case "SALES":
      return "/admin";
    case "STAFF":
      return "/worker";
    default:
      return "/admin";
  }
}

/** آیا کاربر اجازه ورود به پوسته `/admin/**` را دارد؟ */
export function canAccessAdmin(
  user:
    | {
        role?: Role;
        canManageSite?: boolean;
        permissions?: string[];
      }
    | null
    | undefined,
): boolean {
  if (!user?.role) return false;
  if (user.role !== "STAFF") return true;
  if (user.canManageSite === true) return true;
  return Array.isArray(user.permissions) && user.permissions.length > 0;
}

export function isSalesFocused(role: Role | undefined): boolean {
  return role === "SALES";
}

export interface NavNotificationTotals {
  count: number;
  urgentCount: number;
}

const ROUTE_ALIAS_TARGETS: Array<[string, string]> = [
  ["/admin/wood-industry/tools", "/admin/wood-industry?tab=tools"],
  ["/admin/shortages", "/admin/inventory"],
  ["/admin/invoices", "/admin/documents"],
  ["/admin/online-orders", "/admin/documents"],
  ["/admin/returns", "/admin/documents"],
  ["/admin/review", "/admin/inbox"],
  ["/admin/product-requests", "/admin/inbox"],
  ["/admin/notifications", "/admin/inbox"],
  ["/admin/profile", "/admin/inbox"],
  ["/admin/customer-club", "/admin/crm"],
  ["/admin/payouts", "/admin/receipts"],
  ["/admin/bi", "/admin/reports"],
  ["/admin/brands", "/admin/base-data"],
  ["/admin/part-catalog", "/admin/base-data"],
];

/**
 * مسیر برگ فعال منوی سایدبار را از روی pathname و تب فعلی پیدا می‌کند.
 */
export function resolveActiveNavHref(
  pathname: string,
  tab: string | null | undefined,
  sections: NavSection[],
): string | undefined {
  const links = sections.flatMap((section) =>
    section.items.flatMap((item) => item.children ?? [item]),
  );
  const defaultTab =
    pathname === "/admin/manufacturing"
      ? "orders"
      : pathname === "/admin/vouchers"
        ? "trial-balance"
        : null;
  const woodMaterialsTabs = ["offcuts", "inbound", "profiles"];
  const woodContractsTabs = ["contracts", "paint"];
  const normalizedTab =
    tab && woodMaterialsTabs.includes(tab)
      ? "offcuts"
      : tab && woodContractsTabs.includes(tab)
        ? "contracts"
        : tab;
  const exact = links.find(
    (item) => item.href === pathname + "?tab=" + (normalizedTab ?? defaultTab),
  );
  if (exact) return exact.href;

  for (const [prefix, targetHref] of ROUTE_ALIAS_TARGETS) {
    if (pathname === prefix || pathname.startsWith(prefix + "/")) {
      const target = links.find((item) => item.href === targetHref);
      if (target?.href) return target.href;
    }
  }

  return links
    .filter(
      (item) =>
        item.href &&
        (item.href === pathname ||
          (item.href !== "/admin" && pathname.startsWith(item.href + "/"))),
    )
    .sort((a, b) => b.href!.length - a.href!.length)[0]?.href;
}

/**
 * شمار اعلان‌ها و موارد فوری یک آیتم منو را (با جمع بازگشتی زیرمنوها) برمی‌گرداند.
 */
export function getNavItemNotificationTotals(
  item: NavItem,
  routes?: Record<string, { count: number; urgentCount: number }>,
): NavNotificationTotals {
  if (!routes) return { count: 0, urgentCount: 0 };
  if (item.children?.length) {
    return item.children.reduce<NavNotificationTotals>(
      (acc, child) => {
        const totals = getNavItemNotificationTotals(child, routes);
        return {
          count: acc.count + totals.count,
          urgentCount: acc.urgentCount + totals.urgentCount,
        };
      },
      { count: 0, urgentCount: 0 },
    );
  }
  if (!item.href) return { count: 0, urgentCount: 0 };
  const route = routes[item.href];
  return route
    ? { count: route.count || 0, urgentCount: route.urgentCount || 0 }
    : { count: 0, urgentCount: 0 };
}

/**
 * جمع کل اعلان‌ها و موارد فوری یک سرگروه منو را از زیرآیتم‌های آن حساب می‌کند.
 */
export function getNavSectionNotificationTotals(
  section: NavSection,
  routes?: Record<string, { count: number; urgentCount: number }>,
): NavNotificationTotals {
  if (!routes) return { count: 0, urgentCount: 0 };
  return section.items.reduce<NavNotificationTotals>(
    (acc, item) => {
      const totals = getNavItemNotificationTotals(item, routes);
      return {
        count: acc.count + totals.count,
        urgentCount: acc.urgentCount + totals.urgentCount,
      };
    },
    { count: 0, urgentCount: 0 },
  );
}

/**
 * فهرست همهٔ بخش‌ها و زیرمنوهای مقصد برای انتخاب در فرم ارسال اعلان.
 */
export function getSidebarTargetOptions(
  sections: NavSection[] = NAV_SECTIONS,
): Array<{ href: string; label: string; sectionTitle: string }> {
  const out: Array<{ href: string; label: string; sectionTitle: string }> = [];
  const walk = (items: NavItem[], sectionTitle: string, parentTitle?: string) => {
    for (const item of items) {
      if (item.children?.length) {
        walk(item.children, sectionTitle, item.title);
      } else if (item.href) {
        out.push({
          href: item.href,
          label: parentTitle ? `${parentTitle} › ${item.title}` : item.title,
          sectionTitle,
        });
      }
    }
  };
  for (const sec of sections) {
    walk(sec.items, sec.title || "پیشخوان");
  }
  return out;
}

export interface ActiveNavContext {
  sectionTitle: string;
  parentTitle?: string;
  itemTitle: string;
  activeHref: string;
  icon: typeof LayoutDashboard;
  sectionIcon: typeof LayoutDashboard;
}

/**
 * مشخصات کامل بخش فعال (نام گروه سرمنو، عنوان صفحه، آیکون و مسیر) را از روی URL برمی‌گرداند.
 */
export function resolveNavContext(
  pathname: string | null | undefined,
  tab?: string | null,
  sections: NavSection[] = NAV_SECTIONS,
): ActiveNavContext | null {
  if (!pathname) return null;
  const activeHref = resolveActiveNavHref(pathname, tab, sections);
  if (!activeHref) return null;

  for (const sec of sections) {
    const sectionLabel = sec.title || "پیشخوان";
    for (const item of sec.items) {
      if (item.href === activeHref) {
        return {
          sectionTitle: sectionLabel,
          itemTitle: item.title,
          activeHref,
          icon: item.icon,
          sectionIcon: sec.icon,
        };
      }
      if (item.children) {
        for (const child of item.children) {
          if (child.href === activeHref) {
            return {
              sectionTitle: sectionLabel,
              parentTitle: item.title,
              itemTitle: child.title,
              activeHref,
              icon: child.icon,
              sectionIcon: sec.icon,
            };
          }
        }
      }
    }
  }
  return null;
}
