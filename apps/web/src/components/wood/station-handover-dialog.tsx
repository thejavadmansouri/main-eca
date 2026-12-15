"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Camera,
  Trash2,
  RefreshCw,
  UserCheck,
  ArrowRight,
  Search,
  Pencil,
  Lock,
  CheckSquare,
  Square,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  processStationHandover,
  submitStationBatchReview,
  getStationBatchReview,
  getCuttingList,
  getWoodOrder,
  checkOrderMaterialsFeasibility,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { useAuthStore } from "@/lib/auth-store";
import { cn } from "@/lib/utils";
import type {
  ProductionOrderRow,
  CuttingListItemRow,
  WorkstationRow,
  StationIncomingReviewState,
} from "@/lib/types";
import { DesignPreview } from "@/components/wood/design-preview";
import {
  getNextPieceStation,
  getSkippedPieceStations,
  resolvePieceRoute,
} from "@/lib/piece-routing";
import {
  WORKSHOP_STATION_REGISTRY,
  normalizeWorkshopStationCode,
  stationLabelFa,
  stationShortFa,
} from "@/lib/workshop-stations";
import { BigActionButton, StationChip } from "@/components/production";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: ProductionOrderRow | null;
  part?: CuttingListItemRow | null;
  currentStationCode: string;
  nextStationCode?: string | null;
  initialPieceIndex?: number;
  workstations?: WorkstationRow[];
  onSuccess?: () => void;
}

const DEFECT_REASONS = [
  { id: "SAW_CHIP", label: "لب‌پریدگی یا پریدگی دندانه در برش پانل" },
  { id: "DIMENSION_ERROR", label: "مغایرت ابعادی با نقشه (طول/عرض/ضخامت)" },
  { id: "PVC_DEFECT", label: "سوختگی، چسب اضافه یا کنده شدن نوار لبه" },
  { id: "CNC_OFFSET", label: "سوراخ‌کاری جابجا یا عمق اشتباه در دستگاه" },
  { id: "PAINT_DEFECT", label: "تاول، شرگی، رنگ‌نپریدگی یا گرد روی سطح رنگ" },
  { id: "SCRATCH_WARP", label: "خراشیدگی عمیق روکش یا تابیدگی شدید ورق" },
  { id: "GRAIN_WRONG", label: "اشتباه در جهت رگه یا طرح چوب" },
  { id: "OTHER", label: "سایر عیوب کیفی (شرح در توضیحات)" },
];

export function StationHandoverDialog({
  open,
  onOpenChange,
  order,
  part: providedPart,
  currentStationCode,
  nextStationCode,
  initialPieceIndex = 1,
  workstations = [],
  onSuccess,
}: Props) {
  const { toast } = useToast();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const partsQuery = useQuery({
    queryKey: ["cutting-list", order?.id],
    queryFn: () => getCuttingList(order!.id),
    enabled: open && !!order?.id && !providedPart,
  });
  const detailQuery = useQuery({
    queryKey: ["handover-order", order?.id],
    queryFn: () => getWoodOrder(order!.id),
    enabled: open && !!order?.id,
  });
  const normalize = (code?: string | null) => normalizeWorkshopStationCode(code);
  const currentNormalized = normalize(currentStationCode) || "SAW";
  const route: string[] = detailQuery.data?.customRoute || order?.customRoute || [];
  const currentIndex = route.findIndex((code) => normalize(code) === currentNormalized);
  const previousStationCode =
    currentIndex > 0
      ? normalize(route[currentIndex - 1])
      : route.length === 0 && currentNormalized !== "SAW"
        ? "SAW"
        : undefined;
  const earlierStations = React.useMemo(
    () =>
      currentIndex > 0
        ? Array.from(new Set(route.slice(0, currentIndex).map((c) => normalize(c)).filter(Boolean)))
        : previousStationCode
          ? [previousStationCode]
          : [],
    [route, currentIndex, previousStationCode],
  );

  const batchReviewQuery = useQuery({
    queryKey: ["station-batch-review", order?.id, currentNormalized],
    queryFn: () =>
      typeof getStationBatchReview === "function"
        ? getStationBatchReview(order!.id, currentNormalized)
        : Promise.resolve({ review: null }),
    enabled: open && !!order?.id && Boolean(previousStationCode),
  });
  const savedReview: StationIncomingReviewState | null =
    batchReviewQuery.data?.review ?? (order as any)?.incomingReview ?? null;

  const rawOrderParts: CuttingListItemRow[] = React.useMemo(
    () => partsQuery.data ?? ((order as any)?.cuttingListItems as CuttingListItemRow[]) ?? [],
    [partsQuery.data, order],
  );

  const [dialogMode, setDialogMode] = React.useState<"PIECE" | "BATCH_REVIEW">("PIECE");
  const [status, setStatus] = React.useState<"ACCEPTED" | "DEFECT_REPORTED" | "REWORK">("ACCEPTED");
  const [targetNextStation, setTargetNextStation] = React.useState<string>("");
  const [showAllDestinations, setShowAllDestinations] = React.useState<boolean>(false);
  const [targetReturnStation, setTargetReturnStation] = React.useState<string>("");
  const [defectReason, setDefectReason] = React.useState<string>(DEFECT_REASONS[0].id);
  const [defectNotes, setDefectNotes] = React.useState("");
  const [photoUrl, setPhotoUrl] = React.useState<string>("");
  const [selectedPieces, setSelectedPieces] = React.useState<number[]>([1]);
  const [handoverSelectedKeys, setHandoverSelectedKeys] = React.useState<string[]>([]);
  const [handoverSearch, setHandoverSearch] = React.useState("");
  const [batchSelectedKeys, setBatchSelectedKeys] = React.useState<string[]>([]);
  const [batchSearch, setBatchSearch] = React.useState("");
  const [batchSubMode, setBatchSubMode] = React.useState<"NONE" | "APPROVE_SELECTED" | "REJECT_SELECTED">("NONE");
  const [isEditingBatchReview, setIsEditingBatchReview] = React.useState<boolean>(false);

  const orderStationPieces = React.useMemo(() => {
    const curSt = currentNormalized;
    return rawOrderParts.flatMap((item) => {
      const copies =
        Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0
          ? (item.pieceStatuses as any[]).filter(
              (p) => normalize(p.currentStationCode || item.currentStationCode || "SAW") === curSt,
            )
          : normalize(item.currentStationCode || "SAW") === curSt
            ? Array.from({ length: item.quantity || 1 }, (_, i) => ({ index: i + 1 }))
            : [];
      return copies.map((copy: any) => ({
        key: `${item.id}:${Number(copy.index)}`,
        partId: item.id,
        part: item,
        pieceIndex: Number(copy.index),
        partName: item.partName,
        barcode: copy.pieceBarcode || `${item.barcode}-${copy.index}`,
        lengthMm: item.lengthMm,
        widthMm: item.widthMm,
        status: copy.status ?? item.status ?? "PENDING",
        disposition: copy.disposition ?? (item as any).disposition ?? null,
        defectReason: copy.defectReason ?? (item as any).defectReason ?? null,
      }));
    });
  }, [rawOrderParts, currentNormalized]);

  const batchReviewPieces = React.useMemo(() => {
    const base = orderStationPieces.map((p) => ({ ...p, wasPreviouslyRejected: false }));
    const existingKeys = new Set(base.map((p) => p.key));
    const rejectedSet = new Set(savedReview?.rejectedPieceKeys ?? []);
    if (rejectedSet.size === 0) return base;
    for (const item of rawOrderParts) {
      const statuses =
        Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0
          ? (item.pieceStatuses as any[])
          : Array.from({ length: item.quantity || 1 }, (_, i) => ({ index: i + 1 }));
      for (const copy of statuses) {
        const idx = Number(copy.index);
        const key = `${item.id}:${idx}`;
        if (!existingKeys.has(key) && rejectedSet.has(key)) {
          existingKeys.add(key);
          base.push({
            key,
            partId: item.id,
            part: item,
            pieceIndex: idx,
            partName: item.partName,
            barcode: copy.pieceBarcode || `${item.barcode}-${idx}`,
            lengthMm: item.lengthMm,
            widthMm: item.widthMm,
            status: copy.status ?? item.status ?? "DEFECT_REPORTED",
            disposition: copy.disposition ?? null,
            defectReason: copy.defectReason ?? null,
            wasPreviouslyRejected: true,
          });
        }
      }
    }
    return base;
  }, [orderStationPieces, rawOrderParts, savedReview?.rejectedPieceKeys]);

  const selectedOrderPieces = React.useMemo(
    () => orderStationPieces.filter((p) => handoverSelectedKeys.includes(p.key)),
    [orderStationPieces, handoverSelectedKeys],
  );
  const selectedPartIds = React.useMemo(
    () => Array.from(new Set(selectedOrderPieces.map((p) => p.partId))),
    [selectedOrderPieces],
  );
  const singleSelectedPart =
    !providedPart && selectedPartIds.length === 1
      ? rawOrderParts.find((item) => item.id === selectedPartIds[0])
      : undefined;
  const part = providedPart || singleSelectedPart;
  const routingAnchorPart = part || selectedOrderPieces[0]?.part;

  const pieceRoute = React.useMemo(
    () =>
      routingAnchorPart
        ? resolvePieceRoute(route, routingAnchorPart)
        : route.map((c) => normalize(c)).filter(Boolean),
    [route, routingAnchorPart],
  );

  const stock = useQuery({
    queryKey: ["order-feasibility", order?.id],
    queryFn: () => checkOrderMaterialsFeasibility(order!.id),
    enabled: open && !!order && currentNormalized === "SAW",
  });
  const material = part?.materialType.trim();
  const matches = material ? stock.data?.materials.filter((row) => row.materialName.trim() === material) : [];
  const cutMaterial = matches?.length === 1 ? matches[0] : undefined;

  const computedPieceNext = React.useMemo(
    () =>
      routingAnchorPart
        ? getNextPieceStation(route, routingAnchorPart, currentNormalized) ?? undefined
        : currentIndex >= 0
          ? route[currentIndex + 1]
          : undefined,
    [route, routingAnchorPart, currentNormalized, currentIndex],
  );
  const suggestedNext = nextStationCode
    ? normalize(nextStationCode)
    : computedPieceNext
      ? normalize(computedPieceNext)
      : undefined;

  const skippedStations = React.useMemo(
    () => (routingAnchorPart ? getSkippedPieceStations(route, routingAnchorPart) : []),
    [route, routingAnchorPart],
  );

  const resolveStationLabel = React.useCallback(
    (code?: string) => {
      if (!code) return "";
      const norm = normalize(code);
      const ws = workstations.find((w) => normalize(w.code) === norm);
      return ws?.name ? ws.name : stationLabelFa(norm);
    },
    [workstations],
  );

  const destinationOptions = React.useMemo(() => {
    const wsMap = new Map<string, WorkstationRow>();
    for (const ws of workstations) {
      const code = normalize(ws.code);
      if (code && !wsMap.has(code)) wsMap.set(code, ws);
    }

    const routeSet = new Set([
      ...route.map((c) => normalize(c)),
      ...pieceRoute.map((c) => normalize(c)),
      ...(suggestedNext ? [suggestedNext] : []),
    ]);

    const allCanonical = WORKSHOP_STATION_REGISTRY.filter((st) => st.code !== currentNormalized).map((st) => {
      const ws = wsMap.get(st.code);
      return {
        code: st.code,
        inRoute: routeSet.has(st.code),
        isSuggested: suggestedNext === st.code,
        operatorName: ws?.assignedUserName || undefined,
      };
    });

    if (showAllDestinations || routeSet.size === 0) {
      return allCanonical;
    }
    const routeOnly = allCanonical.filter((opt) => opt.inRoute);
    return routeOnly.length > 0 ? routeOnly : allCanonical;
  }, [workstations, route, pieceRoute, suggestedNext, currentNormalized, showAllDestinations]);

  const filteredHandoverPieces = React.useMemo(() => {
    const q = handoverSearch.trim().toLowerCase();
    if (!q) return orderStationPieces;
    return orderStationPieces.filter(
      (p) =>
        p.partName.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q),
    );
  }, [orderStationPieces, handoverSearch]);

  const allFilteredHandoverSelected =
    filteredHandoverPieces.length > 0 &&
    filteredHandoverPieces.every((p) => handoverSelectedKeys.includes(p.key));

  const filteredBatchPieces = React.useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    if (!q) return batchReviewPieces;
    return batchReviewPieces.filter(
      (p) =>
        p.partName.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q),
    );
  }, [batchReviewPieces, batchSearch]);

  const allFilteredBatchSelected =
    filteredBatchPieces.length > 0 &&
    filteredBatchPieces.every((p) => batchSelectedKeys.includes(p.key));

  async function printPieces() {
    const printableItems = providedPart
      ? selectedPieces.map((index) => ({
          part: providedPart,
          pieceIndex: index,
          barcode: `${providedPart.barcode}-${index}`,
        }))
      : selectedOrderPieces.map((p) => ({
          part: p.part,
          pieceIndex: p.pieceIndex,
          barcode: p.barcode,
        }));
    if (!order || printableItems.length === 0) return;
    const page = window.open("", "_blank");
    if (!page) return toast({ title: "برای چاپ، باز شدن پنجرهٔ چاپ را مجاز کنید." });
    page.opener = null;
    try {
      const qr = await import("qrcode");
      const doc = page.document;
      doc.title = "لیبل برش " + order.code;
      doc.documentElement.dir = "rtl";
      const style = doc.createElement("style");
      style.textContent =
        "@page{size:50mm 50mm;margin:0}*{box-sizing:border-box}body{margin:0;font:10pt Tahoma,sans-serif}section{width:50mm;height:50mm;padding:2mm;display:grid;align-content:center;justify-items:center;break-inside:avoid;text-align:center}section+section{break-before:page}img{width:23mm;height:23mm}small{direction:ltr;overflow-wrap:anywhere}";
      doc.head.append(style);
      for (const entry of printableItems) {
        const label = doc.createElement("section");
        const image = doc.createElement("img");
        image.src = await qr.toDataURL(entry.barcode);
        await image.decode();
        label.append(image);
        for (const line of [
          entry.part.partName + " · " + toFa(entry.pieceIndex),
          entry.part.lengthMm + " × " + entry.part.widthMm + " mm",
          order.code,
          entry.barcode,
        ]) {
          const text = doc.createElement("small");
          text.textContent = line;
          label.append(text);
        }
        doc.body.append(label);
      }
      page.focus();
      page.print();
    } catch {
      page.close();
      toast({ title: "آماده‌سازی لیبل ناموفق بود", variant: "destructive" });
    }
  }

  React.useEffect(() => {
    if (open) {
      setDialogMode("PIECE");
      setStatus("ACCEPTED");
      setShowAllDestinations(false);
      setDefectReason(DEFECT_REASONS[0].id);
      setDefectNotes("");
      setPhotoUrl("");
      setSelectedPieces([initialPieceIndex]);
      setHandoverSelectedKeys([]);
      setHandoverSearch("");
      setBatchSelectedKeys([]);
      setBatchSearch("");
      setBatchSubMode("NONE");
      setIsEditingBatchReview(false);
    }
  }, [open, currentNormalized, order?.id, initialPieceIndex]);

  React.useEffect(() => {
    if (open) {
      setTargetNextStation(suggestedNext || "");
    }
  }, [open, suggestedNext]);

  React.useEffect(() => {
    if (open) {
      setTargetReturnStation(previousStationCode || currentNormalized);
    }
  }, [open, previousStationCode, currentNormalized]);

  const enterEditBatchReview = React.useCallback(() => {
    if (!savedReview) return;
    setIsEditingBatchReview(true);
    if (savedReview.action === "APPROVE_SELECTED") {
      setBatchSubMode("APPROVE_SELECTED");
      setBatchSelectedKeys(savedReview.approvedPieceKeys || []);
    } else if (savedReview.action === "REJECT_SELECTED") {
      setBatchSubMode("REJECT_SELECTED");
      setBatchSelectedKeys(savedReview.rejectedPieceKeys || []);
    } else {
      setBatchSubMode("NONE");
      setBatchSelectedKeys([]);
    }
    if (savedReview.defectReason) setDefectReason(savedReview.defectReason);
    if (savedReview.defectNotes) setDefectNotes(savedReview.defectNotes);
    if (savedReview.previousStationCode) setTargetReturnStation(savedReview.previousStationCode);
  }, [savedReview]);

  const batchReviewMutation = useMutation({
    mutationFn: async (action: "APPROVE_ALL" | "APPROVE_SELECTED" | "REJECT_SELECTED") => {
      if (!order) throw new Error("سفارش مشخص نشده است.");
      const operatorName = user?.fullName || user?.username || "اپراتور ایستگاه";
      const editFlag = savedReview ? { isEdit: true } : {};
      if (action === "APPROVE_ALL") {
        return submitStationBatchReview(order.id, {
          currentStationCode: currentNormalized,
          action: "APPROVE_ALL",
          operatorName,
          ...editFlag,
        });
      }
      if (action === "APPROVE_SELECTED") {
        const approvedPayload = batchReviewPieces
          .filter((p) => batchSelectedKeys.includes(p.key))
          .map((p) => ({ partId: p.partId, pieceIndex: p.pieceIndex }));
        if (approvedPayload.length === 0) {
          throw new Error("حداقل یک قطعه را برای تأیید انتخاب کنید.");
        }
        return submitStationBatchReview(order.id, {
          currentStationCode: currentNormalized,
          action: "APPROVE_SELECTED",
          targetPreviousStationCode: targetReturnStation || previousStationCode,
          defectNotes: defectNotes.trim() || undefined,
          operatorName,
          approvedPieces: approvedPayload,
          ...editFlag,
        });
      }
      const piecesPayload = batchReviewPieces
        .filter((p) => batchSelectedKeys.includes(p.key))
        .map((p) => ({ partId: p.partId, pieceIndex: p.pieceIndex }));
      if (piecesPayload.length === 0) {
        throw new Error("حداقل یک قطعه معیوب را برای ارجاع انتخاب کنید.");
      }
      return submitStationBatchReview(order.id, {
        currentStationCode: currentNormalized,
        action: "REJECT_SELECTED",
        targetPreviousStationCode: targetReturnStation || previousStationCode,
        defectReason,
        defectNotes: defectNotes.trim() || undefined,
        operatorName,
        pieces: piecesPayload,
        ...editFlag,
      });
    },
    onSuccess: (res) => {
      if (order?.id && res.review) {
        queryClient.setQueryData(["station-batch-review", order.id, currentNormalized], {
          review: res.review,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["station-batch-review"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      queryClient.invalidateQueries({ queryKey: ["wood-station-queue"] });
      queryClient.invalidateQueries({ queryKey: ["wood-station-history"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-control-center"] });
      setIsEditingBatchReview(false);
      toast({
        title:
          res.action === "APPROVE_ALL"
            ? "تأیید کلی سفارش ثبت شد"
            : res.action === "APPROVE_SELECTED"
              ? "تأیید انتخابی قطعات ثبت شد"
              : "ارجاع گروهی قطعات ثبت شد",
        description: res.message,
      });
      onSuccess?.();
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت بررسی کلی سفارش",
        description: err?.message || "امکان ثبت اطلاعات وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) setPhotoUrl(result);
    };
    reader.readAsDataURL(file);
  };

  const handoverTargets = React.useMemo(() => {
    if (providedPart) {
      return selectedPieces.map((pieceIndex) => ({
        key: `${providedPart.id}:${pieceIndex}`,
        part: providedPart,
        pieceIndex,
      }));
    }
    return selectedOrderPieces.map((p) => ({
      key: p.key,
      part: p.part,
      pieceIndex: p.pieceIndex,
    }));
  }, [providedPart, selectedPieces, selectedOrderPieces]);

  const handoverMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("سفارش مشخص نشده است.");
      if (handoverTargets.length === 0) throw new Error("حداقل یک قطعهٔ سفارش را انتخاب کنید.");
      if (status === "ACCEPTED" && !targetNextStation && !suggestedNext) {
        throw new Error("این آخرین ایستگاه مسیر است؛ تحویل نهایی را از پرونده ثبت کنید.");
      }

      const initialTargets = [...handoverTargets];
      const errors: { index: number; partName: string; error: string }[] = [];
      let successCount = 0;

      for (const target of initialTargets) {
        const piecePart = target.part;
        const pieceIndex = target.pieceIndex;
        const pieceSuggested = getNextPieceStation(route, piecePart, currentNormalized) ?? suggestedNext;
        const toStation =
          status === "ACCEPTED"
            ? targetNextStation || pieceSuggested!
            : targetReturnStation || previousStationCode || currentNormalized;

        const pieceInfo = Array.isArray(piecePart.pieceStatuses)
          ? (piecePart.pieceStatuses as any[]).find((p) => Number(p.index) === pieceIndex)
          : null;
        const isReworkAcceptance =
          status === "ACCEPTED" &&
          (pieceInfo?.status === "DEFECT_REPORTED" ||
            pieceInfo?.status === "REWORK" ||
            pieceInfo?.disposition === "REWORK_IN_PROGRESS" ||
            pieceInfo?.disposition === "RETURNED_TO_PREVIOUS_STAGE" ||
            pieceInfo?.disposition === "SCRAP_REMAKE_ORDERED" ||
            (!pieceInfo && (piecePart.status === "DEFECT_REPORTED" || piecePart.status === "REWORK")));

        try {
          await processStationHandover({
            productionOrderId: order.id,
            partId: piecePart.id,
            pieceIndex,
            disposition:
              status === "ACCEPTED"
                ? isReworkAcceptance
                  ? "REWORK_ACCEPTED"
                  : "ACCEPTED"
                : toStation && toStation !== currentNormalized
                  ? "RETURNED_TO_PREVIOUS_STAGE"
                  : "ESCALATED_TO_MANAGER",
            fromStationCode: currentNormalized,
            toStationCode: toStation,
            operatorName: user?.fullName || user?.username || "اپراتور ایستگاه",
            status:
              status !== "ACCEPTED" && (!toStation || toStation === currentNormalized)
                ? "MANAGER_REVIEW"
                : status,
            defectReason: status !== "ACCEPTED" ? defectReason : undefined,
            defectNotes: defectNotes.trim() || undefined,
            photoUrl: photoUrl || undefined,
          });
          successCount++;
          if (providedPart) {
            setSelectedPieces((remaining) => remaining.filter((index) => index !== pieceIndex));
          } else {
            setHandoverSelectedKeys((remaining) => remaining.filter((k) => k !== target.key));
          }
        } catch (err: any) {
          const errMsg = err?.response?.data?.message || err?.message || `خطا در تحویل قطعه ${pieceIndex}`;
          errors.push({ index: pieceIndex, partName: piecePart.partName, error: errMsg });
        }
      }

      if (successCount === 0 && errors.length > 0) {
        throw new Error(errors[0].error);
      }

      return { successCount, errors };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      queryClient.invalidateQueries({ queryKey: ["wood-station-queue"] });
      queryClient.invalidateQueries({ queryKey: ["wood-station-history"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-control-center"] });

      if (data?.errors && data.errors.length > 0) {
        toast({
          title: `تحویل جزئی (${toFa(data.successCount)} موفق، ${toFa(data.errors.length)} با خطا)`,
          description: `قطعات با خطا در لیست باقی ماندند: ${data.errors.map((e) => `${e.partName} (${toFa(e.index)}): ${e.error}`).join("؛ ")}`,
          variant: "destructive",
        });
        onSuccess?.();
        return;
      }

      if (status === "ACCEPTED") {
        toast({
          title: "تأیید کیفی و تحویل موفق",
          description: `سفارش/قطعه (${toFa(data?.successCount || 1)} قطعه) با سلامت کامل به مرحله بعدی تحویل گردید.`,
        });
      } else {
        toast({
          title: "گزارش نقص کیفی ثبت شد",
          description: "اطلاعیه نقص در پرونده ثبت و به واحد مدیریت ارسال گردید.",
          variant: "destructive",
        });
      }

      onSuccess?.();
      onOpenChange(false);
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت فرآیند تحویل",
        description: err?.message || "امکان ثبت اطلاعات وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const isPendingAny = handoverMutation.isPending || batchReviewMutation.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!isPendingAny) onOpenChange(value);
      }}
    >
      <DialogContent
        dir="rtl"
        showCloseButton={false}
        className="w-[94vw] max-w-3xl max-h-[90dvh] flex flex-col gap-0 p-0 overflow-hidden rounded-[16px] border border-black/[0.08] bg-white text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]"
      >
        <DialogHeader className="p-4 sm:p-5 border-b border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BigActionButton
                variant="secondary"
                size="md"
                onClick={() => onOpenChange(false)}
                className="px-3"
              >
                <ArrowRight className="h-4 w-4" />
                <span>بازگشت</span>
              </BigActionButton>
              <div className="flex items-center gap-2.5">
                <div
                  className={cn(
                    "h-11 w-11 rounded-[12px] flex items-center justify-center shrink-0",
                    status === "ACCEPTED"
                      ? "bg-[#248a3d]/10 text-[#248a3d]"
                      : "bg-[#d70015]/10 text-[#d70015]",
                  )}
                >
                  {status === "ACCEPTED" ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <ShieldAlert className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <DialogTitle className="text-[16px] font-semibold text-[#1d1d1f] dark:text-white">
                    تحویل و ارسال به ایستگاه بعدی
                  </DialogTitle>
                  <DialogDescription className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] mt-1 flex flex-wrap items-center gap-2">
                    <span>ایستگاه مبدأ:</span>
                    <StationChip code={currentNormalized} size="sm" />
                    {order?.code ? (
                      <span>
                        سفارش: <strong className="text-[#1d1d1f] dark:text-white">{toFa(order.code)}</strong>
                      </span>
                    ) : null}
                  </DialogDescription>
                </div>
              </div>
            </div>
            {part ? (
              <span className="rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] px-3 py-1.5 text-[13px] font-medium text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white">
                {part.partName}
              </span>
            ) : selectedOrderPieces.length > 0 ? (
              <span className="rounded-[12px] border border-[#007aff]/25 bg-[#007aff]/10 px-3 py-1.5 text-[13px] font-medium text-[#005ecb] dark:text-[#66b0ff]">
                {toFa(selectedOrderPieces.length)} قطعه انتخاب‌شده
              </span>
            ) : null}
          </div>
        </DialogHeader>

        <div
          data-testid="handover-dialog-scroll-body"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5"
        >
          <fieldset disabled={isPendingAny} className="min-w-0 space-y-4 border-0 m-0 p-0">
          {!providedPart && previousStationCode && (
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-[12px] bg-[#f5f5f7] border border-black/[0.08] dark:bg-[#2c2c2e] dark:border-white/[0.12]">
              <button
                type="button"
                onClick={() => setDialogMode("PIECE")}
                className={cn(
                  "min-h-[44px] py-2 px-3 rounded-[10px] text-[13px] font-semibold transition-colors",
                  dialogMode === "PIECE"
                    ? "bg-white text-[#1d1d1f] border border-black/[0.08] dark:bg-[#1c1c1e] dark:text-white dark:border-white/[0.12]"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6]",
                )}
              >
                تحویل یا ثبت ایراد قطعات
              </button>
              <button
                type="button"
                onClick={() => setDialogMode("BATCH_REVIEW")}
                className={cn(
                  "min-h-[44px] py-2 px-3 rounded-[10px] text-[13px] font-semibold transition-colors inline-flex items-center justify-center gap-2",
                  dialogMode === "BATCH_REVIEW"
                    ? "bg-white text-[#1d1d1f] border border-black/[0.08] dark:bg-[#1c1c1e] dark:text-white dark:border-white/[0.12]"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6]",
                )}
              >
                <span>بررسی گروهی ورودی از ایستگاه قبل</span>
                {savedReview && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-bold",
                      savedReview.rejectedPieceKeys.length > 0
                        ? "bg-[#b25000]/15 text-[#9c4500] dark:text-[#ffb340]"
                        : "bg-[#248a3d]/15 text-[#1d7232] dark:text-[#4cd964]",
                    )}
                  >
                    {savedReview.rejectedPieceKeys.length > 0 ? "بررسی‌شده" : "تأییدشده"}
                  </span>
                )}
              </button>
            </div>
          )}

          {dialogMode === "BATCH_REVIEW" && previousStationCode ? (
            savedReview && !isEditingBatchReview ? (
              <div className="space-y-4" data-testid="handover-batch-locked-view">
                <div className="rounded-[12px] border border-[#248a3d]/30 bg-[#248a3d]/[0.07] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[14px] font-bold text-[#1d7232] dark:text-[#4cd964]">
                      <Lock className="h-4 w-4 shrink-0" />
                      <span>بررسی ورودی این ایستگاه قبلاً ثبت شده است</span>
                      {savedReview.isEdited && (
                        <span className="rounded-full bg-[#007aff]/15 px-2 py-0.5 text-[11px] font-semibold text-[#005ecb] dark:text-[#66b0ff]">
                          ویرایش‌شده
                        </span>
                      )}
                    </div>
                    <BigActionButton
                      variant="secondary"
                      size="md"
                      onClick={enterEditBatchReview}
                      className="px-3"
                    >
                      <Pencil className="h-4 w-4" />
                      <span>ویرایش بررسی ورودی</span>
                    </BigActionButton>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12.5px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                    <div>
                      ثبت‌کننده: <strong>{savedReview.operatorName}</strong>
                    </div>
                    <div>
                      زمان ثبت:{" "}
                      <strong>
                        {new Date(savedReview.reviewedAt).toLocaleString("fa-IR", {
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </strong>
                    </div>
                    <div>
                      قطعات تأییدشده:{" "}
                      <strong className="text-[#1d7232] dark:text-[#4cd964]">
                        {savedReview.action === "APPROVE_ALL"
                          ? `${toFa(savedReview.totalPiecesAtReview || batchReviewPieces.length)} (همه)`
                          : toFa(savedReview.approvedPieceKeys.length)}
                      </strong>
                    </div>
                    <div>
                      قطعات ارجاع‌شده:{" "}
                      <strong className="text-[#b80012] dark:text-[#ff6961]">
                        {toFa(savedReview.rejectedPieceKeys.length)}
                      </strong>
                    </div>
                  </div>

                  {savedReview.rejectedPieceKeys.length > 0 && (
                    <div className="rounded-[10px] border border-[#d70015]/25 bg-white/80 dark:bg-[#1c1c1e] p-2.5 text-[12px] space-y-1">
                      <div>
                        ایستگاه مقصد اصلاح:{" "}
                        <StationChip code={savedReview.previousStationCode} size="sm" />
                      </div>
                      {savedReview.defectReason && (
                        <div>
                          علت:{" "}
                          <strong>
                            {DEFECT_REASONS.find((r) => r.id === savedReview.defectReason)?.label ||
                              savedReview.defectReason}
                          </strong>
                        </div>
                      )}
                      {savedReview.defectNotes && (
                        <div className="text-[#6e6e73] dark:text-[#a1a1a6]">
                          توضیحات: {savedReview.defectNotes}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1.5 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-2.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                  {batchReviewPieces.map((item) => {
                    const isRejected = savedReview.rejectedPieceKeys.includes(item.key);
                    const isApproved =
                      savedReview.action === "APPROVE_ALL" ||
                      savedReview.approvedPieceKeys.includes(item.key);
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 rounded-[10px] border border-black/[0.08] bg-white px-3 py-2 text-[12.5px] dark:border-white/[0.12] dark:bg-[#1c1c1e]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold">
                            {item.partName} · نسخهٔ {toFa(item.pieceIndex)}
                          </span>
                          <span dir="ltr" className="ms-2 font-mono text-[11.5px] text-[#6e6e73]">
                            {item.barcode}
                          </span>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                            isRejected
                              ? "bg-[#d70015]/15 text-[#b80012] dark:text-[#ff6961]"
                              : isApproved
                                ? "bg-[#248a3d]/15 text-[#1d7232] dark:text-[#4cd964]"
                                : "bg-black/[0.06] text-[#6e6e73] dark:bg-white/[0.1] dark:text-[#a1a1a6]",
                          )}
                        >
                          {isRejected
                            ? `ارجاع به ${resolveStationLabel(savedReview.previousStationCode)}`
                            : isApproved
                              ? "مورد تأیید"
                              : "بررسی‌نشده"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
            <div className="space-y-4">
              {isEditingBatchReview && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#007aff]/30 bg-[#007aff]/10 px-3.5 py-2.5 text-[13px] font-semibold text-[#005ecb] dark:text-[#66b0ff]">
                  <span>در حال ویرایش بررسی ورودی ثبت‌شده</span>
                  <button
                    type="button"
                    onClick={() => setIsEditingBatchReview(false)}
                    className="min-h-[36px] rounded-[8px] bg-white px-3 text-[12px] font-semibold text-[#1d1d1f] border border-black/[0.1] dark:bg-[#1c1c1e] dark:text-white"
                  >
                    لغو ویرایش
                  </button>
                </div>
              )}

              <div className="rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-4 space-y-3 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#1d1d1f] dark:text-white">
                  <span>آیا قطعات سفارش {toFa(order?.code || "")} ارسالی از</span>
                  <StationChip code={previousStationCode} size="sm" />
                  <span>مورد تأیید است؟</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <BigActionButton
                    variant="success"
                    size="md"
                    disabled={batchReviewMutation.isPending}
                    onClick={() => batchReviewMutation.mutate("APPROVE_ALL")}
                    className="w-full"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>بله، کل سفارش مورد تأیید است</span>
                  </BigActionButton>

                  <button
                    type="button"
                    disabled={batchReviewMutation.isPending}
                    onClick={() => {
                      setBatchSubMode((prev) =>
                        prev === "APPROVE_SELECTED" ? "NONE" : "APPROVE_SELECTED",
                      );
                    }}
                    className={cn(
                      "min-h-[44px] rounded-[12px] border px-3 py-2 text-[12.5px] font-semibold transition-colors flex items-center justify-center gap-1.5",
                      batchSubMode === "APPROVE_SELECTED"
                        ? "border-[#007aff] bg-[#007aff] text-white"
                        : "border-[#007aff]/40 bg-[#007aff]/10 text-[#005ecb] hover:bg-[#007aff]/15 dark:text-[#66b0ff]",
                    )}
                  >
                    <CheckSquare className="h-4 w-4 shrink-0" />
                    <span>تأیید انتخابی قطعات</span>
                  </button>

                  <button
                    type="button"
                    disabled={batchReviewMutation.isPending}
                    onClick={() => {
                      setBatchSubMode((prev) =>
                        prev === "REJECT_SELECTED" ? "NONE" : "REJECT_SELECTED",
                      );
                    }}
                    className={cn(
                      "min-h-[44px] rounded-[12px] border px-3 py-2 text-[12.5px] font-semibold transition-colors flex items-center justify-center gap-1.5",
                      batchSubMode === "REJECT_SELECTED"
                        ? "border-[#d70015] bg-[#d70015] text-white"
                        : "border-[#d70015]/35 bg-[#d70015]/10 text-[#b80012] hover:bg-[#d70015]/15 dark:text-[#ff6961]",
                    )}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>ارجاع قطعات معیوب به ایستگاه قبل</span>
                  </button>
                </div>
              </div>

              {batchSubMode !== "NONE" && (
                <div
                  className={cn(
                    "rounded-[12px] border p-4 space-y-3",
                    batchSubMode === "APPROVE_SELECTED"
                      ? "border-[#007aff]/30 bg-[#007aff]/[0.05]"
                      : "border-[#d70015]/25 bg-[#d70015]/[0.05]",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        "text-[13px] font-semibold",
                        batchSubMode === "APPROVE_SELECTED"
                          ? "text-[#005ecb] dark:text-[#66b0ff]"
                          : "text-[#b80012] dark:text-[#ff6961]",
                      )}
                    >
                      {batchSubMode === "APPROVE_SELECTED"
                        ? `انتخاب قطعات مورد تأیید (${toFa(batchSelectedKeys.length)} از ${toFa(batchReviewPieces.length)}):`
                        : `انتخاب قطعات معیوب برای ارجاع به ایستگاه قبل (${toFa(batchSelectedKeys.length)} از ${toFa(batchReviewPieces.length)}):`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const filteredKeys = filteredBatchPieces.map((p) => p.key);
                        if (allFilteredBatchSelected) {
                          setBatchSelectedKeys((prev) =>
                            prev.filter((k) => !filteredKeys.includes(k)),
                          );
                        } else {
                          setBatchSelectedKeys((prev) =>
                            Array.from(new Set([...prev, ...filteredKeys])),
                          );
                        }
                      }}
                      className="min-h-[44px] px-3 rounded-[10px] text-[13px] font-semibold text-[#007aff] hover:bg-[#007aff]/10 inline-flex items-center gap-1.5"
                    >
                      {allFilteredBatchSelected ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                      <span>{allFilteredBatchSelected ? "لغو انتخاب همه" : "انتخاب همه"}</span>
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#6e6e73]" />
                    <Input
                      value={batchSearch}
                      onChange={(e) => setBatchSearch(e.target.value)}
                      placeholder="جستجوی نام قطعه یا بارکد..."
                      className="h-10 pr-9 rounded-[10px] bg-white text-[13px] dark:bg-[#1c1c1e]"
                    />
                  </div>

                  <div className="max-h-52 overflow-y-auto space-y-2 rounded-[12px] border border-black/[0.08] bg-white p-2.5 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                    {filteredBatchPieces.length === 0 ? (
                      <p className="py-4 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        قطعه‌ای در این ایستگاه یافت نشد.
                      </p>
                    ) : (
                      filteredBatchPieces.map((item) => {
                        const checked = batchSelectedKeys.includes(item.key);
                        const isApproveMode = batchSubMode === "APPROVE_SELECTED";
                        return (
                          <label
                            key={item.key}
                            className={cn(
                              "flex min-h-[48px] items-center justify-between gap-2 p-2.5 rounded-[12px] border cursor-pointer transition-colors",
                              checked
                                ? isApproveMode
                                  ? "border-[#007aff] bg-[#007aff]/10"
                                  : "border-[#d70015] bg-[#d70015]/10"
                                : "border-black/[0.08] hover:bg-[#f5f5f7] dark:border-white/[0.12] dark:hover:bg-[#2c2c2e]",
                            )}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                className={cn(
                                  "h-5 w-5",
                                  isApproveMode ? "accent-[#007aff]" : "accent-[#d70015]",
                                )}
                                checked={checked}
                                onChange={() =>
                                  setBatchSelectedKeys((prev) =>
                                    prev.includes(item.key)
                                      ? prev.filter((k) => k !== item.key)
                                      : [...prev, item.key],
                                  )
                                }
                              />
                              <span className="text-[13px] font-semibold truncate">
                                {item.partName} · نسخهٔ {toFa(item.pieceIndex)}
                              </span>
                              <span dir="ltr" className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {item.barcode}
                              </span>
                            </span>
                            <span dir="ltr" className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] shrink-0">
                              {item.lengthMm}×{item.widthMm}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>

                  {batchSubMode === "REJECT_SELECTED" && (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label className="text-[13px] font-semibold text-[#b80012] dark:text-[#ff6961]">
                          علت ایراد:
                        </Label>
                        <Select value={defectReason} onValueChange={setDefectReason}>
                          <SelectTrigger className="h-11 min-h-[44px] rounded-[12px] text-[13px] bg-white dark:bg-[#1c1c1e]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {DEFECT_REASONS.map((r) => (
                              <SelectItem key={r.id} value={r.id} className="min-h-[44px] text-[13px]">
                                {r.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-[13px] font-semibold">ایستگاه مقصد اصلاح:</Label>
                        <div className="flex flex-wrap gap-2">
                          {earlierStations.map((code) => {
                            const selected = targetReturnStation === code;
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => setTargetReturnStation(code)}
                                className={cn(
                                  "min-h-[44px] px-3 py-1.5 rounded-[12px] border flex items-center gap-2 text-[13px] font-medium transition-colors",
                                  selected
                                    ? "border-[#007aff] bg-[#007aff]/10 text-[#005ecb] dark:text-[#66b0ff]"
                                    : "border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e]",
                                )}
                              >
                                <StationChip code={code} size="sm" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  <Textarea
                    placeholder={
                      batchSubMode === "APPROVE_SELECTED"
                        ? "توضیحات تکمیلی درباره قطعات تأییدشده (اختیاری)..."
                        : "توضیحات تکمیلی جهت اصلاح در ایستگاه قبل..."
                    }
                    value={defectNotes}
                    onChange={(e) => setDefectNotes(e.target.value)}
                    className="text-[13px] min-h-[64px] rounded-[12px] bg-white dark:bg-[#1c1c1e]"
                  />
                </div>
              )}
            </div>
            )
          ) : (
            <>
              {/* مشخصات قطعه و سفارش */}
              <div className="rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 text-[13px] space-y-2 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">کارفرما و پروژه:</span>
                  <span className="font-semibold text-[#1d1d1f] dark:text-white">
                    {order?.customerName || "عمومی"} - {order?.projectTitle || toFa(order?.code || "")}
                  </span>
                </div>
                {part && (
                  <div className="flex items-center justify-between pt-2 border-t border-black/[0.08] dark:border-white/[0.12]">
                    <span className="text-[#6e6e73] dark:text-[#a1a1a6]">ابعاد قطعه:</span>
                    <span className="font-semibold text-[#1d1d1f] dark:text-white font-mono">
                      {part.lengthMm} × {part.widthMm} × {part.thicknessMm} mm
                    </span>
                  </div>
                )}
                {part && part.designSnapshot ? (
                  <div className="space-y-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.12]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">طرح و نسخه:</span>
                      <span className="flex flex-wrap items-center gap-2">
                        <strong className="text-[#1d1d1f] dark:text-white">
                          {part.designSnapshot.nameFa || "طرح کاردو"}
                        </strong>
                        <span className="rounded-[8px] border border-black/[0.08] bg-white px-2 py-0.5 text-[12px] font-mono dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                          {part.designSnapshot.templateCode} · v{part.designSnapshot.templateVersion}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">وجه کار:</span>
                      <strong className="text-[#1d1d1f] dark:text-white">
                        {part.designSnapshot.workFace === "FRONT"
                          ? "وجه رو"
                          : part.designSnapshot.workFace === "BACK"
                            ? "وجه پشت"
                            : "لبه"}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">وضعیت ساخت:</span>
                      <span
                        className={cn(
                          "rounded-[8px] border px-2.5 py-0.5 text-[12px] font-semibold",
                          part.designSnapshot.readiness?.production === "PRODUCTION_READY"
                            ? "border-[#248a3d]/25 bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]"
                            : "border-[#b25000]/25 bg-[#b25000]/10 text-[#9c4500] dark:text-[#ffb340]",
                        )}
                      >
                        {part.designSnapshot.readiness?.production === "PRODUCTION_READY"
                          ? "آمادهٔ تولید"
                          : "آمادهٔ طراحی (سی‌ان‌سی قفل)"}
                      </span>
                    </div>
                    {part.designSnapshot.geometry?.primitives ? (
                      <div className="mx-auto w-36 rounded-[12px] border border-black/[0.08] bg-white p-1.5 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                        <DesignPreview
                          geometry={part.designSnapshot.geometry}
                          showDimensions={false}
                          ariaLabel={part.partName}
                          fill={part.designSnapshot.material?.displayColor}
                        />
                      </div>
                    ) : null}
                    {Array.isArray(part.designSnapshot.cncOps) && part.designSnapshot.cncOps.length ? (
                      <div className="rounded-[12px] border border-black/[0.08] bg-white p-3 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                        <p className="mb-1.5 font-semibold text-[#1d1d1f] dark:text-white">
                          عملیات ماشین‌کاری تأییدشده
                        </p>
                        <ul className="space-y-1">
                          {part.designSnapshot.cncOps.map((op: any) => (
                            <li key={op.id} className="flex items-center justify-between gap-2 text-[13px]">
                              <span>{op.label}</span>
                              <span className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {op.depthMm != null ? `${toFa(op.depthMm)} mm` : "عمق تأیید نشده"} ·{" "}
                                {op.toolFamily || "ابزار نامشخص"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="rounded-[12px] border border-[#248a3d]/25 bg-[#248a3d]/10 p-2.5 text-[13px] text-[#1d7232] dark:text-[#4cd964]">
                        این قطعه عملیات ماشین‌کاری ندارد.
                      </p>
                    )}
                    {part.designSnapshot.route?.steps?.length ? (
                      <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        مسیر:{" "}
                        {part.designSnapshot.route.steps
                          .map((s: any) => stationShortFa(s.stationCode) || s.title)
                          .join(" ← ")}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex items-center justify-between pt-2 border-t border-black/[0.08] dark:border-white/[0.12]">
                  <span className="text-[#6e6e73] dark:text-[#a1a1a6]">اپراتور تاییدکننده:</span>
                  <span className="font-semibold text-[#248a3d] dark:text-[#4cd964] flex items-center gap-1.5">
                    <UserCheck className="h-4 w-4" />
                    {user?.fullName || user?.username || "اپراتور کارگاه"}
                  </span>
                </div>

                {currentNormalized === "SAW" && (
                  <div
                    aria-live="polite"
                    className="space-y-1 rounded-[12px] border border-black/[0.08] bg-white p-3 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
                  >
                    <strong className="text-[13px]">وضعیت مواد برش</strong>
                    <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {stock.isError
                        ? "استعلام ناموفق بود"
                        : !stock.data
                          ? "در حال استعلام…"
                          : stock.data.feasibilityStatus === "READY_FOR_PRODUCTION"
                            ? "مواد فرمول برای سفارش موجود است"
                            : cutMaterial
                              ? cutMaterial.shortageQty
                                ? "کسری مادهٔ این ردیف: " + toFa(cutMaterial.shortageQty) + " " + cutMaterial.unit
                                : "مادهٔ این ردیف موجود است"
                              : "آمادگی این قطعه تأیید نشده؛ جنس قطعه را با اقلام فرمول تطبیق دهید."}
                    </p>
                    {stock.data?.materials
                      .filter((row) => row.shortageQty > 0)
                      .map((row) => (
                        <p key={row.materialName} className="text-[13px] text-[#d70015]">
                          {row.materialName} · کسری {toFa(row.shortageQty)} {row.unit}
                        </p>
                      ))}
                  </div>
                )}

                {!providedPart && (
                  <div className="space-y-2.5 pt-2 border-t border-black/[0.08] dark:border-white/[0.12]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-[13px] font-semibold">
                        قطعات سفارش در ایستگاه {stationLabelFa(currentNormalized)}:
                      </Label>
                      <div className="flex items-center gap-2">
                        <span className="rounded-[8px] border border-black/[0.08] bg-white px-2.5 py-1 text-[12px] font-semibold dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                          {toFa(handoverSelectedKeys.length)} از {toFa(orderStationPieces.length)} انتخاب‌شده
                        </span>
                        {orderStationPieces.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const filteredKeys = filteredHandoverPieces.map((p) => p.key);
                              if (allFilteredHandoverSelected) {
                                setHandoverSelectedKeys((prev) =>
                                  prev.filter((k) => !filteredKeys.includes(k)),
                                );
                              } else {
                                setHandoverSelectedKeys((prev) =>
                                  Array.from(new Set([...prev, ...filteredKeys])),
                                );
                              }
                            }}
                            className="min-h-[40px] px-3 rounded-[10px] border border-[#007aff]/30 bg-[#007aff]/10 text-[12.5px] font-semibold text-[#005ecb] hover:bg-[#007aff]/15 dark:text-[#66b0ff] inline-flex items-center gap-1.5"
                          >
                            {allFilteredHandoverSelected ? (
                              <CheckSquare className="h-4 w-4" />
                            ) : (
                              <Square className="h-4 w-4" />
                            )}
                            <span>
                              {allFilteredHandoverSelected
                                ? "لغو انتخاب همه"
                                : `انتخاب همه (${toFa(filteredHandoverPieces.length)} قطعه)`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {orderStationPieces.length > 3 && (
                      <div className="relative">
                        <Search className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#6e6e73]" />
                        <Input
                          value={handoverSearch}
                          onChange={(e) => setHandoverSearch(e.target.value)}
                          placeholder="جستجوی نام قطعه یا بارکد..."
                          className="h-10 pr-9 rounded-[10px] bg-white text-[13px] dark:bg-[#1c1c1e]"
                        />
                      </div>
                    )}

                    <div
                      data-testid="handover-pieces-checklist"
                      className="max-h-56 overflow-y-auto space-y-1.5 rounded-[12px] border border-black/[0.08] bg-white p-2 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
                    >
                      {filteredHandoverPieces.length === 0 ? (
                        <p className="py-4 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          قطعه‌ای در ایستگاه {stationLabelFa(currentNormalized)} یافت نشد.
                        </p>
                      ) : (
                        filteredHandoverPieces.map((item) => {
                          const checked = handoverSelectedKeys.includes(item.key);
                          const isDefective =
                            item.status === "DEFECT_REPORTED" || item.status === "REWORK";
                          const isAccepted = item.status === "ACCEPTED";
                          return (
                            <label
                              key={item.key}
                              className={cn(
                                "flex min-h-[44px] items-center justify-between gap-2 p-2.5 rounded-[10px] border cursor-pointer transition-colors",
                                checked
                                  ? "border-[#007aff] bg-[#007aff]/10"
                                  : "border-black/[0.08] hover:bg-[#f5f5f7] dark:border-white/[0.12] dark:hover:bg-[#2c2c2e]",
                              )}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  className="h-5 w-5 accent-[#007aff] shrink-0"
                                  checked={checked}
                                  onChange={() =>
                                    setHandoverSelectedKeys((prev) =>
                                      prev.includes(item.key)
                                        ? prev.filter((k) => k !== item.key)
                                        : [...prev, item.key],
                                    )
                                  }
                                />
                                <span className="text-[13px] font-semibold truncate">
                                  {item.partName} · نسخهٔ {toFa(item.pieceIndex)}
                                </span>
                                <span
                                  dir="ltr"
                                  className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]"
                                >
                                  {item.barcode}
                                </span>
                                {isDefective && (
                                  <span className="h-2.5 w-2.5 rounded-full bg-[#d70015] shrink-0" title="نقص کیفی گزارش‌شده" />
                                )}
                                {isAccepted && (
                                  <span className="h-2.5 w-2.5 rounded-full bg-[#248a3d] shrink-0" title="تأیید‌شده" />
                                )}
                              </span>
                              <span
                                dir="ltr"
                                className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] shrink-0"
                              >
                                {item.lengthMm}×{item.widthMm}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>

                    {selectedOrderPieces.length > 0 && selectedPartIds.length > 1 && (
                      <p className="text-[12px] font-medium text-[#005ecb] dark:text-[#66b0ff]">
                        {toFa(selectedOrderPieces.length)} قطعه از {toFa(selectedPartIds.length)} ردیف برای تحویل انتخاب شده است.
                      </p>
                    )}

                    {partsQuery.isError && (
                      <p role="alert" className="text-[13px] text-[#d70015]">
                        دریافت قطعات ناموفق بود.{" "}
                        <button
                          type="button"
                          className="underline font-semibold min-h-[44px] px-2"
                          onClick={() => partsQuery.refetch()}
                        >
                          تلاش دوباره
                        </button>
                      </p>
                    )}
                    {partsQuery.isSuccess && !partsQuery.data.length && (
                      <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        ابتدا لیست قطعات این سفارش را در کارگاه ثبت کنید.
                      </p>
                    )}
                  </div>
                )}

                {providedPart && (providedPart.quantity || 1) > 1 && (
                  <div className="pt-2 border-t border-black/[0.08] space-y-2.5 dark:border-white/[0.12]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                        انتخاب قطعه جهت کنترل کیفی و تحویل:
                      </span>
                      <span className="rounded-[8px] border border-black/[0.08] bg-white px-2.5 py-1 text-[12px] font-semibold dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                        {toFa(selectedPieces.length)} انتخاب از {toFa(providedPart.quantity)}
                      </span>
                    </div>
                    <label className="flex min-h-[44px] items-center gap-2.5 text-[13px] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-[#007aff]"
                        checked={selectedPieces.length === providedPart.quantity}
                        onChange={(e) =>
                          setSelectedPieces(
                            e.target.checked
                              ? Array.from({ length: providedPart.quantity }, (_, i) => i + 1)
                              : [],
                          )
                        }
                      />
                      <span>انتخاب همهٔ قطعات این ردیف</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {Array.from({ length: providedPart.quantity }, (_, i) => i + 1).map((idx) => {
                        const pieceInfo = Array.isArray(providedPart.pieceStatuses)
                          ? (providedPart.pieceStatuses as any[]).find((p) => p.index === idx)
                          : null;
                        const isDefective = pieceInfo?.status === "DEFECT_REPORTED" || pieceInfo?.status === "REWORK";
                        const isPieceAccepted = pieceInfo?.status === "ACCEPTED";

                        return (
                          <label
                            key={idx}
                            className={cn(
                              "min-h-[44px] px-3 py-2 rounded-[12px] text-[13px] font-semibold border transition-colors flex items-center gap-2 cursor-pointer",
                              selectedPieces.includes(idx)
                                ? "bg-[#007aff] text-white border-[#007aff]"
                                : "bg-white text-[#1d1d1f] border-black/[0.12] hover:bg-[#f5f5f7] dark:bg-[#1c1c1e] dark:text-white dark:border-white/[0.14]",
                            )}
                          >
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-white"
                              checked={selectedPieces.includes(idx)}
                              onChange={(e) =>
                                setSelectedPieces(
                                  e.target.checked
                                    ? [...selectedPieces, idx]
                                    : selectedPieces.filter((i) => i !== idx),
                                )
                              }
                            />
                            <span>قطعهٔ {toFa(idx)}</span>
                            {isDefective && (
                              <span className="h-2.5 w-2.5 rounded-full bg-[#d70015]" title="نقص کیفی گزارش‌شده" />
                            )}
                            {isPieceAccepted && (
                              <span className="h-2.5 w-2.5 rounded-full bg-[#248a3d]" title="تایید سلامت" />
                            )}
                          </label>
                        );
                      })}
                    </div>
                    {Array.isArray(providedPart.pieceStatuses) && providedPart.pieceStatuses.length > 0 && (
                      <div className="text-[12px] bg-white p-2.5 rounded-[12px] border border-black/[0.08] space-y-1 dark:bg-[#1c1c1e] dark:border-white/[0.12]">
                        {(providedPart.pieceStatuses as any[]).map((p) => (
                          <div key={p.index} className="flex items-center justify-between gap-2">
                            <span className="font-mono">قطعهٔ {toFa(p.index)}:</span>
                            <span
                              className={cn(
                                "font-semibold",
                                p.status === "DEFECT_REPORTED"
                                  ? "text-[#d70015]"
                                  : p.status === "ACCEPTED"
                                    ? "text-[#248a3d]"
                                    : "text-[#6e6e73] dark:text-[#a1a1a6]",
                              )}
                            >
                              {p.status === "DEFECT_REPORTED"
                                ? `نقص کیفی (${p.defectReason || "خرابی"}) در ایستگاه ${stationLabelFa(p.currentStationCode)}`
                                : p.status === "ACCEPTED"
                                  ? `تایید سلامت در ایستگاه ${stationLabelFa(p.currentStationCode)}`
                                  : "در انتظار بازرسی"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* انتخاب وضعیت پذیرش یا گزارش نقص */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setStatus("ACCEPTED")}
                  className={cn(
                    "min-h-[68px] p-3.5 rounded-[12px] border-2 text-right transition-colors flex flex-col justify-between gap-2",
                    status === "ACCEPTED"
                      ? "border-[#248a3d] bg-[#248a3d]/10 text-[#1d1d1f] dark:text-white"
                      : "border-black/[0.08] bg-white hover:bg-[#f5f5f7] text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <CheckCircle2
                      className={cn("h-5 w-5", status === "ACCEPTED" ? "text-[#248a3d]" : "text-[#6e6e73]")}
                    />
                    <span className="rounded-[8px] bg-[#248a3d]/15 px-2.5 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                      تأیید سلامت
                    </span>
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                      تأیید کامل و ارسال به مرحله بعد
                    </p>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                      قطعه سالم است و آمادهٔ تحویل به ایستگاه بعدی است.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setStatus("DEFECT_REPORTED")}
                  className={cn(
                    "min-h-[68px] p-3.5 rounded-[12px] border-2 text-right transition-colors flex flex-col justify-between gap-2",
                    status !== "ACCEPTED"
                      ? "border-[#d70015] bg-[#d70015]/10 text-[#1d1d1f] dark:text-white"
                      : "border-black/[0.08] bg-white hover:bg-[#f5f5f7] text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <AlertTriangle
                      className={cn("h-5 w-5", status !== "ACCEPTED" ? "text-[#d70015]" : "text-[#6e6e73]")}
                    />
                    <span className="rounded-[8px] bg-[#d70015]/15 px-2.5 py-0.5 text-[12px] font-semibold text-[#b80012] dark:text-[#ff6961]">
                      گزارش ایراد
                    </span>
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                      ثبت ایراد و برگشت به ایستگاه قبل
                    </p>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                      قطعه ایراد دارد و جهت اصلاح به ایستگاه مبدأ برمی‌گردد.
                    </p>
                  </div>
                </button>
              </div>

              {status === "ACCEPTED" ? (
                <div className="space-y-3 p-4 rounded-[12px] bg-[#248a3d]/[0.06] border border-[#248a3d]/25">
                  {part && skippedStations.length > 0 && (
                    <div
                      data-testid="handover-skipped-stations"
                      className="rounded-[12px] border border-[#007aff]/25 bg-[#007aff]/10 px-3 py-2 text-[13px] font-medium text-[#005ecb] dark:text-[#66b0ff] flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        مسیریابی هوشمند قطعه: {skippedStations.map((st) => `بدون ${stationShortFa(st)}`).join(" / ")}
                      </span>
                      {suggestedNext && (
                        <span className="inline-flex items-center gap-1.5">
                          <span>مقصد پیشنهادی:</span>
                          <StationChip code={suggestedNext} short size="sm" />
                        </span>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-[13px] font-semibold">ایستگاه مقصد جهت تحویل کار:</Label>
                      {route.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowAllDestinations((prev) => !prev)}
                          className="min-h-[44px] px-3 rounded-[10px] text-[13px] font-medium text-[#007aff] hover:bg-[#007aff]/10"
                        >
                          {showAllDestinations ? "فقط ایستگاه‌های مسیر سفارش" : "نمایش همهٔ ۱۵ ایستگاه"}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {destinationOptions.map((opt) => {
                        const selected = targetNextStation === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => setTargetNextStation(opt.code)}
                            className={cn(
                              "min-h-[48px] px-3 py-2 rounded-[12px] border text-right transition-colors flex items-center justify-between gap-2",
                              selected
                                ? "border-[#007aff] bg-[#007aff]/10"
                                : "border-black/[0.08] bg-white hover:bg-[#f5f5f7] dark:border-white/[0.12] dark:bg-[#1c1c1e]",
                            )}
                          >
                            <StationChip code={opt.code} size="sm" />
                            <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                              {opt.isSuggested
                                ? "پیشنهادی"
                                : opt.operatorName
                                  ? opt.operatorName
                                  : opt.inRoute
                                    ? "در مسیر"
                                    : "اختیاری"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">یادداشت اپراتور (اختیاری):</Label>
                    <Input
                      placeholder="مثال: قطعات سالم و بدون خط تحویل ایستگاه بعدی شد."
                      value={defectNotes}
                      onChange={(e) => setDefectNotes(e.target.value)}
                      className="h-11 min-h-[44px] rounded-[12px] text-[13px] bg-white dark:bg-[#1c1c1e]"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3 p-4 rounded-[12px] bg-[#d70015]/[0.05] border border-[#d70015]/25">
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold text-[#b80012] dark:text-[#ff6961]">
                      علت اصلی ایراد قطعه:
                    </Label>
                    <Select value={defectReason} onValueChange={setDefectReason}>
                      <SelectTrigger className="h-11 min-h-[44px] rounded-[12px] text-[13px] border-[#d70015]/30 bg-white dark:bg-[#1c1c1e]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DEFECT_REASONS.map((r) => (
                          <SelectItem key={r.id} value={r.id} className="min-h-[44px] text-[13px]">
                            {r.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {earlierStations.length > 0 && (
                    <div className="space-y-2">
                      <Label className="text-[13px] font-semibold">ایستگاه مقصد جهت اصلاح / برگشت:</Label>
                      <div className="flex flex-wrap gap-2">
                        {earlierStations.map((code) => {
                          const selected = targetReturnStation === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => setTargetReturnStation(code)}
                              className={cn(
                                "min-h-[44px] px-3 py-1.5 rounded-[12px] border flex items-center gap-2 text-[13px] font-medium transition-colors",
                                selected
                                  ? "border-[#007aff] bg-[#007aff]/10"
                                  : "border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e]",
                              )}
                            >
                              <StationChip code={code} size="sm" />
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setTargetReturnStation(currentNormalized)}
                          className={cn(
                            "min-h-[44px] px-3 py-1.5 rounded-[12px] border flex items-center gap-2 text-[13px] font-medium transition-colors",
                            targetReturnStation === currentNormalized
                              ? "border-[#007aff] bg-[#007aff]/10"
                              : "border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e]",
                          )}
                        >
                          <span>ماندن در</span>
                          <StationChip code={currentNormalized} short size="sm" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-semibold">توضیحات تکمیلی:</Label>
                    <Textarea
                      placeholder="شرح دهید چه ایرادی مشاهده شده و آیا قطعه قابل اصلاح است یا باید مجدداً برش بخورد..."
                      value={defectNotes}
                      onChange={(e) => setDefectNotes(e.target.value)}
                      className="text-[13px] min-h-[68px] rounded-[12px] bg-white dark:bg-[#1c1c1e]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-[13px] font-semibold">پیوست عکس مستندسازی ایراد:</Label>
                      {photoUrl && (
                        <button
                          type="button"
                          onClick={() => setPhotoUrl("")}
                          className="min-h-[44px] px-2.5 text-[#d70015] text-[13px] font-medium inline-flex items-center gap-1.5 rounded-[10px] hover:bg-[#d70015]/10"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>حذف عکس</span>
                        </button>
                      )}
                    </div>
                    {photoUrl ? (
                      <div className="relative rounded-[12px] overflow-hidden border border-black/[0.08] h-28 bg-[#f5f5f7] flex items-center justify-center dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                        <img src={photoUrl} alt="مستند ایراد" className="max-h-full object-contain" />
                      </div>
                    ) : (
                      <label className="min-h-[64px] border-2 border-dashed border-black/[0.14] hover:border-[#d70015] rounded-[12px] p-3.5 flex flex-col items-center justify-center cursor-pointer transition-colors bg-white dark:border-white/[0.16] dark:bg-[#1c1c1e]">
                        <Camera className="h-5 w-5 text-[#6e6e73] mb-1" />
                        <span className="text-[13px] text-[#6e6e73] font-medium dark:text-[#a1a1a6]">
                          عکس‌برداری از قطعه معیوب با دوربین یا انتخاب فایل
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
          </fieldset>
        </div>

        <DialogFooter className="p-4 border-t border-black/[0.08] bg-[#f5f5f7] flex flex-wrap items-center justify-between gap-2.5 sm:justify-between shrink-0 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
          <div className="flex items-center gap-2">
            {dialogMode === "PIECE" && currentNormalized === "SAW" && handoverTargets.length > 0 && (
              <BigActionButton
                variant="secondary"
                size="md"
                disabled={isPendingAny}
                onClick={printPieces}
              >
                چاپ برچسب برش
              </BigActionButton>
            )}
            <BigActionButton
              variant="secondary"
              size="md"
              disabled={isPendingAny}
              onClick={() => onOpenChange(false)}
            >
              <ArrowRight className="h-4 w-4" />
              <span>بازگشت</span>
            </BigActionButton>
          </div>

          {dialogMode === "BATCH_REVIEW" ? (
            savedReview && !isEditingBatchReview ? (
              <BigActionButton
                variant="primary"
                size="md"
                onClick={enterEditBatchReview}
              >
                <Pencil className="h-4 w-4" />
                <span>ویرایش بررسی ورودی</span>
              </BigActionButton>
            ) : batchSubMode === "APPROVE_SELECTED" ? (
              <BigActionButton
                variant="success"
                size="lg"
                disabled={batchReviewMutation.isPending || batchSelectedKeys.length === 0}
                onClick={() => batchReviewMutation.mutate("APPROVE_SELECTED")}
              >
                {batchReviewMutation.isPending && <RefreshCw className="h-4 w-4 animate-spin" />}
                <span>تأیید {toFa(batchSelectedKeys.length)} قطعه انتخاب‌شده</span>
              </BigActionButton>
            ) : batchSubMode === "REJECT_SELECTED" ? (
              <BigActionButton
                variant="danger"
                size="lg"
                disabled={batchReviewMutation.isPending || batchSelectedKeys.length === 0}
                onClick={() => batchReviewMutation.mutate("REJECT_SELECTED")}
              >
                {batchReviewMutation.isPending && <RefreshCw className="h-4 w-4 animate-spin" />}
                <span>ارسال {toFa(batchSelectedKeys.length)} قطعه انتخاب‌شده به ایستگاه قبل</span>
              </BigActionButton>
            ) : null
          ) : (
            <BigActionButton
              variant={status === "ACCEPTED" ? "success" : "danger"}
              size="lg"
              disabled={handoverMutation.isPending || handoverTargets.length === 0}
              onClick={() => handoverMutation.mutate()}
            >
              {handoverMutation.isPending && <RefreshCw className="h-4 w-4 animate-spin" />}
              <span>
                {status === "ACCEPTED" ? "تحویل و ارسال به ایستگاه بعدی" : "ثبت گزارش ایراد و ارجاع"}
              </span>
            </BigActionButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
