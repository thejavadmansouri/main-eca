"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BellRing,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pin,
  PinOff,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { licensedNavigation, useInstallationModules } from "@/lib/installation-modules";
import { useAuthStore } from "@/lib/auth-store";
import {
  NAV_SECTIONS,
  WORKSPACE_MODES,
  filterNavByRole,
  filterNavByWorkspaceMode,
  getNavItemNotificationTotals,
  getNavSectionId,
  getNavSectionNotificationTotals,
  resolveActiveNavHref,
  type NavItem,
  type NavSection,
  type WorkspaceMode,
} from "@/lib/nav";
import {
  applySidebarCustomization,
  getCustomSectionColorTheme,
  useSidebarCustomization,
} from "@/lib/sidebar-config";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toFa } from "@/lib/format";
import { useSidebarNotifications } from "@/hooks/use-sidebar-notifications";
import { useRealtimeStore } from "@/lib/realtime-store";
import { MAX_PINNED_ITEMS, useSidebarPins } from "@/lib/sidebar-pins";
import type { SidebarRouteNotifications } from "@/lib/api";

/**
 * سایدبار — macOS Source List پیشرفته.
 *
 * امکانات کلیدی:
 *   ۱. حالت کاری سریع (جامع / کارگاه / فروش / مالی) و فیلتر «فقط بخش‌های اعلان‌دار»
 *   ۲. سنجاق شخصی مسیرهای پرتکرار برای هر کاربر در بالای منو
 *   ۳. بازماندن هوشمند تا ۲ بخش هم‌زمان، خط راهنمای زیرمنو و نشانگر مکان فعال
 *   ۴. منوی شناور (Flyout Popover) روی آیکن سرگروه‌ها در حالت جمع‌شده
 *   ۵. شمارنده‌های عددی زنده برای تک‌تک زیرمنوها و جمع روی هر سربرگ
 */

const SIDEBAR_MODE_KEYS: WorkspaceMode[] = ["ALL", "SHOPFLOOR", "COMMERCIAL", "FINANCE"];
const SIDEBAR_MODE_OPTIONS = WORKSPACE_MODES.filter((m) => SIDEBAR_MODE_KEYS.includes(m.key));

function getCurrentPersianYear(): string {
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
      year: "numeric",
    }).format(new Date());
  } catch {
    return "۱۴۰۵";
  }
}

interface SectionTheme {
  iconBg: string;
  iconColor: string;
}

function getSectionTheme(section: Pick<NavSection, "id" | "title" | "themeKey">): SectionTheme {
  const customTheme = getCustomSectionColorTheme(section.themeKey);
  if (customTheme) return customTheme;

  const { id, title } = section;
  if (id === "sales" || title?.includes("فروش") || title?.includes("بازرگانی") || title?.includes("مشتریان")) {
    return { iconBg: "bg-[var(--apple-blue-tint)]", iconColor: "text-[#0066d6] dark:text-[#409cff]" };
  }
  if (id === "workshop" || title?.includes("کارگاه") || title?.includes("تولید") || title?.includes("ساخت")) {
    return { iconBg: "bg-[var(--apple-orange-tint)]", iconColor: "text-[var(--apple-orange)]" };
  }
  if (id === "inventory" || title?.includes("انبار") || title?.includes("لجستیک")) {
    return { iconBg: "bg-[var(--apple-green-tint)]", iconColor: "text-[var(--apple-green)]" };
  }
  if (id === "finance" || title?.includes("مالی") || title?.includes("حسابداری") || title?.includes("خزانه‌داری")) {
    return { iconBg: "bg-[var(--apple-purple-tint)]", iconColor: "text-[var(--apple-purple)]" };
  }
  if (title?.includes("کاتالوگ") || title?.includes("قیمت")) {
    return { iconBg: "bg-[var(--apple-red-tint)]", iconColor: "text-[var(--apple-red)]" };
  }
  if (id === "hr" || title?.includes("منابع انسانی")) {
    return { iconBg: "bg-[var(--apple-blue-tint)]", iconColor: "text-[var(--apple-teal)]" };
  }
  if (id === "settings" || title?.includes("تنظیمات")) {
    return { iconBg: "bg-[var(--fill-quaternary)]", iconColor: "text-foreground/80" };
  }
  return { iconBg: "bg-[var(--fill-quaternary)]", iconColor: "text-muted-foreground" };
}

function SidebarCountBadge({
  count,
  urgentCount,
  variant = "item",
  isActive = false,
  dataTestId,
}: {
  count: number;
  urgentCount: number;
  variant?: "section" | "item" | "collapsed";
  isActive?: boolean;
  dataTestId?: string;
}) {
  if (count <= 0) return null;
  const label = toFa(count > 999 ? "999+" : count);
  const title = `${toFa(count)} اعلان`;
  const isUrgent = urgentCount > 0;

  if (variant === "collapsed") {
    return (
      <span
        data-testid={dataTestId}
        title={title}
        aria-label={title}
        className={cn(
          "absolute -top-1.5 -start-1.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-black leading-none tabular-nums shadow-xs ring-1 ring-sidebar",
          isUrgent
            ? "bg-rose-600 text-white"
            : "bg-[#0066d6] text-white dark:bg-[#0a84ff]",
        )}
      >
        {label}
      </span>
    );
  }

  if (variant === "section") {
    return (
      <span
        data-testid={dataTestId}
        title={title}
        aria-label={title}
        className={cn(
          "inline-flex h-[20px] min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums shadow-2xs",
          isUrgent
            ? "bg-rose-600 text-white"
            : "bg-[#0066d6] text-white dark:bg-[#0a84ff]",
        )}
      >
        {label}
      </span>
    );
  }

  return (
    <span
      data-testid={dataTestId}
      title={title}
      aria-label={title}
      className={cn(
        "inline-flex h-[19px] min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold tabular-nums",
        isActive
          ? isUrgent
            ? "bg-rose-600 text-white"
            : "bg-primary-foreground/20 text-primary-foreground"
          : isUrgent
            ? "bg-rose-600 text-white"
            : "bg-[var(--apple-blue-tint)] text-[#0066d6] dark:text-[#409cff]",
      )}
    >
      {label}
    </span>
  );
}

const NavLink = React.memo(function NavLink({
  item,
  collapsed,
  isActive,
  nested,
  routes,
  isPinned = false,
  onTogglePin,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  isActive: boolean;
  nested?: boolean;
  routes?: Record<string, SidebarRouteNotifications>;
  isPinned?: boolean;
  onTogglePin?: (href: string) => void;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const totals = getNavItemNotificationTotals(item, routes);
  const badgeTestId = item.href ? `nav-badge-${item.href}` : undefined;
  const linkTitle = totals.count > 0 ? `${item.title} (${toFa(totals.count)} اعلان)` : item.title;

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Link
            href={item.href ?? "#"}
            onClick={onNavigate}
            title={linkTitle}
            aria-current={isActive ? "page" : undefined}
            aria-label={item.title}
            dir="rtl"
            className={cn(
              "group relative mx-auto flex size-10 items-center justify-center rounded-[10px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] select-none",
              isActive
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-foreground/90 hover:bg-[var(--fill-quaternary)]",
            )}
          >
            <span className="relative inline-flex shrink-0 items-center justify-center">
              <Icon
                strokeWidth={isActive ? 2 : 1.75}
                className={cn(
                  "size-4 shrink-0 transition-colors",
                  isActive ? "text-primary-foreground" : "text-muted-foreground group-hover:text-foreground",
                )}
              />
              <SidebarCountBadge
                count={totals.count}
                urgentCount={totals.urgentCount}
                variant="collapsed"
                dataTestId={badgeTestId}
              />
            </span>
          </Link>
        </TooltipTrigger>
        <TooltipContent side="left" sideOffset={8}>
          {linkTitle}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div className="group/item relative flex w-full items-center">
      <Link
        href={item.href ?? "#"}
        onClick={onNavigate}
        title={linkTitle}
        aria-current={isActive ? "page" : undefined}
        dir="rtl"
        className={cn(
          "group relative flex min-w-0 flex-1 items-center gap-2.5 rounded-[8px] px-2.5 py-[0.4rem] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] select-none",
          nested ? "text-[12.5px]" : "text-[13px]",
          onTogglePin && item.href && (isPinned ? "pe-7" : "group-hover/item:pe-7 focus-within:pe-7"),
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
        <span className="flex-1 truncate text-start">{item.title}</span>
        <SidebarCountBadge
          count={totals.count}
          urgentCount={totals.urgentCount}
          variant="item"
          isActive={isActive}
          dataTestId={badgeTestId}
        />
      </Link>

      {onTogglePin && item.href && (
        <button
          type="button"
          onClick={() => onTogglePin(item.href!)}
          aria-label={isPinned ? `حذف سنجاق ${item.title}` : `سنجاق کردن ${item.title}`}
          title={isPinned ? "حذف از سنجاق‌شده‌ها" : "سنجاق به بالای منو"}
          className={cn(
            "absolute end-1 top-1/2 -translate-y-1/2 flex size-5 items-center justify-center rounded-[5px] transition-opacity cursor-pointer",
            isActive
              ? "text-primary-foreground/85 hover:bg-primary-foreground/20 hover:text-primary-foreground"
              : "text-muted-foreground hover:bg-[var(--fill-quaternary)] hover:text-foreground",
            isPinned
              ? "opacity-75 group-hover/item:opacity-100"
              : "opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100",
          )}
        >
          {isPinned ? <PinOff className="size-3" /> : <Pin className="size-3" />}
        </button>
      )}
    </div>
  );
});

const NavGroup = React.memo(function NavGroup({
  item,
  isActive,
  routes,
  pinnedSet,
  onTogglePin,
  onNavigate,
}: {
  item: NavItem;
  isActive: (href: string) => boolean;
  routes?: Record<string, SidebarRouteNotifications>;
  pinnedSet: Set<string>;
  onTogglePin?: (href: string) => void;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const children = item.children ?? [];
  const anyActive = children.some((c) => c.href && isActive(c.href));
  const [open, setOpen] = React.useState(() => anyActive);
  const groupTotals = getNavItemNotificationTotals(item, routes);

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
          "group flex w-full items-center gap-2 rounded-[8px] px-2.5 py-[0.4rem] text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] select-none cursor-pointer",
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
        <SidebarCountBadge
          count={groupTotals.count}
          urgentCount={groupTotals.urgentCount}
          variant="item"
          dataTestId={`nav-group-badge-${item.title}`}
        />
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-200",
            !open && "-rotate-90",
          )}
        />
      </button>

      {open && (
        <div
          className="ms-3 flex flex-col gap-px border-s border-[var(--separator)] ps-1.5 animate-in fade-in-0 slide-in-from-top-1 duration-150"
          role="group"
          aria-label={item.title}
        >
          {children.map((c) => (
            <NavLink
              key={c.href ?? c.title}
              onNavigate={onNavigate}
              item={c}
              collapsed={false}
              nested
              routes={routes}
              isPinned={c.href ? pinnedSet.has(c.href) : false}
              onTogglePin={onTogglePin}
              isActive={c.href ? isActive(c.href) : false}
            />
          ))}
        </div>
      )}
    </div>
  );
});

function NavTree({
  item,
  collapsed,
  isActive,
  routes,
  pinnedSet,
  onTogglePin,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  isActive: (href: string) => boolean;
  routes?: Record<string, SidebarRouteNotifications>;
  pinnedSet: Set<string>;
  onTogglePin?: (href: string) => void;
  onNavigate?: () => void;
}) {
  if (!item.children) {
    return (
      <NavLink
        onNavigate={onNavigate}
        item={item}
        collapsed={collapsed}
        routes={routes}
        isPinned={item.href ? pinnedSet.has(item.href) : false}
        onTogglePin={onTogglePin}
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
            routes={routes}
            isPinned={c.href ? pinnedSet.has(c.href) : false}
            onTogglePin={onTogglePin}
            isActive={c.href ? isActive(c.href) : false}
          />
        ))}
      </>
    );
  }

  return (
    <NavGroup
      item={item}
      isActive={isActive}
      routes={routes}
      pinnedSet={pinnedSet}
      onTogglePin={onTogglePin}
      onNavigate={onNavigate}
    />
  );
}

const SidebarSection = React.memo(function SidebarSection({
  section,
  collapsed,
  isActive,
  isOpen,
  routes,
  pinnedSet,
  onTogglePin,
  onToggle,
  onNavigate,
}: {
  section: NavSection;
  collapsed: boolean;
  isActive: (href: string) => boolean;
  isOpen: boolean;
  routes?: Record<string, SidebarRouteNotifications>;
  pinnedSet: Set<string>;
  onTogglePin?: (href: string) => void;
  onToggle: (title: string, el: HTMLButtonElement | null) => void;
  onNavigate?: () => void;
}) {
  const [flyoutOpen, setFlyoutOpen] = React.useState(false);

  if (section.pinned) {
    return (
      <div className="flex flex-col gap-px">
        {section.items.map((item) => (
          <NavTree
            key={item.href ?? item.title}
            item={item}
            collapsed={collapsed}
            isActive={isActive}
            routes={routes}
            pinnedSet={pinnedSet}
            onTogglePin={onTogglePin}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    );
  }

  const SectionIcon = section.icon;
  const sectionKey = getNavSectionId(section);
  const theme = getSectionTheme(section);
  const sectionTotals = getNavSectionNotificationTotals(section, routes);
  const hasActiveChild = section.items.some(
    (it) =>
      (it.href ? isActive(it.href) : false) ||
      (it.children?.some((c) => (c.href ? isActive(c.href) : false)) ?? false),
  );

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-0.5 pt-1">
        <Popover open={flyoutOpen} onOpenChange={setFlyoutOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              dir="rtl"
              aria-label={section.title}
              title={
                sectionTotals.count > 0
                  ? `${section.title} (${toFa(sectionTotals.count)} اعلان)`
                  : section.title
              }
              className={cn(
                "relative flex size-10 items-center justify-center rounded-[10px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                hasActiveChild
                  ? "bg-primary/15 ring-1 ring-primary/35"
                  : "hover:bg-[var(--fill-quaternary)]",
              )}
            >
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-[7px]",
                  theme.iconBg,
                  theme.iconColor,
                )}
              >
                <SectionIcon className="size-4" strokeWidth={2} />
              </span>
              <SidebarCountBadge
                count={sectionTotals.count}
                urgentCount={sectionTotals.urgentCount}
                variant="collapsed"
                dataTestId={`section-badge-${section.title}`}
              />
            </button>
          </PopoverTrigger>
          <PopoverContent
            side="left"
            align="start"
            sideOffset={10}
            dir="rtl"
            className="w-60 p-2 apple-glass"
          >
            <div className="mb-1.5 flex items-center gap-2 border-b border-[var(--separator)] px-1.5 pb-1.5">
              <span
                className={cn(
                  "flex size-[20px] shrink-0 items-center justify-center rounded-[5px]",
                  theme.iconBg,
                  theme.iconColor,
                )}
              >
                <SectionIcon className="size-3" strokeWidth={2.2} />
              </span>
              <span className="flex-1 truncate text-[12.5px] font-bold text-foreground">
                {section.title}
              </span>
              <SidebarCountBadge
                count={sectionTotals.count}
                urgentCount={sectionTotals.urgentCount}
                variant="section"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              {section.items.map((item) => (
                <NavTree
                  key={item.href ?? item.title}
                  item={item}
                  collapsed={false}
                  isActive={isActive}
                  routes={routes}
                  pinnedSet={pinnedSet}
                  onTogglePin={onTogglePin}
                  onNavigate={() => {
                    setFlyoutOpen(false);
                    onNavigate?.();
                  }}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-px">
      <button
        type="button"
        dir="rtl"
        onClick={(e) => onToggle(sectionKey, e.currentTarget)}
        aria-expanded={isOpen}
        className={cn(
          "group mt-1.5 flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-start transition-colors select-none cursor-pointer hover:bg-[var(--fill-quaternary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
          isOpen && "bg-[var(--fill-quaternary)]/60",
        )}
      >
        {SectionIcon && (
          <span
            className={cn(
              "flex size-[22px] shrink-0 items-center justify-center rounded-[6px]",
              theme.iconBg,
              theme.iconColor,
            )}
          >
            <SectionIcon className="size-3.5" strokeWidth={2.2} />
          </span>
        )}
        <span className="flex-1 truncate text-[13.5px] font-bold tracking-[-0.01em] text-foreground">
          {section.title}
        </span>
        {!isOpen && hasActiveChild && (
          <span
            aria-hidden="true"
            data-testid={`section-active-dot-${section.title}`}
            className="size-1.5 shrink-0 rounded-full bg-primary"
          />
        )}
        <SidebarCountBadge
          count={sectionTotals.count}
          urgentCount={sectionTotals.urgentCount}
          variant="section"
          dataTestId={`section-badge-${section.title}`}
        />
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform duration-200",
            !isOpen && "-rotate-90",
          )}
        />
      </button>

      {isOpen && (
        <div className="ms-3.5 flex flex-col gap-px border-s border-[var(--separator)] ps-1.5 pt-0.5 animate-in fade-in-0 slide-in-from-top-1 duration-150">
          {section.items.map((item) => (
            <NavTree
              key={item.href ?? item.title}
              item={item}
              collapsed={false}
              isActive={isActive}
              routes={routes}
              pinnedSet={pinnedSet}
              onTogglePin={onTogglePin}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
});

function filterItemsByAlerts(
  items: NavItem[],
  routes?: Record<string, SidebarRouteNotifications>,
): NavItem[] {
  const out: NavItem[] = [];
  for (const item of items) {
    if (item.children?.length) {
      const kids = filterItemsByAlerts(item.children, routes);
      if (kids.length) out.push({ ...item, children: kids });
    } else if (getNavItemNotificationTotals(item, routes).count > 0) {
      out.push(item);
    }
  }
  return out;
}

function findItemsByHrefs(sections: NavSection[], hrefs: string[]): NavItem[] {
  const map = new Map<string, NavItem>();
  const walk = (items: NavItem[]) => {
    for (const item of items) {
      if (item.children?.length) walk(item.children);
      else if (item.href) map.set(item.href, item);
    }
  };
  for (const s of sections) walk(s.items);
  return hrefs.map((href) => map.get(href)).filter((it): it is NavItem => !!it);
}

export function AdminSidebar({
  collapsed,
  onNavigate,
  onToggleCollapse,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
}) {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const realtimeStatus = useRealtimeStore((s) => s.status);
  const sidebarNotifsQ = useSidebarNotifications();
  const routes = sidebarNotifsQ.data?.routes;
  const persianYear = React.useMemo(() => getCurrentPersianYear(), []);

  const userKey = user?.id ?? "guest";
  const modeStorageKey = `kardo:sidebar-mode:${userKey}`;

  const [workspaceMode, setWorkspaceMode] = React.useState<WorkspaceMode>("ALL");
  const [onlyAlerts, setOnlyAlerts] = React.useState(false);
  const { pinnedHrefs, pinnedSet, togglePin: handleTogglePin } = useSidebarPins(userKey);
  const { config: sidebarConfig, isCustomized: isSidebarCustomized } =
    useSidebarCustomization(userKey);

  React.useEffect(() => {
    try {
      const rawMode = window.localStorage.getItem(modeStorageKey) as WorkspaceMode | null;
      if (rawMode && SIDEBAR_MODE_KEYS.includes(rawMode)) {
        setWorkspaceMode(rawMode);
      } else {
        setWorkspaceMode("ALL");
      }
    } catch {
      setWorkspaceMode("ALL");
    }
  }, [modeStorageKey]);

  const handleModeChange = React.useCallback(
    (next: WorkspaceMode) => {
      setWorkspaceMode(next);
      try {
        window.localStorage.setItem(modeStorageKey, next);
      } catch {
        /* نادیده */
      }
    },
    [modeStorageKey],
  );

  const modules = useInstallationModules().data?.modules;
  const roleSections = React.useMemo(
    () =>
      licensedNavigation(
        filterNavByRole(NAV_SECTIONS, user?.role, user?.canManageSite, user?.permissions ?? []),
        modules,
      ),
    [user?.role, user?.canManageSite, user?.permissions, modules],
  );

  const customizedSections = React.useMemo(
    () => applySidebarCustomization(roleSections, sidebarConfig),
    [roleSections, sidebarConfig],
  );

  const allRenamedSections = React.useMemo(
    () => applySidebarCustomization(roleSections, sidebarConfig, { includeHidden: true }),
    [roleSections, sidebarConfig],
  );

  const modeSections = React.useMemo(
    () => filterNavByWorkspaceMode(customizedSections, workspaceMode),
    [customizedSections, workspaceMode],
  );

  const totalSidebarAlerts = React.useMemo(
    () =>
      modeSections.reduce(
        (sum, sec) => sum + getNavSectionNotificationTotals(sec, routes).count,
        0,
      ),
    [modeSections, routes],
  );

  const sections = React.useMemo(() => {
    if (!onlyAlerts) return modeSections;
    return modeSections
      .map((sec) => ({
        ...sec,
        items: filterItemsByAlerts(sec.items, routes),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [modeSections, onlyAlerts, routes]);

  const pinnedFavoriteItems = React.useMemo(
    () => findItemsByHrefs(customizedSections, pinnedHrefs),
    [customizedSections, pinnedHrefs],
  );

  const tab = useSearchParams()?.get("tab");
  const activeHref = React.useMemo(
    () => resolveActiveNavHref(pathname, tab, allRenamedSections),
    [pathname, tab, allRenamedSections],
  );
  const isActive = React.useCallback(
    (href: string) => href === activeHref,
    [activeHref],
  );

  // آکاردئون هوشمند: حداکثر ۲ سرگروه هم‌زمان باز می‌مانند تا جابه‌جایی بین دو بخش آسان باشد.
  const [openSections, setOpenSections] = React.useState<string[]>([]);
  const lastAutoOpenedHrefRef = React.useRef<string | undefined>(undefined);

  React.useEffect(() => {
    if (!activeHref || lastAutoOpenedHrefRef.current === activeHref) return;
    const activeSection = customizedSections.find(
      (s) =>
        !s.pinned &&
        s.items.some(
          (it) =>
            (it.href ? isActive(it.href) : false) ||
            (it.children?.some((c) => (c.href ? isActive(c.href) : false)) ?? false),
        ),
    );
    if (activeSection) {
      const key = getNavSectionId(activeSection);
      lastAutoOpenedHrefRef.current = activeHref;
      setOpenSections((prev) =>
        prev.includes(key)
          ? prev
          : [...prev.slice(-1), key],
      );
    }
  }, [activeHref, customizedSections, isActive]);

  const handleToggle = React.useCallback(
    (title: string, buttonEl: HTMLButtonElement | null) => {
      setOpenSections((prev) => {
        if (prev.includes(title)) {
          return prev.filter((t) => t !== title);
        }
        return [...prev.slice(-1), title];
      });
      if (buttonEl && typeof buttonEl.scrollIntoView === "function") {
        window.requestAnimationFrame(() => {
          buttonEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
        });
      }
    },
    [],
  );

  const statusMeta =
    realtimeStatus === "up"
      ? { dot: "bg-emerald-500", label: "اتصال زنده" }
      : realtimeStatus === "connecting"
        ? { dot: "bg-amber-500 animate-pulse", label: "در حال اتصال..." }
        : { dot: "bg-rose-500", label: "آفلاین" };

  return (
    <div className="flex h-full flex-col text-sidebar-foreground">
      {/* برند */}
      <Link
        href="/admin"
        onClick={onNavigate}
        dir="rtl"
        className={cn(
          "flex h-14 shrink-0 items-center gap-2.5 px-3.5 transition-opacity hover:opacity-90",
          collapsed && "justify-center px-2",
        )}
        title="داشبورد مدیریت کاردو"
      >
        <div className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-b from-[#2c2c2e] to-[#1d1d1f] text-[13px] font-bold text-white shadow-sm ring-1 ring-primary/35">
          ک
        </div>
        {!collapsed && (
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-bold tracking-[-0.01em] text-foreground">
                کاردو
              </span>
              <span className="rounded-[5px] bg-[var(--fill-quaternary)] px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                {persianYear}
              </span>
            </div>
            <span className="truncate text-[10.5px] text-muted-foreground">
              مدیریت کارگاه و فروش
            </span>
          </div>
        )}
      </Link>

      {/* کنترل حالت کاری + فیلتر سریع اعلان‌دارها */}
      {!collapsed && roleSections.length > 2 && (
        <div className="shrink-0 space-y-1.5 px-2.5 pb-1.5" dir="rtl">
          <div
            role="tablist"
            aria-label="حالت کاری منو"
            className="grid grid-cols-4 gap-0.5 rounded-[9px] bg-[rgba(118,118,128,0.12)] p-[2px] dark:bg-[rgba(118,118,128,0.2)]"
          >
            {SIDEBAR_MODE_OPTIONS.map((opt) => {
              const active = workspaceMode === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={opt.label}
                  onClick={() => handleModeChange(opt.key)}
                  className={cn(
                    "rounded-[7px] px-1 py-1 text-[11px] font-semibold transition-all duration-150 cursor-pointer",
                    active
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>

          {(totalSidebarAlerts > 0 || onlyAlerts) && (
            <button
              type="button"
              aria-pressed={onlyAlerts}
              onClick={() => setOnlyAlerts((v) => !v)}
              className={cn(
                "flex h-7 w-full items-center justify-between gap-2 rounded-[8px] border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer",
                onlyAlerts
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-[var(--separator)] bg-transparent text-muted-foreground hover:bg-[var(--fill-quaternary)] hover:text-foreground",
              )}
            >
              <span className="flex items-center gap-1.5">
                <BellRing className="size-3 shrink-0" />
                <span>فقط اعلان‌دارها</span>
              </span>
              <span
                className={cn(
                  "inline-flex h-4 min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
                  onlyAlerts
                    ? "bg-primary text-primary-foreground"
                    : "bg-[var(--fill-quaternary)] text-foreground/80",
                )}
              >
                {toFa(totalSidebarAlerts)}
              </span>
            </button>
          )}
        </div>
      )}

      {/* ناوبری */}
      <ScrollArea dir="rtl" className="min-h-0 flex-1">
        <nav className="flex flex-col gap-0.5 px-2 pb-2 pt-0.5" aria-label="منوی اصلی کاردو">
          {!collapsed && !onlyAlerts && pinnedFavoriteItems.length > 0 && (
            <div
              data-testid="sidebar-pinned-favorites"
              className="mb-1.5 flex flex-col gap-px border-b border-[var(--separator)] pb-1.5"
            >
              <div className="px-2 pb-0.5 text-[10.5px] font-bold text-muted-foreground">
                سنجاق‌شده‌ها
              </div>
              {pinnedFavoriteItems.map((item) => (
                <NavLink
                  key={`fav-${item.href}`}
                  item={item}
                  collapsed={false}
                  isActive={item.href ? isActive(item.href) : false}
                  routes={routes}
                  isPinned
                  onTogglePin={handleTogglePin}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          )}

          {sections.length === 0 ? (
            <div className="px-3 py-6 text-center space-y-2">
              <p className="text-[11.5px] text-muted-foreground">
                {onlyAlerts
                  ? "اعلان فعالی در این بخش‌ها نیست."
                  : "هیچ بخشی در منوی سمت راست فعال نیست."}
              </p>
              {!onlyAlerts && !collapsed && (
                <Link
                  href="/admin/settings?tab=sidebar"
                  onClick={onNavigate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-[var(--fill-quaternary)]"
                >
                  <Settings className="size-3.5 text-primary" />
                  <span>مدیریت و نصب منوها</span>
                </Link>
              )}
            </div>
          ) : (
            sections.map((section, index) => {
              const secKey = getNavSectionId(section);
              return (
                <SidebarSection
                  key={`${secKey}-${index}`}
                  section={section}
                  collapsed={collapsed}
                  isActive={isActive}
                  isOpen={
                    section.pinned ||
                    onlyAlerts ||
                    openSections.includes(secKey)
                  }
                  routes={routes}
                  pinnedSet={pinnedSet}
                  onTogglePin={!collapsed ? handleTogglePin : undefined}
                  onToggle={handleToggle}
                  onNavigate={onNavigate}
                />
              );
            })
          )}
        </nav>
      </ScrollArea>

      {/* نوار وضعیت زنده، دکمه شخصی‌سازی منو و میانبر جمع‌کردن */}
      <div
        dir="rtl"
        className={cn(
          "flex shrink-0 items-center border-t border-[var(--separator)] px-3 py-2",
          collapsed ? "flex-col justify-center gap-1.5 px-2" : "justify-between gap-2",
        )}
      >
        <div
          className="flex items-center gap-2 text-[11px] text-muted-foreground"
          title={statusMeta.label}
        >
          <span className={cn("size-2 shrink-0 rounded-full", statusMeta.dot)} />
          {!collapsed && <span className="font-medium">{statusMeta.label}</span>}
        </div>

        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href="/admin/settings?tab=sidebar"
                onClick={onNavigate}
                data-testid="sidebar-customize-button"
                aria-label="شخصی‌سازی منوی سمت راست"
                title="شخصی‌سازی منوی سمت راست"
                className="relative flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--fill-quaternary)] hover:text-foreground"
              >
                <Settings className="size-3.5" />
                {isSidebarCustomized && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 end-1 size-1.5 rounded-full bg-primary"
                  />
                )}
              </Link>
            </TooltipTrigger>
            <TooltipContent side="left" sideOffset={8}>
              شخصی‌سازی منوی سمت راست
            </TooltipContent>
          </Tooltip>
        ) : (
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/admin/settings?tab=sidebar"
                  onClick={onNavigate}
                  data-testid="sidebar-customize-button"
                  aria-label="شخصی‌سازی منوی سمت راست"
                  title="شخصی‌سازی و مدیریت منوها"
                  className="relative flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--fill-quaternary)] hover:text-foreground"
                >
                  <Settings className="size-3.5" />
                  {isSidebarCustomized && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1 end-1 size-1.5 rounded-full bg-primary"
                    />
                  )}
                </Link>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6}>
                شخصی‌سازی منوی سمت راست
              </TooltipContent>
            </Tooltip>
            <kbd className="rounded bg-[var(--fill-quaternary)] px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">
              Ctrl B
            </kbd>
            {onToggleCollapse && (
              <SidebarCollapseToggle collapsed={collapsed} onToggle={onToggleCollapse} />
            )}
          </div>
        )}
      </div>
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
      title={collapsed ? "باز کردن منو (Ctrl+B)" : "جمع کردن منو (Ctrl+B)"}
    >
      {collapsed ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
    </Button>
  );
}
