"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { licensedPage, useInstallationModules } from "@/lib/installation-modules";
import { useAuthStore } from "@/lib/auth-store";
import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { AdminTopbar } from "@/components/layout/admin-topbar";
import { SectionNotificationsBanner } from "@/components/layout/section-notifications-banner";
import { LoadingState } from "@/components/states";
import { cn } from "@/lib/utils";
import { ConnectionBanner } from "@/components/connection-banner";
import { canAccessAdmin, isSalesFocused } from "@/lib/nav";
import { CartsProvider } from "@/app/admin/pos/_lib/carts-context";
import { FloatingStudioAgent } from "@/components/studio-agent/FloatingStudioAgent";

const SIDEBAR_WIDTH_STORAGE_KEY = "kardo:sidebar-width";
const SIDEBAR_COLLAPSED_WIDTH = 72;
const SIDEBAR_MIN_WIDTH = 240;
const SIDEBAR_DEFAULT_WIDTH = 296;
const SIDEBAR_MAX_WIDTH = 420;

function clampSidebarWidth(value: number, maxWidth = SIDEBAR_MAX_WIDTH): number {
  return Math.round(Math.min(maxWidth, Math.max(SIDEBAR_MIN_WIDTH, value)));
}

const STAFF_SELF_SERVICE_TITLES: ReadonlyArray<{ prefix: string; title: string }> = [
  { prefix: "/admin/chat", title: "پیام‌رسان و گروه‌های پروژه" },
  { prefix: "/admin/inbox", title: "کارتابل و دبیرخانه" },
  { prefix: "/admin/notifications", title: "تابلو و مرکز اعلان‌ها" },
  { prefix: "/admin/profile", title: "پروفایل و درخواست‌های من" },
];

function matchStaffSelfServiceTitle(pathname: string): string | null {
  for (const entry of STAFF_SELF_SERVICE_TITLES) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      return entry.title;
    }
  }
  return null;
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const license = useInstallationModules();
  const router = useRouter();
  const pathname = usePathname();
  const isPos = pathname === "/admin/pos";
  const isChat = pathname === "/admin/chat";
  const staffSelfServiceTitle = matchStaffSelfServiceTitle(pathname);
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const staffBlocked = !!user && !canAccessAdmin(user) && !staffSelfServiceTitle;
  const isStaffSelfServiceOnly = !!staffSelfServiceTitle && !!user && !canAccessAdmin(user);
  const [hydrated, setHydrated] = React.useState(false);
  /**
   * برای فروشنده، پنل یک ابزار فروش است نه پنل مدیریت.
   *
   * سایدبار روی ویندوزِ پیشخوان فقط عرض می‌گیرد و حواس را پرت می‌کند، پس
   * پیش‌فرض جمع است. باز کردنش ممکن است — قفل نیست، فقط از سر راه کنار رفته.
   */
  const [collapsed, setCollapsed] = React.useState(false);
  const [appliedRoleDefault, setAppliedRoleDefault] = React.useState(false);
  const [sidebarWidth, setSidebarWidth] = React.useState<number>(SIDEBAR_DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = React.useState(false);
  const sidebarWidthRef = React.useRef(sidebarWidth);
  const resizeCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    sidebarWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  React.useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);

  const persistSidebarWidth = React.useCallback((next: number) => {
    const clamped = clampSidebarWidth(next);
    sidebarWidthRef.current = clamped;
    setSidebarWidth(clamped);
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(clamped));
    } catch {
      /* نادیده گرفتن خطای ذخیره‌سازی */
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      const saved = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          const clamped = clampSidebarWidth(parsed);
          sidebarWidthRef.current = clamped;
          setSidebarWidth(clamped);
        }
      }
    } catch {
      /* نادیده گرفتن خطای ذخیره‌سازی */
    }
  }, [hydrated]);

  const handleResizePointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      resizeCleanupRef.current?.();

      const startX = e.clientX;
      const startWidth = sidebarWidthRef.current;
      const viewportCap =
        typeof window !== "undefined" && window.innerWidth > 0
          ? Math.floor(window.innerWidth * 0.45)
          : SIDEBAR_MAX_WIDTH;
      const effectiveMax = Math.max(
        SIDEBAR_MIN_WIDTH,
        Math.min(SIDEBAR_MAX_WIDTH, viewportCap),
      );

      setIsResizing(true);
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const handlePointerMove = (moveEvent: PointerEvent) => {
        // در چیدمان راست‌به‌چپ، سایدبار به لبهٔ راست چسبیده؛ با کشیدن به چپ عرض افزایش می‌یابد
        const delta = startX - moveEvent.clientX;
        const next = clampSidebarWidth(startWidth + delta, effectiveMax);
        sidebarWidthRef.current = next;
        setSidebarWidth(next);
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerEnd);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setIsResizing(false);
        resizeCleanupRef.current = null;
      };

      const handlePointerEnd = () => {
        cleanup();
        try {
          window.localStorage.setItem(
            SIDEBAR_WIDTH_STORAGE_KEY,
            String(sidebarWidthRef.current),
          );
        } catch {
          /* نادیده گرفتن خطای ذخیره‌سازی */
        }
      };

      resizeCleanupRef.current = cleanup;
      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
    },
    [],
  );

  const handleResizeDoubleClick = React.useCallback(() => {
    persistSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
  }, [persistSidebarWidth]);

  const handleResizeKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 32 : 16;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        persistSidebarWidth(sidebarWidthRef.current + step);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        persistSidebarWidth(sidebarWidthRef.current - step);
      } else if (e.key === "Home") {
        e.preventDefault();
        persistSidebarWidth(SIDEBAR_MIN_WIDTH);
      } else if (e.key === "End") {
        e.preventDefault();
        persistSidebarWidth(SIDEBAR_MAX_WIDTH);
      }
    },
    [persistSidebarWidth],
  );

  React.useEffect(() => {
    if (!hydrated || appliedRoleDefault || !role) return;
    try {
      const saved = window.localStorage.getItem("kardo:sidebar-collapsed");
      if (saved === "true" || saved === "false") {
        setCollapsed(saved === "true");
        setAppliedRoleDefault(true);
        return;
      }
    } catch {
      /* نادیده گرفتن خطای ذخیره‌سازی */
    }
    if (isSalesFocused(role)) setCollapsed(true);
    setAppliedRoleDefault(true);
  }, [hydrated, role, appliedRoleDefault]);

  const toggleCollapsed = React.useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("kardo:sidebar-collapsed", String(next));
      } catch {
        /* نادیده گرفتن خطای ذخیره‌سازی */
      }
      return next;
    });
  }, []);

  React.useEffect(() => {
    if (!hydrated || isPos) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b") {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
          return;
        }
        e.preventDefault();
        toggleCollapsed();
      }
    };
    const onFocusToggle = () => toggleCollapsed();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("kardo:toggle-sidebar-collapse", onFocusToggle);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("kardo:toggle-sidebar-collapse", onFocusToggle);
    };
  }, [hydrated, isPos, toggleCollapsed]);

  React.useEffect(() => {
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    if (!token) {
      router.replace("/login");
      return;
    }
    if (staffBlocked) {
      router.replace("/worker");
    }
  }, [hydrated, token, staffBlocked, router]);

  /*
   * صفحه‌های چاپ، پوسته‌ی پنل را اصلاً نمی‌گیرند.
   *
   * در App Router لایه‌ی فرزند نمی‌تواند لایه‌ی والد را حذف کند، پس نوار بالا و
   * سایدبار روی برگه‌ی چاپی هم می‌آمدند — و روی کاغذ چاپ می‌شدند. پنهان‌کردنشان
   * با CSS هم فضای مرده و صفحه‌ی دوم می‌ساخت. اینجا از ریشه رندر نمی‌شوند.
   *
   * بررسی نشست سرِ جایش می‌ماند: برگه‌ی چاپ هم بدون ورود باز نمی‌شود.
   */
  const isPrint = pathname.startsWith("/admin/print");

  if (!hydrated || !token || staffBlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingState label="در حال بررسی نشست..." />
      </div>
    );
  }

  const content = licensedPage(pathname,license.data?.modules) ? children :
    <p role="status" className="p-5">{license.isLoading ? "در حال بررسی مجوز…" : license.isError ? "دریافت وضعیت مجوز ناموفق بود." : "این بخش در قرارداد فعال شرکت وجود ندارد."}</p>;
  if (isPrint) return <>{content}</>;

  const showFloatingStudioAgent =
    Boolean(user) &&
    ["ADMIN", "MANAGER", "STAFF", "SALES"].includes(String(role ?? "").toUpperCase()) &&
    licensedPage("/admin/wood-industry", license.data?.modules);

  return (
    <CartsProvider>
    <div className={cn("flex bg-background", isChat ? "h-dvh overflow-hidden" : "min-h-screen")}>
      {/*
        سایدبار ثابت سمت راست (RTL: اولین فرزند flex در راست قرار می‌گیرد).

        روی صندوق اصلاً رندر نمی‌شود. صندوق یک ابزارِ تمام‌صفحه است، نه یک صفحه
        داخل پنل: هر پیکسلی که سایدبار می‌گیرد یعنی یک ردیف کالای کم‌تر در سبد.
        دسترسی به منو از دست نمی‌رود — دکمه‌ی «منو» در نوار بالا آن را به‌صورت
        روکش باز می‌کند.
      */}
      {!isPos && !isStaffSelfServiceOnly && (
        <aside
          dir="rtl"
          data-testid="admin-sidebar-aside"
          style={{ width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth }}
          className={cn(
            /* border-e = لبه‌ی رو به محتوا (چپِ فیزیکی وقتی منو راست است) */
            "sticky top-0 hidden h-screen shrink-0 border-e border-sidebar-border bg-sidebar backdrop-blur-2xl backdrop-saturate-150 lg:block",
            !isResizing && "transition-[width] duration-200",
          )}
        >
          <AdminSidebar collapsed={collapsed} onToggleCollapse={toggleCollapsed} />
          {!collapsed && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="تغییر عرض منوی کناری"
              aria-valuemin={SIDEBAR_MIN_WIDTH}
              aria-valuemax={SIDEBAR_MAX_WIDTH}
              aria-valuenow={sidebarWidth}
              tabIndex={0}
              data-testid="sidebar-resize-handle"
              title="برای تغییر عرض بکشید (دوبار کلیک برای عرض پیش‌فرض)"
              onPointerDown={handleResizePointerDown}
              onDoubleClick={handleResizeDoubleClick}
              onKeyDown={handleResizeKeyDown}
              className={cn(
                "group/resize absolute inset-y-0 -end-1.5 z-20 hidden w-3 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none lg:flex",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-full w-[2px] rounded-full transition-colors duration-150",
                  isResizing
                    ? "bg-primary"
                    : "bg-transparent group-hover/resize:bg-primary/60 group-focus-visible/resize:bg-primary",
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute top-1/2 -translate-y-1/2 h-9 w-1 rounded-full transition-all duration-150",
                  isResizing
                    ? "scale-y-110 bg-primary opacity-100"
                    : "bg-muted-foreground/45 opacity-0 group-hover/resize:opacity-100 group-focus-visible/resize:opacity-100",
                )}
              />
            </div>
          )}
        </aside>
      )}

      {/* محتوای اصلی */}
      <div className={cn("flex min-w-0 flex-1 flex-col", isChat && "min-h-0")}>
        {/* بالاتر از نوار بالا می‌نشیند: وقتی سرور نیست، این اولین چیزی است
            که باید دیده شود. */}
        <ConnectionBanner />

        {isStaffSelfServiceOnly ? (
          <header
            dir="rtl"
            className="flex h-12 shrink-0 items-center justify-between border-b border-border/80 bg-card px-4"
          >
            <Link
              href="/worker"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
            >
              <ArrowRight className="size-3.5" />
              <span>بازگشت به پنل پرسنل</span>
            </Link>
            <span className="text-xs font-bold text-muted-foreground">
              {staffSelfServiceTitle}
            </span>
          </header>
        ) : (
          <AdminTopbar
            collapsed={collapsed}
            onToggleCollapse={toggleCollapsed}
          />
        )}
        {/*
          صندوق فروش و پیام‌رسان سازمانی خودشان ارتفاع کامل را مدیریت می‌کنند
          و padding بیرونی از ارتفاعِ در دسترسشان کم می‌کند.
        */}
        <main className={cn("flex-1 min-h-0", (isPos || isChat) ? "p-0 overflow-hidden" : "px-4 py-4 sm:px-6 sm:py-5")}>
          {!isPos && !isChat && (
            <React.Suspense fallback={null}>
              <SectionNotificationsBanner />
            </React.Suspense>
          )}
          <div
            data-section-printable="true"
            className={cn((isPos || isChat) && "flex h-full min-h-0 flex-1 flex-col")}
          >
            {content}
          </div>
        </main>
      </div>
      {showFloatingStudioAgent && <FloatingStudioAgent />}
    </div>
    </CartsProvider>
  );
}
