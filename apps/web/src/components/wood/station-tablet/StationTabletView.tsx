"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Scissors,
  Wrench,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Info,
  ChevronRight,
  ChevronDown,
  Eye,
  FileText,
  Boxes,
  HelpCircle,
  ShieldCheck,
  ShieldAlert,
  Play,
  Pause,
  Printer,
  Layers,
  ArrowRight,
  Radio,
  UserCheck,
  Barcode,
  Search,
  Check,
  CornerDownLeft,
  Crosshair,
  CornerUpRight,
  Palette,
  Flame,
  Truck,
  Layers3,
  Camera,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  finishWorkshopPacking,
  type PendingWorkshopPiece,
  getStationQueue,
  processStationHandover,
  processShopFloorScan,
  getWoodWorkstations,
  getOffcuts,
  createOffcut,
  getActiveWorkSessions,
  startWorkSession,
  finishWorkSession,
  issuePartLabel,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { toFa } from "@/lib/format";
import { TabbedSheetsView } from "../test-blum/TabbedSheetsView";
import {
  optimizeMultiMaterial,
  type SheetResult,
  type PlacedPart,
  type StockOffcutInput,
} from "../test-blum/nesting-engine";
import { buildAllSheetsCombinedDxf, triggerTextDownload } from "../test-blum/sheet-dxf-exporter";
import { build2DCuttingReportHtml, openPrintableCuttingReport } from "../test-blum/cutting-report-pdf";
import type { RawPartItem } from "../test-blum/edge-deduction";
import { Label5x5Modal } from "../test-blum/Label5x5Modal";
import { generatePartLabelData, type LabelData } from "../test-blum/print-label-5x5";
import {
  generateDefaultWorkflow,
  getNextStation,
  getPartColorByStation,
  type WorkflowStep,
  STATION_CODE_MAP,
  STATION_COLORS,
} from "../test-blum/workflow-generator";
import { MasterProductionDossierModal } from "../test-blum/MasterProductionDossierModal";
import { veneerPiecesFromStation } from "../test-blum/veneer-station";
import { MobileBarcodeCameraDialog } from "@/components/wood/mobile-barcode-camera-dialog";

import { DesignPreview } from "../design-preview";
import { SurfaceSpecification } from "./SurfaceSpecification";
import { pieceSearchCode, shortPieceCode } from "@/lib/piece-search-code";
import { CncSheetQueue } from "./CncSheetQueue";
import { convertToRawPart } from "@/lib/kardo-ai/kardo-ai-engine";
import type { CncOperation, RouteStep } from "@/lib/design-library/types";

const VeneerPressWorkspace = dynamic(() => import("../test-blum/VeneerPressWorkspace").then(module => module.VeneerPressWorkspace));

const aliases: Record<string, string> = { SAND: "SANDING", PACK: "QC_PACK", CUTTING: "SAW", EDGE_BANDING: "EDGE", CNC_DRILLING: "CNC", ASSEMBLY: "ASSM", QC_PACKING: "QC_PACK", PACKING: "QC_PACK", FINISHING: "PAINT", INSTALLATION: "INST", INSTALLED: "INST" };

export type StationCode = string;

export interface StationConfig {
  code: StationCode;
  name: string;
  shortName: string;
  roleName: string;
  icon: any;
  color: string;
  description: string;
}

export const WORKSHOP_STATIONS: StationConfig[] = [
  {
    code: "SAW",
    name: "برش",
    shortName: "برش",
    roleName: "برشکار",
    icon: Scissors,
    color: "#16a34a",
    description: "نقشه چیدمان بهینه ورق، کسر تیغ اره و برش ورق‌به‌ورق",
  },
  {
    code: "EDGE",
    name: "نوار لبه",
    shortName: "نوار لبه",
    roleName: "اپراتور نوار لبه",
    icon: Layers,
    color: "#0284c7",
    description: "چسباندن نوار ۱ و ۲ میل روی اضلاع معین‌شده با ضخامت دقیق",
  },
  {
    code: "CNC",
    name: "سی ان سی",
    shortName: "سی ان سی",
    roleName: "اپراتور سی ان سی",
    icon: Wrench,
    color: "#7c3aed",
    description: "ابزارزنی طرح، جای کاسه لولا، شیار لاینر و پروفیل",
  },
  {
    code: "DRILL",
    name: "سوراخکاری",
    shortName: "سوراخکاری",
    roleName: "اپراتور سوراخکاری",
    icon: Crosshair,
    color: "#0d9488",
    description: "سوراخکاری اتصالات الیت، رولپلاک چوبی و خار طبقات",
  },
  {
    code: "MITER",
    name: "فارسی‌بر",
    shortName: "فارسی‌بر",
    roleName: "اپراتور فارسی‌بر",
    icon: CornerUpRight,
    color: "#ea580c",
    description: "برش فارسی‌بر ۴۵ درجه، تاج، پاخور و اتصالات زاویه‌ای",
  },
  {
    code: "SANDING",
    name: "سنباده",
    shortName: "سنباده",
    roleName: "اپراتور سنباده",
    icon: Sparkles,
    color: "#db2777",
    description: "سنباده زبر و نرم، خواب چوب و آماده‌سازی سطح",
  },
  {
    code: "PAINT",
    name: "رنگ",
    shortName: "رنگ",
    roleName: "استادکار رنگ",
    icon: Palette,
    color: "#d97706",
    description: "پاشش رنگ پلی‌استر، پلی‌اورتان، بتونه و سیلر/کیلر",
  },
  {
    code: "VACUUM",
    name: "وکیوم",
    shortName: "وکیوم",
    roleName: "اپراتور وکیوم",
    icon: Flame,
    color: "#6366f1",
    description: "پاشش چسب حرارتی پایه آب و پرس روکش ممبران PVC",
  },
  {
    code: "ASSM",
    name: "مونتاژ",
    shortName: "مونتاژ",
    roleName: "مونتاژکار",
    icon: Boxes,
    color: "#0891b2",
    description: "یکپارچه‌سازی قطعات بدنه، نصب ریل، لولا و یراق‌آلات",
  },
  {
    code: "QC_PACK",
    name: "کنترل کیفیت",
    shortName: "کنترل کیفیت",
    roleName: "کارشناس کنترل کیفیت",
    icon: ShieldCheck,
    color: "#059669",
    description: "بازرسی ابعاد، لبه‌ها، عدم پریدگی و بسته‌بندی نهایی",
  },
  {
    code: "LOAD",
    name: "بارگیری",
    shortName: "بارگیری",
    roleName: "مسئول بارگیری",
    icon: Truck,
    color: "#2563eb",
    description: "بارچینی در خودرو، صدور حواله خروج و تحویل به نصاب",
  },
];

function edgeBand(value?: string | null) {
  const band = value?.trim();
  return band && band !== "-" ? band : undefined;
}

export interface StationTabletViewProps {
  initialOrderId?: string;
  initialStationCode?: StationCode;
  lockStationToUser?: boolean;
  backUrl?: string;
  className?: string;
}

export function StationTabletView({
  initialOrderId,
  initialStationCode,
  lockStationToUser = false,
  backUrl,
  className,
}: StationTabletViewProps = {}) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);

  // دریافت اطلاعات ایستگاه‌های کاری جهت تطبیق با اپراتور لاگین شده
  const workstationsQuery = useQuery({
    queryKey: ["wood-workstations", currentUser?.id],
    enabled: Boolean(currentUser),
    queryFn: getWoodWorkstations,
    staleTime: 60000,
  });

  const userStation = React.useMemo(() => {
    if (!currentUser || !workstationsQuery.data) return null;
    return workstationsQuery.data.find((w) => w.isActive !== false && w.assignedUserId === currentUser.id);
  }, [currentUser, workstationsQuery.data]);

  // انتخاب ایستگاه فعال تبلت
  const [selectedStationCode, setActiveStationCode] = React.useState<StationCode>(
    (initialStationCode && (aliases[initialStationCode] || initialStationCode)) || "SAW"
  );

  const operatorView = currentUser?.role === "STAFF" || (lockStationToUser && !["ADMIN", "MANAGER"].includes(currentUser?.role ?? ""));
  const configuredStations = (workstationsQuery.data ?? []).map(row => ({ ...row, code: aliases[row.code] || row.code }));
  const stations = [...WORKSHOP_STATIONS, ...configuredStations
    .filter(row => row.isActive !== false && !WORKSHOP_STATIONS.some(st => st.code === row.code))
    .map(row => ({ code: row.code, name: row.name, shortName: row.name, roleName: row.name, icon: Wrench,
      color: row.color || "#475569", description: row.description || "" }))];
  const assignedStation = stations.find((station) => station.code === (userStation && (aliases[userStation.code] || userStation.code)));
  const stationLocked = operatorView && !!userStation;
  const availableStations = operatorView
    ? stations.filter(station => configuredStations.some(row =>
        row.code === station.code && row.isActive !== false && !row.assignedUserId))
    : stations;
  const activeStationCode = stationLocked ? assignedStation?.code
    : availableStations.find(station => station.code === selectedStationCode)?.code ?? availableStations[0]?.code;

  // انتخاب سفارش جاری
  const [selectedOrderId, setSelectedOrderId] = React.useState(initialOrderId ?? "");
  const [activeMaterialIndex, setActiveMaterialIndex] = React.useState<number>(0);

  // وضعیت برش قطعات در این سشن (شناسه قطعه => { isCut: boolean })
  const [cutPartsStatus, setCutPartsStatus] = React.useState<Record<string, { isCut: boolean }>>({});

  // حالت سوییچ چاپ خودکار با لمس قطعه یا فقط علامت‌گذاری برش (پیش‌فرض روشن جهت چاپ خودکار لیبل با لمس)
  const [autoPrintMode, setAutoPrintMode] = React.useState<boolean>(true);

  // وضعیت‌های پیش‌نمایش لیبل ۵×۵ و ثبت صدور برچسب همان نسخهٔ فیزیکی
  const [labelModalOpen, setLabelModalOpen] = React.useState<boolean>(false);
  const [activeLabelData, setActiveLabelData] = React.useState<LabelData | null>(null);
  const [activeLabelContext, setActiveLabelContext] = React.useState<{
    partId: string;
    pieceIndex: number;
  } | null>(null);
  const labelRequestRef = React.useRef<string>("");
  const nextRequestId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  // دیالوگ شناسنامه ساخت و نقشه خوشه‌ای
  const [dossierModalOpen, setDossierModalOpen] = React.useState<boolean>(false);

  // اسکن بارکد در ایستگاه‌های بعد از برش
  const [scannedBarcode, setScannedBarcode] = React.useState<string>("");
  const [activeInspectedPiece, setActiveInspectedPiece] = React.useState<any | null>(null);
  const [cameraScannerOpen, setCameraScannerOpen] = React.useState<boolean>(false);
  const [isBatchTransferring, setIsBatchTransferring] = React.useState<boolean>(false);

  // دیالوگ اعلام عیب و دوباره‌کاری
  const [defectDialogOpen, setDefectDialogOpen] = React.useState<boolean>(false);
  const [defectReason, setDefectReason] = React.useState<string>("SAW_CHIP");
  const [defectNotes, setDefectNotes] = React.useState<string>("");

  const activeStation = stations.find((s) => s.code === activeStationCode) || WORKSHOP_STATIONS[0];

  // دریافت لیست سفارشات فعال از سرور
  const ordersQuery = useQuery({
    queryKey: ["wood-station-queue", currentUser?.id, activeStationCode, initialOrderId],
    queryFn: () => getStationQueue(activeStationCode!, initialOrderId),
    enabled: Boolean(currentUser && activeStationCode),
  });

  const ordersList = ordersQuery.data?.orders || [];
  const currentOrder = ordersList.find((order) => order.id === selectedOrderId || order.code === selectedOrderId) || (initialOrderId && selectedOrderId === initialOrderId ? undefined : ordersList[0]);

  const route = currentOrder?.customRoute?.map(code => aliases[code] || code) ?? [];
  const isFinalStation = !!activeStationCode && route.at(-1) === activeStationCode;
  const [pendingPieces, setPendingPieces] = React.useState<PendingWorkshopPiece[]>([]);
  const [warehouseOffcuts, setWarehouseOffcuts] = React.useState<StockOffcutInput[]>([]);
  const cuttingItems = currentOrder?.cuttingListItems || [];

  React.useEffect(() => {
    if (activeStationCode !== "SAW" || typeof window === "undefined") return;
    let cancelled = false;
    getOffcuts({ status: "AVAILABLE" })
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setWarehouseOffcuts(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeStationCode, currentOrder?.id]);

  React.useEffect(() => {
    setActiveInspectedPiece(null);
    setPendingPieces([]);
    setCutPartsStatus({});
    setActiveMaterialIndex(0);
    setLabelModalOpen(false);
    setActiveLabelContext(null);
    setDefectDialogOpen(false);
    setDossierModalOpen(false);
  }, [currentUser?.id, activeStationCode, currentOrder?.id]);

  // تبدیل اقلام برش به فرمت مورد نیاز الگوریتم چیدمان (Nesting)
  const nestingResult = React.useMemo(() => {
    if (!cuttingItems || cuttingItems.length === 0) {
      return {
        groups: [],
        grandTotalSheets: 0,
        grandNewSheets: 0,
        grandReusedOffcuts: 0,
        grandReusedOffcutsAreaM2: 0,
        grandReusedOffcutIds: [],
        grandEstimatedSavedSheets: 0,
        grandEstimatedSavings: 0,
        grandTotalParts: 0,
        grandTotalAreaM2: 0,
        grandUsedAreaM2: 0,
        grandTotalCuts: 0,
        grandTotalCutMeters: 0,
        overallEfficiency: 0,
        totalCandidatesEvaluated: 0,
      };
    }

    const rawParts: RawPartItem[] = [];

    cuttingItems.forEach((it: any, idx: number) => {
      const qty = Number(it.quantity) || 1;
      const mat = it.materialType || "MDF سفید ۱۶ میل";
      let matId = "white_16";
      if (mat.includes("خام") || mat.includes("وانی") || mat.includes("raw")) {
        matId = "raw_mdf_16";
      } else if (mat.includes("گردو") || mat.includes("walnut")) {
        matId = "walnut_16";
      } else if (mat.includes("هایگلاس") || mat.includes("high_gloss")) {
        matId = "high_gloss_16";
      }

      rawParts.push({
        id: it.id || `part-${idx + 1}`,
        baseId: it.id || `part-${idx + 1}`,
        name: it.partName || `قطعه ${idx + 1}`,
        width: Number(it.widthMm) || 400,
        height: Number(it.lengthMm) || 600,
        pieceIndices: it.pieceStatuses?.map((piece: { index: number }) => piece.index),
        count: qty,
        quantity: qty,
        thickness: Number(it.thicknessMm) || 16,
        materialId: matId,
        material: mat,
        edges: {
          top: Boolean(it.edgeL1),
          bottom: Boolean(it.edgeL2),
          left: Boolean(it.edgeW1),
          right: Boolean(it.edgeW2),
        },
        isDoor: Boolean(it.partName?.includes("درب")),
        isCnc: Boolean(it.isCnc || it.partName?.includes("درب") || it.partName?.includes("CNC")),
        barcode: it.barcode || `ORD-${idx + 1}`,
      });
    });

    return optimizeMultiMaterial(rawParts, {
      kerf: 4,
      trim: 10,
      rotationMode: "smart",
      searchMode: "balanced",
      sawMode: "panel_saw",
      useOffcutsFirst: true,
      availableOffcuts: warehouseOffcuts,
    });
  }, [cuttingItems, warehouseOffcuts]);

  const activeGroup = nestingResult.groups[activeMaterialIndex] || nestingResult.groups[0] || null;

  const stationPieces = React.useMemo(() => cuttingItems.flatMap((item, index) => {
    const rawPart = convertToRawPart(item, index);
    const engineering = (rawPart.customWorkflowSteps?.length
      ? rawPart.customWorkflowSteps
      : generateDefaultWorkflow(rawPart)
    ).filter(step => step.active && step.stationCode === activeStationCode);
    const snapshot = item.designSnapshot;
    const steps = (snapshot?.route?.steps ?? []).filter((step: RouteStep) =>
      (aliases[step.stationCode] || step.stationCode) === activeStationCode);

    const copies = item.pieceStatuses?.length ? item.pieceStatuses
      : Array.from({ length: item.quantity }, (_, i) => ({ index: i + 1 }));
    return copies.map(copy => ({
      id: `${item.id}-${copy.index}`, baseId: item.id, pieceIndex: Number(copy.index),
      snapshot, steps, engineering, notes: item.notes, grainDirection: item.grainDirection,
      allowRotation: (item as { allowRotation?: boolean | null }).allowRotation,
      name: item.partName, material: item.materialType, width: item.widthMm,
      height: item.lengthMm, thickness: item.thicknessMm,
      barcode: copy.pieceBarcode || `${item.barcode}-${copy.index}`,
      edges: { top: edgeBand(item.edgeL1), bottom: edgeBand(item.edgeL2), left: edgeBand(item.edgeW1), right: edgeBand(item.edgeW2) },
    }));
  }), [cuttingItems, activeStationCode]);
  const completedPieces = stationPieces.filter(piece => cutPartsStatus[piece.id]?.isCut);
  const veneerPieces = React.useMemo(() => activeStationCode === "VACUUM" ? veneerPiecesFromStation(stationPieces) : [],
    [activeStationCode, stationPieces]);
  const transferLock = React.useRef(false);

  // جهش ایستگاه به سرور
  const handoverMutation = useMutation({
    mutationFn: (body: any) => processStationHandover(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-station-queue"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "خطا در ثبت وضعیت قطعه در سرور");
    },
  });

  // جلسهٔ کار پایدار: زمان اپراتور در سرور می‌ماند، نه فقط در حافظهٔ مرورگر.
  const activeSessionsQuery = useQuery({
    queryKey: ["active-work-sessions", currentUser?.id],
    queryFn: () => getActiveWorkSessions(),
    enabled: Boolean(currentUser),
    refetchInterval: 60000,
  });
  const currentWorkSession = React.useMemo(() => {
    if (!currentUser || !currentOrder) return null;
    return (
      (activeSessionsQuery.data || []).find(
        (row) =>
          row.productionOrderId === currentOrder.id &&
          row.stationCode === activeStationCode &&
          (!row.operatorUserId || row.operatorUserId === currentUser.id),
      ) || null
    );
  }, [activeSessionsQuery.data, currentUser, currentOrder, activeStationCode]);

  const sessionRequestKey = currentOrder
    ? `kardo_ws_request_${currentOrder.id}_${activeStationCode}`
    : "";
  const startSessionMutation = useMutation({
    mutationFn: async () => {
      if (!currentOrder || !activeStationCode) throw new Error("سفارش یا ایستگاه مشخص نیست.");
      let requestId = "";
      try {
        requestId = sessionStorage.getItem(sessionRequestKey) || "";
      } catch {}
      if (!requestId) {
        requestId = nextRequestId();
        try {
          sessionStorage.setItem(sessionRequestKey, requestId);
        } catch {}
      }
      return startWorkSession({
        requestId,
        productionOrderId: currentOrder.id,
        stationCode: activeStationCode,
        notes: `شروع کار ${currentUser?.fullName || ""}`.trim(),
      });
    },
    onSuccess: () => {
      try {
        sessionStorage.removeItem(sessionRequestKey);
      } catch {}
      queryClient.invalidateQueries({ queryKey: ["active-work-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["rep", "workshop"] });
      toast.success("جلسهٔ کار آغاز شد و زمان‌سنج در سرور ثبت شد.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "ثبت شروع جلسهٔ کار ناموفق بود.");
    },
  });
  const finishSessionMutation = useMutation({
    mutationFn: (id: string) => finishWorkSession(id),
    onSuccess: () => {
      try {
        sessionStorage.removeItem(sessionRequestKey);
      } catch {}
      queryClient.invalidateQueries({ queryKey: ["active-work-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["rep", "workshop"] });
      toast.success("جلسهٔ کار بسته شد و دقیقه‌های کار به سفارش افزوده شد.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "ثبت پایان جلسهٔ کار ناموفق بود.");
    },
  });

  // ثبت صدور برچسب نسخهٔ فیزیکی از همان مودال عادی میز کار.
  const labelIssueMutation = useMutation({
    mutationFn: async () => {
      if (!activeLabelContext) throw new Error("قطعهٔ برچسب مشخص نیست.");
      return issuePartLabel(activeLabelContext.partId, {
        requestId: labelRequestRef.current,
        pieceIndex: activeLabelContext.pieceIndex,
        printedBy: currentUser?.fullName || currentUser?.username || "اپراتور کارگاه",
      });
    },
    onSuccess: (data) => {
      labelRequestRef.current = nextRequestId();
      queryClient.invalidateQueries({ queryKey: ["part-labels"] });
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      queryClient.invalidateQueries({ queryKey: ["rep", "workshop"] });
      toast.success(
        `برچسب نسخهٔ ${toFa(data.pieceIndex)} ثبت شد (${toFa(data.piecePrintCount)} بار تاکنون).`,
      );
    },
    onError: (err: any) => {
      toast.error(err?.message || "ثبت صدور برچسب ناموفق بود.");
    },
  });

  // ثبت برش قطعه توسط برشکار با کلیک مستقیم روی نقشه ورق
  const handleSawPartClick = async (
    part: PlacedPart,
    sheetIdx: number,
    partIdx: number,
    shouldPrint: boolean
  ) => {
    if (!currentOrder) return;
    const currentIsCut = Boolean(cutPartsStatus[part.id]?.isCut);
    const newIsCut = !currentIsCut;

    // ۱. به‌روزرسانی رنگ قطعه به سبز در کلاینت
    setCutPartsStatus((prev) => ({
      ...prev,
      [part.id]: { isCut: newIsCut },
    }));

    if (newIsCut) {
      toast.success(`✓ قطعه ${part.name} برای انتقال علامت خورد`);

      // ۲. در صورت فعال بودن چاپ خودکار با لمس، لیبل ۵×۵ باز شود
      if (shouldPrint) {
        const label = await generatePartLabelData({
          part,
          orderName: currentOrder.projectTitle || currentOrder.code,
          orderCode: currentOrder.code,
          workflow: part.workflow,
        });
        setActiveLabelContext({
          partId: part.baseId || part.id,
          pieceIndex: Number(part.pieceIndex) || 1,
        });
        labelRequestRef.current = nextRequestId();
        setActiveLabelData(label);
        setLabelModalOpen(true);
      }
    } else {
      toast.info(`علامت برش قطعه ${part.name} برداشته شد.`);
    }
  };

  // پیش‌نمایش و چاپ دسته‌ای همه لیبل‌های ورق
  const handlePrintSheetLabels = async (sheet: SheetResult) => {
    if (!currentOrder || !sheet.parts || sheet.parts.length === 0) return;
    const firstPart = sheet.parts[0];
    const label = await generatePartLabelData({
      part: firstPart,
      orderName: currentOrder.projectTitle || currentOrder.code,
      orderCode: currentOrder.code,
      workflow: firstPart.workflow,
    });
    setActiveLabelContext({
      partId: firstPart.baseId || firstPart.id,
      pieceIndex: Number(firstPart.pieceIndex) || 1,
    });
    labelRequestRef.current = nextRequestId();
    setActiveLabelData(label);
    setLabelModalOpen(true);
  };

  // تعداد قطعات برش خورده در سشن جاری
  const cutPartsCount = React.useMemo(() => {
    return Object.values(cutPartsStatus).filter((s) => s.isCut).length;
  }, [cutPartsStatus]);

  // انتقال دسته‌ای قطعات برش خورده به ایستگاه‌های خوشه‌ای بعدی (سی‌ان‌سی / نوار لبه و ...)
  const handleBatchTransferCutParts = async () => {
    if (!currentOrder || transferLock.current) return;
    const cutPlacedParts: PlacedPart[] = [];
    nestingResult.groups.forEach((g) => {
      g.sheets.forEach((sh) => {
        sh.parts.forEach((p) => {
          if (cutPartsStatus[p.id]?.isCut) {
            cutPlacedParts.push(p);
          }
        });
      });
    });

    if (cutPlacedParts.length === 0) {
      toast.error("هنوز هیچ قطعه‌ای روی نقشه برش علامت نخورده است. لطفاً قطعات برش‌خورده را لمس نمایید.");
      return;
    }

    transferLock.current = true;
    setIsBatchTransferring(true);
    let cncCount = 0;
    let edgeCount = 0;
    let otherCount = 0;

    try {
      for (const part of cutPlacedParts) {
        const sawIndex = route.indexOf("SAW");
        const destination = sawIndex >= 0 ? route[sawIndex + 1] : getNextStation(part.workflow).stationCode;
        if (!destination) throw new Error("ایستگاه بعد از برش تعریف نشده است.");
        if (destination === "CNC") cncCount++;
        else if (destination === "EDGE") edgeCount++;
        else otherCount++;

        await handoverMutation.mutateAsync({
          productionOrderId: currentOrder.id,
          partId: part.baseId || part.id,
          pieceIndex: part.pieceIndex || 1,
          fromStationCode: "SAW",
          toStationCode: destination,
          status: "ACCEPTED",
          disposition: "ACCEPTED",
          operatorName: currentUser?.fullName || "اپراتور برش",
        });
        setCutPartsStatus((prev) => ({ ...prev, [part.id]: { isCut: false } }));
      }

      toast.success(
        `✓ انتقال دسته‌ای انجام شد: ${toFa(cutPlacedParts.length)} قطعه با موفقیت به ایستگاه‌های بعدی هدایت شدند (سی ان سی: ${toFa(cncCount)}، نوار لبه: ${toFa(edgeCount)}${otherCount > 0 ? `، سایر: ${toFa(otherCount)}` : ""}).`
      );
    } catch {
      toast.error("خطا در ارسال وضعیت برخی قطعات به سرور.");
    } finally {
      transferLock.current = false;
      setIsBatchTransferring(false);
    }
  };

  // پردازش اسکن بارکد در ایستگاه‌های بعد از برش
  const handleBarcodeSubmit = (code: string) => {
    if (!code || !code.trim()) {
      toast.error("لطفاً بارکد قطعه را وارد یا اسکن کنید.");
      return;
    }

    const cleanCode = code.trim().toUpperCase();

    const exact = stationPieces.find(piece => piece.barcode.toUpperCase() === cleanCode || piece.id.toUpperCase() === cleanCode);
    const matches = exact ? [exact] : stationPieces.filter(piece => shortPieceCode(piece.barcode) === pieceSearchCode(cleanCode));
    if (matches.length > 1) {
      toast.error("این کد کوتاه چند نتیجه دارد. بارکد کامل قطعه را اسکن کنید.");
      return;
    }
    const foundPart = matches[0];

    if (foundPart) {
      setActiveInspectedPiece(foundPart);
      setScannedBarcode("");
      toast.success(`نقشه فنی قطعه ${foundPart.name} بازخوانی شد.`);
    } else {
      setActiveInspectedPiece(null);
      toast.error("این بارکد در صف این سفارش و ایستگاه پیدا نشد.");
    }
  };

  // تأیید انجام کار در ایستگاه جاری و ارسال به ایستگاه بعدی
  async function transferCompletedPieces() {
    if (transferLock.current || !currentOrder || !activeStationCode || !stationPieces.length) return;
    const index = route.indexOf(activeStationCode);
    const destination = index >= 0 ? route[index + 1] : undefined;
    if (!destination) {
      toast.info("ایستگاه بعدی در مسیر این سفارش تعریف نشده است. مسیر یا تحویل نهایی را در پروندهٔ سفارش بررسی کنید.");
      return;
    }
    transferLock.current = true;
    setIsBatchTransferring(true);
    try {
      for (const piece of stationPieces) {
        await processStationHandover({
          productionOrderId: currentOrder.id, partId: piece.baseId, pieceIndex: piece.pieceIndex,
          fromStationCode: activeStationCode, toStationCode: destination,
          status: "ACCEPTED", disposition: "ACCEPTED",
          operatorName: currentUser?.fullName || activeStation.roleName,
        });
      }
      toast.success(`تحویل ${toFa(stationPieces.length)} قطعه به ${WORKSHOP_STATIONS.find(station => station.code === destination)?.shortName || destination} ثبت شد.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ثبت انتقال ناموفق بود.");
    } finally {
      await Promise.all(["wood-station-queue", "production-matrix", "shopfloor-matrix", "production-orders", "cutting-list"].map(key =>
        queryClient.invalidateQueries({ queryKey: [key] })
      ));
      transferLock.current = false;
      setIsBatchTransferring(false);
    }
  }

  async function finishPacking() {
    if (transferLock.current || !currentOrder || !activeStationCode || !isFinalStation) return;
    transferLock.current = true;
    setIsBatchTransferring(true);
    try {
      const result = await finishWorkshopPacking(currentOrder.id, activeStationCode, completedPieces.map(piece => piece.id));
      setPendingPieces(result.pending);
      setActiveInspectedPiece(null);
      if (result.completed) {
        toast.success(`سفارش ${currentOrder.code} در انبار آمادهٔ تحویل ثبت شد.`);
        await Promise.all(["wood-station-queue", "production-orders", "production-matrix", "shopfloor-matrix", "inventory"].map(key =>
          queryClient.invalidateQueries({ queryKey: [key] })));
        setSelectedOrderId("");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ثبت بسته‌بندی ناموفق بود.");
    } finally {
      transferLock.current = false;
      setIsBatchTransferring(false);
    }
  }

  function markStationPiece(id: string) {
    if (transferLock.current) return;
    const marked = !cutPartsStatus[id]?.isCut;
    setCutPartsStatus(previous => ({ ...previous, [id]: { isCut: marked } }));
    setActiveInspectedPiece(null);
  }

  const queueMessage = !currentUser || (operatorView && workstationsQuery.isPending)
    ? "در حال دریافت ایستگاه اپراتور…"
    : operatorView && workstationsQuery.isError
    ? "دریافت ایستگاه اپراتور ناموفق بود."
    : !activeStationCode
    ? "ایستگاه فعالی برای این پروفایل در تبلت تعریف نشده است."
    : ordersQuery.isError
    ? "دریافت صف ایستگاه ناموفق بود."
    : ordersQuery.isPending
    ? "در حال دریافت صف ایستگاه…"
    : !currentOrder
    ? "سفارشی در صف این ایستگاه نیست."
    : null;

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground font-sans select-none" dir="rtl">
      {/* ───────────────────────── هدر بالایی تبلت کارگاهی ───────────────────────── */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-card/95 backdrop-blur-md px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        {/* عنوان و آیکون ایستگاه + دکمه بازگشت در صورت وجود */}
        <div className="flex items-center gap-3">
          {backUrl && (
            <Link href={backUrl} className="shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="h-10 px-3 rounded-xl border-border/80 hover:bg-muted text-xs font-bold gap-1.5 shadow-2xs"
              >
                <ChevronRight className="size-4" />
                <span className="hidden sm:inline">بازگشت</span>
              </Button>
            </Link>
          )}

          <div
            className="size-10 rounded-2xl flex items-center justify-center text-white shadow-xs"
            style={{ backgroundColor: activeStation.color }}
          >
            <activeStation.icon className="size-5" />
          </div>

          <div>
            <div className="text-xs text-muted-foreground font-medium">کاردو • تبلت هوشمند کارگاه</div>
            <div className="text-sm font-black flex items-center gap-2">
              <span>{activeStationCode ? activeStation.name : "ایستگاه اپراتور"}</span>
              <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">
                {activeStationCode}
              </Badge>
            </div>
          </div>
        </div>

        {/* سوییچ سریع ایستگاه‌های کاری (۱۱ ایستگاه استاندارد کارگاه) */}
        {!stationLocked && <div className="flex items-center gap-1.5 overflow-x-auto bg-muted/50 p-1 rounded-2xl border border-border/60 max-w-2xl scrollbar-thin">
          {availableStations.map((st) => (
            <button
              key={st.code}
              type="button"
              disabled={isBatchTransferring}
              onClick={() => {
                setSelectedOrderId("");
                setActiveStationCode(st.code);
                setActiveInspectedPiece(null);
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 ${
                activeStationCode === st.code
                  ? "bg-card text-foreground shadow-xs ring-2 ring-primary/20"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <st.icon className="size-3.5" style={{ color: st.color }} />
              <span>{st.shortName}</span>
            </button>
          ))}
        </div>}

        {/* دکمه شناسنامه جامع ساخت و وضعیت آنلاین */}
        <div className="flex items-center gap-2.5">
          {!operatorView && !queueMessage && <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDossierModalOpen(true)}
            className="h-9 px-3 rounded-xl border-primary/40 text-primary hover:bg-primary/10 text-xs font-bold gap-1.5 shadow-xs"
          >
            <FileText className="size-3.5" />
            <span>شناسنامه ساخت و نقشه خوشه‌ای</span>
          </Button>}

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold border border-emerald-500/20">
            <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>آنلاین</span>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs">
            <div className="size-8 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center">
              <UserCheck className="size-4" />
            </div>
            <div className="text-right">
              <div className="font-bold text-[11px]">{currentUser?.fullName || activeStation.roleName}</div>
              <div className="text-[9px] text-muted-foreground">{activeStation.roleName}</div>
            </div>
          </div>
        </div>
      </header>
      {queueMessage || !currentOrder ? <p role="status" className="p-6 text-center">{queueMessage}</p> : <>

      {/* ───────────────────────── نوار انتخاب سفارش و آمار کارگاه ───────────────────────── */}
      <div className="border-b border-border bg-card/60 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-muted-foreground">انتخاب سفارش:</span>
          <select
            disabled={isBatchTransferring}
            value={currentOrder.id}
            onChange={(e) => {
              setSelectedOrderId(e.target.value);
              setActiveMaterialIndex(0);
              setActiveInspectedPiece(null);
            }}
            className="h-9 px-3 text-xs font-bold rounded-xl bg-background border border-border/80 focus:ring-2 focus:ring-primary/20 outline-none"
          >
            {ordersList.map((ord: any) => (
              <option key={ord.id} value={ord.id}>
                [{ord.code}] {ord.projectTitle || ord.customerName || "سفارش کارگاه"}
              </option>
            ))}
          </select>

          {currentOrder && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>مشتری: <strong className="text-foreground">{currentOrder.customerName || "عمومی"}</strong></span>
              <span>•</span>
              <span>ردیف‌های فهرست این ایستگاه: <strong className="text-foreground">{toFa(cuttingItems.length)}</strong></span>
              <span>•</span>
              <span>سهم این ایستگاه ({activeStation.shortName}): <strong className="text-primary font-bold">{toFa(stationPieces.length)} قطعه</strong></span>
            </div>
          )}

          {currentOrder && (
            currentWorkSession ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                <Clock className="size-3.5" />
                <span>
                  جلسهٔ کار از {new Date(currentWorkSession.startedAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })} فعال است
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[11px] font-bold"
                  disabled={finishSessionMutation.isPending}
                  onClick={() => finishSessionMutation.mutate(currentWorkSession.id)}
                >
                  {finishSessionMutation.isPending ? "در حال بستن…" : "پایان جلسه"}
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-3 text-[11px] font-bold gap-1.5"
                disabled={startSessionMutation.isPending}
                onClick={() => startSessionMutation.mutate()}
              >
                <Play className="size-3.5" />
                {startSessionMutation.isPending ? "در حال ثبت…" : "شروع ثبت زمان کار"}
              </Button>
            )
          )}
        </div>

        {/* نمایش تعداد کل ورق‌های مورد نیاز سفارش در ایستگاه برش */}
        {activeStationCode === "SAW" && (
          <div className="flex items-center gap-2 text-xs">
            <span className="hidden sm:inline rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
              ✨ پردازش Kardo AI
            </span>
            <span className="text-muted-foreground">کل ورق‌ها:</span>
            <Badge className="bg-primary text-primary-foreground font-mono font-bold">
              {toFa(nestingResult.grandTotalSheets)} ورق
            </Badge>
            <span className="text-muted-foreground">راندمان:</span>
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 font-bold font-mono">
              %{toFa(nestingResult.overallEfficiency)}
            </Badge>
          </div>
        )}
      </div>

      {/* ───────────────────────── بدنه اصلی: دو سناریو ۱. برشکار ورق‌محور  ۲. سایر ایستگاه‌ها اسکن‌محور ───────────────────────── */}
      <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
        {/* ۱. سناریوی ایستگاه برش (دورکن / پنل‌بر): نقشه چیدمان ورق‌به‌ورق با کلیک سبز شونده */}
        {activeStationCode === "SAW" ? (
          <div className="space-y-4 max-w-7xl mx-auto">
            {/* تب‌های متریال‌های سفارش (در صورت وجود بیش از یک نوع ورق) */}
            {nestingResult.groups.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto p-1.5 rounded-2xl bg-muted/40 border border-border/60">
                <span className="text-xs font-bold text-muted-foreground px-2">انتخاب متریال:</span>
                {nestingResult.groups.map((group, gIdx) => (
                  <button
                    key={group.groupKey}
                    type="button"
                    onClick={() => setActiveMaterialIndex(gIdx)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 ${
                      activeMaterialIndex === gIdx
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "bg-card text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    <span>{group.materialName}</span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-mono ${
                        activeMaterialIndex === gIdx
                          ? "border-primary-foreground/30 text-primary-foreground"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {toFa(group.totalSheetsCount)} ورق
                    </Badge>
                  </button>
                ))}
              </div>
            )}

            {/* نوار وضعیت پیشرفت برش و دکمه انتقال دسته‌ای به ایستگاه‌های بعدی */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/30">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-emerald-500/20 text-emerald-600 flex items-center justify-center font-black">
                  <Scissors className="size-5" />
                </div>
                <div>
                  <div className="text-xs font-black text-foreground">
                    پیشرفت برش سفارش: {toFa(cutPartsCount)} از {toFa(nestingResult.grandTotalParts)} قطعه علامت برش خورده‌اند
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    با لمس قطعات روی نقشه ورق، وضعیت برش سبز شده و لیبل ۵×۵ چاپ می‌گردد. پس از پایان برش ورق‌ها، قطعات را به ایستگاه‌های بعدی انتقال دهید.
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {nestingResult.grandTotalSheets > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const html = build2DCuttingReportHtml(nestingResult, {
                          orderName: currentOrder?.projectTitle || currentOrder?.product?.name || "سفارش برش",
                          orderCode: currentOrder?.code,
                          colorMode: "color",
                        });
                        openPrintableCuttingReport(html);
                      }}
                      className="h-10 px-3 rounded-xl text-xs font-bold gap-1.5"
                    >
                      <Printer className="size-3.5" />
                      <span>چاپ / PDF</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        const res = await buildAllSheetsCombinedDxf(nestingResult);
                        triggerTextDownload(res.filename, res.content);
                        toast.success("فایل DXF کل ورق‌ها دانلود شد.");
                      }}
                      className="h-10 px-3 rounded-xl text-xs font-bold gap-1.5"
                    >
                      <Layers className="size-3.5" />
                      <span>DXF CNC</span>
                    </Button>
                  </>
                )}

                <Button
                  type="button"
                  onClick={isFinalStation ? finishPacking : handleBatchTransferCutParts}
                  disabled={(!isFinalStation && cutPartsCount === 0) || isBatchTransferring}
                  className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-2 shadow-xs transition-all active:scale-95"
                >
                  {isBatchTransferring ? (
                    <>
                      <RotateCcw className="size-4 animate-spin ml-1" />
                      <span>در حال انتقال قطعات...</span>
                    </>
                  ) : (
                    <>
                      <ArrowRight className="size-4 rotate-180" />
                      <span>{isFinalStation ? "تکمیل سفارش و رفتن به سفارش بعدی" : "انتقال قطعات به ایستگاه‌های بعدی"}</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* ویوی نقشه ورق‌ها */}
            {activeGroup ? (
              <TabbedSheetsView
                sheets={activeGroup.sheets}
                materialName={activeGroup.materialName}
                cutPartsStatus={cutPartsStatus}
                autoPrintEnabled={autoPrintMode}
                onToggleAutoPrint={setAutoPrintMode}
                onPartClick={handleSawPartClick}
                onPrintSheetLabels={handlePrintSheetLabels}
                onSaveOffcut={async (offcut) => {
                  const lengthMm = Math.max(offcut.width, offcut.height);
                  const widthMm = Math.min(offcut.width, offcut.height);
                  try {
                    const saved = await createOffcut({
                      materialType: offcut.materialName || activeGroup.materialName,
                      lengthMm,
                      widthMm,
                      thicknessMm: activeGroup.sheets[0]?.parts[0]?.thickness ?? 16,
                      sourceOrderId: currentOrder?.id,
                    });
                    setWarehouseOffcuts((prev) => [saved, ...prev]);
                    toast.success(
                      `قطعه پرتی ${lengthMm}×${widthMm} mm با بارکد ${saved.barcode} در انبار ثبت شد.`
                    );
                  } catch {
                    toast.success(
                      `قطعه پرتی با ابعاد ${offcut.width}×${offcut.height} mm برای ثبت در انبار ضایعات آماده شد.`
                    );
                  }
                }}
              />
            ) : (
              <Card className="p-12 text-center text-muted-foreground border-dashed border-border/80 rounded-3xl">
                <Scissors className="size-12 mx-auto mb-3 opacity-30 text-primary" />
                <div className="text-sm font-bold">هیچ قطعه‌ای برای چیدمان برش یافت نشد.</div>
              </Card>
            )}
          </div>
        ) : (
          /* ۲. سناریوی سایر ایستگاه‌ها: اسکن بارکد لیبل و فیلتر قطعات خوشه همین ایستگاه */
          <div className="space-y-6 max-w-5xl mx-auto">
            {/* کادر اسکن بارکد */}
            <Card className="p-5 rounded-3xl border border-border/80 shadow-xs space-y-4 bg-card/80 backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className="size-9 rounded-2xl flex items-center justify-center text-white font-bold"
                    style={{ backgroundColor: activeStation.color }}
                  >
                    <Barcode className="size-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-foreground">
                      اسکن بارکد لیبل ۵×۵ قطعه در {activeStation.name}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      بارکد روی قطعه را با بارکدخوان اسکن کنید تا نقشه اضلاع و دستورالعمل باز شود.
                    </div>
                  </div>
                </div>

                <Badge variant="outline" className="text-xs font-bold border-primary/30 text-primary">
                  ایستگاه فعال: {activeStation.shortName} ({toFa(stationPieces.length)} قطعه)
                </Badge>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="size-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={scannedBarcode}
                    onChange={(e) => setScannedBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleBarcodeSubmit(scannedBarcode);
                    }}
                    placeholder="بارکد لیبل را اسکن کنید (مثلاً CUT-0da0cb405aa442318cd11966b0646969-2)..."
                    className="pr-10 h-12 text-xs rounded-2xl bg-muted/40 border-border/70 font-mono"
                    autoFocus
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCameraScannerOpen(true)}
                  className="h-12 px-4 rounded-2xl font-bold text-xs border-border/80 gap-1.5 shadow-xs"
                >
                  <Camera className="size-4" />
                  <span className="hidden sm:inline">اسکن با دوربین</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleBarcodeSubmit(scannedBarcode)}
                  className="h-12 px-6 rounded-2xl font-bold text-xs shadow-xs"
                >
                  <Search className="size-4 ml-1.5" />
                  بازخوانی
                </Button>
              </div>
            </Card>

            {activeStationCode === "VACUUM" && veneerPieces.length > 0 &&
              <VeneerPressWorkspace key={currentOrder.id} pieces={veneerPieces} orderName={currentOrder.projectTitle || currentOrder.code} />}

            {/* کارت بازرسی و مشخصات فنی قطعه اسکن‌شده */}
            {activeInspectedPiece && (
              <Dialog open onOpenChange={open => { if (!open) setActiveInspectedPiece(null); }}>
                <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
                  <DialogTitle>نقشهٔ قطعه · {activeInspectedPiece.name}</DialogTitle>
                <Card className="p-6 rounded-3xl border-2 border-primary/30 bg-card shadow-sm space-y-6">
                  {/* هدر قطعه */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge className="bg-primary text-primary-foreground font-mono text-xs font-bold">
                          {activeInspectedPiece.barcode || activeInspectedPiece.id}
                        </Badge>
                        <h3 className="text-base font-black text-foreground">
                          {activeInspectedPiece.name}
                        </h3>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        متریال: <strong>{activeInspectedPiece.material}</strong>
                      </div>
                    </div>

                    <div className="text-left font-mono">
                      <div className="text-xl font-black text-primary dir-ltr">
                        {activeInspectedPiece.width} × {activeInspectedPiece.height} × {activeInspectedPiece.thickness || "؟"} mm
                      </div>
                      <div className="text-[10px] text-muted-foreground">ابعاد برش نهایی (میلی‌متر)</div>
                    </div>
                  </div>

                  {/* دیاگرام گرافیکی ۴ لبه قطعه برای ایستگاه PVC و CNC */}
                  {activeStationCode === "EDGE" && <div className="space-y-2">
                    <div className="text-xs font-bold text-muted-foreground flex items-center justify-between">
                      <span>نقشهٔ چهار لبهٔ قطعه</span>
                      <span className="text-amber-500 font-bold">نارنجی = لبه نیازمند نوار PVC</span>
                    </div>

                    <div className="p-8 rounded-2xl bg-slate-950 border border-border/80 flex items-center justify-center">
                      <div className="relative w-full max-w-md aspect-video bg-slate-900 rounded-xl border border-slate-700 flex flex-col items-center justify-center p-4 text-center">
                        {/* لبه بالا */}
                        <div
                          className={`absolute top-0 inset-x-0 h-3 rounded-t-xl transition-all ${
                            activeInspectedPiece.edges?.top
                              ? "bg-amber-500 shadow-md shadow-amber-500/30"
                              : "bg-slate-700/40"
                          }`}
                        />
                        <span className="absolute top-4 text-[11px] font-bold text-slate-300">
                          بالا: {activeInspectedPiece.edges?.top || "بدون نوار"}
                        </span>

                        {/* لبه پایین */}
                        <div
                          className={`absolute bottom-0 inset-x-0 h-3 rounded-b-xl transition-all ${
                            activeInspectedPiece.edges?.bottom
                              ? "bg-amber-500 shadow-md shadow-amber-500/30"
                              : "bg-slate-700/40"
                          }`}
                        />
                        <span className="absolute bottom-4 text-[11px] font-bold text-slate-300">
                          پایین: {activeInspectedPiece.edges?.bottom || "بدون نوار"}
                        </span>

                        {/* لبه راست */}
                        <div
                          className={`absolute right-0 inset-y-0 w-3 rounded-r-xl transition-all ${
                            activeInspectedPiece.edges?.right
                              ? "bg-amber-500 shadow-md shadow-amber-500/30"
                              : "bg-slate-700/40"
                          }`}
                        />
                        <span className="absolute right-4 text-[11px] font-bold text-slate-300 [writing-mode:vertical-rl]">
                          راست: {activeInspectedPiece.edges?.right || "بدون نوار"}
                        </span>

                        {/* لبه چپ */}
                        <div
                          className={`absolute left-0 inset-y-0 w-3 rounded-l-xl transition-all ${
                            activeInspectedPiece.edges?.left
                              ? "bg-amber-500 shadow-md shadow-amber-500/30"
                              : "bg-slate-700/40"
                          }`}
                        />
                        <span className="absolute left-4 text-[11px] font-bold text-slate-300 [writing-mode:vertical-rl]">
                          چپ: {activeInspectedPiece.edges?.left || "بدون نوار"}
                        </span>

                        <div className="font-mono text-xs text-slate-400">
                          {activeInspectedPiece.width} × {activeInspectedPiece.height} mm
                        </div>

                      </div>
                    </div>
                  </div>}
                  {activeStationCode !== "EDGE" && <>
                    {!Array.isArray(activeInspectedPiece.snapshot?.geometry?.primitives) &&
                      <p className="text-sm text-muted-foreground">این نما فقط ابعاد برش را نشان می‌دهد. نقشهٔ طراحی قطعه در این سفارش ثبت نشده است.</p>}
                    <DesignPreview geometry={Array.isArray(activeInspectedPiece.snapshot?.geometry?.primitives)
                      ? activeInspectedPiece.snapshot.geometry
                      : { widthMm: activeInspectedPiece.width, heightMm: activeInspectedPiece.height, unit: "mm", origin: "TOP_LEFT", axes: "X_RIGHT_Y_DOWN", primitives: [] }}
                      showCrossSection ariaLabel="نقشهٔ ساخت قطعه" />
                    {activeInspectedPiece.snapshot?.templateCode && <p className="text-sm">
                      مرجع طراحی سفارش: <bdi>{activeInspectedPiece.snapshot.templateCode}</bdi>
                      {activeInspectedPiece.snapshot.templateVersion && <> · نسخهٔ <bdi>{activeInspectedPiece.snapshot.templateVersion}</bdi></>}
                      {activeInspectedPiece.snapshot.partKey && <> · قطعهٔ <bdi>{activeInspectedPiece.snapshot.partKey}</bdi></>}
                    </p>}
                    {(activeStationCode === "PAINT" || activeStationCode === "SANDING" || activeStationCode === "VACUUM") &&
                      <SurfaceSpecification snapshot={activeInspectedPiece.snapshot} />}
                    <h3 className="font-bold">دستور کار {activeStation.shortName}</h3>
                    {activeInspectedPiece.snapshot?.route?.steps?.length > 0 &&
                      <details><summary className="cursor-pointer py-2">مسیر طراحی‌شدهٔ این قطعه</summary>
                        <ol className="list-inside list-decimal">{activeInspectedPiece.snapshot.route.steps.map((step: RouteStep) =>
                          <li key={step.id}>{step.title} · <bdi>{step.stationCode}</bdi></li>)}</ol>
                      </details>}
                    {activeInspectedPiece.steps.length ? activeInspectedPiece.steps.map((step: RouteStep) =>
                      <p key={step.id}>{step.title} {step.qc && `· کنترل: ${step.qc}`}</p>)
                      : activeInspectedPiece.engineering.map((step: WorkflowStep) => <p key={step.id}>{step.title} · {step.note}</p>)}
                    {!activeInspectedPiece.steps.length && !activeInspectedPiece.engineering.length &&
                      <p>برای این ایستگاه دستور اختصاصی در طراحی قطعه ثبت نشده است.</p>}
                    {activeInspectedPiece.notes && <p>{activeInspectedPiece.notes}</p>}
                    {activeStationCode === "CNC" && (activeInspectedPiece.snapshot?.cncOps?.length ?
                      activeInspectedPiece.snapshot.cncOps.map((op: CncOperation) => <div key={op.id} className="rounded-xl border p-3">
                        <strong>{op.label}</strong>
                        <p>سطح {({ FRONT: "رو", BACK: "پشت", EDGE: "لبه" })[op.face]} · عمق {op.depthMm == null ? "تعیین نشده" : `${op.depthMm} mm`} · ابزار {op.toolProfile || op.toolFamily || "تعیین نشده"}</p>
                      </div>) : <p>نقشهٔ عملیات CNC، ابزار و عمق ماشین‌کاری برای این قطعه ثبت نشده است.</p>)}
                  </>}

                  {/* دکمه‌های اقدام اپراتور */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border/60">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDefectDialogOpen(true)}
                      className="border-red-500/40 text-red-600 hover:bg-red-500/10 font-bold text-xs rounded-xl"
                    >
                      <AlertTriangle className="size-4 ml-1.5" />
                      گزارش خرابی / دوباره‌کاری
                    </Button>

                    <Button
                      type="button"
                      disabled={isBatchTransferring}
                      onClick={() => markStationPiece(activeInspectedPiece.id)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-xs"
                    >
                      <Check className="size-4 ml-1.5" />
                      {cutPartsStatus[activeInspectedPiece.id]?.isCut ? "برداشتن علامت تکمیل" : "تکمیل عملیات این قطعه"}
                    </Button>
                    <Button type="button" variant="outline" disabled={isBatchTransferring}
                      onClick={() => {
                        setActiveInspectedPiece(null);
                        if (completedPieces.length && completedPieces.length === stationPieces.length) void (isFinalStation ? finishPacking() : transferCompletedPieces());
                      }}>
                      {completedPieces.length > 0 && completedPieces.length === stationPieces.length ? (isFinalStation ? "تأیید بسته‌بندی و تکمیل سفارش" : "پایان کار و انتقال قطعات") : "بازگشت به فهرست قطعات"}
                    </Button>
                  </div>
                </Card>
                </DialogContent>
              </Dialog>
            )}
              {/* فهرست قطعات این ایستگاه */}
              <div className="space-y-3">
                <div className="text-xs font-bold text-muted-foreground flex items-center justify-between">
                  <span>قطعات متعلق به خوشهٔ {activeStation.name} ({toFa(stationPieces.length)} قطعه):</span>
                  <span aria-live="polite">{toFa(completedPieces.length)} از {toFa(stationPieces.length)} تکمیل شده</span>
                </div>
                <p className="text-xs text-muted-foreground">برای دیدن نقشه و دستور کار، قطعه را انتخاب کنید. پس از انجام کار، تکمیل عملیات را بزنید.</p>
                {activeStationCode === "CNC" ? <CncSheetQueue pieces={stationPieces} completed={cutPartsStatus}
                  inspect={id => setActiveInspectedPiece(stationPieces.find(piece => piece.id === id))} /> :
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {stationPieces.map(piece => {
                    const marked = !!cutPartsStatus[piece.id]?.isCut;
                    return (
                      <button type="button" key={piece.id} disabled={isBatchTransferring}
                        onClick={() => setActiveInspectedPiece(piece)}
                        className={`p-3.5 rounded-2xl border text-right space-y-1 ${marked ? "bg-emerald-100 border-emerald-600 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "bg-card border-border hover:border-primary/50"}`}>
                        <span className="block font-bold">{marked && "✓ "}{piece.name} · {toFa(piece.pieceIndex)}</span>
                        <span dir="ltr" className="block text-xs">{piece.barcode}</span>
                        <span className="text-xs">{piece.width} × {piece.height} mm</span>
                      </button>
                    );
                  })}
                </div>}
                {!isFinalStation && stationPieces.length > 0 && completedPieces.length === stationPieces.length &&
                  <Button disabled={isBatchTransferring} onClick={transferCompletedPieces}>
                    {isBatchTransferring ? "در حال ثبت…" : "ارسال قطعات تکمیل‌شده"}
                  </Button>}
              </div>
          </div>
        )}
        {isFinalStation && <section className="mx-auto mt-4 max-w-7xl space-y-2">
          {!!pendingPieces.length && <div role="alert" className="rounded-xl border p-4">
            <strong>قطعات باقی‌ماندهٔ سفارش</strong>
            <ul>{pendingPieces.map((piece, i) => <li key={i}>{piece.name} · نسخهٔ {toFa(piece.index)} · {piece.station} · {piece.reason}</li>)}</ul>
          </div>}
          {activeStationCode !== "SAW" && <Button disabled={isBatchTransferring} onClick={finishPacking}>
            تأیید بسته‌بندی، تکمیل سفارش و رفتن به سفارش بعدی
          </Button>}
        </section>}
      </main>

      {/* ───────────────────────── مودال شناسنامه ساخت و نقشه خوشه‌ای ───────────────────────── */}
      <MasterProductionDossierModal
        open={dossierModalOpen}
        onOpenChange={setDossierModalOpen}
        order={currentOrder}
        cuttingItems={cuttingItems}
        nestingResult={nestingResult}
      />

      {/* ───────────────────────── مودال پیش‌نمایش لیبل ۵×۵ ───────────────────────── */}
      <Label5x5Modal
        open={labelModalOpen}
        onOpenChange={setLabelModalOpen}
        labelData={activeLabelData}
        onConfirm={activeLabelContext ? () => labelIssueMutation.mutateAsync() : undefined}
        confirmBusy={labelIssueMutation.isPending}
      />

      {/* ───────────────────────── دیالوگ اسکن بارکد با دوربین ───────────────────────── */}
      <MobileBarcodeCameraDialog
        open={cameraScannerOpen}
        onOpenChange={setCameraScannerOpen}
        onScan={(code) => handleBarcodeSubmit(code)}
        stationName={activeStation.name}
      />

      {/* ───────────────────────── دیالوگ اعلام عیب و دوباره‌کاری ───────────────────────── */}
      <Dialog open={defectDialogOpen} onOpenChange={setDefectDialogOpen}>
        <DialogContent className="max-w-md font-sans text-foreground" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2 text-red-600">
              <AlertTriangle className="size-4" />
              اعلام نقص کیفی و برگشت به برشکاری
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div>
              <label className="font-bold block mb-1">علت نقص:</label>
              <select
                value={defectReason}
                onChange={(e) => setDefectReason(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-background border border-border text-xs outline-none"
              >
                <option value="SAW_CHIP">لب‌پریدگی تیغ اره در برش</option>
                <option value="DIMENSION_ERROR">خطای ابعادی (خارج از تلرانس ۱ میلی‌متر)</option>
                <option value="EDGE_DEFECT">نقص در چسبندگی نوار PVC</option>
                <option value="CNC_OFFSET">خطای ابزار یا افست CNC</option>
                <option value="SCRATCH">خط و خش روی روکش ورق</option>
              </select>
            </div>

            <div>
              <label className="font-bold block mb-1">توضیحات تکمیلی:</label>
              <textarea
                value={defectNotes}
                onChange={(e) => setDefectNotes(e.target.value)}
                placeholder="توضیح جهت اپراتور دورکن جهت برش مجدد..."
                rows={3}
                className="w-full p-2.5 rounded-xl bg-background border border-border text-xs outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDefectDialogOpen(false)}
              className="text-xs rounded-xl"
            >
              انصراف
            </Button>
            <Button
              type="button"
              onClick={async () => {
                if (!activeInspectedPiece || !currentOrder) return;
                try {
                  await handoverMutation.mutateAsync({
                    productionOrderId: currentOrder.id,
                    partId: activeInspectedPiece.baseId || activeInspectedPiece.id,
                    pieceIndex: activeInspectedPiece.pieceIndex || 1,
                    fromStationCode: activeStationCode,
                    toStationCode: "SAW",
                    status: "DEFECT_REPORTED",
                    defectReason,
                    defectNotes,
                    disposition: "REWORK_IN_PROGRESS",
                    operatorName: currentUser?.fullName || activeStation.roleName,
                  });
                  setDefectDialogOpen(false);
                  setActiveInspectedPiece(null);
                  toast.error(`قطعه جهت دوباره‌کاری به ایستگاه برشکاری برگشت داده شد.`);
                } catch {
                  toast.error("خطا در ثبت گزارش نقص.");
                }
              }}
              className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl"
            >
              ثبت نقص و برگشت به برشکار
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      </>}
    </div>
  );
}
