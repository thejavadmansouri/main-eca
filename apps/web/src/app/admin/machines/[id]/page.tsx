"use client";

// پروندهٔ دستگاه — شناسنامه، تیغ‌های نصب‌شده، سرویس‌های دوره‌ای (روغن‌کاری و…)
// با چک‌لیست و هزینه و عکس، سابقهٔ سرویس، برچسب QR و تاریخچه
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
  QrCode,
  Printer,
  TriangleAlert,
  Coins,
  MapPin,
  Hash,
  Tag,
  Banknote,
  Calendar,
  Plus,
  Wrench,
  History,
  CheckCircle,
  Droplets,
  Archive,
  Clock,
  Factory,
  UserCheck,
  Zap,
} from "lucide-react";

import {
  createWorkOrder, updateWorkOrder, listWorkOrders, getMachine,
  updateMachine,
  deleteMachine,
  toggleMachineWorkstation,
  recordMachineUsage,
  createMachineServicePlan,
  updateMachineServicePlan,
  deleteMachineServicePlan,
  completeMachineService,
  completeAdHocMachineService,
  addMachineEvent,
  uploadMachineImage,
  getAssetImageUrl,
  getEmployees,
  searchProducts,
} from "@/lib/api";
import { toFa, formatPrice, formatDateTime } from "@/lib/format";
import { getStationMeta, WORKSHOP_STATION_REGISTRY } from "@/lib/workshop-stations";
import type * as T from "@/lib/types";
import type { ServicePartDto } from "@/lib/types";

/** debounce سبک برای جستجوی قطعه */
function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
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
  MachineRow,
  MachineServicePlanRow,
  MachineServiceRunRow,
} from "@/lib/types";

type PlanWithMeta = MachineServicePlanRow & {
  dueStatus?: string;
  responsible?: { id: string; firstName: string; lastName: string; mobile?: string | null } | null;
};

const MACHINE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "فعال",
  DOWN: "خراب",
  MAINTENANCE: "در تعمیر/سرویس",
  RETIRED: "بازنشسته",
};

function formatUsage(value: number | null | undefined, unit?: string | null): string {
  const safe = Number(value ?? 0);
  const rounded = unit === "METERS" ? Math.round(safe * 100) / 100 : Math.round(safe * 100) / 100;
  return `${toFa(rounded.toLocaleString("en-US"))} ${unit === "METERS" ? "متر" : "ساعت"}`;
}

function stationName(code: string | null | undefined): string {
  if (!code) return "—";
  return getStationMeta(code).nameFa;
}

const SERVICE_KIND_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  LUBRICATION: { label: "روغن‌کاری", icon: Droplets, color: "bg-blue-500" },
  INSPECTION: { label: "بازدید", icon: Wrench, color: "bg-emerald-500" },
  CALIBRATION: { label: "کالیبراسیون", icon: Wrench, color: "bg-violet-500" },
  PARTS: { label: "تعویض قطعه", icon: Wrench, color: "bg-amber-500" },
  CLEANING: { label: "تمیزکاری", icon: Wrench, color: "bg-teal-500" },
  OTHER: { label: "سرویس", icon: Wrench, color: "bg-gray-500" },
};

function kindMeta(kind: string) {
  return SERVICE_KIND_META[kind] ?? SERVICE_KIND_META.OTHER;
}

const MACHINE_EVENT_META: Record<string, { label: string; color: string }> = {
  CREATED: { label: "افتتاح پرونده", color: "bg-blue-500" },
  USAGE: { label: "ثبت کارکرد", color: "bg-emerald-500" },
  SERVICE_DONE: { label: "سرویس انجام شد", color: "bg-blue-600" },
  STATUS_CHANGE: { label: "تغییر وضعیت", color: "bg-gray-500" },
  BREAKDOWN: { label: "خرابی", color: "bg-red-500" },
  NOTE: { label: "یادداشت", color: "bg-gray-400" },
};

function eventMeta(type: string) {
  return MACHINE_EVENT_META[type] ?? { label: type, color: "bg-gray-400" };
}

/** عکس دستگاه با توکن fetch می‌شود */
function MachinePhoto({ assetId, onClick }: { assetId: string; onClick: () => void }) {
  const { data: url } = useQuery({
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
        <img src={url} alt="عکس دستگاه" className="h-24 w-full object-cover transition-transform group-hover:scale-105" />
      ) : (
        <span className="flex h-24 w-full items-center justify-center text-muted-foreground">
          <Camera className="h-5 w-5" />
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

export default function MachineDossierPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id as string;
  const queryClient = useQueryClient();
  const [orderTitle,setOrderTitle]=React.useState("");
  const orders=useQuery({queryKey:["work-orders",id], enabled:!!id, queryFn:()=>listWorkOrders(undefined,id)});
  const saveOrder=useMutation({
    mutationFn:(change?:{orderId:string,status:"IN_PROGRESS"|"BLOCKED"|"DONE"|"CANCELED"})=>change?updateWorkOrder(change.orderId,{status:change.status}):createWorkOrder(id,{title:orderTitle.trim()}),
    onSuccess:(_,change)=>{if(!change)setOrderTitle("");return orders.refetch()}
  });
  const { toast } = useToast();

  const fileRef = React.useRef<HTMLInputElement>(null);
  const [lightboxAssetId, setLightboxAssetId] = React.useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  // دیالوگ‌ها
  const [usageOpen, setUsageOpen] = React.useState(false);
  const [usageAmount, setUsageAmount] = React.useState(8);
  const [editOpen, setEditOpen] = React.useState(false);
  const [planOpen, setPlanOpen] = React.useState(false);
  const [eventOpen, setEventOpen] = React.useState(false);
  const [serviceRunOpen, setServiceRunOpen] = React.useState(false);
  const [qrDataUrl, setQrDataUrl] = React.useState("");

  // فرم ویرایش دستگاه
  const [f, setF] = React.useState({
    code: "",
    name: "",
    stationCode: "",
    status: "ACTIVE",
    brand: "",
    serialNumber: "",
    location: "",
    supplier: "",
    purchasePrice: 0,
    purchaseDate: "",
    usageUnit: "HOURS",
    metersPerHour: "",
    notes: "",
  });

  // فرم برنامهٔ سرویس جدید
  const [plan, setPlan] = React.useState({
    title: "",
    kind: "LUBRICATION" as "LUBRICATION" | "INSPECTION" | "CALIBRATION" | "PARTS" | "CLEANING" | "OTHER",
    intervalType: "USAGE" as "USAGE" | "DAYS",
    intervalAmount: 200,
    oilSpec: "",
    partsToReplace: [] as Array<{ name: string; partCode?: string; quantity: number }>,
    responsibleId: "",
    checklistText: "",
    note: "",
  });

  // فرم اجرای سرویس
  const [runTarget, setRunTarget] = React.useState<MachineServicePlanRow | null>(null);
  const [runForm, setRunForm] = React.useState({
    checkedSteps: [] as number[],
    cost: 0,
    technician: "",
    note: "",
    isBreakdown: false,
  });
  // قطعات مصرفی از انبار
  const [partSearch, setPartSearch] = React.useState("");
  const [runParts, setRunParts] = React.useState<T.ServicePartDto[]>([]);

  // رویداد دستی
  const [eventType, setEventType] = React.useState<"NOTE" | "BREAKDOWN">("NOTE");
  const [eventNote, setEventNote] = React.useState("");
  const [eventCost, setEventCost] = React.useState(0);

  const partSearchDebounced = useDebounce(partSearch, 300);
  const partsCostTotal = React.useMemo(
    () => runParts.reduce((sum, p) => sum + (p.cost ?? 0), 0),
    [runParts],
  );

  const { data: partResults = [] } = useQuery({
    queryKey: ["part-search", partSearchDebounced],
    queryFn: () => searchProducts(partSearchDebounced),
    enabled: serviceRunOpen && partSearchDebounced.trim().length >= 2,
  });

  const { data: machine, isLoading, isError } = useQuery({
    queryKey: ["machine", id],
    queryFn: () => getMachine(id),
    enabled: !!id,
  });

  const { data: employees = [] } = useQuery({
    queryKey: ["employees", "active"],
    queryFn: () => getEmployees({ isActive: true }),
    enabled: planOpen,
  });

  React.useEffect(() => {
    if (!id || typeof window === "undefined") return;
    QRCode.toDataURL(`${window.location.origin}/admin/machines/${id}`, { margin: 1, width: 300 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [id]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["machine", id] });
    queryClient.invalidateQueries({ queryKey: ["machines"] });
  };

  const openEdit = (m: MachineRow) => {
    setF({
      code: m.code ?? "",
      name: m.name ?? "",
      stationCode: m.stationCode ?? "",
      status: m.status ?? "ACTIVE",
      brand: m.brand ?? "",
      serialNumber: m.serialNumber ?? "",
      location: m.location ?? "",
      supplier: m.supplier ?? "",
      purchasePrice: m.purchasePrice ?? 0,
      purchaseDate: m.purchaseDate ? m.purchaseDate.slice(0, 10) : "",
      usageUnit: m.usageUnit ?? "HOURS",
      metersPerHour: m.metersPerHour != null ? String(m.metersPerHour) : "",
      notes: m.notes ?? "",
    });
    setEditOpen(true);
  };

  const updateMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => updateMachine(id, body as never),
    onSuccess: () => {
      invalidate();
      setEditOpen(false);
      toast({ title: "پرونده ذخیره شد", description: "مشخصات دستگاه به‌روزرسانی شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteMachine(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["machines"] });
      toast({ title: "حذف شد", description: "دستگاه از سیستم حذف شد (تیغ‌ها عزل شدند)." });
      window.location.href = "/admin/machines";
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "حذف انجام نشد", variant: "destructive" });
    },
  });

  const usageMutation = useMutation({
    mutationFn: () => recordMachineUsage(id, { addedHoursOrMeters: usageAmount }),
    onSuccess: () => {
      invalidate();
      setUsageOpen(false);
      toast({ title: "ثبت شد", description: "کارکرد دستگاه ثبت شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadMachineImage(id, file),
    onSuccess: () => {
      invalidate();
      toast({ title: "عکس ثبت شد", description: "عکس به گالری پروندهٔ دستگاه افزوده شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "آپلود انجام نشد", variant: "destructive" });
    },
  });

  const planCreateMutation = useMutation({
    mutationFn: () =>
      createMachineServicePlan(id, {
        title: plan.title,
        kind: plan.kind,
        intervalType: plan.intervalType,
        intervalAmount: plan.intervalAmount,
        oilSpec: plan.oilSpec.trim() || undefined,
        partsToReplace: plan.partsToReplace.filter((p) => p.name.trim()).length
          ? plan.partsToReplace
              .filter((p) => p.name.trim())
              .map((p) => ({
                name: p.name.trim(),
                ...(p.partCode?.trim() ? { partCode: p.partCode.trim() } : {}),
                quantity: Math.max(1, Number(p.quantity) || 1),
              }))
          : undefined,
        responsibleId: plan.responsibleId || undefined,
        checklist: plan.checklistText
          ? plan.checklistText.split("\n").map((s) => s.trim()).filter(Boolean)
          : undefined,
        note: plan.note || undefined,
      }),
    onSuccess: () => {
      invalidate();
      setPlanOpen(false);
      setPlan({
        title: "",
        kind: "LUBRICATION",
        intervalType: "USAGE",
        intervalAmount: 200,
        oilSpec: "",
        partsToReplace: [],
        responsibleId: "",
        checklistText: "",
        note: "",
      });
      toast({ title: "برنامه ثبت شد", description: "سرویس دوره‌ای تعریف و هشدار سررسید فعال شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const toggleWorkstationMutation = useMutation({
    mutationFn: (enabled: boolean) => toggleMachineWorkstation(id, enabled),
    onSuccess: (_res, enabled) => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
      toast({
        title: enabled ? "ایستگاه کاری مستقل فعال شد" : "ایستگاه کاری مستقل غیرفعال شد",
        description: enabled
          ? "این دستگاه اکنون در زمان‌بندی تولید به‌صورت مستقل قابل انتخاب است."
          : "ایستگاه اختصاصی این دستگاه غیرفعال شد.",
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "تغییر وضعیت ایستگاه ناموفق بود", variant: "destructive" });
    },
  });

  const quickCompleteMutation = useMutation({
    mutationFn: (planId: string) => completeMachineService(planId, {}),
    onSuccess: () => {
      invalidate();
      toast({ title: "سرویس PM ثبت شد", description: "سرویس با یک کلیک تکمیل و کنتور دوره بازنشانی شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const planDeleteMutation = useMutation({
    mutationFn: (planId: string) => deleteMachineServicePlan(planId),
    onSuccess: () => {
      invalidate();
      toast({ title: "حذف شد", description: "برنامهٔ سرویس حذف گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const planToggleMutation = useMutation({
    mutationFn: (p: { id: string; active: boolean }) => updateMachineServicePlan(p.id, { active: p.active }),
    onSuccess: () => invalidate(),
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const serviceRunMutation = useMutation({
    mutationFn: () => {
      const body = {
        cost: runForm.cost > 0 ? runForm.cost : undefined,
        technician: runForm.technician || undefined,
        note: runForm.note || undefined,
        checkedSteps: runForm.checkedSteps.length ? runForm.checkedSteps : undefined,
        isBreakdown: runForm.isBreakdown || undefined,
        parts: runParts.length
          ? runParts.map((p) => ({ productId: p.productId, quantity: p.quantity, cost: p.cost }))
          : undefined,
      };
      return runTarget
        ? completeMachineService(runTarget.id, body)
        : completeAdHocMachineService(id, body);
    },
    onSuccess: () => {
      invalidate();
      setServiceRunOpen(false);
      setRunTarget(null);
      setRunParts([]);
      setPartSearch("");
      toast({ title: "سرویس ثبت شد", description: "در تاریخچهٔ دستگاه و هزینهٔ چرخهٔ عمر ثبت گردید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const eventMutation = useMutation({
    mutationFn: () =>
      addMachineEvent(id, {
        type: eventType,
        note: eventNote || undefined,
        cost: eventCost > 0 ? eventCost : undefined,
      }),
    onSuccess: () => {
      invalidate();
      setEventOpen(false);
      setEventNote("");
      setEventCost(0);
      toast({ title: "ثبت شد", description: "رویداد به تاریخچه افزوده شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  const printSticker = () => {
    if (!machine || !qrDataUrl) return;
    const w = window.open("", "_blank", "width=420,height=560");
    if (!w) return;
    w.document.write(`
      <html dir="rtl"><head><title>برچسب ${machine.code}</title><style>
        body { font-family: Tahoma, sans-serif; text-align: center; padding: 24px; }
        .code { font-size: 20px; font-weight: 900; }
        .name { font-size: 13px; margin: 6px 0 14px; color: #444; }
        img { width: 220px; height: 220px; }
        .hint { font-size: 10px; color: #888; margin-top: 10px; }
      </style></head><body>
        <div class="code">${machine.code}</div>
        <div class="name">${machine.name}</div>
        <img src="${qrDataUrl}" />
        <div class="hint">اسکن با دوربین گوشی ← پروندهٔ دستگاه در کاردو</div>
        <script>window.onload = () => window.print();</script>
      </body></html>
    `);
    w.document.close();
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        در حال خواندن پروندهٔ دستگاه…
      </div>
    );
  }

  if (isError || !machine) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-xs text-muted-foreground">
        پروندهٔ دستگاه پیدا نشد.
        <Link href="/admin/machines">
          <Button size="sm" variant="outline" className="gap-1.5 text-xs">
            <ArrowRight className="size-4" /> بازگشت به لیست
          </Button>
        </Link>
      </div>
    );
  }

  const m = machine;
  const unitLabel = m.usageUnit === "METERS" ? "متر" : "ساعت";
  const plans = (m.servicePlans ?? []) as PlanWithMeta[];
  const runs = (m.serviceRuns ?? []) as MachineServiceRunRow[];
  const events = (m.events ?? []) as import("@/lib/types").MachineEventRow[];
  const assets = (m.assets ?? []) as import("@/lib/types").WorkshopToolAssetRow[];
  const tools = m.tools ?? [];

  const statusBadgeClass =
    m.status === "ACTIVE"
      ? "text-emerald-700 bg-emerald-500/10 border-emerald-500/30"
      : m.status === "DOWN"
      ? "text-red-700 bg-red-500/10 border-red-500/30"
      : m.status === "MAINTENANCE"
      ? "text-blue-700 bg-blue-500/10 border-blue-500/30"
      : "text-gray-600 bg-gray-500/10 border-gray-500/30";

  return (
    <div className="space-y-4">
      {/* سربرگ */}
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-start gap-3">
          <Link href="/admin/machines">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <ArrowRight className="size-4" /> بازگشت
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-black text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                {m.code}
              </span>
              <h1 className="text-sm font-black">{m.name}</h1>
              <details className="my-2 text-xs">
                <summary className="cursor-pointer">دستورهای تعمیرات</summary>
                <form className="my-2 flex gap-2" onSubmit={e=>{e.preventDefault();saveOrder.mutate(undefined)}}>
                  <input aria-label="عنوان دستور تعمیر" className="border rounded p-2 bg-background" placeholder="عنوان دستور تعمیر" value={orderTitle} onChange={e=>setOrderTitle(e.target.value)}/>
                  <button disabled={saveOrder.isPending||!orderTitle.trim()}>ثبت دستور</button>
                </form>
                {(orders.error||saveOrder.error)&&<p role="alert">{String(orders.error||saveOrder.error)}</p>}
                {orders.data?.filter(o=>o.machineId===id).map(o=><div className="flex flex-wrap gap-2 py-1" key={o.id}>{o.title} ({o.status})
                  {([["IN_PROGRESS","شروع"],["BLOCKED","توقف"],["DONE","اتمام"],["CANCELED","لغو"]] as const).map(([status,label])=><button className="border rounded px-2" key={status} disabled={saveOrder.isPending||status===o.status} onClick={()=>saveOrder.mutate({orderId:o.id,status})}>{label}</button>)}
                </div>)}
              </details>
              <Badge variant="outline" className={`text-[10px] ${statusBadgeClass}`}>
                {MACHINE_STATUS_LABELS[m.status] ?? m.status}
              </Badge>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              {m.stationCode ? <span>ایستگاه: {stationName(m.stationCode)}</span> : null}
              <span>• تیغ‌های نصب‌شده: {toFa(tools.length)}</span>
              {isDueBadge(m.dueServiceCount ?? 0)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => openEdit(m)}>
            <Pencil className="size-3.5" /> ویرایش
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs text-red-600 border-red-500/30 hover:bg-red-500/10"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-3.5" /> حذف
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* ستون راست: گالری + QR */}
        <Card className="p-4 border-border lg:col-span-1 order-2 lg:order-1">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold flex items-center gap-1.5">
              <Camera className="size-3.5" /> گالری عکس دستگاه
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
              عکسی ثبت نشده — از دستگاه و لحظهٔ سرویس عکس بگیرید.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {assets.map((a) => (
                <MachinePhoto key={a.id} assetId={a.id} onClick={() => setLightboxAssetId(a.id)} />
              ))}
            </div>
          )}

          {/* برچسب QR */}
          <div className="mt-4 rounded-lg border border-primary/20 bg-primary/5 p-3">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <QrCode className="size-3.5" /> برچسب QR دستگاه
              </h4>
              <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" disabled={!qrDataUrl} onClick={printSticker}>
                <Printer className="size-3" /> چاپ برچسب
              </Button>
            </div>
            {qrDataUrl ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrDataUrl} alt="QR دستگاه" className="h-20 w-20 rounded border bg-white p-1" />
                <p className="text-[10px] text-muted-foreground leading-5">
                  چاپ و چسباندن روی بدنهٔ دستگاه؛ اسکن ← پرونده و سرویس‌هایش.
                </p>
              </div>
            ) : (
              <div className="py-3 text-center text-[10px] text-muted-foreground">در حال ساخت QR…</div>
            )}
          </div>
        </Card>

        {/* ستون وسط: شناسنامه + تیغ‌ها */}
        <Card className="p-4 border-border lg:col-span-1 order-1 lg:order-2">
          <h3 className="text-xs font-bold mb-2 flex items-center gap-1.5">
            <Tag className="size-3.5" /> شناسنامهٔ دستگاه
          </h3>
          <div className="divide-y divide-border/60">
            <InfoRow icon={MapPin} label="ایستگاه" value={m.stationCode ? stationName(m.stationCode) : undefined} />
            <InfoRow icon={Tag} label="برند" value={m.brand} />
            <InfoRow icon={Hash} label="شمارهٔ سریال" value={m.serialNumber} mono />
            <InfoRow icon={MapPin} label="مکان" value={m.location} />
            <InfoRow icon={Banknote} label="قیمت خرید" value={m.purchasePrice ? formatPrice(m.purchasePrice) : undefined} />
            <InfoRow icon={Calendar} label="تاریخ خرید" value={m.purchaseDate ? formatDateTime(m.purchaseDate) : undefined} />
            <InfoRow icon={Tag} label="تأمین‌کننده" value={m.supplier} />
            <InfoRow icon={Clock} label="کنتور کارکرد" value={formatUsage(m.currentUsage, m.usageUnit)} mono />
            {m.metersPerHour ? (
              <InfoRow icon={Zap} label="نرخ کارکرد" value={`${toFa(m.metersPerHour)} متر/ساعت`} mono />
            ) : null}
            <InfoRow icon={Coins} label="هزینهٔ چرخهٔ عمر" value={formatPrice(m.lifetimeCost ?? 0)} />
            {m.notes ? <InfoRow icon={History} label="یادداشت" value={m.notes} /> : null}
          </div>

          {/* ایستگاه کاری مستقل دستگاه برای زمان‌بندی تولید */}
          <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold">
                <Factory className="size-3.5 text-emerald-700" />
                <span>ایستگاه کاری مستقل (زمان‌بندی تولید)</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[10px]"
                disabled={toggleWorkstationMutation.isPending}
                onClick={() => toggleWorkstationMutation.mutate(!(m.hasOwnWorkstation && m.workstation?.isActive !== false))}
              >
                {m.hasOwnWorkstation && m.workstation?.isActive !== false ? "غیرفعال‌سازی" : "فعال‌سازی ایستگاه"}
              </Button>
            </div>
            {m.workstation && m.hasOwnWorkstation ? (
              <div className="text-[10px] space-y-1 text-muted-foreground">
                <div>
                  کد ایستگاه: <strong className="font-mono text-foreground">{m.workstation.code}</strong> · {m.workstation.name}
                </div>
                <div className="flex items-center justify-between">
                  <span>ظرفیت روزانه: {toFa(m.workstation.capacityMinutesPerDay ?? 480)} دقیقه</span>
                  <Link href="/admin/manufacturing?tab=workstations" className="text-primary font-bold hover:underline">
                    مدیریت در تولید ←
                  </Link>
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-muted-foreground">
                این دستگاه فعلاً ایستگاه کاری مجزا ندارد؛ با «فعال‌سازی ایستگاه» می‌توانید سفارش‌ها را مستقل روی همین دستگاه زمان‌بندی کنید.
              </p>
            )}
          </div>

          {/* بار کاری زنده و محاسبه خودکار از ایستگاه متصل */}
          {m.stationWorkload ? (
            <div className="mt-3 rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-800 dark:text-blue-300">
                  <Zap className="size-3.5" />
                  <span>محاسبه خودکار کارکرد از ایستگاه متصل</span>
                </div>
                <Badge variant="outline" className="text-[9px] font-mono border-blue-500/30 text-blue-700 dark:text-blue-300">
                  {toFa(m.stationWorkload.effectiveMetersPerHour)} متر/ساعت
                  {m.stationWorkload.isDefaultRate ? " (پیش‌فرض)" : ""}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="rounded bg-background/80 border border-border/60 p-1.5">
                  <div className="text-muted-foreground">متراژ صف ورودی ایستگاه</div>
                  <div className="font-mono font-bold text-foreground mt-0.5">
                    {toFa(Math.round(m.stationWorkload.queuedMeters * 10) / 10)} متر
                    {m.stationWorkload.queuedAreaSqM > 0 ? (
                      <span className="text-[9px] font-normal text-muted-foreground ms-1">
                        ({toFa(m.stationWorkload.queuedAreaSqM)} م²)
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="rounded bg-background/80 border border-border/60 p-1.5">
                  <div className="text-muted-foreground">ساعت کاری برآوردی صف</div>
                  <div className="font-mono font-bold text-foreground mt-0.5">
                    {toFa(m.stationWorkload.estimatedHours)} ساعت
                  </div>
                </div>
                <div className="rounded bg-background/80 border border-border/60 p-1.5">
                  <div className="text-muted-foreground">سفارش / قطعه در صف</div>
                  <div className="font-mono font-bold text-foreground mt-0.5">
                    {toFa(m.stationWorkload.queuedOrdersCount)} سفارش · {toFa(m.stationWorkload.queuedPiecesCount)} قطعه
                  </div>
                </div>
                <div className="rounded bg-background/80 border border-border/60 p-1.5">
                  <div className="text-muted-foreground">سهم از دستگاه‌های فعال</div>
                  <div className="font-mono font-bold text-foreground mt-0.5">
                    {toFa(m.stationWorkload.sharePercent)}٪ ({toFa(m.stationWorkload.activeMachinesInStation)} دستگاه)
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-blue-500/20 text-[10px] text-muted-foreground">
                <span>
                  خودکار از ایستگاه:{" "}
                  <strong className="font-mono text-foreground">
                    {formatUsage(m.stationWorkload.autoAccruedUsage, m.usageUnit)}
                  </strong>
                </span>
                <span>
                  ثبت دستی:{" "}
                  <strong className="font-mono text-foreground">
                    {formatUsage(m.stationWorkload.manualUsage, m.usageUnit)}
                  </strong>
                </span>
              </div>
            </div>
          ) : null}

          {/* تیغ‌های نصب‌شده */}
          <div className="mt-3">
            <h4 className="text-[11px] font-bold mb-1.5">تیغ‌ها و ابزارهای نصب‌شده</h4>
            {tools.length === 0 ? (
              <p className="text-[10px] text-muted-foreground">هنوز تیغی به این دستگاه وصل نشده — از پروندهٔ هر ابزار ویرایشش کنید.</p>
            ) : (
              <div className="space-y-1">
                {tools.map((t) => {
                  const tUnit = t.unit === "HOURS" ? "ساعت" : "متر";
                  const pct =
                    t.maxThreshold && t.maxThreshold > 0
                      ? Math.min(100, Math.round(((t.currentUsage ?? 0) / t.maxThreshold) * 100))
                      : 0;
                  return (
                    <Link
                      key={t.id}
                      href={`/admin/wood-industry/tools/${t.id}`}
                      className="block rounded-lg border border-border px-2 py-1.5 text-[10px] hover:border-primary/40 hover:bg-primary/5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold">{t.code}</span>
                        <span className="truncate text-muted-foreground flex-1">{t.name}</span>
                        {t.status === "NEEDS_SHARPENING" ? (
                          <Badge variant="outline" className="text-[9px] text-red-700 bg-red-500/10 border-red-500/30">
                            تیزکاری
                          </Badge>
                        ) : null}
                      </div>
                      {t.maxThreshold ? (
                        <div className="mt-1 flex items-center gap-2">
                          <div className="flex-1 bg-muted rounded-full h-1 overflow-hidden">
                            <div
                              className={`h-1 rounded-full ${pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[9px] text-muted-foreground shrink-0">
                            {toFa(Math.round((t.currentUsage ?? 0) * 10) / 10)} / {toFa(t.maxThreshold)} {tUnit}
                          </span>
                        </div>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        {/* ستون چپ: کنتور + سرویس‌ها + تاریخچه */}
        <div className="space-y-4 order-3">
          <Card className="p-4 border-border">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <Wrench className="size-3.5" /> سرویس‌های دوره‌ای
              </h3>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-[11px]"
                  onClick={() => {
                    setRunTarget(null);
                    setRunForm({ checkedSteps: [], cost: 0, technician: "", note: "", isBreakdown: false });
                    setRunParts([]);
                    setPartSearch("");
                    setServiceRunOpen(true);
                  }}
                >
                  <Plus className="size-3" /> سرویس موردی
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => setPlanOpen(true)}>
                  <Plus className="size-3" /> برنامهٔ جدید
                </Button>
              </div>
            </div>

            {/* کارت کارکرد دستگاه */}
            <div className="rounded-lg border border-border bg-muted/30 p-2.5 mb-3 flex items-center justify-between">
              <div className="text-[11px]">
                کنتور کارکرد دستگاه: <strong className="font-mono">{formatUsage(m.currentUsage, m.usageUnit)}</strong>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[10px]"
                onClick={() => {
                  setUsageAmount(m.usageUnit === "METERS" ? 100 : 8);
                  setUsageOpen(true);
                }}
              >
                <Clock className="size-3" /> ثبت کارکرد
              </Button>
            </div>

            {plans.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-muted-foreground border border-dashed rounded">
                برنامه‌ای تعریف نشده — مثلاً «روغن‌کاری ریل‌ها هر ۲۰۰ ساعت».
              </div>
            ) : (
              <div className="space-y-2">
                {plans.map((p) => {
                  const meta = kindMeta(p.kind);
                  const Icon = meta.icon;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-lg border p-2.5 ${p.due ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-card"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon className={`size-3.5 shrink-0 ${p.due ? "text-amber-600" : "text-muted-foreground"}`} />
                          <span className="text-[11px] font-bold truncate">{p.title}</span>
                          {p.due ? (
                            <Badge variant="outline" className="text-[9px] text-rose-700 bg-rose-500/10 border-rose-500/30 shrink-0">
                              معوق / سررسید
                            </Badge>
                          ) : (p as any).dueStatus === "DUE_SOON" ? (
                            <Badge variant="outline" className="text-[9px] text-amber-700 bg-amber-500/10 border-amber-500/30 shrink-0">
                              نزدیک سررسید
                            </Badge>
                          ) : null}
                          {!p.active ? (
                            <Badge variant="outline" className="text-[9px] text-muted-foreground shrink-0">غیرفعال</Badge>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            size="sm"
                            variant="default"
                            className="h-6 px-2 text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white"
                            disabled={quickCompleteMutation.isPending}
                            onClick={() => quickCompleteMutation.mutate(p.id)}
                            title="ثبت فوری انجام سرویس با یک کلیک"
                          >
                            <Zap className="size-3" /> یک‌کلیک
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px]"
                            disabled={serviceRunMutation.isPending}
                            onClick={() => {
                              setRunTarget(p);
                              setRunForm({
                                checkedSteps: [],
                                cost: 0,
                                technician: "",
                                note: "",
                                isBreakdown: false,
                              });
                              setRunParts([]);
                              setPartSearch("");
                              setServiceRunOpen(true);
                            }}
                          >
                            <CheckCircle className="size-3" /> چک‌لیست
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px]"
                            onClick={() => planToggleMutation.mutate({ id: p.id, active: !p.active })}
                          >
                            {p.active ? "توقف" : "فعال"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px] text-red-600 hover:bg-red-500/10"
                            onClick={() => planDeleteMutation.mutate(p.id)}
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex-1 bg-muted rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-1.5 rounded-full ${p.due ? "bg-amber-500" : "bg-emerald-500"}`}
                            style={{ width: `${p.duePercent ?? 0}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {p.intervalType === "USAGE"
                            ? `هر ${toFa(p.intervalAmount.toLocaleString())} ${unitLabel}`
                            : `هر ${toFa(p.intervalAmount)} روز`}
                          {" • "}
                          {toFa(p.duePercent ?? 0)}%
                        </span>
                      </div>
                      {p.oilSpec ? (
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-sky-700">
                          <Droplets className="size-3" /> روغن/گریس: <strong>{p.oilSpec}</strong>
                        </div>
                      ) : null}
                      {p.partsToReplace && p.partsToReplace.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {p.partsToReplace.map((part, idx) => (
                            <span key={idx} className="rounded bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 text-[9px] text-amber-800">
                              {part.name} ×{toFa(part.quantity)}{part.partCode ? ` (${part.partCode})` : ""}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {p.responsible ? (
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                          <UserCheck className="size-3" /> مسئول PM: <strong className="text-foreground">{p.responsible.firstName} {p.responsible.lastName}</strong>
                        </div>
                      ) : null}
                      {p.checklist && p.checklist.length > 0 ? (
                        <div className="mt-1 text-[10px] text-muted-foreground">
                          چک‌لیست: {toFa(p.checklist.length)} مرحله
                        </div>
                      ) : null}
                      {p.lastDoneAt ? (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">
                          آخرین انجام: {formatDateTime(p.lastDoneAt)}
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">هنوز انجام نشده</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* سابقهٔ سرویس */}
          <Card className="p-4 border-border">
            <h3 className="text-xs font-bold mb-3 flex items-center gap-1.5">
              <Archive className="size-3.5" /> سابقهٔ سرویس
            </h3>
            {runs.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-muted-foreground border border-dashed rounded">
                هنوز سرویسی انجام نشده است.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {runs.map((r) => {
                  const meta = kindMeta(r.kind);
                  const Icon = meta.icon;
                  return (
                    <div key={r.id} className="rounded-lg border border-border bg-card p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon className="size-3.5 text-muted-foreground shrink-0" />
                          <span className="text-[11px] font-bold truncate">{r.title}</span>
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {formatDateTime(r.doneAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                        {r.technician ? <span>تکنسین: <b className="text-foreground">{r.technician}</b></span> : null}
                        {r.cost ? <span className="font-mono">هزینه: {formatPrice(r.cost)}</span> : null}
                        {r.checklist && r.checklist.length > 0 ? (
                          <span>
                            چک‌لیست: {toFa(r.checklist.filter((c) => c.done).length)}/{toFa(r.checklist.length)}
                          </span>
                        ) : null}
                      </div>
                      {r.parts && (r.parts as unknown as Array<{ productName: string; quantity: number; cost?: number }>).length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {(r.parts as unknown as Array<{ productName: string; quantity: number; cost?: number }>).map((part, i) => (
                            <span
                              key={i}
                              className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                            >
                              {part.productName} ×{toFa(part.quantity)}
                              {part.cost ? ` — ${formatPrice(part.cost)}` : ""}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {r.note ? <div className="mt-0.5 text-[10px] text-muted-foreground">{r.note}</div> : null}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* تاریخچه */}
          <Card className="p-4 border-border">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold flex items-center gap-1.5">
                <History className="size-3.5" /> تاریخچهٔ پرونده
              </h3>
              <Button
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[10px]"
                onClick={() => {
                  setEventType("NOTE");
                  setEventNote("");
                  setEventCost(0);
                  setEventOpen(true);
                }}
              >
                <Plus className="size-3" /> رویداد
              </Button>
            </div>
            {events.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-muted-foreground border border-dashed rounded">
                رویدادی ثبت نشده است.
              </div>
            ) : (
              <div className="relative space-y-3 before:absolute before:right-[5px] before:top-1 before:bottom-1 before:w-px before:bg-border max-h-72 overflow-y-auto">
                {events.map((ev) => {
                  const meta = eventMeta(ev.type);
                  return (
                    <div key={ev.id} className="relative pr-5">
                      <span className={`absolute right-0 top-1.5 size-2.5 rounded-full ${meta.color}`} />
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold">{meta.label}</span>
                          {ev.sourceKey ? (
                            <Badge variant="outline" className="text-[9px] py-0 px-1 border-blue-500/30 bg-blue-500/5 text-blue-700 dark:text-blue-300">
                              خودکار از ایستگاه
                            </Badge>
                          ) : null}
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground">{formatDateTime(ev.createdAt)}</span>
                      </div>
                      {ev.note ? <div className="text-[10px] text-muted-foreground mt-0.5">{ev.note}</div> : null}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* لایت‌باکس عکس */}
      <Dialog open={!!lightboxAssetId} onOpenChange={(open) => !open && setLightboxAssetId(null)}>
        <DialogContent className="overflow-hidden p-0 sm:max-w-4xl">
          <DialogTitle className="sr-only">عکس دستگاه</DialogTitle>
          <LightboxImage assetId={lightboxAssetId} />
        </DialogContent>
      </Dialog>

      {/* مودال ثبت کارکرد */}
      <Dialog open={usageOpen} onOpenChange={setUsageOpen}>
        <DialogContent className="w-[92vw] max-w-md p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت کارکرد دستگاه</DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              مقدار کارکرد ({unitLabel}) دستگاه را وارد کنید — مبنا برای سرویس‌های کارکردی.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-2">
            <Input type="number" min={0.01} value={usageAmount} onChange={(e) => setUsageAmount(Number(e.target.value))} className="h-9 font-mono font-bold" />
            <p className="text-[10px] text-muted-foreground">کنتور فقط جلو می‌رود.</p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setUsageOpen(false)} className="text-xs">انصراف</Button>
            <Button size="sm" disabled={usageMutation.isPending || !(usageAmount > 0)} onClick={() => usageMutation.mutate()} className="text-xs font-bold">
              افزودن به کنتور
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال برنامهٔ سرویس جدید */}
      <Dialog open={planOpen} onOpenChange={setPlanOpen}>
        <DialogContent className="w-[92vw] max-w-lg max-h-[90vh] overflow-y-auto p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">برنامهٔ سرویس دوره‌ای جدید</DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              نوع سرویس (روغن‌کاری، بازدید، کالیبراسیون…)، فاصلهٔ آن و چک‌لیست مراحلش را تعریف کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-3">
            {/* پریست‌های آمادهٔ PM (تعویض روغن، تعویض پیچ و قطعه، کالیبراسیون) */}
            <div className="rounded-lg border bg-muted/25 p-2.5 space-y-1.5">
              <div className="text-[11px] font-bold text-foreground">الگوهای آمادهٔ سرویس دوره‌ای (Presets):</div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  onClick={() =>
                    setPlan((prev) => ({
                      ...prev,
                      title: "تعویض روغن و روانکاری دوره‌ای",
                      kind: "LUBRICATION",
                      intervalType: "USAGE",
                      intervalAmount: 200,
                      oilSpec: "روغن هیدرولیک ISO VG 46 / گریس لیتیومی EP2",
                      partsToReplace: [{ name: "فیلتر روغن", partCode: "FLT-46", quantity: 1 }],
                      checklistText: "قطع برق اصلی دستگاه\nتخلیه روغن قبلی و تمیزکاری مخزن\nتزریق روغن تازه و بررسی فشار پمپ",
                    }))
                  }
                >
                  پریست تعویض روغن و گریس
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  onClick={() =>
                    setPlan((prev) => ({
                      ...prev,
                      title: "تعویض پیچ‌ها، ریل و بلبرینگ‌های سایش‌پذیر",
                      kind: "PARTS",
                      intervalType: "USAGE",
                      intervalAmount: 500,
                      oilSpec: "",
                      partsToReplace: [
                        { name: "پیچ آلن مهار ریل M6", partCode: "SCR-M6", quantity: 8 },
                        { name: "بلبرینگ خطی کالسکه", partCode: "BRG-HG20", quantity: 2 },
                      ],
                      checklistText: "بازبینی لقی ریل و بال‌اسکرو\nتعویض پیچ‌های مستهلک و گشتاورسنجی\nتست حرکت بدون لرزش",
                    }))
                  }
                >
                  پریست تعویض پیچ و قطعه
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  onClick={() =>
                    setPlan((prev) => ({
                      ...prev,
                      title: "کالیبراسیون محور و کنترل گونیا",
                      kind: "CALIBRATION",
                      intervalType: "DAYS",
                      intervalAmount: 30,
                      oilSpec: "",
                      partsToReplace: [],
                      checklistText: "کنترل گونیای میز برش\nتنظیم صفر محور X/Y/Z\nبرش نمونه آزمایشی و اندازه‌گیری با کولیس",
                    }))
                  }
                >
                  پریست کالیبراسیون
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold">عنوان *</label>
                <Input value={plan.title} onChange={(e) => setPlan({ ...plan, title: e.target.value })} className="mt-1 h-9" placeholder="روغن‌کاری ریل‌ها" />
              </div>
              <div>
                <label className="text-[11px] font-bold">نوع سرویس</label>
                <Select value={plan.kind} onValueChange={(v) => setPlan({ ...plan, kind: v as typeof plan.kind })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LUBRICATION">روغن‌کاری</SelectItem>
                    <SelectItem value="INSPECTION">بازدید</SelectItem>
                    <SelectItem value="CALIBRATION">کالیبراسیون</SelectItem>
                    <SelectItem value="PARTS">تعویض قطعه</SelectItem>
                    <SelectItem value="CLEANING">تمیزکاری</SelectItem>
                    <SelectItem value="OTHER">سایر</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-bold">فاصله بر اساس</label>
                <Select
                  value={plan.intervalType}
                  onValueChange={(v) =>
                    setPlan({ ...plan, intervalType: v as "USAGE" | "DAYS", intervalAmount: v === "USAGE" ? 200 : 30 })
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
                <Input type="number" min={0.01} value={plan.intervalAmount} onChange={(e) => setPlan({ ...plan, intervalAmount: Number(e.target.value) })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-bold">مشخصات روغن / گریس (Oil Spec)</label>
                <Input value={plan.oilSpec} onChange={(e) => setPlan({ ...plan, oilSpec: e.target.value })} className="mt-1 h-9" placeholder="ISO VG 46 / گریس EP2" />
              </div>
              <div>
                <label className="text-[11px] font-bold">مسئول نگهداری (Custodian)</label>
                <Select value={plan.responsibleId || "NONE"} onValueChange={(v) => setPlan({ ...plan, responsibleId: v === "NONE" ? "" : v })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue placeholder="انتخاب پرسنل..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">عمومی (مدیران)</SelectItem>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.firstName} {emp.lastName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* قطعات و پیچ‌های تعویضی دوره‌ای */}
            <div className="rounded-lg border bg-muted/20 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold">پیچ‌ها و قطعات تعویضی دوره</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[10px]"
                  onClick={() =>
                    setPlan((prev) => ({
                      ...prev,
                      partsToReplace: [...prev.partsToReplace, { name: "", partCode: "", quantity: 1 }],
                    }))
                  }
                >
                  <Plus className="size-3" /> افزودن قطعه/پیچ
                </Button>
              </div>
              {plan.partsToReplace.map((pt, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <Input
                    className="col-span-6 h-7 text-[11px]"
                    placeholder="نام پیچ / قطعه"
                    value={pt.name}
                    onChange={(e) =>
                      setPlan((prev) => ({
                        ...prev,
                        partsToReplace: prev.partsToReplace.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                      }))
                    }
                  />
                  <Input
                    className="col-span-3 h-7 text-[11px] font-mono"
                    placeholder="کد قطعه"
                    value={pt.partCode ?? ""}
                    onChange={(e) =>
                      setPlan((prev) => ({
                        ...prev,
                        partsToReplace: prev.partsToReplace.map((row, i) => (i === idx ? { ...row, partCode: e.target.value } : row)),
                      }))
                    }
                  />
                  <Input
                    type="number"
                    min={1}
                    className="col-span-2 h-7 text-[11px] font-mono text-center"
                    value={pt.quantity}
                    onChange={(e) =>
                      setPlan((prev) => ({
                        ...prev,
                        partsToReplace: prev.partsToReplace.map((row, i) =>
                          i === idx ? { ...row, quantity: Math.max(1, Number(e.target.value)) } : row,
                        ),
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="col-span-1 text-red-600 hover:bg-red-500/10 rounded p-1"
                    onClick={() =>
                      setPlan((prev) => ({
                        ...prev,
                        partsToReplace: prev.partsToReplace.filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              ))}
            </div>
            <div>
              <label className="text-[11px] font-bold">چک‌لیست مراحل (هر خط یک مرحله)</label>
              <textarea
                value={plan.checklistText}
                onChange={(e) => setPlan({ ...plan, checklistText: e.target.value })}
                className="mt-1 w-full h-24 rounded-md border border-border bg-background px-3 py-2 text-xs"
                placeholder={"قطع برق دستگاه\nپاک‌کردن راهنمای روغن\nتزریق روغن و بازبینی سطح"}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">یادداشت (اختیاری)</label>
              <Input value={plan.note} onChange={(e) => setPlan({ ...plan, note: e.target.value })} className="mt-1 h-9" placeholder="گریس لیتیومی، ۲ پمپ" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setPlanOpen(false)} className="text-xs">انصراف</Button>
            <Button
              size="sm"
              disabled={planCreateMutation.isPending || !plan.title || !(plan.intervalAmount > 0)}
              onClick={() => planCreateMutation.mutate()}
              className="text-xs font-bold"
            >
              ثبت برنامه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال اجرای سرویس */}
      <Dialog open={serviceRunOpen} onOpenChange={(open) => !open && (setServiceRunOpen(false), setRunTarget(null))}>
        <DialogContent className="w-[92vw] max-w-lg max-h-[90vh] overflow-y-auto p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {runTarget ? `اجرای سرویس: ${runTarget.title}` : "ثبت سرویس موردی"}
            </DialogTitle>
            <DialogDescription className="text-xs mt-0.5">
              مراحل چک‌لیست را تیک بزنید، هزینه و تکنسین را وارد کنید — در تاریخچهٔ دستگاه ثبت می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3 text-xs space-y-3">
            {runTarget?.checklist && runTarget.checklist.length > 0 ? (
              <div>
                <label className="text-[11px] font-bold">چک‌لیست مراحل</label>
                <div className="mt-1.5 space-y-1.5">
                  {runTarget.checklist.map((step, i) => {
                    const idx = runForm.checkedSteps.indexOf(i);
                    const checked = idx >= 0;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          setRunForm((prev) => ({
                            ...prev,
                            checkedSteps: checked
                              ? prev.checkedSteps.filter((x) => x !== i)
                              : [...prev.checkedSteps, i],
                          }))
                        }
                        className={`w-full text-right rounded-lg border px-2.5 py-2 text-[11px] transition-colors ${
                          checked
                            ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                            : "border-border bg-card"
                        }`}
                      >
                        {checked ? <CheckCircle className="inline size-3.5 ml-1" /> : null}
                        {step.text}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold">هزینهٔ روغن/قطعه (ریال)</label>
                <Input type="number" min={0} value={runForm.cost} onChange={(e) => setRunForm({ ...runForm, cost: Number(e.target.value) })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-bold">نام تکنسین</label>
                <Input value={runForm.technician} onChange={(e) => setRunForm({ ...runForm, technician: e.target.value })} className="mt-1 h-9" placeholder="مثلاً: رضا محمدی" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">توضیح</label>
              <Input value={runForm.note} onChange={(e) => setRunForm({ ...runForm, note: e.target.value })} className="mt-1 h-9" />
            </div>

            {/* ── قطعات/مواد مصرفی از انبار ── */}
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold">روغن / قطعات مصرفی از انبار</label>
                <span className="text-[10px] font-mono text-muted-foreground">
                  جمع: {formatPrice(partsCostTotal)}
                </span>
              </div>
              <Input
                value={partSearch}
                onChange={(e) => setPartSearch(e.target.value)}
                className="h-8 text-[11px]"
                placeholder="جستجوی قطعه در انبار (حداقل ۲ حرف)…"
              />
              {partSearch.trim().length >= 2 && partResults.length > 0 ? (
                <div className="mt-1.5 max-h-32 overflow-y-auto rounded border border-border divide-y divide-border/60">
                  {partResults.slice(0, 8).map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => {
                        if (!runParts.some((p) => p.productId === prod.id)) {
                          setRunParts((prev) => [...prev, { productId: prod.id, quantity: 1, cost: 0 }]);
                        }
                        setPartSearch("");
                      }}
                      className="w-full text-right px-2 py-1.5 text-[11px] hover:bg-primary/5"
                    >
                      <Plus className="inline size-3 ml-1" />
                      {prod.name}
                    </button>
                  ))}
                </div>
              ) : null}
              {runParts.length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  {runParts.map((p, idx) => {
                    const prod = partResults.find((r) => r.id === p.productId);
                    const name =
                      prod?.name ??
                      (m as unknown as { serviceRuns?: Array<{ parts?: Array<{ productId: string; productName: string }> }> })
                        .serviceRuns?.flatMap((r) => r.parts ?? [])
                        .find((x) => x.productId === p.productId)?.productName ??
                      "قطعه";
                    return (
                      <div key={p.productId} className="flex items-center gap-2 rounded border border-border bg-card px-2 py-1.5">
                        <span className="text-[10px] flex-1 truncate font-bold">{name}</span>
                        <Input
                          type="number"
                          min={1}
                          value={p.quantity}
                          onChange={(e) =>
                            setRunParts((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x,
                              ),
                            )
                          }
                          className="h-6 w-16 text-[10px] font-mono"
                          title="تعداد"
                        />
                        <Input
                          type="number"
                          min={0}
                          value={p.cost}
                          onChange={(e) =>
                            setRunParts((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, cost: Number(e.target.value) } : x)),
                            )
                          }
                          className="h-6 w-24 text-[10px] font-mono"
                          title="هزینه (ریال)"
                        />
                        <button
                          type="button"
                          onClick={() => setRunParts((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600 hover:bg-red-500/10 rounded p-1"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    );
                  })}
                  <p className="text-[10px] text-muted-foreground">
                    جمع هزینهٔ قطعات ({formatPrice(partsCostTotal)}) به هزینهٔ سرویس اضافه و از موجودی انبار کسر می‌شود.
                  </p>
                </div>
              ) : null}
            </div>
            <label className="flex items-center gap-2 text-[11px] cursor-pointer">
              <Checkbox
                checked={runForm.isBreakdown}
                onCheckedChange={(checked) => setRunForm({ ...runForm, isBreakdown: checked === true })}
              />
              این سرویس حاصل یک خرابی بود (در تاریخچه BREAKDOWN ثبت شود)
            </label>
            {runTarget ? (
              <p className="text-[10px] text-muted-foreground">
                بعد از ثبت، دورهٔ بعدی «{runTarget.title}» از همین لحظه شمرده می‌شود.
              </p>
            ) : null}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => { setServiceRunOpen(false); setRunTarget(null); }} className="text-xs">انصراف</Button>
            <Button
              size="sm"
              disabled={serviceRunMutation.isPending}
              onClick={() => serviceRunMutation.mutate()}
              className="text-xs font-bold"
            >
              {serviceRunMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
              ثبت سرویس
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال ویرایش */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="w-[92vw] max-w-xl max-h-[90vh] overflow-y-auto p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ویرایش پروندهٔ دستگاه</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold">کد *</label>
                <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-bold">نام *</label>
                <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">ایستگاه</label>
                <Select value={f.stationCode || "NONE"} onValueChange={(v) => setF({ ...f, stationCode: v === "NONE" ? "" : v })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون ایستگاه</SelectItem>
                    {WORKSHOP_STATION_REGISTRY.map((s) => (
                      <SelectItem key={s.code} value={s.code}>{s.nameFa}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">وضعیت</label>
                <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(MACHINE_STATUS_LABELS).map(([code, name]) => (
                      <SelectItem key={code} value={code}>{name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">برند</label>
                <Input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">سریال</label>
                <Input value={f.serialNumber} onChange={(e) => setF({ ...f, serialNumber: e.target.value })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">مکان</label>
                <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تأمین‌کننده</label>
                <Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">قیمت خرید</label>
                <Input type="number" min={0} value={f.purchasePrice} onChange={(e) => setF({ ...f, purchasePrice: Number(e.target.value) })} className="mt-1 h-9 font-mono" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تاریخ خرید</label>
                <div className="mt-1">
                  <JalaliDateInput value={f.purchaseDate} onChange={(iso) => setF({ ...f, purchaseDate: iso })} />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">واحد کنتور کارکرد</label>
                <Select value={f.usageUnit} onValueChange={(v) => setF({ ...f, usageUnit: v })}>
                  <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="HOURS">ساعت کارکرد</SelectItem>
                    <SelectItem value="METERS">متر</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">نرخ تبدیل (متر بر ساعت)</label>
                <Input
                  type="number"
                  min={0.1}
                  step="any"
                  value={f.metersPerHour}
                  onChange={(e) => setF({ ...f, metersPerHour: e.target.value })}
                  placeholder="خالی = پیش‌فرض ایستگاه"
                  className="mt-1 h-9 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-muted-foreground">یادداشت</label>
                <Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="mt-1 h-9" />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditOpen(false)} className="text-xs">انصراف</Button>
            <Button
              size="sm"
              disabled={updateMutation.isPending || !f.code || !f.name}
              onClick={() =>
                updateMutation.mutate({
                  code: f.code,
                  name: f.name,
                  stationCode: f.stationCode || undefined,
                  status: f.status,
                  brand: f.brand || undefined,
                  serialNumber: f.serialNumber || undefined,
                  location: f.location || undefined,
                  supplier: f.supplier || undefined,
                  purchasePrice: f.purchasePrice || undefined,
                  purchaseDate: f.purchaseDate || undefined,
                  usageUnit: f.usageUnit,
                  metersPerHour: f.metersPerHour.trim() ? Number(f.metersPerHour) : null,
                  notes: f.notes || undefined,
                })
              }
              className="text-xs font-bold"
            >
              ذخیرهٔ پرونده
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال رویداد دستی */}
      <Dialog open={eventOpen} onOpenChange={setEventOpen}>
        <DialogContent className="w-[92vw] max-w-md p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت رویداد در تاریخچه</DialogTitle>
          </DialogHeader>
          <div className="py-3 text-xs space-y-3">
            <div>
              <label className="text-[11px] font-bold">نوع رویداد</label>
              <Select value={eventType} onValueChange={(v) => setEventType(v as typeof eventType)}>
                <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NOTE">یادداشت</SelectItem>
                  <SelectItem value="BREAKDOWN">خرابی</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] font-bold">توضیح</label>
              <Input value={eventNote} onChange={(e) => setEventNote(e.target.value)} className="mt-1 h-9" />
            </div>
            {eventType === "BREAKDOWN" ? (
              <div>
                <label className="text-[11px] font-bold">هزینهٔ تعمیر (ریال)</label>
                <Input type="number" min={0} value={eventCost} onChange={(e) => setEventCost(Number(e.target.value))} className="mt-1 h-9 font-mono" />
              </div>
            ) : null}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setEventOpen(false)} className="text-xs">انصراف</Button>
            <Button size="sm" disabled={eventMutation.isPending} onClick={() => eventMutation.mutate()} className="text-xs font-bold">
              ثبت
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال حذف */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="w-[92vw] max-w-md p-6 border border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-1.5 text-red-600">
              <TriangleAlert className="size-4" /> بایگانی دستگاه
            </DialogTitle>
            <DialogDescription className="text-xs mt-1">
              «{m.name} ({m.code})» بایگانی می‌شود. اتصال تیغ‌ها قطع و تاریخچه و عکس‌ها حفظ می‌شوند.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteOpen(false)} className="text-xs">انصراف</Button>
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

function isDueBadge(dueCount: number) {
  return dueCount > 0 ? (
    <Badge variant="outline" className="text-[10px] text-amber-700 bg-amber-500/10 border-amber-500/30">
      <TriangleAlert className="size-3" />
      {toFa(dueCount)} سرویس سررسید
    </Badge>
  ) : null;
}

/** تصویر تمام‌اندازه در لایت‌باکس */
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
        <img src={url} alt="عکس دستگاه" className="max-h-[74vh] w-auto rounded-sm object-contain" />
      ) : (
        <div className="flex h-64 items-center justify-center text-sm text-white/70">
          {isLoading ? "در حال دریافت عکس…" : isError ? "عکس در دسترس نیست" : ""}
        </div>
      )}
    </div>
  );
}
