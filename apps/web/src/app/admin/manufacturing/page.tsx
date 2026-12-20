"use client";

import { useSearchParams } from "next/navigation";
import { usePageTab } from "@/hooks/use-page-tab";
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Calculator,
  CheckCircle2,
  Clock,
  ExternalLink,
  Factory,
  FolderOpen,
  Layers,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";

import * as woodApi from "@/lib/api";
import {
  completeProductionOrder,
  createBom,
  updateBom,
  deleteBom,
  getBomById,
  createProductionOrder,
  createWorkstation,
  getBoms,
  getLocations,
  getProductionOrders,
  getWorkstations,
  issueProductionMaterials,
  recordProductionQualityCheck,
  startProductionOrder,
  updateProductionOperation,
  apiFetch,
} from "@/lib/api";
import { faDate, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  ProductionOrderRow,
  ProductionOrderStatus,
  WoodOrderDraftSummary,
  WorkstationRow,
} from "@/lib/types";
import { useAuthStore } from "@/lib/auth-store";

import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState, EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { ProductSearchSelect } from "@/components/product-search-select";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { WorkstationsManagementDialog } from "@/app/admin/wood-industry/_components/workstations-management-dialog";
import { ParametricBomDialog } from "@/app/admin/wood-industry/_components/parametric-bom-dialog";
import { ModernOrderWizard } from "@/components/wood/modern-order-wizard";
import {
  OrderDraftsDialog,
  clearActiveWizardSession,
  clearLocalEmergencyDraft,
  readActiveWizardSession,
  readLocalEmergencyDraft,
  writeActiveWizardSession,
  type LocalEmergencyDraftEntry,
} from "@/components/wood/order-drafts-manager";
import { StationChip } from "@/components/production";

type RichProductSummary = {
  id: string;
  name: string;
  sku?: string;
  dimensions?: string | null;
  material?: string | null;
  color?: string | null;
  thicknessMm?: number | null;
};

function ProductSpecsBadges({ product }: { product?: RichProductSummary | null }) {
  if (!product) return null;
  const hasAny =
    product.dimensions ||
    product.material ||
    product.color ||
    (product.thicknessMm !== undefined && product.thicknessMm !== null);
  if (!hasAny) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {product.dimensions && (
        <Badge variant="outline" className="text-[12px] font-mono px-2 py-0.5">
          ابعاد: {product.dimensions}
        </Badge>
      )}
      {product.material && (
        <Badge variant="outline" className="text-[12px] px-2 py-0.5">
          جنس: {product.material}
        </Badge>
      )}
      {product.color && (
        <Badge variant="outline" className="text-[12px] px-2 py-0.5">
          رنگ: {product.color}
        </Badge>
      )}
      {product.thicknessMm !== undefined && product.thicknessMm !== null && (
        <Badge variant="outline" className="text-[12px] font-mono px-2 py-0.5">
          {toFa(product.thicknessMm)} میل
        </Badge>
      )}
    </div>
  );
}

const STATUS_LABELS: Record<ProductionOrderStatus, { label: string; color: string }> = {
  DRAFT: { label: "پیش‌نویس", color: "border-slate-500/40 text-slate-600 bg-slate-500/5" },
  PLANNED: { label: "برنامه‌ریزی‌شده", color: "border-blue-500/40 text-blue-600 bg-blue-500/5" },
  IN_PROGRESS: { label: "در حال ساخت", color: "border-amber-500/40 text-amber-600 bg-amber-500/5" },
  QUALITY_CHECK: { label: "کنترل کیفیت", color: "border-purple-500/40 text-purple-600 bg-purple-500/5" },
  COMPLETED: { label: "تکمیل‌شده", color: "border-emerald-500/40 text-emerald-600 bg-emerald-500/5" },
  CANCELLED: { label: "لغوشده", color: "border-destructive/40 text-destructive bg-destructive/5" },
};

export default function ManufacturingPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const currentUser = useAuthStore((s) => s.user);
  const [activeTab, setActiveTab] = usePageTab("orders", ["orders", "boms", "workstations"], { bom: "boms" });

  // فیلتر سفارشات
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [selectedOrder, setSelectedOrder] = React.useState<ProductionOrderRow | null>(null);

  // دیالوگ‌های مدال
  const [newOrderOpen, setNewOrderOpen] = React.useState(false);
  const [draftsDialogOpen, setDraftsDialogOpen] = React.useState(false);
  const [resumeDraftId, setResumeDraftId] = React.useState<string | null>(null);
  const [resumeLocalDraftPayload, setResumeLocalDraftPayload] = React.useState<Record<string, any> | null>(null);
  const [pendingDeleteDraftId, setPendingDeleteDraftId] = React.useState<string | null>(null);
  const [pendingDuplicateDraftId, setPendingDuplicateDraftId] = React.useState<string | null>(null);
  const [pendingMetaDraftId, setPendingMetaDraftId] = React.useState<string | null>(null);
  const [isBulkDeletingDrafts, setIsBulkDeletingDrafts] = React.useState(false);
  const [undoDraftState, setUndoDraftState] = React.useState<{
    label: string;
    ids: string[];
  } | null>(null);
  const [localEmergencyDraft, setLocalEmergencyDraft] = React.useState<LocalEmergencyDraftEntry | null>(null);
  const [newWorkstationOpen, setNewWorkstationOpen] = React.useState(false);
  const [selectedWorkstation, setSelectedWorkstation] = React.useState<WorkstationRow | null>(null);
  const [qcModalOpen, setQcModalOpen] = React.useState(false);
  const [qcChecklist, setQcChecklist] = React.useState({
    dimensions: false,
    edgeFinishing: false,
    drillingFit: false,
    packaging: false,
  });
  const [qcDefects, setQcDefects] = React.useState("");
  const [qcInspectorName, setQcInspectorName] = React.useState("");
  const [completeModalOpen, setCompleteModalOpen] = React.useState(false);
  const [completeForm, setCompleteForm] = React.useState({
    completedQuantity: 0,
    scrapQuantity: 0,
    targetLocationId: "",
    laborCost: "",
    overheadCost: "",
  });

  function openQcModal(order: ProductionOrderRow) {
    setSelectedOrder(order);
    setQcChecklist({
      dimensions: false,
      edgeFinishing: false,
      drillingFit: false,
      packaging: false,
    });
    setQcDefects("");
    setQcInspectorName(currentUser?.fullName || currentUser?.username || "");
    setQcModalOpen(true);
  }
  const [parametricBomOpen, setParametricBomOpen] = React.useState(false);

  // وضعیت‌های فرمول ساخت (BOM)
  const requestedBomId = useSearchParams()?.get("editMaterials");
  const addMaterialButton = React.useRef<HTMLButtonElement>(null);
  const [bomDialogOpen, setBomDialogOpen] = React.useState(false);
  const [editingBomId, setEditingBomId] = React.useState<string | null>(null);
  const [deletingBom, setDeletingBom] = React.useState<{ id: string; name: string } | null>(null);

  const [bomCode, setBomCode] = React.useState("");
  const [bomName, setBomName] = React.useState("");
  const [bomProductId, setBomProductId] = React.useState("");
  const [bomProductObj, setBomProductObj] = React.useState<RichProductSummary | null>(null);
  const [bomQuantity, setBomQuantity] = React.useState<number>(1);
  const [bomUnit, setBomUnit] = React.useState("عدد");
  const [bomLaborCost, setBomLaborCost] = React.useState<number>(0);
  const [bomOverheadCost, setBomOverheadCost] = React.useState<number>(0);
  const [bomRoutingNote, setBomRoutingNote] = React.useState("");
  const [routeIds, setRouteIds] = React.useState<string[]>([]);
  const [bomIsActive, setBomIsActive] = React.useState(true);
  const [bomItems, setBomItems] = React.useState<
    Array<{
      materialId: string;
      materialObj?: RichProductSummary | null;
      quantity: number;
      unit: string;
      scrapPercentage: number;
      note: string;
    }>
  >([]);

  // کوئری‌ها
  const ordersQuery = useQuery({
    queryKey: ["production-orders", statusFilter],
    queryFn: () =>
      getProductionOrders({
        status: statusFilter !== "all" ? (statusFilter as ProductionOrderStatus) : undefined,
      }),
  });

  const bomsQuery = useQuery({
    queryKey: ["manufacturing-boms"],
    queryFn: () => getBoms(),
  });

  const workstationsQuery = useQuery({
    queryKey: ["manufacturing-workstations"],
    queryFn: () => getWorkstations(),
  });

  const locationsQuery = useQuery({
    queryKey: ["manufacturing-locations"],
    queryFn: () => getLocations(),
    enabled: completeModalOpen,
  });

  const syncMachineStationsMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ syncedCount: number }>("/wood-industry/machines/sync-workstations", {
        method: "POST",
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      toast({
        title: "همگام‌سازی ایستگاه‌های دستگاه‌ها",
        description:
          res.syncedCount > 0
            ? `${toFa(res.syncedCount)} ایستگاه مستقل برای دستگاه‌های تولیدی ایجاد شد.`
            : "تمام دستگاه‌های تولیدی دارای ایستگاه کاری مستقل هستند.",
      });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا", description: err?.message || "همگام‌سازی ناموفق بود." });
    },
  });

  // میوتیشن‌های سفارش تولید
  const startOrderMutation = useMutation({
    mutationFn: (id: string) => startProductionOrder(id),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      const shortage = result.shortageReport;
      toast({
        title: shortage?.hasShortage ? "شروع کار جزئی با کسری مواد" : "دستور ساخت شروع شد",
        description: shortage?.hasShortage
          ? `${toFa(shortage.materials.length)} قلم کسری ثبت شد؛ کار از ایستگاه اول شروع می‌شود.`
          : "سفارش به خط تولید کارگاه منتقل شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در شروع سفارش",
        description: err?.message || "امکان تغییر وضعیت سفارش وجود ندارد.",
      });
    },
  });

  const completeOrderMutation = useMutation({
    mutationFn: ({
      id,
      dto,
    }: {
      id: string;
      dto: {
        completedQuantity: number;
        scrapQuantity: number;
        targetLocationId?: string;
        laborCost?: number;
        overheadCost?: number;
      };
    }) => completeProductionOrder(id, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      setCompleteModalOpen(false);
      setSelectedOrder(null);
      toast({
        title: "تکمیل و رسید انبار",
        description: "سفارش با موفقیت تکمیل و رسید انبار محصول نهایی صادر گردید.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت تکمیل سفارش",
        description: err?.message || "مشکلی در رسید انبار پیش آمد.",
      });
    },
  });

  const recordQcMutation = useMutation({
    mutationFn: ({
      id,
      dto,
    }: {
      id: string;
      dto: {
        inspectorName?: string;
        passed: boolean;
        checklist: Record<string, boolean>;
        defects?: string;
      };
    }) => recordProductionQualityCheck(id, dto),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      setQcModalOpen(false);
      toast({
        title: res.passed ? "تأیید کنترل کیفیت" : "ثبت مردودی کنترل کیفیت",
        description: res.passed
          ? "نتیجه قبولی ثبت شد و سفارش آماده تکمیل و رسید انبار است."
          : "عدم انطباق ثبت شد؛ سفارش برای اصلاح در وضعیت در حال انجام باقی ماند.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت بازرسی QC",
        description: err?.message || "ثبت نتیجه کنترل کیفیت ناموفق بود.",
      });
    },
  });

  // متدهای فرمول ساخت (BOM)
  const handleOpenNewBom = () => {
    setEditingBomId(null);
    setBomCode(`BOM-${Date.now().toString().slice(-5)}`);
    setBomName("");
    setBomProductId("");
    setBomProductObj(null);
    setBomQuantity(1);
    setBomUnit("عدد");
    setBomLaborCost(0);
    setBomOverheadCost(0);
    setBomRoutingNote("");
    setBomIsActive(true);
    setBomItems([]);
    setRouteIds([]);
    setBomDialogOpen(true);
  };

  const handleOpenEditBom = React.useCallback(async (bomId: string, signal?: AbortSignal) => {
    try {
      const full = await getBomById(bomId);
      if (signal?.aborted) return;
      setEditingBomId(full.id);
      setBomCode(full.code);
      setBomName(full.name);
      setBomProductId(full.productId);
      setBomProductObj(
        full.product
          ? {
              id: full.product.id,
              name: full.product.name,
              sku: full.product.sku,
              dimensions: (full.product as any).dimensions ?? null,
              material: (full.product as any).material ?? null,
              color: (full.product as any).color ?? null,
              thicknessMm: (full.product as any).thicknessMm ?? null,
            }
          : null
      );
      setBomQuantity(full.quantity);
      setBomUnit(full.unit || "عدد");
      setBomLaborCost(full.estimatedLaborCost || 0);
      setBomOverheadCost(full.estimatedOverheadCost || 0);
      setBomRoutingNote(full.routingNote || "");
      setBomIsActive(full.isActive ?? true);
      setBomItems(
        (full.items || []).map((it) => ({
          materialId: it.materialId,
          materialObj: it.material
            ? {
                id: it.material.id,
                name: it.material.name,
                sku: it.material.sku,
                dimensions: (it.material as any).dimensions ?? null,
                material: (it.material as any).material ?? null,
                color: (it.material as any).color ?? null,
                thicknessMm: (it.material as any).thicknessMm ?? null,
              }
            : null,
          quantity: it.quantity,
          unit: it.unit || "عدد",
          scrapPercentage: it.scrapPercentage || 0,
          note: it.note || "",
        }))
      );
      setBomDialogOpen(true);
    } catch (err: any) {
      if (signal?.aborted) return;
      toast({
        variant: "destructive",
        title: "خطا در دریافت مشخصات فرمول ساخت",
        description: err?.message || "امکان بازخوانی فرمول ساخت وجود ندارد.",
      });
    }
  }, [toast]);

  React.useEffect(() => {
    if (!requestedBomId || activeTab !== "boms") return;
    const controller = new AbortController();
    void handleOpenEditBom(requestedBomId, controller.signal);
    return () => controller.abort();
  }, [activeTab, requestedBomId, handleOpenEditBom]);

  const handleAddBomItem = () => {
    setBomItems((prev) => [
      ...prev,
      {
        materialId: "",
        materialObj: null,
        quantity: 1,
        unit: "عدد",
        scrapPercentage: 0,
        note: "",
      },
    ]);
  };

  const handleUpdateBomItem = (index: number, patch: Partial<(typeof bomItems)[0]>) => {
    setBomItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], ...patch };
      return copy;
    });
  };

  const handleRemoveBomItem = (index: number) => {
    setBomItems((prev) => prev.filter((_, i) => i !== index));
  };

  const saveBomMutation = useMutation({
    mutationFn: async () => {
      if (!bomCode.trim() || !bomName.trim() || !bomProductId) {
        throw new Error("کد فرمول، نام فرمول و انتخاب محصول خروجی الزامی هستند.");
      }
      const payload = {
        code: bomCode.trim(),
        name: bomName.trim(),
        productId: bomProductId,
        quantity: Number(bomQuantity) || 1,
        unit: bomUnit || "عدد",
        estimatedLaborCost: Number(bomLaborCost) || 0,
        estimatedOverheadCost: Number(bomOverheadCost) || 0,
        routingNote: bomRoutingNote.trim() || undefined,
        ...(!editingBomId && { operations: routeIds.map((id, index) => ({
          workstationId: id, step: index + 1,
          title: workstations.find((station) => station.id === id)?.name ?? id,
        })) }),
        isActive: bomIsActive,
        items: bomItems
          .filter((it) => it.materialId && it.quantity > 0)
          .map((it) => ({
            materialId: it.materialId,
            quantity: Number(it.quantity),
            unit: it.unit || "عدد",
            scrapPercentage: Number(it.scrapPercentage) || 0,
            note: it.note?.trim() || undefined,
          })),
      };

      if (editingBomId) {
        return await updateBom(editingBomId, payload);
      } else {
        return await createBom(payload);
      }
    },
    onSuccess: () => {
      toast({
        title: editingBomId ? "فرمول ساخت با موفقیت ویرایش شد" : "فرمول ساخت جدید با موفقیت ثبت شد",
        description: `فرمول ساخت «${bomName}» در سیستم ذخیره گردید.`,
      });
      setBomDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["manufacturing-boms"] });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ذخیره فرمول ساخت",
        description: err?.message || "مشکلی در ذخیره اطلاعات فرمول رخ داد.",
      });
    },
  });

  const deleteBomMutation = useMutation({
    mutationFn: (id: string) => deleteBom(id),
    onSuccess: () => {
      toast({
        title: "فرمول ساخت حذف شد",
        description: `فرمول «${deletingBom?.name}» با موفقیت از سیستم حذف گردید.`,
      });
      setDeletingBom(null);
      queryClient.invalidateQueries({ queryKey: ["manufacturing-boms"] });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در حذف فرمول ساخت",
        description: err?.message || "امکان حذف فرمول به دلیل وجود سوابق تولید وجود ندارد.",
      });
    },
  });

  const draftsQuery = useQuery({
    queryKey: ["wood-order-drafts"],
    queryFn: async () => {
      try {
        const fn = (woodApi as any).getWoodOrderDrafts;
        if (typeof fn !== "function") return [] as WoodOrderDraftSummary[];
        return (await fn()) as WoodOrderDraftSummary[];
      } catch {
        return [] as WoodOrderDraftSummary[];
      }
    },
    staleTime: 15_000,
    retry: false,
  });

  React.useEffect(() => {
    setLocalEmergencyDraft(readLocalEmergencyDraft("new", currentUser?.id));
  }, [currentUser?.id, newOrderOpen, draftsDialogOpen]);

  const restoredWizardSessionUserRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const userScope = currentUser?.id || "anon";
    if (restoredWizardSessionUserRef.current === userScope) return;
    restoredWizardSessionUserRef.current = userScope;

    const session = readActiveWizardSession("manufacturing", currentUser?.id);
    if (!session?.open || newOrderOpen) return;

    const localDraft = readLocalEmergencyDraft(session.scopeKey || "new", currentUser?.id);
    const localMatchesSession = Boolean(
      localDraft &&
        (session.draftId
          ? localDraft.payload?.activeDraftId === session.draftId
          : !localDraft.payload?.activeDraftId),
    );
    if (localMatchesSession && localDraft) {
      setResumeDraftId(null);
      setResumeLocalDraftPayload(localDraft.payload);
      setNewOrderOpen(true);
      return;
    }
    if (session.draftId) {
      setResumeLocalDraftPayload(null);
      setResumeDraftId(session.draftId);
      setNewOrderOpen(true);
      return;
    }
    setResumeDraftId(null);
    setResumeLocalDraftPayload(null);
    setNewOrderOpen(true);
  }, [currentUser?.id, newOrderOpen]);

  const serverDrafts = draftsQuery.data ?? [];
  const totalDraftsCount =
    serverDrafts.filter((d) => !d.isAutoSave).length +
    (serverDrafts.some((d) => d.isAutoSave) || Boolean(localEmergencyDraft) ? 1 : 0);

  const orders = ordersQuery.data ?? [];
  const boms = bomsQuery.data ?? [];
  const workstations = workstationsQuery.data ?? [];

  // محاسبات شاخص‌های بالای داشبورد تولید
  const activeOrdersCount = orders.filter((o) => o.status === "IN_PROGRESS").length;
  const plannedOrdersCount = orders.filter((o) => o.status === "PLANNED").length;
  const qcOrdersCount = orders.filter((o) => o.status === "QUALITY_CHECK").length;
  const completedCost = orders
    .filter((o) => o.status === "COMPLETED")
    .reduce((acc, o) => acc + (o.totalCost || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="برنامه‌ریزی و لیست مواد ساخت"
        description="لیست مواد اولیه، برنامه‌ریزی کارگاه، ایستگاه‌های کاری و کنترل کیفیت"
        icon={Factory}
      />

      {/* کارت‌های شاخص‌های کلیدی تولید */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-3 bg-card border shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>در حال ساخت</span>
            <Play className="h-3.5 w-3.5 text-amber-600" />
          </div>
          <div className="text-xl font-bold font-mono text-foreground mt-1">
            {toFa(activeOrdersCount)}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">سفارش در خطوط کارگاهی</div>
        </Card>

        <Card className="p-3 bg-card border shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>برنامه‌ریزی‌شده</span>
            <Clock className="h-3.5 w-3.5 text-blue-600" />
          </div>
          <div className="text-xl font-bold font-mono text-foreground mt-1">
            {toFa(plannedOrdersCount)}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">آماده تخصیص مواد اولیه</div>
        </Card>

        <Card className="p-3 bg-card border shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>کنترل کیفیت</span>
            <ShieldCheck className="h-3.5 w-3.5 text-purple-600" />
          </div>
          <div className="text-xl font-bold font-mono text-foreground mt-1">
            {toFa(qcOrdersCount)}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">در انتظار بازرسی نهایی</div>
        </Card>

        <Card className="p-3 bg-card border shadow-2xs">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>هزینه کل ساخت</span>
            <Scale className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="text-sm font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-1">
            {money(completedCost)}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">مجموع محصولات تکمیل‌شده</div>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} dir="rtl" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-2">
          <TabsList className="h-10 justify-start rounded-md border bg-muted/50 p-1">
            <TabsTrigger value="orders" className="text-[13px] gap-1.5">
              <Boxes className="h-3.5 w-3.5" />
              <span>سفارش‌های تولید ({toFa(orders.length)})</span>
            </TabsTrigger>
            <TabsTrigger value="boms" className="text-[13px] gap-1.5">
              <Layers className="h-3.5 w-3.5" />
              <span>لیست مواد اولیه ({toFa(boms.length)})</span>
            </TabsTrigger>
            <TabsTrigger value="workstations" className="text-[13px] gap-1.5">
              <Wrench className="h-3.5 w-3.5" />
              <span>ایستگاه‌های کاری ({toFa(workstations.length)})</span>
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2">
            {activeTab === "orders" && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 text-[13px] gap-1.5"
                  onClick={() => setDraftsDialogOpen(true)}
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#007aff]" />
                  <span>پیش‌نویس‌ها</span>
                  <span className="rounded bg-[#007aff]/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#005ecb]">
                    {toFa(totalDraftsCount)}
                  </span>
                </Button>
                <Button
                  size="sm"
                  className="h-9 text-[13px] gap-1.5 bg-primary text-primary-foreground"
                  onClick={() => {
                    setResumeDraftId(null);
                    setResumeLocalDraftPayload(null);
                    setNewOrderOpen(true);
                    writeActiveWizardSession(
                      "manufacturing",
                      {
                        open: true,
                        draftId: null,
                        scopeKey: "new",
                        updatedAt: new Date().toISOString(),
                      },
                      currentUser?.id,
                    );
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>سفارش تولید جدید</span>
                </Button>
              </div>
            )}
            {activeTab === "boms" && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 text-[13px] gap-1.5 border-blue-500/30 text-blue-700 hover:bg-blue-500/5 dark:text-blue-400"
                  onClick={() => setParametricBomOpen(true)}
                >
                  <Calculator className="h-3.5 w-3.5 text-blue-600" />
                  <span>محاسبه مواد کابینت</span>
                </Button>
                <Button
                  size="sm"
                  className="h-9 text-[13px] gap-1.5 bg-primary text-primary-foreground"
                  onClick={handleOpenNewBom}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>لیست مواد اولیه جدید</span>
                </Button>
              </div>
            )}
            {activeTab === "workstations" && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  disabled={syncMachineStationsMutation.isPending}
                  onClick={() => syncMachineStationsMutation.mutate()}
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", syncMachineStationsMutation.isPending && "animate-spin")} />
                  <span>همگام‌سازی ایستگاه‌های دستگاه‌ها</span>
                </Button>
                <Button
                  size="sm"
                  className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground"
                  onClick={() => {
                    setSelectedWorkstation(null);
                    setNewWorkstationOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>ایستگاه کاری جدید</span>
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* ───────────────────────── تب ۱: سفارشات تولید ───────────────────────── */}
        <TabsContent value="orders" className="mt-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card p-2.5 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">وضعیت:</span>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">همه وضعیت‌ها</SelectItem>
                  <SelectItem value="PLANNED">برنامه‌ریزی‌شده</SelectItem>
                  <SelectItem value="IN_PROGRESS">در حال ساخت (WIP)</SelectItem>
                  <SelectItem value="QUALITY_CHECK">کنترل کیفیت (QC)</SelectItem>
                  <SelectItem value="COMPLETED">تکمیل‌شده</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => ordersQuery.refetch()}
              title="به‌روزرسانی"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", ordersQuery.isFetching && "animate-spin")} />
            </Button>
          </div>

          {ordersQuery.isLoading ? (
            <LoadingState label="در حال دریافت سفارشات تولید..." />
          ) : ordersQuery.isError ? (
            <ErrorState onRetry={() => ordersQuery.refetch()} />
          ) : !orders.length ? (
            <EmptyState
              title="هیچ سفارش تولیدی یافت نشد"
              description="برای شروع فرآیند ساخت، سفارش تولید جدید ثبت کنید."
            />
          ) : (
            <div className="overflow-hidden rounded-md border bg-card shadow-2xs">
              <Table className="text-xs">
                <TableHeader className="bg-muted/60 text-2xs">
                  <TableRow>
                    <TableHead className="w-24 text-start">کد سفارش</TableHead>
                    <TableHead className="text-start">محصول خروجی</TableHead>
                    <TableHead className="text-start">لیست مواد اولیه</TableHead>
                    <TableHead className="w-24 text-center">تیراژ درخواستی</TableHead>
                    <TableHead className="w-24 text-center">ساخته‌شده</TableHead>
                    <TableHead className="w-28 text-center">وضعیت</TableHead>
                    <TableHead className="w-28 text-end">بهای واحد (تومان)</TableHead>
                    <TableHead className="w-32 text-end">بهای کل (تومان)</TableHead>
                    <TableHead className="w-24 text-center">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((o) => {
                    const st = STATUS_LABELS[o.status] || { label: o.status, color: "" };
                    const progress = o.targetQuantity > 0 ? (o.completedQuantity / o.targetQuantity) * 100 : 0;

                    return (
                      <TableRow key={o.id} className="hover:bg-muted/40">
                        <TableCell className="font-mono text-2xs font-semibold text-foreground">
                          {o.code}
                        </TableCell>
                        <TableCell className="font-medium">
                          {o.product?.name ?? "—"}
                          {o.product?.sku && (
                            <span className="block text-3xs text-muted-foreground font-mono">
                              SKU: {o.product.sku}
                            </span>
                          )}
                          <ProductSpecsBadges product={o.product as RichProductSummary} />
                        </TableCell>
                        <TableCell className="text-muted-foreground text-2xs">
                          {o.bom?.name ?? "—"}
                        </TableCell>
                        <TableCell className="text-center font-mono tabular-nums">
                          {toFa(o.targetQuantity)}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span className="font-mono tabular-nums text-2xs">
                              {toFa(o.completedQuantity)}
                            </span>
                            <div className="h-1.5 w-16 bg-muted rounded-full overflow-hidden">
                              <div
                                className="h-full bg-primary rounded-full transition-all"
                                style={{ width: `${Math.min(progress, 100)}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline" className={cn("text-3xs px-1.5 py-0", st.color)}>
                            {st.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-end tabular-nums font-mono text-muted-foreground">
                          {o.unitCost > 0 ? money(o.unitCost) : "—"}
                        </TableCell>
                        <TableCell className="text-end tabular-nums font-mono font-semibold text-foreground">
                          {o.totalCost > 0 ? money(o.totalCost) : "—"}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex items-center justify-center gap-1">
                            {o.status === "PLANNED" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-2xs gap-1 border-amber-500/40 text-amber-700 hover:bg-amber-500/10"
                                onClick={() => startOrderMutation.mutate(o.id)}
                                disabled={startOrderMutation.isPending}
                                title="شروع کار جزئی؛ کسری مواد گزارش می‌شود ولی مانع شروع نیست"
                              >
                                <Play className="h-3 w-3" />
                                <span>شروع کار</span>
                              </Button>
                            )}
                            {(o.status === "IN_PROGRESS" || o.status === "QUALITY_CHECK") && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-2xs gap-1 border-purple-500/40 text-purple-700 hover:bg-purple-500/10"
                                onClick={() => openQcModal(o)}
                              >
                                <ShieldCheck className="h-3 w-3" />
                                <span>{o.status === "QUALITY_CHECK" ? "بازرسی مجدد QC" : "کنترل QC"}</span>
                              </Button>
                            )}
                            {o.status === "QUALITY_CHECK" && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-2xs gap-1 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10"
                                onClick={() => {
                                  setSelectedOrder(o);
                                  setCompleteForm({
                                    completedQuantity: o.targetQuantity,
                                    scrapQuantity: 0,
                                    targetLocationId: "",
                                    laborCost: o.totalLaborCost ? String(o.totalLaborCost) : "",
                                    overheadCost: o.totalOverheadCost ? String(o.totalOverheadCost) : "",
                                  });
                                  setCompleteModalOpen(true);
                                }}
                                disabled={completeOrderMutation.isPending}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                <span>تکمیل و رسید</span>
                              </Button>
                            )}
                            {o.status === "COMPLETED" && (
                              <span className="text-3xs text-emerald-600 font-semibold">تکمیل</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* ───────────────────────── تب ۲: فرمول‌های ساخت (BOM) ───────────────────────── */}
        <TabsContent value="boms" className="mt-0 space-y-3">
          {bomsQuery.isLoading ? (
            <LoadingState label="در حال دریافت فرمول‌های ساخت..." />
          ) : !boms.length ? (
            <EmptyState
              title="هیچ لیست موادی ثبت نشده است"
              description="لیست مواد اولیه شامل ریز مواد مورد نیاز، درصد پرتی و مراحل ایستگاه‌های کاری است."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {boms.map((b) => (
                <Card key={b.id} className="p-4 border shadow-2xs space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-primary">
                          {b.code}
                        </span>
                        <Badge variant="outline" className="text-3xs px-1.5 py-0">
                          ورژن {toFa(b.version)}
                        </Badge>
                      </div>
                      <h4 className="text-sm font-bold text-foreground mt-1">{b.name}</h4>
                      <p className="text-2xs text-muted-foreground mt-0.5">
                        محصول نهایی: {b.product?.name} (مبنا: {toFa(b.quantity)} {b.unit})
                      </p>
                      <ProductSpecsBadges product={b.product as RichProductSummary} />
                    </div>

                    <Badge
                      variant="outline"
                      className={cn(
                        "text-3xs",
                        b.isActive
                          ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/5"
                          : "border-muted text-muted-foreground"
                      )}
                    >
                      {b.isActive ? "فعال" : "غیرفعال"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/30 p-2 text-2xs">
                    <div>
                      <span className="text-muted-foreground block text-3xs">تعداد اقلام مواد:</span>
                      <span className="font-semibold">{toFa(b._count?.items ?? 0)} قلم</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-3xs">برآورد دستمزد:</span>
                      <span className="font-semibold font-mono">{money(b.estimatedLaborCost)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-3xs">برآورد سربار:</span>
                      <span className="font-semibold font-mono">{money(b.estimatedOverheadCost)}</span>
                    </div>
                  </div>

                  {b.routingNote && (
                    <p className="text-3xs text-muted-foreground line-clamp-2">
                      شرح مسیر ساخت: {b.routingNote}
                    </p>
                  )}

                  <div className="pt-2 border-t flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-3xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      <span>ثبت: {faDate(b.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs px-2.5 gap-1 hover:border-primary/40 hover:text-primary"
                        onClick={() => handleOpenEditBom(b.id)}
                      >
                        <Pencil className="h-3 w-3" />
                        <span>ویرایش</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                        onClick={() => setDeletingBom({ id: b.id, name: b.name })}
                        title="حذف فرمول ساخت"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ───────────────────────── تب ۳: ایستگاه‌های کاری ───────────────────────── */}
        <TabsContent value="workstations" className="mt-0 space-y-3">
          {workstationsQuery.isLoading ? (
            <LoadingState label="در حال دریافت لیست ایستگاه‌های کاری..." />
          ) : !workstations.length ? (
            <EmptyState
              title="هیچ ایستگاه کاری تعریف نشده است"
              description="ایستگاه‌های کاری نظیر برش، نوار لبه، CNC و مونتاژ را ثبت کنید."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {workstations.map((ws) => (
                <Card key={ws.id} className="p-3 border shadow-2xs space-y-2 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5">
                        <StationChip code={ws.code} size="sm" />
                        {ws.isDedicatedMachineStation && (
                          <Badge variant="outline" className="text-[12px] px-2 py-0.5 border-sky-500/40 bg-sky-500/10 text-sky-700">
                            ایستگاه مستقل دستگاه
                          </Badge>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className="text-[12px] border-emerald-500/30 text-emerald-600 bg-emerald-500/5"
                      >
                        {ws.status === "ACTIVE" ? "در حال کار" : ws.status === "MAINTENANCE" ? "در سرویس/تعمیر" : "آماده به کار"}
                      </Badge>
                    </div>
                    <h4 className="text-[13px] font-bold text-foreground">{ws.name}</h4>
                    {Array.isArray((ws as any).machines) && (ws as any).machines.length > 0 && (
                      <div className="text-[12px] text-sky-700 dark:text-sky-400">
                        دستگاه متصل: {(ws as any).machines.map((m: any) => m.name || m.code).join("، ")}
                      </div>
                    )}
                    <div className="text-2xs text-muted-foreground space-y-0.5">
                      <div>نرخ ساعتی: {money(ws.hourlyRate)} تومان</div>
                      <div>ظرفیت روزانه: {toFa(Math.round(ws.capacityMinutesPerDay / 60))} ساعت</div>
                      {(ws as any)._count?.orderOperations !== undefined && (
                        <div>عملیات زمان‌بندی‌شده: {toFa((ws as any)._count.orderOperations)} مورد</div>
                      )}
                      {ws.location && <div>موقعیت: {ws.location}</div>}
                    </div>
                  </div>

                  <div className="pt-2 border-t mt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs w-full gap-1.5 hover:bg-primary/5 hover:text-primary hover:border-primary/40"
                      onClick={() => {
                        setSelectedWorkstation(ws);
                        setNewWorkstationOpen(true);
                      }}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>مدیریت و ویرایش ایستگاه</span>
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* مودال بازرسی کنترل کیفیت (QC) */}
      <Dialog open={qcModalOpen} onOpenChange={setQcModalOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">بازرسی کنترل کیفی محصول (QC)</DialogTitle>
            <DialogDescription className="text-xs">
              تأیید انطباق ابعاد، اتصالات و روکش پیش از تحویل به انبار محصول نهایی
            </DialogDescription>
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-3 py-2 text-xs">
              <div className="rounded bg-muted/40 p-2 space-y-1">
                <div>سفارش: <span className="font-mono font-semibold">{selectedOrder.code}</span></div>
                <div>محصول: <span className="font-semibold">{selectedOrder.product?.name}</span></div>
                <div>تعداد بازرسی: <span className="font-mono">{toFa(selectedOrder.targetQuantity)} دستگاه</span></div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">نام بازرس کنترل کیفیت</Label>
                <Input
                  value={qcInspectorName}
                  onChange={(e) => setQcInspectorName(e.target.value)}
                  disabled={currentUser?.role !== "ADMIN"}
                  placeholder="نام بازرس از حساب کاربری ثبت می‌شود"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-2 border-t pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={qcChecklist.dimensions}
                    onCheckedChange={(checked) =>
                      setQcChecklist((prev) => ({ ...prev, dimensions: checked === true }))
                    }
                  />
                  <span>انطباق ابعاد برش با نقشه فنی (دقت کمتر از ۰.۵ میلی‌متر)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={qcChecklist.edgeFinishing}
                    onCheckedChange={(checked) =>
                      setQcChecklist((prev) => ({ ...prev, edgeFinishing: checked === true }))
                    }
                  />
                  <span>کیفیت چسبندگی و یکنواختی نوار لبه ۲ میل بدون لب‌پریدگی</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={qcChecklist.drillingFit}
                    onCheckedChange={(checked) =>
                      setQcChecklist((prev) => ({ ...prev, drillingFit: checked === true }))
                    }
                  />
                  <span>دقت سوراخ‌کاری لولاها و ریل کشو در ایستگاه CNC</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={qcChecklist.packaging}
                    onCheckedChange={(checked) =>
                      setQcChecklist((prev) => ({ ...prev, packaging: checked === true }))
                    }
                  />
                  <span>سلامت فیزیکی روکش MDF و بسته‌بندی نهایی</span>
                </label>
              </div>

              <div className="space-y-1 border-t pt-2">
                <Label className="text-xs">
                  شرح ایرادات / ملاحظات{" "}
                  {!Object.values(qcChecklist).every(Boolean) && (
                    <span className="text-destructive">* (در صورت مردودی الزامی)</span>
                  )}
                </Label>
                <Textarea
                  value={qcDefects}
                  onChange={(e) => setQcDefects(e.target.value)}
                  placeholder="در صورت عدم تأیید هر مورد، شرح دقیق ایراد را وارد کنید..."
                  className="text-xs min-h-[70px]"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex gap-2 sm:justify-start">
            {(() => {
              const allPassed = Object.values(qcChecklist).every(Boolean);
              const missingDefects = !allPassed && !qcDefects.trim();
              return (
                <Button
                  className={cn(
                    "text-xs text-white",
                    allPassed
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-amber-600 hover:bg-amber-700",
                  )}
                  disabled={recordQcMutation.isPending || missingDefects}
                  onClick={() => {
                    if (!selectedOrder) return;
                    recordQcMutation.mutate({
                      id: selectedOrder.id,
                      dto: {
                        inspectorName:
                          currentUser?.role === "ADMIN"
                            ? qcInspectorName.trim() || undefined
                            : undefined,
                        passed: allPassed,
                        checklist: qcChecklist,
                        defects: qcDefects.trim() || undefined,
                      },
                    });
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 ml-1" />
                  {recordQcMutation.isPending
                    ? "در حال ثبت..."
                    : allPassed
                      ? "تأیید کیفی و مجوز رسید انبار"
                      : "ثبت عدم انطباق (مردود)"}
                </Button>
              );
            })()}
            <Button
              variant="outline"
              className="text-xs"
              disabled={recordQcMutation.isPending}
              onClick={() => setQcModalOpen(false)}
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال تکمیل سفارش تولید و رسید محصول نهایی به انبار (باگ ۳ و ۴) */}
      <Dialog open={completeModalOpen} onOpenChange={setCompleteModalOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">تکمیل سفارش تولید و صدور رسید انبار</DialogTitle>
            <DialogDescription className="text-xs">
              تعداد واقعی تولید سالم، ضایعات و قفسه/مکان مقصد انبار را مشخص کنید.
            </DialogDescription>
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-3 py-2 text-xs">
              <div className="rounded bg-muted/40 p-2 space-y-1">
                <div>سفارش: <span className="font-mono font-semibold">{selectedOrder.code}</span></div>
                <div>محصول: <span className="font-semibold">{selectedOrder.product?.name}</span></div>
                <div>تعداد برنامه‌ریزی‌شده: <span className="font-mono">{toFa(selectedOrder.targetQuantity)}</span></div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">تعداد تولید سالم *</Label>
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={completeForm.completedQuantity}
                    onChange={(e) =>
                      setCompleteForm((p) => ({
                        ...p,
                        completedQuantity: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">تعداد ضایعات</Label>
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={completeForm.scrapQuantity}
                    onChange={(e) =>
                      setCompleteForm((p) => ({
                        ...p,
                        scrapQuantity: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">
                  قفسه / مکان مقصد انبار {completeForm.completedQuantity > 0 && <span className="text-destructive">*</span>}
                </Label>
                <Select
                  value={completeForm.targetLocationId}
                  onValueChange={(val) =>
                    setCompleteForm((p) => ({ ...p, targetLocationId: val }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue
                      placeholder={
                        locationsQuery.isLoading
                          ? "در حال دریافت مکان‌ها..."
                          : "انتخاب قفسه یا مکان انبار محصول نهایی"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {(locationsQuery.data ?? [])
                      .filter((loc) => loc.isActive !== false)
                      .map((loc) => (
                        <SelectItem key={loc.id} value={loc.id} className="text-xs">
                          {loc.path || loc.name}
                          {loc.code ? ` (${loc.code})` : ""}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">هزینه دستمزد (اختیاری)</Label>
                  <Input
                    type="number"
                    min={0}
                    placeholder="برآورد BOM"
                    value={completeForm.laborCost}
                    onChange={(e) => {
                      const v = e.target.value;
                      setCompleteForm((p) => ({
                        ...p,
                        laborCost: v === "" ? "" : String(Math.max(0, Number(v) || 0)),
                      }));
                    }}
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">هزینه سربار (اختیاری)</Label>
                  <Input
                    type="number"
                    min={0}
                    placeholder="برآورد BOM"
                    value={completeForm.overheadCost}
                    onChange={(e) => {
                      const v = e.target.value;
                      setCompleteForm((p) => ({
                        ...p,
                        overheadCost: v === "" ? "" : String(Math.max(0, Number(v) || 0)),
                      }));
                    }}
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="flex gap-2 sm:justify-start">
            <Button
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={
                completeOrderMutation.isPending ||
                completeForm.completedQuantity + completeForm.scrapQuantity <= 0 ||
                (completeForm.completedQuantity > 0 && !completeForm.targetLocationId)
              }
              onClick={() => {
                if (!selectedOrder) return;
                completeOrderMutation.mutate({
                  id: selectedOrder.id,
                  dto: {
                    completedQuantity: completeForm.completedQuantity,
                    scrapQuantity: completeForm.scrapQuantity,
                    ...(completeForm.completedQuantity > 0
                      ? { targetLocationId: completeForm.targetLocationId }
                      : {}),
                    ...(completeForm.laborCost.trim() !== ""
                      ? { laborCost: Number(completeForm.laborCost) }
                      : {}),
                    ...(completeForm.overheadCost.trim() !== ""
                      ? { overheadCost: Number(completeForm.overheadCost) }
                      : {}),
                  },
                });
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5 ml-1" />
              {completeOrderMutation.isPending ? "در حال ثبت..." : "تأیید تکمیل و ثبت موجودی"}
            </Button>
            <Button
              variant="outline"
              className="text-xs"
              disabled={completeOrderMutation.isPending}
              onClick={() => setCompleteModalOpen(false)}
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال تعریف و ویرایش فرمول ساخت (BOM) */}
      <Dialog open={bomDialogOpen} onOpenChange={setBomDialogOpen}>
        <DialogContent onOpenAutoFocus={event => {
          if (requestedBomId === editingBomId && requestedBomId && addMaterialButton.current) {
            event.preventDefault();
            addMaterialButton.current.focus();
          }
        }} className="max-w-3xl max-h-[90vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              <span>{editingBomId ? "ویرایش لیست مواد اولیه" : "تعریف لیست مواد اولیه جدید"}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              مشخصات محصول خروجی، اقلام مواد اولیه، درصدهای ضایعات و برآورد هزینه‌های ساخت را وارد نمایید.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* اطلاعات پایه فرمول */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-2xs font-semibold">کد فرمول ساخت *</Label>
                <Input
                  className="h-8 text-xs font-mono"
                  placeholder="مثال: BOM-CAB-01"
                  value={bomCode}
                  onChange={(e) => setBomCode(e.target.value)}
                  dir="ltr"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-2xs font-semibold">نام فرمول ساخت *</Label>
                <Input
                  className="h-8 text-xs"
                  placeholder="مثال: فرمول ساخت کابینت زمینی ۹۰ سانت"
                  value={bomName}
                  onChange={(e) => setBomName(e.target.value)}
                />
              </div>
            </div>

            {/* محصول خروجی و تیراژ مبنا */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-2xs font-semibold">محصول خروجی (محصول نهایی ساخت) *</Label>
                <ProductSearchSelect
                  value={bomProductId}
                  initialProduct={bomProductObj}
                  onChange={(p) => {
                    setBomProductId(p?.id || "");
                    setBomProductObj(
                      p
                        ? {
                            id: p.id,
                            name: p.name,
                            sku: p.sku,
                            dimensions: p.dimensions ?? null,
                            material: p.material ?? null,
                            color: p.color ?? null,
                            thicknessMm: p.thicknessMm ?? null,
                          }
                        : null,
                    );
                    if (p?.unit && !bomUnit) {
                      setBomUnit(p.unit);
                    }
                  }}
                  placeholder="جستجو و انتخاب محصول خروجی..."
                />
                <ProductSpecsBadges product={bomProductObj} />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-[12px] font-semibold">تعداد ساخت مبنا</Label>
                  <Input
                    type="number"
                    min="0.01"
                    step="any"
                    className="h-8 text-xs font-mono text-center"
                    value={bomQuantity}
                    onChange={(e) => setBomQuantity(parseFloat(e.target.value) || 1)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-2xs font-semibold">واحد</Label>
                  <Input
                    className="h-8 text-xs text-center"
                    placeholder="عدد"
                    value={bomUnit}
                    onChange={(e) => setBomUnit(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* برآورد دستمزد، سربار و وضعیت */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg border bg-muted/20">
              <div className="space-y-1.5">
                <Label className="text-2xs font-semibold">برآورد دستمزد مستقیم (تومان)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1000"
                  className="h-8 text-xs font-mono"
                  value={bomLaborCost}
                  onChange={(e) => setBomLaborCost(parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-2xs font-semibold">برآورد سربار ساخت (تومان)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1000"
                  className="h-8 text-xs font-mono"
                  value={bomOverheadCost}
                  onChange={(e) => setBomOverheadCost(parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="flex flex-col justify-center items-start gap-1.5 pt-1">
                <Label className="text-2xs font-semibold">وضعیت فرمول</Label>
                <div className="flex items-center gap-2">
                  <Switch checked={bomIsActive} onCheckedChange={setBomIsActive} />
                  <span className="text-2xs font-medium">
                    {bomIsActive ? "فعال در خط تولید" : "غیرفعال"}
                  </span>
                </div>
              </div>
            </div>

            {/* شرح توالی و مسیر ساخت */}
            {!editingBomId && <fieldset className="space-y-2 rounded-lg border p-3">
              <legend>ترتیب ایستگاه‌های تولید</legend>
              <ol className="list-inside list-decimal">
                {routeIds.map((id) => <li key={id}>{workstations.find((station) => station.id === id)?.name}
                  <button type="button" className="mx-2 underline" onClick={() => setRouteIds(routeIds.filter((item) => item !== id))}>حذف از مسیر</button>
                </li>)}
              </ol>
              <select aria-label="افزودن ایستگاه به انتهای مسیر" value="" onChange={(event) => setRouteIds([...routeIds, event.target.value])}>
                <option value="">افزودن ایستگاه به انتهای مسیر</option>
                {workstations.filter((station) => station.isActive && !routeIds.includes(station.id)).map((station) => <option key={station.id} value={station.id}>{station.name}</option>)}
              </select>
            </fieldset>}
            <div className="space-y-1.5">
              <Label className="text-[12px] font-semibold">شرح مراحل و مسیر ساخت</Label>
              <Textarea
                className="text-[13px] resize-none h-16"
                placeholder="توضیحات مسیر ایستگاه‌ها، نکات ایمنی و استانداردهای برش و مونتاژ..."
                value={bomRoutingNote}
                onChange={(e) => setBomRoutingNote(e.target.value)}
              />
            </div>

            {/* اقلام مواد اولیه مصرفی */}
            <div className="space-y-2 border-t pt-3">
              <div className="flex items-center justify-between">
                <div>
                  <h5 className="text-[13px] font-bold text-foreground">اقلام مواد اولیه مصرفی</h5>
                  <p className="text-[12px] text-muted-foreground">
                    مواد اولیه، یراق‌آلات، ورق و قطعات موردنیاز به ازای تعداد ساخت مبنا
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1 border-primary/30 text-primary hover:bg-primary/5"
                  ref={addMaterialButton}
                  onClick={handleAddBomItem}
                >
                  <Plus className="h-3 w-3" />
                  <span>افزودن ماده اولیه</span>
                </Button>
              </div>

              {bomItems.length === 0 ? (
                <div className="text-center py-4 border border-dashed rounded-md bg-muted/10 text-3xs text-muted-foreground">
                  هنوز هیچ ماده اولیه‌ای به فرمول ساخت اضافه نشده است. برای ثبت دقیق بهای تمام‌شده و کسر خودکار از انبار، مواد را با دکمه بالا اضافه نمایید.
                </div>
              ) : (
                <div className="space-y-2">
                  {bomItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-md border bg-card grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-5">
                        <Label className="text-3xs block mb-1">ماده اولیه / قطعه #{toFa(idx + 1)}</Label>
                        <ProductSearchSelect
                          value={item.materialId}
                          initialProduct={item.materialObj}
                          onChange={(p) => {
                            handleUpdateBomItem(idx, {
                              materialId: p?.id || "",
                              materialObj: p
                                ? {
                                    id: p.id,
                                    name: p.name,
                                    sku: p.sku,
                                    dimensions: p.dimensions ?? null,
                                    material: p.material ?? null,
                                    color: p.color ?? null,
                                    thicknessMm: p.thicknessMm ?? null,
                                  }
                                : null,
                              unit: p?.unit || item.unit || "عدد",
                            });
                          }}
                          placeholder="انتخاب ماده اولیه..."
                        />
                        <ProductSpecsBadges product={item.materialObj} />
                      </div>

                      <div className="sm:col-span-2">
                        <Label className="text-3xs block mb-1">مقدار مصرف</Label>
                        <Input
                          type="number"
                          min="0.001"
                          step="any"
                          className="h-8 text-xs font-mono text-center"
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateBomItem(idx, { quantity: parseFloat(e.target.value) || 0 })
                          }
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <Label className="text-3xs block mb-1">واحد</Label>
                        <Input
                          className="h-8 text-xs text-center"
                          value={item.unit}
                          onChange={(e) => handleUpdateBomItem(idx, { unit: e.target.value })}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <Label className="text-3xs block mb-1">ضایعات (%)</Label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          className="h-8 text-xs font-mono text-center"
                          value={item.scrapPercentage}
                          onChange={(e) =>
                            handleUpdateBomItem(idx, {
                              scrapPercentage: parseFloat(e.target.value) || 0,
                            })
                          }
                        />
                      </div>

                      <div className="sm:col-span-1 flex items-end justify-center pt-4 sm:pt-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                          onClick={() => handleRemoveBomItem(idx)}
                          title="حذف این قلم"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="flex gap-2 sm:justify-start border-t pt-3">
            <Button
              className="text-xs bg-primary text-primary-foreground gap-1.5"
              disabled={saveBomMutation.isPending}
              onClick={() => saveBomMutation.mutate()}
            >
              {saveBomMutation.isPending ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>{editingBomId ? "ذخیره تغییرات فرمول" : "ثبت و نهایی‌سازی فرمول"}</span>
            </Button>
            <Button
              variant="outline"
              className="text-xs"
              onClick={() => setBomDialogOpen(false)}
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ تأیید حذف فرمول ساخت */}
      <ConfirmDialog
        open={Boolean(deletingBom)}
        onOpenChange={(v) => {
          if (!v) setDeletingBom(null);
        }}
        title="حذف لیست مواد اولیه"
        description={`آیا از حذف فرمول ساخت «${deletingBom?.name}» اطمینان دارید؟ تمام اقلام مواد اولیه و مراحل مرتبط با این فرمول پاک خواهند شد.`}
        confirmText="حذف نهایی"
        destructive
        loading={deleteBomMutation.isPending}
        onConfirm={() => {
          if (deletingBom) {
            deleteBomMutation.mutate(deletingBom.id);
          }
        }}
      />

      {/* دیالوگ فرمول ساخت پارامتریک و آنالیز یونیت‌های چوبی */}
      <ParametricBomDialog
        open={parametricBomOpen}
        onOpenChange={setParametricBomOpen}
        orders={[]}
      />

      {/* دیالوگ مدیریت و تعریف ایستگاه‌های کاری */}
      <WorkstationsManagementDialog
        open={newWorkstationOpen}
        onOpenChange={(open) => {
          setNewWorkstationOpen(open);
          if (!open) {
            setSelectedWorkstation(null);
            queryClient.invalidateQueries({ queryKey: ["manufacturing-workstations"] });
            workstationsQuery.refetch();
          }
        }}
        initialStation={selectedWorkstation}
      />

      {/* دیالوگ مدیریت پیش‌نویس‌ها */}
      <OrderDraftsDialog
        open={draftsDialogOpen}
        onOpenChange={setDraftsDialogOpen}
        mode="page"
        drafts={serverDrafts}
        localEmergencyDraft={localEmergencyDraft}
        isLoading={draftsQuery.isLoading}
        currentUserId={currentUser?.id}
        currentUserName={currentUser?.fullName || currentUser?.username}
        pendingDeleteId={pendingDeleteDraftId}
        pendingDuplicateId={pendingDuplicateDraftId}
        pendingMetaId={pendingMetaDraftId}
        isBulkDeleting={isBulkDeletingDrafts}
        undoState={
          undoDraftState
            ? {
                label: undoDraftState.label,
                onUndo: async () => {
                  const ids = undoDraftState.ids;
                  const restoreFn = (woodApi as any).restoreWoodOrderDraft;
                  const bulkRestoreFn = (woodApi as any).bulkRestoreWoodOrderDrafts;
                  if (ids.length === 1 && typeof restoreFn === "function") {
                    await restoreFn(ids[0]!);
                  } else if (ids.length > 0 && typeof bulkRestoreFn === "function") {
                    await bulkRestoreFn(ids);
                  }
                  setUndoDraftState(null);
                  await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
                  toast({ title: "پیش‌نویس‌ها بازگردانی شدند" });
                },
              }
            : null
        }
        onDismissUndo={() => setUndoDraftState(null)}
        onResumeServerDraft={(draft) => {
          setResumeLocalDraftPayload(null);
          setResumeDraftId(draft.id);
          setDraftsDialogOpen(false);
          setNewOrderOpen(true);
          writeActiveWizardSession(
            "manufacturing",
            {
              open: true,
              draftId: draft.isAutoSave ? null : draft.id,
              scopeKey: "new",
              updatedAt: new Date().toISOString(),
            },
            currentUser?.id,
          );
        }}
        onResumeLocalDraft={(localDraft) => {
          setResumeDraftId(null);
          setResumeLocalDraftPayload(localDraft.payload);
          setDraftsDialogOpen(false);
          setNewOrderOpen(true);
          const linkedId =
            typeof localDraft.payload?.activeDraftId === "string" &&
            localDraft.payload.activeDraftId.trim()
              ? localDraft.payload.activeDraftId.trim()
              : null;
          writeActiveWizardSession(
            "manufacturing",
            {
              open: true,
              draftId: linkedId,
              scopeKey: localDraft.scopeKey || "new",
              updatedAt: new Date().toISOString(),
            },
            currentUser?.id,
          );
        }}
        onDeleteServerDraft={async (draft) => {
          const fn = (woodApi as any).deleteWoodOrderDraft;
          if (typeof fn !== "function") return;
          setPendingDeleteDraftId(draft.id);
          try {
            await fn(draft.id);
            if (draft.isAutoSave) {
              clearLocalEmergencyDraft("new", currentUser?.id);
              setLocalEmergencyDraft(null);
            } else if (typeof (woodApi as any).restoreWoodOrderDraft === "function") {
              setUndoDraftState({ label: `پیش‌نویس «${draft.title}» حذف شد.`, ids: [draft.id] });
            }
            await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
            toast({ title: "پیش‌نویس حذف شد", description: `پیش‌نویس «${draft.title}» حذف شد.` });
          } catch (err: any) {
            toast({ variant: "destructive", title: "خطا", description: err?.message || "حذف پیش‌نویس ناموفق بود." });
          } finally {
            setPendingDeleteDraftId(null);
          }
        }}
        onUpdateDraftMeta={async (draft, patch) => {
          const fn = (woodApi as any).updateWoodOrderDraftMeta;
          if (typeof fn !== "function") return;
          setPendingMetaDraftId(draft.id);
          try {
            const updated = await fn(draft.id, {
              ...patch,
              ...(typeof draft.revision === "number" ? { expectedRevision: draft.revision } : {}),
            });
            await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
            toast({ title: "مشخصات پیش‌نویس ذخیره شد", description: updated.title });
          } catch (err: any) {
            toast({ variant: "destructive", title: "خطا", description: err?.message || "ویرایش انجام نشد." });
          } finally {
            setPendingMetaDraftId(null);
          }
        }}
        onDuplicateDraft={async (draft) => {
          const fn = (woodApi as any).duplicateWoodOrderDraft;
          if (typeof fn !== "function") return;
          setPendingDuplicateDraftId(draft.id);
          try {
            const copy = await fn(draft.id);
            await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
            toast({ title: "پیش‌نویس کپی شد", description: copy.title });
          } catch (err: any) {
            toast({ variant: "destructive", title: "خطا", description: err?.message || "کپی انجام نشد." });
          } finally {
            setPendingDuplicateDraftId(null);
          }
        }}
        onBulkDeleteDrafts={async (ids) => {
          const fn = (woodApi as any).bulkDeleteWoodOrderDrafts;
          if (typeof fn !== "function" || ids.length === 0) return;
          setIsBulkDeletingDrafts(true);
          try {
            const res = await fn(ids);
            if (res.deletedIds?.length > 0 && typeof (woodApi as any).bulkRestoreWoodOrderDrafts === "function") {
              setUndoDraftState({ label: `${toFa(res.deletedCount)} پیش‌نویس حذف شدند.`, ids: res.deletedIds });
            }
            await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
            toast({ title: `${toFa(res.deletedCount)} پیش‌نویس حذف شد.` });
          } catch (err: any) {
            toast({ variant: "destructive", title: "خطا", description: err?.message || "حذف گروهی انجام نشد." });
          } finally {
            setIsBulkDeletingDrafts(false);
          }
        }}
        onDeleteLocalDraft={(localDraft) => {
          try { window.localStorage.removeItem(localDraft.storageKey); } catch {}
          clearLocalEmergencyDraft("new", currentUser?.id);
          setLocalEmergencyDraft(null);
          toast({ title: "پیش‌نویس مرورگر حذف شد" });
        }}
      />

      {/* دیالوگ ویزارد ۵ مرحله‌ای ثبت سفارش ساخت و تولید */}
      {newOrderOpen && (
        <ModernOrderWizard
          open={newOrderOpen}
          initialDraftId={resumeDraftId}
          initialLocalDraftPayload={resumeLocalDraftPayload}
          onActiveDraftChange={({ id }) => {
            writeActiveWizardSession(
              "manufacturing",
              {
                open: true,
                draftId: id,
                scopeKey: "new",
                updatedAt: new Date().toISOString(),
              },
              currentUser?.id,
            );
          }}
          onClose={() => {
            clearActiveWizardSession("manufacturing", currentUser?.id);
            clearActiveWizardSession("manufacturing", "anon");
            setNewOrderOpen(false);
            setResumeDraftId(null);
            setResumeLocalDraftPayload(null);
            void draftsQuery.refetch();
          }}
          onSuccess={() => {
            clearActiveWizardSession("manufacturing", currentUser?.id);
            clearActiveWizardSession("manufacturing", "anon");
            ordersQuery.refetch();
            queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
          }}
        />
      )}
    </div>
  );
}
