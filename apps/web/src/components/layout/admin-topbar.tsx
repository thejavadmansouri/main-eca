"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  Menu,
  Moon,
  Sun,
  LogOut,
  Search,
  UserCircle,
  LayoutDashboard,
  ShoppingCart,
  Route,
  MessageSquare,
  Plus,
  UserPlus,
  Scissors,
  Truck,
  HardHat,
  Type,
  PencilRuler,
} from "lucide-react";
import { useTheme } from "next-themes";
import { KardoCommandPalette } from "./kardo-command-palette";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AdminSidebar, SidebarCollapseToggle } from "./admin-sidebar";
import { FullscreenToggle } from "./fullscreen-toggle";
import { ReadabilityToggle } from "./readability-toggle";
import { ConnectionInfoDialog } from "@/components/connection-info-dialog";
import { cn } from "@/lib/utils";
import { LiveClock } from "@/components/live-clock";
import { NotificationBell } from "@/components/notification-bell";
import { CompanyMessengerBell } from "./company-messenger-bell";
import { useAuthStore } from "@/lib/auth-store";
import { useKioskOperatorStore } from "@/lib/kiosk-operator-store";
import { ProfileAvatar } from "@/components/profile-avatar";
import { clearClientMediaCaches, logoutServer } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/format";
import { NAV_SECTIONS, resolveNavContext } from "@/lib/nav";
import {
  applySidebarCustomization,
  useSidebarCustomization,
} from "@/lib/sidebar-config";

function TopbarActiveSectionTrail({ pathname }: { pathname: string }) {
  const searchParams = useSearchParams();
  const tab = searchParams?.get("tab");
  const userId = useAuthStore((s) => s.user?.id ?? "guest");
  const { config: sidebarConfig } = useSidebarCustomization(userId);
  const effectiveSections = React.useMemo(
    () =>
      applySidebarCustomization(NAV_SECTIONS, sidebarConfig, {
        includeHidden: true,
      }),
    [sidebarConfig],
  );
  const ctx = React.useMemo(
    () => resolveNavContext(pathname, tab, effectiveSections),
    [pathname, tab, effectiveSections],
  );
  if (!ctx) return null;
  const SectionIcon = ctx.icon;
  return (
    <div
      dir="rtl"
      data-testid="topbar-section-trail"
      className="hidden 2xl:inline-flex max-w-xs items-center gap-1.5 rounded-full border border-[var(--separator)] bg-[var(--fill-quaternary)]/60 px-2.5 py-1 text-[11.5px] text-muted-foreground"
      title={`${ctx.sectionTitle} › ${ctx.itemTitle}`}
    >
      <SectionIcon className="size-3.5 shrink-0 text-primary" />
      <span className="truncate font-medium">{ctx.sectionTitle}</span>
      <ChevronLeft className="size-3 shrink-0 opacity-60" />
      <span className="truncate font-semibold text-foreground">{ctx.itemTitle}</span>
    </div>
  );
}

/**
 * هیدریشن را به‌صورت external store می‌خوانیم — نه setState در effect.
 * سرور همیشه false می‌گوید؛ بعد از mount دوباره رندر می‌شود و تم دیده می‌شود.
 */
const mountedSubscribe = () => () => {};
const getMounted = () => true;
const getServerMounted = () => false;

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    mountedSubscribe,
    getMounted,
    getServerMounted,
  );
  if (!mounted) return <div className="size-7" />;
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-7"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      title="تغییر تم"
    >
      {theme === "dark" ? (
        <Sun className="size-4" />
      ) : (
        <Moon className="size-4" />
      )}
    </Button>
  );
}

export function AdminTopbar({
  collapsed,
  onToggleCollapse,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const canManageSite = user?.canManageSite === true;
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = React.useState(false);

  /*
   * دکمه‌های عملیات فروش فقط وقتی دیده می‌شوند که پشت صندوق هستیم — خودِ
   * دیالوگ‌های‌شان داخل صفحه‌ی POS رندر می‌شوند و این‌جا فقط سیگنالِ بازشدن
   * به pos-ui-store می‌رود (منطق فروش به نوار مشترک تزریق نمی‌شود).
   */
  const isPos = pathname === "/admin/pos";

  const handleLogout = async () => {
    // نشستِ سمت سرور هم آزاد شود، وگرنه حساب تا ورود بعدی «اشغال» می‌ماند.
    // اگر شبکه قطع بود هم خروجِ محلی باید انجام شود، پس خطا خورده می‌شود.
    try {
      await logoutServer();
    } catch {
      /* سرور در دسترس نبود — خروج محلی به‌هرحال انجام می‌شود. */
    }
    queryClient.clear();
    clearClientMediaCaches();
    useKioskOperatorStore.getState().clear();
    logout();
    router.replace("/login");
  };

  return (
    /*
      ارتفاع از ۶۴ به ۴۰ پیکسل آمد و همه‌ی کنترل‌ها هم‌اندازه‌ی آیکن‌های نوار
      فرمان شدند. آن ۲۴ پیکسل مستقیماً به ارتفاعِ جدولِ فروش اضافه می‌شود —
      یعنی یک ردیف کالای بیشتر در هر صفحه.
    */
    <header className="sticky top-0 z-30 flex min-h-11 w-full min-w-0 max-w-full flex-wrap items-center gap-1 overflow-x-hidden border-b border-[var(--separator)] bg-[color-mix(in_oklab,var(--background)_78%,transparent)] px-3 py-1 backdrop-blur-2xl backdrop-saturate-150 transition-all sm:h-14 sm:flex-nowrap sm:gap-2 sm:py-0 sm:px-4">
      {/* دکمه منوی موبایل */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            /*
              روی صندوق سایدبارِ ثابت رندر نمی‌شود، پس این دکمه تنها راهِ رسیدن
              به منوست و باید در هر اندازه‌ای دیده شود — نه فقط روی موبایل.
            */
            className={cn("size-7", !isPos && "lg:hidden")}
            title="منو"
          >
            <Menu className="size-4" />
          </Button>
        </SheetTrigger>
        <SheetContent side="right" dir="rtl" className="w-80 max-w-[90vw] gap-0 p-0 [&>button]:start-auto [&>button]:end-2 [&>button]:top-2 [&>button]:size-9 [&>button]:grid [&>button]:place-items-center">
          <SheetHeader className="sr-only">
            <SheetTitle>منوی پنل</SheetTitle>
          </SheetHeader>
          <AdminSidebar
            collapsed={false}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* دکمه collapse سایدبار دسکتاپ — روی صندوق سایدباری نیست که جمع شود. */}
      {!isPos && (
        <div className="hidden lg:block">
          <SidebarCollapseToggle
            collapsed={collapsed}
            onToggle={onToggleCollapse}
          />
        </div>
      )}

      {/* نمایش مسیر بخش فعال در نوار بالا */}
      <React.Suspense fallback={null}>
        <TopbarActiveSectionTrail pathname={pathname} />
      </React.Suspense>

      {/* نوار جستجوی سریع سازمانی (Command Palette Ctrl+K) */}
      <button
        type="button"
        onClick={() => setCommandPaletteOpen(true)}
        className="flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[rgba(118,118,128,0.12)] px-3 text-[12px] text-muted-foreground transition-colors hover:bg-[rgba(118,118,128,0.18)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer dark:bg-[rgba(118,118,128,0.2)]"
        title="جستجوی سریع در کاردو (Ctrl+K)"
      >
        <Search className="size-3.5 shrink-0" />
        <span className="hidden font-medium whitespace-nowrap xl:inline-block">جستجو در کاردو...</span>
        <kbd className="apple-kbd hidden whitespace-nowrap shrink-0 xl:inline-flex">Ctrl K</kbd>
      </button>

      {/* منوی اقدام سریع (+) */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            className="ms-1 h-8 gap-1.5 px-3.5 text-xs font-medium"
            title="ایجاد سریع سند یا عملیات جدید (+)"
          >
            <Plus className="size-3.5 stroke-[2.5]" />
            <span className="hidden sm:inline">ایجاد سریع</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56 text-xs">
          <DropdownMenuItem asChild>
            <Link href="/admin/pos" className="flex items-center gap-2 cursor-pointer">
              <ShoppingCart className="size-3.5 text-primary" />
              <span>فاکتور فروش جدید</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/admin/customers" className="flex items-center gap-2 cursor-pointer">
              <UserPlus className="size-3.5 text-emerald-600" />
              <span>ثبت مشتری جدید</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/admin/wood-industry" className="flex items-center gap-2 cursor-pointer">
              <Scissors className="size-3.5 text-amber-600" />
              <span>سفارش ساخت چوب / MDF</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link
              href="/admin/wood-industry/studio-preview"
              data-testid="quick-create-studio-link"
              className="flex items-center gap-2 cursor-pointer"
            >
              <PencilRuler className="size-3.5 text-sky-600" />
              <span>ورود مستقیم به استودیو طراحی</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/admin/logistics/drivers" className="flex items-center gap-2 cursor-pointer">
              <Truck className="size-3.5 text-blue-600" />
              <span>ثبت راننده و ناوگان</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/admin/chat" className="flex items-center gap-2 cursor-pointer">
              <MessageSquare className="size-3.5 text-purple-600" />
              <span>ارسال پیام سازمانی</span>
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="flex-1" />

      <LiveClock className="hidden xl:flex" />

      {/* پیام‌رسان سازمانی شرکت با نمایش پیام‌های کانال‌ها */}
      {!isPos && <CompanyMessengerBell />}

      {/* مرکز اعلان‌ها و هشدارهای مدیریت — کاملاً برجسته و شاخص */}
      <NotificationBell />

      {/* تمام‌صفحه فقط سرِ صندوق معنا دارد */}
      {isPos && <FullscreenToggle />}

      {/* منوی کاربر: پروفایل، تنظیم تم و اندازه قلم، خروج */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 rounded-full px-1.5 pe-2.5 text-xs font-medium text-foreground hover:bg-[var(--fill-quaternary)]"
            title={user?.fullName ?? "حساب کاربری"}
          >
            <ProfileAvatar
              assetId={user?.avatarAssetId}
              name={user?.fullName || user?.username}
              className="size-6 rounded-full bg-[var(--fill-quaternary)] text-foreground"
              fallbackClassName="text-[11px] font-semibold"
            />
            <span className="hidden max-w-20 truncate text-xs font-medium xl:inline-block xl:max-w-28">
              {user?.fullName || user?.username}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 text-xs p-1.5">
          <DropdownMenuLabel className="p-2 pb-1.5">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold text-foreground">{user?.fullName}</span>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground font-mono">@{user?.username}</span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.2 text-[9.5px] font-bold border",
                    user?.role === "ADMIN"
                      ? "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30"
                      : user?.role === "MANAGER"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                        : user?.role === "SALES"
                          ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                  )}
                >
                  {ROLE_LABELS[user?.role ?? ""] ?? user?.role}
                </span>
              </div>
            </div>
          </DropdownMenuLabel>
          
          <DropdownMenuSeparator />

          <DropdownMenuItem asChild>
            <Link href="/admin/profile" className="flex items-center gap-2.5 p-2 cursor-pointer font-medium rounded-lg">
              <UserCircle className="size-4 text-primary" />
              <span>پروفایل و وظایف من</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/worker" className="flex items-center gap-2.5 p-2 cursor-pointer font-medium rounded-lg">
              <HardHat className="size-4 text-emerald-600" />
              <span>پنل موبایل کارگاه و نصاب</span>
            </Link>
          </DropdownMenuItem>
          
          <ConnectionInfoDialog />

          {/* ── تنظیمات تم و اندازه متن در پروفایل ── */}
          <DropdownMenuSeparator />
          <div className="px-2 py-1.5 text-[10px] font-bold text-muted-foreground">
            ظاهر و خوانایی سیستم
          </div>
          
          <div className="flex items-center justify-between px-2 py-1 rounded-md hover:bg-muted/40 transition-colors">
            <span className="flex items-center gap-2 text-xs font-medium text-foreground">
              <Sun className="size-3.5 text-amber-500 dark:hidden" />
              <Moon className="size-3.5 text-blue-400 hidden dark:inline" />
              <span>حالت روز / شب</span>
            </span>
            <ThemeToggle />
          </div>

          <div className="flex items-center justify-between px-2 py-1 rounded-md hover:bg-muted/40 transition-colors">
            <span className="flex items-center gap-2 text-xs font-medium text-foreground">
              <Type className="size-3.5 text-primary" />
              <span>بزرگ‌نمایی و قلم</span>
            </span>
            <ReadabilityToggle />
          </div>

          <DropdownMenuSeparator />
          
          <DropdownMenuItem
            onClick={handleLogout}
            className="flex items-center gap-2.5 p-2 text-destructive focus:text-destructive cursor-pointer rounded-lg font-bold"
          >
            <LogOut className="size-4" />
            <span>خروج از حساب</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <KardoCommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
      />
    </header>
  );
}
