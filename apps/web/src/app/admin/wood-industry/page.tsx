"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth-store";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Barcode,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Factory,
  FileSpreadsheet,
  Filter,
  Layers,
  LayoutGrid,
  MoreHorizontal,
  PackageCheck,
  Plus,
  Cpu,
  Printer,
  QrCode,
  RefreshCw,
  Ruler,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Library,
  Tag,
  Truck,
  Wrench,
  Building2,
  Boxes,
  CheckSquare,
  ShieldAlert,
  UserCheck,
  HardHat,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  PackagePlus,
  CheckCircle,
  FileCheck2,
  Banknote,
  Scale,
  Calculator,
  Download,
  Camera,
  PenTool,
  Flame,
  HelpCircle,
  AlertTriangle,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { FirstOrderWelcomeCard } from "@/components/wood/order-wizard-guide";

import {
  addCuttingItem,
  addWoodProfile,
  createInstallationOrder,
  updateInstallationStatus,
  getComprehensiveProductionMatrix,
  getCuttingList,
  getInstallationOrders,
  getProductionOrders,
  getPendingReleaseOrders,
  getWoodProfiles,
  createWoodProductionOrder,
  advanceOrderStage,
  checkOrderMaterialsFeasibility,
  reconcileWoodShortages,
  createHardwarePickTask,
  getInboundReceipts,
  createInboundReceipt,
  verifyInboundReceipt,
  getWarehouses,
  getAllProjectContracts,
  exportCutRiteCsv,
  closeWoodOrder,
  reopenWoodOrder,
  pauseWoodOrder,
  deleteOrCancelWoodOrder,
  getWoodWorkstations,
  updateOrderCustomRoute,
} from "@/lib/api";
import {
  WorkshopFloorMap,
  type Station,
  type WorkshopOrder,
  DEFAULT_STATIONS,
  toPersianStationName,
} from "@/components/wood/floor-map";
import { KardoAiStudioModal } from "@/components/wood/kardo-ai";
import type { KardoAiOrderAnalysis } from "@/lib/kardo-ai";
import { LinearOptimizerWorkspace } from "@/components/wood/test-blum/LinearOptimizerWorkspace";
import { FreeformNestingWorkspace } from "@/components/wood/test-blum/FreeformNestingWorkspace";
import { ProjectContractModal } from "./contract-dialog";
import { ProjectJourneyDetailDialog } from "../orders/tracking/_components/project-journey-detail-dialog";
import { SendToCustomerDialog } from "../orders/tracking/_components/send-to-customer-dialog";
import { ParametricBomDialog } from "./_components/parametric-bom-dialog";
import { ProjectPostersDialog } from "./_components/project-posters-dialog";
import { OffcutsTab } from "./_components/offcuts-tab";
import { OffcutConsumeDialog } from "./_components/offcut-consume-dialog";
import { PaintMixingTab } from "./_components/paint-mixing-tab";
import { VeneerRollsTab } from "./_components/veneer-rolls-tab";
import { WorkshopToolsTab } from "./_components/workshop-tools-tab";
import { JobCostingDialog } from "./_components/job-costing-dialog";
import { SheetReceiptsDialog } from "./_components/sheet-receipts-dialog";
import { PurchaseSheetDeliveryDialog } from "./_components/purchase-sheet-delivery-dialog";
import { ShopfloorMatrixTab } from "./_components/shopfloor-matrix-tab";
import { SimpleWorkflowBoard } from "./_components/simple-workflow-board";
import { WorkstationsManagementDialog } from "./_components/workstations-management-dialog";
import { PartBarcodeReprintDialog } from "@/components/wood/part-barcode-reprint-dialog";
import { DigitalSignatureDialog } from "@/components/wood/digital-signature-dialog";
import { SmartMaterialEstimatorDialog } from "@/components/wood/smart-material-estimator-dialog";
import { MobileBarcodeCameraDialog } from "@/components/wood/mobile-barcode-camera-dialog";
import { ModernOrderWizard } from "@/components/wood/modern-order-wizard";
import { DriverDispatchDialog } from "@/components/wood/driver-dispatch-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { faDate, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  CuttingListItemRow,
  InstallationOrderRow,
  ProductionMatrixRow,
  ProductionOrderRow,
  WoodOrderProfileRow,
  InboundReceiptRow,
  MaterialsFeasibilityResult,
} from "@/lib/types";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProductSearchSelect } from "@/components/product-search-select";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JalaliDateInput } from "@/components/jalali-date-input";

/** دیاگرام مینیاتوری بصری نوار PVC ۴ لبه قطعه کارگاهی */
function EdgeBandingMiniDiagram({
  l1,
  l2,
  w1,
  w2,
}: {
  l1?: string | null;
  l2?: string | null;
  w1?: string | null;
  w2?: string | null;
}) {
  const isL1 = l1 && l1 !== "بدون نوار";
  const isL2 = l2 && l2 !== "بدون نوار";
  const isW1 = w1 && w1 !== "بدون نوار";
  const isW2 = w2 && w2 !== "بدون نوار";

  return (
    <div
      className="relative size-7 rounded-sm bg-muted/60 flex items-center justify-center p-0.5 border border-dashed border-border transition-all hover:scale-110"
      title={`طول ۱: ${l1 || "بدون نوار"} | طول ۲: ${l2 || "بدون نوار"} | عرض ۱: ${w1 || "بدون نوار"} | عرض ۲: ${w2 || "بدون نوار"}`}
    >
      <span
        className={cn(
          "absolute top-0 inset-x-0 h-[2px] rounded-full transition-colors",
          isL1 ? "bg-amber-500 shadow-xs" : "bg-transparent",
        )}
      />
      <span
        className={cn(
          "absolute bottom-0 inset-x-0 h-[2px] rounded-full transition-colors",
          isL2 ? "bg-amber-500 shadow-xs" : "bg-transparent",
        )}
      />
      <span
        className={cn(
          "absolute right-0 inset-y-0 w-[2px] rounded-full transition-colors",
          isW1 ? "bg-blue-500 shadow-xs" : "bg-transparent",
        )}
      />
      <span
        className={cn(
          "absolute left-0 inset-y-0 w-[2px] rounded-full transition-colors",
          isW2 ? "bg-blue-500 shadow-xs" : "bg-transparent",
        )}
      />
      <span className="text-[8px] font-mono text-muted-foreground/60 select-none">MDF</span>
    </div>
  );
}

type WoodTab =
  | "workflow"
  | "matrix"
  | "cutting"
  | "installations"
  | "offcuts"
  | "inbound"
  | "profiles"
  | "contracts"
  | "tools"
  | "veneer"
  | "paint";

type WoodTabDef = {
  id: WoodTab;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  count?: number;
};

const TAB_LABELS: Record<WoodTab, string> = {
  workflow: "جریان زنده خط تولید",
  matrix: "ماتریس نظارت و حواله ورق",
  cutting: "لیست ابعاد برش",
  installations: "بارگیری و نصاب‌ها",
  offcuts: "انبار پرتی‌های مفید",
  inbound: "ورود و بازرسی بار انبار (GRN)",
  profiles: "لیبل پروفیل و شیشه",
  contracts: "قراردادها و تسویه مرحله‌ای",
  tools: "استهلاک ابزار و تیغه‌ها",
  veneer: "انبار و چیدمان روکش / ممبران",
  paint: "اتاق رنگ و ترکیب مواد",
};

const STAGE_CONFIG: Record<
  string,
  { label: string; badgeClass: string; step: number }
> = {
  CUTTING: { label: "برش و اره‌کاری", badgeClass: "bg-amber-500/15 text-amber-700 border-amber-500/30", step: 1 },
  EDGE_BANDING: { label: "لبه‌چسبان PVC", badgeClass: "bg-blue-500/15 text-blue-700 border-blue-500/30", step: 2 },
  CNC: { label: "ماشین‌کاری CNC", badgeClass: "bg-purple-500/15 text-purple-700 border-purple-500/30", step: 3 },
  ASSEMBLY: { label: "مونتاژ و یراق‌آلات", badgeClass: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30", step: 4 },
  PAINTING: { label: "رنگ و پوشش‌دهی", badgeClass: "bg-pink-500/15 text-pink-700 border-pink-500/30", step: 5 },
  READY_FOR_DELIVERY: { label: "انبار آمادهٔ تحویل", badgeClass: "bg-emerald-500/15 text-emerald-700", step: 7 },
  QC_PACKING: { label: "کنترل کیفی و بسته‌بندی", badgeClass: "bg-teal-500/15 text-teal-700 border-teal-500/30", step: 6 },
  INSTALLATION: { label: "تحویل به نصاب / پروژه", badgeClass: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30", step: 7 },
};

export default function WoodIndustryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = React.useState<WoodTab>("workflow");
  const searchParams = useSearchParams();
  const [dossierId, setDossierId] = React.useState<string | null>(null);
  const [shareOrder, setShareOrder] = React.useState<any>(null);
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [costingOrderId, setCostingOrderId] = React.useState<string | null>(null);
  const [sheetOrder, setSheetOrder] = React.useState<{ id: string; code: string } | null>(null);
  const [purchaseDeliveryOpen, setPurchaseDeliveryOpen] = React.useState(false);

  // دیالوگ ایستگاه‌های کاری و چاپ مجدد بارکد
  const [isWorkstationsOpen, setIsWorkstationsOpen] = React.useState(false);
  const [reprintPartItem, setReprintPartItem] = React.useState<CuttingListItemRow | null>(null);
  const [isQuickScanOpen, setIsQuickScanOpen] = React.useState(false);

  // دیالوگ قرارداد و تسویه مالی مرحله‌ای
  const [contractOrderId, setContractOrderId] = React.useState<string | null>(null);

  // دیالوگ‌های افزودن
  const currentUser = useAuthStore((s) => s.user);
  const [isGuideCardOpen, setIsGuideCardOpen] = React.useState<boolean>(false);
  const [hasEvaluatedGuide, setHasEvaluatedGuide] = React.useState(false);
  const [isAddCuttingOpen, setIsAddCuttingOpen] = React.useState(false);
  const [isAddProfileOpen, setIsAddProfileOpen] = React.useState(false);
  const [isLinear1DOpen, setIsLinear1DOpen] = React.useState(false);
  const [isFreeformCncOpen, setIsFreeformCncOpen] = React.useState(false);
  const [isAddInstallationOpen, setIsAddInstallationOpen] = React.useState(false);
  const [isAddOrderOpen, setIsAddOrderOpen] = React.useState(false);
  const [isAddInboundOpen, setIsAddInboundOpen] = React.useState(false);
  const [isParametricBomOpen, setIsParametricBomOpen] = React.useState(false);
  const [isSmartEstimatorOpen, setIsSmartEstimatorOpen] = React.useState(false);
  const [isPostersOpen, setIsPostersOpen] = React.useState(false);
  const [signatureOrder, setSignatureOrder] = React.useState<{ id: string; code: string; customerName?: string; projectTitle?: string } | null>(null);
  const [dispatchInstallation, setDispatchInstallation] = React.useState<InstallationOrderRow | null>(null);
  const [workspaceView, setWorkspaceView] = React.useState<"map" | "desk">("map");
  const [kardoAiOrderId, setKardoAiOrderId] = React.useState<string | null>(null);

  // دیالوگ استعلام متریال و ارتقای مرحله
  const [feasibilityOrderId, setFeasibilityOrderId] = React.useState<string | null>(null);
  const [advanceOrderId, setAdvanceOrderId] = React.useState<string | null>(null);
  const [advanceStage, setAdvanceStage] = React.useState<string>("");
  const [advanceOperator, setAdvanceOperator] = React.useState<string>("اپراتور کارگاه");
  const [advanceNotes, setAdvanceNotes] = React.useState<string>("");

  // دیالوگ‌های مدیریت چرخه حیات سفارش (استپ، بستن، حذف)
  const [isPauseModalOpen, setIsPauseModalOpen] = React.useState(false);
  const [pauseReasonText, setPauseReasonText] = React.useState("");
  const [isCloseModalOpen, setIsCloseModalOpen] = React.useState(false);
  const [closeNotesText, setCloseNotesText] = React.useState("");
  const [isDeleteModalOpen, setIsDeleteModalOpen] = React.useState(false);
  const [deleteType, setDeleteType] = React.useState<"cancel" | "hardDelete">("cancel");
  const [deleteReasonText, setDeleteReasonText] = React.useState("");

  // پیش‌نمایش لیبل بارکد کارگاهی
  const [selectedLabelItem, setSelectedLabelItem] = React.useState<CuttingListItemRow | null>(null);
  const [offcutAssignItem, setOffcutAssignItem] = React.useState<CuttingListItemRow | null>(null);

  // فرم سفارش جدید صنایع چوب
  const [newOrder, setNewOrder] = React.useState({
    customerType: "B2B" as "B2B" | "B2C",
    customerName: "",
    endClientName: "",
    customerPhone: "",
    projectTitle: "",
    assignedInstaller: "",
    installerPhone: "",
    productId: "",
    targetQuantity: 1,
    priority: 1,
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split("T")[0],
    notes: "",
  });

  // فرم ثبت بارنامه ورود بار
  const [newInbound, setNewInbound] = React.useState({
    supplierName: "",
    driverName: "",
    truckPlate: "",
    waybillNumber: "",
    warehouseId: "",
    notes: "",
  });

  // فرم قطعه برش
  const [newPart, setNewPart] = React.useState({
    partName: "",
    materialType: "MDF ۱۶ میل سفید صابونی",
    lengthMm: 720,
    widthMm: 560,
    thicknessMm: 16,
    quantity: 1,
    grainDirection: "LENGTHWISE",
    edgeL1: "2mm همرنگ",
    edgeL2: "2mm همرنگ",
    edgeW1: "1mm سفید",
    edgeW2: "بدون نوار",
    notes: "",
  });

  // فرم پروفیل و شیشه
  const [newProfile, setNewProfile] = React.useState({
    itemType: "GLASS",
    title: "",
    dimensions: "1800x450 mm",
    quantity: 1,
    unit: "جام",
    supplierName: "",
    notes: "",
  });

  // فرم اعزام و نصب
  const [newInstall, setNewInstall] = React.useState({
    customerName: "",
    contactPhone: "",
    projectAddress: "",
    driverName: "",
    installerLead: "",
    scheduledDate: new Date().toISOString().split("T")[0],
  });

  // کوئری‌ها
  const { data: productionOrders = [], isLoading: isOrdersLoading } = useQuery({
    queryKey: ["production-orders"],
    queryFn: () => getProductionOrders(),
  });

  // کارت راهنما فقط زمانی خودکار باز می‌شود که تعداد سفارش‌های کارگاه صفر باشد (در غیر این صورت مخفی است)
  React.useEffect(() => {
    if (!hasEvaluatedGuide && !isOrdersLoading && productionOrders !== undefined) {
      setHasEvaluatedGuide(true);
      if (productionOrders.length === 0) {
        try {
          const storageKey = `kardo:first-order-guide-dismissed:${currentUser?.id || currentUser?.username || "anonymous"}`;
          if (localStorage.getItem(storageKey) !== "true") {
            setIsGuideCardOpen(true);
          }
        } catch {
          setIsGuideCardOpen(true);
        }
      }
    }
  }, [hasEvaluatedGuide, isOrdersLoading, productionOrders, currentUser]);

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses", "active"],
    queryFn: () => getWarehouses(),
  });

  const { data: inboundReceipts = [], refetch: refetchInbound } = useQuery({
    queryKey: ["inbound-receipts"],
    queryFn: () => getInboundReceipts(),
  });

  const { data: allContracts = [], refetch: refetchContracts } = useQuery({
    queryKey: ["project-contracts"],
    queryFn: () => getAllProjectContracts(),
    refetchInterval: 5000,
  });

  const canAuthorizeRelease = currentUser?.role === "ADMIN" || currentUser?.role === "MANAGER";
  const pendingRelease = useQuery({
    queryKey: ["workshop-pending-orders"],
    queryFn: getPendingReleaseOrders,
    enabled: canAuthorizeRelease,
    refetchInterval: 10000,
  });
  const canRecordPurchase = useAuthStore(state => state.hasRole("ADMIN", "MANAGER"));
  const reconcile = useMutation({
    mutationFn: reconcileWoodShortages,
    onSuccess: () => { void feasibilityQ.refetch(); toast({title: "فهرست کسری سفارش با انبار تطبیق داده شد"}); },
    onError: () => toast({title: "تطبیق کسری ناموفق بود", variant: "destructive"}),
  });
  const feasibilityQ = useQuery({
    queryKey: ["order-feasibility", feasibilityOrderId],
    queryFn: () => (feasibilityOrderId ? checkOrderMaterialsFeasibility(feasibilityOrderId) : null),
    enabled: !!feasibilityOrderId,
  });

  // باز کردن خودکار میز کار سفارش جدید یا انتقال مستقیم به بخش‌های سفارش
  React.useEffect(() => {
    const orderId = searchParams?.get("order");
    const targetTab = searchParams?.get("tab");
    if (targetTab) {
      setActiveTab(targetTab as any);
    }
    if (orderId) {
      setSelectedOrderId(orderId);
      if (!targetTab) {
        setActiveTab("cutting");
      }
      if (searchParams?.get("contract") === "1" || searchParams?.get("action") === "contract") {
        setContractOrderId(orderId);
      }
      if (searchParams?.get("sheet") === "1" || searchParams?.get("action") === "sheet") {
        const found = productionOrders.find((o) => o.id === orderId);
        setSheetOrder({ id: orderId, code: found?.code || "سفارش منتخب" });
      }
    } else if (productionOrders.length > 0 && !selectedOrderId) {
      setSelectedOrderId(productionOrders[0].id);
    }
    if (searchParams?.get("tab") === "bom") setIsParametricBomOpen(true);
    if (searchParams?.get("newOrder") === "1" || searchParams?.get("newOrder") === "true") {
      setIsAddOrderOpen(true);
    }
  }, [productionOrders, selectedOrderId, searchParams]);

  React.useEffect(() => {
    if (warehouses.length > 0 && !newInbound.warehouseId) {
      setNewInbound((prev) => ({ ...prev, warehouseId: warehouses[0].id }));
    }
  }, [warehouses, newInbound.warehouseId]);

  const { data: cuttingItems = [], isLoading: isLoadingCutting, refetch: refetchCutting } = useQuery({
    queryKey: ["cutting-list", selectedOrderId],
    queryFn: () => (selectedOrderId ? getCuttingList(selectedOrderId) : Promise.resolve([])),
    enabled: !!selectedOrderId,
  });

  const { data: profiles = [], isLoading: isLoadingProfiles } = useQuery({
    queryKey: ["wood-profiles", selectedOrderId],
    queryFn: () => (selectedOrderId ? getWoodProfiles(selectedOrderId) : Promise.resolve([])),
    enabled: !!selectedOrderId,
  });

  const { data: matrix = [], isLoading: isLoadingMatrix, isError: matrixError, isFetching: isFetchingMatrix, refetch: refetchMatrix } = useQuery({
    queryKey: ["production-matrix"],
    queryFn: getComprehensiveProductionMatrix,
  });

  const { data: installations = [], isLoading: isLoadingInstallations, refetch: refetchInstallations } = useQuery({
    queryKey: ["wood-installations"],
    queryFn: getInstallationOrders,
  });

  // واکشی ایستگاه‌های کاری جهت نمایش و تعامل روی نقشه زنده کارگاه
  const { data: woodWorkstations = [], isFetching: isFetchingWorkstations, refetch: refetchWorkstations } = useQuery({
    queryKey: ["wood-workstations"],
    queryFn: () => getWoodWorkstations(),
  });

  // ناوبری تک­سطحی: تمام بخش­ها در یک نوار قابل پیمایش قرار می­گیرند
  const tabGroups = React.useMemo<Array<{ label: string; tabs: WoodTabDef[] }>>(
    () => [
      {
        label: "خط تولید",
        tabs: [
          { id: "workflow" as const, icon: Factory, count: matrix.length },
          { id: "matrix" as const, icon: Layers, count: productionOrders.length },
          { id: "cutting" as const, icon: Scissors, count: cuttingItems.length },
          { id: "installations" as const, icon: Truck, count: installations.length },
        ],
      },
      {
        label: "متریال و انبار",
        tabs: [
          { id: "offcuts" as const, icon: Sparkles },
          { id: "veneer" as const, icon: Layers },
          { id: "inbound" as const, icon: Boxes, count: inboundReceipts.length },
          { id: "profiles" as const, icon: Barcode, count: profiles.length },
        ],
      },
      {
        label: "عملیات و مالی",
        tabs: [
          { id: "contracts" as const, icon: FileCheck2, count: allContracts.length },
          { id: "tools" as const, icon: Wrench },
          { id: "paint" as const, icon: Flame },
        ],
      },
    ],
    [
      matrix.length,
      productionOrders.length,
      cuttingItems.length,
      installations.length,
      inboundReceipts.length,
      profiles.length,
      allContracts.length,
    ],
  );



  // ایستگاه‌های نقشه کارگاه با چینش دقیق
  const floorStations = React.useMemo<Station[]>(() => {
    if (!woodWorkstations || woodWorkstations.length === 0) {
      return DEFAULT_STATIONS;
    }
    const STATIONS_DEFAULT_COORDS: Record<string, { x: number; y: number; icon: string }> = {
      SAW: { x: 18, y: 18, icon: "scissors" },
      CNC: { x: 74, y: 15, icon: "settings" },
      DRILL: { x: 46, y: 22, icon: "drill" },
      MITER: { x: 30, y: 44, icon: "ruler" },
      SANDING: { x: 46, y: 44, icon: "layers" },
      EDGE: { x: 72, y: 67, icon: "boxes" },
      PAINT: { x: 56, y: 85, icon: "paintbrush" },
      VACUUM: { x: 80, y: 85, icon: "layers" },
      ASSM: { x: 26, y: 75, icon: "hammer" },
      QC_PACK: { x: 14, y: 75, icon: "clipboard-list" },
      LOAD: { x: 86, y: 50, icon: "truck" },
      cut: { x: 18, y: 18, icon: "scissors" },
      cnc1: { x: 74, y: 15, icon: "settings" },
      cnc2: { x: 74, y: 36, icon: "settings" },
      sand: { x: 46, y: 44, icon: "layers" },
      pvc: { x: 72, y: 67, icon: "boxes" },
      color: { x: 56, y: 85, icon: "paintbrush" },
    };

    return woodWorkstations.map((ws, idx) => {
      const codeUpper = ws.code.toUpperCase();
      const codeLower = ws.code.toLowerCase();
      const coord = STATIONS_DEFAULT_COORDS[codeUpper] || STATIONS_DEFAULT_COORDS[codeLower] || {
        x: 18 + ((idx * 24) % 68),
        y: 20 + Math.floor(idx / 3) * 25,
        icon: ws.icon || "wrench",
      };
      return {
        id: ws.code,
        name: toPersianStationName(ws.name, ws.code),
        icon: ws.icon || coord.icon || "wrench",
        x: coord.x,
        y: coord.y,
      };
    });
  }, [woodWorkstations]);

  // سفارشات نقشه کارگاه برگرفته از ماتریس جامع یا داده‌های پیش‌فرض
  const floorOrders = React.useMemo<WorkshopOrder[]>(() => {
    if (!matrix || matrix.length === 0) {
      return [];
    }
    return matrix.map((m, index) => {
      const isDelayed = Boolean(
        (m.status !== "COMPLETED" && m.status !== "CANCELLED" && m.dueDate && new Date(m.dueDate) < new Date()) ||
        (m as any).isDelayed
      );
      return {
        id: m.code || m.id,
        customer: m.customerName || m.customer?.fullName || `مشتری ${m.code}`,
        project: m.projectTitle || m.productName || "کابینت آشپزخانه",
        stationId: m.currentStage || "SAW",
        pieces: m.totalParts || m.targetQuantity || 1,
        isActive: index === 0,
        status: isDelayed ? "delayed" : "on_track",
        material: m.productName || "ام‌دی‌اف / هایگلاس",
        operator: "اپراتور کارگاه",
      };
    });
  }, [matrix]);



  // سفارش فعال روی نقشه: نقشه با کد سفارش کار می‌کند و صفحه با شناسه سفارش
  const floorActiveOrderId = React.useMemo<string | null>(() => {
    if (!selectedOrderId) return null;
    if (floorOrders.some((order) => order.id === selectedOrderId)) return selectedOrderId;
    const row = matrix?.find((item) => item.id === selectedOrderId || item.code === selectedOrderId);
    const code = row?.code || row?.id;
    return code && floorOrders.some((order) => order.id === code) ? code : null;
  }, [selectedOrderId, floorOrders, matrix]);

  const handleFloorActiveOrderChange = (orderCode: string) => {
    const row = matrix?.find((item) => (item.code || item.id) === orderCode);
    setSelectedOrderId(row?.id || orderCode);
  };

  // تازه‌سازی داده‌های نقشه زنده کارگاه (سفارش‌ها و ایستگاه‌ها)
  const handleRefreshFloor = () => {
    void refetchMatrix();
    void refetchWorkstations();
  };

  // ذخیره چیدمان جدید ایستگاه‌ها
  const handleSaveFloorLayout = (updatedStations: Station[]) => {
    console.log("Saved layout:", updatedStations);
    try {
      localStorage.setItem("kardo_workshop_floor_stations_layout_v1", JSON.stringify(updatedStations));
      toast({
        title: "چیدمان ایستگاه‌ها ذخیره شد",
        description: "مختصات جدید ایستگاه‌های کارگاه با موفقیت روی سیستم ثبت گردید.",
      });
    } catch (e) {
      console.error("Failed to save layout to localStorage:", e);
    }
  };

  // سفارش انتخاب‌شده برای استودیو Kardo AI
  const selectedKardoAiOrder = React.useMemo(() => {
    if (!kardoAiOrderId) return null;
    const fromMatrix = matrix.find((m) => m.id === kardoAiOrderId || m.code === kardoAiOrderId);
    if (fromMatrix) {
      return {
        id: fromMatrix.id,
        code: fromMatrix.code,
        customerName: fromMatrix.customerName || fromMatrix.customer?.fullName,
        projectTitle: fromMatrix.projectTitle,
        productName: fromMatrix.productName,
      };
    }
    const fromProd = productionOrders.find((p) => p.id === kardoAiOrderId || p.code === kardoAiOrderId);
    if (fromProd) {
      return {
        id: fromProd.id,
        code: fromProd.code,
        customerName: (fromProd as any).customer?.fullName || (fromProd as any).customerName || `سفارش ${fromProd.code}`,
        projectTitle: (fromProd as any).projectTitle || "پروژه کارگاهی",
        productName: (fromProd as any).product?.name || "کابینت ام‌دی‌اف",
      };
    }
    // داده نمونه برای نمایش در صورت کلیک روی سفارشات دمو نقشه
    return {
      id: kardoAiOrderId,
      code: kardoAiOrderId,
      customerName: "سفارش منتخب",
      projectTitle: "پروژه کارگاهی Kardo AI",
      productName: "کابینت تست آشپزخانه",
    };
  }, [kardoAiOrderId, matrix, productionOrders]);

  // قطعات برش مرتبط با سفارش Kardo AI
  const kardoAiCuttingItems = React.useMemo(() => {
    if (!kardoAiOrderId) return cuttingItems;
    const filtered = cuttingItems.filter(
      (it) => it.productionOrderId === kardoAiOrderId || (it as any).orderCode === kardoAiOrderId
    );
    return filtered.length > 0 ? filtered : cuttingItems;
  }, [kardoAiOrderId, cuttingItems]);

  // همگام‌سازی مسیر و ایستگاه‌ها با Kardo AI
  const handleSyncKardoAi = async (analysis: KardoAiOrderAnalysis) => {
    try {
      if (analysis.orderId && !analysis.orderId.startsWith("WOOD-1405-")) {
        await updateOrderCustomRoute(analysis.orderId, {
          customRoute: analysis.activeWorkstations,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });

      toast({
        title: "⚡ همگام‌سازی Kardo AI انجام شد",
        description: `مسیر تولید سفارش با ${analysis.activeWorkstations.length} ایستگاه کاری با موفقیت در خط تولید سینک شد.`,
      });
    } catch (e: any) {
      console.warn("Kardo AI sync fallback:", e?.message || e);
      toast({
        title: "همگام‌سازی نقشه کار Kardo AI",
        description: "اطلاعات چیدمان ورق و مسیرهای مهندسی روی سیستم به‌روزرسانی شد.",
      });
    }
  };

  async function handleExportCutRite(orderId: string) {
    if (!orderId) {
      toast({ variant: "destructive", title: "ابتدا یک سفارش را انتخاب کنید." });
      return;
    }
    try {
      const res = await exportCutRiteCsv(orderId);
      const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", res.filename || `CutRite_${orderId}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast({ title: "فایل Cut Rite دانلود شد", description: "فایل بهینه‌ساز برش دستگاه کات با موفقیت آماده شد." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "خطا در خروجی برش", description: err.message });
    }
  }

  // میوتیشن‌ها
  const createOrderMutation = useMutation({
    mutationFn: (body: any) => createWoodProductionOrder(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      setIsAddOrderOpen(false);
      toast({
        title: "سفارش با موفقیت ثبت شد",
        description: "سفارش صنایع چوب در سامانه ایجاد و به خط تولید کاردو متصل شد.",
      });
      setNewOrder({
        customerType: "B2B",
        customerName: "",
        endClientName: "",
        customerPhone: "",
        projectTitle: "",
        assignedInstaller: "",
        installerPhone: "",
        productId: "",
        targetQuantity: 1,
        priority: 1,
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split("T")[0],
        notes: "",
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت سفارش", description: err?.message, variant: "destructive" });
    },
  });

  const advanceStageMutation = useMutation({
    mutationFn: (body: { orderId: string; stage: string; operatorName: string; notes?: string }) =>
      advanceOrderStage(body.orderId, { stage: body.stage, operatorName: body.operatorName, notes: body.notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      setAdvanceOrderId(null);
      toast({ title: "مرحله کارگاه ارتقا یافت", description: "پیشرفت مرحله سفارش ثبت و به ایستگاه بعد منتقل شد." });
    },
    onError: (err: any) => {
      toast({ title: "خطا در تغییر مرحله", description: err?.message, variant: "destructive" });
    },
  });

  const createInboundMutation = useMutation({
    mutationFn: (body: any) => createInboundReceipt(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-receipts"] });
      setIsAddInboundOpen(false);
      toast({ title: "رسید ورود بار ثبت شد", description: "بارنامه با موفقیت در گیت ورودی انبار ثبت شد." });
      setNewInbound({
        supplierName: "",
        driverName: "",
        truckPlate: "",
        waybillNumber: "",
        warehouseId: warehouses[0]?.id || "",
        notes: "",
      });
    },
  });

  const verifyInboundMutation = useMutation({
    mutationFn: (body: { id: string; status: "VERIFIED" | "REJECTED"; verifiedBy: string }) =>
      verifyInboundReceipt(body.id, { status: body.status, verifiedBy: body.verifiedBy }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-receipts"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      toast({ title: "تأییدیه بارنامه ثبت شد", description: "اقلام محموله ورودی تایید و در انبار ثبت گردید." });
    },
  });

  // میوتیشن افزودن قطعه برش
  const addCuttingMutation = useMutation({
    mutationFn: (body: any) => addCuttingItem(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cutting-list", selectedOrderId] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      setIsAddCuttingOpen(false);
      setNewPart({
        partName: "",
        materialType: "MDF ۱۶ میل سفید صابونی",
        lengthMm: 720,
        widthMm: 560,
        thicknessMm: 16,
        quantity: 1,
        grainDirection: "LENGTHWISE",
        edgeL1: "2mm همرنگ",
        edgeL2: "2mm همرنگ",
        edgeW1: "1mm سفید",
        edgeW2: "بدون نوار",
        notes: "",
      });
    },
  });

  // میوتیشن افزودن پروفیل و شیشه
  const addProfileMutation = useMutation({
    mutationFn: (body: any) => addWoodProfile(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-profiles", selectedOrderId] });
      setIsAddProfileOpen(false);
      setNewProfile({
        itemType: "GLASS",
        title: "",
        dimensions: "1800x450 mm",
        quantity: 1,
        unit: "جام",
        supplierName: "",
        notes: "",
      });
    },
  });

  // میوتیشن ثبت نصب
  const loadForDriver = useMutation({
    mutationFn: (id: string) => updateInstallationStatus(id, { status: "LOADED" }),
    onSuccess: () => queryClient.invalidateQueries({queryKey: ["wood-installations"]}),
    onError: (error: Error) => toast({title: "ثبت تحویل ناموفق بود", description: error.message, variant: "destructive"}),
  });
  const addInstallationMutation = useMutation({
    mutationFn: (body: any) => createInstallationOrder(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-installations"] });
      queryClient.invalidateQueries({ queryKey: ["installations"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      setIsAddInstallationOpen(false);
    },
  });

  // میوتیشن‌های مدیریت چرخه حیات سفارش (استپ، بستن، حذف)
  const pauseMutation = useMutation({
    mutationFn: ({ orderId, isPaused, reason }: { orderId: string; isPaused: boolean; reason?: string }) =>
      pauseWoodOrder(orderId, { isPaused, reason }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      setIsPauseModalOpen(false);
      toast({
        title: vars.isPaused ? "سفارش متوقف شد" : "سفارش مجدداً فعال شد",
        description: vars.isPaused
          ? "وضعیت سفارش به متوقف (PAUSED) تغییر کرد و از جریان فعال خارج شد."
          : "فرآیند ساخت سفارش در خط تولید کارگاه از سر گرفته شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در تغییر وضعیت توقف سفارش",
        description: err?.message || "امکان توقف سفارش وجود ندارد.",
      });
    },
  });

  const closeMutation = useMutation({
    mutationFn: ({ orderId, notes }: { orderId: string; notes?: string }) =>
      closeWoodOrder(orderId, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      setIsCloseModalOpen(false);
      toast({
        title: "سفارش با موفقیت بسته شد",
        description: "سفارش به عنوان تکمیل‌شده (COMPLETED) ثبت و رسید نهایی تایید گردید.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در بستن سفارش",
        description: err?.message || "امکان بستن سفارش وجود ندارد.",
      });
    },
  });

  const reopenMutation = useMutation({
    mutationFn: (orderId: string) => reopenWoodOrder(orderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      toast({
        title: "سفارش مجدداً بازگشایی شد",
        description: "سفارش به وضعیت در حال ساخت (IN_PROGRESS) بازگردانده شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در بازگشایی سفارش",
        description: err?.message || "امکان بازگشایی سفارش وجود ندارد.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ orderId, hardDelete, reason }: { orderId: string; hardDelete: boolean; reason?: string }) =>
      deleteOrCancelWoodOrder(orderId, { hardDelete, reason }),
    onSuccess: (data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      setIsDeleteModalOpen(false);

      if (vars.hardDelete) {
        const remaining = productionOrders.filter((o) => o.id !== vars.orderId);
        if (remaining.length > 0) {
          setSelectedOrderId(remaining[0].id);
        } else {
          setSelectedOrderId("");
        }
      }

      toast({
        title: vars.hardDelete ? "سفارش به طور کامل حذف شد" : "سفارش ابطال گردید",
        description: data?.message || "عملیات با موفقیت انجام شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در حذف/ابطال سفارش",
        description: err?.message || "امکان انجام این عملیات وجود ندارد.",
      });
    },
  });

  const handleResumeOrder = (orderId: string) => {
    pauseMutation.mutate({ orderId, isPaused: false });
  };

  const handleReopenOrder = (orderId: string) => {
    reopenMutation.mutate(orderId);
  };

  const selectedOrder = productionOrders.find((o) => o.id === selectedOrderId);
  const packingStation = cuttingItems.length ? selectedOrder?.customRoute?.at(-1) : undefined;


  // محاسبات شاخص‌های خلاصه
  const totalCuttingCount = cuttingItems.length;
  const completedCuttingCount = cuttingItems.filter((i) => i.isCut).length;
  const totalEdgeCount = cuttingItems.filter((i) => i.isEdged).length;
  const totalCncCount = cuttingItems.filter((i) => i.isCncDone).length;
  const delayedOrdersCount = matrix.filter((m) => {
    if (m.status === "COMPLETED" || m.status === "CANCELLED") return false;
    return m.dueDate ? new Date(m.dueDate) < new Date() : false;
  }).length + productionOrders.filter((o) => o.isPaused).length;

  // فیلتر جستجوی زنده قطعات برش
  const filteredCuttingItems = cuttingItems.filter((it) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      it.partName.toLowerCase().includes(q) ||
      it.barcode.toLowerCase().includes(q) ||
      it.materialType.toLowerCase().includes(q) ||
      (it.notes && it.notes.toLowerCase().includes(q))
    );
  });

  return (
    <div className="flex flex-col gap-5 p-5 sm:p-6 transition-all">
      <PageHeader
        title={
          <div className="flex items-center gap-2.5">
            <span className="font-bold tracking-tight">کارگاه چوب</span>
            <button
              type="button"
              onClick={() => setIsGuideCardOpen((prev) => !prev)}
              className="inline-flex items-center justify-center size-6 rounded-full border border-black/[0.08] dark:border-white/[0.12] text-[#6e6e73] hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              title="راهنمای شروع سریع کارگاه"
              aria-label="راهنمای شروع سریع کارگاه"
            >
              <HelpCircle className="size-3.5 text-[#007aff]" />
            </button>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canAuthorizeRelease && (
              <Button type="button" variant="outline" onClick={() => {
                setWorkspaceView("desk");
                setActiveTab("workflow");
              }}>
                {pendingRelease.isError ? "خطا در دریافت صف مجوز تولید" : pendingRelease.data
                  ? `${toFa(pendingRelease.data.length)} سفارش منتظر مجوز شروع تولید`
                  : "در حال دریافت صف مجوز تولید…"}
              </Button>
            )}
            {/* سوئیچ تغییر نما: نقشه کارگاه / میز کار */}
            <div
              role="group"
              aria-label="انتخاب نمای کارگاه"
              className="flex items-center rounded-[10px] border border-black/[0.08] dark:border-white/[0.12] bg-black/[0.03] dark:bg-white/[0.05] p-0.5"
            >
              <button
                type="button"
                aria-pressed={workspaceView === "map"}
                onClick={() => {
                  setWorkspaceView("map");
                  setActiveTab("workflow");
                }}
                className={cn(
                  "h-8 rounded-[8px] px-3 text-xs font-semibold transition-colors",
                  workspaceView === "map"
                    ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#2c2c2e] dark:text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#8e8e93] dark:hover:text-white"
                )}
              >
                نقشه کارگاه
              </button>
              <button
                type="button"
                aria-pressed={workspaceView === "desk"}
                onClick={() => {
                  setWorkspaceView("desk");
                  setActiveTab("workflow");
                }}
                className={cn(
                  "h-8 rounded-[8px] px-3 text-xs font-semibold transition-colors",
                  workspaceView === "desk"
                    ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#2c2c2e] dark:text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#8e8e93] dark:hover:text-white"
                )}
              >
                میز کار
              </button>
            </div>

            {/* گزینه‌های عملیاتی در یک منوی بازشو */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="گزینه‌های بیشتر"
                  className="gap-1.5 text-xs h-9 rounded-[10px] border-black/[0.08] dark:border-white/[0.12] bg-white/70 dark:bg-card/70 backdrop-blur-md hover:bg-black/[0.04] dark:hover:bg-white/[0.06] font-medium text-[#1d1d1f] dark:text-foreground shadow-xs"
                >
                  <MoreHorizontal className="size-4" />
                  <span>گزینه‌های بیشتر</span>
                  <ChevronDown className="size-3 text-[#8e8e93]" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 text-xs p-1 rounded-[14px] shadow-[0_8px_24px_rgba(0,0,0,0.12)] border-black/[0.08] dark:border-white/[0.12]">
                <DropdownMenuItem
                  onClick={() => {
                    refetchMatrix();
                    refetchInstallations();
                    refetchInbound();
                    refetchCutting();
                    refetchContracts();
                  }}
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <RefreshCw className="size-3.5 text-[#6e6e73]" />
                  <span>به‌روزرسانی</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={() => setKardoAiOrderId(matrix[0]?.id || productionOrders[0]?.id || "WOOD-1405-9907")}
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <Cpu className="size-3.5 text-[#6e6e73]" />
                  <span>Kardo AI (نقشه و برش)</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  asChild
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <Link href="/admin/wood-industry/station">
                    <Scissors className="size-3.5 text-[#6e6e73]" />
                    <span>ورود به تبلت کارگاه و برشکار</span>
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="bg-black/[0.06] dark:bg-white/[0.08]" />

                <DropdownMenuLabel className="px-2 py-1 text-[10px] font-semibold text-[#8e8e93]">
                  ابزارهای مهندسی ساخت
                </DropdownMenuLabel>
                <DropdownMenuItem asChild className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]">
                  <Link href="/admin/design-library">
                    <Library className="size-3.5 text-[#6e6e73]" />
                    <span>کتابخانهٔ طراحی و ساخت</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsSmartEstimatorOpen(true)}
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <Sparkles className="size-3.5 text-[#6e6e73]" />
                  <span>تخمین‌گر هوشمند متریال و پرتی</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsParametricBomOpen(true)}
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <Calculator className="size-3.5 text-[#6e6e73]" />
                  <span>ماشین‌حساب BOM پارامتریک</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsPostersOpen(true)}
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <Camera className="size-3.5 text-[#6e6e73]" />
                  <span>پوستر و گالری تصاویر پروژه‌ها</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsWorkstationsOpen(true)}
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <Compass className="size-3.5 text-[#6e6e73]" />
                  <span>مدیریت ایستگاه‌ها و روتینگ خط</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsQuickScanOpen(true)}
                  className="gap-2 p-2 cursor-pointer font-medium rounded-[8px]"
                >
                  <Barcode className="size-3.5 text-[#6e6e73]" />
                  <span>اسکنر بارکد قطعات با دوربین</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* دکمه اصلی ثبت سفارش */}
            <Button
              size="sm"
              onClick={() => setIsAddOrderOpen(true)}
              aria-label="ثبت سفارش ساخت جدید"
              className="gap-2 h-10 px-4 rounded-[10px] shadow-sm bg-[#007aff] hover:bg-[#0066d6] text-white text-sm font-bold tracking-tight transition-colors"
            >
              <Plus className="size-4 stroke-[2.5]" />
              <span className="hidden sm:inline">ثبت سفارش ساخت جدید</span>
              <span className="sm:hidden">سفارش جدید</span>
            </Button>
          </div>
        }
      />

      {/* راهنمای شروع سریع */}
      <FirstOrderWelcomeCard
        userId={currentUser?.id || currentUser?.username || "anonymous"}
        isOpen={isGuideCardOpen}
        onClose={() => setIsGuideCardOpen(false)}
        onStartOrder={() => setIsAddOrderOpen(true)}
      />



      {/* انتخاب‌گر جمع‌وجور بخش‌های کارگاه */}
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`انتخاب بخش کارگاه — بخش فعال: ${TAB_LABELS[activeTab]}`}
              className="group flex h-10 w-full max-w-md items-center justify-between gap-3 rounded-[12px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1c1c1e] px-3 text-xs shadow-xs transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.04] cursor-pointer"
            >
              <span className="flex min-w-0 items-center gap-2">
                {(() => {
                  const ActiveIcon =
                    tabGroups.flatMap((group) => group.tabs).find((tab) => tab.id === activeTab)?.icon || Factory;
                  return <ActiveIcon className="size-4 shrink-0 text-[#007aff]" />;
                })()}
                <span className="shrink-0 font-medium text-[#6e6e73] dark:text-[#8e8e93]">بخش فعال:</span>
                <span className="truncate font-bold text-[#1d1d1f] dark:text-white">{TAB_LABELS[activeTab]}</span>
              </span>
              <ChevronDown className="size-3.5 shrink-0 text-[#8e8e93] transition-transform group-data-[state=open]:rotate-180" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-72 p-1 text-xs rounded-[14px] shadow-[0_8px_24px_rgba(0,0,0,0.12)] border-black/[0.08] dark:border-white/[0.12]"
          >
            {tabGroups.map((group) => (
              <React.Fragment key={group.label}>
                <DropdownMenuLabel className="px-2 py-1 text-[10px] font-semibold text-[#8e8e93]">
                  {group.label}
                </DropdownMenuLabel>
                {group.tabs.map(({ id, icon: Icon, count }) => (
                  <DropdownMenuItem
                    key={id}
                    onSelect={() => setActiveTab(id)}
                    className={cn(
                      "cursor-pointer gap-2 rounded-[8px] p-2",
                      activeTab === id
                        ? "bg-[#007aff]/10 font-bold text-[#007aff]"
                        : "font-medium text-[#1d1d1f] dark:text-foreground"
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span className="flex-1">{TAB_LABELS[id]}</span>
                    {count !== undefined && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-bold font-mono tabular-nums",
                          activeTab === id
                            ? "bg-[#007aff]/15 text-[#007aff]"
                            : "bg-black/[0.05] text-[#6e6e73] dark:bg-white/[0.08] dark:text-[#8e8e93]"
                        )}
                      >
                        {toFa(count)}
                      </span>
                    )}
                  </DropdownMenuItem>
                ))}
              </React.Fragment>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* پانل محتوای تب جاری — یک پانل در دسترس برای تب انتخاب‌شده */}
      <div
        id="wood-industry-panel"
        role="tabpanel"
        aria-labelledby={`wood-tab-${activeTab}`}
        tabIndex={0}
        className="rounded-[18px] outline-none focus-visible:ring-2 focus-visible:ring-[#007aff] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {/* محتوای تب ۱: لیست ابعاد و قطعات برش MDF */}
        {activeTab === "cutting" && (
        <Card className="p-0 overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex flex-wrap items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] p-3 gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Scissors className="size-4 text-[#c93400]" />
                <span className="text-xs font-bold text-[#1d1d1f] dark:text-white">لیست قطعات برگه برش MDF</span>
              </div>

              {/* انتخاب سفارش برای برگه برش */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-[#6e6e73] dark:text-[#8e8e93]">سفارش:</span>
                <select
                  aria-label="انتخاب سفارش ساخت"
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="h-8.5 rounded-[10px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#2c2c2e] px-2.5 text-xs font-semibold text-[#1d1d1f] dark:text-white focus:outline-none focus:ring-1 focus:ring-[#007aff] shadow-2xs max-w-[240px]"
                >
                  {productionOrders.map((ord) => (
                    <option key={ord.id} value={ord.id}>
                      {ord.code} — {ord.customerName ? `${ord.customerName} (${ord.product?.name || "سفارش"})` : (ord.product?.name || "سفارش کارگاهی")}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93] font-semibold">
                {toFa(filteredCuttingItems.length)} ردیف
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="size-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8e8e93]" />
                <Input
                  aria-label="جستجوی قطعه با نام یا بارکد"
                  placeholder="جستجوی قطعه یا بارکد..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8.5 w-44 pe-8 text-xs bg-white dark:bg-[#2c2c2e] rounded-[10px] border-black/[0.08] dark:border-white/[0.12]"
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsFreeformCncOpen(true)}
                className="gap-1.5 text-xs h-8.5 rounded-[10px] text-purple-600 border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/15 font-semibold"
              >
                <Sparkles className="size-3.5" />
                نستینگ CNC / DXF
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExportCutRite(selectedOrderId)}
                className="gap-1.5 text-xs h-8.5 rounded-[10px] text-[#248a3d] dark:text-[#30d158] border-emerald-500/25 bg-emerald-500/10 hover:bg-emerald-500/15 font-semibold"
              >
                <Download className="size-3.5" />
                خروجی Cut Rite
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5 text-xs h-8.5 rounded-[10px] border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#2c2c2e] hover:bg-black/[0.04] text-[#1d1d1f] dark:text-foreground font-semibold"
              >
                <Printer className="size-3.5" />
                چاپ برگه برش
              </Button>
              <Button
                size="sm"
                onClick={() => setIsAddCuttingOpen(true)}
                className="gap-1.5 text-xs h-8.5 px-3 rounded-[10px] shadow-xs bg-[#007aff] hover:bg-[#0066d6] text-white font-semibold"
              >
                <Plus className="size-3.5 stroke-[2.5]" />
                ثبت قطعه برش جدید
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-black/[0.02] dark:bg-white/[0.02] text-[#6e6e73] dark:text-[#8e8e93] text-[11.5px] font-semibold border-b border-black/[0.06] dark:border-white/[0.06] select-none tracking-tight">
                <tr>
                  <th className="py-2.5 px-3">بارکد</th>
                  <th className="py-2.5 px-3">پیش‌نمایش نوار</th>
                  <th className="py-2.5 px-3">نام قطعه یونیت</th>
                  <th className="py-2.5 px-3">مغز و روکش ورق</th>
                  <th className="py-2.5 px-3 text-center">ابعاد برش (L × W)</th>
                  <th className="py-2.5 px-3 text-center">ضخامت</th>
                  <th className="py-2.5 px-3 text-center">تعداد</th>
                  <th className="py-2.5 px-3 text-center">جهت رگه</th>
                  <th className="py-2.5 px-3 text-center">نوار طول‌ها (L1 / L2)</th>
                  <th className="py-2.5 px-3 text-center">نوار عرض‌ها (W1 / W2)</th>
                  <th className="py-2.5 px-3 text-center">ایستگاه‌های خط</th>
                  <th className="py-2.5 px-3">دستور کارگاه</th>
                  <th className="py-2.5 px-2 text-center">لیبل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.04] font-medium">
                {filteredCuttingItems.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-12 text-center text-[#6e6e73] dark:text-[#8e8e93]">
                      موردی یافت نشد. برای ثبت قطعه جدید روی «ثبت قطعه برش جدید» کلیک کنید.
                    </td>
                  </tr>
                ) : (
                  filteredCuttingItems.map((item) => (
                    <tr key={item.id} className="hover:bg-black/[0.015] dark:hover:bg-white/[0.02] transition-colors">
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => setSelectedLabelItem(item)}
                          className="font-mono tabular-nums text-[11px] font-bold text-[#007aff] bg-[#007aff]/10 hover:bg-[#007aff]/20 px-2 py-0.5 rounded-[6px] transition-colors"
                          title="مشاهده و چاپ لیبل بارکد کارگاهی"
                        >
                          {item.barcode}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <EdgeBandingMiniDiagram
                          l1={item.edgeL1}
                          l2={item.edgeL2}
                          w1={item.edgeW1}
                          w2={item.edgeW2}
                        />
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#1d1d1f] dark:text-white">{item.partName}</td>
                      <td className="py-2.5 px-3 text-[#6e6e73] dark:text-[#8e8e93]">{item.materialType}</td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-[#1d1d1f] dark:text-white">
                        {toFa(item.lengthMm)} × {toFa(item.widthMm)} <span className="text-[10px] text-[#6e6e73] dark:text-[#8e8e93] font-normal font-sans">mm</span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#6e6e73] dark:text-[#8e8e93]">{toFa(item.thicknessMm)} mm</td>
                      <td className="py-2.5 px-3 text-center font-bold tabular-nums text-[#1d1d1f] dark:text-white">{toFa(item.quantity)}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93]">
                          {item.grainDirection === "LENGTHWISE" ? "طولی" : item.grainDirection === "WIDTHWISE" ? "عرضی" : "بدون جهت"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center text-[11px]">
                        <div className="flex items-center justify-center gap-1 font-mono tabular-nums">
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] text-[10px]", item.edgeL1 && item.edgeL1 !== "بدون نوار" ? "bg-[#ff9500]/12 text-[#c93400] font-bold" : "text-[#8e8e93]")}>
                            {item.edgeL1 || "—"}
                          </span>
                          <span className="text-[#aeaeb2]">/</span>
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] text-[10px]", item.edgeL2 && item.edgeL2 !== "بدون نوار" ? "bg-[#ff9500]/12 text-[#c93400] font-bold" : "text-[#8e8e93]")}>
                            {item.edgeL2 || "—"}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center text-[11px]">
                        <div className="flex items-center justify-center gap-1 font-mono tabular-nums">
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] text-[10px]", item.edgeW1 && item.edgeW1 !== "بدون نوار" ? "bg-[#007aff]/10 text-[#007aff] font-bold" : "text-[#8e8e93]")}>
                            {item.edgeW1 || "—"}
                          </span>
                          <span className="text-[#aeaeb2]">/</span>
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] text-[10px]", item.edgeW2 && item.edgeW2 !== "بدون نوار" ? "bg-[#007aff]/10 text-[#007aff] font-bold" : "text-[#8e8e93]")}>
                            {item.edgeW2 || "—"}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1 text-[10px]">
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] font-bold", item.isCut ? "bg-[#34c759]/15 text-[#248a3d]" : "bg-black/[0.04] dark:bg-white/[0.06] text-[#8e8e93]")}>اره</span>
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] font-bold", item.isEdged ? "bg-[#34c759]/15 text-[#248a3d]" : "bg-black/[0.04] dark:bg-white/[0.06] text-[#8e8e93]")}>لبه</span>
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] font-bold", item.isCncDone ? "bg-[#34c759]/15 text-[#248a3d]" : "bg-black/[0.04] dark:bg-white/[0.06] text-[#8e8e93]")}>CNC</span>
                          <span className={cn("px-1.5 py-0.5 rounded-[5px] font-bold", item.isAssembled ? "bg-[#34c759]/15 text-[#248a3d]" : "bg-black/[0.04] dark:bg-white/[0.06] text-[#8e8e93]")}>مونتاژ</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[#6e6e73] dark:text-[#8e8e93] text-[11px] max-w-xs truncate">{item.notes || "—"}</td>
                      <td className="py-2.5 px-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setSelectedLabelItem(item)}
                            className="size-7 rounded-[8px] text-[#6e6e73] hover:text-[#007aff] hover:bg-black/[0.04]"
                            title="پیش‌نمایش لیبل فیزیکی قطعه"
                          >
                            <Tag className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setReprintPartItem(item)}
                            className="size-7 rounded-[8px] text-[#6e6e73] hover:text-[#007aff] hover:bg-black/[0.04]"
                            title="چاپ مجدد لیبل بارکد با ثبت دلیل و شمارنده"
                          >
                            <Printer className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setOffcutAssignItem(item)}
                            className="size-7 rounded-[8px] text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                            title="تخصیص قطعه پرتی مفید با تایید بارکد فیزیکی"
                          >
                            <Sparkles className="size-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* محتوای تب ۲: فرم تأمین‌کننده و لیبل پروفیل و شیشه */}
      {activeTab === "profiles" && (
        <Card className="p-0 overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex flex-wrap items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] p-3 gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Barcode className="size-4 text-[#007aff]" />
                <span className="text-xs font-bold text-[#1d1d1f] dark:text-white">لیبل پروفیل و شیشه</span>
              </div>

              {/* انتخاب سفارش برای پروفیل و شیشه */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-[#6e6e73] dark:text-[#8e8e93]">سفارش:</span>
                <select
                  aria-label="انتخاب سفارش ساخت"
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="h-8.5 rounded-[10px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#2c2c2e] px-2.5 text-xs font-semibold text-[#1d1d1f] dark:text-white focus:outline-none focus:ring-1 focus:ring-[#007aff] shadow-2xs max-w-[240px]"
                >
                  {productionOrders.map((ord) => (
                    <option key={ord.id} value={ord.id}>
                      {ord.code} — {ord.customerName ? `${ord.customerName} (${ord.product?.name || "سفارش"})` : (ord.product?.name || "سفارش کارگاهی")}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93] font-semibold">
                {toFa(profiles.length)} قلم
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsLinear1DOpen(true)}
                className="gap-1.5 text-xs h-8.5 rounded-[10px] border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/15 font-semibold"
              >
                <Ruler className="size-3.5" />
                بهینه‌ساز برش ۱بعدی شاخه‌ای
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5 text-xs h-8.5 rounded-[10px] border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#2c2c2e] hover:bg-black/[0.04] text-[#1d1d1f] dark:text-foreground font-semibold"
              >
                <Printer className="size-3.5" />
                چاپ فرم تأمین‌کننده
              </Button>
              <Button
                size="sm"
                onClick={() => setIsAddProfileOpen(true)}
                className="gap-1.5 text-xs h-8.5 px-3 rounded-[10px] shadow-xs bg-[#007aff] hover:bg-[#0066d6] text-white font-semibold"
              >
                <Plus className="size-3.5 stroke-[2.5]" />
                ثبت پروفیل / شیشه جدید
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-black/[0.02] dark:bg-white/[0.02] text-[#6e6e73] dark:text-[#8e8e93] text-[11.5px] font-semibold border-b border-black/[0.06] dark:border-white/[0.06] select-none tracking-tight">
                <tr>
                  <th className="py-2.5 px-3">بارکد ردیابی</th>
                  <th className="py-2.5 px-3">نوع قلم</th>
                  <th className="py-2.5 px-3">عنوان و مشخصات قطعه</th>
                  <th className="py-2.5 px-3 text-center">ابعاد / سایز برش</th>
                  <th className="py-2.5 px-3 text-center">مقدار و واحد</th>
                  <th className="py-2.5 px-3">نام تأمین‌کننده / کارگاه همکار</th>
                  <th className="py-2.5 px-3 text-center">وضعیت</th>
                  <th className="py-2.5 px-3">دستورالعمل و توضیحات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.04] font-medium">
                {profiles.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#6e6e73] dark:text-[#8e8e93]">
                      هیچ آیتم پروفیل یا شیشه‌ای برای این سفارش ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  profiles.map((p) => (
                    <tr key={p.id} className="hover:bg-black/[0.015] dark:hover:bg-white/[0.02] transition-colors">
                      <td className="py-2.5 px-3">
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[#007aff] bg-[#007aff]/10 px-2 py-0.5 rounded-[6px]">
                          {p.barcode}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93]">
                          {p.itemType === "GLASS" ? "شیشه" : p.itemType === "PROFILE" ? "پروفیل" : "اینفیل"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#1d1d1f] dark:text-white">{p.title}</td>
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-[#1d1d1f] dark:text-white">{p.dimensions}</td>
                      <td className="py-2.5 px-3 text-center font-bold tabular-nums text-[#1d1d1f] dark:text-white">
                        {toFa(p.quantity)} <span className="text-[10px] text-[#6e6e73] dark:text-[#8e8e93] font-normal font-sans">{p.unit}</span>
                      </td>
                      <td className="py-2.5 px-3 text-[#6e6e73] dark:text-[#8e8e93]">{p.supplierName || "تأمین داخلی"}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={cn(
                          "text-[10px] font-semibold px-2 py-0.5 rounded-full",
                          p.status === "INSTALLED" ? "bg-[#34c759]/15 text-[#248a3d]" : p.status === "CUT" ? "bg-[#007aff]/15 text-[#007aff]" : "bg-[#ff9500]/15 text-[#c93400]"
                        )}>
                          {p.status === "INSTALLED" ? "نصب‌شده" : p.status === "CUT" ? "برش‌خورده" : "سفارش‌گذاری"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#6e6e73] dark:text-[#8e8e93] text-[11px]">{p.notes || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* محتوای تب اصلی: نقشه دوبعدی و بصری زنده کارگاه */}
      {/* محتوای تب جریان: نقشه کارگاه یا میز کار */}
      {activeTab === "workflow" && workspaceView === "map" && (
        <WorkshopFloorMap
          initialStations={floorStations}
          initialOrders={floorOrders}
          activeOrderId={floorActiveOrderId}
          onActiveOrderChange={handleFloorActiveOrderChange}
          onRefresh={handleRefreshFloor}
          isRefreshing={isFetchingMatrix || isFetchingWorkstations}
          onSaveLayout={handleSaveFloorLayout}
          stationWorkHref={order => `/admin/wood-industry/station?station=${encodeURIComponent(order.stationId)}&order=${encodeURIComponent(order.id)}`}
          onOpenKardoAi={(orderId) =>
            setKardoAiOrderId(orderId || matrix[0]?.id || productionOrders[0]?.id || "WOOD-1405-9907")
          }
        />
      )}

      {activeTab === "workflow" && workspaceView === "desk" && (
        <SimpleWorkflowBoard
          onOpenDossier={setDossierId}
          onOpenNewOrder={() => setIsAddOrderOpen(true)}
          activeOrderId={selectedOrderId || null}
          onActiveOrderChange={setSelectedOrderId}
        />
      )}

      {/* محتوای تب ۳: جریان سفارشات B2B / B2C و ماتریس جامع تولید */}
      {activeTab === "matrix" && (
        <Card className="p-0 overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex flex-wrap items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] p-3 gap-2">
            <div className="flex items-center gap-2">
              <Factory className="size-4 text-[#248a3d]" />
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-white">
                پیگیری سفارش‌های ساخت
              </span>
              <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93] font-semibold">
                {toFa(matrix.length)} سفارش
              </span>
            </div>
            <div className="flex items-center gap-2">
              {canRecordPurchase && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPurchaseDeliveryOpen(true)}
                  className="gap-1.5 text-xs h-7.5 rounded-[8px] border-emerald-500/30 text-emerald-700 hover:bg-emerald-500/10 font-medium"
                >
                  <PackagePlus className="size-3" />
                  تحویل ورق خرید به کارگاه
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetchMatrix()}
                className="gap-1.5 text-xs h-7.5 rounded-[8px] border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#2c2c2e] hover:bg-black/[0.04] font-medium"
              >
                <RefreshCw className="size-3" />
                تازه‌سازی
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-black/[0.02] dark:bg-white/[0.02] text-[#6e6e73] dark:text-[#8e8e93] text-[11.5px] font-semibold border-b border-black/[0.06] dark:border-white/[0.06] select-none tracking-tight">
                <tr>
                  <th className="py-2.5 px-3.5">کد و مدل سفارش</th>
                  <th className="py-2.5 px-3.5">مشتری و کارفرمای نهایی (B2B/B2C)</th>
                  <th className="py-2.5 px-3 text-center">تیراژ و قطعات</th>
                  <th className="py-2.5 px-3 text-center">مرحله جاری کارگاه</th>
                  <th className="py-2.5 px-3 text-center">ایستگاه‌های خط (اره / لبه / CNC / مونتاژ)</th>
                  <th className="py-2.5 px-3.5">نصاب و پروژه</th>
                  <th className="py-2.5 px-3 text-center">پیشرفت</th>
                  <th className="py-2.5 px-3 text-center">اقدام‌های سفارش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.04] font-medium">
                {isLoadingMatrix || matrixError ? (
                  <tr><td colSpan={8} className="p-6 text-center" role="status">
                    {matrixError ? "دریافت سفارش‌ها ممکن نشد. دوباره تازه‌سازی کنید." : "در حال دریافت سفارش‌ها…"}
                  </td></tr>
                ) : matrix.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-14 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Factory className="size-8 text-muted-foreground/40 stroke-1" />
                        <p className="text-xs">هیچ سفارش تولید فعالی در خط وجود ندارد. برای ثبت سفارش، روی «ثبت سفارش جدید» کلیک کنید.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  matrix.map((row) => {
                    const stageConf = STAGE_CONFIG[row.currentStage || ""] || { label: row.currentStage || "در انتظار تعیین مسیر تولید", badgeClass: "bg-muted text-foreground" };
                    const finalCustomerName = row.customer
                      ? (row.customer.fullName || `${row.customer.firstName || ""} ${row.customer.lastName || ""}`.trim())
                      : (row.customerName || "—");
                    const referrerName = row.referrer
                      ? (row.referrer.fullName || `${row.referrer.firstName || ""} ${row.referrer.lastName || ""}`.trim())
                      : null;
                    const hasReferrer = Boolean(row.referrerId || row.referrer || row.projectOrigin === "COLLABORATOR_REFERRAL");

                    return (
                      <tr key={row.id} className="hover:bg-primary/[0.03] transition-colors group">
                        <td className="py-3 px-3.5">
                          <div className="flex flex-col gap-1">
                            <button type="button" onClick={() => setDossierId(row.id)} className="text-start font-bold text-primary underline">پرونده {row.code}</button>
                            <span className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">{row.productName}</span>
                            <div className="flex flex-wrap gap-1">
                              {hasReferrer ? (
                                <Badge variant="outline" className="text-[10px] h-4.5 px-2 border-amber-500/40 text-amber-700 bg-amber-500/10 font-bold rounded-full">
                                  معرفی همکار
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] h-4.5 px-2 border-emerald-500/40 text-emerald-700 bg-emerald-500/10 font-bold rounded-full">
                                  مراجعهٔ مستقیم
                                </Badge>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3.5">
                          <div className="flex flex-col gap-1">
                            <div className="font-bold text-foreground text-xs flex items-center gap-1.5">
                              <span>{finalCustomerName}</span>
                              {row.customerPhone && (
                                <span className="text-[10px] text-muted-foreground font-mono">({row.customerPhone})</span>
                              )}
                            </div>
                            {referrerName && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1 font-semibold">
                                <span className="text-muted-foreground/80 font-normal">معرف:</span>
                                <strong>{referrerName}</strong>
                              </div>
                            )}
                            {row.endClientName && row.endClientName !== finalCustomerName && (
                              <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                                <span className="text-muted-foreground/70">کارفرمای نهایی:</span>
                                <strong className="text-foreground font-semibold">{row.endClientName}</strong>
                              </div>
                            )}
                            {row.projectTitle && (
                              <div className="text-[10px] text-indigo-600 font-bold truncate max-w-[200px] bg-indigo-50/50 dark:bg-indigo-950/30 px-1.5 py-0.5 rounded border border-indigo-500/20">
                                {row.projectTitle}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <div className="font-mono font-bold text-foreground text-xs">{toFa(row.targetQuantity)} عدد</div>
                          <div className="text-[11px] font-mono text-amber-600 font-bold">{toFa(row.totalParts)} قطعه برگه</div>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <span className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border shadow-2xs", stageConf.badgeClass)}>
                            <span className="size-1.5 rounded-full bg-current animate-pulse" />
                            {stageConf.label}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1 font-mono text-[10px]">
                            <span className={cn("px-1.5 py-0.5 rounded-md font-bold border transition-colors", row.cutCount >= row.totalParts && row.totalParts > 0 ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-700" : "bg-muted/70 border-border text-muted-foreground")} title="اره برش">
                              اره: {toFa(row.cutCount)}
                            </span>
                            <span className={cn("px-1.5 py-0.5 rounded-md font-bold border transition-colors", row.edgeCount >= row.totalParts && row.totalParts > 0 ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-700" : "bg-muted/70 border-border text-muted-foreground")} title="لبه‌چسبان">
                              لبه: {toFa(row.edgeCount)}
                            </span>
                            <span className={cn("px-1.5 py-0.5 rounded-md font-bold border transition-colors", row.cncCount >= row.totalParts && row.totalParts > 0 ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-700" : "bg-muted/70 border-border text-muted-foreground")} title="ماشین‌کاری CNC">
                              CNC: {toFa(row.cncCount)}
                            </span>
                            <span className={cn("px-1.5 py-0.5 rounded-md font-bold border transition-colors", row.assembledCount >= row.totalParts && row.totalParts > 0 ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-700" : "bg-muted/70 border-border text-muted-foreground")} title="مونتاژ نهایی">
                              مونتاژ: {toFa(row.assembledCount)}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3.5">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-bold text-foreground text-xs">
                              {row.assignedInstaller || "بدون نصاب"}
                            </span>
                            {row.installerPhone && (
                              <span className="font-mono text-[10px] text-muted-foreground/80">
                                {row.installerPhone}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <div className="w-16 bg-muted rounded-full h-2 overflow-hidden">
                              <div
                                className="bg-gradient-to-r from-primary to-emerald-500 h-2 rounded-full transition-all"
                                style={{ width: `${row.progressPercent}%` }}
                              />
                            </div>
                            <span className="font-mono text-[10px] font-bold text-foreground">{toFa(row.progressPercent)}٪</span>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setContractOrderId(row.id)}
                              className="h-7 text-[10px] px-2.5 gap-1 border-emerald-500/30 text-emerald-700 hover:bg-emerald-500/10 rounded-lg shadow-2xs font-semibold"
                              title="مشاهده و مدیریت قرارداد مالی، اقساط ۳ مرحله‌ای و وصولی‌ها"
                            >
                              <FileCheck2 className="size-3 text-emerald-600" />
                              قرارداد و اقساط
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setCostingOrderId(row.id)}
                              className="h-7 text-[10px] px-2.5 gap-1 border-purple-500/30 text-purple-700 hover:bg-purple-500/10 rounded-lg shadow-2xs font-semibold"
                              title="برآورد هزینه تولید و سود سفارش بر اساس مبلغ قرارداد"
                            >
                              <Calculator className="size-3 text-purple-600" />
                              برآورد هزینه
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setSheetOrder({ id: row.id, code: row.code })}>
                              مصرف ورق
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setFeasibilityOrderId(row.id)}
                              className="h-7 text-[10px] px-2.5 gap-1 border-blue-500/30 text-blue-700 hover:bg-blue-500/10 rounded-lg shadow-2xs font-semibold"
                              title="استعلام موجودی ورق، روکش و نوارهای PVC در انبار"
                            >
                              <Boxes className="size-3 text-blue-600" />
                              استعلام انبار
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => {
                                setAdvanceOrderId(row.id);
                                setAdvanceStage("");
                              }}
                              className="h-7 text-[10px] px-2.5 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-2xs font-semibold"
                              title="ثبت تأییدیه مرحله کارگاهی و انتقال به مرحله بعد"
                            >
                              <CheckCircle2 className="size-3" />
                              ارتقای مرحله
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* محتوای تب گیت ورود و بازرسی بار انبار (GRN) */}
      {activeTab === "inbound" && (
        <Card className="p-0 overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex flex-wrap items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] p-3 gap-2">
            <div className="flex items-center gap-2">
              <Boxes className="size-4 text-[#007aff]" />
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-white">
                گیت بازرسی و رسید ورود بار انبار (GRN — Goods Receipt Note)
              </span>
              <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93] font-semibold">
                {toFa(inboundReceipts.length)} محموله
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetchInbound()}
                className="gap-1.5 text-xs h-7.5 rounded-[8px] border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#2c2c2e] hover:bg-black/[0.04] font-medium"
              >
                <RefreshCw className="size-3" />
                تازه‌سازی
              </Button>
              <Button
                size="sm"
                onClick={() => setIsAddInboundOpen(true)}
                className="gap-1.5 text-xs h-7.5 px-3 rounded-[8px] shadow-xs bg-[#007aff] hover:bg-[#0066d6] text-white font-semibold"
              >
                <Plus className="size-3 stroke-[2.5]" />
                ثبت ورود بار جدید
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-black/[0.02] dark:bg-white/[0.02] text-[#6e6e73] dark:text-[#8e8e93] text-[11.5px] font-semibold border-b border-black/[0.06] dark:border-white/[0.06] select-none tracking-tight">
                <tr>
                  <th className="py-2.5 px-3">شماره رسید GRN</th>
                  <th className="py-2.5 px-3">تأمین‌کننده / شرکت فروشنده</th>
                  <th className="py-2.5 px-3">بارنامه و خودروی حمل</th>
                  <th className="py-2.5 px-3">انبار مقصد</th>
                  <th className="py-2.5 px-3 text-center">تاریخ ورود</th>
                  <th className="py-2.5 px-3 text-center">وضعیت تأییدیه</th>
                  <th className="py-2.5 px-3">تأییدکننده</th>
                  <th className="py-2.5 px-3 text-center">عملیات انباردار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-medium">
                {inboundReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-muted-foreground">
                      هیچ محموله ورودی ثبت نشده است. برای ثبت ورود بار جدید روی دکمه بالا کلیک کنید.
                    </td>
                  </tr>
                ) : (
                  inboundReceipts.map((r) => {
                    const wh = warehouses.find((w) => w.id === r.warehouseId);
                    return (
                      <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-3">
                          <span className="font-mono font-bold text-teal-700 bg-teal-500/10 px-1.5 py-0.5 rounded">
                            {r.receiptNumber}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-foreground">
                          {r.supplierName}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono text-[11px] text-foreground">
                              بارنامه: {r.waybillNumber || "—"}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              راننده: {r.driverName || "—"} {r.truckPlate ? `(${r.truckPlate})` : ""}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {wh?.name || "انبار مرکزی"}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          {faDate(r.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.status === "VERIFIED" ? (
                            <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px]">
                              تأیید و انبارش شد
                            </Badge>
                          ) : r.status === "REJECTED" ? (
                            <Badge className="bg-rose-500/15 text-rose-700 border-rose-500/30 text-[10px]">
                              رد شده / نامنطبق
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-500/15 text-amber-700 border-amber-500/30 text-[10px]">
                              در انتظار تأیید گیت
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground text-[11px]">
                          {r.verifiedBy || "—"}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {r.status === "PENDING_VERIFICATION" ? (
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                size="sm"
                                onClick={() =>
                                  verifyInboundMutation.mutate({
                                    id: r.id,
                                    status: "VERIFIED",
                                    verifiedBy: "مدیر انبار",
                                  })
                                }
                                disabled={verifyInboundMutation.isPending}
                                className="h-6 text-[10px] px-2 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                              >
                                <CheckCircle2 className="size-2.5" />
                                تأیید بار
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  verifyInboundMutation.mutate({
                                    id: r.id,
                                    status: "REJECTED",
                                    verifiedBy: "مدیر انبار",
                                  })
                                }
                                disabled={verifyInboundMutation.isPending}
                                className="h-6 text-[10px] px-2 border-rose-500/30 text-rose-700 hover:bg-rose-500/10"
                              >
                                رد
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-muted-foreground flex items-center justify-center gap-1">
                              <CheckCircle className="size-3 text-emerald-600" />
                              ثبت نهایی
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* محتوای تب ۴: بارگیری، اعزام و نصب در محل */}
      {activeTab === "installations" && (
        <Card className="p-0 overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] p-3">
            <div className="flex items-center gap-2">
              <Truck className="size-4 text-[#af52de]" />
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-white">تحلیل بارگیری و برنامه اعزام تیم نصب در پروژه مشتری</span>
              <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93] font-semibold">
                {toFa(installations.length)} پروژه
              </span>
            </div>
            <Button
              size="sm"
              onClick={() => setIsAddInstallationOpen(true)}
              className="gap-1.5 text-xs h-7.5 px-3 rounded-[8px] shadow-xs bg-[#007aff] hover:bg-[#0066d6] text-white font-semibold"
            >
              <Plus className="size-3 stroke-[2.5]" />
              ثبت حواله جدید
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-black/[0.02] dark:bg-white/[0.02] text-[#6e6e73] dark:text-[#8e8e93] text-[11.5px] font-semibold border-b border-black/[0.06] dark:border-white/[0.06] select-none tracking-tight">
                <tr>
                  <th className="py-2.5 px-3">شماره حواله</th>
                  <th className="py-2.5 px-3">مشتری و شماره تماس</th>
                  <th className="py-2.5 px-3">آدرس محل نصب پروژه</th>
                  <th className="py-2.5 px-3">راننده و خودروی حمل</th>
                  <th className="py-2.5 px-3">سرپرست تیم نصب</th>
                  <th className="py-2.5 px-3 text-center">تاریخ اعزام</th>
                  <th className="py-2.5 px-3 text-center">وضعیت عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-medium">
                {installations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground">
                      هیچ برنامه نصب فعالی ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  installations.map((inst) => (
                    <tr key={inst.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 px-3">
                        <span className="font-mono font-bold text-primary">{inst.orderNumber}</span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-foreground">
                        {inst.customerName}
                        <div className="text-[10px] font-normal text-muted-foreground font-mono">{inst.contactPhone}</div>
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground text-[11px] max-w-xs truncate">{inst.projectAddress}</td>
                      <td className="py-2.5 px-3 text-foreground">{inst.driverName || "تعیین نشده"}</td>
                      <td className="py-2.5 px-3 text-foreground font-bold">{inst.installerLead || "تعیین نشده"}</td>
                      <td className="py-2.5 px-3 text-center font-mono">{faDate(inst.scheduledDate)}</td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-col items-center gap-1.5">
                          <Badge
                            variant={
                              inst.status === "COMPLETED"
                                ? "default"
                                : inst.status === "PARTIALLY_DELIVERED"
                                ? "destructive"
                                : inst.status === "LOADED" || inst.status === "DISPATCHED"
                                ? "secondary"
                                : "outline"
                            }
                            className="text-[10px]"
                          >
                            {inst.status === "COMPLETED"
                              ? "نصب و تحویل نهایی"
                              : inst.status === "PARTIALLY_DELIVERED"
                              ? "تحویل جزئی (دارای کسری)"
                              : inst.status === "LOADED"
                              ? "تحویل راننده"
                              : inst.status === "DISPATCHED"
                              ? "در حال اعزام"
                              : "زمان‌بندی‌شده"}
                          </Badge>
                          {(inst.status === "SCHEDULED" || inst.status === "PARTIALLY_DELIVERED" || inst.status === "LOADED") && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDispatchInstallation(inst)}
                              className="text-xs h-7 gap-1 font-bold text-primary border-primary/30 hover:bg-primary/10"
                            >
                              <Truck className="size-3" />
                              {inst.status === "PARTIALLY_DELIVERED"
                                ? "تحویل کسری / باقیمانده"
                                : inst.status === "LOADED"
                                ? "ویرایش اقلام تحویلی راننده"
                                : "ثبت تحویل به راننده"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* محتوای تب ۵: قراردادها، اقساط مرحله‌ای و امور مالی پروژه‌ها */}
      {activeTab === "contracts" && (
        <Card className="p-0 overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex flex-wrap items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] p-3 gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="size-4 text-[#248a3d]" />
              <span className="text-xs font-bold text-[#1d1d1f] dark:text-white">
                قراردادهای مالی پروژه‌ها و برنامه تسویه ۳ مرحله‌ای (Milestone Billing)
              </span>
              <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#8e8e93] font-semibold">
                {toFa(allContracts.length)} قرارداد
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetchContracts()}
              className="gap-1.5 text-xs h-7.5 rounded-[8px] border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#2c2c2e] hover:bg-black/[0.04] font-medium"
            >
              <RefreshCw className="size-3" />
              تازه‌سازی
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-black/[0.02] dark:bg-white/[0.02] text-[#6e6e73] dark:text-[#8e8e93] text-[11.5px] font-semibold border-b border-black/[0.06] dark:border-white/[0.06] select-none tracking-tight">
                <tr>
                  <th className="py-2.5 px-3">شماره قرارداد</th>
                  <th className="py-2.5 px-3">سفارش و پروژه</th>
                  <th className="py-2.5 px-3">مشتری و ذینفع نهایی</th>
                  <th className="py-2.5 px-3 text-center">مبلغ کل قرارداد</th>
                  <th className="py-2.5 px-3 text-center">وصولی‌ها</th>
                  <th className="py-2.5 px-3 text-center">مانده طلب</th>
                  <th className="py-2.5 px-3 text-center">درصد تسویه</th>
                  <th className="py-2.5 px-3 text-center">مرحله تولید</th>
                  <th className="py-2.5 px-3 text-center">وضعیت تسویه و توقف</th>
                  <th className="py-2.5 px-3 text-center">عملیات مالی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-medium">
                {allContracts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-muted-foreground">
                      هنوز قراردادی ثبت نشده است. از تب «جریان سفارشات» روی دکمه «قرارداد و اقساط» هر سفارش کلیک کنید.
                    </td>
                  </tr>
                ) : (
                  allContracts.map((c) => {
                    const remaining = Math.max(0, c.totalAmount - c.paidAmount - c.discount);
                    const pct = c.totalAmount > 0 ? Math.round((c.paidAmount / (c.totalAmount - c.discount)) * 100) : 0;
                    const stage = c.productionOrder?.currentStage || "";
                    const stageConf = STAGE_CONFIG[stage] || { label: stage || "در انتظار تعیین مسیر تولید", badgeClass: "bg-muted" };

                    return (
                      <tr key={c.id} className="hover:bg-primary/[0.03] transition-colors group">
                        <td className="py-3 px-3.5">
                          <span className="font-mono font-bold text-emerald-700 bg-emerald-500/10 px-2 py-1 rounded-md border border-emerald-500/20 text-xs">
                            {c.contractNumber}
                          </span>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono font-bold text-primary text-xs">{c.productionOrder?.code || "—"}</span>
                            <span className="text-xs text-foreground font-bold group-hover:text-primary transition-colors">
                              {c.productionOrder?.projectTitle || c.productionOrder?.product?.name || "پروژه سفارشی"}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex flex-col gap-0.5">
                            <strong className="text-foreground text-xs">{c.productionOrder?.customerName || "—"}</strong>
                            {c.productionOrder?.endClientName && (
                              <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                                <span>کارفرما:</span>
                                <strong className="text-foreground">{c.productionOrder.endClientName}</strong>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-foreground text-xs">
                          {money(c.totalAmount)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-emerald-600 text-xs">
                          {money(c.paidAmount)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-amber-600 text-xs">
                          {money(remaining)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5 font-mono">
                            <div className="w-14 bg-muted rounded-full h-2 overflow-hidden">
                              <div
                                className="bg-gradient-to-r from-emerald-500 to-teal-500 h-2 rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-bold text-foreground">{toFa(pct)}٪</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border", stageConf.badgeClass)}>
                            {stageConf.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          {c.status === "COMPLETED" ? (
                            <Badge className="bg-emerald-600 text-white text-[10px] rounded-full px-2">تسویه کامل</Badge>
                          ) : pct >= 70 ? (
                            <Badge variant="outline" className="border-blue-500/40 text-blue-700 bg-blue-500/10 text-[10px] rounded-full px-2">در انتظار تسویه نهایی</Badge>
                          ) : (
                            <Badge variant="outline" className="border-amber-500/40 text-amber-700 bg-amber-500/10 text-[10px] rounded-full px-2">اقساط جاری</Badge>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <Button
                            size="sm"
                            onClick={() => setContractOrderId(c.productionOrderId)}
                            className="h-7.5 text-xs px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 rounded-lg shadow-2xs font-semibold"
                          >
                            <FileCheck2 className="size-3.5" />
                            مدیریت و ثبت واریزی
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* محتوای تب انبار پرتی‌های مفید */}
      {activeTab === "offcuts" && <OffcutsTab />}

      {/* محتوای تب پایش استهلاک ابزارآلات و تیغه‌ها */}
      {activeTab === "tools" && <WorkshopToolsTab />}

      {/* محتوای تب اتاق رنگ و فرمول ترکیب */}
      {activeTab === "veneer" && <VeneerRollsTab />}

      {activeTab === "paint" && <PaintMixingTab />}

      </div>

      {/* مودال پیش‌نمایش چاپ لیبل فیزیکی کارگاهی */}
      <Dialog open={!!selectedLabelItem} onOpenChange={() => setSelectedLabelItem(null)}>
        <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedLabelItem(null)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Barcode className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    پیش‌نمایش لیبل بارکد قطعه (Zebra / Thermal)
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    لیبل چسبان حرارتی جهت نصب روی قطعه کارگاهی قبل از ورود به خط
                  </DialogDescription>
                </div>
              </div>
            </div>
            <Button size="sm" onClick={() => window.print()} className="gap-1.5 text-xs font-bold shadow-xs">
              <Printer className="size-3.5" />
              ارسال به چاپگر لیبل
            </Button>
          </div>

          <div className="p-6">
            {selectedLabelItem && (
              <div className="p-6 border-2 border-dashed border-border rounded-2xl bg-card flex flex-col gap-4 font-mono shadow-xs">
                <div className="flex items-center justify-between border-b pb-3 text-xs">
                  <span className="font-bold text-primary font-sans text-sm">کاردو ERP — صنایع چوب و کابینت</span>
                  <span className="text-muted-foreground font-sans">{toFa(new Date().toLocaleDateString("fa-IR"))}</span>
                </div>

                <div className="flex items-center justify-between py-2">
                  <div>
                    <div className="text-base font-black font-sans text-foreground">{selectedLabelItem.partName}</div>
                    <div className="text-xs text-muted-foreground font-sans mt-1">{selectedLabelItem.materialType}</div>
                  </div>
                  <div className="p-2 border rounded-xl bg-white dark:bg-zinc-900 shadow-xs">
                    <QrCode className="size-12 text-foreground" />
                  </div>
                </div>

                <div className="bg-muted/50 p-3.5 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[11px] text-muted-foreground font-sans">ابعاد قطعه: </span>
                    <strong className="text-base font-black mr-1">{selectedLabelItem.lengthMm} × {selectedLabelItem.widthMm} mm</strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground font-sans">ضخامت ورق: </span>
                    <strong className="text-sm font-bold mr-1">{selectedLabelItem.thicknessMm} mm</strong>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs font-sans">
                  <div className="p-2.5 border rounded-xl bg-background">
                    <span className="text-[10px] text-muted-foreground block">نوارهای لبه طولی:</span>
                    <div className="font-bold mt-1">L1: {selectedLabelItem.edgeL1 || "—"} / L2: {selectedLabelItem.edgeL2 || "—"}</div>
                  </div>
                  <div className="p-2.5 border rounded-xl bg-background">
                    <span className="text-[10px] text-muted-foreground block">نوارهای لبه عرضی:</span>
                    <div className="font-bold mt-1">W1: {selectedLabelItem.edgeW1 || "—"} / W2: {selectedLabelItem.edgeW2 || "—"}</div>
                  </div>
                </div>

                <div className="text-center py-3 bg-muted/40 rounded-xl border">
                  <div className="font-mono text-lg font-black tracking-widest text-primary">{selectedLabelItem.barcode}</div>
                  <div className="text-[10px] text-muted-foreground font-sans mt-0.5">شناسه اختصاصی رهگیری در خطوط کارگاه</div>
                </div>
              </div>
            )}
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setSelectedLabelItem(null)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button size="sm" onClick={() => window.print()} className="gap-1.5 text-xs font-bold shadow-xs">
              <Printer className="size-3.5" />
              ارسال به چاپگر حرارتی
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال ثبت قطعه برش جدید */}
      <Dialog open={isAddCuttingOpen} onOpenChange={setIsAddCuttingOpen}>
        <DialogContent className="w-[96vw] max-w-5xl max-h-[92vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddCuttingOpen(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت به لیست قطعات
              </Button>
              <div className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Scissors className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    افزودن قطعه برش چوب / MDF به نقشه کاتینگ
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    مشخصات دقیق ابعاد به میلیمتر، مغز ورق، نوار لبه ۴ وجهی و صدور بارکد ردگیری
                  </DialogDescription>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setIsAddCuttingOpen(false)} className="text-xs">
                انصراف
              </Button>
              <Button
                size="sm"
                disabled={!newPart.partName || !selectedOrderId || addCuttingMutation.isPending}
                onClick={() =>
                  addCuttingMutation.mutate({
                    ...newPart,
                    productionOrderId: selectedOrderId,
                  })
                }
                className="gap-1.5 font-bold shadow-xs text-xs"
              >
                <Plus className="size-3.5" />
                {addCuttingMutation.isPending ? "در حال صدور بارکد..." : "افزودن و صدور بارکد"}
              </Button>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* ستون راست: مشخصات و ابعاد قطعه (7 ستون) */}
              <div className="lg:col-span-7 space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
                <h4 className="text-xs font-black text-foreground flex items-center gap-2 border-b border-border pb-3">
                  <Ruler className="size-4 text-primary" />
                  مشخصات قطعه و ابعاد برش
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-foreground">نام قطعه یونیت *</label>
                    <Input
                      placeholder="بدنه چپ، کف یونیت، قید عقب، درب قاب‌دار، صفحه تاپس"
                      value={newPart.partName}
                      onChange={(e) => setNewPart({ ...newPart, partName: e.target.value })}
                      className="mt-1.5 h-9 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-foreground">جنس، مغز و روکش ورق *</label>
                    <Input
                      placeholder="MDF ۱۶ میل سفید صابونی، هایگلاس AGT کد ۶۰۱، پلای وود ۱۸ میل"
                      value={newPart.materialType}
                      onChange={(e) => setNewPart({ ...newPart, materialType: e.target.value })}
                      className="mt-1.5 h-9 text-xs"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">طول قطعه (میلیمتر) *</label>
                    <Input
                      type="number"
                      value={newPart.lengthMm}
                      onChange={(e) => setNewPart({ ...newPart, lengthMm: Number(e.target.value) })}
                      className="mt-1.5 h-9 text-xs font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">عرض قطعه (میلیمتر) *</label>
                    <Input
                      type="number"
                      value={newPart.widthMm}
                      onChange={(e) => setNewPart({ ...newPart, widthMm: Number(e.target.value) })}
                      className="mt-1.5 h-9 text-xs font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">ضخامت ورق (میلیمتر)</label>
                    <select
                      value={newPart.thicknessMm}
                      onChange={(e) => setNewPart({ ...newPart, thicknessMm: Number(e.target.value) })}
                      className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                    >
                      <option value={16}>۱۶ میلیمتر (استاندارد MDF)</option>
                      <option value={18}>۱۸ میلیمتر (پلای وود / هایگلاس)</option>
                      <option value={25}>۲۵ میلیمتر (صفحه تاپس)</option>
                      <option value={32}>۳۲ میلیمتر (دوبل)</option>
                      <option value={8}>۸ میلیمتر (فیبر)</option>
                      <option value={3}>۳ میلیمتر (پشت‌بند)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground">جهت رگه چوب</label>
                    <select
                      value={newPart.grainDirection}
                      onChange={(e) => setNewPart({ ...newPart, grainDirection: e.target.value })}
                      className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                    >
                      <option value="LENGTHWISE">طولی (موازی با طول)</option>
                      <option value="WIDTHWISE">عرضی (موازی با عرض)</option>
                      <option value="NONE">بدون جهت (ساده / مات)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-muted-foreground">دستورالعمل و عملیات خاص کارگاهی</label>
                    <Input
                      placeholder="شیار پشت‌بند ۵ میل، دوبل لبه جلو، ۳ سوراخ لولا گازور پمپی، پخ ۴۵ درجه..."
                      value={newPart.notes}
                      onChange={(e) => setNewPart({ ...newPart, notes: e.target.value })}
                      className="mt-1.5 h-9 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* ستون چپ: نوار لبه PVC چهار وجهی با دیاگرام (5 ستون) */}
              <div className="lg:col-span-5 space-y-4 rounded-2xl border border-border bg-muted/20 p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-black text-foreground flex items-center justify-between border-b border-border pb-3">
                    <span className="flex items-center gap-2">
                      <Tag className="size-4 text-emerald-600" />
                      تنظیمات نوار لبه PVC (چهار وجه)
                    </span>
                    <span className="text-[10px] text-muted-foreground">ضخامت و نوع نوار</span>
                  </h4>

                  {/* دیاگرام شماتیک ۴ لبه */}
                  <div className="my-4 p-4 rounded-xl border border-dashed border-border bg-card flex flex-col items-center justify-center relative">
                    <div className="text-[10px] font-bold text-muted-foreground mb-1">طول ۱ (L1 بالا)</div>
                    <Input
                      value={newPart.edgeL1}
                      onChange={(e) => setNewPart({ ...newPart, edgeL1: e.target.value })}
                      placeholder="L1 (2mm)"
                      className="h-7 text-xs text-center w-28 font-mono mb-2"
                    />

                    <div className="w-full flex items-center justify-between gap-2 my-1">
                      <div className="text-center">
                        <div className="text-[10px] font-bold text-muted-foreground mb-0.5">عرض ۲ (W2)</div>
                        <Input
                          value={newPart.edgeW2}
                          onChange={(e) => setNewPart({ ...newPart, edgeW2: e.target.value })}
                          placeholder="W2"
                          className="h-7 text-xs text-center w-20 font-mono"
                        />
                      </div>

                      <div className="flex-1 py-6 px-3 rounded-lg border border-primary/20 bg-primary/5 text-center text-xs font-black text-primary">
                        قطعه یونیت
                        <div className="text-[10px] font-normal text-muted-foreground font-mono mt-0.5">
                          {newPart.lengthMm} × {newPart.widthMm}
                        </div>
                      </div>

                      <div className="text-center">
                        <div className="text-[10px] font-bold text-muted-foreground mb-0.5">عرض ۱ (W1)</div>
                        <Input
                          value={newPart.edgeW1}
                          onChange={(e) => setNewPart({ ...newPart, edgeW1: e.target.value })}
                          placeholder="W1"
                          className="h-7 text-xs text-center w-20 font-mono"
                        />
                      </div>
                    </div>

                    <Input
                      value={newPart.edgeL2}
                      onChange={(e) => setNewPart({ ...newPart, edgeL2: e.target.value })}
                      placeholder="L2 (2mm)"
                      className="h-7 text-xs text-center w-28 font-mono mt-2"
                    />
                    <div className="text-[10px] font-bold text-muted-foreground mt-1">طول ۲ (L2 پایین)</div>
                  </div>

                  {/* کلیدهای تنظیم سریع نوار */}
                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setNewPart({ ...newPart, edgeL1: "2mm", edgeL2: "2mm", edgeW1: "2mm", edgeW2: "2mm" })}
                      className="text-[10px] h-7 px-1.5"
                    >
                      ۴ لبه ۲ میل
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setNewPart({ ...newPart, edgeL1: "2mm", edgeL2: "", edgeW1: "1mm", edgeW2: "1mm" })}
                      className="text-[10px] h-7 px-1.5"
                    >
                      یک لبه نما ۲ میل
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setNewPart({ ...newPart, edgeL1: "", edgeL2: "", edgeW1: "", edgeW2: "" })}
                      className="text-[10px] h-7 px-1.5"
                    >
                      بدون نوار
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setIsAddCuttingOpen(false)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت و انصراف
            </Button>
            <Button
              size="sm"
              disabled={!newPart.partName || !selectedOrderId || addCuttingMutation.isPending}
              onClick={() =>
                addCuttingMutation.mutate({
                  ...newPart,
                  productionOrderId: selectedOrderId,
                })
              }
              className="gap-2 font-bold text-xs"
            >
              <Plus className="size-3.5" />
              {addCuttingMutation.isPending ? "در حال صدور بارکد..." : "افزودن و صدور بارکد قطعه"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال ثبت پروفیل و شیشه */}
      <Dialog open={isAddProfileOpen} onOpenChange={setIsAddProfileOpen}>
        <DialogContent className="w-[92vw] max-w-3xl max-h-[90vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddProfileOpen(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-indigo-600/10 text-indigo-600 flex items-center justify-center">
                  <Sparkles className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    صدور لیبل پروفیل، شیشه و قطعات خارجی
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    ثبت سفارش اقلام غیر چوبی جهت ارجاع به تأمین‌کننده یا انبار
                  </DialogDescription>
                </div>
              </div>
            </div>
            <Button
              size="sm"
              disabled={!newProfile.title || !selectedOrderId || addProfileMutation.isPending}
              onClick={() =>
                addProfileMutation.mutate({
                  ...newProfile,
                  productionOrderId: selectedOrderId,
                })
              }
              className="gap-1.5 font-bold shadow-xs text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {addProfileMutation.isPending ? "در حال ثبت..." : "ثبت و صدور بارکد"}
            </Button>
          </div>

          <div className="p-6 sm:p-8 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-foreground">نوع قلم / متریال *</label>
                <select
                  value={newProfile.itemType}
                  onChange={(e) => setNewProfile({ ...newProfile, itemType: e.target.value })}
                  className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                >
                  <option value="GLASS">شیشه (سکوریت، دودی، برنز، مات)</option>
                  <option value="PROFILE">پروفیل آلومینیومی (فریم درب، دستگیره مخفی)</option>
                  <option value="INFILL">اینفیل و پنل تزیینی</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-foreground">عنوان قطعه و شرح مدل *</label>
                <Input
                  placeholder="شیشه ۶ میل دودی سکوریت فریم لس، دستگیره مخفی G"
                  value={newProfile.title}
                  onChange={(e) => setNewProfile({ ...newProfile, title: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">ابعاد / متراژ</label>
                <Input
                  placeholder="1800x450 mm یا شاخه ۳ متری"
                  value={newProfile.dimensions}
                  onChange={(e) => setNewProfile({ ...newProfile, dimensions: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">تعداد / مقدار</label>
                <Input
                  type="number"
                  value={newProfile.quantity}
                  onChange={(e) => setNewProfile({ ...newProfile, quantity: Number(e.target.value) })}
                  className="mt-1.5 h-9 text-xs font-mono font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-muted-foreground">نام تأمین‌کننده / کارگاه همکار</label>
                <Input
                  placeholder="شیشه‌بری نگین، شرکت آلومینیوم فرم و..."
                  value={newProfile.supplierName}
                  onChange={(e) => setNewProfile({ ...newProfile, supplierName: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setIsAddProfileOpen(false)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت و انصراف
            </Button>
            <Button
              size="sm"
              disabled={!newProfile.title || !selectedOrderId || addProfileMutation.isPending}
              onClick={() =>
                addProfileMutation.mutate({
                  ...newProfile,
                  productionOrderId: selectedOrderId,
                })
              }
              className="gap-2 font-bold text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {addProfileMutation.isPending ? "در حال ثبت..." : "ثبت و صدور بارکد ردیابی"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال ثبت حواله بارگیری و نصب */}
      <Dialog open={isAddInstallationOpen} onOpenChange={setIsAddInstallationOpen}>
        <DialogContent className="w-[92vw] max-w-3xl max-h-[90vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddInstallationOpen(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-amber-600/10 text-amber-600 flex items-center justify-center">
                  <Truck className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    ثبت برنامه بارگیری و نصب در محل مشتری
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    مدیریت لجستیک ارسال و اعزام تیم نصب به پروژه
                  </DialogDescription>
                </div>
              </div>
            </div>
            <Button
              size="sm"
              disabled={!newInstall.customerName || !newInstall.projectAddress || addInstallationMutation.isPending}
              onClick={() =>
                addInstallationMutation.mutate({
                  ...newInstall,
                  productionOrderId: selectedOrderId || undefined,
                })
              }
              className="gap-1.5 font-bold shadow-xs text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {addInstallationMutation.isPending ? "در حال ثبت..." : "ثبت حواله و زمان‌بندی"}
            </Button>
          </div>

          <div className="p-6 sm:p-8 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-foreground">نام مشتری / کارفرما *</label>
                <Input
                  placeholder="آقای صادقی — پروژه مسکونی نیاوران"
                  value={newInstall.customerName}
                  onChange={(e) => setNewInstall({ ...newInstall, customerName: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">شماره تماس در محل پروژه</label>
                <Input
                  placeholder="۰۹۱۲..."
                  value={newInstall.contactPhone}
                  onChange={(e) => setNewInstall({ ...newInstall, contactPhone: e.target.value })}
                  className="mt-1.5 h-9 text-xs font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-foreground">آدرس دقیق محل نصب *</label>
                <Input
                  placeholder="تهران، خ شریعتی، بن‌بست یاس، پلاک ۴، طبقه ۳"
                  value={newInstall.projectAddress}
                  onChange={(e) => setNewInstall({ ...newInstall, projectAddress: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">راننده و خودروی حمل</label>
                <Input
                  placeholder="محمدی (وانت نیسان)"
                  value={newInstall.driverName}
                  onChange={(e) => setNewInstall({ ...newInstall, driverName: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">سرپرست تیم نصب</label>
                <Input
                  placeholder="استاد کریمی"
                  value={newInstall.installerLead}
                  onChange={(e) => setNewInstall({ ...newInstall, installerLead: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-muted-foreground block mb-1.5">تاریخ اعزام و نصب (شمسی)</label>
                <JalaliDateInput
                  value={newInstall.scheduledDate}
                  onChange={(val) => setNewInstall({ ...newInstall, scheduledDate: val || "" })}
                />
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setIsAddInstallationOpen(false)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت و انصراف
            </Button>
            <Button
              size="sm"
              disabled={!newInstall.customerName || !newInstall.projectAddress || addInstallationMutation.isPending}
              onClick={() =>
                addInstallationMutation.mutate({
                  ...newInstall,
                  productionOrderId: selectedOrderId || undefined,
                })
              }
              className="gap-2 font-bold text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {addInstallationMutation.isPending ? "در حال ثبت..." : "ثبت حواله و زمان‌بندی"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ۱. میز کار مدرن تمام‌صفحه ثبت سفارش جدید و استعلام (۵ مرحله‌ای با استپر کپسولی) */}
      {isAddOrderOpen && <ModernOrderWizard
        open={isAddOrderOpen}
        onClose={() => setIsAddOrderOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ["production-orders"] });
          refetchMatrix();
        }}
      />}

      {/* ۲. مودال ثبت گیت ورود بار به انبار (محموله جدید GRN) */}
      <Dialog open={isAddInboundOpen} onOpenChange={setIsAddInboundOpen}>
        <DialogContent className="w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddInboundOpen(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت به انبار
              </Button>
              <div className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-teal-600/10 text-teal-600 flex items-center justify-center">
                  <Boxes className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    ثبت گیت ورود بار به انبار (محموله جدید تأمین‌کننده GRN)
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    ثبت بارنامه و خودروی حامل ورق‌های MDF، نوار لبه یا یراق‌آلات قبل از تخلیه در قفسه
                  </DialogDescription>
                </div>
              </div>
            </div>

            <Button
              size="sm"
              disabled={!newInbound.supplierName || createInboundMutation.isPending}
              onClick={() => createInboundMutation.mutate(newInbound)}
              className="bg-teal-600 hover:bg-teal-700 text-white gap-1.5 font-bold shadow-xs text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {createInboundMutation.isPending ? "در حال ثبت..." : "ثبت ورود بار و صدور رسید"}
            </Button>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-foreground">نام تأمین‌کننده / فروشنده کالا *</label>
                <Input
                  placeholder="شرکت پارس نئوپان، بازرگانی چوب آسیا، یراق‌آلات بلوم"
                  value={newInbound.supplierName}
                  onChange={(e) => setNewInbound({ ...newInbound, supplierName: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-foreground">شماره بارنامه رسمی یا فاکتور ورودی</label>
                <Input
                  placeholder="BL-984210 یا شماره حواله تأمین‌کننده"
                  value={newInbound.waybillNumber}
                  onChange={(e) => setNewInbound({ ...newInbound, waybillNumber: e.target.value })}
                  className="mt-1.5 h-9 text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">نام راننده خودروی حمل</label>
                <Input
                  placeholder="محمد رستمی"
                  value={newInbound.driverName}
                  onChange={(e) => setNewInbound({ ...newInbound, driverName: e.target.value })}
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">شماره پلاک خودرو</label>
                <Input
                  placeholder="ایران ۳۳ - ۱۲۳ ج ۴۵"
                  value={newInbound.truckPlate}
                  onChange={(e) => setNewInbound({ ...newInbound, truckPlate: e.target.value })}
                  className="mt-1.5 h-9 text-xs font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-foreground">انبار مقصد تخلیه بار *</label>
                <select
                  value={newInbound.warehouseId}
                  onChange={(e) => setNewInbound({ ...newInbound, warehouseId: e.target.value })}
                  className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
                >
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-muted-foreground">توضیحات و اقلام بارنامه</label>
                <Textarea
                  rows={3}
                  placeholder="۱۲۰ برگ هایگلاس کد ۷۰۲ + ۵ کارتن ریل آرام‌بند ۵۰ سانت + ۲ رول نوار ۲ میل"
                  value={newInbound.notes}
                  onChange={(e) => setNewInbound({ ...newInbound, notes: e.target.value })}
                  className="mt-1.5 text-xs resize-none"
                />
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setIsAddInboundOpen(false)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت و انصراف
            </Button>
            <Button
              size="sm"
              disabled={!newInbound.supplierName || createInboundMutation.isPending}
              onClick={() => createInboundMutation.mutate(newInbound)}
              className="bg-teal-600 hover:bg-teal-700 text-white gap-2 font-bold text-xs shadow-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {createInboundMutation.isPending ? "در حال ثبت..." : "ثبت ورود بار و صدور رسید انبار"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ۳. مودال استعلام متریال و موجودی انبار WMS (MTO Feasibility Check) */}
      <Dialog open={!!feasibilityOrderId} onOpenChange={() => setFeasibilityOrderId(null)}>
        <DialogContent className="w-[96vw] max-w-5xl max-h-[92vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFeasibilityOrderId(null)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-blue-600/10 text-blue-600 flex items-center justify-center">
                  <Boxes className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    استعلام امکان‌سنجی متریال و موجودی انبار WMS
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    تطبیق بلادرنگ قطعات برگه برش سفارش با کالاهای موجود در انبار جهت شروع تولید
                  </DialogDescription>
                </div>
              </div>
            </div>


          </div>

          <div className="p-6 sm:p-8 space-y-6">
            {feasibilityQ.isLoading ? (
              <div className="py-16 text-center text-muted-foreground text-xs">
                در حال استعلام موجودی از انبار...
              </div>
            ) : feasibilityQ.isError ? (
              <button type="button" onClick={() => void feasibilityQ.refetch()}>استعلام موجودی ناموفق بود · تلاش دوباره</button>
            ) : feasibilityQ.data?.feasibilityStatus === "PENDING_SPECIFICATIONS" ? (
              <p className="p-4 text-sm">نیاز متریال هنوز مشخص نیست. اندازه‌ها، اقلام فرمول و واحد مصرف را بررسی کنید.</p>
            ) : feasibilityQ.data ? (
              <div className="flex flex-col gap-4">
                {/* خلاصه و وضعیت کلی تولید */}
                <div
                  className={cn(
                    "p-4 rounded-2xl border flex items-center justify-between",
                    !feasibilityQ.data.hasShortage
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                      : "bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200"
                  )}
                >
                  <div className="flex items-center gap-3">
                    {!feasibilityQ.data.hasShortage ? (
                      <CheckCircle2 className="size-8 text-emerald-600 shrink-0" />
                    ) : (
                      <ShieldAlert className="size-8 text-rose-600 shrink-0" />
                    )}
                    <div>
                      <div className="font-black text-sm">
                        {!feasibilityQ.data.hasShortage
                          ? "موجودی ثبت‌شده برای اقلام فرمول کافی است"
                          : "کسری متریال در انبار — نیاز به تأمین بار"}
                      </div>
                      <div className="text-xs opacity-90 mt-1">
                        {!feasibilityQ.data.hasShortage
                          ? "این مقایسه بر اساس مجموع موجودی ثبت‌شده در انبارهای فعال است."
                          : "پس از دریافت بار، ورود را از طریق فاکتور خرید یا ورود بدون فاکتور ثبت کنید."}
                      </div>
                    </div>
                  </div>

                  <div className="text-left font-mono">
                    <div className="text-[10px] opacity-75">کد سفارش</div>
                    <div className="font-black text-base">{feasibilityQ.data.orderCode}</div>
                  </div>
                </div>

                {/* شاخص‌های ردیفی */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border bg-muted/30 text-center">
                    <div className="text-muted-foreground text-xs font-semibold">کل اقلام موردنیاز</div>
                    <div className="text-lg font-black font-mono mt-1">{toFa(feasibilityQ.data.materials.length)} قلم</div>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-emerald-500/5 text-center border-emerald-500/20">
                    <div className="text-emerald-700 text-xs font-semibold">موجودی کافی در انبار</div>
                    <div className="text-lg font-black font-mono text-emerald-700 mt-1">
                      {toFa(feasibilityQ.data.materials.filter((m) => m.status === "AVAILABLE").length)} قلم
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-rose-500/5 text-center border-rose-500/20">
                    <div className="text-rose-700 text-xs font-semibold">اقلام دارای کسری</div>
                    <div className="text-lg font-black font-mono text-rose-700 mt-1">
                      {toFa(feasibilityQ.data.materials.filter((m) => m.status === "SHORTAGE").length)} قلم
                    </div>
                  </div>
                </div>

                {/* جدول اقلام تفصیلی برگه برش */}
                <div className="rounded-2xl border overflow-hidden shadow-xs">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-muted/70 text-muted-foreground font-semibold border-b">
                      <tr>
                        <th className="p-3">نام متریال / ورق</th>
                        <th className="p-3 text-center">نیاز سفارش</th>
                        <th className="p-3 text-center">موجودی انبار</th>
                        <th className="p-3 text-center">کسری</th>
                        <th className="p-3 text-center">وضعیت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-medium">
                      {feasibilityQ.data.materials.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-muted-foreground">
                            هیچ قطعه برشی برای این سفارش ثبت نشده است. ابتدا در تب «لیست ابعاد برش» قطعات را ثبت نمایید.
                          </td>
                        </tr>
                      ) : (
                        feasibilityQ.data.materials.map((it, idx) => (
                          <tr key={idx} className="hover:bg-muted/30 transition-colors">
                            <td className="p-3 font-bold text-foreground">{it.materialName}</td>
                            <td className="p-3 text-center font-mono font-bold">
                              {toFa(it.requiredQty)} <span className="text-[10px] text-muted-foreground font-normal">{it.unit}</span>
                            </td>
                            <td className="p-3 text-center font-mono font-bold">
                              {toFa(it.stockQty)} <span className="text-[10px] text-muted-foreground font-normal">{it.unit}</span>
                            </td>
                            <td className="p-3 text-center font-mono font-bold text-rose-600">
                              {it.shortageQty > 0 ? `${toFa(it.shortageQty)} ${it.unit}` : "—"}
                            </td>
                            <td className="p-3 text-center">
                              {it.status === "AVAILABLE" ? (
                                <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px]">
                                  کافی
                                </Badge>
                              ) : (
                                <Badge className="bg-rose-500/15 text-rose-700 border-rose-500/30 text-[10px]">
                                  کسری در انبار
                                </Badge>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setFeasibilityOrderId(null)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            {canRecordPurchase && feasibilityOrderId && <Button variant="outline" disabled={reconcile.isPending} onClick={() => reconcile.mutate(feasibilityOrderId)}>تطبیق و ثبت کسری سفارش</Button>}
            {feasibilityOrderId && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  try {
                    const t = await createHardwarePickTask(feasibilityOrderId);
                    toast({
                      title: t.idempotent ? "کار جمع‌آوری قبلاً ارسال شده" : "ارسال به انبار یراق‌آلات",
                      description: "لیست اقلام BOM سفارش در اپ انباردار (کارهای انبار) ظاهر شد.",
                    });
                  } catch (err: any) {
                    toast({ title: "خطا", description: err.message, variant: "destructive" });
                  }
                }}
                className="gap-1.5 text-xs"
              >
                <Boxes className="size-3.5" />
                ارسال لیست جمع‌آوری یراق به اپ انبار
              </Button>
            )}
            {feasibilityQ.data?.hasShortage && <div className="flex flex-wrap gap-2">
              {canRecordPurchase && <Button asChild size="sm"><Link href="/admin/purchases">ثبت فاکتور خرید</Link></Button>}
              <Button asChild size="sm" variant="outline"><Link href="/admin/inventory?tab=operations">ورود بار بدون فاکتور</Link></Button>
            </div>}
          </div>
        </DialogContent>
      </Dialog>

      {/* ۴. مودال ارتقای مرحله کارگاه و تأییدیه */}
      <Dialog open={!!advanceOrderId} onOpenChange={() => setAdvanceOrderId(null)}>
        <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAdvanceOrderId(null)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border" />
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-emerald-600/10 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    ارتقای مرحله سفارش در خط تولید
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    ثبت تأییدیه اپراتور و انتقال قطعات سفارش به ایستگاه کاری بعدی
                  </DialogDescription>
                </div>
              </div>
            </div>

            <Button
              size="sm"
              disabled={!advanceStage || advanceStageMutation.isPending}
              onClick={() => {
                if (advanceOrderId) {
                  advanceStageMutation.mutate({
                    orderId: advanceOrderId,
                    stage: advanceStage,
                    operatorName: advanceOperator,
                    notes: advanceNotes,
                  });
                }
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 font-bold shadow-xs text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {advanceStageMutation.isPending ? "در حال ثبت..." : "تأیید و ارتقا"}
            </Button>
          </div>

          <div className="p-6 sm:p-8 space-y-4">
            <div>
              <label className="text-[11px] font-bold text-foreground">انتخاب مرحله جدید در کارگاه *</label>
              <select
                value={advanceStage}
                onChange={(e) => setAdvanceStage(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-xs font-bold"
              >
                <option value="">انتخاب ایستگاه مسیر سفارش</option>
                {(matrix.find(row => row.id === advanceOrderId)?.customRoute ?? []).map(code => <option key={code} value={code}>{STAGE_CONFIG[code]?.label || code}</option>)}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-foreground">نام اپراتور یا سرپرست ایستگاه *</label>
              <Input
                placeholder="اپراتور اره‌کاری، استاد رحیمی"
                value={advanceOperator}
                onChange={(e) => setAdvanceOperator(e.target.value)}
                className="mt-1.5 h-9 text-xs"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">توضیحات و نکات کنترل کیفیت</label>
              <Textarea
                rows={3}
                placeholder="تأیید ابعاد برش، تست لولا، بدون خط و خش و..."
                value={advanceNotes}
                onChange={(e) => setAdvanceNotes(e.target.value)}
                className="mt-1.5 text-xs resize-none"
              />
            </div>
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setAdvanceOrderId(null)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت و انصراف
            </Button>
            <Button
              size="sm"
              disabled={!advanceStage || advanceStageMutation.isPending}
              onClick={() => {
                if (advanceOrderId) {
                  advanceStageMutation.mutate({
                    orderId: advanceOrderId,
                    stage: advanceStage,
                    operatorName: advanceOperator,
                    notes: advanceNotes,
                  });
                }
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2 font-bold text-xs"
            >
              <CheckCircle2 className="size-3.5" />
              {advanceStageMutation.isPending ? "در حال ثبت..." : "تأیید و ارتقای مرحله سفارش"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ۷. مودال جامع قرارداد مالی، اقساط مرحله‌ای و ثبت وصولی‌ها */}
      <ProjectContractModal
        orderId={contractOrderId}
        open={!!contractOrderId}
        onOpenChange={(open) => !open && setContractOrderId(null)}
      />

      {/* ۸. دیالوگ BOM پارامتریک و محاسبات ابعاد */}
      {dossierId && <ProjectJourneyDetailDialog key={dossierId} open orderId={dossierId} onOpenChange={open => !open && setDossierId(null)} onOpenSendToCustomer={setShareOrder} />}
      {shareOrder && <SendToCustomerDialog open order={shareOrder} onOpenChange={open => !open && setShareOrder(null)} />}
      <ParametricBomDialog
        open={isParametricBomOpen}
        onOpenChange={setIsParametricBomOpen}
        orders={productionOrders as any}
        defaultOrderId={selectedOrderId}
      />

      {/* ۹. دیالوگ پوستر پروژه‌ها و نمایشگاه کارگاهی */}
      <ProjectPostersDialog
        open={isPostersOpen}
        onOpenChange={setIsPostersOpen}
      />

      {/* استودیو هوشمند پردازش، نقشه کار و برش Kardo AI (Test Blum Engine) */}
      <KardoAiStudioModal
        open={Boolean(kardoAiOrderId)}
        onOpenChange={(open) => !open && setKardoAiOrderId(null)}
        order={selectedKardoAiOrder}
        cuttingItems={kardoAiCuttingItems}
        onSyncWithLine={handleSyncKardoAi}
      />

      {/* دیالوگ بهینه‌ساز برش شاخه‌ای ۱بعدی (پروفیل‌ها) */}
      <Dialog open={isLinear1DOpen} onOpenChange={setIsLinear1DOpen}>
        <DialogContent dir="rtl" className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ruler className="size-5 text-blue-600" />
              <span>بهینه‌ساز برش شاخه‌ای ۱بعدی (پروفیل، دستگیره و ریل)</span>
            </DialogTitle>
            <DialogDescription>
              تبدیل ابعاد پروفیل‌های سفارش به نقشه برش شاخه‌ای استاندارد با حداقل دورریز و مصرف پرتی‌های انبار
            </DialogDescription>
          </DialogHeader>
          <LinearOptimizerWorkspace
            orderName={(selectedOrder as any)?.projectTitle || (selectedOrder as any)?.code || "برش شاخه‌ای کارگاه"}
            initialParts={profiles
              .filter((p) => p.itemType === "PROFILE")
              .map((p, idx) => {
                const nums = String(p.dimensions || "").match(/\d+(?:\.\d+)?/g);
                const len = nums && nums.length > 0 ? Math.max(...nums.map(Number)) : 1000;
                return {
                  id: p.id || `prof-${idx}`,
                  name: p.title,
                  lengthMm: len > 0 ? len : 1000,
                  count: Math.max(1, Number(p.quantity) || 1),
                  material: p.title,
                };
              })}
          />
        </DialogContent>
      </Dialog>

      {/* دیالوگ نستینگ اشکال CNC و ناحیه ممنوعه */}
      <Dialog open={isFreeformCncOpen} onOpenChange={setIsFreeformCncOpen}>
        <DialogContent dir="rtl" className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-5 text-purple-600" />
              <span>نستینگ آزاد اشکال CNC، ایمپورت SVG/DXF و ناحیه ممنوعه</span>
            </DialogTitle>
            <DialogDescription>
              چیدمان اشکال منحنی، دایره، قوس، مثلث و L-شکل روی ورق با رعایت فاصله تیغه فرز و خروجی DXF/ZIP
            </DialogDescription>
          </DialogHeader>
          <FreeformNestingWorkspace
            orderName={(selectedOrder as any)?.projectTitle || (selectedOrder as any)?.code || "پروژه CNC کارگاه"}
          />
        </DialogContent>
      </Dialog>

      {/* ۱۰. دیالوگ امضای الکترونیک مشتری در محل نصب */}
      {signatureOrder && (
        <DigitalSignatureDialog
          open={Boolean(signatureOrder)}
          onOpenChange={(open) => !open && setSignatureOrder(null)}
          orderId={signatureOrder.id}
          customerName={signatureOrder.customerName}
          orderCode={signatureOrder.code}
          projectTitle={signatureOrder.projectTitle}
          onSuccess={() => refetchInstallations()}
        />
      )}

      {/* ۱۱. دیالوگ آنالیز بهای تمام‌شده و سود لحظه‌ای سفارش */}
      <JobCostingDialog
        orderId={costingOrderId}
        onClose={() => setCostingOrderId(null)}
      />
      {sheetOrder && <SheetReceiptsDialog order={sheetOrder} onClose={() => setSheetOrder(null)} />}
      {purchaseDeliveryOpen && <PurchaseSheetDeliveryDialog onClose={() => setPurchaseDeliveryOpen(false)} />}

      {/* ۱۱.۵. دیالوگ ثبت تحویل بار به راننده با تفکیک قطعات، کسری و مردودی */}
      <DriverDispatchDialog
        open={Boolean(dispatchInstallation)}
        onOpenChange={(open) => !open && setDispatchInstallation(null)}
        installation={dispatchInstallation}
        onSuccess={() => {
          setDispatchInstallation(null);
          refetchInstallations();
        }}
      />

      {/* ۱۲. دیالوگ تخمین‌گر هوشمند متریال و تطبیق لحظه‌ای انبار پرتی و ورق */}
      <SmartMaterialEstimatorDialog
        open={isSmartEstimatorOpen}
        onOpenChange={setIsSmartEstimatorOpen}
        customerName={(selectedOrder as any)?.customerName || undefined}
        initialMaterial={cuttingItems[0]?.materialType || undefined}
      />

      {offcutAssignItem && selectedOrderId && (
        <OffcutConsumeDialog
          open={Boolean(offcutAssignItem)}
          onOpenChange={(open) => !open && setOffcutAssignItem(null)}
          orderId={selectedOrderId}
          orderLabel={
            selectedOrder
              ? `${selectedOrder.code} — ${selectedOrder.customerName || selectedOrder.projectTitle || "سفارش"}`
              : selectedOrderId
          }
          cuttingItem={{
            id: offcutAssignItem.id,
            partName: offcutAssignItem.partName,
            materialType: offcutAssignItem.materialType,
            grainDirection: (offcutAssignItem.grainDirection as "NONE" | "LENGTHWISE" | "WIDTHWISE") || "NONE",
            thicknessMm: offcutAssignItem.thicknessMm,
            lengthMm: offcutAssignItem.lengthMm,
            widthMm: offcutAssignItem.widthMm,
          }}
          onSuccess={() => {
            setOffcutAssignItem(null);
            refetchCutting();
          }}
        />
      )}

      {/* ۱۳. دیالوگ مدیریت ایستگاه‌های کاری سفارشی و انتساب اپراتورها */}
      <WorkstationsManagementDialog
        open={isWorkstationsOpen}
        onOpenChange={setIsWorkstationsOpen}
      />

      {/* ۱۴. دیالوگ چاپ مجدد بارکد و ثبت دفعات چاپ */}
      <PartBarcodeReprintDialog
        open={!!reprintPartItem}
        onOpenChange={(op) => !op && setReprintPartItem(null)}
        part={reprintPartItem}
        onSuccess={() => refetchCutting()}
      />

      {/* ۱۵. دوربین اسکن سریع بارکد */}
      <MobileBarcodeCameraDialog
        open={isQuickScanOpen}
        onOpenChange={setIsQuickScanOpen}
        onScan={(scanned) => {
          toast({
            title: "بارکد شناسایی شد",
            description: `بارکد «${scanned}» با موفقیت اسکن گردید.`,
          });
          setIsQuickScanOpen(false);
        }}
      />

      {/* ۱۶. مودال استپ کردن و توقف موقت سفارش در خط کارگاه */}
      <Dialog open={isPauseModalOpen} onOpenChange={setIsPauseModalOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-amber-600">
              <Pause className="size-4" />
              <span>استپ و توقف موقت سفارش در خط تولید</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              با استپ کردن سفارش، کلیه ایستگاه‌های کارگاهی (برش، نوار لبه، CNC و مونتاژ) از وضعیت تعلیق سفارش مطلع شده و از پیشبرد آن جلوگیری می‌شود.
            </DialogDescription>
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-3 py-2 text-xs">
              <div className="rounded-lg bg-amber-500/10 p-2.5 border border-amber-500/20 space-y-1">
                <div>کد سفارش: <span className="font-mono font-bold">{selectedOrder.code}</span></div>
                <div>کارفرما: <span className="font-semibold">{selectedOrder.customerName || "—"}</span></div>
                <div>ایستگاه کنونی: <span className="font-semibold text-primary">{selectedOrder.currentStage || "برش"}</span></div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-2xs font-semibold">علت توقف کارگاهی (اختیاری):</Label>
                <Input
                  className="h-8 text-xs"
                  placeholder="مثال: در انتظار تایید رنگ و ابعاد نهایی توسط مشتری..."
                  value={pauseReasonText}
                  onChange={(e) => setPauseReasonText(e.target.value)}
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex gap-2 sm:justify-start">
            <Button
              className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5"
              disabled={pauseMutation.isPending}
              onClick={() => {
                if (selectedOrder) {
                  pauseMutation.mutate({
                    orderId: selectedOrder.id,
                    isPaused: true,
                    reason: pauseReasonText.trim() || undefined,
                  });
                }
              }}
            >
              {pauseMutation.isPending ? <RefreshCw className="size-3.5 animate-spin" /> : <Pause className="size-3.5" />}
              <span>تأیید و استپ کردن سفارش</span>
            </Button>
            <Button variant="outline" className="text-xs font-semibold" onClick={() => setIsPauseModalOpen(false)}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۱۷. مودال بستن و تکمیل سفارش */}
      <Dialog open={isCloseModalOpen} onOpenChange={setIsCloseModalOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="size-4" />
              <span>بستن و تکمیل نهایی سفارش ساخت</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {packingStation ? "تأیید قطعات و ثبت رسید انبار از تبلت ایستگاه آخر انجام می‌شود." : "با تأیید، وضعیت سفارش به تکمیل‌شده تغییر می‌کند و تاریخ پایان ثبت می‌شود."}
            </DialogDescription>
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-3 py-2 text-xs">
              <div className="rounded-lg bg-emerald-500/10 p-2.5 border border-emerald-500/20 space-y-1">
                <div>سفارش: <span className="font-mono font-bold">{selectedOrder.code}</span></div>
                <div>محصول: <span className="font-semibold">{selectedOrder.product?.name || "سفارش کارگاهی"}</span></div>
                <div>کارفرما: <span className="font-semibold">{selectedOrder.customerName || "—"}</span></div>
              </div>

              {!packingStation && <div className="space-y-1.5">
                <Label className="text-2xs font-semibold">یادداشت نهایی و نکات تحویل (اختیاری):</Label>
                <Textarea
                  className="text-xs resize-none h-16"
                  placeholder="مثال: کلیه قطعات بسته‌بندی و تحویل باربری گردید..."
                  value={closeNotesText}
                  onChange={(e) => setCloseNotesText(e.target.value)}
                />
              </div>}
            </div>
          )}

          <DialogFooter className="flex gap-2 sm:justify-start">
            {packingStation && selectedOrder ? <Button asChild>
              <Link href={`/admin/wood-industry/station?station=${encodeURIComponent(packingStation)}&order=${encodeURIComponent(selectedOrder.id)}`}>بررسی قطعات و تأیید بسته‌بندی</Link>
            </Button> : <Button
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5"
              disabled={closeMutation.isPending}
              onClick={() => {
                if (selectedOrder) {
                  closeMutation.mutate({
                    orderId: selectedOrder.id,
                    notes: closeNotesText.trim() || undefined,
                  });
                }
              }}
            >
              {closeMutation.isPending ? <RefreshCw className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
              <span>تأیید و بستن پرونده سفارش</span>
            </Button>}
            <Button variant="outline" className="text-xs font-semibold" onClick={() => setIsCloseModalOpen(false)}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ۱۸. مودال حذف و ابطال سفارش */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-destructive">
              <Trash2 className="size-4" />
              <span>مدیریت حذف و ابطال سفارش ساخت</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              لطفاً نوع عملیات موردنظر برای سفارش را انتخاب فرمایید.
            </DialogDescription>
          </DialogHeader>

          {selectedOrder && (
            <div className="space-y-3 py-2 text-xs">
              <div className="rounded-lg bg-destructive/10 p-2.5 border border-destructive/20 space-y-1">
                <div>کد سفارش: <span className="font-mono font-bold">{selectedOrder.code}</span></div>
                <div>کارفرما: <span className="font-semibold">{selectedOrder.customerName || "—"}</span></div>
              </div>

              <div className="space-y-2 border rounded-lg p-2.5 bg-muted/20">
                <label
                  className={cn(
                    "flex items-start gap-2.5 p-2 rounded-md border cursor-pointer transition-colors",
                    deleteType === "cancel" ? "border-amber-500/50 bg-amber-500/10" : "border-border"
                  )}
                  onClick={() => setDeleteType("cancel")}
                >
                  <input
                    type="radio"
                    name="deleteType"
                    checked={deleteType === "cancel"}
                    onChange={() => setDeleteType("cancel")}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-amber-700 dark:text-amber-400">ابطال رسمی سفارش (پیشنهادی)</div>
                    <div className="text-3xs text-muted-foreground mt-0.5">
                      اطلاعات سفارش و قطعات حفظ می‌شوند اما وضعیت به «ابطال‌شده» تغییر یافته و از صف کارگاه خارج می‌شود.
                    </div>
                  </div>
                </label>

                <label
                  className={cn(
                    "flex items-start gap-2.5 p-2 rounded-md border cursor-pointer transition-colors",
                    deleteType === "hardDelete" ? "border-destructive/50 bg-destructive/10" : "border-border"
                  )}
                  onClick={() => setDeleteType("hardDelete")}
                >
                  <input
                    type="radio"
                    name="deleteType"
                    checked={deleteType === "hardDelete"}
                    onChange={() => setDeleteType("hardDelete")}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-destructive">حذف کامل از دیتابیس (غیرقابل بازگشت)</div>
                    <div className="text-3xs text-muted-foreground mt-0.5">
                      سفارش، قطعات برش، اسکن‌ها و سوابق به طور قطعی از دیتابیس پاک خواهند شد.
                    </div>
                  </div>
                </label>
              </div>

              <div className="space-y-1.5">
                <Label className="text-2xs font-semibold">دلیل ابطال یا حذف (اختیاری):</Label>
                <Input
                  className="h-8 text-xs"
                  placeholder="مثال: لغو قرارداد توسط کارفرما / ثبت اشتباهی..."
                  value={deleteReasonText}
                  onChange={(e) => setDeleteReasonText(e.target.value)}
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex gap-2 sm:justify-start">
            <Button
              className={cn(
                "text-xs font-bold gap-1.5",
                deleteType === "hardDelete" ? "bg-destructive hover:bg-destructive/90 text-white" : "bg-amber-600 hover:bg-amber-700 text-white"
              )}
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (selectedOrder) {
                  deleteMutation.mutate({
                    orderId: selectedOrder.id,
                    hardDelete: deleteType === "hardDelete",
                    reason: deleteReasonText.trim() || undefined,
                  });
                }
              }}
            >
              {deleteMutation.isPending ? <RefreshCw className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
              <span>{deleteType === "hardDelete" ? "حذف قطعی از دیتابیس" : "تأیید ابطال رسمی"}</span>
            </Button>
            <Button variant="outline" className="text-xs font-semibold" onClick={() => setIsDeleteModalOpen(false)}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
