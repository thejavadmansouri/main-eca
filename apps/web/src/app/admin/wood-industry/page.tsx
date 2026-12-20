"use client";

import Link from "next/link";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Boxes,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Compass,
  Cpu,
  Download,
  Factory,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Flame,
  GitBranch,
  HelpCircle,
  Layers,
  MoreHorizontal,
  PackagePlus,
  Pause,
  Play,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Ruler,
  Scissors,
  Search,
  Sparkles,
  Tablet,
  Tag,
  Trash2,
  Truck,
  Users,
  Wrench,
} from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { exportStructuredExcel, printElementAsPdf } from "@/lib/document-export";
import * as woodApi from "@/lib/api";
import {
  addCuttingItem,
  addWoodProfile,
  closeWoodOrder,
  createInboundReceipt,
  createInstallationOrder,
  deleteOrCancelWoodOrder,
  exportCutRiteCsv,
  getAllProjectContracts,
  getComprehensiveProductionMatrix,
  getCuttingList,
  getInboundReceipts,
  getInstallationOrders,
  getPendingReleaseOrders,
  getProductionOrders,
  getWarehouses,
  getWoodProfiles,
  getWoodWorkstations,
  pauseWoodOrder,
  reopenWoodOrder,
  updateOrderCustomRoute,
  verifyInboundReceipt,
} from "@/lib/api";
import { faDate, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  normalizeWorkshopStationCode,
  stationLabelFa,
} from "@/lib/workshop-stations";
import {
  ProdPage,
  ProdCard,
  ProdSection,
  StationChip,
  BigActionButton,
  StatPill,
  ProdEmptyState,
} from "@/components/production";
import { FirstOrderWelcomeCard } from "@/components/wood/order-wizard-guide";
import { KardoAiStudioModal } from "@/components/wood/kardo-ai";
import type { KardoAiOrderAnalysis } from "@/lib/kardo-ai";
import { LinearOptimizerWorkspace } from "@/components/wood/test-blum/LinearOptimizerWorkspace";
import { FreeformNestingWorkspace } from "@/components/wood/test-blum/FreeformNestingWorkspace";
import type { RawPartItem } from "@/components/wood/test-blum/edge-deduction";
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
import { SimpleWorkflowBoard } from "./_components/simple-workflow-board";
import { DefectDossierPanel } from "@/components/wood/defect-dossier-panel";
import { StationMemoryPanel } from "@/components/wood/station-memory-panel";
import {
  OrderProductionTreeMap,
  type TreeMapOrderSummary,
} from "./_components/order-production-tree-map";
import { WorkstationsManagementDialog } from "./_components/workstations-management-dialog";
import { OrderShortageProcurementDialog } from "./_components/order-shortage-procurement-dialog";
import { PartBarcodeReprintDialog } from "@/components/wood/part-barcode-reprint-dialog";
import { ProductSearchSelect } from "@/components/product-search-select";
import { PieceLabel50 } from "@/components/wood/labels/PieceLabel50";
import { print50x50LabelsElement } from "@/components/wood/labels/print-50x50";
import { buildPieceLabelData } from "@/lib/piece-label";
import { DigitalSignatureDialog } from "@/components/wood/digital-signature-dialog";
import { SmartMaterialEstimatorDialog } from "@/components/wood/smart-material-estimator-dialog";
import { MobileBarcodeCameraDialog } from "@/components/wood/mobile-barcode-camera-dialog";
import { ModernOrderWizard } from "@/components/wood/modern-order-wizard";
import {
  OrderDraftsPanel,
  clearActiveWizardSession,
  clearLocalEmergencyDraft,
  readActiveWizardSession,
  readLocalEmergencyDraft,
  writeActiveWizardSession,
  type LocalEmergencyDraftEntry,
} from "@/components/wood/order-drafts-manager";
import { DriverDispatchDialog } from "@/components/wood/driver-dispatch-dialog";
import { OrderWorkshopPdfButtons } from "@/components/wood/order-workshop-pdf-buttons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { useToast } from "@/hooks/use-toast";
import type {
  CuttingListItemRow,
  InstallationOrderRow,
  WoodOrderDraftSummary,
} from "@/lib/types";

type PrimaryTab = "orders" | "live" | "dispatch";
type SecondaryTool =
  | "none"
  | "cnc-queue"
  | "materials"
  | "offcuts"
  | "veneer"
  | "paint"
  | "inbound"
  | "profiles"
  | "contracts"
  | "tools"
  | "reports";

type MaterialSubTab = "offcuts" | "veneer" | "paint" | "inbound" | "profiles";

const PRIMARY_TAB_META: Record<PrimaryTab, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  orders: { label: "سفارش‌ها", icon: ClipboardList },
  live: { label: "کارگاه زنده", icon: Factory },
  dispatch: { label: "بارگیری و نصب", icon: Truck },
};

const SECONDARY_TOOL_LABELS: Record<Exclude<SecondaryTool, "none">, string> = {
  "cnc-queue": "صف برش و سی‌ان‌سی",
  materials: "مواد اولیه و انبار کارگاه",
  offcuts: "انبار پرتی‌های مفید",
  veneer: "انبار رول روکش",
  paint: "اتاق رنگ و ترکیب مواد",
  inbound: "رسید خرید انبار",
  profiles: "پروفیل و شیشه",
  contracts: "قراردادها و تسویه مرحله‌ای",
  tools: "ابزارآلات و دارایی‌ها",
  reports: "گزارش عملکرد کارگاه",
};

const INSTALLATION_STATUS_META: Record<string, { label: string; className: string }> = {
  COMPLETED: {
    label: "نصب و تحویل نهایی",
    className: "border-[#248a3d]/30 bg-[#248a3d]/10 text-[#1d7232]",
  },
  PARTIALLY_DELIVERED: {
    label: "تحویل جزئی (دارای کسری)",
    className: "border-[#d70015]/30 bg-[#d70015]/10 text-[#b80012]",
  },
  LOADED: {
    label: "تحویل راننده",
    className: "border-[#007aff]/30 bg-[#007aff]/10 text-[#005ecb]",
  },
  DISPATCHED: {
    label: "در حال اعزام",
    className: "border-[#007aff]/30 bg-[#007aff]/10 text-[#005ecb]",
  },
  IN_TRANSIT: {
    label: "در مسیر محل مشتری",
    className: "border-[#007aff]/30 bg-[#007aff]/10 text-[#005ecb]",
  },
  INSTALLING: {
    label: "در حال نصب",
    className: "border-[#b25000]/30 bg-[#b25000]/10 text-[#9c4500]",
  },
  SCHEDULED: {
    label: "زمان‌بندی‌شده",
    className: "border-[#007aff]/30 bg-[#007aff]/10 text-[#005ecb]",
  },
};

function resolveDeepLink(rawTab: string | null): {
  primaryTab: PrimaryTab;
  tool: SecondaryTool;
  liveTree: boolean;
  openDrafts?: boolean;
  openWizard?: boolean;
  openBom?: boolean;
  openPricing?: boolean;
  openWorkstations?: boolean;
} {
  const key = (rawTab || "").trim().toLowerCase();
  if (!key || key === "orders" || key === "list") {
    return { primaryTab: "orders", tool: "none", liveTree: false };
  }
  if (key === "drafts") {
    return { primaryTab: "orders", tool: "none", liveTree: false, openDrafts: true };
  }
  if (key === "wizard") {
    return { primaryTab: "orders", tool: "none", liveTree: false, openWizard: true };
  }
  if (key === "live" || key === "workflow" || key === "matrix" || key === "production") {
    return { primaryTab: "live", tool: "none", liveTree: false };
  }
  if (key === "treemap" || key === "floor") {
    return { primaryTab: "live", tool: "none", liveTree: true };
  }
  if (
    key === "dispatch" ||
    key === "installers" ||
    key === "installations" ||
    key === "delivery" ||
    key === "qc" ||
    key === "qc_pack" ||
    key === "load" ||
    key === "inst"
  ) {
    return { primaryTab: "dispatch", tool: "none", liveTree: false };
  }
  if (key === "cnc-queue" || key === "cutting" || key === "catalog") {
    return { primaryTab: "orders", tool: "cnc-queue", liveTree: false };
  }
  if (key === "materials") {
    return { primaryTab: "orders", tool: "materials", liveTree: false };
  }
  if (key === "offcuts") {
    return { primaryTab: "orders", tool: "offcuts", liveTree: false };
  }
  if (key === "veneer") {
    return { primaryTab: "orders", tool: "veneer", liveTree: false };
  }
  if (key === "paint") {
    return { primaryTab: "orders", tool: "paint", liveTree: false };
  }
  if (key === "inbound") {
    return { primaryTab: "orders", tool: "inbound", liveTree: false };
  }
  if (key === "profiles") {
    return { primaryTab: "orders", tool: "profiles", liveTree: false };
  }
  if (key === "contracts") {
    return { primaryTab: "orders", tool: "contracts", liveTree: false };
  }
  if (key === "tools") {
    return { primaryTab: "orders", tool: "tools", liveTree: false };
  }
  if (key === "reports") {
    return { primaryTab: "orders", tool: "reports", liveTree: false };
  }
  if (key === "bom") {
    return { primaryTab: "orders", tool: "none", liveTree: false, openBom: true };
  }
  if (key === "pricing") {
    return { primaryTab: "orders", tool: "none", liveTree: false, openPricing: true };
  }
  if (key === "workstations" || key === "contractors") {
    return { primaryTab: "live", tool: "none", liveTree: false, openWorkstations: true };
  }
  return { primaryTab: "orders", tool: "none", liveTree: false };
}

function isSameLocalDay(iso?: string | null): boolean {
  if (!iso) return false;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return false;
  const now = new Date();
  return (
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate()
  );
}

/** پیش‌نمایش چهار لبه نوار پی‌وی‌سی قطعه */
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
      className="relative size-8 rounded-[6px] bg-[#f5f5f7] dark:bg-[#2c2c2e] flex items-center justify-center p-0.5 border border-dashed border-black/[0.14] dark:border-white/[0.16]"
      title={`طول ۱: ${l1 || "بدون نوار"} | طول ۲: ${l2 || "بدون نوار"} | عرض ۱: ${w1 || "بدون نوار"} | عرض ۲: ${w2 || "بدون نوار"}`}
    >
      <span className={cn("absolute top-0 inset-x-0 h-[2px] rounded-full", isL1 ? "bg-[#b25000]" : "bg-transparent")} />
      <span className={cn("absolute bottom-0 inset-x-0 h-[2px] rounded-full", isL2 ? "bg-[#b25000]" : "bg-transparent")} />
      <span className={cn("absolute right-0 inset-y-0 w-[2px] rounded-full", isW1 ? "bg-[#007aff]" : "bg-transparent")} />
      <span className={cn("absolute left-0 inset-y-0 w-[2px] rounded-full", isW2 ? "bg-[#007aff]" : "bg-transparent")} />
      <span className="text-[12px] font-mono text-[#6e6e73] select-none">•</span>
    </div>
  );
}

export default function WoodIndustryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentUser = useAuthStore((s) => s.user);
  const canAuthorizeRelease = currentUser?.role === "ADMIN" || currentUser?.role === "MANAGER";
  const canRecordPurchase = useAuthStore((state) => state.hasRole("ADMIN", "MANAGER"));

  const initialResolved = resolveDeepLink(searchParams?.get("tab") ?? null);

  const staffOptionsQ = useQuery({
    queryKey: ["wood-industry-staff-options", currentUser?.id],
    enabled: Boolean(currentUser),
    queryFn: async () => {
      try {
        const fn = (woodApi as Record<string, unknown>).getStaffOptions;
        return typeof fn === "function"
          ? ((await fn()) as Awaited<ReturnType<typeof woodApi.getStaffOptions>>)
          : [];
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const availableWorkshopUsers = React.useMemo(
    () =>
      (staffOptionsQ.data ?? []).map((u) => ({
        id: u.id,
        fullName: u.fullName || u.username,
        role: u.role,
      })),
    [staffOptionsQ.data],
  );
  const [primaryTab, setPrimaryTab] = React.useState<PrimaryTab>(initialResolved.primaryTab);
  const [activeTool, setActiveTool] = React.useState<SecondaryTool>(initialResolved.tool);
  const [showTreeMap, setShowTreeMap] = React.useState<boolean>(initialResolved.liveTree);
  const [materialSubTab, setMaterialSubTab] = React.useState<MaterialSubTab>("offcuts");

  const [ordersFilter, setOrdersFilter] = React.useState<"ALL" | "TODAY" | "ACTIVE" | "PAUSED" | "COMPLETED" | "DRAFTS">(
    initialResolved.openDrafts ? "DRAFTS" : "ALL",
  );
  const [ordersSearch, setOrdersSearch] = React.useState(() => searchParams?.get("search") ?? "");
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
  const undoDraftTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [localEmergencyDraft, setLocalEmergencyDraft] = React.useState<LocalEmergencyDraftEntry | null>(null);
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>("");
  const [cuttingSearch, setCuttingSearch] = React.useState("");

  // مودال‌ها
  const [dossierId, setDossierId] = React.useState<string | null>(null);
  const [shareOrder, setShareOrder] = React.useState<any>(null);
  const [costingOrderId, setCostingOrderId] = React.useState<string | null>(null);
  const [sheetOrder, setSheetOrder] = React.useState<{ id: string; code: string } | null>(null);
  const [shortageOrder, setShortageOrder] = React.useState<{
    id: string;
    code?: string | null;
    customerName?: string | null;
    status?: string | null;
  } | null>(null);
  const [purchaseDeliveryOpen, setPurchaseDeliveryOpen] = React.useState(false);
  const [isWorkstationsOpen, setIsWorkstationsOpen] = React.useState(false);
  const [workstationsInitialStationCode, setWorkstationsInitialStationCode] = React.useState<string | null>(null);
  const [reprintPartItem, setReprintPartItem] = React.useState<CuttingListItemRow | null>(null);
  const [isQuickScanOpen, setIsQuickScanOpen] = React.useState(false);
  const [contractOrderId, setContractOrderId] = React.useState<string | null>(null);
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
  const [signatureOrder, setSignatureOrder] = React.useState<{
    id: string;
    code: string;
    customerName?: string;
    projectTitle?: string;
  } | null>(null);
  const [dispatchInstallation, setDispatchInstallation] = React.useState<InstallationOrderRow | null>(null);
  const [kardoAiOrderId, setKardoAiOrderId] = React.useState<string | null>(null);

  const [isPauseModalOpen, setIsPauseModalOpen] = React.useState(false);
  const [pauseReasonText, setPauseReasonText] = React.useState("");
  const [isCloseModalOpen, setIsCloseModalOpen] = React.useState(false);
  const [closeNotesText, setCloseNotesText] = React.useState("");
  const [isDeleteModalOpen, setIsDeleteModalOpen] = React.useState(false);
  const [deleteType, setDeleteType] = React.useState<"cancel" | "hardDelete">("cancel");
  const [deleteReasonText, setDeleteReasonText] = React.useState("");

  const [selectedLabelItem, setSelectedLabelItem] = React.useState<CuttingListItemRow | null>(null);
  const [offcutAssignItem, setOffcutAssignItem] = React.useState<CuttingListItemRow | null>(null);
  const cuttingListPrintRef = React.useRef<HTMLDivElement>(null);
  const supplierFormPrintRef = React.useRef<HTMLDivElement>(null);
  const labelPrintRef = React.useRef<HTMLDivElement>(null);

  const [newInbound, setNewInbound] = React.useState({
    supplierName: "",
    driverName: "",
    truckPlate: "",
    waybillNumber: "",
    warehouseId: "",
    notes: "",
  });
  const [newInboundItems, setNewInboundItems] = React.useState<
    Array<{ productId?: string; name: string; quantity: number; unit?: string }>
  >([]);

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

  const [newProfile, setNewProfile] = React.useState({
    itemType: "GLASS",
    title: "",
    dimensions: "1800x450 mm",
    quantity: 1,
    unit: "جام",
    supplierName: "",
    notes: "",
  });

  const [newInstall, setNewInstall] = React.useState({
    customerName: "",
    contactPhone: "",
    projectAddress: "",
    driverName: "",
    installerLead: "",
    scheduledDate: new Date().toISOString().split("T")[0],
  });

  // تغییر تب اصلی / ابزار و همگام‌سازی URL
  const selectPrimaryTab = React.useCallback(
    (tab: PrimaryTab, opts?: { tree?: boolean }) => {
      setPrimaryTab(tab);
      setActiveTool("none");
      if (tab === "live") {
        setShowTreeMap(Boolean(opts?.tree));
      } else {
        setShowTreeMap(false);
      }
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("tab", tab === "live" && opts?.tree ? "treemap" : tab);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const selectSecondaryTool = React.useCallback(
    (tool: Exclude<SecondaryTool, "none">) => {
      setActiveTool(tool);
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("tab", tool);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // کوئری‌های پایه با کش و پولینگ متعادل (۲۰ ثانیه فقط در تب فعال)
  const {
    data: productionOrders = [],
    isLoading: isOrdersLoading,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: ["production-orders"],
    queryFn: () => getProductionOrders(),
    staleTime: 15_000,
    refetchInterval: activeTool === "none" && primaryTab === "orders" ? 20_000 : false,
    refetchIntervalInBackground: false,
  });

  const {
    data: matrix = [],
    isLoading: isLoadingMatrix,
    isError: matrixError,
    isFetching: isFetchingMatrix,
    refetch: refetchMatrix,
  } = useQuery({
    queryKey: ["production-matrix"],
    queryFn: getComprehensiveProductionMatrix,
    staleTime: 15_000,
    refetchInterval: primaryTab === "live" || primaryTab === "dispatch" ? 20_000 : false,
    refetchIntervalInBackground: false,
  });

  const {
    data: woodWorkstations = [],
    isFetching: isFetchingWorkstations,
    refetch: refetchWorkstations,
  } = useQuery({
    queryKey: ["wood-workstations"],
    queryFn: () => getWoodWorkstations(),
    staleTime: 30_000,
  });

  const pendingRelease = useQuery({
    queryKey: ["workshop-pending-orders"],
    queryFn: getPendingReleaseOrders,
    enabled: canAuthorizeRelease,
    staleTime: 15_000,
    refetchInterval: primaryTab === "orders" || primaryTab === "live" ? 20_000 : false,
    refetchIntervalInBackground: false,
  });

  const draftApi = React.useMemo(() => {
    const safeGet = <T extends (...args: any[]) => any>(name: keyof typeof woodApi): T | null => {
      try {
        const fn = (woodApi as any)[name];
        return typeof fn === "function" ? (fn as T) : null;
      } catch {
        return null;
      }
    };
    return {
      list: safeGet<typeof woodApi.getWoodOrderDrafts>("getWoodOrderDrafts"),
      remove: safeGet<typeof woodApi.deleteWoodOrderDraft>("deleteWoodOrderDraft"),
      updateMeta: safeGet<typeof woodApi.updateWoodOrderDraftMeta>("updateWoodOrderDraftMeta"),
      duplicate: safeGet<typeof woodApi.duplicateWoodOrderDraft>("duplicateWoodOrderDraft"),
      restore: safeGet<typeof woodApi.restoreWoodOrderDraft>("restoreWoodOrderDraft"),
      bulkDelete: safeGet<typeof woodApi.bulkDeleteWoodOrderDrafts>("bulkDeleteWoodOrderDrafts"),
      bulkRestore: safeGet<typeof woodApi.bulkRestoreWoodOrderDrafts>("bulkRestoreWoodOrderDrafts"),
    };
  }, []);

  const draftsQuery = useQuery({
    queryKey: ["wood-order-drafts"],
    queryFn: async () => {
      if (!draftApi.list) return [] as WoodOrderDraftSummary[];
      try {
        return await draftApi.list();
      } catch {
        return [] as WoodOrderDraftSummary[];
      }
    },
    enabled: Boolean(draftApi.list),
    staleTime: 15_000,
    retry: false,
  });

  React.useEffect(() => {
    setLocalEmergencyDraft(readLocalEmergencyDraft("new", currentUser?.id));
  }, [currentUser?.id, isAddOrderOpen, ordersFilter]);

  const serverDrafts = draftsQuery.data ?? [];
  const totalDraftsCount = React.useMemo(() => {
    const manualCount = serverDrafts.filter((d) => !d.isAutoSave).length;
    const hasServerAuto = serverDrafts.some((d) => d.isAutoSave);
    return manualCount + (hasServerAuto || Boolean(localEmergencyDraft) ? 1 : 0);
  }, [serverDrafts, localEmergencyDraft]);

  const openFreshNewOrderWizard = () => {
    setResumeDraftId(null);
    setResumeLocalDraftPayload(null);
    setIsAddOrderOpen(true);
    writeActiveWizardSession(
      "wood-industry",
      {
        open: true,
        draftId: null,
        scopeKey: "new",
        updatedAt: new Date().toISOString(),
      },
      currentUser?.id,
    );
  };

  const syncOrdersFilterToUrl = React.useCallback(
    (nextFilter: "ALL" | "TODAY" | "ACTIVE" | "PAUSED" | "COMPLETED" | "DRAFTS") => {
      setOrdersFilter(nextFilter);
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      if (nextFilter === "DRAFTS") {
        params.set("tab", "drafts");
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      } else if (params.get("tab")?.toLowerCase() === "drafts") {
        params.set("tab", "orders");
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      }
    },
    [pathname, router, searchParams],
  );

  const handleOpenDraftsSection = () => {
    setPrimaryTab("orders");
    setActiveTool("none");
    setShowTreeMap(false);
    syncOrdersFilterToUrl("DRAFTS");
  };

  const handleResumeServerDraftFromPage = (draft: WoodOrderDraftSummary) => {
    setResumeLocalDraftPayload(null);
    setResumeDraftId(draft.id);
    setIsAddOrderOpen(true);
    writeActiveWizardSession(
      "wood-industry",
      {
        open: true,
        draftId: draft.isAutoSave ? null : draft.id,
        scopeKey: "new",
        updatedAt: new Date().toISOString(),
      },
      currentUser?.id,
    );
  };

  const handleResumeLocalDraftFromPage = (localDraft: LocalEmergencyDraftEntry) => {
    setResumeDraftId(null);
    setResumeLocalDraftPayload(localDraft.payload);
    setIsAddOrderOpen(true);
    const linkedId =
      typeof localDraft.payload?.activeDraftId === "string" &&
      localDraft.payload.activeDraftId.trim()
        ? localDraft.payload.activeDraftId.trim()
        : null;
    writeActiveWizardSession(
      "wood-industry",
      {
        open: true,
        draftId: linkedId,
        scopeKey: localDraft.scopeKey || "new",
        updatedAt: new Date().toISOString(),
      },
      currentUser?.id,
    );
  };

  const restoredWizardSessionUserRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const userScope = currentUser?.id || "anon";
    if (restoredWizardSessionUserRef.current === userScope) return;
    restoredWizardSessionUserRef.current = userScope;

    const session = readActiveWizardSession("wood-industry", currentUser?.id);
    if (!session?.open || isAddOrderOpen) return;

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
      setIsAddOrderOpen(true);
      return;
    }
    if (session.draftId) {
      setResumeLocalDraftPayload(null);
      setResumeDraftId(session.draftId);
      setIsAddOrderOpen(true);
      return;
    }
    setResumeDraftId(null);
    setResumeLocalDraftPayload(null);
    setIsAddOrderOpen(true);
  }, [currentUser?.id, isAddOrderOpen]);

  const triggerUndoDraftBanner = React.useCallback((label: string, ids: string[]) => {
    if (undoDraftTimerRef.current) clearTimeout(undoDraftTimerRef.current);
    setUndoDraftState({ label, ids });
    undoDraftTimerRef.current = setTimeout(() => {
      setUndoDraftState(null);
    }, 8000);
  }, []);

  React.useEffect(() => {
    return () => {
      if (undoDraftTimerRef.current) clearTimeout(undoDraftTimerRef.current);
    };
  }, []);

  const handleDeleteServerDraftFromPage = async (draft: WoodOrderDraftSummary) => {
    if (!draftApi.remove) return;
    setPendingDeleteDraftId(draft.id);
    try {
      await draftApi.remove(draft.id);
      if (draft.isAutoSave) {
        clearLocalEmergencyDraft("new", currentUser?.id);
        setLocalEmergencyDraft(null);
      } else if (draftApi.restore) {
        triggerUndoDraftBanner(`پیش‌نویس «${draft.title}» حذف شد.`, [draft.id]);
      }
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast({
        title: "پیش‌نویس حذف شد",
        description: `پیش‌نویس «${draft.title}» با موفقیت حذف گردید.`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطا در حذف پیش‌نویس",
        description: err?.message || "حذف پیش‌نویس انجام نشد.",
      });
    } finally {
      setPendingDeleteDraftId(null);
    }
  };

  const handleUpdateDraftMetaFromPage = async (
    draft: WoodOrderDraftSummary,
    patch: { title?: string; handoverNote?: string },
  ) => {
    if (!draftApi.updateMeta) return;
    setPendingMetaDraftId(draft.id);
    try {
      const updated = await draftApi.updateMeta(draft.id, {
        ...patch,
        ...(typeof draft.revision === "number" ? { expectedRevision: draft.revision } : {}),
      });
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast({
        title: "مشخصات پیش‌نویس ذخیره شد",
        description: `پیش‌نویس «${updated.title}» بروزرسانی شد.`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطا در ویرایش پیش‌نویس",
        description: err?.message || "بروزرسانی انجام نشد.",
      });
    } finally {
      setPendingMetaDraftId(null);
    }
  };

  const handleDuplicateDraftFromPage = async (draft: WoodOrderDraftSummary) => {
    if (!draftApi.duplicate) return;
    setPendingDuplicateDraftId(draft.id);
    try {
      const copy = await draftApi.duplicate(draft.id);
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast({
        title: "پیش‌نویس کپی شد",
        description: `نسخه جدید «${copy.title}» آماده ویرایش است.`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطا در کپی پیش‌نویس",
        description: err?.message || "کپی پیش‌نویس انجام نشد.",
      });
    } finally {
      setPendingDuplicateDraftId(null);
    }
  };

  const handleBulkDeleteDraftsFromPage = async (ids: string[]) => {
    if (!draftApi.bulkDelete || ids.length === 0) return;
    setIsBulkDeletingDrafts(true);
    try {
      const res = await draftApi.bulkDelete(ids);
      if (res.deletedIds.length > 0 && draftApi.bulkRestore) {
        triggerUndoDraftBanner(`${toFa(res.deletedCount)} پیش‌نویس حذف شدند.`, res.deletedIds);
      }
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast({
        title: "حذف گروهی انجام شد",
        description: `${toFa(res.deletedCount)} پیش‌نویس حذف شد.`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطا در حذف گروهی",
        description: err?.message || "حذف گروهی انجام نشد.",
      });
    } finally {
      setIsBulkDeletingDrafts(false);
    }
  };

  const handleUndoDraftFromPage = async () => {
    if (!undoDraftState) return;
    const { ids } = undoDraftState;
    try {
      if (ids.length === 1 && draftApi.restore) {
        await draftApi.restore(ids[0]!);
      } else if (ids.length > 0 && draftApi.bulkRestore) {
        await draftApi.bulkRestore(ids);
      }
      setUndoDraftState(null);
      await queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
      toast({ title: "پیش‌نویس‌ها بازگردانی شدند" });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطا در بازگردانی",
        description: err?.message || "بازگردانی پیش‌نویس انجام نشد.",
      });
    }
  };

  const handleDeleteLocalDraftFromPage = (localDraft: LocalEmergencyDraftEntry) => {
    try {
      window.localStorage.removeItem(localDraft.storageKey);
    } catch {}
    clearLocalEmergencyDraft("new", currentUser?.id);
    setLocalEmergencyDraft(null);
    toast({
      title: "پیش‌نویس مرورگر حذف شد",
      description: "ذخیره موقت مرورگر پاک شد.",
    });
  };

  // کوئری‌های تنبل (Lazy): فقط هنگام نیاز واکشی می‌شوند
  const needsWarehouses =
    activeTool === "inbound" || activeTool === "materials" || isAddInboundOpen;
  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses", "active"],
    queryFn: () => getWarehouses(),
    enabled: needsWarehouses,
    staleTime: 60_000,
  });

  const needsInbound =
    activeTool === "inbound" ||
    (activeTool === "materials" && materialSubTab === "inbound");
  const { data: inboundReceipts = [], refetch: refetchInbound } = useQuery({
    queryKey: ["inbound-receipts"],
    queryFn: () => getInboundReceipts(),
    enabled: needsInbound,
    staleTime: 15_000,
  });

  // قراردادها کاملاً تنبل: فقط وقتی کاربر تب قراردادها را باز کرد
  const { data: allContracts = [], refetch: refetchContracts } = useQuery({
    queryKey: ["project-contracts"],
    queryFn: () => getAllProjectContracts(),
    enabled: activeTool === "contracts",
    staleTime: 15_000,
  });

  const needsCutting =
    activeTool === "cnc-queue" || Boolean(kardoAiOrderId) || isCloseModalOpen;
  const {
    data: cuttingItems = [],
    refetch: refetchCutting,
  } = useQuery({
    queryKey: ["cutting-list", selectedOrderId],
    queryFn: () =>
      selectedOrderId ? getCuttingList(selectedOrderId) : Promise.resolve([]),
    enabled: Boolean(selectedOrderId) && needsCutting,
    staleTime: 15_000,
  });

  const needsProfiles =
    activeTool === "profiles" ||
    (activeTool === "materials" && materialSubTab === "profiles");
  const { data: profiles = [] } = useQuery({
    queryKey: ["wood-profiles", selectedOrderId],
    queryFn: () =>
      selectedOrderId ? getWoodProfiles(selectedOrderId) : Promise.resolve([]),
    enabled: Boolean(selectedOrderId) && needsProfiles,
    staleTime: 15_000,
  });

  const {
    data: installations = [],
    refetch: refetchInstallations,
  } = useQuery({
    queryKey: ["wood-installations"],
    queryFn: getInstallationOrders,
    enabled: primaryTab === "dispatch" && activeTool === "none",
    staleTime: 15_000,
  });

  // راهنمای اولین سفارش فقط وقتی کارگاه هیچ سفارشی ندارد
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

  // همگام‌سازی پارامترهای آدرس (Deep Links)
  const lastHandledSearchRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const qsKey = searchParams?.toString() ?? "";
    if (lastHandledSearchRef.current === qsKey) return;
    lastHandledSearchRef.current = qsKey;

    const orderId = searchParams?.get("order");
    const targetTab = searchParams?.get("tab");
    const resolved = resolveDeepLink(targetTab);
    setPrimaryTab(resolved.primaryTab);
    setActiveTool(resolved.tool);
    setShowTreeMap(resolved.liveTree);
    if (resolved.tool === "materials") {
      setMaterialSubTab("offcuts");
    }
    if (resolved.openDrafts) setOrdersFilter("DRAFTS");
    if (resolved.openWizard) openFreshNewOrderWizard();
    if (resolved.openBom) setIsParametricBomOpen(true);
    if (resolved.openPricing) setIsSmartEstimatorOpen(true);
    if (resolved.openWorkstations) setIsWorkstationsOpen(true);

    if (orderId) {
      setSelectedOrderId(orderId);
      if (searchParams?.get("contract") === "1" || searchParams?.get("action") === "contract") {
        setContractOrderId(orderId);
      }
      if (searchParams?.get("sheet") === "1" || searchParams?.get("action") === "sheet") {
        const found = productionOrders.find((o) => o.id === orderId);
        setSheetOrder({ id: orderId, code: found?.code || "سفارش" });
      }
    }
    if (searchParams?.get("newOrder") === "1" || searchParams?.get("newOrder") === "true") {
      setIsAddOrderOpen(true);
    }
  }, [searchParams, productionOrders]);

  React.useEffect(() => {
    if (!searchParams?.get("order") && productionOrders.length > 0 && !selectedOrderId) {
      setSelectedOrderId(productionOrders[0].id);
    }
  }, [productionOrders, selectedOrderId, searchParams]);

  React.useEffect(() => {
    if (warehouses.length > 0 && !newInbound.warehouseId) {
      setNewInbound((prev) => ({ ...prev, warehouseId: warehouses[0].id }));
    }
  }, [warehouses, newInbound.warehouseId]);

  const treeMapOrders = React.useMemo<TreeMapOrderSummary[]>(() => {
    if (matrix && matrix.length > 0) {
      return matrix.map((m) => {
        const isDelayed = Boolean(
          (m.status !== "COMPLETED" &&
            m.status !== "CANCELLED" &&
            m.dueDate &&
            new Date(m.dueDate) < new Date()) ||
            (m as any).isDelayed,
        );
        return {
          id: m.id,
          code: m.code,
          customerName: m.customerName || m.customer?.fullName || null,
          projectTitle: m.projectTitle || m.productName || null,
          productName: m.productName || null,
          dueDate: m.dueDate || null,
          status: m.status,
          currentStage: m.currentStage || null,
          totalParts: m.totalParts || m.targetQuantity || 0,
          progressPercent: m.progressPercent ?? 0,
          customRoute: m.customRoute ?? null,
          isDelayed,
          customer: m.customer ? { fullName: m.customer.fullName } : null,
        };
      });
    }
    return productionOrders.map((p) => ({
      id: p.id,
      code: p.code,
      customerName: p.customerName || p.customer?.fullName || null,
      projectTitle: p.projectTitle || p.product?.name || null,
      productName: p.product?.name || null,
      dueDate: p.dueDate || null,
      status: p.status,
      currentStage: p.currentStage || null,
      totalParts: p.targetQuantity || 0,
      progressPercent: p.progressPercent ?? 0,
      customRoute: p.customRoute ?? null,
      isDelayed: Boolean(p.isDelayed),
      customer: p.customer ? { fullName: p.customer.fullName } : null,
    }));
  }, [matrix, productionOrders]);

  const handleRefreshAll = () => {
    void refetchMatrix();
    void refetchOrders();
    void refetchWorkstations();
    if (primaryTab === "dispatch") void refetchInstallations();
    if (activeTool === "contracts") void refetchContracts();
    if (needsInbound) void refetchInbound();
    if (needsCutting) void refetchCutting();
  };

  const openKardoAiFor = (preferredOrderId?: string) => {
    const resolvedId = preferredOrderId || matrix[0]?.id || productionOrders[0]?.id;
    if (!resolvedId) {
      toast({
        title: "هنوز سفارشی ثبت نشده است",
        description: "ابتدا یک سفارش جدید ثبت کنید تا دستیار هوشمند آن را بررسی کند.",
      });
      return;
    }
    setKardoAiOrderId(resolvedId);
  };

  const selectedKardoAiOrder = React.useMemo(() => {
    if (!kardoAiOrderId) return null;
    const fromMatrix = matrix.find(
      (m) => m.id === kardoAiOrderId || m.code === kardoAiOrderId,
    );
    if (fromMatrix) {
      return {
        id: fromMatrix.id,
        code: fromMatrix.code,
        customerName: fromMatrix.customerName || fromMatrix.customer?.fullName,
        projectTitle: fromMatrix.projectTitle,
        productName: fromMatrix.productName,
      };
    }
    const fromProd = productionOrders.find(
      (p) => p.id === kardoAiOrderId || p.code === kardoAiOrderId,
    );
    if (fromProd) {
      return {
        id: fromProd.id,
        code: fromProd.code,
        customerName:
          (fromProd as any).customer?.fullName ||
          (fromProd as any).customerName ||
          `سفارش ${fromProd.code}`,
        projectTitle: (fromProd as any).projectTitle || "پروژه کارگاهی",
        productName: (fromProd as any).product?.name || "کابینت",
      };
    }
    return null;
  }, [kardoAiOrderId, matrix, productionOrders]);

  const kardoAiCuttingItems = React.useMemo(() => {
    if (!kardoAiOrderId) return cuttingItems;
    const filtered = cuttingItems.filter(
      (it) =>
        it.productionOrderId === kardoAiOrderId ||
        (it as any).orderCode === kardoAiOrderId,
    );
    return filtered.length > 0 ? filtered : cuttingItems;
  }, [kardoAiOrderId, cuttingItems]);

  const handleSyncKardoAi = async (analysis: KardoAiOrderAnalysis) => {
    try {
      if (analysis.orderId) {
        await updateOrderCustomRoute(analysis.orderId, {
          customRoute: analysis.activeWorkstations,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-workstations"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      toast({
        title: "مسیر ساخت با دستیار هوشمند هماهنگ شد",
        description: `مسیر تولید با ${toFa(analysis.activeWorkstations.length)} ایستگاه کاری ذخیره شد.`,
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "خطا در همگام‌سازی مسیر",
        description: e?.message || "امکان ذخیره مسیر جدید وجود ندارد.",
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
      toast({
        title: "فایل برش دانلود شد",
        description: "فایل بهینه‌ساز برش دستگاه کات آماده شد.",
      });
    } catch (err: any) {
      toast({ variant: "destructive", title: "خطا در خروجی برش", description: err.message });
    }
  }

  // میوتیشن‌ها
  const createInboundMutation = useMutation({
    mutationFn: (body: any) => createInboundReceipt(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-receipts"] });
      setIsAddInboundOpen(false);
      toast({
        title: "رسید خرید انبار ثبت شد",
        description: "بارنامه با موفقیت در ورودی انبار ثبت شد.",
      });
      setNewInbound({
        supplierName: "",
        driverName: "",
        truckPlate: "",
        waybillNumber: "",
        warehouseId: warehouses[0]?.id || "",
        notes: "",
      });
      setNewInboundItems([]);
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت رسید خرید",
        description: err?.message || "ثبت رسید انجام نشد.",
      });
    },
  });

  const verifyInboundMutation = useMutation({
    mutationFn: (body: { id: string; status: "VERIFIED" | "REJECTED"; verifiedBy: string }) =>
      verifyInboundReceipt(body.id, { status: body.status, verifiedBy: body.verifiedBy }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-receipts"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      toast({
        title: "تأییدیه بارنامه ثبت شد",
        description: "وضعیت بارنامه با موفقیت به‌روزرسانی شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در تأیید رسید",
        description: err?.message || "تغییر وضعیت رسید انجام نشد.",
      });
    },
  });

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

  const addInstallationMutation = useMutation({
    mutationFn: (body: any) => createInstallationOrder(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-installations"] });
      queryClient.invalidateQueries({ queryKey: ["installations"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      setIsAddInstallationOpen(false);
    },
  });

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
          ? "سفارش موقتاً متوقف شد و از صف فعال کارگاه کنار رفت."
          : "سفارش به صف فعال کارگاه بازگشت.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در تغییر وضعیت توقف",
        description: err?.message || "امکان تغییر وضعیت وجود ندارد.",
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
        title: "سفارش تکمیل و بسته شد",
        description: "پرونده سفارش به وضعیت تکمیل‌شده تغییر کرد.",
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
        title: "سفارش دوباره باز شد",
        description: "سفارش به جریان کارگاه بازگشت.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در بازگشایی سفارش",
        description: err?.message || "امکان بازگشایی وجود ندارد.",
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
        setSelectedOrderId(remaining[0]?.id || "");
      }
      toast({
        title: vars.hardDelete ? "سفارش حذف شد" : "سفارش لغو گردید",
        description: data?.message || "عملیات با موفقیت انجام شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در حذف یا لغو سفارش",
        description: err?.message || "امکان انجام این عملیات وجود ندارد.",
      });
    },
  });

  const selectedOrder = productionOrders.find((o) => o.id === selectedOrderId);
  const packingStation = cuttingItems.length ? selectedOrder?.customRoute?.at(-1) : undefined;

  const freeformOrderParts = React.useMemo<RawPartItem[] | undefined>(() => {
    if (!selectedOrderId) return undefined;
    return cuttingItems.map((item, idx) => ({
      id: item.id || `cutting-part-${idx + 1}`,
      baseId: item.id || `cutting-part-${idx + 1}`,
      name: item.partName || `قطعه ${idx + 1}`,
      width: Number(item.widthMm) || 0,
      height: Number(item.lengthMm) || 0,
      length: Number(item.lengthMm) || 0,
      thickness: Number(item.thicknessMm) || 16,
      count: Math.max(1, Number(item.quantity) || 1),
      quantity: Math.max(1, Number(item.quantity) || 1),
      material: item.materialType,
      allowRotation: item.grainDirection === "NONE",
      grain:
        item.grainDirection === "LENGTHWISE"
          ? "VERTICAL"
          : item.grainDirection === "WIDTHWISE"
            ? "HORIZONTAL"
            : "NONE",
      barcode: item.barcode,
      notes: item.notes || undefined,
      designSnapshot: item.designSnapshot ?? undefined,
    }));
  }, [selectedOrderId, cuttingItems]);

  // لیست ترکیبی سفارش‌ها برای تب «سفارش‌ها»
  const unifiedOrders = React.useMemo(() => {
    const matrixById = new Map(matrix.map((m) => [m.id, m]));
    const seen = new Set<string>();
    const rows: Array<{
      id: string;
      code: string;
      customerName: string;
      endClientName?: string | null;
      projectTitle: string;
      productName: string;
      currentStage: string | null;
      status: string;
      isPaused?: boolean;
      isDelayed?: boolean;
      progressPercent: number;
      targetQuantity: number;
      totalParts: number;
      dueDate?: string | null;
      assignedInstaller?: string | null;
      hasReferrer: boolean;
      referrerName?: string | null;
      createdAt?: string | null;
      actualEndDate?: string | null;
    }> = [];

    for (const p of productionOrders) {
      seen.add(p.id);
      const m = matrixById.get(p.id);
      const customerName =
        m?.customer?.fullName ||
        m?.customerName ||
        p.customer?.fullName ||
        p.customerName ||
        "مشتری";
      const referrerName =
        m?.referrer?.fullName ||
        (p as any).referrer?.fullName ||
        null;
      rows.push({
        id: p.id,
        code: p.code,
        customerName,
        endClientName: m?.endClientName ?? null,
        projectTitle: m?.projectTitle || p.projectTitle || p.product?.name || "سفارش ساخت",
        productName: m?.productName || p.product?.name || "کابینت و صنایع چوب",
        currentStage: m?.currentStage || p.currentStage || "SAW",
        status: p.status,
        isPaused: Boolean(p.isPaused),
        isDelayed: Boolean(
          (p.status !== "COMPLETED" &&
            p.status !== "CANCELLED" &&
            (m?.dueDate || p.dueDate) &&
            new Date(m?.dueDate || p.dueDate!) < new Date()) ||
            p.isDelayed ||
            (m as any)?.isDelayed,
        ),
        progressPercent: m?.progressPercent ?? p.progressPercent ?? 0,
        targetQuantity: m?.targetQuantity ?? p.targetQuantity ?? 1,
        totalParts: m?.totalParts ?? 0,
        dueDate: m?.dueDate ?? p.dueDate ?? null,
        assignedInstaller: m?.assignedInstaller ?? (p as any).assignedInstaller ?? null,
        hasReferrer: Boolean(
          m?.referrerId || m?.referrer || m?.projectOrigin === "COLLABORATOR_REFERRAL",
        ),
        referrerName,
        createdAt: p.createdAt ?? (m as any)?.createdAt ?? null,
        actualEndDate: (p as any).actualEndDate ?? (m as any)?.actualEndDate ?? null,
      });
    }

    for (const m of matrix) {
      if (seen.has(m.id)) continue;
      rows.push({
        id: m.id,
        code: m.code,
        customerName: m.customer?.fullName || m.customerName || "مشتری",
        endClientName: m.endClientName ?? null,
        projectTitle: m.projectTitle || m.productName || "سفارش ساخت",
        productName: m.productName || "کابینت و صنایع چوب",
        currentStage: m.currentStage || "SAW",
        status: m.status,
        isPaused: false,
        isDelayed: Boolean((m as any).isDelayed),
        progressPercent: m.progressPercent ?? 0,
        targetQuantity: m.targetQuantity ?? 1,
        totalParts: m.totalParts ?? 0,
        dueDate: m.dueDate ?? null,
        assignedInstaller: m.assignedInstaller ?? null,
        hasReferrer: Boolean(
          m.referrerId || m.referrer || m.projectOrigin === "COLLABORATOR_REFERRAL",
        ),
        referrerName: m.referrer?.fullName || null,
        createdAt: (m as any).createdAt ?? null,
        actualEndDate: (m as any).actualEndDate ?? null,
      });
    }

    return rows;
  }, [productionOrders, matrix]);

  const todayOrders = React.useMemo(() => {
    return unifiedOrders.filter(
      (ord) =>
        ord.status !== "CANCELLED" &&
        (isSameLocalDay(ord.createdAt) || isSameLocalDay(ord.actualEndDate)),
    );
  }, [unifiedOrders]);

  const filteredOrdersList = React.useMemo(() => {
    return unifiedOrders.filter((ord) => {
      if (
        ordersFilter === "TODAY" &&
        (ord.status === "CANCELLED" ||
          !(isSameLocalDay(ord.createdAt) || isSameLocalDay(ord.actualEndDate)))
      ) {
        return false;
      }
      if (ordersFilter === "ACTIVE" && (ord.status === "COMPLETED" || ord.status === "CANCELLED" || ord.isPaused)) {
        return false;
      }
      if (ordersFilter === "PAUSED" && !ord.isPaused) return false;
      if (ordersFilter === "COMPLETED" && ord.status !== "COMPLETED") return false;
      if (ordersSearch.trim()) {
        const q = ordersSearch.trim().toLowerCase();
        const match =
          ord.code.toLowerCase().includes(q) ||
          ord.customerName.toLowerCase().includes(q) ||
          ord.projectTitle.toLowerCase().includes(q) ||
          ord.productName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [unifiedOrders, ordersFilter, ordersSearch]);

  // سفارش‌های آماده کنترل کیفیت، بسته‌بندی، بارگیری و نصب برای تب «بارگیری و نصب»
  const dispatchReadyOrders = React.useMemo(() => {
    return unifiedOrders.filter((ord) => {
      if (ord.status === "CANCELLED") return false;
      if (ord.status === "COMPLETED") return true;
      const norm = normalizeWorkshopStationCode(ord.currentStage);
      return norm === "QC_PACK" || norm === "LOAD" || norm === "INST";
    });
  }, [unifiedOrders]);

  const qcPendingOrders = React.useMemo(
    () =>
      dispatchReadyOrders.filter(
        (ord) =>
          ord.status !== "COMPLETED" &&
          normalizeWorkshopStationCode(ord.currentStage) === "QC_PACK",
      ),
    [dispatchReadyOrders],
  );

  const loadAndCompletedOrders = React.useMemo(
    () =>
      dispatchReadyOrders.filter(
        (ord) =>
          ord.status === "COMPLETED" ||
          normalizeWorkshopStationCode(ord.currentStage) !== "QC_PACK",
      ),
    [dispatchReadyOrders],
  );

  const filteredCuttingItems = cuttingItems.filter((it) => {
    if (!cuttingSearch.trim()) return true;
    const q = cuttingSearch.toLowerCase();
    return (
      it.partName.toLowerCase().includes(q) ||
      it.barcode.toLowerCase().includes(q) ||
      it.materialType.toLowerCase().includes(q) ||
      (it.notes && it.notes.toLowerCase().includes(q))
    );
  });

  const activeCount = unifiedOrders.filter(
    (o) => o.status !== "COMPLETED" && o.status !== "CANCELLED" && !o.isPaused,
  ).length;
  const pendingCount = pendingRelease.data?.length ?? 0;

  return (
    <ProdPage
      title="کارگاه ساخت و تولید"
      helper="مدیریت ساده سفارش‌ها، پیگیری زنده مراحل ساخت در کارگاه و هماهنگی بارگیری و نصب"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/wood-industry/studio-preview"
            data-testid="wood-page-direct-studio-link"
            title="ورود مستقیم به استودیو طراحی بدون نیاز به ثبت مشتری و سفارش"
            className="inline-flex h-11 items-center gap-2 rounded-[12px] border border-[#0284c7]/35 bg-[#0284c7]/10 px-4 text-[13px] font-semibold text-[#0369a1] transition-colors hover:bg-[#0284c7]/20 dark:border-[#38bdf8]/40 dark:bg-[#0284c7]/20 dark:text-[#7dd3fc] dark:hover:bg-[#0284c7]/30"
          >
            <Ruler className="size-4 text-[#0284c7] dark:text-[#38bdf8]" />
            <span>استودیو طراحی</span>
          </Link>

          <Link
            href="/admin/wood-industry/station"
            className="inline-flex h-11 items-center gap-2 rounded-[12px] border border-black/[0.12] bg-white px-4 text-[13px] font-semibold text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white dark:hover:bg-[#3a3a3c]"
          >
            <Tablet className="size-4 text-[#007aff]" />
            <span>تبلت ایستگاه کارگاه</span>
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                aria-label="ابزارهای بیشتر"
                className="h-11 gap-2 rounded-[12px] border-black/[0.12] bg-white px-4 text-[13px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
              >
                <MoreHorizontal className="size-4" />
                <span>ابزارهای بیشتر</span>
                <ChevronDown className="size-4 text-[#6e6e73]" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-64 rounded-[14px] border-black/[0.08] p-1.5 text-[13px] dark:border-white/[0.12]"
            >
              <DropdownMenuLabel className="px-2 py-1.5 text-[12px] font-semibold text-[#6e6e73]">
                بخش‌های تخصصی کارگاه
              </DropdownMenuLabel>

              <DropdownMenuItem asChild>
                <Link
                  href="/admin/wood-industry/studio-preview"
                  className="cursor-pointer gap-2 rounded-[10px] py-2"
                >
                  <Ruler className="size-4 text-[#0284c7]" />
                  <span>ورود مستقیم به استودیو طراحی</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuItem
                onSelect={() => setIsWorkstationsOpen(true)}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Users className="size-4 text-[#7c3aed]" />
                <span>ایستگاه‌ها و تیم همکاران</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => selectSecondaryTool("cnc-queue")}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Scissors className="size-4 text-[#007aff]" />
                <span>صف برش و سی‌ان‌سی</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  setMaterialSubTab("offcuts");
                  selectSecondaryTool("materials");
                }}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Boxes className="size-4 text-[#b25000]" />
                <span>مواد اولیه، پرتی و رسید خرید</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setIsSmartEstimatorOpen(true)}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Sparkles className="size-4 text-[#248a3d]" />
                <span>محاسبه ابعاد و برآورد ورق</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setIsParametricBomOpen(true)}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Calculator className="size-4 text-[#007aff]" />
                <span>لیست مواد اولیه یونیت</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => selectSecondaryTool("contracts")}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <FileCheck2 className="size-4 text-[#248a3d]" />
                <span>قراردادها و تسویه مرحله‌ای</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => selectSecondaryTool("tools")}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Wrench className="size-4 text-[#6e6e73]" />
                <span>ابزارآلات و دارایی‌ها</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => selectSecondaryTool("reports")}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <FileText className="size-4 text-[#6e6e73]" />
                <span>گزارش عملکرد کارگاه</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onSelect={() => openKardoAiFor()}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Cpu className="size-4 text-[#007aff]" />
                <span>دستیار هوشمند برش و نقشه</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setIsPostersOpen(true)}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Camera className="size-4 text-[#6e6e73]" />
                <span>گالری تصاویر پروژه‌ها</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setIsQuickScanOpen(true)}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <Barcode className="size-4 text-[#6e6e73]" />
                <span>اسکن بارکد قطعه با دوربین</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setIsGuideCardOpen((prev) => !prev)}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <HelpCircle className="size-4 text-[#007aff]" />
                <span>راهنمای شروع کار</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={handleRefreshAll}
                className="cursor-pointer gap-2 rounded-[10px] py-2"
              >
                <RefreshCw className="size-4 text-[#6e6e73]" />
                <span>بروزرسانی اطلاعات</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={handleOpenDraftsSection}
            aria-label="پیش‌نویس‌ها"
            data-testid="wood-page-drafts-quick-btn"
            className={cn(
              "inline-flex h-11 items-center gap-2 rounded-[12px] border px-3.5 text-[13px] font-semibold transition-colors",
              ordersFilter === "DRAFTS" && primaryTab === "orders"
                ? "border-[#007aff] bg-[#007aff]/10 text-[#005ecb] dark:text-[#64b5ff]"
                : "border-black/[0.12] bg-white text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white",
            )}
          >
            <ClipboardList className="size-4 text-[#007aff]" />
            <span>پیش‌نویس‌ها</span>
            <span className="rounded-[8px] bg-[#007aff]/15 px-2 py-0.5 font-mono text-[12px] font-bold text-[#005ecb] tabular-nums dark:text-[#64b5ff]">
              {toFa(totalDraftsCount)}
            </span>
          </button>

          <BigActionButton
            variant="primary"
            onClick={openFreshNewOrderWizard}
            aria-label="ثبت سفارش جدید"
          >
            <Plus className="size-4 stroke-[2.5]" />
            <span>ثبت سفارش جدید</span>
          </BigActionButton>
        </div>
      }
    >
      {/* راهنمای شروع سریع (فقط برای اولین سفارش یا با درخواست کاربر) */}
      <FirstOrderWelcomeCard
        userId={currentUser?.id || currentUser?.username || "anonymous"}
        isOpen={isGuideCardOpen}
        onClose={() => setIsGuideCardOpen(false)}
        onStartOrder={openFreshNewOrderWizard}
      />

      {/* نوار ۳ تب اصلی (Segmented Control) + دسترسی سریع به ابزار بازشده */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="بخش‌های اصلی کارگاه"
          className="inline-flex flex-wrap items-center gap-1 rounded-[14px] border border-black/[0.08] bg-white p-1 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
        >
          {(["orders", "live", "dispatch"] as const).map((tabKey) => {
            const meta = PRIMARY_TAB_META[tabKey];
            const Icon = meta.icon;
            const isActive = activeTool === "none" && primaryTab === tabKey;
            const badgeCount =
              tabKey === "orders"
                ? unifiedOrders.length
                : tabKey === "live"
                  ? activeCount
                  : dispatchReadyOrders.length;

            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                id={`wood-tab-${tabKey}`}
                aria-selected={isActive}
                onClick={() => selectPrimaryTab(tabKey)}
                className={cn(
                  "inline-flex min-h-[40px] items-center gap-2 rounded-[10px] px-4 text-[13px] font-semibold transition-colors",
                  isActive
                    ? "bg-[#007aff] text-white"
                    : "text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e] dark:hover:text-white",
                )}
              >
                <Icon className="size-4" />
                <span>{meta.label}</span>
                <span
                  className={cn(
                    "rounded-[8px] px-2 py-0.5 font-mono text-[12px] tabular-nums",
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-white",
                  )}
                >
                  {toFa(badgeCount)}
                </span>
              </button>
            );
          })}
        </div>

        {/* اگر ابزار ثانویه از «ابزارهای بیشتر» یا دیپ‌لینک باز است، یک نوار بازگشت شفاف نمایش بده */}
        {activeTool !== "none" ? (
          <div className="flex items-center gap-2">
            <StatPill
              label="ابزار فعال"
              value={SECONDARY_TOOL_LABELS[activeTool]}
              tone="primary"
            />
            <button
              type="button"
              onClick={() => selectPrimaryTab(primaryTab)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] border border-black/[0.1] bg-white px-3 text-[13px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
            >
              <ArrowRight className="size-4" />
              <span>بازگشت به کارگاه</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {canAuthorizeRelease && pendingCount > 0 && (
              <button
                type="button"
                onClick={() => selectPrimaryTab("live")}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-[12px] border border-[#b25000]/30 bg-[#b25000]/10 px-3 text-[13px] font-semibold text-[#9c4500] hover:bg-[#b25000]/15 dark:text-[#ffb340]"
              >
                <AlertTriangle className="size-4" />
                <span>{toFa(pendingCount)} سفارش منتظر شروع کار</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* ───────────────────────── تب ۱: سفارش‌ها ───────────────────────── */}
      {activeTool === "none" && primaryTab === "orders" && (
        <ProdSection
          title="سفارش‌های ساخت کارگاه"
          helper="لیست همه سفارش‌ها؛ برای ادامه ساخت هر سفارش، مراحل قطعات یا نقشه درختی آن را باز کنید."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {canRecordPurchase && (
                <button
                  type="button"
                  onClick={() => setPurchaseDeliveryOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-[#248a3d]/30 bg-[#248a3d]/10 px-3 text-[13px] font-semibold text-[#1d7232] hover:bg-[#248a3d]/15 dark:text-[#4cd964]"
                >
                  <PackagePlus className="size-4" />
                  <span>تحویل ورق خرید به کارگاه</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRefreshAll}
                className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-black/[0.1] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
              >
                <RefreshCw className={cn("size-4", isFetchingMatrix && "animate-spin")} />
                <span>تازه‌سازی</span>
              </button>
            </div>
          }
        >
          {/* فیلترهای ساده سفارش‌ها */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["ALL", "همه"],
                  ["TODAY", `سفارش‌های امروز (${toFa(todayOrders.length)})`],
                  ["ACTIVE", "در حال ساخت"],
                  ["PAUSED", "متوقف"],
                  ["COMPLETED", "تکمیل‌شده"],
                  ["DRAFTS", `پیش‌نویس‌ها (${toFa(totalDraftsCount)})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={ordersFilter === key}
                  onClick={() => syncOrdersFilterToUrl(key)}
                  className={cn(
                    "inline-flex min-h-[38px] items-center rounded-[12px] border px-3.5 text-[13px] font-semibold transition-colors",
                    ordersFilter === key
                      ? "border-[#007aff] bg-[#007aff] text-white"
                      : "border-black/[0.1] bg-[#f5f5f7] text-[#1d1d1f] hover:bg-black/[0.06] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {ordersFilter !== "DRAFTS" && (
              <div className="relative w-full sm:w-72">
                <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6e6e73]" />
                <Input
                  aria-label="جستجوی سفارش"
                  value={ordersSearch}
                  onChange={(e) => setOrdersSearch(e.target.value)}
                  placeholder="جستجوی کد سفارش، مشتری یا پروژه..."
                  className="h-10 rounded-[12px] border-black/[0.1] pe-9 text-[13px] dark:border-white/[0.14]"
                />
              </div>
            )}
          </div>

          {ordersFilter === "DRAFTS" ? (
            <OrderDraftsPanel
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
                  ? { label: undoDraftState.label, onUndo: handleUndoDraftFromPage }
                  : null
              }
              onDismissUndo={() => setUndoDraftState(null)}
              onResumeServerDraft={handleResumeServerDraftFromPage}
              onResumeLocalDraft={handleResumeLocalDraftFromPage}
              onDeleteServerDraft={(draft) => void handleDeleteServerDraftFromPage(draft)}
              onDeleteLocalDraft={handleDeleteLocalDraftFromPage}
              onUpdateDraftMeta={draftApi.updateMeta ? handleUpdateDraftMetaFromPage : undefined}
              onDuplicateDraft={draftApi.duplicate ? handleDuplicateDraftFromPage : undefined}
              onBulkDeleteDrafts={draftApi.bulkDelete ? handleBulkDeleteDraftsFromPage : undefined}
            />
          ) : isOrdersLoading || isLoadingMatrix ? (
            <div className="py-10 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
              در حال دریافت لیست سفارش‌های کارگاه...
            </div>
          ) : matrixError && unifiedOrders.length === 0 ? (
            <ProdEmptyState
              title="دریافت سفارش‌ها ناموفق بود"
              description="لطفاً اتصال شبکه را بررسی کنید و دوباره تلاش کنید."
              action={
                <BigActionButton variant="secondary" onClick={handleRefreshAll}>
                  تلاش دوباره
                </BigActionButton>
              }
            />
          ) : filteredOrdersList.length === 0 ? (
            <ProdEmptyState
              title={
                unifiedOrders.length === 0
                  ? "هنوز سفارشی ثبت نشده است"
                  : "سفارشی با این مشخصات پیدا نشد"
              }
              description={
                unifiedOrders.length === 0
                  ? "برای شروع کار کارگاه، اولین سفارش ساخت را ثبت کنید."
                  : "فیلتر یا عبارت جستجو را تغییر دهید."
              }
              action={
                unifiedOrders.length === 0 ? (
                  <BigActionButton
                    variant="primary"
                    onClick={() => setIsAddOrderOpen(true)}
                  >
                    <Plus className="size-4" />
                    ثبت سفارش جدید
                  </BigActionButton>
                ) : (
                  <BigActionButton
                    variant="secondary"
                    onClick={() => {
                      setOrdersFilter("ALL");
                      setOrdersSearch("");
                    }}
                  >
                    نمایش همه سفارش‌ها
                  </BigActionButton>
                )
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredOrdersList.map((ord) => {
                const isSelected = selectedOrderId === ord.id;
                const pct = Math.min(100, Math.max(0, ord.progressPercent || 0));

                return (
                  <ProdCard
                    key={ord.id}
                    padding="md"
                    className={cn(
                      "transition-colors",
                      isSelected && "border-[#007aff] ring-1 ring-[#007aff]/25",
                    )}
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDossierId(ord.id)}
                            className="font-mono text-[13px] font-bold text-[#007aff] underline-offset-2 hover:underline"
                          >
                            {ord.code}
                          </button>
                          <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                            {ord.projectTitle}
                          </span>
                          <StationChip code={ord.currentStage || "SAW"} size="sm" />
                          {ord.isPaused && (
                            <span className="rounded-[12px] border border-[#b25000]/30 bg-[#b25000]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#9c4500] dark:text-[#ffb340]">
                              متوقف‌شده
                            </span>
                          )}
                          {ord.status === "COMPLETED" && (
                            <span className="rounded-[12px] border border-[#248a3d]/30 bg-[#248a3d]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                              تکمیل‌شده
                            </span>
                          )}
                          {ord.isDelayed && (
                            <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#d70015]/30 bg-[#d70015]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#b80012] dark:text-[#ff6961]">
                              <AlertTriangle className="size-3.5" />
                              دارای تاخیر
                            </span>
                          )}
                          <span className="rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] px-2.5 py-0.5 text-[12px] text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                            {ord.hasReferrer ? "معرفی همکار" : "مراجعه مستقیم"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          <span>
                            مشتری:{" "}
                            <strong className="font-semibold text-[#1d1d1f] dark:text-white">
                              {ord.customerName}
                            </strong>
                          </span>
                          {ord.referrerName && (
                            <span>
                              معرف:{" "}
                              <strong className="text-[#9c4500] dark:text-[#ffb340]">
                                {ord.referrerName}
                              </strong>
                            </span>
                          )}
                          <span>
                            تعداد ساخت:{" "}
                            <strong className="font-mono text-[#1d1d1f] dark:text-white">
                              {toFa(ord.targetQuantity)} عدد
                            </strong>
                            {ord.totalParts > 0
                              ? ` (${toFa(ord.totalParts)} قطعه)`
                              : ""}
                          </span>
                          <span>
                            نصاب:{" "}
                            <strong className="text-[#1d1d1f] dark:text-white">
                              {ord.assignedInstaller || "تعیین نشده"}
                            </strong>
                          </span>
                          {ord.dueDate && (
                            <span className="font-mono">
                              تحویل: {faDate(ord.dueDate)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <StatPill
                          label="پیشرفت"
                          value={`${toFa(pct)}٪`}
                          tone={pct >= 100 ? "success" : "primary"}
                        />

                        <BigActionButton
                          variant="primary"
                          onClick={() => {
                            setSelectedOrderId(ord.id);
                            selectPrimaryTab("live", { tree: true });
                          }}
                        >
                          <GitBranch className="size-4" />
                          <span>ادامه مرحله</span>
                        </BigActionButton>

                        <button
                          type="button"
                          onClick={() => setDossierId(ord.id)}
                          className="inline-flex h-11 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3.5 text-[13px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
                        >
                          <FileText className="size-4 text-[#007aff]" />
                          <span>پرونده</span>
                        </button>

                        <OrderWorkshopPdfButtons
                          orderId={ord.id}
                          orderCode={ord.code}
                          variant="light"
                          size="sm"
                        />

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setSelectedOrderId(ord.id)}
                              className="inline-flex h-11 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
                              title="اقدامات بیشتر سفارش"
                            >
                              <MoreHorizontal className="size-4" />
                              <span>بیشتر</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-60 rounded-[14px] border-black/[0.08] text-[13px] dark:border-white/[0.12]"
                          >
                            <DropdownMenuItem
                              onSelect={() => {
                                setSelectedOrderId(ord.id);
                                selectSecondaryTool("cnc-queue");
                              }}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Scissors className="size-4 text-[#007aff]" />
                              <span>قطعات برش و برچسب‌ها</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => setContractOrderId(ord.id)}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <FileCheck2 className="size-4 text-[#248a3d]" />
                              <span>قرارداد و اقساط</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => setCostingOrderId(ord.id)}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Calculator className="size-4 text-[#7c3aed]" />
                              <span>برآورد هزینه و سود</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => setSheetOrder({ id: ord.id, code: ord.code })}
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Boxes className="size-4 text-[#b25000]" />
                              <span>حواله و مصرف ورق</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() =>
                                setShortageOrder({
                                  id: ord.id,
                                  code: ord.code,
                                  customerName: ord.customerName,
                                  status: ord.status,
                                })
                              }
                              className="cursor-pointer gap-2 py-2"
                            >
                              <PackagePlus className="size-4 text-[#d70015]" />
                              <span>بررسی کسری و تأمین مواد</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              asChild
                              className="cursor-pointer gap-2 py-2"
                            >
                              <Link
                                href={`/admin/wood-industry/station?station=${encodeURIComponent(
                                  normalizeWorkshopStationCode(ord.currentStage || "SAW"),
                                )}&order=${encodeURIComponent(ord.code)}`}
                              >
                                <Tablet className="size-4 text-[#007aff]" />
                                <span>باز کردن در تبلت ایستگاه</span>
                              </Link>
                            </DropdownMenuItem>

                            <DropdownMenuSeparator />

                            {ord.isPaused ? (
                              <DropdownMenuItem
                                onSelect={() =>
                                  pauseMutation.mutate({ orderId: ord.id, isPaused: false })
                                }
                                className="cursor-pointer gap-2 py-2"
                              >
                                <Play className="size-4 text-[#248a3d]" />
                                <span>ادامه کار سفارش</span>
                              </DropdownMenuItem>
                            ) : (
                              ord.status !== "COMPLETED" && (
                                <DropdownMenuItem
                                  onSelect={() => {
                                    setSelectedOrderId(ord.id);
                                    setIsPauseModalOpen(true);
                                  }}
                                  className="cursor-pointer gap-2 py-2"
                                >
                                  <Pause className="size-4 text-[#b25000]" />
                                  <span>توقف موقت سفارش</span>
                                </DropdownMenuItem>
                              )
                            )}

                            {ord.status === "COMPLETED" ? (
                              <DropdownMenuItem
                                onSelect={() => reopenMutation.mutate(ord.id)}
                                className="cursor-pointer gap-2 py-2"
                              >
                                <RotateCcw className="size-4 text-[#007aff]" />
                                <span>بازگشایی دوباره سفارش</span>
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                onSelect={() => {
                                  setSelectedOrderId(ord.id);
                                  setIsCloseModalOpen(true);
                                }}
                                className="cursor-pointer gap-2 py-2"
                              >
                                <CheckCircle2 className="size-4 text-[#248a3d]" />
                                <span>تکمیل و بستن پرونده</span>
                              </DropdownMenuItem>
                            )}

                            <DropdownMenuItem
                              onSelect={() => {
                                setSelectedOrderId(ord.id);
                                setIsDeleteModalOpen(true);
                              }}
                              className="cursor-pointer gap-2 py-2 text-[#d70015]"
                            >
                              <Trash2 className="size-4" />
                              <span>لغو یا حذف سفارش</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </ProdCard>
                );
              })}
            </div>
          )}
        </ProdSection>
      )}

      {/* ───────────────────────── تب ۲: کارگاه زنده ───────────────────────── */}
      {activeTool === "none" && primaryTab === "live" && (
        <div className="space-y-4">
          <ProdCard padding="sm" className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                {showTreeMap
                  ? "نمای درختی پیشرفت سفارش"
                  : "تابلوی زنده مراحل کارگاه"}
              </span>
              <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {showTreeMap
                  ? "مشاهده ورق‌ها، مسیر هر قطعه و تیم هر ایستگاه"
                  : "سفارش‌های منتظر شروع و وضعیت کار در هر ایستگاه"}
              </span>
            </div>

            <BigActionButton
              variant="secondary"
              onClick={() => setShowTreeMap((prev) => !prev)}
            >
              {showTreeMap ? (
                <>
                  <ClipboardList className="size-4 text-[#007aff]" />
                  <span>نمایش تابلوی زنده مراحل</span>
                </>
              ) : (
                <>
                  <GitBranch className="size-4 text-[#248a3d]" />
                  <span>نمایش نقشه درختی سفارش</span>
                </>
              )}
            </BigActionButton>
          </ProdCard>

          {showTreeMap ? (
            <OrderProductionTreeMap
              orders={treeMapOrders}
              workstations={woodWorkstations}
              activeOrderId={selectedOrderId || null}
              onActiveOrderChange={(orderId) => setSelectedOrderId(orderId)}
              onOpenNewOrder={() => setIsAddOrderOpen(true)}
              onOpenKardoAi={(orderId) => openKardoAiFor(orderId)}
              onOpenWorkstations={(stationCode) => {
                setWorkstationsInitialStationCode(stationCode || null);
                setIsWorkstationsOpen(true);
              }}
              onOpenDossier={(orderId) => setDossierId(orderId)}
              stationWorkHref={({ orderCode, stationCode }) =>
                `/admin/wood-industry/station?station=${encodeURIComponent(stationCode)}&order=${encodeURIComponent(orderCode)}`
              }
              onRefresh={handleRefreshAll}
              isRefreshing={isFetchingMatrix || isFetchingWorkstations}
            />
          ) : (
            <SimpleWorkflowBoard
              onOpenDossier={setDossierId}
              onOpenNewOrder={() => setIsAddOrderOpen(true)}
              onOpenTreeMap={(orderId) => {
                if (orderId) setSelectedOrderId(orderId);
                setShowTreeMap(true);
              }}
              onOpenWorkstations={() => {
                setWorkstationsInitialStationCode(null);
                setIsWorkstationsOpen(true);
              }}
              activeOrderId={selectedOrderId || null}
              onActiveOrderChange={setSelectedOrderId}
            />
          )}
        </div>
      )}

      {/* ───────────────────────── تب ۳: بارگیری و نصب ───────────────────────── */}
      {activeTool === "none" && primaryTab === "dispatch" && (
        <div className="space-y-4">
          {/* بخش ۱: سفارش‌های امروز */}
          <ProdSection
            title="سفارش‌های امروز"
            helper="سفارش‌هایی که امروز ثبت یا تکمیل شده‌اند."
          >
            {todayOrders.length === 0 ? (
              <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                امروز هنوز سفارشی ثبت یا تکمیل نشده است
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {todayOrders.map((ord) => (
                  <ProdCard key={`today-${ord.id}`} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-bold text-[#007aff]">
                            {ord.code}
                          </span>
                          <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                            {ord.projectTitle}
                          </span>
                          {ord.status === "COMPLETED" && (
                            <span className="rounded-[12px] border border-[#248a3d]/30 bg-[#248a3d]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                              تکمیل‌شده
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          مشتری: {ord.customerName}
                        </p>
                      </div>
                      <StationChip code={ord.currentStage || "SAW"} size="sm" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
                      <StatPill
                        label="پیشرفت"
                        value={`${toFa(ord.progressPercent)}٪`}
                        tone={ord.progressPercent >= 100 || ord.status === "COMPLETED" ? "success" : "primary"}
                      />
                      <div className="flex items-center gap-2">
                        {ord.status !== "COMPLETED" && (
                          <Link
                            href={`/admin/wood-industry/station?station=${encodeURIComponent(
                              normalizeWorkshopStationCode(ord.currentStage || "SAW"),
                            )}&order=${encodeURIComponent(ord.code)}`}
                            className="inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-[#007aff] px-3 text-[13px] font-semibold text-white hover:bg-[#0066d6]"
                          >
                            <Tablet className="size-4" />
                            <span>ثبت در تبلت ایستگاه</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setDossierId(ord.id)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
                        >
                          <span>پرونده</span>
                        </button>
                      </div>
                    </div>
                  </ProdCard>
                ))}
              </div>
            )}
          </ProdSection>

          {/* بخش ۲: کنترل کیفیت و بسته‌بندی (قبل از بارگیری و نصب) */}
          <ProdSection
            title="کنترل کیفیت و بسته‌بندی (قبل از بارگیری و نصب)"
            helper="این سفارش‌ها پیش از ورود به بارگیری و نصب باید در کنترل کیفیت بررسی و تأیید شوند."
          >
            {qcPendingOrders.length === 0 ? (
              <ProdEmptyState
                title="سفارشی در انتظار کنترل کیفیت نیست"
                description="سفارش‌هایی که به ایستگاه کنترل کیفیت و بسته‌بندی برسند، پیش از بارگیری در این بخش نمایش داده می‌شوند."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {qcPendingOrders.map((ord) => (
                  <ProdCard key={`qc-${ord.id}`} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-bold text-[#007aff]">
                            {ord.code}
                          </span>
                          <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                            {ord.projectTitle}
                          </span>
                        </div>
                        <p className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          مشتری: {ord.customerName} · نصاب: {ord.assignedInstaller || "تعیین نشده"}
                        </p>
                      </div>
                      <StationChip code="QC_PACK" size="sm" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
                      <StatPill
                        label="پیشرفت"
                        value={`${toFa(ord.progressPercent)}٪`}
                        tone="primary"
                      />
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/admin/wood-industry/station?station=QC_PACK&order=${encodeURIComponent(
                            ord.code,
                          )}`}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-[#248a3d] px-3 text-[13px] font-semibold text-white hover:bg-[#1e7433]"
                        >
                          <Tablet className="size-4" />
                          <span>تأیید کنترل کیفیت در تبلت</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDossierId(ord.id)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
                        >
                          <span>پرونده</span>
                        </button>
                      </div>
                    </div>
                  </ProdCard>
                ))}
              </div>
            )}
          </ProdSection>

          {/* بخش ۳: سفارش‌های آماده بارگیری، ارسال و نصب */}
          <ProdSection
            title="سفارش‌های آماده بارگیری، ارسال و نصب"
            helper="سفارش‌هایی که کنترل کیفیت را گذرانده و آماده بارگیری، تحویل یا نصب هستند."
          >
            {loadAndCompletedOrders.length === 0 ? (
              <ProdEmptyState
                title="سفارشی در صف بارگیری و نصب نیست"
                description="وقتی سفارش‌ها کنترل کیفیت را بگذرانند یا تکمیل شوند، در این بخش آماده بارگیری و اعزام خواهند بود."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {loadAndCompletedOrders.map((ord) => (
                  <ProdCard key={`load-${ord.id}`} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-bold text-[#007aff]">
                            {ord.code}
                          </span>
                          <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                            {ord.projectTitle}
                          </span>
                          {ord.status === "COMPLETED" && (
                            <span className="rounded-[12px] border border-[#248a3d]/30 bg-[#248a3d]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                              تکمیل‌شده
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          مشتری: {ord.customerName} · نصاب: {ord.assignedInstaller || "تعیین نشده"}
                        </p>
                      </div>
                      <StationChip code={ord.currentStage || "LOAD"} size="sm" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
                      <StatPill
                        label="پیشرفت"
                        value={`${toFa(ord.progressPercent)}٪`}
                        tone="success"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        {ord.status !== "COMPLETED" && (
                          <Link
                            href={`/admin/wood-industry/station?station=${encodeURIComponent(
                              normalizeWorkshopStationCode(ord.currentStage || "LOAD"),
                            )}&order=${encodeURIComponent(ord.code)}`}
                            className="inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-[#007aff] px-3 text-[13px] font-semibold text-white hover:bg-[#0066d6]"
                          >
                            <Tablet className="size-4" />
                            <span>ثبت در تبلت ایستگاه</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrderId(ord.id);
                            setNewInstall((prev) => ({
                              ...prev,
                              customerName: ord.customerName || prev.customerName,
                              installerLead: ord.assignedInstaller || prev.installerLead,
                            }));
                            setIsAddInstallationOpen(true);
                          }}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-[#007aff]/30 bg-[#007aff]/10 px-3 text-[13px] font-semibold text-[#007aff] hover:bg-[#007aff]/15"
                        >
                          <Plus className="size-4" />
                          <span>ثبت برنامه بارگیری و نصب</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDossierId(ord.id)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
                        >
                          <span>پرونده</span>
                        </button>
                      </div>
                    </div>
                  </ProdCard>
                ))}
              </div>
            )}
          </ProdSection>

          {/* بخش ۲: برنامه بارگیری، راننده‌ها و تیم‌های نصب */}
          <ProdSection
            title="برنامه بارگیری و اعزام تیم نصب"
            helper="مدیریت حواله‌های ارسال، تحویل بار به راننده و تایید تحویل نهایی در محل مشتری"
            actions={
              <BigActionButton
                variant="primary"
                onClick={() => setIsAddInstallationOpen(true)}
              >
                <Plus className="size-4" />
                <span>ثبت برنامه بارگیری و نصب</span>
              </BigActionButton>
            }
          >
            {installations.length === 0 ? (
              <ProdEmptyState
                title="هنوز برنامه بارگیری و نصبی ثبت نشده است"
                description="برای اعزام خودرو و تیم نصب به محل مشتری، یک برنامه بارگیری جدید ثبت کنید."
                action={
                  <BigActionButton
                    variant="primary"
                    onClick={() => setIsAddInstallationOpen(true)}
                  >
                    <Plus className="size-4" />
                    ثبت برنامه بارگیری و نصب
                  </BigActionButton>
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-[12px] border border-black/[0.08] dark:border-white/[0.12]">
                <table className="w-full text-right text-[13px]">
                  <thead className="border-b border-black/[0.08] bg-[#f5f5f7] text-[12px] font-semibold text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                    <tr>
                      <th className="py-3 px-3">شماره حواله</th>
                      <th className="py-3 px-3">مشتری و تماس</th>
                      <th className="py-3 px-3">آدرس محل نصب</th>
                      <th className="py-3 px-3">راننده</th>
                      <th className="py-3 px-3">سرپرست نصب</th>
                      <th className="py-3 px-3 text-center">تاریخ اعزام</th>
                      <th className="py-3 px-3 text-center">وضعیت و اقدام</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {installations.map((inst) => (
                      <tr key={inst.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                        <td className="py-3 px-3 font-mono font-bold text-[#007aff]">
                          {inst.orderNumber}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#1d1d1f] dark:text-white">
                            {inst.customerName}
                          </div>
                          {inst.contactPhone && (
                            <div className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {inst.contactPhone}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-xs truncate text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {inst.projectAddress}
                        </td>
                        <td className="py-3 px-3">{inst.driverName || "تعیین نشده"}</td>
                        <td className="py-3 px-3 font-semibold">{inst.installerLead || "تعیین نشده"}</td>
                        <td className="py-3 px-3 text-center font-mono">{faDate(inst.scheduledDate)}</td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex flex-col items-center gap-2">
                            {(() => {
                              const statusMeta =
                                INSTALLATION_STATUS_META[inst.status] ?? {
                                  label: "زمان‌بندی‌شده",
                                  className: "border-[#007aff]/30 bg-[#007aff]/10 text-[#005ecb]",
                                };
                              return (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "rounded-[12px] px-2.5 py-0.5 text-[12px] font-semibold",
                                    statusMeta.className,
                                  )}
                                >
                                  {statusMeta.label}
                                </Badge>
                              );
                            })()}
                            {(inst.status === "SCHEDULED" ||
                              inst.status === "PARTIALLY_DELIVERED" ||
                              inst.status === "LOADED") && (
                              <button
                                type="button"
                                onClick={() => setDispatchInstallation(inst)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-[12px] border border-[#007aff]/30 bg-[#007aff]/10 px-3 text-[12px] font-semibold text-[#005ecb] hover:bg-[#007aff]/15"
                              >
                                <Truck className="size-3.5" />
                                <span>
                                  {inst.status === "PARTIALLY_DELIVERED"
                                    ? "تحویل باقیمانده"
                                    : inst.status === "LOADED"
                                      ? "ویرایش اقلام راننده"
                                      : "ثبت تحویل به راننده"}
                                </span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ProdSection>
        </div>
      )}

      {/* ───────────────────────── ابزار ثانویه: صف برش و سی‌ان‌سی ───────────────────────── */}
      {activeTool === "cnc-queue" && (
        <ProdSection
          title="صف برش، قطعات ورق و سی‌ان‌سی"
          helper="لیست قطعات برگه برش هر سفارش، چاپ برچسب قطعه و خروجی دستگاه برش"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={() => setIsFreeformCncOpen(true)}
                className="h-10 gap-1.5 rounded-[12px] text-[13px] font-semibold"
              >
                <Sparkles className="size-4 text-[#7c3aed]" />
                چیدمان سی‌ان‌سی
              </Button>
              <Button
                variant="outline"
                onClick={() => handleExportCutRite(selectedOrderId)}
                className="h-10 gap-1.5 rounded-[12px] text-[13px] font-semibold"
              >
                <Download className="size-4 text-[#248a3d]" />
                خروجی برش
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  void exportStructuredExcel({
                    filename: `برگه-برش-${selectedOrderId || "cutting"}`,
                    sheetName: "لیست برش",
                    title: "لیست قطعات برگه برش کاردو",
                    columns: [
                      { header: "بارکد", key: "barcode", width: 16 },
                      { header: "نام قطعه", key: "partName", width: 28 },
                      { header: "جنس", key: "materialType", width: 22 },
                      { header: "طول (mm)", key: "lengthMm", width: 12 },
                      { header: "عرض (mm)", key: "widthMm", width: 12 },
                      { header: "ضخامت (mm)", key: "thicknessMm", width: 12 },
                      { header: "تعداد", key: "quantity", width: 10 },
                    ],
                    rows: filteredCuttingItems.map((it) => ({
                      barcode: it.barcode,
                      partName: it.partName,
                      materialType: it.materialType,
                      lengthMm: it.lengthMm,
                      widthMm: it.widthMm,
                      thicknessMm: it.thicknessMm,
                      quantity: it.quantity,
                    })),
                  })
                }
                className="h-10 gap-1.5 rounded-[12px] text-[13px] font-semibold"
              >
                <FileSpreadsheet className="size-4 text-[#248a3d]" />
                خروجی اکسل
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  void printElementAsPdf(cuttingListPrintRef.current, {
                    title: `برگه-برش-${selectedOrderId || "cutting"}`,
                    pageSize: "A4",
                    orientation: "landscape",
                  })
                }
                className="h-10 gap-1.5 rounded-[12px] text-[13px] font-semibold"
              >
                <Printer className="size-4" />
                چاپ برگه برش
              </Button>
              <BigActionButton
                variant="primary"
                onClick={() => setIsAddCuttingOpen(true)}
              >
                <Plus className="size-4" />
                <span>ثبت قطعه جدید</span>
              </BigActionButton>
            </div>
          }
        >
          <div ref={cuttingListPrintRef} className="space-y-4">
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-medium text-[#6e6e73]">سفارش:</span>
                <select
                  aria-label="انتخاب سفارش ساخت"
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="h-10 max-w-[280px] rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-semibold text-[#1d1d1f] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
                >
                  {productionOrders.map((ord) => (
                    <option key={ord.id} value={ord.id}>
                      {ord.code} — {ord.customerName || ord.product?.name || "سفارش"}
                    </option>
                  ))}
                </select>
                <StatPill label="قطعات" value={toFa(filteredCuttingItems.length)} />
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6e6e73]" />
                <Input
                  aria-label="جستجوی قطعه با نام یا بارکد"
                  placeholder="جستجوی قطعه یا بارکد..."
                  value={cuttingSearch}
                  onChange={(e) => setCuttingSearch(e.target.value)}
                  className="h-10 rounded-[12px] pe-9 text-[13px]"
                />
              </div>
            </div>

            {filteredCuttingItems.length === 0 ? (
              <ProdEmptyState
                title="قطعه برشی برای این سفارش ثبت نشده است"
                description="برای افزودن قطعه و چاپ بارکد آن روی «ثبت قطعه جدید» کلیک کنید."
                action={
                  <BigActionButton variant="primary" onClick={() => setIsAddCuttingOpen(true)}>
                    <Plus className="size-4" />
                    ثبت قطعه جدید
                  </BigActionButton>
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-[12px] border border-black/[0.08] dark:border-white/[0.12]">
                <table className="w-full text-right text-[13px]">
                  <thead className="border-b border-black/[0.08] bg-[#f5f5f7] text-[12px] font-semibold text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                    <tr>
                      <th className="py-3 px-3">بارکد</th>
                      <th className="py-3 px-3">نوار ۴ لبه</th>
                      <th className="py-3 px-3">نام قطعه</th>
                      <th className="py-3 px-3">جنس ورق</th>
                      <th className="py-3 px-3 text-center">ابعاد (میلی‌متر)</th>
                      <th className="py-3 px-3 text-center">ضخامت</th>
                      <th className="py-3 px-3 text-center">تعداد</th>
                      <th className="py-3 px-3 text-center">وضعیت</th>
                      <th className="py-3 px-3 text-center">ابزار</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {filteredCuttingItems.map((item) => (
                      <tr key={item.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => setSelectedLabelItem(item)}
                            className="rounded-[8px] bg-[#007aff]/10 px-2 py-1 font-mono text-[12px] font-semibold text-[#005ecb] hover:bg-[#007aff]/20"
                          >
                            {item.barcode}
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          <EdgeBandingMiniDiagram
                            l1={item.edgeL1}
                            l2={item.edgeL2}
                            w1={item.edgeW1}
                            w2={item.edgeW2}
                          />
                        </td>
                        <td className="py-3 px-3 font-semibold text-[#1d1d1f] dark:text-white">
                          {item.partName}
                        </td>
                        <td className="py-3 px-3 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {item.materialType}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold">
                          {toFa(item.lengthMm)} × {toFa(item.widthMm)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-[12px]">
                          {toFa(item.thicknessMm)} میل
                        </td>
                        <td className="py-3 px-3 text-center font-bold">{toFa(item.quantity)}</td>
                        <td className="py-3 px-3 text-center">
                          <StationChip
                            code={(item as any).currentStationCode || (item.isAssembled ? "ASSM" : item.isCncDone ? "CNC" : item.isEdged ? "EDGE" : "SAW")}
                            size="sm"
                            short
                          />
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedLabelItem(item)}
                              className="inline-flex size-9 items-center justify-center rounded-[10px] text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-[#007aff]"
                              title="پیش‌نمایش برچسب"
                            >
                              <Tag className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setReprintPartItem(item)}
                              className="inline-flex size-9 items-center justify-center rounded-[10px] text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-[#007aff]"
                              title="چاپ دوباره برچسب"
                            >
                              <Printer className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setOffcutAssignItem(item)}
                              className="inline-flex size-9 items-center justify-center rounded-[10px] text-[#248a3d] hover:bg-[#248a3d]/10"
                              title="استفاده از پرتی مفید"
                            >
                              <Sparkles className="size-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ProdSection>
      )}

      {/* ───────────────────────── ابزار ثانویه: مواد اولیه (نمای ترکیبی یا تک‌بخش) ───────────────────────── */}
      {(activeTool === "materials" ||
        activeTool === "offcuts" ||
        activeTool === "veneer" ||
        activeTool === "paint" ||
        activeTool === "inbound" ||
        activeTool === "profiles") && (
        <div className="space-y-4">
          {activeTool === "materials" && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-[14px] border border-black/[0.08] bg-white p-1.5 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
              {(
                [
                  ["offcuts", "انبار پرتی‌های مفید", Sparkles],
                  ["veneer", "رول روکش و ممبران", Layers],
                  ["paint", "اتاق رنگ", Flame],
                  ["inbound", "رسید خرید انبار", Boxes],
                  ["profiles", "پروفیل و شیشه", Barcode],
                ] as const
              ).map(([subKey, label, Icon]) => (
                <button
                  key={subKey}
                  type="button"
                  onClick={() => setMaterialSubTab(subKey)}
                  className={cn(
                    "inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold transition-colors",
                    materialSubTab === subKey
                      ? "bg-[#007aff] text-white"
                      : "text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e] dark:hover:text-white",
                  )}
                >
                  <Icon className="size-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}

          {(activeTool === "offcuts" ||
            (activeTool === "materials" && materialSubTab === "offcuts")) && <OffcutsTab />}

          {(activeTool === "veneer" ||
            (activeTool === "materials" && materialSubTab === "veneer")) && <VeneerRollsTab />}

          {(activeTool === "paint" ||
            (activeTool === "materials" && materialSubTab === "paint")) && <PaintMixingTab />}

          {(activeTool === "inbound" ||
            (activeTool === "materials" && materialSubTab === "inbound")) && (
            <ProdSection
              title="گیت بازرسی و رسید خرید انبار"
              helper="ثبت بارنامه خریدهای ورودی ورق و یراق و تایید ورود به انبار"
              actions={
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    onClick={() => refetchInbound()}
                    className="h-10 gap-1.5 rounded-[12px] text-[13px]"
                  >
                    <RefreshCw className="size-4" />
                    تازه‌سازی
                  </Button>
                  <BigActionButton
                    variant="primary"
                    onClick={() => setIsAddInboundOpen(true)}
                  >
                    <Plus className="size-4" />
                    <span>ثبت رسید خرید جدید</span>
                  </BigActionButton>
                </div>
              }
            >
              {inboundReceipts.length === 0 ? (
                <ProdEmptyState
                  title="رسید خریدی ثبت نشده است"
                  description="برای ثبت بار ورودی از تأمین‌کنندگان، یک رسید خرید انبار ثبت کنید."
                  action={
                    <BigActionButton
                      variant="primary"
                      onClick={() => setIsAddInboundOpen(true)}
                    >
                      <Plus className="size-4" />
                      ثبت رسید خرید جدید
                    </BigActionButton>
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-[12px] border border-black/[0.08] dark:border-white/[0.12]">
                  <table className="w-full text-right text-[13px]">
                    <thead className="border-b border-black/[0.08] bg-[#f5f5f7] text-[12px] font-semibold text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                      <tr>
                        <th className="py-3 px-3">شماره رسید</th>
                        <th className="py-3 px-3">تأمین‌کننده</th>
                        <th className="py-3 px-3">بارنامه و خودرو</th>
                        <th className="py-3 px-3">انبار مقصد</th>
                        <th className="py-3 px-3 text-center">تاریخ ورود</th>
                        <th className="py-3 px-3 text-center">وضعیت</th>
                        <th className="py-3 px-3 text-center">اقدام</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                      {inboundReceipts.map((r) => {
                        const wh = warehouses.find((w) => w.id === r.warehouseId);
                        return (
                          <tr key={r.id}>
                            <td className="py-3 px-3 font-mono font-bold text-[#007aff]">
                              {r.receiptNumber}
                            </td>
                            <td className="py-3 px-3 font-semibold">{r.supplierName}</td>
                            <td className="py-3 px-3 text-[12px] text-[#6e6e73]">
                              بارنامه: {r.waybillNumber || "—"} · راننده: {r.driverName || "—"}
                            </td>
                            <td className="py-3 px-3 text-[12px]">{wh?.name || "انبار مرکزی"}</td>
                            <td className="py-3 px-3 text-center font-mono">{faDate(r.createdAt)}</td>
                            <td className="py-3 px-3 text-center">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "rounded-[12px] px-2.5 py-0.5 text-[12px]",
                                  r.status === "VERIFIED"
                                    ? "border-[#248a3d]/30 bg-[#248a3d]/10 text-[#1d7232]"
                                    : r.status === "CANCELLED"
                                      ? "border-slate-500/30 bg-slate-500/10 text-slate-700"
                                      : r.status === "REJECTED"
                                        ? "border-[#d70015]/30 bg-[#d70015]/10 text-[#b80012]"
                                        : "border-[#b25000]/30 bg-[#b25000]/10 text-[#9c4500]",
                                )}
                              >
                                {r.status === "VERIFIED"
                                  ? "تأیید و انبارش شد"
                                  : r.status === "CANCELLED"
                                    ? "ابطال‌شده"
                                    : r.status === "REJECTED"
                                      ? "رد شده"
                                      : "در انتظار تأیید"}
                              </Badge>
                            </td>
                            <td className="py-3 px-3 text-center">
                              {r.status === "PENDING_VERIFICATION" ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={verifyInboundMutation.isPending}
                                    onClick={() =>
                                      verifyInboundMutation.mutate({
                                        id: r.id,
                                        status: "VERIFIED",
                                        verifiedBy: "مدیر انبار",
                                      })
                                    }
                                    className="h-8 rounded-[10px] bg-[#248a3d] px-2.5 text-[12px] font-semibold text-white"
                                  >
                                    تأیید بار
                                  </button>
                                  <button
                                    type="button"
                                    disabled={verifyInboundMutation.isPending}
                                    onClick={() =>
                                      verifyInboundMutation.mutate({
                                        id: r.id,
                                        status: "REJECTED",
                                        verifiedBy: "مدیر انبار",
                                      })
                                    }
                                    className="h-8 rounded-[10px] border border-[#d70015]/30 px-2.5 text-[12px] font-semibold text-[#b80012]"
                                  >
                                    رد
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[12px] text-[#6e6e73]">ثبت نهایی</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </ProdSection>
          )}

          {(activeTool === "profiles" ||
            (activeTool === "materials" && materialSubTab === "profiles")) && (
            <ProdSection
              title="برچسب پروفیل و شیشه"
              helper="اقلام شیشه و آلومینیوم سفارش انتخاب‌شده و بهینه‌ساز برش شاخه‌ای"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setIsLinear1DOpen(true)}
                    className="h-10 gap-1.5 rounded-[12px] text-[13px]"
                  >
                    <Ruler className="size-4 text-[#007aff]" />
                    بهینه‌ساز برش شاخه‌ای
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void printElementAsPdf(supplierFormPrintRef.current, {
                        title: `فرم-تامین-کننده-${selectedOrderId || "profiles"}`,
                        pageSize: "A4",
                        orientation: "landscape",
                      })
                    }
                    className="h-10 gap-1.5 rounded-[12px] text-[13px]"
                  >
                    <Printer className="size-4" />
                    چاپ فرم تأمین‌کننده
                  </Button>
                  <BigActionButton
                    variant="primary"
                    onClick={() => setIsAddProfileOpen(true)}
                  >
                    <Plus className="size-4" />
                    <span>ثبت پروفیل یا شیشه</span>
                  </BigActionButton>
                </div>
              }
            >
              <div ref={supplierFormPrintRef} className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-[#6e6e73]">سفارش:</span>
                  <select
                    aria-label="انتخاب سفارش پروفیل"
                    value={selectedOrderId}
                    onChange={(e) => setSelectedOrderId(e.target.value)}
                    className="h-10 max-w-[280px] rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-semibold dark:border-white/[0.14] dark:bg-[#2c2c2e]"
                  >
                    {productionOrders.map((ord) => (
                      <option key={ord.id} value={ord.id}>
                        {ord.code} — {ord.customerName || ord.product?.name || "سفارش"}
                      </option>
                    ))}
                  </select>
                </div>

                {profiles.length === 0 ? (
                  <ProdEmptyState
                    title="قلم پروفیل یا شیشه‌ای ثبت نشده است"
                    description="برای سفارش انتخاب‌شده پروفیل آلومینیومی یا شیشه ثبت کنید."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-[12px] border border-black/[0.08] dark:border-white/[0.12]">
                    <table className="w-full text-right text-[13px]">
                      <thead className="border-b border-black/[0.08] bg-[#f5f5f7] text-[12px] font-semibold text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                        <tr>
                          <th className="py-3 px-3">بارکد</th>
                          <th className="py-3 px-3">نوع</th>
                          <th className="py-3 px-3">عنوان</th>
                          <th className="py-3 px-3 text-center">ابعاد</th>
                          <th className="py-3 px-3 text-center">تعداد</th>
                          <th className="py-3 px-3">تأمین‌کننده</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                        {profiles.map((p) => (
                          <tr key={p.id}>
                            <td className="py-3 px-3 font-mono font-bold text-[#007aff]">{p.barcode}</td>
                            <td className="py-3 px-3">{p.itemType === "GLASS" ? "شیشه" : p.itemType === "PROFILE" ? "پروفیل" : "پنل"}</td>
                            <td className="py-3 px-3 font-semibold">{p.title}</td>
                            <td className="py-3 px-3 text-center font-mono">{p.dimensions}</td>
                            <td className="py-3 px-3 text-center font-bold">
                              {toFa(p.quantity)} {p.unit}
                            </td>
                            <td className="py-3 px-3 text-[12px] text-[#6e6e73]">{p.supplierName || "تأمین داخلی"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </ProdSection>
          )}
        </div>
      )}

      {/* ───────────────────────── ابزار ثانویه: قراردادها (بارگذاری تنبل) ───────────────────────── */}
      {activeTool === "contracts" && (
        <ProdSection
          title="قراردادها و تسویه مرحله‌ای"
          helper="مدیریت قرارداد پروژه‌ها، دریافت‌ها و مانده حساب مشتریان"
          actions={
            <Button
              variant="outline"
              onClick={() => refetchContracts()}
              className="h-10 gap-1.5 rounded-[12px] text-[13px]"
            >
              <RefreshCw className="size-4" />
              تازه‌سازی
            </Button>
          }
        >
          {allContracts.length === 0 ? (
            <ProdEmptyState
              title="قراردادی ثبت نشده است"
              description="از بخش سفارش‌ها و گزینه «قرارداد و اقساط» می‌توانید برای هر سفارش قرارداد ثبت کنید."
            />
          ) : (
            <div className="overflow-x-auto rounded-[12px] border border-black/[0.08] dark:border-white/[0.12]">
              <table className="w-full text-right text-[13px]">
                <thead className="border-b border-black/[0.08] bg-[#f5f5f7] text-[12px] font-semibold text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                  <tr>
                    <th className="py-3 px-3">شماره قرارداد</th>
                    <th className="py-3 px-3">سفارش</th>
                    <th className="py-3 px-3">مشتری</th>
                    <th className="py-3 px-3 text-center">مبلغ کل</th>
                    <th className="py-3 px-3 text-center">پرداخت‌شده</th>
                    <th className="py-3 px-3 text-center">مانده</th>
                    <th className="py-3 px-3 text-center">مرحله</th>
                    <th className="py-3 px-3 text-center">اقدام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {allContracts.map((c) => {
                    const remaining = Math.max(0, c.totalAmount - c.paidAmount - c.discount);
                    return (
                      <tr key={c.id}>
                        <td className="py-3 px-3 font-mono font-bold text-[#248a3d]">
                          {c.contractNumber}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono text-[12px] text-[#007aff]">
                            {c.productionOrder?.code || "—"}
                          </div>
                          <div className="font-semibold">
                            {c.productionOrder?.projectTitle || c.productionOrder?.product?.name || "پروژه"}
                          </div>
                        </td>
                        <td className="py-3 px-3">{c.productionOrder?.customerName || "—"}</td>
                        <td className="py-3 px-3 text-center font-mono font-bold">{money(c.totalAmount)}</td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-[#248a3d]">{money(c.paidAmount)}</td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-[#b25000]">{money(remaining)}</td>
                        <td className="py-3 px-3 text-center">
                          <StationChip code={c.productionOrder?.currentStage || "SAW"} size="sm" short />
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => setContractOrderId(c.productionOrderId)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#248a3d] px-3 text-[12px] font-semibold text-white hover:bg-[#1d7232]"
                          >
                            <FileCheck2 className="size-3.5" />
                            <span>مدیریت دریافتی</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </ProdSection>
      )}

      {/* ───────────────────────── ابزار ثانویه: ابزارآلات و دارایی‌ها ───────────────────────── */}
      {activeTool === "tools" && <WorkshopToolsTab />}

      {/* ───────────────────────── ابزار ثانویه: گزارش کارگاه ───────────────────────── */}
      {activeTool === "reports" && (
        <ProdSection
          title="گزارش خلاصه عملکرد کارگاه"
          helper="آمار لحظه‌ای سفارش‌های جاری، تکمیل‌شده و تاخیرهای خط ساخت"
          actions={
            <Link
              href="/admin/reports"
              className="inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-[#007aff] px-4 text-[13px] font-semibold text-white hover:bg-[#0066d6]"
            >
              <span>مشاهده گزارش کامل در بخش گزارش‌ها</span>
            </Link>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <ProdCard padding="md">
              <div className="text-[12px] text-[#6e6e73]">کل سفارش‌های ثبت‌شده</div>
              <div className="mt-1 text-[22px] font-bold font-mono">{toFa(unifiedOrders.length)}</div>
            </ProdCard>
            <ProdCard padding="md">
              <div className="text-[12px] text-[#6e6e73]">در حال ساخت در کارگاه</div>
              <div className="mt-1 text-[22px] font-bold font-mono text-[#007aff]">{toFa(activeCount)}</div>
            </ProdCard>
            <ProdCard padding="md">
              <div className="text-[12px] text-[#6e6e73]">آماده بارگیری و نصب</div>
              <div className="mt-1 text-[22px] font-bold font-mono text-[#248a3d]">{toFa(dispatchReadyOrders.length)}</div>
            </ProdCard>
            <ProdCard padding="md">
              <div className="text-[12px] text-[#6e6e73]">دارای تاخیر</div>
              <div className="mt-1 text-[22px] font-bold font-mono text-[#d70015]">
                {toFa(unifiedOrders.filter((o) => o.isDelayed).length)}
              </div>
            </ProdCard>
          </div>
          <div className="mt-5 space-y-5">
            <DefectDossierPanel
              availableOrders={unifiedOrders.map((o) => ({
                id: o.id,
                code: o.code,
                customerName: o.customerName,
                projectTitle: o.projectTitle,
              }))}
              availableUsers={availableWorkshopUsers}
            />
            <StationMemoryPanel availableUsers={availableWorkshopUsers} />
          </div>
        </ProdSection>
      )}

      {/* ───────────────────────── مودال‌ها و پنجره‌های جانبی ───────────────────────── */}
      {/* پیش‌نمایش لیبل بارکد */}
      <Dialog open={!!selectedLabelItem} onOpenChange={() => setSelectedLabelItem(null)}>
        <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] overflow-y-auto p-0 flex flex-col rounded-[16px]">
          <div className="flex items-center justify-between border-b border-black/[0.08] bg-white px-5 py-4 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
            <DialogTitle className="text-[15px] font-semibold">پیش‌نمایش برچسب بارکد قطعه</DialogTitle>
            <BigActionButton
              variant="primary"
              onClick={() =>
                void print50x50LabelsElement(
                  labelPrintRef.current,
                  `لیبل-${selectedLabelItem?.barcode || "part"}`,
                )
              }
            >
              <Printer className="size-4" />
              چاپ برچسب
            </BigActionButton>
          </div>
          <div className="p-6 flex justify-center">
            {selectedLabelItem && (
              <div ref={labelPrintRef} className="printable-doc piece-label-50-sheet">
                <div className="piece-label-50-page shadow-md">
                  <PieceLabel50
                    data={buildPieceLabelData(
                      selectedOrder
                        ? { ...selectedOrder, cuttingListItems: cuttingItems }
                        : {
                            code: selectedLabelItem.productionOrder?.code,
                            product: selectedLabelItem.productionOrder?.product,
                            cuttingListItems: cuttingItems,
                          },
                      selectedLabelItem,
                      1,
                    )}
                  />
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال ثبت قطعه برش جدید */}
      <Dialog open={isAddCuttingOpen} onOpenChange={setIsAddCuttingOpen}>
        <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] overflow-y-auto rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[16px] font-semibold">ثبت قطعه برش جدید</DialogTitle>
            <DialogDescription className="text-[13px]">
              مشخصات ابعاد به میلی‌متر، جنس ورق و نوار ۴ لبه را وارد کنید تا بارکد قطعه صادر شود.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2 text-[13px]">
            <div className="sm:col-span-2">
              <Label className="text-[13px] font-semibold">نام قطعه *</Label>
              <Input
                placeholder="بدنه چپ، کف یونیت، درب..."
                value={newPart.partName}
                onChange={(e) => setNewPart({ ...newPart, partName: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-[13px] font-semibold">جنس و رنگ ورق *</Label>
              <Input
                value={newPart.materialType}
                onChange={(e) => setNewPart({ ...newPart, materialType: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">طول (میلی‌متر) *</Label>
              <Input
                type="number"
                value={newPart.lengthMm}
                onChange={(e) => setNewPart({ ...newPart, lengthMm: Number(e.target.value) })}
                className="mt-1 h-10 rounded-[12px] font-mono"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">عرض (میلی‌متر) *</Label>
              <Input
                type="number"
                value={newPart.widthMm}
                onChange={(e) => setNewPart({ ...newPart, widthMm: Number(e.target.value) })}
                className="mt-1 h-10 rounded-[12px] font-mono"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">تعداد</Label>
              <Input
                type="number"
                value={newPart.quantity}
                onChange={(e) => setNewPart({ ...newPart, quantity: Number(e.target.value) })}
                className="mt-1 h-10 rounded-[12px] font-mono"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">جهت رگه چوب</Label>
              <select
                value={newPart.grainDirection}
                onChange={(e) => setNewPart({ ...newPart, grainDirection: e.target.value })}
                className="mt-1 h-10 w-full rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] dark:border-white/[0.14] dark:bg-[#2c2c2e]"
              >
                <option value="LENGTHWISE">طولی</option>
                <option value="WIDTHWISE">عرضی</option>
                <option value="NONE">بدون جهت</option>
              </select>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <BigActionButton variant="secondary" onClick={() => setIsAddCuttingOpen(false)}>
              انصراف
            </BigActionButton>
            <BigActionButton
              variant="primary"
              disabled={!newPart.partName || !selectedOrderId || addCuttingMutation.isPending}
              onClick={() =>
                addCuttingMutation.mutate({ ...newPart, productionOrderId: selectedOrderId })
              }
            >
              {addCuttingMutation.isPending ? "در حال ثبت..." : "ثبت و صدور بارکد"}
            </BigActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال ثبت پروفیل و شیشه */}
      <Dialog open={isAddProfileOpen} onOpenChange={setIsAddProfileOpen}>
        <DialogContent className="w-[92vw] max-w-2xl rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[16px] font-semibold">ثبت پروفیل یا شیشه جدید</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2 text-[13px]">
            <div>
              <Label className="text-[13px] font-semibold">نوع قلم *</Label>
              <select
                value={newProfile.itemType}
                onChange={(e) => setNewProfile({ ...newProfile, itemType: e.target.value })}
                className="mt-1 h-10 w-full rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px]"
              >
                <option value="GLASS">شیشه</option>
                <option value="PROFILE">پروفیل آلومینیوم</option>
                <option value="INFILL">پنل تزیینی</option>
              </select>
            </div>
            <div>
              <Label className="text-[13px] font-semibold">عنوان *</Label>
              <Input
                value={newProfile.title}
                onChange={(e) => setNewProfile({ ...newProfile, title: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">ابعاد</Label>
              <Input
                value={newProfile.dimensions}
                onChange={(e) => setNewProfile({ ...newProfile, dimensions: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">تعداد</Label>
              <Input
                type="number"
                value={newProfile.quantity}
                onChange={(e) => setNewProfile({ ...newProfile, quantity: Number(e.target.value) })}
                className="mt-1 h-10 rounded-[12px] font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-[13px] font-semibold">تأمین‌کننده</Label>
              <Input
                value={newProfile.supplierName}
                onChange={(e) => setNewProfile({ ...newProfile, supplierName: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <BigActionButton variant="secondary" onClick={() => setIsAddProfileOpen(false)}>
              انصراف
            </BigActionButton>
            <BigActionButton
              variant="primary"
              disabled={!newProfile.title || !selectedOrderId || addProfileMutation.isPending}
              onClick={() =>
                addProfileMutation.mutate({ ...newProfile, productionOrderId: selectedOrderId })
              }
            >
              ثبت
            </BigActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال ثبت حواله بارگیری و نصب */}
      <Dialog open={isAddInstallationOpen} onOpenChange={setIsAddInstallationOpen}>
        <DialogContent className="w-[92vw] max-w-2xl rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[16px] font-semibold">
              ثبت برنامه بارگیری و نصب در محل مشتری
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2 text-[13px]">
            <div>
              <Label className="text-[13px] font-semibold">نام مشتری *</Label>
              <Input
                value={newInstall.customerName}
                onChange={(e) => setNewInstall({ ...newInstall, customerName: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">شماره تماس</Label>
              <Input
                value={newInstall.contactPhone}
                onChange={(e) => setNewInstall({ ...newInstall, contactPhone: e.target.value })}
                className="mt-1 h-10 rounded-[12px] font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-[13px] font-semibold">آدرس دقیق محل نصب *</Label>
              <Input
                value={newInstall.projectAddress}
                onChange={(e) => setNewInstall({ ...newInstall, projectAddress: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">راننده و خودرو</Label>
              <Input
                value={newInstall.driverName}
                onChange={(e) => setNewInstall({ ...newInstall, driverName: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">سرپرست تیم نصب</Label>
              <Input
                value={newInstall.installerLead}
                onChange={(e) => setNewInstall({ ...newInstall, installerLead: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-[13px] font-semibold block mb-1">تاریخ اعزام</Label>
              <JalaliDateInput
                value={newInstall.scheduledDate}
                onChange={(val) => setNewInstall({ ...newInstall, scheduledDate: val || "" })}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <BigActionButton variant="secondary" onClick={() => setIsAddInstallationOpen(false)}>
              انصراف
            </BigActionButton>
            <BigActionButton
              variant="primary"
              disabled={
                !newInstall.customerName ||
                !newInstall.projectAddress ||
                addInstallationMutation.isPending
              }
              onClick={() =>
                addInstallationMutation.mutate({
                  ...newInstall,
                  productionOrderId: selectedOrderId || undefined,
                })
              }
            >
              ثبت حواله
            </BigActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ویزارد ثبت سفارش جدید */}
      {isAddOrderOpen && (
        <ModernOrderWizard
          open={isAddOrderOpen}
          initialDraftId={resumeDraftId}
          initialLocalDraftPayload={resumeLocalDraftPayload}
          onActiveDraftChange={({ id }) => {
            writeActiveWizardSession(
              "wood-industry",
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
            clearActiveWizardSession("wood-industry", currentUser?.id);
            clearActiveWizardSession("wood-industry", "anon");
            setIsAddOrderOpen(false);
            setResumeDraftId(null);
            setResumeLocalDraftPayload(null);
            void draftsQuery.refetch();
          }}
          onSuccess={() => {
            clearActiveWizardSession("wood-industry", currentUser?.id);
            clearActiveWizardSession("wood-industry", "anon");
            queryClient.invalidateQueries({ queryKey: ["production-orders"] });
            queryClient.invalidateQueries({ queryKey: ["wood-order-drafts"] });
            void refetchMatrix();
          }}
        />
      )}

      {/* مودال ثبت رسید خرید انبار */}
      <Dialog open={isAddInboundOpen} onOpenChange={setIsAddInboundOpen}>
        <DialogContent className="w-[94vw] max-w-2xl rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[16px] font-semibold">ثبت رسید خرید جدید انبار</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2 text-[13px]">
            <div>
              <Label className="text-[13px] font-semibold">نام تأمین‌کننده *</Label>
              <Input
                value={newInbound.supplierName}
                onChange={(e) => setNewInbound({ ...newInbound, supplierName: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">شماره بارنامه یا فاکتور</Label>
              <Input
                value={newInbound.waybillNumber}
                onChange={(e) => setNewInbound({ ...newInbound, waybillNumber: e.target.value })}
                className="mt-1 h-10 rounded-[12px] font-mono"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">نام راننده</Label>
              <Input
                value={newInbound.driverName}
                onChange={(e) => setNewInbound({ ...newInbound, driverName: e.target.value })}
                className="mt-1 h-10 rounded-[12px]"
              />
            </div>
            <div>
              <Label className="text-[13px] font-semibold">شماره پلاک</Label>
              <Input
                value={newInbound.truckPlate}
                onChange={(e) => setNewInbound({ ...newInbound, truckPlate: e.target.value })}
                className="mt-1 h-10 rounded-[12px] font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-[13px] font-semibold">انبار مقصد *</Label>
              <select
                value={newInbound.warehouseId}
                onChange={(e) => setNewInbound({ ...newInbound, warehouseId: e.target.value })}
                className="mt-1 h-10 w-full rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px]"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 space-y-2 border-t pt-3">
              <div className="flex items-center justify-between">
                <Label className="text-[13px] font-semibold">اقلام متصل به کالا *</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px] gap-1"
                  onClick={() =>
                    setNewInboundItems((prev) => [
                      ...prev,
                      { name: "", quantity: 1, unit: "ورق" },
                    ])
                  }
                >
                  افزودن ردیف کالا
                </Button>
              </div>
              {newInboundItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-6">
                    <ProductSearchSelect
                      value={it.productId}
                      initialProduct={
                        it.productId ? { id: it.productId, name: it.name } : null
                      }
                      placeholder="انتخاب کالای انبار..."
                      className="h-9 text-xs"
                      onChange={(prod) =>
                        setNewInboundItems((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  productId: prod?.id,
                                  name: prod?.name ?? "",
                                  unit: prod?.unit || x.unit,
                                }
                              : x,
                          ),
                        )
                      }
                    />
                  </div>
                  <Input
                    type="number"
                    min={1}
                    value={it.quantity}
                    onChange={(e) =>
                      setNewInboundItems((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) }
                            : x,
                        ),
                      )
                    }
                    className="col-span-3 h-9 text-xs font-mono text-center"
                  />
                  <Input
                    placeholder="واحد"
                    value={it.unit || ""}
                    onChange={(e) =>
                      setNewInboundItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)),
                      )
                    }
                    className="col-span-2 h-9 text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="col-span-1 text-rose-600"
                    onClick={() =>
                      setNewInboundItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    حذف
                  </Button>
                </div>
              ))}
            </div>
            <div className="sm:col-span-2">
              <Label className="text-[13px] font-semibold">توضیحات اقلام بار</Label>
              <Textarea
                rows={3}
                value={newInbound.notes}
                onChange={(e) => setNewInbound({ ...newInbound, notes: e.target.value })}
                className="mt-1 rounded-[12px]"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <BigActionButton variant="secondary" onClick={() => setIsAddInboundOpen(false)}>
              انصراف
            </BigActionButton>
            <BigActionButton
              variant="primary"
              disabled={
                !newInbound.supplierName.trim() ||
                newInboundItems.length === 0 ||
                newInboundItems.some((i) => !i.productId || !i.quantity || i.quantity <= 0) ||
                createInboundMutation.isPending
              }
              onClick={() =>
                createInboundMutation.mutate({
                  ...newInbound,
                  items: newInboundItems.filter((i) => i.productId && i.name.trim()),
                })
              }
            >
              ثبت رسید خرید
            </BigActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProjectContractModal
        orderId={contractOrderId}
        open={!!contractOrderId}
        onOpenChange={(open) => !open && setContractOrderId(null)}
      />

      {dossierId && (
        <ProjectJourneyDetailDialog
          key={dossierId}
          open
          orderId={dossierId}
          onOpenChange={(open) => !open && setDossierId(null)}
          onOpenSendToCustomer={setShareOrder}
        />
      )}

      {shareOrder && (
        <SendToCustomerDialog
          open
          order={shareOrder}
          onOpenChange={(open) => !open && setShareOrder(null)}
        />
      )}

      <ParametricBomDialog
        open={isParametricBomOpen}
        onOpenChange={setIsParametricBomOpen}
        orders={productionOrders as any}
        defaultOrderId={selectedOrderId}
      />

      <ProjectPostersDialog open={isPostersOpen} onOpenChange={setIsPostersOpen} />

      <KardoAiStudioModal
        open={Boolean(kardoAiOrderId)}
        onOpenChange={(open) => !open && setKardoAiOrderId(null)}
        order={selectedKardoAiOrder}
        cuttingItems={kardoAiCuttingItems}
        onSyncWithLine={handleSyncKardoAi}
      />

      <Dialog open={isLinear1DOpen} onOpenChange={setIsLinear1DOpen}>
        <DialogContent dir="rtl" className="max-w-6xl max-h-[90vh] overflow-y-auto rounded-[16px]">
          <DialogHeader>
            <DialogTitle>بهینه‌ساز برش شاخه‌ای پروفیل</DialogTitle>
          </DialogHeader>
          <LinearOptimizerWorkspace
            orderName={
              (selectedOrder as any)?.projectTitle ||
              (selectedOrder as any)?.code ||
              "برش شاخه‌ای کارگاه"
            }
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

      <Dialog open={isFreeformCncOpen} onOpenChange={setIsFreeformCncOpen}>
        <DialogContent dir="rtl" className="max-w-6xl max-h-[90vh] overflow-y-auto rounded-[16px]">
          <DialogHeader>
            <DialogTitle>چیدمان اشکال سی‌ان‌سی و خروجی نقشه</DialogTitle>
          </DialogHeader>
          <FreeformNestingWorkspace
            orderName={
              (selectedOrder as any)?.projectTitle ||
              (selectedOrder as any)?.code ||
              "پروژه کارگاه"
            }
            orderParts={freeformOrderParts}
            sourceOrderId={selectedOrderId || undefined}
          />
        </DialogContent>
      </Dialog>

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

      <JobCostingDialog orderId={costingOrderId} onClose={() => setCostingOrderId(null)} />

      {sheetOrder && <SheetReceiptsDialog order={sheetOrder} onClose={() => setSheetOrder(null)} />}

      <OrderShortageProcurementDialog
        open={Boolean(shortageOrder)}
        onOpenChange={(open) => !open && setShortageOrder(null)}
        orderId={shortageOrder?.id ?? null}
        orderCode={shortageOrder?.code}
        customerName={shortageOrder?.customerName}
        orderStatus={shortageOrder?.status}
        onSuccess={() => {
          void refetchMatrix();
          void refetchOrders();
        }}
      />

      {purchaseDeliveryOpen && (
        <PurchaseSheetDeliveryDialog onClose={() => setPurchaseDeliveryOpen(false)} />
      )}

      <DriverDispatchDialog
        open={Boolean(dispatchInstallation)}
        onOpenChange={(open) => !open && setDispatchInstallation(null)}
        installation={dispatchInstallation}
        onSuccess={() => {
          setDispatchInstallation(null);
          refetchInstallations();
        }}
      />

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
            grainDirection:
              (offcutAssignItem.grainDirection as "NONE" | "LENGTHWISE" | "WIDTHWISE") || "NONE",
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

      <WorkstationsManagementDialog
        open={isWorkstationsOpen}
        onOpenChange={(op) => {
          setIsWorkstationsOpen(op);
          if (!op) setWorkstationsInitialStationCode(null);
        }}
        initialOrderId={selectedOrderId || null}
        initialStationCode={workstationsInitialStationCode}
      />

      <PartBarcodeReprintDialog
        open={!!reprintPartItem}
        onOpenChange={(op) => !op && setReprintPartItem(null)}
        part={reprintPartItem}
        onSuccess={() => refetchCutting()}
      />

      <MobileBarcodeCameraDialog
        open={isQuickScanOpen}
        onOpenChange={setIsQuickScanOpen}
        onScan={(scanned) => {
          toast({
            title: "بارکد شناسایی شد",
            description: `بارکد «${scanned}» اسکن شد.`,
          });
          setIsQuickScanOpen(false);
        }}
      />

      {/* مودال توقف موقت سفارش */}
      <Dialog open={isPauseModalOpen} onOpenChange={setIsPauseModalOpen}>
        <DialogContent className="sm:max-w-md rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold flex items-center gap-2 text-[#b25000]">
              <Pause className="size-4" />
              <span>توقف موقت سفارش</span>
            </DialogTitle>
            <DialogDescription className="text-[13px]">
              با توقف سفارش، ایستگاه‌های کارگاه تا فعال‌سازی دوباره روی این سفارش کار نمی‌کنند.
            </DialogDescription>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-3 py-2 text-[13px]">
              <div className="rounded-[12px] bg-[#b25000]/10 p-3 space-y-1">
                <div>کد سفارش: <span className="font-mono font-bold">{selectedOrder.code}</span></div>
                <div>مشتری: {selectedOrder.customerName || "—"}</div>
                <div className="flex items-center gap-2">
                  <span>ایستگاه فعلی:</span>
                  <StationChip code={selectedOrder.currentStage || "SAW"} size="sm" />
                </div>
              </div>
              <div>
                <Label className="text-[13px] font-semibold">علت توقف (اختیاری)</Label>
                <Input
                  className="mt-1 h-10 rounded-[12px]"
                  placeholder="مثلاً: در انتظار تایید رنگ توسط مشتری"
                  value={pauseReasonText}
                  onChange={(e) => setPauseReasonText(e.target.value)}
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <BigActionButton variant="secondary" onClick={() => setIsPauseModalOpen(false)}>
              انصراف
            </BigActionButton>
            <BigActionButton
              variant="primary"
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
              تایید توقف
            </BigActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال تکمیل و بستن سفارش */}
      <Dialog open={isCloseModalOpen} onOpenChange={setIsCloseModalOpen}>
        <DialogContent className="sm:max-w-md rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold flex items-center gap-2 text-[#248a3d]">
              <CheckCircle2 className="size-4" />
              <span>تکمیل و بستن سفارش</span>
            </DialogTitle>
            <DialogDescription className="text-[13px]">
              {packingStation
                ? `تایید قطعات در ایستگاه ${stationLabelFa(packingStation)} از تبلت ایستگاه انجام می‌شود.`
                : "با تایید، وضعیت سفارش به تکمیل‌شده تغییر می‌کند."}
            </DialogDescription>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-3 py-2 text-[13px]">
              <div className="rounded-[12px] bg-[#248a3d]/10 p-3 space-y-1">
                <div>سفارش: <span className="font-mono font-bold">{selectedOrder.code}</span></div>
                <div>مشتری: {selectedOrder.customerName || "—"}</div>
              </div>
              {!packingStation && (
                <div>
                  <Label className="text-[13px] font-semibold">یادداشت پایانی (اختیاری)</Label>
                  <Textarea
                    className="mt-1 rounded-[12px]"
                    rows={3}
                    value={closeNotesText}
                    onChange={(e) => setCloseNotesText(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            <BigActionButton variant="secondary" onClick={() => setIsCloseModalOpen(false)}>
              انصراف
            </BigActionButton>
            {packingStation && selectedOrder ? (
              <Link
                href={`/admin/wood-industry/station?station=${encodeURIComponent(packingStation)}&order=${encodeURIComponent(selectedOrder.id)}`}
                className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-[#248a3d] px-4 text-[13px] font-semibold text-white"
              >
                بررسی قطعات در تبلت ایستگاه
              </Link>
            ) : (
              <BigActionButton
                variant="success"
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
                تایید و بستن سفارش
              </BigActionButton>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال لغو یا حذف سفارش */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="sm:max-w-md rounded-[16px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold flex items-center gap-2 text-[#d70015]">
              <Trash2 className="size-4" />
              <span>لغو یا حذف سفارش</span>
            </DialogTitle>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-3 py-2 text-[13px]">
              <div className="rounded-[12px] bg-[#d70015]/10 p-3 space-y-1">
                <div>کد سفارش: <span className="font-mono font-bold">{selectedOrder.code}</span></div>
                <div>مشتری: {selectedOrder.customerName || "—"}</div>
              </div>
              <div className="space-y-2">
                <label className="flex items-start gap-2 rounded-[12px] border p-3 cursor-pointer">
                  <input
                    type="radio"
                    name="deleteType"
                    checked={deleteType === "cancel"}
                    onChange={() => setDeleteType("cancel")}
                    className="mt-1"
                  />
                  <div>
                    <div className="font-semibold">لغو سفارش (پیشنهادی)</div>
                    <div className="text-[12px] text-[#6e6e73]">
                      سابقه سفارش باقی می‌ماند ولی از صف کارگاه خارج می‌شود.
                    </div>
                  </div>
                </label>
                <label className="flex items-start gap-2 rounded-[12px] border p-3 cursor-pointer">
                  <input
                    type="radio"
                    name="deleteType"
                    checked={deleteType === "hardDelete"}
                    onChange={() => setDeleteType("hardDelete")}
                    className="mt-1"
                  />
                  <div>
                    <div className="font-semibold text-[#d70015]">حذف همیشگی</div>
                    <div className="text-[12px] text-[#6e6e73]">
                      اطلاعات و سوابق این سفارش به صورت کامل پاک می‌شود.
                    </div>
                  </div>
                </label>
              </div>
              <div>
                <Label className="text-[13px] font-semibold">دلیل (اختیاری)</Label>
                <Input
                  className="mt-1 h-10 rounded-[12px]"
                  value={deleteReasonText}
                  onChange={(e) => setDeleteReasonText(e.target.value)}
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <BigActionButton variant="secondary" onClick={() => setIsDeleteModalOpen(false)}>
              انصراف
            </BigActionButton>
            <BigActionButton
              variant="danger"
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
              {deleteType === "hardDelete" ? "حذف همیشگی" : "تایید لغو"}
            </BigActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ProdPage>
  );
}
