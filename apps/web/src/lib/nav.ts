// پیکربندی ناوبری سایدبار کاردو ERP — معماری ساختاریافته، خلوت و ماژولار سازمانی
import type { Role } from "./types";
import {
  AlertCircle,
  ArrowLeftRight,
  Award,
  BadgePercent,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Crown,
  Factory,
  FileText,
  Globe,
  HardDrive,
  Image,
  Layers,
  LayoutDashboard,
  LibraryBig,
  MapPin,
  MessageSquare,
  Package,
  PackageCheck,
  PackagePlus,
  Receipt,
  RotateCcw,
  Scale,
  ScanLine,
  Scissors,
  ScrollText,
  Settings,
  ShieldAlert,
  ShoppingCart,
  SlidersHorizontal,
  Tags,
  Target,
  TrendingUp,
  Truck,
  Route,
  Users,
  Wallet,
  Warehouse,
  Wrench,
  Cog,
  Coins,
  ShieldCheck,
  HelpCircle,
} from "lucide-react";

export interface NavItem {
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
  /** فقط برای کاربرانی که پرچم canManageSite دارند */
  site?: boolean;
  /** زیرمجموعه‌ها برای دسته‌بندی تو در تو و خلوت‌سازی منو */
  children?: NavItem[];
}

export interface NavSection {
  title: string;
  icon: typeof LayoutDashboard;
  pinned?: boolean;
  items: NavItem[];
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
            items: sec.items.filter((it) => it.href === "/admin/chat" || it.href === "/admin/inbox"),
          };
        }
        if (mode === "COMMERCIAL" || mode === "FINANCE") {
          return {
            ...sec,
            items: sec.items.filter((it) => it.href === "/admin" || it.href === "/admin/chat" || it.href === "/admin/inbox"),
          };
        }
        return sec;
      }

      if (mode === "SHOPFLOOR") {
        if (sec.title.includes("کارگاه") || sec.title.includes("تولید") || sec.title.includes("انبار")) {
          return sec;
        }
        return null;
      }

      if (mode === "COMMERCIAL") {
        if (sec.title.includes("فروش") || sec.title.includes("کاتالوگ")) {
          return sec;
        }
        if (sec.title.includes("کارگاه") || sec.title.includes("تولید")) {
          return {
            ...sec,
            items: sec.items.filter((it) => it.href?.includes("wood-industry") || it.href?.includes("tracking")),
          };
        }
        return null;
      }

      if (mode === "FINANCE") {
        if (sec.title.includes("مالی") || sec.title.includes("خزانه‌داری") || sec.title.includes("فروش")) {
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
 * تجمیع ۵۰+ لینک در ۸ گروه اصلی منطبق بر استاندارد Shopify Polaris
 */
export const NAV_SECTIONS: NavSection[] = [
  // ───────────────────────── ۱. پیشخوان ─────────────────────────
  {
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
        roles: ["ADMIN", "MANAGER"],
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
        title: "مشتریان و همکاران",
        href: "/admin/customers",
        icon: Users,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "صندوق فروش (سریع)",
        href: "/admin/pos",
        icon: ShoppingCart,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "پیگیری سیر سفارشات",
        href: "/admin/orders/tracking",
        icon: Route,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
      {
        title: "تعمیرگاه و خدمات پس از فروش",
        href: "/admin/repairs",
        icon: Wrench,
        roles: ["ADMIN", "MANAGER", "SALES"],
      },
    ],
  },

  // ───────────────────────── ۳. کارگاه و تولید ─────────────────────────
  {
    title: "کارگاه و تولید",
    icon: Factory,
    items: [
      {
        title: "کتابخانهٔ طرح‌ها و قطعات",
        href: "/admin/design-library",
        icon: LibraryBig,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "کارگاه چوب و پروژه‌ها",
        href: "/admin/wood-industry",
        icon: Scissors,
        roles: ["ADMIN", "MANAGER"],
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
        title: "مانیتور خط تولید (Kiosk)",
        href: "/admin/shop-floor",
        icon: ScanLine,
        roles: ["ADMIN", "MANAGER", "STAFF"],
      },
      {
        title: "دستور کار و مهندسی ساخت",
        href: "/admin/manufacturing",
        icon: Layers,
        roles: ["ADMIN", "MANAGER"],
      },
    ],
  },

  // ───────────────────────── ۴. انبار و لجستیک ─────────────────────────
  {
    title: "انبار و لجستیک",
    icon: Warehouse,
    items: [
      {
        title: "جادان‌ساز انبار",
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
        title: "عملیات و انبارگردانی",
        icon: ClipboardList,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        children: [
          {
            title: "ورود بدون فاکتور خرید",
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
    title: "مالی و خزانه‌داری",
    icon: Wallet,
    items: [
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
      },
    ],
  },

  // ───────────────────────── ۶. کاتالوگ و قیمت‌گذاری ─────────────────────────
  {
    title: "کاتالوگ و قیمت‌گذاری",
    icon: Package,
    items: [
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
        title: "آلبوم تصاویر کالاها",
        href: "/admin/product-images",
        icon: Image,
        roles: ["ADMIN", "MANAGER"],
      },
      {
        title: "صفحهٔ سایت کالاها",
        href: "/admin/site-products",
        icon: Globe,
        roles: ["ADMIN", "MANAGER"],
        site: true,
      },
    ],
  },

  // ───────────────────────── ۷. منابع انسانی (HR) ─────────────────────────
  {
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
        title: "محاسبه حقوق و دستمزد",
        href: "/admin/hr?tab=payroll",
        icon: Scale,
        roles: ["ADMIN", "MANAGER", "STAFF"],
        permissions: ["hr:view", "hr:manage"],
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

  // ───────────────────────── ۸. تنظیمات سیستم ─────────────────────────
  {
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
  if (item.roles !== "ALL" && !item.roles.includes(role)) return null;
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
      return "/admin/inventory";
    default:
      return "/admin";
  }
}

export function isSalesFocused(role: Role | undefined): boolean {
  return role === "SALES";
}
