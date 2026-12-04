"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { licensedNavigation, useInstallationModules } from "@/lib/installation-modules";
import { useAuthStore } from "@/lib/auth-store";
import {
  NAV_SECTIONS,
  filterNavByRole,
  type NavItem,
  type NavSection,
} from "@/lib/nav";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ROLE_LABELS } from "@/lib/format";
import { openCommandPalette } from "@/components/command-palette";

/**
 * سایدبار — macOS Source List.
 *
 * قواعد HIG که این‌جا اعمال شده‌اند:
 *   ۱. یک اکسنت. همه‌ی آیتم‌های فعال آبیِ سیستم‌اند، نه هر بخش یک رنگ. رنگِ
 *      بخش‌ها فقط در آیکنِ کوچکِ سرگروه می‌ماند (راهنمای بصری، نه برند).
 *   ۲. ارتفاعِ ردیف ۳۰px، فونت ۱۳px وزن ۵۰۰. ردیفِ فعال یک قرصِ آبی با متنِ
 *      سفید است — همان چیزی که در Finder و Mail می‌بینید.
 *   ۳. برچسبِ بخش‌ها کوچک، کم‌رنگ و بدون آیکنِ جیغ. سلسله‌مراتب از فاصله و
 *      اندازه می‌آید، نه از کادر و سایه.
 */

interface SectionTheme {
  iconBg: string;
  iconColor: string;
}

function getSectionTheme(title: string): SectionTheme {
  if (title?.includes("بازرگانی") || title?.includes("مشتریان")) {
    return { iconBg: "bg-[var(--apple-blue-tint)]", iconColor: "text-primary" };
  }
  if (title?.includes("کارگاه") || title?.includes("ساخت")) {
    return { iconBg: "bg-[var(--apple-orange-tint)]", iconColor: "text-[var(--apple-orange)]" };
  }
  if (title?.includes("انبار") || title?.includes("لجستیک")) {
    return { iconBg: "bg-[var(--apple-green-tint)]", iconColor: "text-[var(--apple-green)]" };
  }
  if (title?.includes("حسابداری") || title?.includes("خزانه‌داری")) {
    return { iconBg: "bg-[var(--apple-purple-tint)]", iconColor: "text-[var(--apple-purple)]" };
  }
  if (title?.includes("کاتالوگ") || title?.includes("قیمت")) {
    return { iconBg: "bg-[var(--apple-red-tint)]", iconColor: "text-[var(--apple-red)]" };
  }
  if (title?.includes("منابع انسانی")) {
    return { iconBg: "bg-[var(--apple-blue-tint)]", iconColor: "text-[var(--apple-teal)]" };
  }
  return { iconBg: "bg-[var(--fill-quaternary)]", iconColor: "text-muted-foreground" };
}

function getRoleBadgeStyle(role?: string) {
  switch (role) {
    case "ADMIN":
      return "bg-[var(--apple-purple-tint)] text-[var(--apple-purple)]";
    case "MANAGER":
      return "bg-[var(--apple-orange-tint)] text-[var(--apple-orange)]";
    case "SALES":
      return "bg-[var(--apple-blue-tint)] text-primary";
    case "ACCOUNTANT":
      return "bg-[var(--apple-blue-tint)] text-[var(--apple-indigo)]";
    default:
      return "bg-[var(--apple-green-tint)] text-[var(--apple-green)]";
  }
}

function NavLink({
  item,
  collapsed,
  isActive,
  nested,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  isActive: boolean;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href ?? "#"}
      onClick={onNavigate}
      title={item.title}
      aria-current={isActive ? "page" : undefined}
      aria-label={collapsed ? item.title : undefined}
      dir="rtl"
      className={cn(
        "group relative flex w-full items-center rounded-[8px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] select-none",
        collapsed ? "justify-center p-2" : "gap-2.5 px-2.5 py-[0.4rem]",
        nested && !collapsed ? "text-[12.5px]" : "text-[13px]",
        isActive
          ? "bg-primary text-primary-foreground"
          : "text-foreground/90 hover:bg-[var(--fill-quaternary)]",
      )}
    >
      <Icon
        strokeWidth={isActive ? 2 : 1.75}
        className={cn(
          "size-4 shrink-0 transition-colors",
          nested && "size-3.5",
          isActive ? "text-primary-foreground" : "text-muted-foreground group-hover:text-foreground",
        )}
      />
      {!collapsed && <span className="flex-1 truncate text-start">{item.title}</span>}
    </Link>
  );
}

function NavGroup({
  item,
  isActive,
  onNavigate,
}: {
  item: NavItem;
  isActive: (href: string) => boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const children = item.children ?? [];
  const anyActive = children.some((c) => c.href && isActive(c.href));
  const [open, setOpen] = React.useState(() => anyActive);

  React.useEffect(() => {
    if (anyActive) setOpen(true);
  }, [anyActive]);

  return (
    <div className="flex flex-col gap-px">
      <button
        type="button"
        dir="rtl"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          "group flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-[0.4rem] text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] select-none cursor-pointer",
          anyActive
            ? "text-foreground"
            : "text-foreground/90 hover:bg-[var(--fill-quaternary)]",
        )}
      >
        <Icon
          strokeWidth={1.75}
          className={cn(
            "size-4 shrink-0",
            anyActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
          )}
        />
        <span className="flex-1 truncate text-start">{item.title}</span>
        <ChevronDown
          className={cn(
            "ms-auto size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-200",
            !open && "-rotate-90",
          )}
        />
      </button>

      {open && (
        <div className="flex flex-col gap-px ps-4" role="group" aria-label={item.title}>
          {children.map((c) => (
            <NavLink
              key={c.href ?? c.title}
              onNavigate={onNavigate}
              item={c}
              collapsed={false}
              nested
              isActive={c.href ? isActive(c.href) : false}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function NavTree({
  item,
  collapsed,
  isActive,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  isActive: (href: string) => boolean;
  onNavigate?: () => void;
}) {
  if (!item.children) {
    return (
      <NavLink
        onNavigate={onNavigate}
        item={item}
        collapsed={collapsed}
        isActive={item.href ? isActive(item.href) : false}
      />
    );
  }

  if (collapsed) {
    return (
      <>
        {item.children.map((c) => (
          <NavLink
            key={c.href ?? c.title}
            onNavigate={onNavigate}
            item={c}
            collapsed
            isActive={c.href ? isActive(c.href) : false}
          />
        ))}
      </>
    );
  }

  return <NavGroup item={item} isActive={isActive} onNavigate={onNavigate} />;
}

function SidebarSection({
  section,
  collapsed,
  isActive,
  isOpen,
  onToggle,
  onNavigate,
}: {
  section: NavSection;
  collapsed: boolean;
  isActive: (href: string) => boolean;
  isOpen: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  if (section.pinned) {
    return (
      <div className="flex flex-col gap-px">
        {section.items.map((item) => (
          <NavTree
            key={item.href ?? item.title}
            item={item}
            collapsed={collapsed}
            isActive={isActive}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    );
  }

  if (collapsed) {
    return (
      <div className="flex flex-col gap-px">
        <div className="mx-auto my-1.5 h-px w-5 rounded-full bg-[var(--separator)]" />
        {section.items.map((item) => (
          <NavTree
            key={item.href ?? item.title}
            item={item}
            collapsed
            isActive={isActive}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    );
  }

  const SectionIcon = section.icon;
  const theme = getSectionTheme(section.title);

  return (
    <div className="flex flex-col gap-px">
      <button
        type="button"
        dir="rtl"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="group flex w-full items-center gap-2.5 rounded-[8px] px-2 pb-1 pt-3 text-start transition-colors select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
      >
        {SectionIcon && (
          <span
            className={cn(
              "flex size-[18px] shrink-0 items-center justify-center rounded-[5px]",
              theme.iconBg,
              theme.iconColor,
            )}
          >
            <SectionIcon className="size-2.5" strokeWidth={2.4} />
          </span>
        )}
        <span className="flex-1 text-[11px] font-semibold tracking-[0.01em] text-muted-foreground group-hover:text-foreground/80">
          {section.title}
        </span>
        <ChevronDown
          className={cn(
            "size-3 shrink-0 text-muted-foreground/60 transition-transform duration-200",
            !isOpen && "-rotate-90",
          )}
        />
      </button>

      {isOpen && (
        <div className="flex flex-col gap-px">
          {section.items.map((item) => (
            <NavTree
              key={item.href ?? item.title}
              item={item}
              collapsed={false}
              isActive={isActive}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminSidebar({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const modules = useInstallationModules().data?.modules;
  const sections = React.useMemo(
    () =>
      licensedNavigation(
        filterNavByRole(NAV_SECTIONS, user?.role, user?.canManageSite, user?.permissions ?? []),
        modules,
      ),
    [user?.role, user?.canManageSite, user?.permissions, modules],
  );

  const tab = useSearchParams()?.get("tab");
  const activeHref = React.useMemo(() => {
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
    const woodContractsTabs = ["contracts", "tools", "paint"];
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
    return links
      .filter(
        (item) =>
          item.href &&
          (item.href === pathname ||
            (item.href !== "/admin" && pathname.startsWith(item.href + "/"))),
      )
      .sort((a, b) => b.href!.length - a.href!.length)[0]?.href;
  }, [pathname, tab, sections]);
  const isActive = React.useCallback(
    (href: string) => href === activeHref,
    [activeHref],
  );

  // آکاردئون: همیشه فقط یک سرگروه باز است (رفتار Source List مک).
  const [openSectionTitle, setOpenSectionTitle] = React.useState<string | null>(null);

  React.useEffect(() => {
    const activeSection = sections.find(
      (s) =>
        !s.pinned &&
        s.items.some(
          (it) =>
            (it.href ? isActive(it.href) : false) ||
            (it.children?.some((c) => (c.href ? isActive(c.href) : false)) ?? false),
        ),
    );
    if (activeSection) setOpenSectionTitle(activeSection.title);
  }, [pathname, sections, isActive]);

  const handleToggle = (title: string) => {
    setOpenSectionTitle((prev) => (prev === title ? null : title));
  };

  return (
    <div className="flex h-full flex-col text-sidebar-foreground">
      {/* برند */}
      <div
        dir="rtl"
        className={cn(
          "flex h-14 shrink-0 items-center gap-2.5 px-3.5",
          collapsed && "justify-center px-2",
        )}
      >
        <div className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-b from-[#2c2c2e] to-[#1d1d1f] text-[13px] font-bold text-white shadow-sm">
          ک
        </div>
        {!collapsed && (
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-bold tracking-[-0.01em] text-foreground">
                کاردو
              </span>
              <span className="rounded-[5px] bg-[var(--fill-quaternary)] px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                ۱۴۰۵
              </span>
            </div>
            <span className="truncate text-[10.5px] text-muted-foreground">
              مدیریت کارگاه و فروش
            </span>
          </div>
        )}
      </div>

      {/* جستجوی سراسری (Spotlight) */}
      <div className="shrink-0 px-2.5 pb-1" dir="rtl">
        {!collapsed ? (
          <button
            type="button"
            onClick={openCommandPalette}
            className="flex w-full items-center gap-2 rounded-[9px] bg-[rgba(118,118,128,0.12)] px-2.5 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-[rgba(118,118,128,0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] cursor-pointer select-none dark:bg-[rgba(118,118,128,0.2)]"
            title="جستجوی سریع (Ctrl+K)"
          >
            <Search className="size-3.5 shrink-0" />
            <span className="flex-1 text-start">جستجو...</span>
            <span className="apple-kbd">Ctrl K</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={openCommandPalette}
            title="جستجوی سریع (Ctrl+K)"
            className="mx-auto flex size-8 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-[var(--fill-quaternary)] hover:text-foreground cursor-pointer"
          >
            <Search className="size-4" />
          </button>
        )}
      </div>

      {/* ناوبری */}
      <ScrollArea dir="rtl" className="min-h-0 flex-1">
        <nav className="flex flex-col gap-0.5 px-2 pb-2 pt-1" aria-label="منوی اصلی کاردو">
          {sections.map((section, index) => (
            <SidebarSection
              key={`${section.title || "pinned"}-${index}`}
              section={section}
              collapsed={collapsed}
              isActive={isActive}
              isOpen={section.pinned || openSectionTitle === section.title}
              onToggle={() => handleToggle(section.title)}
              onNavigate={onNavigate}
            />
          ))}
        </nav>
      </ScrollArea>

      {/* فوتر کاربر */}
      {!collapsed && user ? (
        <div className="shrink-0 border-t border-[var(--separator)] p-2.5" dir="rtl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--fill-quaternary)] text-[12px] font-semibold text-foreground">
                {(user.fullName ?? user.username).charAt(0)}
              </div>
              <div className="min-w-0 text-start">
                <p className="truncate text-[12px] font-semibold text-foreground">
                  {user.fullName || user.username}
                </p>
                <span
                  className={cn(
                    "inline-block max-w-full truncate rounded-[5px] px-1.5 py-px text-[9.5px] font-semibold",
                    getRoleBadgeStyle(user.role),
                  )}
                >
                  {ROLE_LABELS[user.role] ?? user.role}
                </span>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => logout()}
              title="خروج از حساب"
              className="size-7 shrink-0 rounded-full text-muted-foreground hover:bg-[var(--apple-red-tint)] hover:text-destructive"
            >
              <LogOut className="size-3.5" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function SidebarCollapseToggle({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onToggle}
      className="size-7 shrink-0 rounded-full text-muted-foreground hover:bg-[var(--fill-quaternary)] hover:text-foreground"
      title={collapsed ? "باز کردن منو" : "جمع کردن منو"}
    >
      {collapsed ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
    </Button>
  );
}
