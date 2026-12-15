"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  Check,
  ChevronDown,
  ExternalLink,
  EyeOff,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth-store";
import { licensedNavigation, useInstallationModules } from "@/lib/installation-modules";
import {
  NAV_SECTIONS,
  filterNavByRole,
  resolveActiveNavHref,
  type NavSection,
} from "@/lib/nav";
import {
  dismissSidebarAlerts,
  hideSystemAlertGlobally,
  markNotificationAsRead,
  type SidebarNotificationSeverity,
} from "@/lib/api";
import { faDateTime, toFa } from "@/lib/format";
import { useSidebarNotifications } from "@/hooks/use-sidebar-notifications";
import { useToast } from "@/hooks/use-toast";

const SEVERITY_META: Record<
  SidebarNotificationSeverity,
  { label: string; badgeClass: string }
> = {
  URGENT: {
    label: "فوری",
    badgeClass:
      "border-[var(--apple-red)]/25 bg-[var(--apple-red-tint)] text-[var(--apple-red)]",
  },
  WARNING: {
    label: "هشدار",
    badgeClass:
      "border-[var(--apple-orange)]/25 bg-[var(--apple-orange-tint)] text-[var(--apple-orange)]",
  },
  TASK: {
    label: "وظیفه",
    badgeClass:
      "border-[var(--apple-purple)]/25 bg-[var(--apple-purple-tint)] text-[var(--apple-purple)]",
  },
  INFO: {
    label: "اطلاع",
    badgeClass:
      "border-[var(--apple-blue)]/25 bg-[var(--apple-blue-tint)] text-[var(--apple-blue)]",
  },
};

function findNavTitle(sections: NavSection[], href: string | undefined): string | null {
  if (!href) return null;
  for (const sec of sections) {
    for (const item of sec.items) {
      if (item.href === href) return item.title;
      if (item.children) {
        const child = item.children.find((c) => c.href === href);
        if (child) return child.title;
      }
    }
  }
  return null;
}

export function SectionNotificationsBanner() {
  const pathname = usePathname();
  const tab = useSearchParams()?.get("tab");
  const user = useAuthStore((s) => s.user);
  const modules = useInstallationModules().data?.modules;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data } = useSidebarNotifications();

  const [expanded, setExpanded] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);

  const sections = React.useMemo(
    () =>
      licensedNavigation(
        filterNavByRole(NAV_SECTIONS, user?.role, user?.canManageSite, user?.permissions ?? []),
        modules,
      ),
    [user?.role, user?.canManageSite, user?.permissions, modules],
  );

  const activeHref = React.useMemo(
    () => resolveActiveNavHref(pathname, tab, sections),
    [pathname, tab, sections],
  );

  React.useEffect(() => {
    setExpanded(false);
    setShowAll(false);
  }, [activeHref]);

  const invalidateNotificationQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
    queryClient.invalidateQueries({ queryKey: ["global-hidden-alerts"] });
    queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    queryClient.invalidateQueries({ queryKey: ["notifications-center"] });
    queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
  };

  const canManageGlobalAlerts =
    user?.role === "ADMIN" ||
    user?.role === "MANAGER" ||
    Boolean(user?.permissions?.includes("*")) ||
    Boolean(user?.permissions?.includes("notifications:manage"));

  const markReadMut = useMutation({
    mutationFn: markNotificationAsRead,
    onSuccess: invalidateNotificationQueries,
  });

  const dismissOneMut = useMutation({
    mutationFn: (alertId: string) => dismissSidebarAlerts({ alertIds: [alertId] }),
    onSuccess: invalidateNotificationQueries,
  });

  const globalHideOneMut = useMutation({
    mutationFn: (item: { id: string; title: string; route?: string }) =>
      hideSystemAlertGlobally({
        alertKey: item.id,
        title: item.title,
        route: item.route,
      }),
    onSuccess: () => {
      invalidateNotificationQueries();
      toast({ title: "هشدار به‌صورت سراسری پنهان شد" });
    },
    onError: (e: any) =>
      toast({
        title: "پنهان‌سازی سراسری ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const dismissRouteMut = useMutation({
    mutationFn: (route: string) => dismissSidebarAlerts({ route }),
    onSuccess: () => {
      invalidateNotificationQueries();
      toast({ title: "اعلان‌های این بخش پاک شد" });
    },
  });

  if (pathname === "/admin/pos" || pathname === "/admin/chat") {
    return null;
  }

  const routeData = activeHref ? data?.routes?.[activeHref] : undefined;
  if (!routeData || routeData.count <= 0) {
    return null;
  }

  const sectionTitle = findNavTitle(sections, activeHref) ?? "این بخش";
  const hasUrgent = routeData.urgentCount > 0;
  const visibleItems = showAll ? routeData.items : routeData.items.slice(0, 4);
  const hasMoreItems = routeData.items.length > 4;
  const topItem = routeData.items[0];
  const anyMutating =
    markReadMut.isPending ||
    dismissOneMut.isPending ||
    dismissRouteMut.isPending ||
    globalHideOneMut.isPending;

  return (
    <section
      dir="rtl"
      data-testid="section-notifications-banner"
      aria-label={`اعلان‌های بخش ${sectionTitle}`}
      className={cn(
        "mb-2.5 overflow-hidden rounded-[10px] border bg-card/90 shadow-2xs transition-colors",
        hasUrgent
          ? "border-[var(--apple-red)]/25"
          : "border-[var(--separator-strong)]",
      )}
    >
      {/* نوار باریک و مینیمال عنوان */}
      <div
        className={cn(
          "flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11.5px]",
          hasUrgent
            ? "bg-[var(--apple-red-tint)]/45"
            : "bg-[var(--fill-quaternary)]/70",
        )}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-2 text-start cursor-pointer"
        >
          {hasUrgent ? (
            <AlertTriangle className="size-3.5 shrink-0 text-[var(--apple-red)]" />
          ) : (
            <Bell className="size-3.5 shrink-0 text-[#0066d6] dark:text-[#409cff]" />
          )}

          <span className="shrink-0 font-bold text-foreground">
            {toFa(routeData.count)} اعلان
          </span>

          {hasUrgent && (
            <span className="inline-flex h-4 shrink-0 items-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">
              {toFa(routeData.urgentCount)} فوری
            </span>
          )}

          {!expanded && topItem && (
            <span className="hidden min-w-0 truncate text-[11px] text-muted-foreground sm:inline">
              «{topItem.title}» — {topItem.reason}
            </span>
          )}

          <ChevronDown
            className={cn(
              "ms-auto size-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
              !expanded && "-rotate-90",
            )}
          />
        </button>

        {expanded && activeHref && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={anyMutating}
            onClick={() => dismissRouteMut.mutate(activeHref)}
            className="h-6 shrink-0 gap-1 rounded-[6px] bg-card px-2 text-[10.5px] font-semibold text-rose-600 hover:bg-rose-500/10"
          >
            <Trash2 className="size-3" />
            <span>پاک کردن همه</span>
          </Button>
        )}
      </div>

      {/* فهرست فشرده جزئیات و علت هر اعلان */}
      {expanded && (
        <div className="max-h-60 overflow-y-auto divide-y divide-[var(--separator)]">
          {visibleItems.map((item) => {
            const meta = SEVERITY_META[item.severity] ?? SEVERITY_META.INFO;
            const showDetailLink =
              !!item.linkUrl && item.linkUrl !== activeHref;

            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11.5px] transition-colors hover:bg-[var(--fill-quaternary)]/60"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        "inline-flex h-4 shrink-0 items-center rounded-full border px-1.5 py-0 text-[9.5px] font-bold leading-none",
                        meta.badgeClass,
                      )}
                    >
                      {meta.label}
                    </span>
                    <span className="truncate text-[11.5px] font-semibold text-foreground">
                      {item.title}
                    </span>
                    {item.createdAt && (
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {faDateTime(item.createdAt)}
                      </span>
                    )}
                  </div>

                  <p className="truncate text-[11px] leading-snug text-muted-foreground sm:whitespace-normal">
                    {item.reason}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {showDetailLink && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-6 gap-1 rounded-[6px] px-2 text-[10.5px] font-semibold"
                    >
                      <Link href={item.linkUrl!}>
                        <span>مشاهده</span>
                        <ExternalLink className="size-2.5" />
                      </Link>
                    </Button>
                  )}

                  {item.source === "staff" && item.notificationId ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={anyMutating}
                      onClick={() => markReadMut.mutate(item.notificationId!)}
                      className="h-6 gap-1 rounded-[6px] px-2 text-[10.5px] font-semibold text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                    >
                      <Check className="size-2.5" />
                      <span>خوانده شد</span>
                    </Button>
                  ) : (
                    <>
                      {canManageGlobalAlerts && item.source === "system" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={anyMutating}
                          onClick={() =>
                            globalHideOneMut.mutate({
                              id: item.id,
                              title: item.title,
                              route: activeHref ?? undefined,
                            })
                          }
                          className="h-6 gap-1 rounded-[6px] px-2 text-[10.5px] font-semibold text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                          title="پنهان‌سازی سراسری برای همهٔ کاربران"
                        >
                          <EyeOff className="size-2.5" />
                          <span>سراسری</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={anyMutating}
                        onClick={() => dismissOneMut.mutate(item.id)}
                        className="h-6 gap-1 rounded-[6px] px-2 text-[10.5px] font-semibold text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                      >
                        <X className="size-2.5" />
                        <span>پاک کردن</span>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {(hasMoreItems || routeData.count > routeData.items.length) && (
            <div className="flex items-center justify-between gap-2 bg-muted/20 px-2.5 py-1 text-[10.5px] text-muted-foreground">
              <span>
                نمایش {toFa(visibleItems.length)} از {toFa(routeData.count)} اعلان
              </span>
              {hasMoreItems && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="font-semibold text-[#0066d6] hover:underline dark:text-[#409cff] cursor-pointer"
                >
                  {showAll
                    ? "نمایش کمتر"
                    : `نمایش بیشتر (${toFa(routeData.items.length)})`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
