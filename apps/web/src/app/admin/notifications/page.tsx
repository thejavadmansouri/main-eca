"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Inbox,
  Info,
  MailOpen,
  Megaphone,
  Search,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Volume2,
  Smartphone,
  Monitor,
  X,
  Layers,
  RotateCcw,
  EyeOff,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  bulkDeleteNotifications,
  bulkUpdateNotificationsRead,
  clearNotifications,
  deleteNotification,
  dismissSidebarAlerts,
  getMyNotificationsPaged,
  getNotificationPreferences,
  getSidebarNotifications,
  hideSystemAlertGlobally,
  listGloballyHiddenSystemAlerts,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  markNotificationAsUnread,
  restoreSidebarAlerts,
  restoreSystemAlertGlobally,
  updateNotificationPreferences,
} from "@/lib/api";
import { faDate, faDateTime, toFa } from "@/lib/format";
import { getSidebarTargetOptions } from "@/lib/nav";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BulletinsPanel, canUserManageNotifications } from "./bulletins-panel";

const PAGE_SIZE = 20;

function isGloballyHideableSystemAlert(item: { id: string; source?: string }): boolean {
  if (item.source !== "system") return false;
  if (
    item.id.startsWith("chat-ch:") ||
    item.id.startsWith("chat-dm:") ||
    item.id.startsWith("staff:") ||
    item.id.startsWith("bulletin:")
  ) {
    return false;
  }
  return true;
}

const TYPE_META: Record<
  string,
  { label: string; desc: string; icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  INFO: {
    label: "اطلاع‌رسانی",
    desc: "رویدادهای عمومی و گزارش‌های روزمره سیستم",
    icon: Info,
    tone: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  TASK: {
    label: "ماموریت",
    desc: "تخصیص وظایف انبار، برداشت و کارتابل",
    icon: ClipboardList,
    tone: "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  WARNING: {
    label: "هشدار",
    desc: "سررسید چک‌ها، تأخیر تحویل یا آستانه موجودی",
    icon: TriangleAlert,
    tone: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  URGENT: {
    label: "فوری",
    desc: "کسری بحرانی مواد و توقف خط تولید",
    icon: BellRing,
    tone: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  ANNOUNCEMENT: {
    label: "اطلاعیه",
    desc: "بخشنامه‌ها و پیام‌های همگانی مدیریت",
    icon: Megaphone,
    tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
};

const FALLBACK_META = {
  label: "اعلان",
  desc: "",
  icon: Bell,
  tone: "border-border bg-muted/40 text-muted-foreground",
};

function NotificationPreferencesPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);

  const prefsQ = useQuery({
    queryKey: ["notification-preferences", userId],
    queryFn: getNotificationPreferences,
  });

  const updateMut = useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: (updated) => {
      queryClient.setQueryData(["notification-preferences", userId], updated);
      queryClient.invalidateQueries({ queryKey: ["notification-preferences"] });
      queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
      queryClient.invalidateQueries({ queryKey: ["notification-bulletins-bell"] });
      queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
      toast({ title: "تنظیمات اعلان‌ها ذخیره شد" });
    },
    onError: (e: any) =>
      toast({
        title: "ذخیره تنظیمات ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  if (prefsQ.isLoading) {
    return (
      <Card className="p-8 text-center text-xs text-muted-foreground">
        در حال بارگذاری تنظیمات شخصی اعلان‌ها…
      </Card>
    );
  }

  if (prefsQ.isError || !prefsQ.data) {
    return (
      <Card className="p-8 text-center text-xs text-rose-600 space-y-2">
        <p>بارگذاری تنظیمات اعلان‌ها ناموفق بود.</p>
        <Button size="sm" variant="outline" onClick={() => prefsQ.refetch()}>
          تلاش دوباره
        </Button>
      </Card>
    );
  }

  const prefs = prefsQ.data;
  const mutedSet = new Set(prefs.mutedTypes ?? []);

  const handleToggleBrowserPush = async (checked: boolean) => {
    if (
      checked &&
      typeof window !== "undefined" &&
      typeof Notification !== "undefined" &&
      Notification.permission === "default"
    ) {
      await Notification.requestPermission().catch(() => {});
    }
    updateMut.mutate({ browserPushEnabled: checked });
  };

  const handleToggleType = (typeKey: string, enabled: boolean) => {
    const next = new Set(mutedSet);
    if (enabled) next.delete(typeKey);
    else next.add(typeKey);
    updateMut.mutate({ mutedTypes: [...next] });
  };

  return (
    <div className="grid gap-5 max-w-4xl">
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="border-b bg-muted/20 pb-4">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <SlidersHorizontal className="size-4 text-primary" />
            کانال‌های دریافت اعلان
          </CardTitle>
          <CardDescription className="text-xs">
            تنظیم کنید اعلان‌های جدید چگونه در حساب کاربری شما نمایش داده شوند.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border/70 p-0">
          <label className="flex items-center justify-between gap-4 p-4 cursor-pointer hover:bg-muted/30">
            <div className="flex items-center gap-3">
              <Bell className="size-4 text-primary shrink-0" />
              <div>
                <span className="text-xs font-bold text-foreground block">
                  نمایش اعلان‌های درون‌برنامه
                </span>
                <span className="text-[11px] text-muted-foreground">
                  نشانگر زنگوله بالا و پاپ‌آپ هشدارهای فوری
                </span>
              </div>
            </div>
            <Switch
              aria-label="نمایش اعلان‌های درون‌برنامه"
              checked={prefs.inAppEnabled}
              disabled={updateMut.isPending}
              onCheckedChange={(checked) => updateMut.mutate({ inAppEnabled: checked })}
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-4 cursor-pointer hover:bg-muted/30">
            <div className="flex items-center gap-3">
              <Volume2 className="size-4 text-amber-600 shrink-0" />
              <div>
                <span className="text-xs font-bold text-foreground block">
                  پخش صدای هشدار
                </span>
                <span className="text-[11px] text-muted-foreground">
                  پخش صدای کوتاه هنگام دریافت اعلان جدید
                </span>
              </div>
            </div>
            <Switch
              aria-label="پخش صدای هشدار"
              checked={prefs.soundEnabled}
              disabled={updateMut.isPending}
              onCheckedChange={(checked) => updateMut.mutate({ soundEnabled: checked })}
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-4 cursor-pointer hover:bg-muted/30">
            <div className="flex items-center gap-3">
              <Monitor className="size-4 text-sky-600 shrink-0" />
              <div>
                <span className="text-xs font-bold text-foreground block">
                  اعلان دسکتاپ مرورگر (Browser Push)
                </span>
                <span className="text-[11px] text-muted-foreground">
                  نمایش اعلان سیستم‌عامل حتی زمانی که تب کاردو در پس‌زمینه است
                </span>
              </div>
            </div>
            <Switch
              aria-label="اعلان دسکتاپ مرورگر"
              checked={prefs.browserPushEnabled}
              disabled={updateMut.isPending}
              onCheckedChange={handleToggleBrowserPush}
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-4 cursor-pointer hover:bg-muted/30">
            <div className="flex items-center gap-3">
              <Smartphone className="size-4 text-emerald-600 shrink-0" />
              <div>
                <span className="text-xs font-bold text-foreground block">
                  دریافت پیامک برای هشدارهای بحرانی
                </span>
                <span className="text-[11px] text-muted-foreground">
                  ارسال پیامک به موبایل در صورت ثبت شماره در پرونده پرسنلی
                </span>
              </div>
            </div>
            <Switch
              aria-label="دریافت پیامک برای هشدارهای بحرانی"
              checked={prefs.smsAlertsEnabled}
              disabled={updateMut.isPending}
              onCheckedChange={(checked) => updateMut.mutate({ smsAlertsEnabled: checked })}
            />
          </label>
        </CardContent>
      </Card>

      <Card className="border-border/80 shadow-xs">
        <CardHeader className="border-b bg-muted/20 pb-4">
          <CardTitle className="text-sm font-bold">فیلتر بر اساس نوع اعلان</CardTitle>
          <CardDescription className="text-xs">
            نوع اعلان‌هایی که نمی‌خواهید زنگوله یا صدا برایشان فعال شود را خاموش کنید.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border/70 p-0">
          {Object.entries(TYPE_META).map(([key, meta]) => {
            const Icon = meta.icon;
            const enabled = !mutedSet.has(key);
            return (
              <label
                key={key}
                className="flex items-center justify-between gap-4 p-4 cursor-pointer hover:bg-muted/30"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      meta.tone,
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div>
                    <span className="text-xs font-bold text-foreground block">
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{meta.desc}</span>
                  </div>
                </div>
                <Switch
                  aria-label={`دریافت اعلان ${meta.label}`}
                  checked={enabled}
                  disabled={updateMut.isPending}
                  onCheckedChange={(checked) => handleToggleType(key, checked)}
                />
              </label>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

function SectionAlertsPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id;
  const canManage = canUserManageNotifications(user);

  const [globalHideTarget, setGlobalHideTarget] = React.useState<{
    id: string;
    title: string;
    route: string;
  } | null>(null);
  const [globalHideReason, setGlobalHideReason] = React.useState("");

  const sidebarQ = useQuery({
    queryKey: ["sidebar-notifications", userId],
    queryFn: getSidebarNotifications,
    refetchInterval: 30_000,
    retry: false,
  });

  const globalHiddenQ = useQuery({
    queryKey: ["global-hidden-alerts", userId],
    queryFn: listGloballyHiddenSystemAlerts,
    enabled: canManage,
    retry: false,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
    queryClient.invalidateQueries({ queryKey: ["global-hidden-alerts"] });
    queryClient.invalidateQueries({ queryKey: ["notifications-center"] });
    queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
  };

  const globalHideMut = useMutation({
    mutationFn: hideSystemAlertGlobally,
    onSuccess: () => {
      invalidateAll();
      setGlobalHideTarget(null);
      setGlobalHideReason("");
      toast({
        title: "هشدار به‌صورت سراسری پنهان شد",
        description:
          "نوسازی صفحه این هشدار را برنمی‌گرداند؛ رخداد مستقل جدید همچنان نمایش داده می‌شود.",
      });
    },
    onError: (e: any) =>
      toast({
        title: "پنهان‌سازی سراسری ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const globalRestoreMut = useMutation({
    mutationFn: restoreSystemAlertGlobally,
    onSuccess: () => {
      invalidateAll();
      toast({ title: "هشدار به‌صورت سراسری بازگردانی شد" });
    },
    onError: (e: any) =>
      toast({
        title: "بازگردانی سراسری ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const dismissMut = useMutation({
    mutationFn: dismissSidebarAlerts,
    onSuccess: (res) => {
      invalidateAll();
      toast({
        title:
          res.scope === "all"
            ? "همهٔ اعلان‌های بخش‌ها پاک شد"
            : res.scope === "route"
              ? "اعلان‌های این بخش پاک شد"
              : "اعلان انتخاب‌شده پاک شد",
      });
    },
    onError: (e: any) =>
      toast({
        title: "پاک کردن اعلان ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const restoreMut = useMutation({
    mutationFn: restoreSidebarAlerts,
    onSuccess: (res) => {
      invalidateAll();
      toast({ title: `${toFa(res.restored)} هشدار بازگردانی شد` });
    },
    onError: (e: any) =>
      toast({
        title: "بازگردانی هشدارها ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const targetMap = React.useMemo(
    () => new Map(getSidebarTargetOptions().map((opt) => [opt.href, opt])),
    [],
  );

  const routes = sidebarQ.data?.routes ?? {};
  const dismissedCount = sidebarQ.data?.dismissedCount ?? 0;
  const entries = React.useMemo(
    () =>
      Object.entries(routes)
        .filter(([, route]) => route.count > 0)
        .map(([href, route]) => {
          const meta = targetMap.get(href);
          return {
            href,
            label: meta?.label ?? href,
            sectionTitle: meta?.sectionTitle ?? "",
            ...route,
          };
        })
        .sort((a, b) => b.urgentCount - a.urgentCount || b.count - a.count),
    [routes, targetMap],
  );

  const totalActive = entries.reduce((sum, e) => sum + e.count, 0);
  const globallyHiddenItems = globalHiddenQ.data?.items ?? [];
  const busy =
    dismissMut.isPending ||
    restoreMut.isPending ||
    globalHideMut.isPending ||
    globalRestoreMut.isPending;

  if (sidebarQ.isLoading) {
    return (
      <Card className="p-8 text-center text-xs text-muted-foreground">
        در حال بارگذاری اعلان‌های بخش‌ها…
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/70 px-4 py-3">
        <div className="flex items-center gap-2 text-xs">
          <Layers className="size-4 text-primary" />
          <span className="font-bold text-foreground">
            {totalActive > 0
              ? `${toFa(totalActive)} اعلان فعال در ${toFa(entries.length)} بخش`
              : "هیچ اعلان فعالی در بخش‌ها وجود ندارد"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dismissedCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => restoreMut.mutate()}
              className="h-8 gap-1.5 text-xs"
            >
              <RotateCcw className="size-3.5" />
              بازگردانی هشدارهای پاک‌شده
            </Button>
          )}
          {totalActive > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => dismissMut.mutate({ all: true })}
              className="h-8 gap-1.5 text-xs border-rose-500/30 text-rose-600 hover:bg-rose-500/10"
            >
              <Trash2 className="size-3.5" />
              پاک کردن همهٔ اعلان‌های بخش‌ها
            </Button>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2 p-10 text-center">
          <Inbox className="size-8 text-muted-foreground/40" />
          <p className="text-sm font-bold">همهٔ بخش‌ها بدون اعلان فعال هستند</p>
          <p className="text-xs text-muted-foreground">
            هشدارهای جدید هر بخش به‌صورت خودکار در منوی سمت راست و این صفحه ظاهر می‌شوند.
          </p>
        </Card>
      ) : (
        entries.map((entry) => (
          <Card key={entry.href} className="overflow-hidden border-border/80 shadow-xs">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {entry.sectionTitle && (
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {entry.sectionTitle} ›
                  </span>
                )}
                <CardTitle className="text-sm font-bold">{entry.label}</CardTitle>
                <Badge
                  variant={entry.urgentCount > 0 ? "destructive" : "secondary"}
                  className="h-5 px-2 text-[11px] font-bold"
                >
                  {toFa(entry.count)} اعلان
                </Badge>
              </div>

              <div className="flex items-center gap-1.5">
                <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-[11px]">
                  <Link href={entry.href}>
                    <span>ورود به بخش</span>
                    <ExternalLink className="size-3" />
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => dismissMut.mutate({ route: entry.href })}
                  className="h-7 gap-1 text-[11px] text-rose-600 hover:bg-rose-500/10"
                >
                  <Trash2 className="size-3" />
                  پاک کردن همهٔ این بخش
                </Button>
              </div>
            </CardHeader>

            <CardContent className="divide-y divide-border/60 p-0">
              {entry.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 px-4 py-2.5 hover:bg-muted/25 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-foreground">{item.title}</span>
                      {item.createdAt && (
                        <span className="text-[10.5px] text-muted-foreground">
                          {faDateTime(item.createdAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{item.reason}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {canManage && isGloballyHideableSystemAlert(item) && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setGlobalHideTarget({
                            id: item.id,
                            title: item.title,
                            route: entry.href,
                          });
                          setGlobalHideReason("");
                        }}
                        className="h-7 shrink-0 gap-1 px-2 text-[11px] border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                      >
                        <EyeOff className="size-3" />
                        پنهان سراسری
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => dismissMut.mutate({ alertIds: [item.id] })}
                      className="h-7 shrink-0 gap-1 px-2 text-[11px] text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                    >
                      <X className="size-3.5" />
                      پاک کردن
                    </Button>
                  </div>
                </div>
              ))}
              {entry.count > entry.items.length && (
                <div className="bg-muted/15 px-4 py-2 text-[11px] text-muted-foreground">
                  نمایش {toFa(entry.items.length)} مورد از {toFa(entry.count)} اعلان فعال این بخش
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}

      {/* فهرست هشدارهای پنهان‌شدهٔ سراسری — فقط برای مدیران اعلان‌ها */}
      {canManage && globallyHiddenItems.length > 0 && (
        <Card className="overflow-hidden border-amber-500/35 shadow-xs">
          <CardHeader className="border-b bg-amber-500/10 px-4 py-3">
            <CardTitle className="flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-200">
              <EyeOff className="size-4" />
              هشدارهای پنهان‌شدهٔ سراسری ({toFa(globallyHiddenItems.length)})
            </CardTitle>
            <CardDescription className="text-xs">
              این هشدارها برای همهٔ کاربران پنهان هستند (بدون تغییر در سند مبدأ). در صورت نیاز می‌توانید هر مورد را سراسری بازگردانی کنید.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border/60 p-0">
            {globallyHiddenItems.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">
                      {h.title || h.alertKey}
                    </span>
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {h.alertKey}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    {h.reason && <span>دلیل: {h.reason}</span>}
                    {h.actor?.fullName && <span>• توسط {h.actor.fullName}</span>}
                    {h.hiddenAt && <span>• {faDateTime(h.hiddenAt)}</span>}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => globalRestoreMut.mutate({ alertKey: h.alertKey })}
                  className="h-8 gap-1 text-[11px]"
                >
                  <RotateCcw className="size-3" />
                  بازگردانی سراسری
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* دیالوگ پنهان‌سازی سراسری هشدار */}
      <Dialog
        open={Boolean(globalHideTarget)}
        onOpenChange={(o) => !o && setGlobalHideTarget(null)}
      >
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              پنهان‌سازی سراسری هشدار برای همهٔ کاربران
            </DialogTitle>
            <DialogDescription className="text-xs">
              هشدار «{globalHideTarget?.title}» برای همهٔ کاربران پنهان می‌شود و نوسازی صفحه آن را برنمی‌گرداند. سند مبدأ تغییر نمی‌کند و هر رخداد مستقل جدید همچنان نمایش داده می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="global-hide-reason" className="text-xs">
              دلیل پنهان‌سازی (در سابقهٔ ممیزی ثبت می‌شود)
            </Label>
            <Input
              id="global-hide-reason"
              value={globalHideReason}
              onChange={(e) => setGlobalHideReason(e.target.value)}
              placeholder="مثلاً: سفارش خرید ثبت شده و پیگیری در جریان است"
              className="text-xs"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setGlobalHideTarget(null)}
              disabled={globalHideMut.isPending}
            >
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={globalHideMut.isPending}
              onClick={() =>
                globalHideTarget &&
                globalHideMut.mutate({
                  alertKey: globalHideTarget.id,
                  route: globalHideTarget.route,
                  title: globalHideTarget.title,
                  reason: globalHideReason.trim() || undefined,
                })
              }
              className="text-xs font-bold"
            >
              تأیید پنهان‌سازی سراسری
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NotificationsCenterContent() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const searchParams = useSearchParams();
  const paramTab = searchParams.get("tab");
  const paramBulletinId =
    searchParams.get("bulletin") ?? searchParams.get("bulletinId");
  const initialTab =
    paramTab === "preferences"
      ? "preferences"
      : paramTab === "sections"
        ? "sections"
        : paramTab === "bulletins"
          ? "bulletins"
          : "list";
  const [tab, setTab] = React.useState(initialTab);
  const [page, setPage] = React.useState(0);
  const [statusFilter, setStatusFilter] = React.useState<"all" | "unread" | "read">("all");
  const [typeFilter, setTypeFilter] = React.useState<string>("");
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [confirmMode, setConfirmMode] = React.useState<null | "all" | "read" | "selected">(null);

  React.useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "preferences" || t === "sections" || t === "bulletins" || t === "list") {
      setTab(t);
    }
  }, [searchParams]);

  const sidebarAlertsQ = useQuery({
    queryKey: ["sidebar-notifications", userId],
    queryFn: getSidebarNotifications,
    refetchInterval: 30_000,
    retry: false,
  });
  const sectionTotalCount = sidebarAlertsQ.data?.totalCount ?? 0;

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(0);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const listQ = useQuery({
    queryKey: ["notifications-center", userId, page, statusFilter, typeFilter, search],
    queryFn: () =>
      getMyNotificationsPaged({
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        status: statusFilter,
        type: typeFilter || undefined,
        search: search || undefined,
      }),
    refetchInterval: 30_000,
  });

  const data = listQ.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const unread = data?.unread ?? 0;
  const totalAll = data?.totalAll ?? total;
  const readCount = Math.max(0, totalAll - unread);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // پاک کردن انتخاب‌های ناموجود هنگام تغییر صفحه/فیلتر یا حذف
  React.useEffect(() => {
    const visibleIds = new Set(items.map((n: any) => String(n.id)));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  // اگر بعد از حذف، صفحه جاری خالی و بالاتر از آخرین صفحه شد، برگرد به آخرین صفحه معتبر
  React.useEffect(() => {
    if (page > 0 && page >= pageCount) {
      setPage(pageCount - 1);
    }
  }, [page, pageCount]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["notifications-center"] });
    queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
  };

  const markOne = useMutation({
    mutationFn: markNotificationAsRead,
    onSuccess: invalidateAll,
    onError: (e: any) =>
      toast({ title: "علامت‌گذاری انجام نشد", description: e?.message, variant: "destructive" }),
  });

  const markUnreadOne = useMutation({
    mutationFn: markNotificationAsUnread,
    onSuccess: invalidateAll,
    onError: (e: any) =>
      toast({ title: "تغییر وضعیت انجام نشد", description: e?.message, variant: "destructive" }),
  });

  const markAll = useMutation({
    mutationFn: markAllNotificationsAsRead,
    onSuccess: () => {
      invalidateAll();
      toast({ title: "همهٔ اعلان‌ها خوانده شد" });
    },
    onError: (e: any) =>
      toast({ title: "علامت‌گذاری انجام نشد", description: e?.message, variant: "destructive" }),
  });

  const bulkReadMut = useMutation({
    mutationFn: ({ ids, isRead }: { ids: string[]; isRead: boolean }) =>
      bulkUpdateNotificationsRead(ids, isRead),
    onSuccess: (res, vars) => {
      setSelectedIds(new Set());
      invalidateAll();
      toast({
        title: vars.isRead
          ? `${toFa(res.updated)} اعلان به‌عنوان خوانده‌شده ثبت شد`
          : `${toFa(res.updated)} اعلان به حالت خوانده‌نشده برگشت`,
      });
    },
    onError: (e: any) =>
      toast({ title: "تغییر وضعیت گروهی انجام نشد", description: e?.message, variant: "destructive" }),
  });

  const deleteOne = useMutation({
    mutationFn: deleteNotification,
    onSuccess: (_res, id) => {
      setSelectedIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      invalidateAll();
      toast({ title: "اعلان حذف شد" });
    },
    onError: (e: any) =>
      toast({ title: "حذف اعلان ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const bulkDeleteMut = useMutation({
    mutationFn: bulkDeleteNotifications,
    onSuccess: (res) => {
      setSelectedIds(new Set());
      setConfirmMode(null);
      invalidateAll();
      toast({ title: `${toFa(res.deleted)} اعلان انتخاب‌شده حذف شد` });
    },
    onError: (e: any) =>
      toast({ title: "حذف گروهی ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const clearMut = useMutation({
    mutationFn: clearNotifications,
    onSuccess: (res, vars) => {
      setSelectedIds(new Set());
      setConfirmMode(null);
      setPage(0);
      invalidateAll();
      toast({
        title: vars?.readOnly
          ? `${toFa(res.deleted)} اعلان خوانده‌شده پاک شد`
          : `${toFa(res.deleted)} اعلان پاک شد`,
      });
    },
    onError: (e: any) =>
      toast({ title: "پاک‌سازی اعلان‌ها ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const anyMutating =
    markOne.isPending ||
    markUnreadOne.isPending ||
    markAll.isPending ||
    bulkReadMut.isPending ||
    deleteOne.isPending ||
    bulkDeleteMut.isPending ||
    clearMut.isPending;

  const allVisibleSelected = items.length > 0 && items.every((n: any) => selectedIds.has(String(n.id)));
  const someVisibleSelected = items.some((n: any) => selectedIds.has(String(n.id)));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(items.map((n: any) => String(n.id))));
    } else {
      setSelectedIds(new Set());
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmAction = () => {
    if (confirmMode === "all") {
      clearMut.mutate({});
    } else if (confirmMode === "read") {
      clearMut.mutate({ readOnly: true });
    } else if (confirmMode === "selected") {
      bulkDeleteMut.mutate([...selectedIds]);
    }
  };

  const goToPage = (next: number) => {
    setPage(Math.max(0, Math.min(pageCount - 1, next)));
  };

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6 transition-all" dir="rtl">
      <PageHeader
        title="مرکز اعلان‌ها"
        description="مدیریت، جستجو، پاک‌سازی و تنظیمات شخصی دریافت هشدارها"
        icon={Bell}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {unread > 0 && (
              <Badge variant="secondary" className="gap-1 px-2.5 py-1 text-xs font-bold">
                <BellRing className="size-3.5 text-rose-600" />
                {toFa(unread)} خوانده‌نشده
              </Badge>
            )}
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={() => markAll.mutate()}
              disabled={anyMutating || unread === 0}
            >
              <CheckCheck className="size-3.5" />
              همه خوانده شد
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={() => setConfirmMode("read")}
              disabled={anyMutating || readCount === 0}
            >
              <Trash2 className="size-3.5" />
              پاک کردن خوانده‌شده‌ها
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs border-rose-500/30 text-rose-600 hover:bg-rose-500/10 hover:text-rose-700 dark:text-rose-400"
              onClick={() => setConfirmMode("all")}
              disabled={anyMutating || totalAll === 0}
            >
              <Trash2 className="size-3.5" />
              پاک کردن همه
            </Button>
          </div>
        }
      />

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList>
          <TabsTrigger value="list" className="gap-1.5 text-xs font-bold">
            <Bell className="size-3.5" />
            فهرست اعلان‌ها
          </TabsTrigger>
          <TabsTrigger value="bulletins" className="gap-1.5 text-xs font-bold">
            <Megaphone className="size-3.5" />
            تابلو ابلاغ‌ها
          </TabsTrigger>
          <TabsTrigger value="sections" className="gap-1.5 text-xs font-bold">
            <Layers className="size-3.5" />
            اعلان‌های بخش‌ها
            {sectionTotalCount > 0 && (
              <Badge variant="secondary" className="h-4.5 px-1.5 text-[10px] font-bold">
                {toFa(sectionTotalCount)}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="preferences" className="gap-1.5 text-xs font-bold">
            <SlidersHorizontal className="size-3.5" />
            تنظیمات شخصی اعلان‌ها
          </TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="mt-4 space-y-4">
          {/* نوار فیلتر وضعیت و جستجو */}
          <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={statusFilter === "all" ? "default" : "outline"}
                className="h-8 text-xs font-bold"
                onClick={() => {
                  setStatusFilter("all");
                  setPage(0);
                }}
              >
                همه اعلان‌ها
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "unread" ? "default" : "outline"}
                className="h-8 text-xs font-bold gap-1.5"
                onClick={() => {
                  setStatusFilter("unread");
                  setPage(0);
                }}
              >
                خوانده‌نشده‌ها
                {unread > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 text-[10px] font-black text-white">
                    {toFa(unread)}
                  </span>
                )}
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "read" ? "default" : "outline"}
                className="h-8 text-xs font-bold"
                onClick={() => {
                  setStatusFilter("read");
                  setPage(0);
                }}
              >
                خوانده‌شده‌ها
              </Button>

              <div className="relative ms-auto w-full sm:w-64">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="جستجو در عنوان یا متن اعلان…"
                  aria-label="جستجو در اعلان‌ها"
                  className="h-8 ps-8 pe-8 text-xs"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput("")}
                    className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label="پاک کردن جستجو"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* فیلتر بر اساس نوع اعلان */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
              <span className="text-[11px] font-semibold text-muted-foreground me-1">نوع:</span>
              <Button
                size="sm"
                variant={typeFilter === "" ? "secondary" : "ghost"}
                className="h-7 px-2.5 text-[11px] font-bold"
                onClick={() => {
                  setTypeFilter("");
                  setPage(0);
                }}
              >
                همه انواع
              </Button>
              {Object.entries(TYPE_META).map(([key, meta]) => {
                const Icon = meta.icon;
                const active = typeFilter === key;
                return (
                  <Button
                    key={key}
                    size="sm"
                    variant={active ? "secondary" : "ghost"}
                    className={cn(
                      "h-7 gap-1 px-2.5 text-[11px] font-bold",
                      active && "ring-1 ring-primary/40",
                    )}
                    onClick={() => {
                      setTypeFilter(active ? "" : key);
                      setPage(0);
                    }}
                  >
                    <Icon className="size-3" />
                    {meta.label}
                  </Button>
                );
              })}
              <span className="ms-auto text-[11px] text-muted-foreground font-mono">
                {toFa(total)} مورد
              </span>
            </div>
          </div>

          {/* نوار انتخاب و عملیات گروهی */}
          {items.length > 0 && (
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition-colors",
                selectedIds.size > 0
                  ? "border-primary/40 bg-primary/[0.06]"
                  : "border-border/70 bg-muted/20",
              )}
            >
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <Checkbox
                  aria-label="انتخاب همه اعلان‌های این صفحه"
                  checked={
                    allVisibleSelected
                      ? true
                      : someVisibleSelected
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                />
                <span className="text-xs font-bold text-foreground">
                  {selectedIds.size > 0
                    ? `${toFa(selectedIds.size)} اعلان انتخاب شده`
                    : "انتخاب همه در این صفحه"}
                </span>
              </label>

              {selectedIds.size > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px] font-bold"
                    disabled={anyMutating}
                    onClick={() =>
                      bulkReadMut.mutate({ ids: [...selectedIds], isRead: true })
                    }
                  >
                    <Check className="size-3" />
                    خوانده‌شده
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px] font-bold"
                    disabled={anyMutating}
                    onClick={() =>
                      bulkReadMut.mutate({ ids: [...selectedIds], isRead: false })
                    }
                  >
                    <MailOpen className="size-3" />
                    خوانده‌نشده
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-7 gap-1 text-[11px] font-bold"
                    disabled={anyMutating}
                    onClick={() => setConfirmMode("selected")}
                  >
                    <Trash2 className="size-3" />
                    حذف انتخاب‌شده‌ها
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => setSelectedIds(new Set())}
                  >
                    لغو انتخاب
                  </Button>
                </div>
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  برای حذف یا تغییر وضعیت گروهی، اعلان‌ها را انتخاب کنید
                </span>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            {listQ.isLoading && (
              <Card className="p-8 text-center text-xs text-muted-foreground">در حال دریافت اعلان‌ها…</Card>
            )}

            {listQ.isError && (
              <Card className="p-8 text-center text-xs text-rose-600">
                دریافت اعلان‌ها ناموفق بود.{(listQ.error as any)?.message ? ` (${(listQ.error as any).message})` : ""}
              </Card>
            )}

            {!listQ.isLoading && !listQ.isError && items.length === 0 && (
              <Card className="flex flex-col items-center justify-center gap-2 p-10 text-center">
                <Inbox className="size-8 text-muted-foreground/40" />
                <p className="text-sm font-bold">
                  {search || typeFilter || statusFilter !== "all"
                    ? "اعلانی با این فیلتر پیدا نشد"
                    : "هنوز اعلانی دریافت نکرده‌اید"}
                </p>
                {(search || typeFilter || statusFilter !== "all") && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-1 h-7 text-xs"
                    onClick={() => {
                      setStatusFilter("all");
                      setTypeFilter("");
                      setSearchInput("");
                      setSearch("");
                      setPage(0);
                    }}
                  >
                    پاک کردن فیلترها
                  </Button>
                )}
              </Card>
            )}

            {items.map((n: any) => {
              const meta = TYPE_META[n.type] ?? FALLBACK_META;
              const Icon = meta.icon;
              const isSelected = selectedIds.has(String(n.id));
              return (
                <Card
                  key={n.id}
                  className={cn(
                    "flex items-start gap-3 p-3.5 transition-colors",
                    !n.isRead && "border-primary/30 bg-primary/[0.03]",
                    isSelected && "ring-1 ring-primary/50 bg-primary/[0.06]",
                  )}
                >
                  <div className="pt-2">
                    <Checkbox
                      aria-label={`انتخاب اعلان ${n.title}`}
                      checked={isSelected}
                      onCheckedChange={() => toggleSelectOne(String(n.id))}
                    />
                  </div>

                  <span
                    className={cn(
                      "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border",
                      meta.tone,
                    )}
                  >
                    <Icon className="size-4" />
                  </span>

                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("text-sm font-bold", !n.isRead ? "text-foreground" : "text-foreground/85")}>
                        {n.title}
                      </span>
                      <Badge variant="outline" className={cn("h-5 px-1.5 text-[10px] font-bold", meta.tone)}>
                        {meta.label}
                      </Badge>
                      {!n.isRead && (
                        <span className="size-2 rounded-full bg-primary" title="خوانده‌نشده" />
                      )}
                    </div>

                    <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">{n.message}</p>

                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-muted-foreground/80">
                      <span>فرستنده: {n.sender?.fullName || "مدیریت سیستم"}</span>
                      <span>•</span>
                      <span>{faDate(n.createdAt)}</span>
                      {n.linkUrl && (
                        <Link
                          href={n.linkUrl}
                          className="inline-flex items-center gap-0.5 font-bold text-primary hover:underline"
                        >
                          مشاهده
                          <ExternalLink className="size-2.5" />
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!n.isRead ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7 rounded-full text-muted-foreground hover:text-primary"
                        title="علامت‌گذاری به‌عنوان خوانده‌شده"
                        aria-label={`خوانده‌شده: ${n.title}`}
                        onClick={() => markOne.mutate(n.id)}
                        disabled={anyMutating}
                      >
                        <Check className="size-3.5" />
                      </Button>
                    ) : (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7 rounded-full text-muted-foreground hover:text-primary"
                        title="بازگرداندن به حالت خوانده‌نشده"
                        aria-label={`خوانده‌نشده: ${n.title}`}
                        onClick={() => markUnreadOne.mutate(n.id)}
                        disabled={anyMutating}
                      >
                        <MailOpen className="size-3.5" />
                      </Button>
                    )}

                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 rounded-full text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                      title="حذف این اعلان"
                      aria-label={`حذف اعلان ${n.title}`}
                      onClick={() => deleteOne.mutate(n.id)}
                      disabled={anyMutating}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground font-mono">
                صفحهٔ {toFa(page + 1)} از {toFa(pageCount)}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-xs"
                  onClick={() => goToPage(page - 1)}
                  disabled={page === 0}
                >
                  <ChevronRight className="size-3.5" />
                  قبلی
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-xs"
                  onClick={() => goToPage(page + 1)}
                  disabled={page >= pageCount - 1}
                >
                  بعدی
                  <ChevronLeft className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="bulletins" className="mt-4">
          <BulletinsPanel initialBulletinId={paramBulletinId} />
        </TabsContent>

        <TabsContent value="sections" className="mt-4">
          <SectionAlertsPanel />
        </TabsContent>

        <TabsContent value="preferences" className="mt-4">
          <NotificationPreferencesPanel />
        </TabsContent>
      </Tabs>

      {/* دیالوگ تأیید حذف گروهی / پاک‌سازی */}
      <AlertDialog open={confirmMode !== null} onOpenChange={(open) => !open && setConfirmMode(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmMode === "all" && "پاک کردن تمام اعلان‌ها"}
              {confirmMode === "read" && "پاک کردن اعلان‌های خوانده‌شده"}
              {confirmMode === "selected" && `حذف ${toFa(selectedIds.size)} اعلان انتخاب‌شده`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmMode === "all" &&
                `تمام ${toFa(totalAll)} اعلان موجود در صندوق شما برای همیشه حذف می‌شوند. این عملیات قابل بازگشت نیست.`}
              {confirmMode === "read" &&
                `تمام ${toFa(readCount)} اعلان خوانده‌شده حذف می‌شوند و اعلان‌های خوانده‌نشده باقی می‌مانند.`}
              {confirmMode === "selected" &&
                `${toFa(selectedIds.size)} اعلان انتخاب‌شده برای همیشه از صندوق شما حذف می‌شوند.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleteMut.isPending || clearMut.isPending}>
              انصراف
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAction}
              disabled={bulkDeleteMut.isPending || clearMut.isPending}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              تأیید و حذف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function NotificationsCenterPage() {
  return (
    <React.Suspense fallback={<Card className="p-8 text-center text-xs text-muted-foreground">در حال بارگذاری…</Card>}>
      <NotificationsCenterContent />
    </React.Suspense>
  );
}
