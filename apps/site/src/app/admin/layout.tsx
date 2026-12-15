"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  ExternalLink,
  Globe,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  Package,
  PackageCheck,
  Ruler,
  SearchCheck,
  Settings,
  Ticket,
  Truck,
  Users,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useSiteAuthStore } from "@/lib/auth-store";
import { getAdminSiteSettings, logoutServer } from "@/lib/api";
import { setCurrencyConfig } from "@/lib/currency";
import { LoadingState } from "@/components/loading-state";
import { cn } from "@/lib/utils";

const NAV_GROUPS = [
  {
    label: "فروش و سفارش‌ها",
    items: [
      { title: "پیشخوان مدیریت", href: "/admin", icon: LayoutDashboard },
      { title: "سفارش‌های آنلاین", href: "/admin/orders", icon: PackageCheck },
      {
        title: "سفارش‌های برش و درب",
        href: "/admin/custom-orders",
        icon: Ruler,
      },
      { title: "مشتریان سایت", href: "/admin/customers", icon: Users },
      { title: "کالاهای فروشگاه", href: "/admin/products", icon: Package },
    ],
  },
  {
    label: "محتوا، مقالات و ویترین",
    items: [
      {
        title: "مقالات و صفحات محتوا",
        href: "/admin/site/content",
        icon: BookOpen,
      },
      { title: "بنرهای صفحه اول", href: "/admin/site/banners", icon: Megaphone },
      {
        title: "دیدگاه‌های مشتریان",
        href: "/admin/site/reviews",
        icon: MessageSquareText,
      },
    ],
  },
  {
    label: "تنظیمات و بازاریابی",
    items: [
      {
        title: "تنظیمات عمومی سایت",
        href: "/admin/site/settings",
        icon: Settings,
      },
      { title: "کدهای تخفیف", href: "/admin/site/coupons", icon: Ticket },
      { title: "مناطق ارسال", href: "/admin/site/shipping-zones", icon: Truck },
      {
        title: "اطلاع‌رسانی موجودی",
        href: "/admin/site/stock-notify",
        icon: SearchCheck,
      },
      { title: "سئو و نقشه سایت", href: "/admin/site/seo", icon: Globe },
    ],
  },
];

export default function SiteAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useSiteAuthStore((s) => s.token);
  const user = useSiteAuthStore((s) => s.user);
  const logout = useSiteAuthStore((s) => s.logout);
  const [hydrated, setHydrated] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  React.useEffect(() => {
    const t = setTimeout(() => setHydrated(true), 0);
    return () => clearTimeout(t);
  }, []);

  React.useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const isLogin = pathname === "/admin/login";

  const siteSettingsQuery = useQuery({
    queryKey: ["site-admin", "settings"],
    queryFn: getAdminSiteSettings,
    enabled: hydrated && Boolean(token) && !isLogin,
  });

  React.useEffect(() => {
    const s = siteSettingsQuery.data;
    if (s) {
      setCurrencyConfig({ stored: s.storedUnit, panel: s.siteUnit });
    }
  }, [siteSettingsQuery.data]);

  React.useEffect(() => {
    if (hydrated && !token && !isLogin) {
      router.replace("/admin/login");
    }
  }, [hydrated, token, isLogin, router]);

  const onLogout = async () => {
    try {
      await logoutServer();
    } catch {
      /* نشست محلی بسته شود */
    }
    logout();
    router.replace("/admin/login");
  };

  if (!hydrated || (!token && !isLogin)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingState label="در حال بررسی نشست مدیریت سایت..." />
      </div>
    );
  }

  if (isLogin) {
    return <>{children}</>;
  }

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#071F24] text-[#E3F2F3]">
      {/* برند پنل مدیریت */}
      <div className="flex items-center justify-between border-b border-[#D88C63]/30 px-4 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#D88C63] bg-[#0C333A] text-[#EBAA84]">
            <Layers className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-black text-white">
              پنل مدیریت سایت
            </div>
            <div className="truncate text-[11px] font-medium text-[#9ABCC0]">
              {siteSettingsQuery.data?.name || "فروشگاه آنلاین"}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="بستن منو"
          className="rounded-lg p-1 text-[#CBE2E3] lg:hidden"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      {/* دکمه مشاهده زنده فروشگاه */}
      <div className="border-b border-white/10 px-3 py-2.5">
        <Link
          href="/shop"
          target="_blank"
          className="flex items-center justify-between rounded-xl border border-[#5CAEB2]/35 bg-[#0C333A] px-3 py-2 text-xs font-bold text-[#76C0C4] transition-colors hover:border-[#EBAA84] hover:text-[#EBAA84]"
        >
          <span>مشاهده زنده فروشگاه</span>
          <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>

      {/* لینک‌های گروه‌بندی‌شده */}
      <nav className="scroll-thin flex-1 space-y-4 overflow-y-auto p-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-2.5 text-[11px] font-extrabold text-[#EBAA84]/80">
              {group.label}
            </p>
            {group.items.map((item) => {
              const active =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold transition-all",
                    active
                      ? "border border-[#D88C63] bg-gradient-to-l from-[#B8643B] to-[#924925] text-white shadow-sm"
                      : "text-[#CBE2E3] hover:bg-white/8 hover:text-white"
                  )}
                >
                  <item.icon className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{item.title}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* کاربر و خروج */}
      <div className="border-t border-white/10 p-3">
        <div className="mb-2 truncate px-2 text-xs font-semibold text-[#9ABCC0]">
          مدیر: {user?.fullName || user?.username || "مدیر سایت"}
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
        >
          <LogOut className="size-4" aria-hidden />
          خروج از پنل مدیریت
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* سایدبار دسکتاپ */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-l border-[#D88C63]/35 lg:block">
        {renderSidebarContent()}
      </aside>

      {/* دراور موبایل */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="h-full w-64 shrink-0 shadow-2xl">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* نوار بالای موبایل */}
        <header className="kardo-glass sticky top-0 z-30 flex items-center justify-between px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="باز کردن منوی مدیریت"
              className="rounded-xl border bg-card p-1.5 text-[#0C333A]"
            >
              <Menu className="size-5" aria-hidden />
            </button>
            <span className="text-sm font-black text-[#0C333A]">
              پنل مدیریت سایت
            </span>
          </div>
          <Link
            href="/shop"
            target="_blank"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#B8643B]"
          >
            مشاهده سایت
            <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
