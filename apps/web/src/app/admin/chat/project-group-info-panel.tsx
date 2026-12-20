"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  ExternalLink,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Play,
  Plus,
  Ruler,
  Scissors,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Wrench,
  X,
} from "lucide-react";
import {
  createProjectGroupAsset,
  deleteProjectGroupAsset,
  downloadChatAttachment,
  getChatAttachmentBlobUrl,
  getProjectGroupInfo,
  isProtectedChatAttachmentUrl,
  updateProjectGroupSettings,
  uploadChatAttachment,
  type ProjectGroupSettings,
} from "@/lib/api";
import { faDate, ROLE_LABELS, toFa } from "@/lib/format";
import { stationLabelFa } from "@/lib/workshop-stations";
import { cn } from "@/lib/utils";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useToast } from "@/hooks/use-toast";

type DossierTab = "progress" | "measurements" | "photos" | "manage";

const DELIVERY_LABELS: Record<string, string> = {
  WORKSHOP: "تحویل در کارگاه",
  PROJECT_ADDRESS: "ارسال به آدرس پروژه",
  NOT_SPECIFIED: "هنوز مشخص نیست",
};

const HARDWARE_LABELS: Record<string, string> = {
  NONE: "بدون یراق",
  WORKSHOP: "یراق در کارگاه",
  ON_SITE: "یراق و مونتاژ در محل",
};

const SERVICE_LABELS: Record<string, string> = {
  CUTTING: "برش",
  EDGE_BANDING: "نوار لبه",
  CNC: "CNC",
  ASSEMBLY: "مونتاژ",
  FINISHING: "رنگ و پرداخت",
  INSTALLATION: "نصب",
  VENEER_PRESS: "پرس روکش",
  GLUE: "چسب وکیوم",
  GLASS: "شیشه و آلومینیوم",
};

const PRIORITY_LABELS: Record<number, { label: string; cls: string }> = {
  1: { label: "عادی", cls: "bg-muted text-muted-foreground border-border" },
  2: { label: "فوری", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25" },
  3: { label: "اضطراری", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25" },
};

const SOURCE_LABELS: Record<string, string> = {
  GROUP: "گروه پروژه",
  STAGE: "مرحله تولید",
  POST: "گزارش کارگاه",
};

const SETTING_TOGGLES: Array<{
  key: keyof ProjectGroupSettings;
  label: string;
  hint: string;
}> = [
  {
    key: "showProductionProgress",
    label: "نمایش روند، مسیر تولید و گزارش مراحل",
    hint: "ایستگاه‌های مسیر تولید، درصد پیشرفت و گزارش‌های مراحل",
  },
  {
    key: "showMeasurements",
    label: "نمایش لیست اندازه‌ها و قطعات",
    hint: "جدول ابعاد برش، پروفیل‌ها و لیست اندازه‌های ثبت‌شده",
  },
  {
    key: "showProjectPhotos",
    label: "نمایش گالری عکس‌های پروژه",
    hint: "عکس‌های آپلودشده در گروه، ایستگاه‌ها و کارنامه پروژه",
  },
  {
    key: "showOrderNotes",
    label: "نمایش توضیحات فنی سفارش",
    hint: "یادداشت‌های اجرایی و دستورالعمل ساخت",
  },
  {
    key: "showCustomerName",
    label: "نمایش نام مشتری در پرونده گروه",
    hint: "نمایش نام سفارش‌دهنده بدون شماره تلفن",
  },
  {
    key: "showCustomerPhoneToManagers",
    label: "نمایش شماره تلفن مشتری برای مدیریت",
    hint: "شماره تماس مشتری در هر حالت برای پرسنل غیرمدیریت مخفی می‌ماند",
  },
  {
    key: "showDeliveryInfo",
    label: "نمایش آدرس تحویل و اطلاعات نصب",
    hint: "محل تحویل و نام نصاب مسئول پروژه",
  },
  {
    key: "allowMemberUploads",
    label: "اجازه افزودن عکس و لیست اندازه توسط سایر اعضا",
    hint: "در صورت غیرفعال‌بودن، فقط مدیریت می‌تواند عکس یا اندازه اضافه کند",
  },
];

function ProtectedProjectImage({
  url,
  alt,
  className,
}: {
  url: string;
  alt: string;
  className?: string;
}) {
  const [src, setSrc] = React.useState<string | null>(() =>
    url && !isProtectedChatAttachmentUrl(url) ? url : null,
  );
  const [loading, setLoading] = React.useState(() =>
    Boolean(url && isProtectedChatAttachmentUrl(url)),
  );
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!url) {
      setSrc(null);
      setLoading(false);
      setFailed(true);
      return;
    }
    if (!isProtectedChatAttachmentUrl(url)) {
      setSrc(url);
      setLoading(false);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    getChatAttachmentBlobUrl(url)
      .then((resolved) => {
        if (!cancelled) {
          setSrc(resolved);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSrc(null);
          setFailed(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (loading) {
    return (
      <div className={cn("flex items-center justify-center bg-muted/50 text-muted-foreground", className)}>
        <Loader2 className="size-4 animate-spin" />
      </div>
    );
  }
  if (failed || !src) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-1 bg-muted/50 text-muted-foreground text-[10px]", className)}>
        <ImageIcon className="size-4" />
        <span>خطا در بارگذاری</span>
      </div>
    );
  }
  return <img src={src} alt={alt} className={className} />;
}

export function ProjectGroupInfoPanel({
  groupId,
  expanded,
  onToggleExpanded,
  canAccessOrderPage,
  onOpenEditGroup,
}: {
  groupId: string;
  expanded: boolean;
  onToggleExpanded: () => void;
  canAccessOrderPage: boolean;
  onOpenEditGroup?: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = React.useState<DossierTab>("progress");
  const [lightboxPhoto, setLightboxPhoto] = React.useState<{ url: string; title: string } | null>(null);

  // فرم افزودن ردیف/فایل اندازه
  const [showAddMeasurement, setShowAddMeasurement] = React.useState(false);
  const [measureTitle, setMeasureTitle] = React.useState("");
  const [measureDimensions, setMeasureDimensions] = React.useState("");
  const [measureNotes, setMeasureNotes] = React.useState("");
  const [measureFile, setMeasureFile] = React.useState<File | null>(null);

  // فرم افزودن عکس پروژه
  const [showAddPhoto, setShowAddPhoto] = React.useState(false);
  const [photoTitle, setPhotoTitle] = React.useState("");
  const [photoNotes, setPhotoNotes] = React.useState("");
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);

  const infoQ = useQuery({
    queryKey: ["project-group-info", groupId],
    queryFn: () => getProjectGroupInfo(groupId),
    enabled: Boolean(groupId),
    staleTime: 20_000,
  });

  const data = infoQ.data;
  const order = data?.order;
  const measurements = data?.measurements ?? [];
  const photos = data?.photos ?? [];
  const isManager = Boolean(data?.viewer?.isManager);
  const canUploadAssets = Boolean(data?.viewer?.canUploadAssets);
  const settings = data?.settings;
  const priorityMeta = PRIORITY_LABELS[order?.priority ?? 1] ?? PRIORITY_LABELS[1];

  const availableTabs = React.useMemo(() => {
    const tabs: Array<{ key: DossierTab; label: string }> = [
      { key: "progress", label: "روند تولید" },
    ];
    if (!settings || settings.showMeasurements) {
      const count = (data?.cuttingList?.totalRows ?? 0) + (data?.measurements?.length ?? 0);
      tabs.push({
        key: "measurements",
        label: count > 0 ? `لیست اندازه‌ها (${toFa(count)})` : "لیست اندازه‌ها",
      });
    }
    if (!settings || settings.showProjectPhotos) {
      const photoCount = data?.photos?.length ?? 0;
      tabs.push({
        key: "photos",
        label: photoCount > 0 ? `عکس‌های پروژه (${toFa(photoCount)})` : "عکس‌های پروژه",
      });
    }
    if (isManager) {
      tabs.push({ key: "manage", label: "مدیریت گروه" });
    }
    return tabs;
  }, [data?.cuttingList?.totalRows, data?.measurements?.length, data?.photos?.length, isManager, settings]);

  React.useEffect(() => {
    if (!availableTabs.some((t) => t.key === activeTab)) {
      setActiveTab("progress");
    }
  }, [activeTab, availableTabs]);

  const settingsMut = useMutation({
    mutationFn: (patch: Partial<ProjectGroupSettings>) =>
      updateProjectGroupSettings(groupId, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-group-info", groupId] });
      queryClient.invalidateQueries({ queryKey: ["chat-groups"] });
      toast({ title: "تنظیمات گروه پروژه ذخیره شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ذخیره تنظیمات",
        description: err?.message || "دسترسی کافی برای تغییر تنظیمات ندارید.",
        variant: "destructive",
      });
    },
  });

  const addAssetMut = useMutation({
    mutationFn: async (input: {
      kind: "PHOTO" | "MEASUREMENT";
      title: string;
      dimensions?: string;
      notes?: string;
      file?: File | null;
    }) => {
      let attachmentUrl: string | undefined;
      if (input.file) {
        const uploaded = await uploadChatAttachment(input.file);
        attachmentUrl = uploaded.url;
      }
      return createProjectGroupAsset(groupId, {
        kind: input.kind,
        title: input.title,
        ...(input.dimensions ? { dimensions: input.dimensions } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
        ...(attachmentUrl ? { attachmentUrl } : {}),
      });
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["project-group-info", groupId] });
      if (vars.kind === "MEASUREMENT") {
        setMeasureTitle("");
        setMeasureDimensions("");
        setMeasureNotes("");
        setMeasureFile(null);
        setShowAddMeasurement(false);
        toast({ title: "اندازه جدید به لیست پروژه اضافه شد" });
      } else {
        setPhotoTitle("");
        setPhotoNotes("");
        setPhotoFile(null);
        setShowAddPhoto(false);
        toast({ title: "عکس پروژه با موفقیت ثبت شد" });
      }
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت اطلاعات پروژه",
        description: err?.message || "ثبت فایل یا اندازه انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const deleteAssetMut = useMutation({
    mutationFn: (assetId: string) => deleteProjectGroupAsset(groupId, assetId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-group-info", groupId] });
      toast({ title: "آیتم حذف شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در حذف آیتم",
        description: err?.message || "حذف انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const handleOpenManageTab = () => {
    setActiveTab("manage");
    if (!expanded) onToggleExpanded();
  };

  return (
    <div
      data-testid="project-group-info-panel"
      className="shrink-0 border-b border-border/80 bg-muted/35 text-right"
      dir="rtl"
    >
      {/* نوار خلاصه همیشه در دسترس — فقط روند تولید */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold text-primary border border-primary/20">
            <FolderKanban className="size-3" />
            {order?.code || "پروژه"}
          </span>

          {infoQ.isLoading && !data ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 className="size-3 animate-spin" />
              در حال دریافت روند تولید پروژه...
            </span>
          ) : order ? (
            <>
              <span className="text-xs font-bold text-foreground truncate max-w-[220px] sm:max-w-xs">
                {order.projectTitle || order.productName || "سفارش تولید"}
              </span>
              {order.currentStage && (
                <span className="rounded-md bg-card px-2 py-0.5 text-[10px] font-semibold text-foreground border border-border/80">
                  {stationLabelFa(order.currentStage)}
                </span>
              )}
              <span className="font-mono text-[11px] font-bold text-[#007aff] tabular-nums">
                {toFa(order.progressPercent ?? 0)}٪
              </span>
              {(order.dueDate || order.estimatedCompletionDate) && (
                <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                  <Calendar className="size-3" />
                  تحویل: {faDate(order.dueDate || order.estimatedCompletionDate)}
                </span>
              )}
              {order.isDelayed && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="size-3" />
                  تاخیر
                </span>
              )}
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {data?.group && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground border border-border/70">
              <Users className="size-3 text-primary" />
              {toFa(data.group.memberCount)} عضو
            </span>
          )}
          {isManager && (
            <button
              type="button"
              data-testid="project-group-manage-btn"
              onClick={handleOpenManageTab}
              className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/20 transition-colors cursor-pointer"
            >
              <Settings className="size-3.5" />
              <span>مدیریت گروه</span>
            </button>
          )}
          <button
            type="button"
            data-testid="project-group-info-toggle"
            onClick={onToggleExpanded}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <span>اطلاعات پروژه</span>
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>

      {/* پنل بازشونده پرونده تولید پروژه */}
      {expanded && (
        <div className="border-t border-border/70 bg-card/90 px-4 py-3 space-y-3 max-h-[48vh] overflow-y-auto">
          {infoQ.isError ? (
            <p className="text-xs text-destructive">
              خطا در دریافت اطلاعات پروژه. لطفاً دوباره تلاش کنید.
            </p>
          ) : !data || !order ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground justify-center">
              <Loader2 className="size-4 animate-spin text-primary" />
              <span>در حال بارگذاری روند تولید پروژه...</span>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                <div className="flex flex-wrap items-center gap-1">
                  {availableTabs.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      data-testid={`project-group-tab-${t.key}`}
                      onClick={() => setActiveTab(t.key)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1",
                        activeTab === t.key
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted/60 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t.key === "manage" && <Settings className="size-3" />}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>

                {isManager && canAccessOrderPage && (
                  <Link
                    href={`/admin/wood-industry?search=${encodeURIComponent(order.code)}`}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                  >
                    <span>باز کردن پرونده کامل سفارش</span>
                    <ExternalLink className="size-3" />
                  </Link>
                )}
              </div>

              {/* تب ۱: روند تولید */}
              {activeTab === "progress" && (
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-foreground">
                          {order.productName || "سفارش تولید"} ({toFa(order.targetQuantity)} عدد)
                        </span>
                        <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-bold", priorityMeta.cls)}>
                          اولویت: {priorityMeta.label}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-extrabold text-[#007aff] tabular-nums">
                        پیشرفت کل: {toFa(order.progressPercent ?? 0)}٪
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#007aff] transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, order.progressPercent ?? 0))}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                      {order.startDate && <span>شروع: {faDate(order.startDate)}</span>}
                      {order.dueDate && <span>موعد تحویل: {faDate(order.dueDate)}</span>}
                      {order.estimatedCompletionDate && (
                        <span>تخمین اتمام: {faDate(order.estimatedCompletionDate)}</span>
                      )}
                      {order.hardwareScope && (
                        <span>
                          یراق: {HARDWARE_LABELS[order.hardwareScope] || order.hardwareScope}
                        </span>
                      )}
                      {order.requiredServices.length > 0 && (
                        <span>
                          خدمات: {order.requiredServices.map((s) => SERVICE_LABELS[s] || s).join("، ")}
                        </span>
                      )}
                    </div>

                    {order.isPaused && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                        تولید موقتاً متوقف است{order.pauseReason ? `: ${order.pauseReason}` : "."}
                      </div>
                    )}
                  </div>

                  {settings?.showProductionProgress !== false && (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                      <span className="font-bold text-foreground flex items-center gap-1.5">
                        <Compass className="size-3.5 text-primary" />
                        مسیر ایستگاه‌های تولید
                      </span>
                      {data.route.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {data.route.map((st, idx) => (
                            <React.Fragment key={`${st.stationCode}-${idx}`}>
                              <div
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px]",
                                  st.isCompleted
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    : st.isCurrent
                                      ? "border-primary/40 bg-primary/10 text-primary font-bold"
                                      : "border-border bg-card text-muted-foreground",
                                )}
                              >
                                {st.isCompleted ? (
                                  <CheckCircle2 className="size-3" />
                                ) : st.isCurrent ? (
                                  <Play className="size-3" />
                                ) : (
                                  <span className="font-mono text-[10px]">{toFa(idx + 1)}</span>
                                )}
                                <span>{st.stationName}</span>
                                {st.assignedUserName && (
                                  <span className="opacity-75">({st.assignedUserName})</span>
                                )}
                              </div>
                              {idx < data.route.length - 1 && (
                                <span className="text-muted-foreground">←</span>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">مسیر ایستگاه ثبت نشده است.</p>
                      )}
                    </div>
                  )}

                  {(settings?.showCustomerName ||
                    (isManager && order.customerPhone) ||
                    settings?.showDeliveryInfo ||
                    (settings?.showOrderNotes && order.notes)) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(settings?.showCustomerName || (isManager && order.customerPhone)) && (
                        <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-1.5">
                          <span className="font-bold text-foreground block">مشخصات کارفرما / پروژه</span>
                          {settings?.showCustomerName && (
                            <p className="text-muted-foreground">
                              مشتری:{" "}
                              <strong className="text-foreground">
                                {order.customerName || "ثبت نشده"}
                              </strong>
                            </p>
                          )}
                          {settings?.showCustomerName && order.endClientName && (
                            <p className="text-muted-foreground">
                              کارفرمای نهایی:{" "}
                              <strong className="text-foreground">{order.endClientName}</strong>
                            </p>
                          )}
                          {isManager && order.customerPhone && (
                            <p
                              data-testid="project-group-manager-customer-phone"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                            >
                              <Lock className="size-3 shrink-0" />
                              <span>شماره مشتری (فقط مدیریت):</span>
                              <span className="font-mono" dir="ltr">
                                {order.customerPhone}
                              </span>
                            </p>
                          )}
                        </div>
                      )}

                      {settings?.showDeliveryInfo && (
                        <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-1.5">
                          <span className="font-bold text-foreground flex items-center gap-1.5">
                            <MapPin className="size-3.5 text-primary" />
                            تحویل و نصب
                          </span>
                          <p className="text-muted-foreground">
                            محل تحویل:{" "}
                            <strong className="text-foreground">
                              {(order.deliveryDestination &&
                                DELIVERY_LABELS[order.deliveryDestination]) ||
                                order.deliveryDestination ||
                                "—"}
                            </strong>
                          </p>
                          {order.deliveryAddress && (
                            <p className="text-muted-foreground">
                              نشانی: <span className="text-foreground">{order.deliveryAddress}</span>
                            </p>
                          )}
                          {order.assignedInstaller && (
                            <p className="text-muted-foreground flex items-center gap-1">
                              <Wrench className="size-3 text-emerald-600" />
                              نصاب: <strong className="text-foreground">{order.assignedInstaller}</strong>
                              {isManager && order.installerPhone ? ` (${order.installerPhone})` : ""}
                            </p>
                          )}
                        </div>
                      )}

                      {settings?.showOrderNotes && order.notes && (
                        <div className="md:col-span-2 rounded-xl border border-border/70 bg-background/70 p-3 space-y-1">
                          <span className="font-bold text-foreground">توضیحات فنی سفارش</span>
                          <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                            {order.notes}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {settings?.showProductionProgress !== false && (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                      <span className="font-bold text-foreground block">
                        گزارش مراحل تولید ({toFa(data.recentUpdates.length)})
                      </span>
                      {data.recentUpdates.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">
                          هنوز گزارشی از مراحل ثبت نشده است.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {data.recentUpdates.map((u) => (
                            <div
                              key={u.id}
                              className="rounded-lg border border-border/60 bg-card/60 px-2.5 py-2 space-y-0.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-foreground text-[11px]">
                                  {u.title}{" "}
                                  <span className="font-normal text-muted-foreground">
                                    ({stationLabelFa(u.stationCode)})
                                  </span>
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  {u.operatorName || "کارگاه"} · {faDate(u.createdAt)}
                                </span>
                              </div>
                              {u.notes && (
                                <p className="text-[11px] text-muted-foreground">{u.notes}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                    <span className="font-bold text-foreground flex items-center gap-1.5">
                      <Users className="size-3.5 text-primary" />
                      تیم درگیر در پروژه ({toFa(data.group.members.length)} نفر)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {data.group.members.map((m) => (
                        <div
                          key={m.id}
                          className="inline-flex items-center gap-2 rounded-xl border border-border/70 bg-card px-2.5 py-1.5"
                        >
                          <ProfileAvatar
                            assetId={m.avatarAssetId}
                            name={m.fullName}
                            className="size-6"
                            fallbackClassName="text-[10px]"
                          />
                          <div className="flex flex-col leading-tight">
                            <span className="text-[11px] font-semibold text-foreground">
                              {m.fullName}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {m.jobTitle || ROLE_LABELS[m.role] || m.role}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* تب ۲: لیست اندازه‌ها */}
              {activeTab === "measurements" && (
                <div className="space-y-3 text-xs">
                  {canUploadAssets && (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                          <Ruler className="size-3.5 text-primary" />
                          اندازه‌ها و فایل‌های اندازه‌گیری پروژه
                        </span>
                        <button
                          type="button"
                          data-testid="project-group-add-measurement-toggle"
                          onClick={() => setShowAddMeasurement((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-90 cursor-pointer"
                        >
                          <Plus className="size-3.5" />
                          <span>افزودن اندازه</span>
                        </button>
                      </div>

                      {showAddMeasurement && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!measureTitle.trim()) return;
                            addAssetMut.mutate({
                              kind: "MEASUREMENT",
                              title: measureTitle.trim(),
                              dimensions: measureDimensions.trim() || undefined,
                              notes: measureNotes.trim() || undefined,
                              file: measureFile,
                            });
                          }}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border/60"
                        >
                          <input
                            type="text"
                            required
                            value={measureTitle}
                            onChange={(e) => setMeasureTitle(e.target.value)}
                            placeholder="عنوان اندازه (مثلاً یونیت سینک یا دیوار شمالی)"
                            className="h-8 rounded-lg border border-border bg-card px-2.5 text-[11px]"
                          />
                          <input
                            type="text"
                            value={measureDimensions}
                            onChange={(e) => setMeasureDimensions(e.target.value)}
                            placeholder="ابعاد (مثلاً ۲۴۰۰×۷۲۰×۶۰۰ میلی‌متر)"
                            className="h-8 rounded-lg border border-border bg-card px-2.5 text-[11px]"
                          />
                          <input
                            type="text"
                            value={measureNotes}
                            onChange={(e) => setMeasureNotes(e.target.value)}
                            placeholder="توضیحات فنی یا محل نصب (اختیاری)"
                            className="h-8 rounded-lg border border-border bg-card px-2.5 text-[11px] sm:col-span-2"
                          />
                          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer">
                              <Upload className="size-3.5" />
                              <span>{measureFile ? measureFile.name : "پیوست تصویر یا PDF اندازه (اختیاری)"}</span>
                              <input
                                type="file"
                                accept="image/*,.pdf,.xlsx,.xls,.csv,.txt"
                                onChange={(e) => setMeasureFile(e.target.files?.[0] ?? null)}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="submit"
                              disabled={!measureTitle.trim() || addAssetMut.isPending}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white disabled:opacity-50 cursor-pointer"
                            >
                              {addAssetMut.isPending && <Loader2 className="size-3 animate-spin" />}
                              <span>ثبت اندازه</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {measurements.length > 0 && (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                      <span className="font-bold text-foreground block">
                        لیست اندازه‌های ثبت‌شده در گروه ({toFa(measurements.length)})
                      </span>
                      <div className="space-y-2">
                        {measurements.map((m) => (
                          <div
                            key={m.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/70 px-3 py-2"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-foreground">{m.title}</span>
                                {m.dimensions && (
                                  <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                                    {m.dimensions}
                                  </span>
                                )}
                              </div>
                              {m.notes && <p className="text-[11px] text-muted-foreground">{m.notes}</p>}
                              <span className="text-[10px] text-muted-foreground block">
                                ثبت توسط {m.createdByName || "همکار"} · {faDate(m.createdAt)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {m.attachmentUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isProtectedChatAttachmentUrl(m.attachmentUrl!)) {
                                      downloadChatAttachment(m.attachmentUrl!, m.fileName || "measurement");
                                    } else {
                                      window.open(m.attachmentUrl!, "_blank", "noopener,noreferrer");
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[10px] font-semibold hover:bg-muted cursor-pointer"
                                >
                                  <Download className="size-3" />
                                  <span>{m.fileName || "دریافت فایل"}</span>
                                </button>
                              )}
                              {m.canDelete && (
                                <button
                                  type="button"
                                  onClick={() => deleteAssetMut.mutate(m.id)}
                                  disabled={deleteAssetMut.isPending}
                                  title="حذف اندازه"
                                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-destructive cursor-pointer"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {data.cuttingList.items.length > 0 ? (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                          <Scissors className="size-3.5 text-primary" />
                          لیست ابعاد قطعات ({toFa(data.cuttingList.totalRows)} ردیف · {toFa(data.cuttingList.totalPieces)} قطعه)
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          {data.cuttingList.cncCount > 0 && (
                            <span>CNC: {toFa(data.cuttingList.cncCount)}</span>
                          )}
                          {data.cuttingList.edgeBandedCount > 0 && (
                            <span>نوار: {toFa(data.cuttingList.edgeBandedCount)}</span>
                          )}
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px]">
                          <thead>
                            <tr className="border-b border-border/70 text-muted-foreground">
                              <th className="py-1.5 text-right font-semibold">نام قطعه</th>
                              <th className="py-1.5 text-right font-semibold">ابعاد (mm)</th>
                              <th className="py-1.5 text-right font-semibold">نوار لبه</th>
                              <th className="py-1.5 text-right font-semibold">تعداد</th>
                              <th className="py-1.5 text-right font-semibold">ایستگاه</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.cuttingList.items.slice(0, 60).map((item) => (
                              <tr key={item.id} className="border-b border-border/40 last:border-0">
                                <td className="py-1.5 font-medium text-foreground">
                                  {item.partName}
                                  {item.requiresCnc && (
                                    <span className="mr-1 rounded bg-violet-500/15 px-1 text-[9px] font-bold text-violet-600 dark:text-violet-300">
                                      CNC
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 font-mono tabular-nums">
                                  {item.dimensions} ({toFa(item.thicknessMm)} میل)
                                </td>
                                <td className="py-1.5 text-muted-foreground">
                                  {item.edgeBanding || "—"}
                                </td>
                                <td className="py-1.5 font-mono tabular-nums">{toFa(item.quantity)}</td>
                                <td className="py-1.5 text-muted-foreground">
                                  {item.currentStationCode ? stationLabelFa(item.currentStationCode) : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    measurements.length === 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        هنوز ردیف اندازه‌ای برای این پروژه ثبت نشده است.
                      </p>
                    )
                  )}

                  {data.profiles.length > 0 && (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-1.5">
                      <span className="font-bold text-foreground flex items-center gap-1.5">
                        <Layers className="size-3.5 text-primary" />
                        اندازه‌های پروفیل و شیشه
                      </span>
                      <ul className="space-y-1 text-[11px] text-muted-foreground">
                        {data.profiles.map((p) => (
                          <li key={p.id}>
                            <strong className="text-foreground">{p.title}</strong>
                            {p.dimensions ? ` · ${p.dimensions}` : ""} × {toFa(p.quantity)}{" "}
                            {p.unit || ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* تب ۳: عکس‌های پروژه */}
              {activeTab === "photos" && (
                <div className="space-y-3 text-xs">
                  {canUploadAssets && (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                          <Camera className="size-3.5 text-primary" />
                          گالری عکس‌های پروژه ({toFa(photos.length)})
                        </span>
                        <button
                          type="button"
                          data-testid="project-group-add-photo-toggle"
                          onClick={() => setShowAddPhoto((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-90 cursor-pointer"
                        >
                          <Plus className="size-3.5" />
                          <span>افزودن عکس پروژه</span>
                        </button>
                      </div>

                      {showAddPhoto && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!photoFile) return;
                            addAssetMut.mutate({
                              kind: "PHOTO",
                              title: photoTitle.trim() || photoFile.name || "عکس پروژه",
                              notes: photoNotes.trim() || undefined,
                              file: photoFile,
                            });
                          }}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border/60"
                        >
                          <input
                            type="text"
                            value={photoTitle}
                            onChange={(e) => setPhotoTitle(e.target.value)}
                            placeholder="عنوان عکس (مثلاً پیشرفت مونتاژ یا عکس محل)"
                            className="h-8 rounded-lg border border-border bg-card px-2.5 text-[11px]"
                          />
                          <input
                            type="text"
                            value={photoNotes}
                            onChange={(e) => setPhotoNotes(e.target.value)}
                            placeholder="توضیح کوتاه (اختیاری)"
                            className="h-8 rounded-lg border border-border bg-card px-2.5 text-[11px]"
                          />
                          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer">
                              <Upload className="size-3.5" />
                              <span>{photoFile ? photoFile.name : "انتخاب تصویر پروژه..."}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="submit"
                              disabled={!photoFile || addAssetMut.isPending}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white disabled:opacity-50 cursor-pointer"
                            >
                              {addAssetMut.isPending && <Loader2 className="size-3 animate-spin" />}
                              <span>آپلود و ثبت عکس</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {photos.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      هنوز عکسی برای این پروژه ثبت نشده است.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                      {photos.map((photo) => (
                        <div
                          key={photo.id}
                          className="group relative rounded-xl border border-border/70 bg-background/80 overflow-hidden flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxPhoto({ url: photo.url, title: photo.title })}
                            className="block w-full aspect-[4/3] overflow-hidden cursor-pointer"
                          >
                            <ProtectedProjectImage
                              url={photo.url}
                              alt={photo.title}
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                          </button>
                          <div className="p-2 space-y-0.5 text-[10px]">
                            <div className="flex items-center justify-between gap-1">
                              <span className="rounded bg-primary/10 px-1.5 py-0.2 font-semibold text-primary">
                                {SOURCE_LABELS[photo.source] || photo.source}
                              </span>
                              {photo.canDelete && photo.assetId && (
                                <button
                                  type="button"
                                  onClick={() => deleteAssetMut.mutate(photo.assetId!)}
                                  disabled={deleteAssetMut.isPending}
                                  title="حذف عکس"
                                  className="text-muted-foreground hover:text-destructive cursor-pointer"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="font-bold text-foreground truncate">{photo.title}</p>
                            {photo.notes && (
                              <p className="text-muted-foreground truncate">{photo.notes}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* تب ۴: مدیریت گروه (فقط مدیر سیستم / مدیریت) */}
              {activeTab === "manage" && isManager && (
                <div data-testid="project-group-manage-section" className="space-y-3 text-xs">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-start gap-2 text-[11px] text-emerald-900 dark:text-emerald-200">
                    <ShieldCheck className="size-4 shrink-0 mt-0.5 text-emerald-600" />
                    <div className="space-y-0.5">
                      <p className="font-bold">حفاظت محرمانگی گروه پروژه فعال است</p>
                      <p className="opacity-90">
                        مبالغ فاکتور، اطلاعات مالی، میزان متریال مصرفی و فرمول ساخت در گروه پروژه به‌طور دائم غیرفعال هستند و شماره تلفن مشتری فقط برای مدیریت نمایش داده می‌شود.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/70 bg-background/70 divide-y divide-border/60">
                    {SETTING_TOGGLES.map((item) => {
                      const checked = settings ? settings[item.key] : true;
                      return (
                        <label
                          key={item.key}
                          className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted/30"
                        >
                          <div className="space-y-0.5">
                            <span className="font-bold text-foreground block">{item.label}</span>
                            <span className="text-[10px] text-muted-foreground block">{item.hint}</span>
                          </div>
                          <input
                            type="checkbox"
                            data-testid={`project-setting-${item.key}`}
                            checked={checked}
                            disabled={settingsMut.isPending}
                            onChange={(e) =>
                              settingsMut.mutate({ [item.key]: e.target.checked })
                            }
                            className="size-4 accent-primary cursor-pointer shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenEditGroup && (
                      <button
                        type="button"
                        onClick={onOpenEditGroup}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] font-bold text-foreground hover:bg-muted cursor-pointer"
                      >
                        <Pencil className="size-3.5 text-primary" />
                        <span>ویرایش نام و اعضای گروه</span>
                      </button>
                    )}
                    {canAccessOrderPage && (
                      <Link
                        href={`/admin/wood-industry?search=${encodeURIComponent(order.code)}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-[11px] font-bold text-primary hover:bg-primary/20"
                      >
                        <ExternalLink className="size-3.5" />
                        <span>باز کردن پرونده کامل سفارش</span>
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* پیش‌نمایش تمام‌صفحه عکس پروژه */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-card rounded-2xl overflow-hidden border border-border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-border">
              <span className="text-xs font-bold text-foreground truncate">{lightboxPhoto.title}</span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              <ProtectedProjectImage
                url={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
