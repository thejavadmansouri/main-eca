"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Edit3,
  ExternalLink,
  History,
  Info,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react";

import {
  acknowledgeNotificationBulletin,
  addNotificationBulletinComment,
  createNotificationBulletin,
  deleteNotificationBulletinComment,
  getNotificationAudienceOptions,
  getNotificationBulletin,
  listNotificationBulletins,
  markNotificationBulletinRead,
  restoreNotificationBulletin,
  retractNotificationBulletin,
  updateNotificationBulletin,
  updateNotificationBulletinAudience,
  type NotificationBulletinItem,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { faDateTime, ROLE_LABELS, toFa } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export function canUserManageNotifications(
  user?: { role?: string | null; permissions?: string[] | null } | null,
): boolean {
  if (!user) return false;
  if (user.role === "ADMIN" || user.role === "MANAGER") return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes("*") || perms.includes("notifications:manage");
}

const BULLETIN_TYPE_META: Record<
  string,
  { label: string; tone: string; icon: React.ComponentType<{ className?: string }> }
> = {
  ANNOUNCEMENT: {
    label: "ابلاغ رسمی",
    tone: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    icon: Megaphone,
  },
  URGENT: {
    label: "فوری",
    tone: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30",
    icon: ShieldAlert,
  },
  WARNING: {
    label: "هشدار",
    tone: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30",
    icon: AlertTriangle,
  },
  TASK: {
    label: "دستورکار",
    tone: "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/30",
    icon: CheckCheck,
  },
  INFO: {
    label: "اطلاع‌رسانی",
    tone: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30",
    icon: Info,
  },
};

const REVISION_ACTION_LABELS: Record<string, string> = {
  PUBLISHED: "انتشار اولیه",
  EDITED: "ویرایش و اصلاحیه",
  AUDIENCE_CHANGED: "تغییر مخاطبان",
  RETRACTED: "پس‌گرفتن برای همه",
  RESTORED: "بازیابی ابلاغ",
};

interface BulletinsPanelProps {
  initialBulletinId?: string | null;
}

export function BulletinsPanel({ initialBulletinId }: BulletinsPanelProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManage = canUserManageNotifications(user);

  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [requiresAckOnly, setRequiresAckOnly] = React.useState(false);
  const [includeRetracted, setIncludeRetracted] = React.useState(false);

  const [selectedBulletinId, setSelectedBulletinId] = React.useState<string | null>(
    initialBulletinId ?? null,
  );
  const [commentDraft, setCommentDraft] = React.useState("");

  // دیالوگ انتشار/ویرایش
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingBulletin, setEditingBulletin] = React.useState<NotificationBulletinItem | null>(
    null,
  );
  const [formTitle, setFormTitle] = React.useState("");
  const [formMessage, setFormMessage] = React.useState("");
  const [formType, setFormType] = React.useState("ANNOUNCEMENT");
  const [formLinkUrl, setFormLinkUrl] = React.useState("");
  const [formAudienceScope, setFormAudienceScope] = React.useState<"ALL" | "TARGETED">("ALL");
  const [formDeptIds, setFormDeptIds] = React.useState<string[]>([]);
  const [formRoles, setFormRoles] = React.useState<string[]>([]);
  const [formUserIds, setFormUserIds] = React.useState<string[]>([]);
  const [formRequiresAck, setFormRequiresAck] = React.useState(true);
  const [formAllowComments, setFormAllowComments] = React.useState(true);
  const [formIsPinned, setFormIsPinned] = React.useState(false);
  const [formReason, setFormReason] = React.useState("");

  // دیالوگ تغییر مخاطبان
  const [audienceTarget, setAudienceTarget] = React.useState<NotificationBulletinItem | null>(
    null,
  );
  const [audienceScopeEdit, setAudienceScopeEdit] = React.useState<"ALL" | "TARGETED">("ALL");
  const [audienceDeptIdsEdit, setAudienceDeptIdsEdit] = React.useState<string[]>([]);
  const [audienceRolesEdit, setAudienceRolesEdit] = React.useState<string[]>([]);
  const [audienceUserIdsEdit, setAudienceUserIdsEdit] = React.useState<string[]>([]);
  const [audienceReason, setAudienceReason] = React.useState("");

  // دیالوگ پس‌گرفتن / بازیابی
  const [retractTarget, setRetractTarget] = React.useState<NotificationBulletinItem | null>(null);
  const [retractReason, setRetractReason] = React.useState("");
  const [restoreTarget, setRestoreTarget] = React.useState<NotificationBulletinItem | null>(null);
  const [restoreReason, setRestoreReason] = React.useState("");

  React.useEffect(() => {
    if (initialBulletinId) {
      setSelectedBulletinId(initialBulletinId);
    }
  }, [initialBulletinId]);

  React.useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const listQ = useQuery({
    queryKey: [
      "notification-bulletins",
      user?.id,
      search,
      requiresAckOnly,
      canManage && includeRetracted,
    ],
    queryFn: () =>
      listNotificationBulletins({
        search: search || undefined,
        requiresAckOnly: requiresAckOnly || undefined,
        includeRetracted: canManage && includeRetracted ? true : undefined,
        limit: 50,
      }),
    refetchInterval: 30_000,
    retry: false,
  });

  const detailQ = useQuery({
    queryKey: ["notification-bulletin", selectedBulletinId, user?.id],
    queryFn: () => getNotificationBulletin(selectedBulletinId!),
    enabled: Boolean(selectedBulletinId),
    retry: false,
  });

  const audienceQ = useQuery({
    queryKey: ["notification-audience-options", user?.id],
    queryFn: getNotificationAudienceOptions,
    enabled: canManage && (editorOpen || Boolean(audienceTarget)),
    retry: false,
  });

  const invalidateBulletins = () => {
    queryClient.invalidateQueries({ queryKey: ["notification-bulletins"] });
    queryClient.invalidateQueries({ queryKey: ["notification-bulletin"] });
    queryClient.invalidateQueries({ queryKey: ["notification-bulletins-bell"] });
    queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
    queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
  };

  // وقتی کاربر جزئیات یک ابلاغ فعال را باز می‌کند، خوانده‌شدن نسخهٔ فعلی ثبت شود
  const lastMarkedRef = React.useRef<string>("");
  React.useEffect(() => {
    const d = detailQ.data;
    if (!d || d.status !== "PUBLISHED" || !d.myState?.isRecipient || d.myState.isReadCurrent) {
      return;
    }
    const key = `${d.id}:${d.currentVersion}`;
    if (lastMarkedRef.current === key) return;
    lastMarkedRef.current = key;
    markNotificationBulletinRead(d.id)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ["notification-bulletins"] });
        queryClient.invalidateQueries({ queryKey: ["notification-bulletins-bell"] });
        queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
        queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
      })
      .catch(() => {});
  }, [detailQ.data, queryClient]);

  const createMut = useMutation({
    mutationFn: () =>
      createNotificationBulletin({
        title: formTitle.trim(),
        message: formMessage.trim(),
        type: formType,
        linkUrl: formLinkUrl.trim() || undefined,
        audienceScope: formAudienceScope,
        targetDepartmentIds: formAudienceScope === "TARGETED" ? formDeptIds : undefined,
        targetRoles: formAudienceScope === "TARGETED" ? formRoles : undefined,
        targetUserIds: formAudienceScope === "TARGETED" ? formUserIds : undefined,
        requiresAck: formRequiresAck,
        allowComments: formAllowComments,
        isPinned: formIsPinned,
      }),
    onSuccess: () => {
      invalidateBulletins();
      setEditorOpen(false);
      toast({ title: "ابلاغ جدید با موفقیت منتشر شد" });
    },
    onError: (e: any) =>
      toast({
        title: "انتشار ابلاغ ناموفق بود",
        description: e?.message || "لطفاً مخاطبان و فیلدهای الزامی را بررسی کنید.",
        variant: "destructive",
      }),
  });

  const updateMut = useMutation({
    mutationFn: () =>
      updateNotificationBulletin(editingBulletin!.id, {
        title: formTitle.trim(),
        message: formMessage.trim(),
        type: formType,
        linkUrl: formLinkUrl.trim() || null,
        requiresAck: formRequiresAck,
        allowComments: formAllowComments,
        isPinned: formIsPinned,
        reason: formReason.trim() || undefined,
      }),
    onSuccess: () => {
      invalidateBulletins();
      setEditorOpen(false);
      setEditingBulletin(null);
      toast({ title: "نسخهٔ جدید ابلاغ ثبت و به مخاطبان ارسال شد" });
    },
    onError: (e: any) =>
      toast({
        title: "ویرایش ابلاغ ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const updateAudienceMut = useMutation({
    mutationFn: () =>
      updateNotificationBulletinAudience(audienceTarget!.id, {
        audienceScope: audienceScopeEdit,
        targetDepartmentIds: audienceScopeEdit === "TARGETED" ? audienceDeptIdsEdit : [],
        targetRoles: audienceScopeEdit === "TARGETED" ? audienceRolesEdit : [],
        targetUserIds: audienceScopeEdit === "TARGETED" ? audienceUserIdsEdit : [],
        reason: audienceReason.trim() || undefined,
      }),
    onSuccess: (res) => {
      invalidateBulletins();
      setAudienceTarget(null);
      setAudienceReason("");
      toast({
        title: "مخاطبان ابلاغ به‌روزرسانی شد",
        description: `${toFa(res.recipientCount)} مخاطب فعال (${toFa(res.addedCount)} افزوده، ${toFa(res.removedCount)} حذف‌شده)`,
      });
    },
    onError: (e: any) =>
      toast({
        title: "تغییر مخاطبان ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const retractMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      retractNotificationBulletin(id, reason),
    onSuccess: () => {
      invalidateBulletins();
      setRetractTarget(null);
      setRetractReason("");
      toast({
        title: "ابلاغ برای همه پس گرفته شد",
        description: "دستگاه‌های آنلاین و آفلاین پس از اتصال، وضعیت پس‌گرفته‌شده را می‌بینند.",
      });
    },
    onError: (e: any) =>
      toast({
        title: "پس‌گرفتن ابلاغ ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const restoreMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      restoreNotificationBulletin(id, reason),
    onSuccess: () => {
      invalidateBulletins();
      setRestoreTarget(null);
      setRestoreReason("");
      toast({ title: "ابلاغ بازیابی و دوباره منتشر شد" });
    },
    onError: (e: any) =>
      toast({
        title: "بازیابی ابلاغ ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const ackMut = useMutation({
    mutationFn: acknowledgeNotificationBulletin,
    onSuccess: (res) => {
      invalidateBulletins();
      toast({ title: `مطالعهٔ نسخهٔ ${toFa(res.version)} تأیید شد` });
    },
    onError: (e: any) =>
      toast({
        title: "ثبت تأیید مطالعه ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const commentMut = useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) =>
      addNotificationBulletinComment(id, content),
    onSuccess: () => {
      setCommentDraft("");
      invalidateBulletins();
      toast({ title: "نظر شما ثبت شد" });
    },
    onError: (e: any) =>
      toast({
        title: "ثبت نظر ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const deleteCommentMut = useMutation({
    mutationFn: ({ bulletinId, commentId }: { bulletinId: string; commentId: string }) =>
      deleteNotificationBulletinComment(bulletinId, commentId),
    onSuccess: () => {
      invalidateBulletins();
      toast({ title: "نظر حذف شد" });
    },
    onError: (e: any) =>
      toast({
        title: "حذف نظر ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const openCreateDialog = () => {
    setEditingBulletin(null);
    setFormTitle("");
    setFormMessage("");
    setFormType("ANNOUNCEMENT");
    setFormLinkUrl("");
    setFormAudienceScope("ALL");
    setFormDeptIds([]);
    setFormRoles([]);
    setFormUserIds([]);
    setFormRequiresAck(true);
    setFormAllowComments(true);
    setFormIsPinned(false);
    setFormReason("");
    setEditorOpen(true);
  };

  const openEditDialog = (b: NotificationBulletinItem) => {
    setEditingBulletin(b);
    setFormTitle(b.title);
    setFormMessage(b.message);
    setFormType(b.type || "ANNOUNCEMENT");
    setFormLinkUrl(b.linkUrl || "");
    setFormRequiresAck(b.requiresAck);
    setFormAllowComments(b.allowComments);
    setFormIsPinned(b.isPinned);
    setFormReason("");
    setEditorOpen(true);
  };

  const openAudienceDialog = (b: NotificationBulletinItem) => {
    setAudienceTarget(b);
    setAudienceScopeEdit(b.audienceScope === "TARGETED" ? "TARGETED" : "ALL");
    setAudienceDeptIdsEdit(b.targetDepartmentIds ?? []);
    setAudienceRolesEdit(b.targetRoles ?? []);
    setAudienceUserIdsEdit(b.targetUserIds ?? []);
    setAudienceReason("");
  };

  const toggleInList = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const items = listQ.data?.items ?? [];
  const pendingAckCount = listQ.data?.pendingAckCount ?? 0;
  const detail = detailQ.data;
  const audienceOpts = audienceQ.data;
  const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;

  return (
    <div className="space-y-4" dir="rtl">
      {/* نوار بالای تابلو */}
      <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Megaphone className="size-4 text-primary" />
            <span className="text-sm font-bold text-foreground">
              تابلو رسمی ابلاغ‌ها و اصلاحیه‌ها
            </span>
            {pendingAckCount > 0 && (
              <Badge
                variant="outline"
                className="border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300 text-[11px] font-bold"
              >
                {toFa(pendingAckCount)} ابلاغ نیازمند تأیید مطالعه
              </Badge>
            )}
          </div>

          {canManage && (
            <Button
              size="sm"
              className="h-9 gap-1.5 text-xs font-bold"
              onClick={openCreateDialog}
            >
              <Plus className="size-3.5" />
              انتشار ابلاغ جدید
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={!requiresAckOnly ? "default" : "outline"}
            className="h-9 text-xs font-bold"
            onClick={() => setRequiresAckOnly(false)}
          >
            همهٔ ابلاغ‌ها
          </Button>
          <Button
            size="sm"
            variant={requiresAckOnly ? "default" : "outline"}
            className="h-9 text-xs font-bold"
            onClick={() => setRequiresAckOnly(true)}
          >
            نیازمند تأیید مطالعه
          </Button>

          {canManage && (
            <label className="flex items-center gap-2 rounded-lg border border-border/70 px-3 py-1.5 text-xs cursor-pointer select-none">
              <Checkbox
                checked={includeRetracted}
                onCheckedChange={(v) => setIncludeRetracted(v === true)}
                aria-label="نمایش ابلاغ‌های پس‌گرفته‌شده"
              />
              <span>نمایش پس‌گرفته‌شده‌ها (سابقهٔ ممیزی)</span>
            </label>
          )}

          <div className="relative ms-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="جستجو در عنوان یا متن ابلاغ…"
              aria-label="جستجو در تابلو ابلاغ‌ها"
              className="h-9 ps-8 pe-8 text-xs"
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
      </div>

      {/* وضعیت‌ها: آفلاین، بارگذاری، خطا، نبود داده */}
      {isOffline && (
        <Card className="border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          اتصال شبکه قطع است. پس از اتصال مجدد، آخرین وضعیت ابلاغ‌ها (از جمله ابلاغ‌های پس‌گرفته‌شده) به‌طور خودکار همگام‌سازی می‌شود.
        </Card>
      )}

      {listQ.isLoading && (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          در حال دریافت تابلو ابلاغ‌ها…
        </Card>
      )}

      {listQ.isError && (
        <Card className="p-8 text-center text-xs text-rose-600">
          خطا در دریافت ابلاغ‌ها.{(listQ.error as any)?.message ? ` (${(listQ.error as any).message})` : ""}
        </Card>
      )}

      {!listQ.isLoading && !listQ.isError && items.length === 0 && (
        <Card className="flex flex-col items-center justify-center gap-2 p-10 text-center">
          <Megaphone className="size-8 text-muted-foreground/40" />
          <p className="text-sm font-bold">ابلاغ فعالی در تابلو وجود ندارد</p>
          <p className="text-xs text-muted-foreground">
            ابلاغ‌های رسمی مدیریت، اصلاحیه‌ها و دستورالعمل‌های واحدها در این بخش نمایش داده می‌شوند.
          </p>
        </Card>
      )}

      {/* فهرست کارت‌های ابلاغ */}
      <div className="flex flex-col gap-3">
        {items.map((b) => {
          const meta = BULLETIN_TYPE_META[b.type] ?? BULLETIN_TYPE_META.ANNOUNCEMENT;
          const Icon = meta.icon;
          const isRetracted = b.status === "RETRACTED";
          const needsAck = !isRetracted && Boolean(b.myState?.needsAck);
          const isAckedCurrent = !isRetracted && Boolean(b.myState?.isAckedCurrent);
          const needsReAck =
            needsAck && (b.myState?.acknowledgedVersion ?? 0) > 0 && b.currentVersion > 1;

          return (
            <Card
              key={b.id}
              data-testid={`bulletin-card-${b.id}`}
              className={cn(
                "overflow-hidden border-border/80 transition-colors",
                b.isPinned && !isRetracted && "border-primary/40 bg-primary/[0.02]",
                isRetracted && "border-rose-500/35 bg-rose-500/[0.04] opacity-90",
              )}
            >
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <span
                    className={cn(
                      "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border",
                      meta.tone,
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {b.isPinned && (
                        <Pin className="size-3.5 text-primary shrink-0" aria-label="سنجاق‌شده" />
                      )}
                      <CardTitle className="text-sm font-bold text-foreground">
                        {b.title}
                      </CardTitle>
                      <Badge variant="outline" className={cn("h-5 px-1.5 text-[10px]", meta.tone)}>
                        {meta.label}
                      </Badge>
                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-mono">
                        نسخهٔ {toFa(b.currentVersion)}
                      </Badge>
                      {isRetracted ? (
                        <Badge variant="destructive" className="h-5 px-1.5 text-[10px]">
                          پس‌گرفته‌شده برای همه
                        </Badge>
                      ) : b.audienceScope === "TARGETED" ? (
                        <Badge variant="outline" className="h-5 px-1.5 text-[10px] gap-1">
                          <Users className="size-2.5" />
                          هدفمند
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                          همهٔ پرسنل
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>منتشرکننده: {b.createdBy?.fullName || "مدیریت"}</span>
                      <span>•</span>
                      <span>{faDateTime(b.updatedAt)}</span>
                      {b.stats && (
                        <>
                          <span>•</span>
                          <span>
                            مخاطبان: {toFa(b.stats.recipientCount)} | خوانده:{" "}
                            {toFa(b.stats.readCurrentCount)}
                            {b.requiresAck
                              ? ` | تأیید نسخه فعلی: ${toFa(b.stats.ackedCurrentCount)}`
                              : ""}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* دکمه‌های مدیریت برای مدیر اعلان‌ها */}
                {canManage && (
                  <div className="flex flex-wrap items-center gap-1">
                    {!isRetracted && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 px-2 text-[11px]"
                          onClick={() => openEditDialog(b)}
                        >
                          <Edit3 className="size-3" />
                          ویرایش
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 px-2 text-[11px]"
                          onClick={() => openAudienceDialog(b)}
                        >
                          <Users className="size-3" />
                          مخاطبان
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 px-2 text-[11px] text-rose-600 hover:bg-rose-500/10"
                          onClick={() => {
                            setRetractTarget(b);
                            setRetractReason("");
                          }}
                        >
                          <Undo2 className="size-3" />
                          پس‌گرفتن
                        </Button>
                      </>
                    )}
                    {isRetracted && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1 px-2 text-[11px] text-emerald-700 hover:bg-emerald-500/10"
                        onClick={() => {
                          setRestoreTarget(b);
                          setRestoreReason("");
                        }}
                      >
                        <RotateCcw className="size-3" />
                        بازیابی
                      </Button>
                    )}
                  </div>
                )}
              </CardHeader>

              <CardContent className="space-y-3 pt-1">
                <p className="text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap">
                  {b.message}
                </p>

                {isRetracted && b.retractReason && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                    دلیل پس‌گرفتن: {b.retractReason}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {needsAck && (
                      <Button
                        size="sm"
                        disabled={ackMut.isPending}
                        onClick={() => ackMut.mutate(b.id)}
                        className="h-9 gap-1.5 bg-amber-600 text-white hover:bg-amber-700 text-xs font-bold"
                      >
                        <CheckCircle2 className="size-3.5" />
                        {needsReAck
                          ? `تأیید مطالعه مجدد (نسخهٔ ${toFa(b.currentVersion)})`
                          : `تأیید مطالعه (نسخهٔ ${toFa(b.currentVersion)})`}
                      </Button>
                    )}

                    {isAckedCurrent && b.requiresAck && (
                      <Badge
                        variant="outline"
                        className="h-7 gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px]"
                      >
                        <CheckCircle2 className="size-3" />
                        نسخهٔ {toFa(b.currentVersion)} تأیید مطالعه شد
                      </Badge>
                    )}

                    {b.linkUrl && !isRetracted && (
                      <Button asChild size="sm" variant="outline" className="h-8 gap-1 text-[11px]">
                        <Link href={b.linkUrl}>
                          <span>مشاهده مرجع</span>
                          <ExternalLink className="size-3" />
                        </Link>
                      </Button>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-[11px] font-bold"
                    onClick={() => setSelectedBulletinId(b.id)}
                  >
                    <MessageSquare className="size-3.5" />
                    <span>نظرات ({toFa(b.commentCount)})</span>
                    {canManage && (
                      <>
                        <span>•</span>
                        <History className="size-3.5" />
                        <span>سابقه نسخه‌ها ({toFa(b.revisionCount)})</span>
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* دیالوگ جزئیات، نظرات و سابقه نسخه‌ها */}
      <Dialog
        open={Boolean(selectedBulletinId)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedBulletinId(null);
            setCommentDraft("");
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base font-bold">
              <span>{detail?.title || "جزئیات ابلاغ"}</span>
              {detail && (
                <Badge variant="secondary" className="text-[11px] font-mono">
                  نسخهٔ {toFa(detail.currentVersion)}
                </Badge>
              )}
              {detail?.status === "RETRACTED" && (
                <Badge variant="destructive" className="text-[11px]">
                  پس‌گرفته‌شده
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {detail?.isRetractedView
                ? "این ابلاغ توسط مدیریت پس گرفته شده و دیگر در تابلو فعال نیست."
                : "مطالعهٔ متن ابلاغ، ثبت نظر و بررسی سابقه نسخه‌ها"}
            </DialogDescription>
          </DialogHeader>

          {detailQ.isLoading && (
            <div className="py-8 text-center text-xs text-muted-foreground">
              در حال دریافت جزئیات ابلاغ…
            </div>
          )}

          {detailQ.isError && (
            <div className="py-6 text-center text-xs text-rose-600">
              {(detailQ.error as any)?.message || "امکان مشاهدهٔ این ابلاغ وجود ندارد."}
            </div>
          )}

          {detail && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs leading-relaxed whitespace-pre-wrap">
                {detail.message}
              </div>

              {detail.status === "PUBLISHED" && detail.myState?.needsAck && (
                <Button
                  size="sm"
                  disabled={ackMut.isPending}
                  onClick={() => ackMut.mutate(detail.id)}
                  className="h-9 gap-1.5 bg-amber-600 text-white hover:bg-amber-700 text-xs font-bold"
                >
                  <CheckCircle2 className="size-3.5" />
                  تأیید مطالعهٔ نسخهٔ {toFa(detail.currentVersion)}
                </Button>
              )}

              {/* بخش نظرات */}
              {!detail.isRetractedView && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold">
                      <MessageSquare className="size-3.5 text-primary" />
                      نظرات و پرسش‌ها ({toFa(detail.comments?.length ?? 0)})
                    </h4>
                  </div>

                  {detail.comments?.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
                      هنوز نظری ثبت نشده است.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {detail.comments.map((c) => {
                        const canDelete = canManage || c.authorId === user?.id;
                        return (
                          <div
                            key={c.id}
                            className="rounded-lg border border-border/70 bg-card p-2.5 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-[11px]">
                                <span className="font-bold text-foreground">
                                  {c.author?.fullName || "کاربر"}
                                </span>
                                <Badge variant="outline" className="h-4 px-1.5 text-[9.5px]">
                                  روی نسخهٔ {toFa(c.bulletinVersion)}
                                </Badge>
                                <span className="text-muted-foreground">
                                  {faDateTime(c.createdAt)}
                                </span>
                              </div>
                              {canDelete && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="size-6 text-muted-foreground hover:text-rose-600"
                                  aria-label="حذف نظر"
                                  disabled={deleteCommentMut.isPending}
                                  onClick={() =>
                                    deleteCommentMut.mutate({
                                      bulletinId: detail.id,
                                      commentId: c.id,
                                    })
                                  }
                                >
                                  <Trash2 className="size-3" />
                                </Button>
                              )}
                            </div>
                            <p className="text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap">
                              {c.content}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {detail.status === "PUBLISHED" && (detail.allowComments || canManage) && (
                    <div className="flex gap-2 pt-1">
                      <Input
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value)}
                        placeholder="نظر یا پرسش خود را بنویسید…"
                        aria-label="متن نظر روی ابلاغ"
                        className="h-9 text-xs"
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && commentDraft.trim() && !commentMut.isPending) {
                            commentMut.mutate({ id: detail.id, content: commentDraft.trim() });
                          }
                        }}
                      />
                      <Button
                        size="sm"
                        className="h-9 gap-1 px-3 text-xs font-bold"
                        disabled={!commentDraft.trim() || commentMut.isPending}
                        onClick={() =>
                          commentMut.mutate({ id: detail.id, content: commentDraft.trim() })
                        }
                      >
                        <Send className="size-3.5" />
                        ارسال نظر
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* سابقهٔ نسخه‌ها (فقط برای مدیران مجاز) */}
              {detail.canManage && detail.revisions && detail.revisions.length > 0 && (
                <div className="space-y-2 border-t border-border/70 pt-3">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold">
                    <History className="size-3.5 text-primary" />
                    سابقهٔ نسخه‌ها و ممیزی ({toFa(detail.revisions.length)})
                  </h4>
                  <div className="space-y-1.5">
                    {detail.revisions.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-lg border border-border/70 bg-muted/15 p-2.5 text-[11px] space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary" className="h-4.5 px-1.5 text-[10px] font-mono">
                            نسخهٔ {toFa(rev.version)}
                          </Badge>
                          <span className="font-bold text-foreground">
                            {REVISION_ACTION_LABELS[rev.action] || rev.action}
                          </span>
                          <span className="text-muted-foreground">
                            توسط {rev.actor?.fullName || "مدیر"} — {faDateTime(rev.createdAt)}
                          </span>
                        </div>
                        {rev.reason && (
                          <p className="text-muted-foreground">دلیل: {rev.reason}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* گزارش مطالعه و تأیید گیرندگان (فقط برای مدیران مجاز) */}
              {detail.canManage && detail.recipients && detail.recipients.length > 0 && (
                <div className="space-y-2 border-t border-border/70 pt-3">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold">
                    <Users className="size-3.5 text-primary" />
                    وضعیت مطالعه و تأیید گیرندگان ({toFa(detail.recipients.length)})
                  </h4>
                  <div className="max-h-52 overflow-y-auto rounded-lg border border-border/70 divide-y divide-border/60">
                    {detail.recipients.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground">
                            {rec.user?.fullName || rec.userId}
                          </span>
                          {!rec.isActive && (
                            <Badge variant="outline" className="h-4 px-1 text-[9.5px] text-rose-600">
                              خارج از مخاطب فعلی
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <span>
                            خوانده:{" "}
                            {rec.readVersion > 0 ? `نسخهٔ ${toFa(rec.readVersion)}` : "خوانده‌نشده"}
                          </span>
                          {detail.requiresAck && (
                            <Badge
                              variant="outline"
                              className={cn(
                                "h-5 px-1.5 text-[10px]",
                                rec.acknowledgedVersion >= detail.currentVersion
                                  ? "border-emerald-500/40 text-emerald-700"
                                  : "border-amber-500/40 text-amber-700",
                              )}
                            >
                              {rec.acknowledgedVersion >= detail.currentVersion
                                ? `تأیید نسخهٔ ${toFa(rec.acknowledgedVersion)}`
                                : rec.acknowledgedVersion > 0
                                  ? `تأیید نسخهٔ قبلی (${toFa(rec.acknowledgedVersion)})`
                                  : "در انتظار تأیید"}
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* دیالوگ انتشار یا ویرایش ابلاغ */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingBulletin
                ? `ویرایش ابلاغ (ثبت نسخهٔ ${toFa(editingBulletin.currentVersion + 1)})`
                : "انتشار ابلاغ رسمی جدید"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingBulletin
                ? "نسخهٔ قبلی در سابقهٔ نسخه‌ها حفظ می‌شود و نیاز به تأیید مطالعه برای نسخهٔ جدید به‌روز می‌گردد."
                : "مخاطبان ابلاغ را (همه یا چند واحد سازمانی، نقش و کاربر) مشخص کنید."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="bulletin-title" className="text-xs">
                عنوان ابلاغ *
              </Label>
              <Input
                id="bulletin-title"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="مثلاً: برنامهٔ شیفت جدید واحد برش و مونتاژ"
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">نوع ابلاغ</Label>
              <Select value={formType} onValueChange={setFormType}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ANNOUNCEMENT">ابلاغ رسمی (ANNOUNCEMENT)</SelectItem>
                  <SelectItem value="URGENT">فوری و اضطراری (URGENT)</SelectItem>
                  <SelectItem value="WARNING">هشدار کاری (WARNING)</SelectItem>
                  <SelectItem value="TASK">دستورکار (TASK)</SelectItem>
                  <SelectItem value="INFO">اطلاع‌رسانی عمومی (INFO)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="bulletin-message" className="text-xs">
                متن ابلاغ *
              </Label>
              <Textarea
                id="bulletin-message"
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                rows={4}
                placeholder="متن کامل ابلاغ یا دستورالعمل را بنویسید…"
                className="text-xs leading-relaxed"
              />
            </div>

            {!editingBulletin && (
              <div className="space-y-2 rounded-xl border border-border/80 bg-muted/15 p-3">
                <Label className="text-xs font-bold">مخاطبان ابلاغ *</Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={formAudienceScope === "ALL" ? "default" : "outline"}
                    className="h-8 text-xs"
                    onClick={() => setFormAudienceScope("ALL")}
                  >
                    همهٔ پرسنل فعال
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={formAudienceScope === "TARGETED" ? "default" : "outline"}
                    className="h-8 text-xs"
                    onClick={() => setFormAudienceScope("TARGETED")}
                  >
                    هدفمند (واحد / نقش / فرد)
                  </Button>
                </div>

                {formAudienceScope === "TARGETED" && (
                  <div className="space-y-3 pt-2">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-muted-foreground">
                        واحدهای سازمانی:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(audienceOpts?.departments ?? []).map((d) => {
                          const checked = formDeptIds.includes(d.id);
                          return (
                            <Button
                              key={d.id}
                              type="button"
                              size="sm"
                              variant={checked ? "default" : "outline"}
                              className="h-7 text-[11px]"
                              onClick={() => toggleInList(formDeptIds, d.id, setFormDeptIds)}
                            >
                              {d.name} ({toFa(d.memberCount)})
                            </Button>
                          );
                        })}
                        {(audienceOpts?.departments ?? []).length === 0 && (
                          <span className="text-[11px] text-muted-foreground">
                            واحد فعالی ثبت نشده است.
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-muted-foreground">نقش‌ها:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {(audienceOpts?.roles ?? []).map((r) => {
                          const checked = formRoles.includes(r.key);
                          return (
                            <Button
                              key={r.key}
                              type="button"
                              size="sm"
                              variant={checked ? "default" : "outline"}
                              className="h-7 text-[11px]"
                              onClick={() => toggleInList(formRoles, r.key, setFormRoles)}
                            >
                              {r.label}
                            </Button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-muted-foreground">
                        افراد مشخص ({toFa(formUserIds.length)} انتخاب‌شده):
                      </span>
                      <div className="max-h-32 overflow-y-auto rounded-lg border border-border/70 bg-background p-2 space-y-1">
                        {(audienceOpts?.users ?? []).map((u) => (
                          <label
                            key={u.id}
                            className="flex items-center gap-2 text-[11px] cursor-pointer py-0.5"
                          >
                            <Checkbox
                              checked={formUserIds.includes(u.id)}
                              onCheckedChange={() => toggleInList(formUserIds, u.id, setFormUserIds)}
                            />
                            <span className="font-medium">{u.fullName}</span>
                            <span className="text-muted-foreground">
                              ({ROLE_LABELS[u.role] || u.role}
                              {u.departmentName ? ` — ${u.departmentName}` : ""})
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {editingBulletin && (
              <div className="space-y-1">
                <Label htmlFor="bulletin-edit-reason" className="text-xs">
                  علت ویرایش / توضیح اصلاحیه (در سابقهٔ نسخه ثبت می‌شود)
                </Label>
                <Input
                  id="bulletin-edit-reason"
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  placeholder="مثلاً: اصلاح ساعت شروع شیفت دوم"
                  className="text-xs"
                />
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="bulletin-link" className="text-xs">
                پیوند مرجع (اختیاری)
              </Label>
              <Input
                id="bulletin-link"
                value={formLinkUrl}
                onChange={(e) => setFormLinkUrl(e.target.value)}
                placeholder="/admin/wood-industry یا /admin/hr"
                className="text-xs font-mono"
                dir="ltr"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-border/70 p-3">
              <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span>الزام تأیید مطالعه نسخه‌دار توسط مخاطبان</span>
                <Switch checked={formRequiresAck} onCheckedChange={setFormRequiresAck} />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span>امکان ثبت نظر و پرسش زیر ابلاغ</span>
                <Switch checked={formAllowComments} onCheckedChange={setFormAllowComments} />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                <span>سنجاق در بالای تابلو</span>
                <Switch checked={formIsPinned} onCheckedChange={setFormIsPinned} />
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditorOpen(false)}
              disabled={createMut.isPending || updateMut.isPending}
              className="text-xs"
            >
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={
                !formTitle.trim() ||
                !formMessage.trim() ||
                createMut.isPending ||
                updateMut.isPending
              }
              onClick={() => (editingBulletin ? updateMut.mutate() : createMut.mutate())}
              className="text-xs font-bold"
            >
              {editingBulletin ? "ثبت نسخهٔ جدید" : "انتشار ابلاغ"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ تغییر مخاطبان */}
      <Dialog open={Boolean(audienceTarget)} onOpenChange={(o) => !o && setAudienceTarget(null)}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">تغییر مخاطبان ابلاغ</DialogTitle>
            <DialogDescription className="text-xs">
              کاربران حذف‌شده بلافاصله دسترسی به ابلاغ را از دست می‌دهند ولی سابقهٔ مطالعهٔ قبلی آن‌ها برای ممیزی محفوظ می‌ماند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={audienceScopeEdit === "ALL" ? "default" : "outline"}
                className="h-8 text-xs"
                onClick={() => setAudienceScopeEdit("ALL")}
              >
                همهٔ پرسنل فعال
              </Button>
              <Button
                type="button"
                size="sm"
                variant={audienceScopeEdit === "TARGETED" ? "default" : "outline"}
                className="h-8 text-xs"
                onClick={() => setAudienceScopeEdit("TARGETED")}
              >
                هدفمند
              </Button>
            </div>

            {audienceScopeEdit === "TARGETED" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {(audienceOpts?.departments ?? []).map((d) => (
                    <Button
                      key={d.id}
                      type="button"
                      size="sm"
                      variant={audienceDeptIdsEdit.includes(d.id) ? "default" : "outline"}
                      className="h-7 text-[11px]"
                      onClick={() =>
                        toggleInList(audienceDeptIdsEdit, d.id, setAudienceDeptIdsEdit)
                      }
                    >
                      {d.name}
                    </Button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(audienceOpts?.roles ?? []).map((r) => (
                    <Button
                      key={r.key}
                      type="button"
                      size="sm"
                      variant={audienceRolesEdit.includes(r.key) ? "default" : "outline"}
                      className="h-7 text-[11px]"
                      onClick={() =>
                        toggleInList(audienceRolesEdit, r.key, setAudienceRolesEdit)
                      }
                    >
                      {r.label}
                    </Button>
                  ))}
                </div>
                <div className="max-h-36 overflow-y-auto rounded-lg border border-border/70 p-2 space-y-1">
                  {(audienceOpts?.users ?? []).map((u) => (
                    <label key={u.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <Checkbox
                        checked={audienceUserIdsEdit.includes(u.id)}
                        onCheckedChange={() =>
                          toggleInList(audienceUserIdsEdit, u.id, setAudienceUserIdsEdit)
                        }
                      />
                      <span>{u.fullName}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">علت تغییر مخاطبان (اختیاری)</Label>
              <Input
                value={audienceReason}
                onChange={(e) => setAudienceReason(e.target.value)}
                placeholder="مثلاً: اضافه شدن واحد کنترل کیفیت"
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setAudienceTarget(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={updateAudienceMut.isPending}
              onClick={() => updateAudienceMut.mutate()}
              className="text-xs font-bold"
            >
              ذخیره مخاطبان جدید
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ پس‌گرفتن برای همه */}
      <Dialog open={Boolean(retractTarget)} onOpenChange={(o) => !o && setRetractTarget(null)}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600">
              پس‌گرفتن ابلاغ برای همهٔ مخاطبان
            </DialogTitle>
            <DialogDescription className="text-xs">
              این ابلاغ از تابلو و دستگاه‌های تمام مخاطبان (حتی دستگاه‌های آفلاین پس از اتصال مجدد) جمع‌آوری می‌شود. سند مبدأ و سابقهٔ ممیزی بدون تغییر حفظ می‌شوند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 py-1">
            <Label htmlFor="retract-reason" className="text-xs">
              دلیل پس‌گرفتن (در سابقهٔ ممیزی ثبت می‌شود)
            </Label>
            <Textarea
              id="retract-reason"
              value={retractReason}
              onChange={(e) => setRetractReason(e.target.value)}
              rows={3}
              placeholder="مثلاً: تغییر تصمیم مدیریت و انتشار ابلاغیهٔ جایگزین"
              className="text-xs"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setRetractTarget(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={retractMut.isPending}
              onClick={() =>
                retractTarget &&
                retractMut.mutate({ id: retractTarget.id, reason: retractReason.trim() || undefined })
              }
              className="text-xs font-bold"
            >
              تأیید و پس‌گرفتن برای همه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ بازیابی */}
      <Dialog open={Boolean(restoreTarget)} onOpenChange={(o) => !o && setRestoreTarget(null)}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">بازیابی ابلاغ پس‌گرفته‌شده</DialogTitle>
            <DialogDescription className="text-xs">
              ابلاغ دوباره با نسخهٔ جدید برای مخاطبان فعال منتشر می‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 py-1">
            <Label htmlFor="restore-reason" className="text-xs">
              دلیل بازیابی (اختیاری)
            </Label>
            <Input
              id="restore-reason"
              value={restoreReason}
              onChange={(e) => setRestoreReason(e.target.value)}
              placeholder="مثلاً: تأیید نهایی مدیریت"
              className="text-xs"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setRestoreTarget(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={restoreMut.isPending}
              onClick={() =>
                restoreTarget &&
                restoreMut.mutate({ id: restoreTarget.id, reason: restoreReason.trim() || undefined })
              }
              className="text-xs font-bold"
            >
              بازیابی و انتشار مجدد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
