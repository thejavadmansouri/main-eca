"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  Clock,
  History,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  RefreshCw,
  ScanLine,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";

import { getRecentScanLogs, getWoodWorkstations, processShopFloorScan } from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  WORKSHOP_STATION_REGISTRY,
  normalizeWorkshopStationCode,
  stationLabelFa,
} from "@/lib/workshop-stations";
import type { WorkstationRow } from "@/lib/types";
import {
  ProdPage,
  ProdCard,
  StationChip,
  BigActionButton,
  StatPill,
} from "@/components/production";
import { Input } from "@/components/ui/input";
import { MobileBarcodeCameraDialog } from "@/components/wood/mobile-barcode-camera-dialog";
import { StagePhotoUploadDialog } from "@/components/wood/stage-photo-upload-dialog";
import { StationHistoryPanel } from "@/components/wood/station-tablet/StationHistoryPanel";
import { StationToolsStrip } from "./_components/station-tools-strip";

type WorkstationWithMachines = WorkstationRow & {
  machines?: Array<{ id: string; code: string; name: string; status: string; stationCode?: string | null }>;
};

type ShopFloorStationCard = {
  code: string;
  name: string;
  workstationId?: string;
  isDedicatedMachineStation?: boolean;
  queuedOrdersCount?: number;
  queuedPartsCount?: number;
  machineCodes?: string[];
};

/** بازخورد صوتی اسکن بارکد */
function playScanSound(isSuccess: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (isSuccess) {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(240, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(160, ctx.currentTime + 0.22);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.22);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    }
  } catch {
    // مرورگر اجازه صدا نداد
  }
}

export default function ShopFloorScanPage() {
  const queryClient = useQueryClient();
  const [stationCode, setStationCode] = React.useState("SAW");
  const [operatorName, setOperatorName] = React.useState("اپراتور خط ۱");
  const [barcodeInput, setBarcodeInput] = React.useState("");
  const [soundEnabled, setSoundEnabled] = React.useState(true);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const [isCameraOpen, setIsCameraOpen] = React.useState(false);
  const [isPhotoOpen, setIsPhotoOpen] = React.useState(false);
  const [feedMode, setFeedMode] = React.useState<"scans" | "history">("scans");

  const [lastResult, setLastResult] = React.useState<{
    success: boolean;
    title: string;
    message: string;
    partName?: string;
    dimensions?: string;
    orderCode?: string;
    designCode?: string;
    designVersion?: string;
    workFace?: string;
    cncCount?: number;
    productionReady?: boolean;
  } | null>(null);

  const barcodeInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      barcodeInputRef.current?.focus({ preventScroll: true });
    }
  }, [stationCode]);

  React.useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const {
    data: scanLogs = [],
    isLoading,
    isError: scansError,
    refetch,
  } = useQuery({
    queryKey: ["shop-floor-scans"],
    queryFn: () => getRecentScanLogs(30),
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const scanMutation = useMutation({
    mutationFn: (body: { barcode: string; stationCode: string; operatorName: string }) =>
      processShopFloorScan(body),
    onSuccess: (data) => {
      if (soundEnabled) playScanSound(true);
      setLastResult({
        success: true,
        title: "اسکن قطعه ثبت شد",
        message: data.message,
        partName: data.part?.partName,
        dimensions: data.part ? `${data.part.lengthMm} × ${data.part.widthMm} میلی‌متر` : undefined,
        orderCode: data.orderCode || data.order?.code,
        designCode: data.part?.designSnapshot?.templateCode,
        designVersion: data.part?.designSnapshot?.templateVersion,
        workFace: data.part?.designSnapshot?.workFace,
        cncCount: Array.isArray(data.part?.designSnapshot?.cncOps)
          ? data.part.designSnapshot.cncOps.length
          : undefined,
        productionReady: data.part?.designSnapshot?.readiness?.production === "PRODUCTION_READY",
      });
      setBarcodeInput("");
      queryClient.invalidateQueries({ queryKey: ["shop-floor-scans"] });
      queryClient.invalidateQueries({ queryKey: ["wood-station-history"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["cutting-list"] });
      barcodeInputRef.current?.focus({ preventScroll: true });
    },
    onError: (err: any) => {
      if (soundEnabled) playScanSound(false);
      setLastResult({
        success: false,
        title: "خطا در اسکن بارکد",
        message: err.message || "بارکد در سیستم پیدا نشد یا معتبر نیست.",
      });
      setBarcodeInput("");
      queryClient.invalidateQueries({ queryKey: ["shop-floor-scans"] });
      barcodeInputRef.current?.focus({ preventScroll: true });
    },
  });

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    scanMutation.mutate({
      barcode: barcodeInput.trim(),
      stationCode,
      operatorName: operatorName.trim() || "اپراتور کارگاه",
    });
  };

  const workstationsQuery = useQuery({
    queryKey: ["wood-workstations"],
    queryFn: getWoodWorkstations,
    staleTime: 60_000,
  });

  const stations = React.useMemo<ShopFloorStationCard[]>(() => {
    const rows = (workstationsQuery.data ?? []) as WorkstationWithMachines[];
    const activeRows = rows.filter((r) => r.isActive !== false);
    const byNorm = new Map<string, WorkstationWithMachines>();
    for (const r of activeRows) {
      byNorm.set(normalizeWorkshopStationCode(r.code), r);
    }

    const list: ShopFloorStationCard[] = WORKSHOP_STATION_REGISTRY.map((meta) => {
      const configured = byNorm.get(meta.code);
      return {
        code: configured?.code || meta.code,
        name: configured?.name || meta.nameFa,
        workstationId: configured?.id,
        queuedOrdersCount: configured?.queuedOrdersCount,
        queuedPartsCount: configured?.queuedPartsCount,
        machineCodes: configured?.machines?.map((m) => m.code),
      };
    });

    const canonicalSet = new Set<string>(WORKSHOP_STATION_REGISTRY.map((m) => m.code));
    for (const row of activeRows) {
      const norm = normalizeWorkshopStationCode(row.code);
      if (canonicalSet.has(norm)) continue;
      list.push({
        code: row.code,
        name: row.name,
        workstationId: row.id,
        isDedicatedMachineStation: Boolean(row.isDedicatedMachineStation),
        queuedOrdersCount: row.queuedOrdersCount,
        queuedPartsCount: row.queuedPartsCount,
        machineCodes: row.machines?.map((m) => m.code),
      });
    }

    return list;
  }, [workstationsQuery.data]);

  const currentStation = React.useMemo(
    () =>
      stations.find(
        (s) =>
          normalizeWorkshopStationCode(s.code) ===
          normalizeWorkshopStationCode(stationCode),
      ) ?? stations[0],
    [stations, stationCode],
  );

  return (
    <ProdPage
      title="اسکن و ثبت کار قطعات کارگاه"
      helper="ایستگاه کاری خود را انتخاب کنید و بارکد قطعه را با دستگاه یا دوربین گوشی اسکن کنید."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="size-4 text-[#248a3d]" />
                <span>صدای تأیید فعال</span>
              </>
            ) : (
              <>
                <VolumeX className="size-4 text-[#6e6e73]" />
                <span>صدا خاموش</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={toggleFullScreen}
            className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="size-4" />
                <span>خروج از تمام‌صفحه</span>
              </>
            ) : (
              <>
                <Maximize2 className="size-4" />
                <span>حالت تمام‌صفحه تبلت</span>
              </>
            )}
          </button>

          <Link
            href={`/admin/wood-industry/station?station=${encodeURIComponent(normalizeWorkshopStationCode(stationCode) || "SAW")}`}
            className="inline-flex h-10 items-center gap-1.5 rounded-[12px] bg-[#007aff] px-3.5 text-[13px] font-semibold text-white hover:bg-[#0066d6]"
          >
            <ArrowLeftRight className="size-4" />
            <span>صف ایستگاه و تحویل قطعه</span>
          </Link>

          <Link
            href={`/admin/wood-industry/station?station=${encodeURIComponent(normalizeWorkshopStationCode(stationCode) || "SAW")}&tab=history`}
            className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-[#007aff]/30 bg-[#007aff]/[0.08] px-3.5 text-[13px] font-semibold text-[#005ecb] hover:bg-[#007aff]/[0.14] dark:text-[#66b0ff]"
          >
            <History className="size-4" />
            <span>تاریخچه ایستگاه</span>
          </Link>

          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex h-10 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#2c2c2e] dark:text-white"
          >
            <RefreshCw className={cn("size-4", isLoading && "animate-spin")} />
            <span>تازه‌سازی</span>
          </button>
        </div>
      }
    >
      {/* ۱. انتخاب ایستگاه کاری (همه ۱۵ ایستگاه + ایستگاه‌های اختصاصی دستگاه) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stations.map((st) => {
          const isSelected =
            normalizeWorkshopStationCode(stationCode) ===
            normalizeWorkshopStationCode(st.code);
          const queueParts = st.queuedPartsCount ?? 0;
          const queueOrders = st.queuedOrdersCount ?? 0;

          return (
            <button
              key={st.code}
              aria-pressed={isSelected}
              type="button"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.vibrate) {
                  navigator.vibrate(40);
                }
                setStationCode(st.code);
              }}
              className={cn(
                "relative flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-[16px] border p-3.5 text-center transition-colors cursor-pointer select-none",
                isSelected
                  ? "border-[#007aff] bg-[#007aff]/[0.06] ring-2 ring-[#007aff]/20 dark:bg-[#007aff]/15"
                  : "border-black/[0.08] bg-white hover:border-[#007aff]/40 dark:border-white/[0.12] dark:bg-[#1c1c1e]",
              )}
            >
              <StationChip code={st.code} size="md" />
              <div className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                {st.isDedicatedMachineStation ? "ایستگاه دستگاه" : st.name}
              </div>
              {(queueParts > 0 || queueOrders > 0) && (
                <span className="rounded-[10px] bg-[#007aff]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#005ecb] dark:text-[#66b0ff]">
                  صف: {toFa(queueParts || queueOrders)} {queueParts > 0 ? "قطعه" : "سفارش"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* نوار ابزار ایستگاه */}
      <StationToolsStrip
        stationCode={stationCode}
        workstationId={currentStation?.workstationId}
        machineCodes={currentStation?.machineCodes}
      />

      {/* ۲. پنل اسکنر و فید زنده */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 flex flex-col gap-4">
          <ProdCard padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-3.5 dark:border-white/[0.12]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-10 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff]">
                  <ScanLine className="size-5" />
                </div>
                <div>
                  <span className="text-[15px] font-semibold text-[#1d1d1f] dark:text-white">
                    ثبت عملیات قطعه
                  </span>
                  <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    اسکن با بارکدخوان دستی یا دوربین گوشی
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] px-3 py-1.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                <User className="size-4 text-[#6e6e73]" />
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  aria-label="نام اپراتور"
                  placeholder="نام همکار"
                  className="h-7 w-32 bg-transparent text-[13px] font-semibold text-[#1d1d1f] focus:outline-none dark:text-white"
                />
              </div>
            </div>

            <form onSubmit={handleBarcodeSubmit} className="space-y-3.5">
              <Input
                ref={barcodeInputRef}
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                aria-label="بارکد قطعه یا سفارش"
                placeholder="بارکد قطعه را اسکن یا وارد کنید"
                className="h-16 rounded-[12px] border-2 border-[#007aff]/40 bg-[#f5f5f7] text-center font-mono text-[18px] font-bold tracking-wider focus:border-[#007aff] dark:bg-[#2c2c2e]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <BigActionButton
                  type="button"
                  variant="success"
                  onClick={() => setIsCameraOpen(true)}
                  className="w-full"
                >
                  <Camera className="size-4" />
                  <span>اسکن با دوربین</span>
                </BigActionButton>

                <BigActionButton
                  type="button"
                  variant="secondary"
                  onClick={() => setIsPhotoOpen(true)}
                  className="w-full"
                >
                  <ImageIcon className="size-4 text-[#007aff]" />
                  <span>ثبت عکس قطعه</span>
                </BigActionButton>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  <span>ایستگاه انتخاب‌شده:</span>
                  <StationChip code={currentStation?.code || stationCode} size="sm" />
                </div>
                <BigActionButton
                  type="submit"
                  variant="primary"
                  disabled={!barcodeInput.trim() || scanMutation.isPending}
                >
                  {scanMutation.isPending ? "در حال ثبت..." : "تأیید اسکن دستی"}
                </BigActionButton>
              </div>
            </form>
          </ProdCard>

          {lastResult && (
            <ProdCard
              role={lastResult.success ? "status" : "alert"}
              padding="md"
              className={cn(
                lastResult.success
                  ? "border-[#248a3d]/30 bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]"
                  : "border-[#d70015]/30 bg-[#d70015]/10 text-[#b80012] dark:text-[#ff6961]",
              )}
            >
              <div className="flex items-start gap-3">
                <div className="shrink-0 pt-0.5">
                  {lastResult.success ? (
                    <CheckCircle2 className="size-6" />
                  ) : (
                    <AlertCircle className="size-6" />
                  )}
                </div>
                <div className="w-full space-y-1">
                  <div className="text-[14px] font-semibold">{lastResult.title}</div>
                  <div className="text-[13px] leading-relaxed">{lastResult.message}</div>
                  {lastResult.partName && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-black/[0.08] pt-2 text-[12px]">
                      <span className="rounded-[8px] bg-white px-2.5 py-1 font-semibold text-[#1d1d1f]">
                        قطعه: {lastResult.partName}
                      </span>
                      {lastResult.dimensions && (
                        <span className="rounded-[8px] bg-white px-2.5 py-1 font-mono text-[#1d1d1f]">
                          ابعاد: {lastResult.dimensions}
                        </span>
                      )}
                      {lastResult.orderCode && (
                        <span className="rounded-[8px] bg-white px-2.5 py-1 font-mono text-[#1d1d1f]">
                          سفارش: {lastResult.orderCode}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </ProdCard>
          )}
        </div>

        <div className="lg:col-span-5">
          <ProdCard padding="none" className="h-full overflow-hidden flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] bg-[#f5f5f7] px-4 py-3 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
              <div
                role="tablist"
                aria-label="نمای فید کارگاه"
                className="inline-flex rounded-[10px] bg-black/[0.06] p-0.5 dark:bg-white/[0.08]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === "scans"}
                  onClick={() => setFeedMode("scans")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-semibold transition-all",
                    feedMode === "scans"
                      ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                      : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                  )}
                >
                  <Clock className="size-3.5 text-[#007aff]" />
                  <span>اسکن‌های زنده</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedMode === "history"}
                  onClick={() => setFeedMode("history")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-semibold transition-all",
                    feedMode === "history"
                      ? "bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-white"
                      : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                  )}
                >
                  <History className="size-3.5 text-[#248a3d]" />
                  <span>تاریخچه {currentStation?.name || stationLabelFa(stationCode)}</span>
                </button>
              </div>
              {feedMode === "scans" && (
                <StatPill label="رویداد" value={toFa(scanLogs.length)} tone="neutral" />
              )}
            </div>

            {feedMode === "history" ? (
              <div className="max-h-[560px] overflow-y-auto p-3">
                <StationHistoryPanel
                  stationCode={normalizeWorkshopStationCode(stationCode) || stationCode}
                  stationName={currentStation?.name || stationLabelFa(stationCode)}
                  compact
                />
              </div>
            ) : (
            <div className="max-h-[500px] divide-y divide-black/[0.06] overflow-y-auto dark:divide-white/[0.08]">
              {isLoading || scansError ? (
                <p className="p-5 text-[13px] text-[#6e6e73]" role="status">
                  {scansError
                    ? "دریافت رویدادها ممکن نشد. دوباره تازه‌سازی کنید."
                    : "در حال دریافت رویدادها..."}
                </p>
              ) : scanLogs.length === 0 ? (
                <div className="py-14 text-center text-[13px] text-[#6e6e73] flex flex-col items-center gap-2">
                  <ScanLine className="size-8 opacity-40" />
                  <span>هنوز اسکن جدیدی در کارگاه ثبت نشده است.</span>
                </div>
              ) : (
                scanLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 text-[13px] space-y-1.5 hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-[8px] bg-[#007aff]/10 px-2 py-0.5 font-mono text-[12px] font-semibold text-[#005ecb]">
                          {log.barcode}
                        </span>
                        <StationChip code={log.stationCode} size="sm" short />
                      </div>
                      <span className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {faDate(log.scannedAt)}
                      </span>
                    </div>
                    <div className="text-[13px] font-medium text-[#1d1d1f] dark:text-white">
                      {log.action}
                    </div>
                    <div className="flex items-center justify-between border-t border-black/[0.05] pt-1.5 text-[12px] text-[#6e6e73] dark:border-white/[0.06] dark:text-[#a1a1a6]">
                      <span>
                        همکار:{" "}
                        <strong className="text-[#1d1d1f] dark:text-white">
                          {log.operatorName}
                        </strong>
                      </span>
                      {log.productionOrder?.code && (
                        <span className="font-mono">
                          سفارش: {log.productionOrder.code}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
            )}
          </ProdCard>
        </div>
      </div>

      <MobileBarcodeCameraDialog
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        stationName={stationLabelFa(currentStation?.code || stationCode)}
        onScan={(scannedCode) => {
          setBarcodeInput(scannedCode);
          scanMutation.mutate({
            barcode: scannedCode,
            stationCode,
            operatorName: operatorName.trim() || "اپراتور کارگاه",
          });
        }}
      />

      <StagePhotoUploadDialog
        open={isPhotoOpen}
        onOpenChange={setIsPhotoOpen}
        stationName={stationLabelFa(currentStation?.code || stationCode)}
        orderCode={lastResult?.orderCode}
      />
    </ProdPage>
  );
}
