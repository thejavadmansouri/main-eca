"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  Send,
  ExternalLink,
  SlidersHorizontal,
  Trash2,
  VolumeX,
  RotateCcw,
  Layers,
  X,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  clearNotifications,
  deleteNotification,
  dismissSidebarAlerts,
  getMyNotifications,
  getUnreadNotificationsCount,
  getNotificationPreferences,
  listNotificationBulletins,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  restoreSidebarAlerts,
} from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import { useAuthStore } from "@/lib/auth-store";
import { getSidebarTargetOptions } from "@/lib/nav";
import { useSidebarNotifications } from "@/hooks/use-sidebar-notifications";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useFallbackPoll } from "@/lib/use-live-events";
import { SendNotificationDialog } from "./send-notification-dialog";

function playNotificationChime() {
  try {
    const AudioCtx =
      typeof window !== "undefined"
        ? window.AudioContext || (window as any).webkitAudioContext
        : null;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch {
    /* ignore audio errors in headless/locked browsers */
  }
}

export function NotificationBell() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canSend =
    user?.role === "ADMIN" ||
    user?.role === "MANAGER" ||
    Boolean(user?.permissions?.includes("*")) ||
    Boolean(user?.permissions?.includes("notifications:manage"));

  const [sendOpen, setSendOpen] = React.useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = React.useState(false);

  const sidebarNotifs = useSidebarNotifications();

  const fallbackPoll = useFallbackPoll(30_000);

  // اعلان‌های اختصاصی کاربر
  const myNotifs = useQuery({
    queryKey: ["my-notifications", user?.id],
    enabled: !!user?.id,
    queryFn: getMyNotifications,
    refetchInterval: fallbackPoll,
    retry: false,
  });

  // شمارِ دقیق خوانده‌نشده‌ها از سرور — مستقل از محدودیت ۵۰ موردی فهرست
  const unreadQ = useQuery({
    queryKey: ["unread-notifications-count", user?.id],
    enabled: !!user?.id,
    queryFn: getUnreadNotificationsCount,
    refetchInterval: fallbackPoll,
    retry: false,
  });

  // تنظیمات شخصی اعلان کاربر
  const prefsQ = useQuery({
    queryKey: ["notification-preferences", user?.id],
    enabled: !!user?.id,
    queryFn: getNotificationPreferences,
    retry: false,
  });

  const prefs = prefsQ.data;
  const inAppEnabled = prefs?.inAppEnabled ?? true;
  const soundEnabled = prefs?.soundEnabled ?? true;
  const browserPushEnabled = prefs?.browserPushEnabled ?? false;
  const mutedTypes = React.useMemo(() => new Set(prefs?.mutedTypes ?? []), [prefs?.mutedTypes]);

  // ابلاغ‌های رسمی خوانده‌نشده یا نیازمند تأیید مطالعه (STAB-46)
  const bulletinsBellQ = useQuery({
    queryKey: ["notification-bulletins-bell", user?.id],
    enabled: !!user?.id && inAppEnabled,
    queryFn: () => listNotificationBulletins({ status: "PUBLISHED", limit: 15 }),
    refetchInterval: fallbackPoll,
    retry: false,
  });

  const { toast } = useToast();
  const announced = React.useRef(new Map<string, string>());
  React.useEffect(() => {
    const freshUnread = (myNotifs.data ?? []).filter(
      (n) =>
        !n.isRead &&
        !mutedTypes.has(n.type) &&
        announced.current.get(n.id) !== String(n.createdAt),
    );
    if (!freshUnread.length) return;
    for (const n of freshUnread) announced.current.set(n.id, String(n.createdAt));

    if (soundEnabled && inAppEnabled) {
      playNotificationChime();
    }

    if (
      browserPushEnabled &&
      typeof window !== "undefined" &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      const top = freshUnread[0];
      try {
        new Notification(top.title, { body: top.message });
      } catch {}
    }

    if (!inAppEnabled) return;
    const freshUrgent = freshUnread.filter(
      (n) => n.type === "URGENT" && n.id.startsWith("wood-shortage:"),
    );
    if (!freshUrgent.length) return;
    toast({
      title:
        freshUrgent.length === 1
          ? freshUrgent[0].title
          : "هشدار کسری مواد برای " +
            freshUrgent.length.toLocaleString("fa-IR") +
            " سفارش",
      description:
        freshUrgent.length === 1
          ? freshUrgent[0].message
          : "جزئیات سفارش‌ها در مرکز اعلان‌ها ثبت شده است.",
      variant: "destructive",
    });
  }, [myNotifs.data, toast, mutedTypes, inAppEnabled, soundEnabled, browserPushEnabled]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    queryClient.invalidateQueries({ queryKey: ["notifications-center"] });
    queryClient.invalidateQueries({ queryKey: ["notification-bulletins"] });
    queryClient.invalidateQueries({ queryKey: ["notification-bulletins-bell"] });
    queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
    queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
  };

  const markReadMut = useMutation({
    mutationFn: markNotificationAsRead,
    onSuccess: invalidateAll,
  });

  const markAllReadMut = useMutation({
    mutationFn: markAllNotificationsAsRead,
    onSuccess: invalidateAll,
  });

  const deleteOneMut = useMutation({
    mutationFn: deleteNotification,
    onSuccess: invalidateAll,
    onError: (e: any) =>
      toast({ title: "حذف اعلان ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const dismissRouteMut = useMutation({
    mutationFn: (route: string) => dismissSidebarAlerts({ route }),
    onSuccess: () => {
      invalidateAll();
      toast({ title: "اعلان‌های بخش پاک شد" });
    },
    onError: (e: any) =>
      toast({ title: "پاک کردن اعلان‌های بخش ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const restoreMut = useMutation({
    mutationFn: restoreSidebarAlerts,
    onSuccess: (res) => {
      invalidateAll();
      toast({ title: `${toFa(res.restored)} هشدار بازگردانی شد` });
    },
  });

  const targetMap = React.useMemo(
    () => new Map(getSidebarTargetOptions().map((opt) => [opt.href, opt])),
    [],
  );

  const rawNotificationsList = myNotifs.data || [];
  const notificationsList = inAppEnabled
    ? rawNotificationsList.filter((n) => !mutedTypes.has(n.type))
    : [];
  const unreadStaffNotifs = notificationsList.filter((n) => !n.isRead);
  const actionableBulletins = React.useMemo(() => {
    if (!inAppEnabled) return [];
    return (bulletinsBellQ.data?.items ?? []).filter(
      (b) =>
        b.status === "PUBLISHED" &&
        b.myState?.isRecipient &&
        (!b.myState.isReadCurrent || b.myState.needsAck) &&
        !mutedTypes.has(b.type),
    );
  }, [bulletinsBellQ.data?.items, inAppEnabled, mutedTypes]);
  const serverUnread = inAppEnabled
    ? mutedTypes.size > 0
      ? unreadStaffNotifs.length + actionableBulletins.length
      : unreadQ.data?.count ?? unreadStaffNotifs.length + actionableBulletins.length
    : 0;

  const sectionAlerts = React.useMemo(() => {
    const routes = sidebarNotifs.data?.routes ?? {};
    return Object.entries(routes)
      .filter(([href]) => href !== "/admin/chat")
      .map(([href, route]) => {
        const systemItems = route.items.filter((it) => it.source === "system");
        const systemCount = route.systemCount ?? systemItems.length;
        const meta = targetMap.get(href);
        return {
          href,
          label: meta?.label ?? href,
          sectionTitle: meta?.sectionTitle ?? "",
          systemCount,
          urgentCount: route.urgentCount ?? 0,
          topItem: systemItems[0] ?? route.items[0] ?? null,
        };
      })
      .filter((entry) => entry.systemCount > 0)
      .sort((a, b) => b.urgentCount - a.urgentCount || b.systemCount - a.systemCount);
  }, [sidebarNotifs.data?.routes, targetMap]);

  const sectionSystemTotal = sectionAlerts.reduce((sum, entry) => sum + entry.systemCount, 0);
  const dismissedCount = sidebarNotifs.data?.dismissedCount ?? 0;

  const clearAllMut = useMutation({
    mutationFn: async () => {
      const [cleared] = await Promise.all([
        notificationsList.length > 0 ? clearNotifications() : Promise.resolve({ deleted: 0 }),
        sectionSystemTotal > 0 ? dismissSidebarAlerts({ all: true }) : Promise.resolve(null),
      ]);
      return cleared;
    },
    onSuccess: (res) => {
      setClearConfirmOpen(false);
      invalidateAll();
      toast({
        title:
          res.deleted > 0
            ? `${toFa(res.deleted)} اعلان و هشدارهای بخش‌ها پاک شد`
            : "همهٔ اعلان‌ها و هشدارهای بخش‌ها پاک شد",
      });
    },
    onError: (e: any) =>
      toast({ title: "پاک کردن اعلان‌ها ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const bellHasError = Boolean(myNotifs.isError || unreadQ.isError || bulletinsBellQ.isError);
  const totalBadgeCount = serverUnread + sectionSystemTotal;
  const hasBadge = totalBadgeCount > 0;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "relative h-7 px-2.5 flex items-center gap-1.5 rounded-lg border text-xs font-bold transition-all shadow-2xs",
              hasBadge
                ? "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 animate-pulse"
                : "border-border/80 bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            )}
            title="مرکز اعلان‌ها، هشدارهای بخش‌ها و وظایف"
          >
            <Bell className="size-3.5 shrink-0" />
            <span className="hidden sm:inline-block">اعلان‌ها</span>
            {hasBadge && (
              <span className="flex min-w-4 h-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white shadow-xs">
                {toFa(totalBadgeCount)}
              </span>
            )}
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-88 p-0 max-h-[85vh] flex flex-col shadow-lg border-border/80">
          {/* هدر اعلان‌ها */}
          <div className="flex items-center justify-between border-b px-3.5 py-2.5 bg-muted/40">
            <div className="flex items-center gap-2">
              <Bell className="size-4 text-primary" />
              <span className="text-xs font-bold text-foreground">مرکز اعلان‌ها</span>
              {totalBadgeCount > 0 && (
                <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
                  {toFa(totalBadgeCount)} فعال
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadStaffNotifs.length > 0 && (
                <button
                  type="button"
                  onClick={() => markAllReadMut.mutate()}
                  disabled={markAllReadMut.isPending}
                  className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors font-medium"
                  title="خواندن همه اعلان‌ها"
                >
                  <Check className="size-3 text-emerald-600" />
                  همه خوانده شد
                </button>
              )}

              {(notificationsList.length > 0 || sectionSystemTotal > 0) && (
                <button
                  type="button"
                  onClick={() => setClearConfirmOpen(true)}
                  disabled={clearAllMut.isPending}
                  className="flex items-center gap-1 rounded px-1.5 py-1 text-[11px] text-rose-600 hover:bg-rose-500/10 transition-colors font-medium"
                  title="پاک کردن همه اعلان‌ها"
                >
                  <Trash2 className="size-3" />
                  پاک کردن همه
                </button>
              )}

              {canSend && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSendOpen(true)}
                  className="h-6 text-[10px] px-2 gap-1 border-primary/30 text-primary hover:bg-primary/10 font-bold"
                >
                  <Send className="size-2.5" />
                  ارسال اعلان
                </Button>
              )}
            </div>
          </div>

          <div className="overflow-y-auto max-h-[380px] divide-y divide-border/50 text-xs">
            {bellHasError && (
              <div className="p-2.5 bg-destructive/10 text-destructive flex items-center justify-between gap-2 text-[11px] font-medium">
                <span>خطا در دریافت برخی اعلان‌ها از سرور.</span>
                <button
                  type="button"
                  onClick={() => invalidateAll()}
                  className="underline font-bold shrink-0"
                >
                  تلاش مجدد
                </button>
              </div>
            )}
            {!inAppEnabled && (
              <div className="p-4 text-center text-muted-foreground flex flex-col items-center gap-1.5 bg-muted/20">
                <VolumeX className="size-5 text-muted-foreground" />
                <p className="font-bold text-foreground">اعلان‌های درون‌برنامه غیرفعال است</p>
                <Link href="/admin/notifications?tab=preferences" className="text-primary hover:underline font-semibold">
                  فعال‌سازی از تنظیمات اعلان‌ها
                </Link>
              </div>
            )}

            {/* ۰. ابلاغ‌های رسمی خوانده‌نشده یا نیازمند تأیید مطالعه (STAB-46) */}
            {actionableBulletins.length > 0 && (
              <div className="flex flex-col">
                <div className="flex items-center justify-between bg-amber-500/10 px-3 py-1.5 text-[10.5px] font-bold text-amber-800 dark:text-amber-200">
                  <span>ابلاغ‌های رسمی</span>
                  <Link
                    href="/admin/notifications?tab=bulletins"
                    className="text-primary hover:underline"
                  >
                    تابلو ابلاغ‌ها
                  </Link>
                </div>
                {actionableBulletins.slice(0, 6).map((b) => (
                  <Link
                    key={b.id}
                    href={`/admin/notifications?tab=bulletins&bulletin=${encodeURIComponent(b.id)}`}
                    className="p-3 flex flex-col gap-1 hover:bg-muted/40 transition-colors bg-primary/[0.03]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-primary truncate">{b.title}</span>
                      <Badge
                        variant={b.myState?.needsAck ? "destructive" : "secondary"}
                        className="text-[9px] h-4 px-1.5 shrink-0 font-bold"
                      >
                        {b.myState?.needsAck ? "نیازمند تأیید مطالعه" : "خوانده‌نشده"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                      {b.message}
                    </p>
                  </Link>
                ))}
              </div>
            )}

            {/* ۱. اعلان‌های پرسنلی و اداری */}
            {notificationsList.length > 0 ? (
              <div className="flex flex-col">
                {notificationsList.slice(0, 15).map((n) => (
                  <div
                    key={n.id}
                    className={cn(
                      "p-3 flex items-start justify-between gap-2.5 transition-colors hover:bg-muted/40",
                      !n.isRead && "bg-primary/[0.04] font-medium",
                    )}
                  >
                    <div className="flex flex-col gap-1 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className={cn("font-bold text-xs", !n.isRead ? "text-primary" : "text-foreground")}>
                          {n.title}
                        </span>
                        {n.type === "URGENT" && (
                          <Badge className="bg-rose-100 text-rose-700 text-[9px] px-1 h-4 font-bold">فوری</Badge>
                        )}
                        {n.type === "TASK" && (
                          <Badge className="bg-blue-100 text-blue-700 text-[9px] px-1 h-4">ماموریت</Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2">
                        {n.message}
                      </p>
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground/80 mt-0.5">
                        <span>فرستنده: {n.sender?.fullName || "مدیریت سیستم"}</span>
                        <span>•</span>
                        <span>{faDate(n.createdAt)}</span>
                        {n.linkUrl && (
                          <Link
                            href={n.linkUrl}
                            className="text-primary hover:underline font-bold inline-flex items-center gap-0.5 ms-auto"
                          >
                            مشاهده
                            <ExternalLink className="size-2.5" />
                          </Link>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 mt-0.5">
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => markReadMut.mutate(n.id)}
                          disabled={markReadMut.isPending}
                          className="size-5 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground"
                          title="علامت‌گذاری به عنوان خوانده شده"
                        >
                          <Check className="size-3 text-muted-foreground/60" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteOneMut.mutate(n.id)}
                        disabled={deleteOneMut.isPending}
                        className="size-5 rounded-full hover:bg-rose-500/10 flex items-center justify-center text-muted-foreground/70 hover:text-rose-600"
                        title="حذف این اعلان"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {/* ۲. اعلان‌های فعال بخش‌ها (همگام با منوی سمت راست) */}
            {sectionAlerts.length > 0 && (
              <div className="flex flex-col">
                <div className="flex items-center justify-between bg-muted/30 px-3 py-1.5 text-[10.5px] font-bold text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Layers className="size-3 text-primary" />
                    اعلان‌های بخش‌ها
                  </span>
                  <Link
                    href="/admin/notifications?tab=sections"
                    className="text-primary hover:underline"
                  >
                    مدیریت جزئیات
                  </Link>
                </div>
                {sectionAlerts.map((entry) => (
                  <div
                    key={entry.href}
                    className="flex items-start justify-between gap-2 px-3 py-2.5 hover:bg-muted/40 transition-colors"
                  >
                    <Link href={entry.href} className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold text-foreground">
                          {entry.label}
                        </span>
                        <Badge
                          variant={entry.urgentCount > 0 ? "destructive" : "secondary"}
                          className="h-4 px-1.5 text-[10px] font-bold"
                        >
                          {toFa(entry.systemCount)}
                        </Badge>
                      </div>
                      {entry.topItem && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {entry.topItem.reason}
                        </p>
                      )}
                    </Link>

                    <button
                      type="button"
                      disabled={dismissRouteMut.isPending}
                      onClick={() => dismissRouteMut.mutate(entry.href)}
                      className="shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[10.5px] font-semibold text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 transition-colors cursor-pointer"
                      title="پاک کردن اعلان‌های این بخش"
                    >
                      <X className="size-3" />
                      پاک کردن
                    </button>
                  </div>
                ))}
              </div>
            )}

            {notificationsList.length === 0 &&
              actionableBulletins.length === 0 &&
              sectionAlerts.length === 0 && (
              <div className="py-10 text-center text-muted-foreground flex flex-col items-center justify-center gap-1.5">
                <Bell className="size-7 text-muted-foreground/30" />
                <p className="text-xs">هیچ اعلان جدیدی وجود ندارد.</p>
              </div>
            )}
          </div>

          {/* پاورقی دسترسی سریع */}
          <div className="p-2 border-t bg-muted/20">
            <div className="flex items-center gap-1.5 mb-1.5">
              <Button asChild variant="outline" size="sm" className="h-8 flex-1 text-xs font-bold gap-1.5">
                <Link href="/admin/notifications">
                  <Bell className="size-3.5" />
                  همهٔ اعلان‌ها
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-8 text-xs font-bold gap-1">
                <Link href="/admin/notifications?tab=preferences" title="تنظیمات اعلان‌ها">
                  <SlidersHorizontal className="size-3.5" />
                  تنظیمات
                </Link>
              </Button>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-2">
                <Link
                  href="/admin/notifications?tab=bulletins"
                  className="text-primary hover:underline font-bold px-1"
                >
                  تابلو ابلاغ‌ها
                </Link>
                <Link
                  href="/admin/notifications?tab=sections"
                  className="text-muted-foreground hover:text-foreground px-1"
                >
                  هشدار بخش‌ها
                </Link>
              </div>
              {dismissedCount > 0 ? (
                <button
                  type="button"
                  disabled={restoreMut.isPending}
                  onClick={() => restoreMut.mutate()}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground px-1 cursor-pointer"
                >
                  <RotateCcw className="size-3" />
                  بازگردانی پاک‌شده‌ها
                </button>
              ) : (
                <Link
                  href="/admin/inbox"
                  className="text-muted-foreground hover:text-foreground px-1"
                >
                  کارتابل جامع وظایف
                </Link>
              )}
            </div>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* دیالوگ ارسال اعلان توسط مدیر */}
      <SendNotificationDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
      />

      {/* دیالوگ تأیید پاک کردن همه اعلان‌ها */}
      <AlertDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>پاک کردن تمام اعلان‌ها</AlertDialogTitle>
            <AlertDialogDescription>
              تمام اعلان‌های شخصی و هشدارهای فعال بخش‌ها پاک می‌شوند. هشدارهای بخش‌ها در صورت نیاز قابل بازگردانی هستند. آیا مطمئن هستید؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearAllMut.isPending}>انصراف</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => clearAllMut.mutate()}
              disabled={clearAllMut.isPending}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              تأیید و پاک کردن همه
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
