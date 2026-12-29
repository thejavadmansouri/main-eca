"use client";

// پروندهٔ ابزار / تجهیزات — شناسنامهٔ کامل هر قطعه و دستگاه
// عکس‌ها (گالری + دوربین)، اطلاعات خرید و مکان، تاریخچهٔ رویدادها و عملیات استهلاک
import * as React from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import {
  ArrowRight,
  Pencil,
  Trash2,
  Camera,
  Loader2,
  Clock,
  Send,
  RotateCcw,
  Archive,
  Wrench,
  MapPin,
  Banknote,
  Calendar,
  Barcode,
  Hash,
  Tag,
  User,
  History,
  Plus,
  TriangleAlert,
  CheckCircle,
  QrCode,
  Printer,
  CalendarClock,
  Coins,
  UserCheck,
  UserX,
} from "lucide-react";

import {
  getWorkshopTool,
  getMachines, updateWorkshopTool,
  deleteWorkshopTool,
  recordToolUsage,
  sendToolToSharpening,
  returnToolFromSharpening,
  addToolEvent,
  uploadToolImage,
  getAssetImageUrl,
  getEmployees,
  assignTool,
  releaseTool,
  createToolMaintenance,
  updateToolMaintenance,
  deleteToolMaintenance,
  completeToolMaintenance,
} from "@/lib/api";
import { toFa, formatPrice, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type {
  WorkshopToolRow,
  WorkshopToolAssetRow,
  ToolEventRow,
} from "@/lib/types";

const TOOL_TYPE_LABELS: Record<string, string> = {
  MAIN_SAW: "تیغ‌اره دیسکی اصلی",
  SCORER_SAW: "تیغ‌اره خط‌زن",
  CNC_BIT: "مته/فرز CNC",
  ROUTER_BIT: "مته گازور / فرم‌دهی",
};

const TOOL_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "آماده کار",
  NEEDS_SHARPENING: "تیزکاری الزامی",
  IN_SHARPENING: "در کارگاه تیزکنی",
  RETIRED: "بازنشسته",
};

const TOOL_UNIT_LABELS: Record<string, string> = {
  METERS: "متر برش",
  HOURS: "ساعت کارکرد",
};

const EVENT_META: Record<string, { label: string; color: string }> = {
  CREATED: { label: "افتتاح پرونده", color: "bg-blue-500" },
  USAGE: { label: "ثبت کارکرد", color: "bg-emerald-500" },
  SENT_TO_SHARPENING: { label: "ارسال به تیزکاری", color: "bg-amber-500" },
  RETURNED_FROM_SHARPENING: { label: "بازگشت از تیزکاری", color: "bg-emerald-600" },
  REPAIR: { label: "تعمیر", color: "bg-blue-600" },
  BREAKDOWN: { label: "خرابی", color: "bg-red-500" },
  ASSIGNED: { label: "تحویل به پرسنل", color: "bg-violet-500" },
  RELEASED: { label: "پس‌گرفتن از پرسنل", color: "bg-violet-400" },
  STATUS_CHANGE: { label: "تغییر وضعیت", color: "bg-gray-500" },
  NOTE: { label: "یادداشت", color: "bg-gray-400" },
};

function eventMeta(type: string) {
  return EVENT_META[type] ?? { label: type, color: "bg-gray-400" };
}

/** عکس ابزار با توکن fetch می‌شود (پوشهٔ storage/tools خصوصی است). */
function ToolPhoto({ assetId, onClick }: { assetId: string; onClick: () => void }) {
  const { data: url, isLoading } = useQuery({
    queryKey: ["asset-image", assetId, "thumb"],
    queryFn: () => getAssetImageUrl(assetId, "thumb"),
    enabled: !!assetId,
    staleTime: Infinity,
    retry: 1,
  });
  return (
    <button
      type="button"
      onClick={onClick}
      title="نمایش عکس پرونده"
      className="group relative overflow-hidden rounded-lg border bg-muted"
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="عکس ابزار" className="h-24 w-full object-cover transition-transform group-hover:scale-105" />
      ) : (
        <span className="flex h-24 w-full items-center justify-center text-muted-foreground">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-5 w-5" />}
        </span>
      )}
    </button>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
  mono,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value?: React.ReactNode;
  mono?: boolean;
}) {
  const empty = value === undefined || value === null || value === "";
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        <span className="text-[11px]">{label}</span>
      </div>
      <div className={`text-xs font-medium ${mono ? "font-mono" : ""} ${empty ? "text-muted-foreground/50" : ""}`}>
        {empty ? "—" : value}
      </div>
    </div>
  );
}

export default function WorkshopToolDossierPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id as string;
  const queryClient = useQueryClient();
  const {data: machines=[]} = useQuery({queryKey:['machines','tool-picker'],queryFn:()=>getMachines()});
  const { toast } = useToast();

  // ── حالت‌ها ──
  const [usageOpen, setUsageOpen] = React.useState(false);
  const [addedUsage, setAddedUsage] = React.useState<number>(200);
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [eventOpen, setEventOpen] = React.useState(false);
  const [eventType, setEventType] = React.useState<"NOTE" | "REPAIR" | "BREAKDOWN">("NOTE");
  const [eventNote, setEventNote] = React.useState("");
  const [eventCost, setEventCost] = React.useState<number>(0);
  const [lightboxAssetId, setLightboxAssetId] = React.useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = React.useState<string>("");
  const [maintOpen, setMaintOpen] = React.useState(false);
  const [maintForm, setMaintForm] = React.useState({
    title: "",
    intervalType: "USAGE" as "USAGE" | "DAYS",
    intervalAmount: 100,
    note: "",
  });
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [assignEmployeeId, setAssignEmployeeId] = React.useState("");
  const [assignNote, setAssignNote] = React.useState("");
  const fileRef = React.useRef<HTMLInputElement>(null);

  // فرم ویرایش
  const [f, setF] = React.useState({
    code: "",
    name: "",
    toolType: "MAIN_SAW",
    machineId: "", machineName: "",
    maxThreshold: 1500,
    unit: "METERS",
    status: "ACTIVE",
    serialNumber: "",
    barcode: "",
    brand: "",
    category: "",
    location: "",
    supplier: "",
    purchasePrice: 0,
    purchaseDate: "",
    assignedToEmployeeId: "",
    notes: "",
  });

  const { data: tool, isLoading, isError } = useQuery({
    queryKey: ["workshop-tool", id],
    queryFn: () => getWorkshopTool(id),
    enabled: !!id,
  });

  const { data: employees = [] } = useQuery({
    queryKey: ["employees", "active"],
    queryFn: () => getEmployees({ isActive: true }),
    enabled: editOpen || assignOpen,
  });

  // QR برچسب ابزار — اسکن گوشی مستقیم پرونده را باز می‌کند
  React.useEffect(() => {
    if (!id || typeof window === "undefined") return;
    const url = `${window.location.origin}/admin/wood-industry/tools/${id}`;
    QRCode.toDataURL(url, { margin: 1, width: 300, errorCorrectionLevel: "M" })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [id]);

  const printSticker = () => {
    if (!tool || !qrDataUrl) return;
    const w = window.open("", "_blank", "width=420,height=560");
    if (!w) return;
    w.document.write(`
      <html dir="rtl">
        <head><title>برچسب ${tool.code}</title>
        <style>
          body { font-family: Tahoma, sans-serif; text-align: center; padding: 24px; }
          .code { font-size: 20px; font-weight: 900; letter-spacing: 1px; }
          .name { font-size: 13px; margin: 6px 0 14px; color: #444; }
          img { width: 220px; height: 220px; }
          .hint { font-size: 10px; color: #888; margin-top: 10px; }
        </style></head>
        <body>
          <div class="code">${tool.code}</div>
          <div class="name">${tool.name}</div>
          <img src="${qrDataUrl}" alt="QR" />
          <div class="hint">اسکن با دوربین گوشی ← پروندهٔ ابزار در کاردو</div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["workshop-tool", id] });
    queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
  };

  const openEdit = (t: WorkshopToolRow) => {
    setF({
      code: t.code ?? "",
      name: t.name ?? "",
      toolType: t.toolType ?? "MAIN_SAW",
      machineId: t.machineId ?? "", machineName: t.machineName ?? "",
      maxThreshold: t.maxThreshold ?? 1500,
      unit: t.unit ?? "METERS",
      status: t.status ?? "ACTIVE",
      serialNumber: t.serialNumber ?? "",
      barcode: t.barcode ?? "",
      brand: t.brand ?? "",
      category: t.category ?? "",
      location: t.location ?? "",
      supplier: t.supplier ?? "",
      purchasePrice: t.purchasePrice ?? 0,
      purchaseDate: t.purchaseDate ? t.purchaseDate.slice(0, 10) : "",
      assignedToEmployeeId: t.assignedToEmployeeId ?? "",
      notes: t.notes ?? "",
    });
    setEditOpen(true);
  };

  const updateMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => updateWorkshopTool(id, body as never),
    onSuccess: () => {
      invalidate();
      setEditOpen(false);
      toast({ title: "پرونده ذخیره شد", description: "مشخصات ابزار با موفقیت به‌روزرسانی گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteWorkshopTool(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
      toast({ title: "حذف شد", description: "ابزار از سیستم حذف گردید." });
      window.location.href = "/admin/wood-industry?tab=tools";
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "حذف انجام نشد", variant: "destructive" });
    },
  });

  const usageMutation = useMutation({
    mutationFn: (usage: number) => recordToolUsage(id, usage),
    onSuccess: () => {
      invalidate();
      setUsageOpen(false);
      toast({ title: "ثبت کارکرد", description: "کنتور کارکرد به‌روزرسانی و در تاریخچه ثبت شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const sharpenMutation = useMutation({
    mutationFn: () => sendToolToSharpening(id, "ارسال به کارگاه تیزکنی از پروندهٔ ابزار"),
    onSuccess: () => {
      invalidate();
      toast({ title: "ارسال به تیزکاری", description: "وضعیت ابزار به «در کارگاه تیزکنی» تغییر یافت." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const returnMutation = useMutation({
    mutationFn: () => returnToolFromSharpening(id),
    onSuccess: () => {
      invalidate();
      toast({ title: "دریافت از تیزکنی", description: "کنتور کارکرد صفر و دورهٔ جدید فعال شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const retireMutation = useMutation({
    mutationFn: (status: "ACTIVE" | "RETIRED") => updateWorkshopTool(id, { status }),
    onSuccess: (_d, status) => {
      invalidate();
      toast({
        title: status === "RETIRED" ? "بازنشسته شد" : "به سرویس بازگشت",
        description: status === "RETIRED" ? "ابزار از چرخهٔ کار خارج شد و در تاریخچه ثبت گردید." : "ابزار دوباره فعال شد.",
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const eventMutation = useMutation({
    mutationFn: () =>
      addToolEvent(id, {
        type: eventType,
        note: eventNote || undefined,
        cost: eventCost > 0 ? eventCost : undefined,
      }),
    onSuccess: () => {
      invalidate();
      setEventOpen(false);
      setEventNote("");
      setEventCost(0);
      toast({ title: "ثبت شد", description: "رویداد به تاریخچهٔ پرونده افزوده شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const assignMutation = useMutation({
    mutationFn: () => assignTool(id, assignEmployeeId, assignNote || undefined),
    onSuccess: () => {
      invalidate();
      setAssignOpen(false);
      setAssignNote("");
      setAssignEmployeeId("");
      toast({ title: "تحویل ثبت شد", description: "مسئولیت ابزار به پرسنل انتخاب‌شده منتقل و در تاریخچه ثبت گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const releaseMutation = useMutation({
    mutationFn: () => releaseTool(id),
    onSuccess: () => {
      invalidate();
      toast({ title: "پس‌گرفته شد", description: "ابزار به انبار ابزار بازگشت و در تاریخچه ثبت گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const maintCreateMutation = useMutation({
    mutationFn: () =>
      createToolMaintenance(id, {
        title: maintForm.title,
        intervalType: maintForm.intervalType,
        intervalAmount: maintForm.intervalAmount,
        note: maintForm.note || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setMaintOpen(false);
      setMaintForm({ title: "", intervalType: "USAGE", intervalAmount: 100, note: "" });
      toast({ title: "برنامهٔ نگهداری ثبت شد", description: "سررسید خودکار محاسبه و هشدار داده می‌شود." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const maintCompleteMutation = useMutation({
    mutationFn: (maintenanceId: string) => completeToolMaintenance(maintenanceId),
    onSuccess: () => {
      invalidate();
      toast({ title: "انجام شد", description: "نگهداری انجام و دورهٔ بعدی از همین لحظه شروع شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const maintDeleteMutation = useMutation({
    mutationFn: (maintenanceId: string) => deleteToolMaintenance(maintenanceId),
    onSuccess: () => {
      invalidate();
      toast({ title: "حذف شد", description: "برنامهٔ نگهداری از پرونده حذف گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const maintToggleMutation = useMutation({
    mutationFn: (m: { id: string; active: boolean }) =>
      updateToolMaintenance(m.id, { active: m.active }),
    onSuccess: () => invalidate(),
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadToolImage(id, file),
    onSuccess: () => {
      invalidate();
      toast({ title: "عکس ثبت شد", description: "عکس به گالری پروندهٔ ابزار افزوده شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا در آپلود", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        در حال خواندن پروندهٔ ابزار…
      </div>
    );
  }

  if (isError || !tool) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-xs text-muted-foreground">
        پروندهٔ ابزار پیدا نشد.
        <Link href="/admin/wood-industry?tab=tools">
          <Button size="sm" variant="outline" className="gap-1.5 text-xs">
            <ArrowRight className="size-4" /> بازگشت به لیست
          </Button>
        </Link>
      </div>
    );
  }

  const t = tool;
  const unitLabel = TOOL_UNIT_LABELS[t.unit ?? "METERS"] ?? "متر برش";
  const isSharpening = t.status === "IN_SHARPENING";
  const isRetired = t.status === "RETIRED";
  const isCritical = t.healthStatus === "CRITICAL_SHARPEN" || t.status === "NEEDS_SHARPENING";
  const assets = (t.assets ?? []) as WorkshopToolAssetRow[];
  const events = (t.events ?? []) as ToolEventRow[];
  const maintenances = (t.maintenances ?? []) as import("@/lib/types").ToolMaintenanceRow[];
  const lifetimeCost = t.lifetimeCost ?? 0;

  const statusBadgeClass = isCritical
    ? "text-red-700 bg-red-500/10 border-red-500/30"
    : isSharpening
    ? "text-blue-700 bg-blue-500/10 border-blue-500/30"
    : isRetired
    ? "text-gray-600 bg-gray-500/10 border-gray-500/30"
    : "text-emerald-700 bg-emerald-500/10 border-emerald-500/30";

  return (
    <div className="space-y-4">
      {/* ── سربرگ پرونده ── */}
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-start gap-3">
          <Link href="/admin/wood-industry?tab=tools">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <ArrowRight className="size-4" /> بازگشت
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-black text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                {t.code}
              </span>
              <h1 className="text-sm font-black text-foreground">{t.name}</h1>
              <Badge variant="outline" className={`text-[10px] ${statusBadgeClass}`}>
                {TOOL_STATUS_LABELS[t.status] ?? t.status}
              </Badge>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>{TOOL_TYPE_LABELS[t.toolType] ?? t.toolType}</span>
              <span>•</span>
              <span>دستگاه: {t.machineName || "—"}</span>
              {t.location ? (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1"><MapPin className="size-3" /> {t.location}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => openEdit(t)}>
            <Pencil className="size-3.5" /> ویرایش
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs text-red-600 hover:bg-red-500/10 border-red-500/30"
            disabled={deleteMutation.isPending}
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-3.5" /> حذف
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* ── ستون راست: گالری عکس ── */}
        <Card className="p-4 border-border lg:col-span-1 order-2 lg:order-1">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold flex items-center gap-1.5">
              <Camera className="size-3.5" /> گالری عکس پرونده
            </h3>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-[11px]"
              disabled={uploadMutation.isPending}
              onClick={() => fileRef.current?.click()}
            >
              {uploadMutation.isPending ? <Loader2 className="size-3 animate-spin" /> : <Plus className="size-3" />}
              عکس جدید
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadMutation.mutate(file);
              e.target.value = "";
            }}
          />
          {assets.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center text-[11px] text-muted-foreground">
              هنوز عکسی ثبت نشده — با دکمهٔ «عکس جدید» از دوربین گوشی یا کامپیوتر عکس بگیرید.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {assets.map((a) => (
                <ToolPhoto key={a.id} assetId={a.id} onClick={() => setLightboxAssetId(a.id)} />
              ))}
            </div>
          )}
          <p className="mt-2 text-[10px] text-muted-foreground">
            {toFa(assets.length)} عکس — حداکثر ۵ مگابایت، JPEG
          </p>

          {/* ── برچسب QR ابزار ── */}
          <div className="mt-4 rounded-lg border border-primary/20 bg-primary/5 p-3">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <QrCode className="size-3.5" /> برچسب QR ابزار
              </h4>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-[11px]"
                disabled={!qrDataUrl}
                onClick={printSticker}
              >
                <Printer className="size-3" /> چاپ برچسب
              </Button>
            </div>
            {qrDataUrl ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrDataUrl} alt="QR ابزار" className="h-20 w-20 rounded border bg-white p-1" />
                <p className="text-[10px] text-muted-foreground leading-5">
                  چاپ و چسباندن روی بدنهٔ ابزار؛ با اسکن دوربین گوشی، پروندهٔ همین ابزار مستقیم باز می‌شود.
                </p>
              </div>
            ) : (
              <div className="py-3 text-center text-[10px] text-muted-foreground">در حال ساخت QR…</div>
            )}
          </div>
        </Card>

        {/* ── ستون وسط: شناسنامه ── */}
        <Card className="p-4 border-border lg:col-span-1 order-1 lg:order-2">
          <h3 className="text-xs font-bold mb-2 flex items-center gap-1.5">
            <Tag className="size-3.5" /> شناسنامهٔ ابزار
          </h3>
          <div className="divide-y divide-border/60">
            <InfoRow icon={Tag} label="نوع ابزار" value={TOOL_TYPE_LABELS[t.toolType] ?? t.toolType} />
            <InfoRow icon={Hash} label="شمارهٔ سریال" value={t.serialNumber} mono />
            <InfoRow icon={Barcode} label="بارکد / QR" value={t.barcode} mono />
            <InfoRow icon={Tag} label="برند" value={t.brand} />
            <InfoRow icon={Tag} label="دسته" value={t.category} />
            <InfoRow icon={MapPin} label="مکان" value={t.location} />
            <InfoRow icon={User} label="تحویل‌گیرنده" value={
              t.assignedEmployee
                ? `${t.assignedEmployee.firstName} ${t.assignedEmployee.lastName} (${t.assignedEmployee.personnelCode})`
                : undefined
            } />
            <InfoRow icon={Banknote} label="قیمت خرید" value={
              t.purchasePrice != null ? formatPrice(t.purchasePrice) : undefined
            } />
            <InfoRow icon={Calendar} label="تاریخ خرید" value={
              t.purchaseDate ? formatDateTime(t.purchaseDate) : undefined
            } />
            <InfoRow icon={Tag} label="تأمین‌کننده" value={t.supplier} />
            <InfoRow icon={Clock} label="آستانه تیزکاری" value={`${toFa(t.maxThreshold.toLocaleString())} ${unitLabel}`} mono />
            <InfoRow icon={RotateCcw} label="سابقهٔ تیزکاری" value={`${toFa(t.sharpeningCount)} بار`} />
            <InfoRow icon={Calendar} label="آخرین تیزکاری" value={
              t.lastSharpenedAt ? formatDateTime(t.lastSharpenedAt) : undefined
            } />
            {t.notes ? <InfoRow icon={History} label="یادداشت فنی" value={t.notes} /> : null}
          </div>
        </Card>

        {/* ── ستون چپ: کنتور استهلاک + عملیات + رویداد دستی ── */}
        <div className="space-y-4 order-3">
          <Card className="p-4 border-border">
            <h3 className="text-xs font-bold mb-3 flex items-center gap-1.5">
              <Wrench className="size-3.5" /> کنتور استهلاک
            </h3>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[11px] text-muted-foreground">مصرف فعلی / سقف مجاز:</span>
                <strong className="font-mono">
                  {toFa(t.currentUsage.toLocaleString())} / {toFa(t.maxThreshold.toLocaleString())} {unitLabel} ({toFa(t.usagePercent)}%)
                </strong>
              </div>
              <div className="w-full bg-muted rounded-full h-2.5 overflow-hidden border border-border/50">
                <div
                  className={`h-2.5 rounded-full transition-all ${isCritical ? "bg-red-500" : t.usagePercent >= 80 ? "bg-amber-500" : "bg-emerald-500"}`}
                  style={{ width: `${t.usagePercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Coins className="size-3" /> هزینهٔ چرخهٔ عمر (تعمیرات و قطعات):
                </span>
                <strong className="font-mono text-xs">{formatPrice(lifetimeCost)}</strong>
              </div>
            </div>

            {/* ── تحویل به پرسنل (Check-out / Check-in) ── */}
            <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px]">
                  {t.assignedEmployee ? (
                    <>
                      <UserCheck className="size-3.5 text-violet-600" />
                      <div>
                        <div className="font-bold">
                          تحویل به {t.assignedEmployee.firstName} {t.assignedEmployee.lastName}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          کد پرسنلی {t.assignedEmployee.personnelCode}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <UserCheck className="size-3.5 text-muted-foreground" />
                      <span className="text-muted-foreground">در انبار ابزار — به کسی تحویل نشده</span>
                    </>
                  )}
                </div>
                {t.assignedEmployee ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px]"
                    disabled={releaseMutation.isPending}
                    onClick={() => releaseMutation.mutate()}
                  >
                    <UserX className="size-3" /> پس‌گرفتن
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px]"
                    disabled={isRetired}
                    onClick={() => setAssignOpen(true)}
                  >
                    <UserCheck className="size-3" /> تحویل به پرسنل
                  </Button>
                )}
              </div>
            </div>

            {/* ── نگهداری پیشگیرانه (PM) ── */}
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold flex items-center gap-1.5">
                  <CalendarClock className="size-3.5" /> نگهداری پیشگیرانه
                  {maintenances.some((m) => m.due) ? (
                    <Badge variant="outline" className="text-[10px] text-amber-700 bg-amber-500/10 border-amber-500/30">
                      سررسید
                    </Badge>
                  ) : null}
                </h4>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-[11px]"
                  onClick={() => setMaintOpen(true)}
                >
                  <Plus className="size-3" /> برنامهٔ جدید
                </Button>
              </div>
              {maintenances.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-muted-foreground border border-dashed rounded">
                  برنامه‌ای تعریف نشده — مثلاً «روغن‌کاری هر ۱۰۰ ساعت».
                </div>
              ) : (
                <div className="space-y-2">
                  {maintenances.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg border p-2.5 ${
                        m.due ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-card"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] font-bold">{m.title}</div>
                        <div className="flex items-center gap-1">
                          {m.due ? (
                            <Badge variant="outline" className="text-[10px] text-amber-700 bg-amber-500/10 border-amber-500/30">
                              سررسید
                            </Badge>
                          ) : null}
                          {!m.active ? (
                            <Badge variant="outline" className="text-[10px] text-muted-foreground">
                              غیرفعال
                            </Badge>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px] gap-0.5"
                            disabled={maintCompleteMutation.isPending}
                            onClick={() => maintCompleteMutation.mutate(m.id)}
                          >
                            <CheckCircle className="size-3" /> انجام شد
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px]"
                            disabled={maintToggleMutation.isPending}
                            onClick={() => maintToggleMutation.mutate({ id: m.id, active: !m.active })}
                          >
                            {m.active ? "توقف" : "فعال"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px] text-red-600 hover:bg-red-500/10"
                            disabled={maintDeleteMutation.isPending}
                            onClick={() => maintDeleteMutation.mutate(m.id)}
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex-1 bg-muted rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-1.5 rounded-full ${m.due ? "bg-amber-500" : "bg-emerald-500"}`}
                            style={{ width: `${m.duePercent ?? 0}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                          {m.intervalType === "USAGE"
                            ? `هر ${toFa(m.intervalAmount.toLocaleString())} ${unitLabel}`
                            : `هر ${toFa(m.intervalAmount)} روز`}
                          {" • "}
                          {toFa(m.duePercent ?? 0)}%
                        </span>
                      </div>
                      {m.lastDoneAt ? (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">
                          آخرین انجام: {formatDateTime(m.lastDoneAt)}
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">هنوز انجام نشده</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              {!isSharpening && !isRetired ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-[11px] h-8 gap-1"
                    onClick={() => {
                      setAddedUsage(t.unit === "HOURS" ? 5 : 200);
                      setUsageOpen(true);
                    }}
                  >
                    <Clock className="size-3" /> ثبت کارکرد
                  </Button>
                  <Button
                    size="sm"
                    variant={isCritical ? "default" : "outline"}
                    className={`text-[11px] h-8 gap-1 ${isCritical ? "bg-red-600 hover:bg-red-700 text-white" : ""}`}
                    disabled={sharpenMutation.isPending}
                    onClick={() => sharpenMutation.mutate()}
                  >
                    <Send className="size-3" /> ارسال به تیزکنی
                  </Button>
                </>
              ) : isSharpening ? (
                <Button
                  size="sm"
                  className="col-span-2 text-[11px] h-8 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                  disabled={returnMutation.isPending}
                  onClick={() => returnMutation.mutate()}
                >
                  <RotateCcw className="size-3" /> دریافت از تیزکنی (صفر کردن کنتور)
                </Button>
              ) : (
                <div className="col-span-2 text-center text-[11px] text-muted-foreground border border-dashed rounded p-2">
                  این ابزار بازنشسته است.
                </div>
              )}

              <Button
                size="sm"
                variant="outline"
                className="text-[11px] h-8 gap-1"
                disabled={retireMutation.isPending}
                onClick={() => retireMutation.mutate(isRetired ? "ACTIVE" : "RETIRED")}
              >
                <Archive className="size-3" /> {isRetired ? "بازگشت به سرویس" : "بازنشستگی"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="text-[11px] h-8 gap-1"
                onClick={() => {
                  setEventType("NOTE");
                  setEventNote("");
                  setEventOpen(true);
                }}
              >
                <Plus className="size-3" /> ثبت رویداد
              </Button>
            </div>
          </Card>

          {/* ── تاریخچهٔ رویدادها ── */}
          <Card className="p-4 border-border">
            <h3 className="text-xs font-bold mb-3 flex items-center gap-1.5">
              <History className="size-3.5" /> تاریخچهٔ پرونده
            </h3>
            {events.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-muted-foreground border border-dashed rounded">
                هنوز رویدادی ثبت نشده است.
              </div>
            ) : (
              <div className="relative space-y-3 before:absolute before:right-[5px] before:top-1 before:bottom-1 before:w-px before:bg-border">
                {events.map((ev) => {
                  const meta = eventMeta(ev.type);
                  return (
                    <div key={ev.id} className="relative pr-5">
                      <span className={`absolute right-0 top-1.5 size-2.5 rounded-full ${meta.color}`} />
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-bold">{meta.label}</span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {formatDateTime(ev.createdAt)}
                        </span>
                      </div>
                      {ev.note ? (
                        <div className="text-[10px] text-muted-foreground mt-0.5">{ev.note}</div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* ── لایت‌باکس عکس ── */}
      <Dialog open={!!lightboxAssetId} onOpenChange={(open) => !open && setLightboxAssetId(null)}>
        <DialogContent className="overflow-hidden p-0 sm:max-w-4xl">
          <DialogTitle className="sr-only">عکس ابزار</DialogTitle>
          <LightboxImage assetId={lightboxAssetId} />
        </DialogContent>
      </Dialog>

      {/* ── مودال ثبت کارکرد ── */}
      <Dialog open={usageOpen} onOpenChange={setUsageOpen}>
        <DialogContent className="w-[92vw] max-w-lg p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت کارکرد ابزار / برش</DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              مقدار کارکرد ({unitLabel}) انجام‌شده توسط «{t.name}» را وارد کنید:
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-2">
            <label className="text-[11px] font-bold text-foreground">مقدار کارکرد اضافه شده ({unitLabel}):</label>
            <Input
              type="number"
              min={0.01}
              value={addedUsage}
              onChange={(e) => setAddedUsage(Number(e.target.value))}
              className="h-9 text-xs font-mono font-bold"
            />
            <p className="text-[10px] text-muted-foreground">
              کنتور فقط جلو می‌رود — مقدار منفی یا صفر پذیرفته نمی‌شود.
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setUsageOpen(false)} className="gap-2 text-xs font-bold">
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={usageMutation.isPending || !(addedUsage > 0)}
              onClick={() => usageMutation.mutate(addedUsage)}
              className="gap-1.5 text-xs font-bold"
            >
              افزودن به کنتور
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── مودال ویرایش پرونده ── */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] overflow-y-auto p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ویرایش پروندهٔ ابزار</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold">کد *</label>
                <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-bold">نوع ابزار *</label>
                <Select value={f.toolType} onValueChange={(v) => setF({ ...f, toolType: v })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(TOOL_TYPE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold">نام *</label>
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="mt-1 h-9" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">دستگاه مستقر</label>
                <select aria-label="دستگاه" className="w-full rounded border bg-background p-2" value={f.machineId} onChange={e=>setF({...f,machineId:e.target.value,machineName:machines.find(m=>m.id===e.target.value)?.name??""})}>
                  <option value="">بدون اتصال</option>{machines.map(m=><option key={m.id} value={m.id}>{m.code} - {m.name}</option>)}
                </select>
                <Input disabled={!!f.machineId} value={f.machineName} onChange={(e) => setF({ ...f, machineName: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">آستانه تیزکاری</label>
                <Input type="number" min={0.01} value={f.maxThreshold} onChange={(e) => setF({ ...f, maxThreshold: Number(e.target.value) })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">واحد کنتور</label>
                <Select value={f.unit} onValueChange={(v) => setF({ ...f, unit: v })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="METERS">متر برش</SelectItem>
                    <SelectItem value="HOURS">ساعت کارکرد</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">شمارهٔ سریال</label>
                <Input value={f.serialNumber} onChange={(e) => setF({ ...f, serialNumber: e.target.value })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">بارکد / QR</label>
                <Input value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">برند</label>
                <Input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">دستهٔ ابزار</label>
                <Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className="mt-1 h-9" placeholder="برش، مته‌کاری، نصب…" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">مکان فیزیکی</label>
                <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className="mt-1 h-9" placeholder="کارگاه ۱، قفسهٔ ابزار…" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تحویل به پرسنل</label>
                <Select
                  value={f.assignedToEmployeeId || "NONE"}
                  onValueChange={(v) => setF({ ...f, assignedToEmployeeId: v === "NONE" ? "" : v })}
                >
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">در انبار ابزار (بدون تحویل)</SelectItem>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.firstName} {emp.lastName} ({emp.personnelCode})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">قیمت خرید (ریال)</label>
                <Input type="number" min={0} value={f.purchasePrice} onChange={(e) => setF({ ...f, purchasePrice: Number(e.target.value) })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تاریخ خرید</label>
                <div className="mt-1">
                  <JalaliDateInput value={f.purchaseDate} onChange={(iso) => setF({ ...f, purchaseDate: iso })} />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تأمین‌کننده</label>
                <Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">وضعیت</label>
                <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(TOOL_STATUS_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">یادداشت فنی</label>
              <Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="mt-1 h-9" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditOpen(false)} className="text-xs font-bold">انصراف</Button>
            <Button
              size="sm"
              disabled={updateMutation.isPending || !f.code || !f.name}
              onClick={() => {
                const body: Record<string, unknown> = {
                  code: f.code,
                  name: f.name,
                  toolType: f.toolType,
                  machineId: f.machineId || null, machineName: f.machineName || undefined,
                  maxThreshold: f.maxThreshold,
                  unit: f.unit,
                  status: f.status,
                  serialNumber: f.serialNumber || undefined,
                  barcode: f.barcode || undefined,
                  brand: f.brand || undefined,
                  category: f.category || undefined,
                  location: f.location || undefined,
                  supplier: f.supplier || undefined,
                  purchasePrice: f.purchasePrice || undefined,
                  purchaseDate: f.purchaseDate || undefined,
                  assignedToEmployeeId: f.assignedToEmployeeId || undefined,
                  notes: f.notes || undefined,
                };
                // پاک‌کردن تحویل: اگر «بدون تحویل» انتخاب شد و قبلاً پرسنلی داشت
                if (!f.assignedToEmployeeId && t.assignedToEmployeeId) body.releaseAssignment = true;
                updateMutation.mutate(body);
              }}
              className="gap-1.5 text-xs font-bold"
            >
              ذخیرهٔ پرونده
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── مودال ثبت رویداد دستی ── */}
      <Dialog open={eventOpen} onOpenChange={setEventOpen}>
        <DialogContent className="w-[92vw] max-w-lg p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت رویداد در تاریخچه</DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              خرابی، تعمیر یا یادداشت فنی را در پروندهٔ ابزار ثبت کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-3">
            <div>
              <label className="text-[11px] font-bold">نوع رویداد</label>
              <Select value={eventType} onValueChange={(v) => setEventType(v as typeof eventType)}>
                <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NOTE">یادداشت</SelectItem>
                  <SelectItem value="REPAIR">تعمیر</SelectItem>
                  <SelectItem value="BREAKDOWN">خرابی</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] font-bold">توضیح</label>
              <Input value={eventNote} onChange={(e) => setEventNote(e.target.value)} className="mt-1 h-9" placeholder="مثلاً: تعویض بلبرینگ اسپیندل" />
            </div>
            <div>
              <label className="text-[11px] font-bold">هزینه (ریال) — قطعه، تعمیر یا سرویس</label>
              <Input
                type="number"
                min={0}
                value={eventCost}
                onChange={(e) => setEventCost(Number(e.target.value))}
                className="mt-1 h-9 font-mono"
                placeholder="0"
              />
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                هزینهٔ ثبت‌شده به «هزینهٔ چرخهٔ عمر» ابزار اضافه می‌شود.
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setEventOpen(false)} className="text-xs font-bold">انصراف</Button>
            <Button size="sm" disabled={eventMutation.isPending} onClick={() => eventMutation.mutate()} className="text-xs font-bold">
              ثبت رویداد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── مودال تحویل به پرسنل ── */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="w-[92vw] max-w-md p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">تحویل ابزار به پرسنل</DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              مسئولیت «{t.name}» به پرسنل انتخابی منتقل و در تاریخچهٔ پرونده ثبت می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-3">
            <div>
              <label className="text-[11px] font-bold">پرسنل تحویل‌گیرنده *</label>
              <Select value={assignEmployeeId} onValueChange={setAssignEmployeeId}>
                <SelectTrigger className="w-full mt-1 h-9"><SelectValue placeholder="انتخاب کنید…" /></SelectTrigger>
                <SelectContent>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName} ({emp.personnelCode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">یادداشت تحویل (اختیاری)</label>
              <Input value={assignNote} onChange={(e) => setAssignNote(e.target.value)} className="mt-1 h-9" placeholder="مثلاً: تحویل برای نصب پروژهٔ X" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setAssignOpen(false)} className="text-xs font-bold">انصراف</Button>
            <Button
              size="sm"
              disabled={assignMutation.isPending || !assignEmployeeId}
              onClick={() => assignMutation.mutate()}
              className="text-xs font-bold"
            >
              ثبت تحویل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── مودال برنامهٔ نگهداری پیشگیرانه ── */}
      <Dialog open={maintOpen} onOpenChange={setMaintOpen}>
        <DialogContent className="w-[92vw] max-w-md p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">برنامهٔ نگهداری پیشگیرانه</DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              وقتی فاصلهٔ تعیین‌شده برسد (کارکرد یا روز تقویمی)، این برنامه در پرونده «سررسید» نشان داده می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-3">
            <div>
              <label className="text-[11px] font-bold">عنوان *</label>
              <Input value={maintForm.title} onChange={(e) => setMaintForm({ ...maintForm, title: e.target.value })} className="mt-1 h-9" placeholder="مثلاً: روغن‌کاری اسپیندل" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold">فاصله بر اساس</label>
                <Select
                  value={maintForm.intervalType}
                  onValueChange={(v) =>
                    setMaintForm({
                      ...maintForm,
                      intervalType: v as "USAGE" | "DAYS",
                      intervalAmount: v === "USAGE" ? 100 : 30,
                    })
                  }
                >
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USAGE">کارکرد ({unitLabel})</SelectItem>
                    <SelectItem value="DAYS">روز تقویمی</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-bold">مقدار فاصله *</label>
                <Input
                  type="number"
                  min={0.01}
                  value={maintForm.intervalAmount}
                  onChange={(e) => setMaintForm({ ...maintForm, intervalAmount: Number(e.target.value) })}
                  className="mt-1 h-9 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">یادداشت (اختیاری)</label>
              <Input value={maintForm.note} onChange={(e) => setMaintForm({ ...maintForm, note: e.target.value })} className="mt-1 h-9" placeholder="مثلاً: گریس لیتیومی، ۲ پمپ" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setMaintOpen(false)} className="text-xs font-bold">انصراف</Button>
            <Button
              size="sm"
              disabled={maintCreateMutation.isPending || !maintForm.title || !(maintForm.intervalAmount > 0)}
              onClick={() => maintCreateMutation.mutate()}
              className="text-xs font-bold"
            >
              ثبت برنامه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── مودال تأیید حذف ── */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="w-[92vw] max-w-md p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-1.5 text-red-600">
              <TriangleAlert className="size-4" /> بایگانی ابزار
            </DialogTitle>
            <DialogDescription className="text-xs mt-1">
              «{t.name} ({t.code})» بایگانی می‌شود. تاریخچه و عکس‌ها در پرونده باقی می‌مانند.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteOpen(false)} className="text-xs font-bold">انصراف</Button>
            <Button
              size="sm"
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              حذف قطعی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** تصویر تمام‌اندازه داخل لایت‌باکس — با توکن fetch می‌شود. */
function LightboxImage({ assetId }: { assetId: string | null }) {
  const { data: url, isLoading, isError } = useQuery({
    queryKey: ["asset-image", assetId, "full"],
    queryFn: () => getAssetImageUrl(assetId!, "full"),
    enabled: !!assetId,
    staleTime: Infinity,
    retry: 1,
  });
  return (
    <div className="relative flex max-h-[80vh] items-center justify-center bg-black/90 p-2">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="عکس ابزار" className="max-h-[74vh] w-auto rounded-sm object-contain" />
      ) : (
        <div className="flex h-64 items-center justify-center text-sm text-white/70">
          {isLoading ? "در حال دریافت عکس…" : isError ? "عکس در دسترس نیست" : ""}
        </div>
      )}
    </div>
  );
}
